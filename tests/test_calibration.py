"""Calibration: scores become probabilities, judged only on held-out customers."""
import numpy as np
import pytest

from churn_intel.calibration import METHODS, cross_calibrate, fit_calibrator, reliability


@pytest.fixture(scope="module")
def inflated():
    """True probabilities, and the scores a class-weighted model reports."""
    rng = np.random.default_rng(1)
    true_p = rng.beta(1, 3, 20_000)
    y = (rng.random(len(true_p)) < true_p).astype(int)
    odds = 2.8 * true_p / (1 - true_p)
    return y, odds / (1 + odds), true_p


@pytest.mark.parametrize("method", METHODS)
def test_removes_the_class_weight_inflation(inflated, method):
    y, scores, true_p = inflated
    assert reliability(y, scores)["max_gap"] > 0.15
    fixed = cross_calibrate(scores, y, method)
    assert reliability(y, fixed)["max_gap"] < 0.03
    assert np.abs(fixed - true_p).mean() < 0.02


def test_logistic_keeps_the_ranking(inflated):
    y, scores, _ = inflated
    fixed = fit_calibrator(scores, y)(scores)
    assert (np.diff(fixed[np.argsort(scores)]) >= 0).all()


def test_no_customer_helps_calibrate_themselves():
    # Pure noise. A calibrator that saw its own customers looks better than the
    # base rate; an honest one cannot.
    rng = np.random.default_rng(2)
    y = rng.integers(0, 2, 400)
    scores = rng.random(400)
    base = reliability(y, np.full(400, y.mean()))["brier"]
    assert reliability(y, fit_calibrator(scores, y, "isotonic")(scores))["brier"] < base
    assert reliability(y, cross_calibrate(scores, y, "isotonic"))["brier"] >= base


def test_reliability_by_hand():
    out = reliability([0, 1, 1, 1], [0.1, 0.3, 0.8, 1.0], n_bins=2)
    assert [b["n"] for b in out["bins"]] == [2, 2]
    assert out["bins"][0]["predicted"] == pytest.approx(0.2)
    assert out["bins"][0]["observed"] == pytest.approx(0.5)
    assert out["max_gap"] == pytest.approx(0.3)
    assert out["brier"] == pytest.approx((0.01 + 0.49 + 0.04 + 0) / 4)


def test_scores_of_exactly_zero_and_one_are_accepted(inflated):
    y, scores, _ = inflated
    out = fit_calibrator(scores, y)([0.0, 1.0])
    assert np.isfinite(out).all() and out[0] < out[1]


def test_unknown_method_is_refused():
    with pytest.raises(ValueError):
        fit_calibrator([0.1, 0.9], [0, 1], "magic")
