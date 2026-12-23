"""calibration.py — turn model scores into probabilities, and check the result.

The models train with class weights, which push every score up: a score of 0.5
does not mean one customer in two leaves. The decision rule in decision.py
compares a probability with a cost ratio, so it needs calibrated input.

The calibrator is fitted on out-of-fold scores of the training split only.
"""

import numpy as np
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss
from sklearn.model_selection import StratifiedKFold

from .config import N_SPLITS, RANDOM_STATE

METHODS = ("logistic", "isotonic")
_EPS = 1e-6


def _logit(p):
    p = np.clip(np.asarray(p, dtype=float), _EPS, 1 - _EPS)
    return np.log(p / (1 - p))


def logistic_params(scores, y_true) -> dict:
    """The logistic calibrator as plain numbers, so the artifact can store it."""
    # C is large on purpose: two parameters, no shrinkage wanted.
    y = np.asarray(y_true).astype(int)
    model = LogisticRegression(C=1e6).fit(_logit(scores).reshape(-1, 1), y)
    return {"method": "logistic", "slope": float(model.coef_[0, 0]),
            "intercept": float(model.intercept_[0])}


def apply_logistic(scores, params: dict):
    """Calibrated probabilities for raw scores, from logistic_params()."""
    return 1 / (1 + np.exp(-(params["intercept"] + params["slope"] * _logit(scores))))


def fit_calibrator(scores, y_true, method="logistic"):
    """Returns a function that maps raw scores to calibrated probabilities."""
    s = np.asarray(scores, dtype=float)
    y = np.asarray(y_true).astype(int)
    if method == "logistic":
        params = logistic_params(s, y)
        return lambda x: apply_logistic(x, params)
    if method == "isotonic":
        iso = IsotonicRegression(y_min=0.0, y_max=1.0, out_of_bounds="clip").fit(s, y)
        return lambda x: iso.predict(np.asarray(x, dtype=float))
    raise ValueError(f"method must be one of {METHODS}, got {method!r}")


def cross_calibrate(scores, y_true, method="logistic", n_splits=N_SPLITS, seed=RANDOM_STATE):
    """Calibrated probabilities where no customer helped fit their own calibrator."""
    s = np.asarray(scores, dtype=float)
    y = np.asarray(y_true).astype(int)
    out = np.empty(len(s))
    folds = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=seed)
    for fit_idx, held_idx in folds.split(s, y):
        out[held_idx] = fit_calibrator(s[fit_idx], y[fit_idx], method)(s[held_idx])
    return out


def reliability(y_true, y_prob, n_bins=10) -> dict:
    """Mean predicted probability against the observed churn rate, in bins that
    hold (nearly) equal numbers of customers, plus two overall scores."""
    y = np.asarray(y_true).astype(int)
    p = np.asarray(y_prob, dtype=float)
    bins = []
    for idx in np.array_split(np.argsort(p, kind="stable"), n_bins):
        if len(idx) == 0:
            continue
        predicted, observed = float(p[idx].mean()), float(y[idx].mean())
        bins.append({"n": len(idx), "predicted": predicted, "observed": observed,
                     "gap": abs(predicted - observed)})
    return {
        "bins": bins,
        "max_gap": max(b["gap"] for b in bins),
        "brier": float(brier_score_loss(y, p)),
        "log_loss": float(log_loss(y, np.clip(p, _EPS, 1 - _EPS), labels=[0, 1])),
    }
