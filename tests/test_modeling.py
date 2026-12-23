"""Tests for churn_intel.modeling.build_model_zoo.

The out-of-fold loop needs a brand-new, unfitted model for every fold, which is
why the zoo hands out builder callables instead of instances (sklearn's clone()
rejects CatBoostClassifier). These tests only BUILD models — nothing is trained,
so they stay in the fast suite.
"""

import numpy as np
import pandas as pd
import pytest
from sklearn.exceptions import NotFittedError
from sklearn.linear_model import LogisticRegression
from sklearn.utils.validation import check_is_fitted

from churn_intel import modeling

SCALE_POS_WEIGHT = 2.5
CAT_COLS = ["Contract", "gender"]


@pytest.fixture(scope="module")
def zoo():
    return modeling.build_model_zoo(SCALE_POS_WEIGHT, CAT_COLS)


def test_zoo_always_contains_the_three_core_models_first_and_stacking_last(zoo):
    names = [name for name, _, _ in zoo]
    assert names[:3] == ["Logistic Regression", "Decision Tree", "Random Forest"]
    assert names[-1] == "Stacked Model"


def test_optional_boosters_appear_exactly_when_installed(zoo):
    names = {name for name, _, _ in zoo}
    assert ("XGBoost (Calibrated)" in names) == modeling.HAS_XGB
    assert ("LightGBM" in names) == modeling.HAS_LGB
    assert ("CatBoost" in names) == modeling.HAS_CAT


def test_progress_percentages_strictly_increase(zoo):
    progress = [pct for _, pct, _ in zoo]
    assert progress == sorted(progress)
    assert len(set(progress)) == len(progress)


def test_every_builder_returns_a_new_object_on_each_call(zoo):
    for name, _, builder in zoo:
        first, second = builder(), builder()
        assert first is not second, name
        assert first.steps[-1][1] is not second.steps[-1][1], name


def test_every_builder_returns_an_unfitted_pipeline(zoo):
    for name, _, builder in zoo:
        try:
            check_is_fitted(builder())
        except NotFittedError:
            continue
        pytest.fail(f"{name} builder returned an already-fitted pipeline")


def test_scale_pos_weight_reaches_lightgbm(zoo):
    if not modeling.HAS_LGB:
        pytest.skip("lightgbm not installed")
    builder = dict((n, b) for n, _, b in zoo)["LightGBM"]
    assert builder().steps[-1][1].get_params()["scale_pos_weight"] == SCALE_POS_WEIGHT


def test_catboost_receives_categorical_columns_and_class_weights(zoo):
    if not modeling.HAS_CAT:
        pytest.skip("catboost not installed")
    builder = dict((n, b) for n, _, b in zoo)["CatBoost"]
    params = builder().steps[-1][1].get_params()
    assert params["cat_features"] == CAT_COLS
    assert params["class_weights"] == [1, SCALE_POS_WEIGHT]


def test_linear_shap_values_match_the_shap_package():
    """Runs where shap loads (CI); Windows application control can block it."""
    shap = pytest.importorskip("shap", exc_type=ImportError)
    rng = np.random.default_rng(0)
    X = rng.normal(size=(300, 5))
    model = LogisticRegression().fit(X, (X[:, 0] + rng.normal(size=300) > 0).astype(int))
    ours = modeling.shap_values_of(model, X[:20], X[100:200])
    theirs = shap.LinearExplainer(model, X[100:200]).shap_values(X[:20])
    np.testing.assert_allclose(ours, theirs, atol=1e-8)


def test_linear_shap_values_add_up_to_the_score():
    rng = np.random.default_rng(1)
    X = rng.normal(size=(200, 4))
    model = LogisticRegression().fit(X, (X[:, 1] > 0).astype(int))
    vals = modeling.shap_values_of(model, X[:10], X[50:150])
    base = model.decision_function(X[50:150]).mean()
    np.testing.assert_allclose(vals.sum(axis=1) + base, model.decision_function(X[:10]))


@pytest.mark.parametrize("kind", ["one-hot", "scaled"])
def test_shap_columns_are_added_up_per_original_feature(kind):
    from churn_intel.features import build_model_pipeline, feature_names_of, source_features_of

    rows = pd.DataFrame({
        "tenure": np.arange(40), "MonthlyCharges": np.linspace(20, 110, 40),
        "TotalCharges": np.linspace(20, 4000, 40),
        "Contract": ["One year", "Two year", "Month-to-month", "One year"] * 10,
    })
    y = np.array([0, 1, 1, 0] * 10)
    pipe = build_model_pipeline(LogisticRegression(), scale_numeric=kind == "scaled").fit(rows, y)
    encoded, sources = feature_names_of(pipe), source_features_of(pipe)
    assert len(encoded) == len(sources)
    assert all(e == s or e.startswith(s + "_") for e, s in zip(encoded, sources))
    assert sources.count("Contract") == 3

    X = np.asarray(pipe[:-1].transform(rows), dtype=float)
    full = modeling.shap_values_of(pipe.named_steps["model"], X, X)
    grouped, names = modeling.by_source_feature(full, sources)
    assert names.count("Contract") == 1
    np.testing.assert_allclose(grouped.sum(axis=1), full.sum(axis=1))
    contract = [j for j, s in enumerate(sources) if s == "Contract"]
    np.testing.assert_allclose(grouped[:, names.index("Contract")], full[:, contract].sum(axis=1))
