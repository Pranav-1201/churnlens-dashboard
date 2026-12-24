"""The whole pipeline on a small sample with small models: what it chooses, what it
publishes, and that the saved artifact scores customers the way the report says."""
import json
import os

import numpy as np
import pandas as pd
import pytest
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier

from churn_intel import artifacts, pipeline
from churn_intel.artifacts import save_results
from churn_intel.config import RANDOM_STATE, TEST_SIZE
from churn_intel.costs import derive_costs
from churn_intel.data import clean_data
from churn_intel.decision import profit_curve
from churn_intel.features import build_model_pipeline
from churn_intel.inference import predict
from churn_intel.modeling import SIMPLICITY_ORDER, build_model_zoo, select_model

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                    "data", "telco_churn.csv")


def small_zoo(scale_pos_weight, cat_cols):
    return [
        ("Logistic Regression", 40, lambda: build_model_pipeline(
            LogisticRegression(max_iter=500, class_weight="balanced"), scale_numeric=True)),
        ("Decision Tree", 60, lambda: build_model_pipeline(
            DecisionTreeClassifier(max_depth=3, class_weight="balanced", random_state=0))),
    ]


@pytest.fixture(scope="module")
def frame():
    df = pd.read_csv(DATA)
    # Labels that are not row positions, so a mix-up of the two is visible.
    return df.sample(900, random_state=0)


@pytest.fixture(scope="module")
def run(frame, tmp_path_factory):
    path = tmp_path_factory.mktemp("models") / "churn_model.pkl"
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(pipeline, "build_model_zoo", small_zoo)
        results = pipeline.run_pipeline(frame, artifact_path=str(path), n_repeats=2)
    return results, path


@pytest.fixture
def deployed(run, monkeypatch):
    """The artifact of this run, loaded the way the API loads the shipped one."""
    saved = dict(artifacts._cache)
    artifacts.clear_cache()
    monkeypatch.setattr(artifacts, "_artifact_path", lambda: str(run[1]))
    yield artifacts.load_artifact()
    artifacts.clear_cache()
    artifacts._cache.update(saved)


def test_results_are_strict_json(run, tmp_path):
    save_results(tmp_path / "r.json", run[0])
    assert json.loads((tmp_path / "r.json").read_text(encoding="utf-8")) == run[0]
    with pytest.raises(ValueError):
        save_results(tmp_path / "bad.json", {"x": float("inf")})


def test_the_artifact_scores_customers_as_reported(run, deployed, frame):
    """Covers the calibrator, the threshold and the row labels in one check."""
    results, _ = run
    assert len(results["customer_shap"]) == 100
    clean = clean_data(frame).drop(columns=["Churn"])
    _, test = train_test_split(clean, test_size=TEST_SIZE, random_state=RANDOM_STATE,
                               stratify=clean_data(frame)["Churn"])
    for shown, (_, row) in list(zip(results["customer_shap"], test.iterrows()))[:5]:
        assert shown["customer"] == {**row.to_dict(), "Churn": shown["customer"]["Churn"]}
        answer = predict(row.to_dict())
        assert answer["probability"] == pytest.approx(shown["probability"], abs=1e-4)
        assert answer["prediction"] == shown["prediction"]
        assert answer["risk_level"] == shown["risk_level"]
        assert answer["threshold_used"] == results["best_threshold"]
        assert answer["shap_values"] == pytest.approx(shown["shap_values"], abs=1e-4)


def test_served_probabilities_are_calibrated(run, deployed, frame):
    fitted, _, metadata = deployed
    clean = clean_data(frame)
    raw = fitted.predict_proba(clean.drop(columns=["Churn"]))[:, 1].mean()
    served = np.mean([predict(r)["probability"] for r in
                      clean.drop(columns=["Churn"]).head(200).to_dict("records")])
    rate = clean["Churn"].mean()
    assert raw > rate + 0.08          # class weights push raw scores up
    assert abs(served - rate) < 0.06  # calibration brings them back


def test_published_probabilities_are_calibrated(run):
    results, _ = run
    y, p = results["validation_oof"]["y_true"], results["validation_oof"]["probs"]
    assert np.mean(p) == pytest.approx(np.mean(y), abs=0.01)
    before, after = results["calibration"]["before"], results["calibration"]["after"]
    assert after["log_loss"] < before["log_loss"] and after["max_gap"] < before["max_gap"]


def test_costs_come_from_the_training_customers_only(run, frame):
    clean = clean_data(frame)
    train, _ = train_test_split(clean, test_size=TEST_SIZE, random_state=RANDOM_STATE,
                                stratify=clean["Churn"])
    derivation = derive_costs(frame.loc[train.index])[2]
    assert run[0]["cost_derivation"] == derivation != derive_costs(frame)[2]
    retained = train.loc[train["Churn"] == 0, "tenure"].mean()
    assert derivation["retained_lifetime_months"] == pytest.approx(retained, abs=0.01)


def test_every_published_curve_follows_from_the_published_predictions(run):
    results, _ = run
    y, p = results["validation_oof"]["y_true"], results["validation_oof"]["probs"]
    value, offer, rate = results["cost_fn"], results["cost_fp"], results["save_rate"]
    decision = results["decision"]
    locked = profit_curve(y, p, value, offer, rate, [results["best_threshold"]])[0]
    assert decision["at_locked"] == locked
    assert decision["empirical_best"]["profit"] >= locked["profit"]
    low, high = decision["interval"]["profit"]
    assert low < locked["profit"] < high
    at_rate = [s for s in decision["save_rate_sweep"] if s["save_rate"] == rate]
    assert at_rate[0]["profit"] == locked["profit"]


def test_the_threshold_is_the_break_even_point_not_a_search(run):
    results, _ = run
    line = results["cost_fp"] / (results["save_rate"] * results["cost_fn"])
    assert results["best_threshold"] == pytest.approx(line, abs=0.005)
    assert results["decision"]["break_even"] == pytest.approx(line)


def test_roc_and_pr_points_are_real_and_complete(run):
    roc, pr = run[0]["roc_curve"]["points"], run[0]["pr_curve"]["points"]
    assert roc[0] == {"fpr": 0, "tpr": 0} and roc[-1] == {"fpr": 1, "tpr": 1}
    assert pr[0]["recall"] == 1 and pr[-1] == {"recall": 0, "precision": 1}
    assert 20 < len(roc) <= 200 and 20 < len(pr) <= 200


def test_repeats_and_test_scores(run):
    results, _ = run
    for m in results["models"]:
        assert len(m["cv_scores"]) == 10  # 5 folds, 2 repeats
        assert not {"accuracy", "roc_auc", "pr_auc", "confusion_matrix"} & set(m)
    matrix = results["final_evaluation"]["test_confusion_matrix_at_threshold"]
    assert np.sum(matrix) == results["dataset_info"]["test_size"]


def test_repeated_row_labels_do_not_multiply_rows(frame, monkeypatch):
    """pandas takes the first column as labels when a CSV has more values than headers."""
    monkeypatch.setattr(pipeline, "build_model_zoo", small_zoo)
    repeated = frame.head(300).copy()
    expected = pipeline.run_pipeline(repeated)
    repeated.index = [0] * len(repeated)
    results = pipeline.run_pipeline(repeated)
    assert results["dataset_info"] == expected["dataset_info"]
    assert results["cost_derivation"] == expected["cost_derivation"]


def _model(name, mean, std=0.01):
    return {"name": name, "log_loss_mean": mean, "log_loss_std": std}


def test_the_simplest_model_within_the_noise_is_selected():
    boosted = _model("CatBoost", 0.410, 0.010)
    assert select_model([boosted, _model("Logistic Regression", 0.419)])["name"] == "Logistic Regression"
    assert select_model([boosted, _model("Logistic Regression", 0.421)])["name"] == "CatBoost"
    # The spread of the best model sets the limit, not the spread of the candidate.
    assert select_model([boosted, _model("Decision Tree", 0.45, 0.2)])["name"] == "CatBoost"


def test_the_simplicity_order_covers_every_model():
    assert {name for name, _, _ in build_model_zoo(2.8, [])} <= set(SIMPLICITY_ORDER)


@pytest.mark.slow
def test_every_real_model_trains_and_the_report_follows_from_its_predictions():
    df = pd.read_csv(DATA)
    sample, _ = train_test_split(df, train_size=1400, stratify=df["Churn"], random_state=42)
    results = pipeline.run_pipeline(sample)
    assert {m["name"] for m in results["models"]} == set(SIMPLICITY_ORDER)
    assert results["shap_global"] and results["customer_shap"]

    oof, decision = results["validation_oof"], results["decision"]
    again = profit_curve(oof["y_true"], oof["probs"], decision["value"], decision["offer_cost"],
                         decision["save_rate"], grid=[decision["locked_threshold"]])[0]
    assert again["contacted"] == pytest.approx(decision["at_locked"]["contacted"], abs=1)
