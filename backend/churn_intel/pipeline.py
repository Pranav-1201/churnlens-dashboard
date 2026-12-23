"""pipeline.py — run_pipeline() orchestration.

Correctness contract (Phase 1 fix pass, see AUDIT.md):
  * Every model is a single sklearn Pipeline (engineer -> encode -> model) built in
    features.py — the same object used verbatim at inference. No hand-rolled
    get_dummies/reindex anywhere (fixes §3.A / brief #8 by construction).
  * The winning model is chosen ONLY on repeated out-of-fold predictions over the
    training split, by the rule in DEC-022. The threshold is not searched for: it is
    the break-even probability of the decision model (decision.py).
  * Probabilities are calibrated (calibration.py). Everything shown for validation uses
    cross-calibrated values; the test set and single customers use the deployed calibrator.
  * Costs come from the training split. The test set is scored once per run, for the
    selected model only.
  * Per-customer SHAP rows are mapped back by index LABEL, not position (§4.E).
  * Risk bands derive from the actual decision threshold (§4.F).
"""

import logging
import warnings
from datetime import datetime, timezone
from typing import Callable, Optional

import numpy as np
import pandas as pd
import sklearn
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    precision_recall_curve,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

from .artifacts import _git_commit, save_artifact
from .calibration import apply_logistic, logistic_params, reliability
from .config import RANDOM_STATE, SAVE_RATE, TEST_SIZE
from .costs import (
    business_cost,
    cost_sensitivity_curve,
    cost_threshold_curve,
    derive_costs,
)
from .data import clean_data, compute_eda_summary
from .decision import (
    baselines,
    bootstrap_decision,
    break_even_threshold,
    choose_threshold,
    locked_threshold,
    profit_curve,
)
from .features import engineer_features, feature_names_of, risk_level
from .modeling import _shap_matrix, build_model_zoo, select_model, validate_model

logger = logging.getLogger(__name__)

SAVE_RATES = (0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0)


def _thin(columns: dict, max_points: int = 200) -> list[dict]:
    """At most max_points evenly spaced real points of a curve, both ends included."""
    n = len(next(iter(columns.values())))
    keep = np.unique(np.linspace(0, n - 1, min(n, max_points)).round().astype(int))
    return [{k: round(float(v[i]), 4) for k, v in columns.items()} for i in keep]


def _decision_report(y, probs, value, offer_cost, save_rate, threshold) -> dict:
    """What the decision model says about the validation customers."""
    curve = profit_curve(y, probs, value, offer_cost, save_rate)
    line = break_even_threshold(value, offer_cost, save_rate)
    sweep = []
    for s in SAVE_RATES:
        t = locked_threshold(value, offer_cost, s)
        at = profit_curve(y, probs, value, offer_cost, s, grid=[t])[0]
        sweep.append({"save_rate": s, **at,
                      "contact_everybody": baselines(y, value, offer_cost, s)["contact_everybody"]})
    return {
        "source": "validation_oof",
        "value": value,
        "offer_cost": offer_cost,
        "save_rate": save_rate,
        "save_rate_basis": "example assumption, not measured",
        "break_even": line if np.isfinite(line) else None,
        "locked_threshold": threshold,
        "at_locked": profit_curve(y, probs, value, offer_cost, save_rate, grid=[threshold])[0],
        "empirical_best": choose_threshold(curve),
        "baselines": baselines(y, value, offer_cost, save_rate),
        "interval": bootstrap_decision(y, probs, value, offer_cost, save_rate, threshold),
        "interval_note": "Resampled customers only. Refitting the model or the calibration "
                         "would widen these ranges.",
        "save_rate_sweep": sweep,
    }


def run_pipeline(
    df: pd.DataFrame,
    progress_callback: Optional[Callable[[int, str], None]] = None,
    artifact_path: Optional[str] = None,
    cost_fn: Optional[int] = None,
    cost_fp: Optional[int] = None,
    save_rate: float = SAVE_RATE,
    n_repeats: int = 1,
    model_names: Optional[list[str]] = None,
) -> dict:
    """Validate the models, pick one (DEC-022) and report on it.

    `cost_fn` is the value kept when a leaving customer stays, `cost_fp` what one offer
    costs. `n_repeats` repeats the cross-validation with new splits. `model_names` limits
    the run to some of the models.
    """
    def progress(pct: int, msg: str):
        if progress_callback:
            progress_callback(pct, msg)

    results = {}
    # Rows are looked up by label below, so every label has to be unique.
    df = df.reset_index(drop=True)

    try:
        progress(5, "Computing EDA summary")
        results["eda"] = compute_eda_summary(df)

        progress(12, "Cleaning data")
        df_clean = clean_data(df)
        if len(df_clean) == 0:
            raise ValueError("Dataset became empty after cleaning")

        y_all = df_clean["Churn"].values.astype(int)
        X_all = df_clean.drop(columns=["Churn"])

        progress(20, "Splitting train / test sets")
        X_train, X_test, y_train, y_test = train_test_split(
            X_all, y_all, test_size=TEST_SIZE, random_state=RANDOM_STATE, stratify=y_all,
        )

        # Costs are DERIVED (CLV-based), from the training customers only. The raw rows are
        # used because clean_data recodes Churn; it keeps the row labels. An explicit
        # cost_fn/cost_fp still overrides (e.g. a user's what-if).
        derived_fn, derived_fp, cost_derivation = derive_costs(df.loc[X_train.index])
        cost_fn = derived_fn if cost_fn is None else cost_fn
        cost_fp = derived_fp if cost_fp is None else cost_fp
        results["cost_derivation"] = cost_derivation

        num_negative = int((y_train == 0).sum())
        num_positive = int((y_train == 1).sum())
        scale_pos_weight = num_negative / num_positive

        # Categorical columns after feature engineering (for CatBoost)
        engineered_sample = engineer_features(X_train.head(50))
        cat_cols = engineered_sample.select_dtypes(include=["object", "str", "category"]).columns.tolist()

        zoo = [m for m in build_model_zoo(scale_pos_weight, cat_cols)
               if model_names is None or m[0] in model_names]
        threshold = locked_threshold(cost_fn, cost_fp, save_rate)

        # ── Validate each model ──────────────────────────────────────────────
        # Model fitting is noisy (sklearn convergence/deprecation warnings);
        # scoped to this loop only, not a process-wide filter.
        model_results, validated = [], {}
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            for name, pct, builder in zoo:
                progress(pct, f"Validating {name} (out-of-fold)")
                try:
                    val = validate_model(builder, X_train, y_train, n_repeats)
                except Exception as e:
                    logger.exception("[FAIL] %s failed: %s", name, e)
                    continue
                at = profit_curve(y_train, val["probs"], cost_fn, cost_fp, save_rate, [threshold])[0]
                validated[name] = (builder, val)
                model_results.append({
                    "name": name,
                    "threshold": threshold,
                    "profit": round(at["profit"], 2),
                    "contacted_share": round(at["contacted_share"], 4),
                    "cost": business_cost(y_train, (val["probs"] >= threshold).astype(int),
                                          cost_fn, cost_fp),
                    "cost_basis": "validation_oof",
                    "log_loss_mean": round(float(np.mean(val["log_losses"])), 5),
                    "log_loss_std": round(float(np.std(val["log_losses"])), 5),
                    "cv_scores": [round(a, 4) for a in val["aucs"]],
                    "cv_mean": round(float(np.mean(val["aucs"])), 4),
                    "cv_std": round(float(np.std(val["aucs"])), 4),
                    "max_calibration_gap": round(reliability(y_train, val["probs"])["max_gap"], 4),
                })
                logger.info("[OK] %s: log_loss=%s, cv_auc=%s, profit=%s", name,
                            model_results[-1]["log_loss_mean"], model_results[-1]["cv_mean"],
                            model_results[-1]["profit"])

        if not model_results:
            raise RuntimeError("All models failed to train")

        # ── Selection on repeated validation (DEC-022). Test set untouched. ──
        progress(84, "Selecting the model on validation")
        best = select_model(model_results)
        ranked = sorted(model_results, key=lambda m: m["log_loss_mean"])
        others = [m["name"] for m in ranked if m["name"] != best["name"]]
        for m in model_results:
            m["status"] = ("Selected" if m["name"] == best["name"]
                           else "Runner-up" if m["name"] == others[0] else "Evaluated")
        results["selection"] = {
            "metric": "log loss of calibrated out-of-fold probabilities",
            "rule": "The simplest model within one standard deviation of the best mean.",
            "lowest_log_loss": ranked[0]["name"],
            "n_repeats": n_repeats,
        }

        builder, val = validated[best["name"]]
        oof_probs = val["probs"]
        calibration = logistic_params(val["raw"], y_train)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            best_model_obj = builder().fit(X_train, y_train)

        # ── Final evaluation: the locked model, calibrator and threshold ─────
        probs_test_best = apply_logistic(best_model_obj.predict_proba(X_test)[:, 1], calibration)
        y_pred_final = (probs_test_best >= threshold).astype(int)
        y_pred_default = (probs_test_best >= 0.5).astype(int)
        test_cost = business_cost(y_test, y_pred_final, cost_fn, cost_fp)
        test_cost_default = business_cost(y_test, y_pred_default, cost_fn, cost_fp)
        test_at = profit_curve(y_test, probs_test_best, cost_fn, cost_fp, save_rate, [threshold])[0]

        results["final_evaluation"] = {
            "model": best["name"],
            "threshold": threshold,
            "test_profit_at_threshold": round(test_at["profit"], 2),
            "test_profit_contact_everybody": round(
                baselines(y_test, cost_fn, cost_fp, save_rate)["contact_everybody"], 2),
            "test_contacted_share": round(test_at["contacted_share"], 4),
            "test_precision": round(test_at["precision"], 4),
            "test_recall": round(test_at["recall"], 4),
            "test_accuracy": round(float(accuracy_score(y_test, y_pred_final)), 4),
            "test_max_calibration_gap": round(reliability(y_test, probs_test_best)["max_gap"], 4),
            "test_cost_at_threshold": test_cost,
            "test_cost_at_default_0_5": test_cost_default,
            "test_savings_vs_default": test_cost_default - test_cost,
            "test_roc_auc": round(float(roc_auc_score(y_test, probs_test_best)), 4),
            "test_pr_auc": round(float(average_precision_score(y_test, probs_test_best)), 4),
            "test_confusion_matrix_at_threshold": confusion_matrix(y_test, y_pred_final).tolist(),
            "protocol": (
                "Model, calibration and costs come from the training split only; the "
                "threshold is the break-even probability. No test score influenced them. "
                "Earlier versions of this project scored the same held-out rows, so these "
                "figures are a check, not a fresh confirmation."
            ),
        }
        logger.info("FINAL: %s @ t=%s -> test_profit=%s", best["name"], threshold, test_at["profit"])

        results["models"] = model_results
        results["best_model"] = best["name"]
        results["best_threshold"] = threshold
        results["cost_fn"] = cost_fn
        results["cost_fp"] = cost_fp
        results["save_rate"] = save_rate

        # ── Curves from the selected model's calibrated out-of-fold predictions.
        #    (y_true, probs) ship too, so the browser can recompute every curve for
        #    the values a visitor enters, WITHOUT retraining.
        results["validation_oof"] = {
            "model": best["name"],
            "y_true": [int(v) for v in y_train],
            "probs": [float(p) for p in oof_probs],
            "note": "Calibrated out-of-fold predictions over the training split (leakage-free).",
        }
        results["decision"] = _decision_report(y_train, oof_probs, cost_fn, cost_fp,
                                               save_rate, threshold)
        results["calibration"] = {
            **calibration,
            "before": reliability(y_train, val["raw"]),
            "after": reliability(y_train, oof_probs),
        }
        fpr, tpr, _ = roc_curve(y_train, oof_probs)
        precision, recall, _ = precision_recall_curve(y_train, oof_probs)
        results["roc_curve"] = {"source": "validation_oof", "points": _thin({"fpr": fpr, "tpr": tpr})}
        results["pr_curve"] = {"source": "validation_oof",
                               "base_rate": round(float(np.mean(y_train)), 4),
                               "points": _thin({"recall": recall, "precision": precision})}

        curve = cost_threshold_curve(y_train, oof_probs, cost_fn, cost_fp)
        results["threshold_curve"] = {
            "source": "validation_oof",
            "model": best["name"],
            "cost_fn": cost_fn,
            "cost_fp": cost_fp,
            "curve": curve,
            "optimal": min(curve, key=lambda row: row["cost"]),
            "locked_threshold": threshold,
        }
        results["cost_sensitivity"] = {
            "source": "validation_oof",
            "model": best["name"],
            "cost_fp": cost_fp,
            "points": cost_sensitivity_curve(y_train, oof_probs, cost_fp),
        }

        # ── SHAP (global + per-customer), fixed label-based attribution ─────
        progress(88, "Computing SHAP values")
        feature_names = feature_names_of(best_model_obj)
        try:
            shap_vals, shap_names = _shap_matrix(
                best_model_obj, X_test, max_rows=100, X_background_raw=X_train.iloc[:100])
            mean_abs = np.abs(shap_vals).mean(axis=0)
            results["shap_global"] = [
                {"feature": f, "importance": round(float(v), 6)}
                for f, v in sorted(zip(shap_names, mean_abs), key=lambda x: -x[1])
            ]

            progress(93, "Computing per-customer SHAP values")
            customer_shap = []
            n_rows = shap_vals.shape[0]
            for i in range(n_rows):
                label = X_test.index[i]                     # original index LABEL
                row = df_clean.loc[label].to_dict()          # label-based lookup (§4.E)
                prob = float(probs_test_best[i])
                customer_shap.append({
                    "index": i,
                    "customer": {
                        k: (int(v) if isinstance(v, (np.integer, bool))
                            else float(v) if isinstance(v, np.floating)
                            else v)
                        for k, v in row.items()
                    },
                    "probability": round(prob, 4),
                    "prediction": int(prob >= threshold),
                    "risk_level": risk_level(prob, threshold),
                    "threshold_used": threshold,
                    "shap_values": {
                        shap_names[j]: round(float(shap_vals[i, j]), 6)
                        for j in range(len(shap_names))
                    },
                })
            results["customer_shap"] = customer_shap
        except Exception as e:
            logger.exception("SHAP computation failed: %s", e)
            results["shap_global"] = []
            results["customer_shap"] = []

        progress(97, "Finalising results")
        results["feature_names"] = feature_names
        results["dataset_info"] = {
            "total_rows": int(len(df)),
            "train_size": int(len(X_train)),
            "test_size": int(len(X_test)),
            "n_features": int(len(feature_names)),
            "churn_rate": round(float(y_all.mean()), 4),
        }

        # ── Serialize the winning pipeline as ONE artifact with metadata ────
        if artifact_path:
            progress(99, "Saving model artifact")
            prep = Pipeline(best_model_obj.steps[:-1])
            background = prep.transform(X_train.iloc[:100])
            if not isinstance(background, np.ndarray):
                background = None  # CatBoost pipeline: no numeric background
            else:
                background = background.astype(float)
            metadata = {
                "model_name": best["name"],
                "threshold": threshold,
                "feature_names": feature_names,
                "trained_at": datetime.now(timezone.utc).isoformat(),
                "git_commit": _git_commit(),
                "sklearn_version": sklearn.__version__,
                "cost_fn": cost_fn,
                "cost_fp": cost_fp,
                "save_rate": save_rate,
                "calibration": calibration,
                "final_evaluation": results["final_evaluation"],
                "shap_background": background,
            }
            save_artifact(artifact_path, best_model_obj, threshold, metadata)
            logger.info("Artifact saved -> %s", artifact_path)

        progress(100, "Pipeline complete")
        return results

    except Exception as e:
        logger.exception("Pipeline failed: %s", e)
        raise RuntimeError(f"Pipeline failed: {e}") from e
