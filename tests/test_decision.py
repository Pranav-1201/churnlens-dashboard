"""The decision model: expected profit, contact threshold, limits, intervals."""
import inspect
import math

import numpy as np
import pytest

from churn_intel import decision
from churn_intel.decision import (
    baselines,
    bootstrap_decision,
    break_even_threshold,
    choose_threshold,
    profit_curve,
)

V, C = 730, 39


@pytest.fixture(scope="module")
def customers():
    """Labels drawn from known probabilities, so the scores are calibrated."""
    rng = np.random.default_rng(0)
    p = rng.beta(1, 3, 40_000)
    return (rng.random(len(p)) < p).astype(int), p


def test_profit_by_hand():
    # Three contacted at 0.5: two churners, one loyal customer.
    row = profit_curve([1, 1, 0, 1, 0], [0.9, 0.5, 0.6, 0.2, 0.1], 100, 10, 0.4, grid=[0.5])[0]
    assert (row["tp"], row["fp"], row["contacted"]) == (2, 1, 3)
    assert row["profit"] == pytest.approx(2 * 0.4 * 100 - 3 * 10)
    assert row["contacted_share"] == pytest.approx(0.6)


def test_matches_the_old_cost_model_when_every_offer_works(customers):
    y, p = (a[:2000] for a in customers)
    for row in profit_curve(y, p, V, C, 1.0)[::7]:
        contacted = p >= row["threshold"]
        old = ((y == 1) & ~contacted).sum() * V + ((y == 0) & contacted).sum() * C
        assert row["profit"] == pytest.approx(y.sum() * V - old - row["tp"] * C)


@pytest.mark.parametrize("save_rate", [0.2, 0.3, 0.6, 1.0])
def test_break_even_is_the_best_threshold_on_calibrated_scores(customers, save_rate):
    y, p = customers
    curve = profit_curve(y, p, V, C, save_rate)
    best = choose_threshold(curve)
    line = break_even_threshold(V, C, save_rate)
    assert best["threshold"] == pytest.approx(line, abs=0.05)
    at_line = min(curve, key=lambda r: abs(r["threshold"] - line))
    assert at_line["profit"] >= 0.99 * best["profit"]


def test_break_even_values_and_limits():
    assert break_even_threshold(730, 39, 1.0) == pytest.approx(0.0534, abs=1e-4)
    assert break_even_threshold(730, 39, 0.3) == pytest.approx(0.1781, abs=1e-4)
    assert break_even_threshold(100, 0, 0.5) == 0
    assert break_even_threshold(100, 50, 0.5) == 1
    assert break_even_threshold(100, 51, 0.5) == math.inf
    assert break_even_threshold(100, 10, 0) == math.inf


@pytest.mark.parametrize("args", [(-1, 1, 0.5), (1, -1, 0.5), (1, 1, 1.1),
                                  (1, 1, -0.1), (math.nan, 1, 0.5), (1, 1, math.nan)])
def test_impossible_economics_are_refused(args):
    with pytest.raises(ValueError):
        break_even_threshold(*args)


def test_the_save_rate_is_never_assumed():
    for name in ("break_even_threshold", "profit_curve", "baselines", "bootstrap_decision"):
        param = inspect.signature(getattr(decision, name)).parameters["save_rate"]
        assert param.default is inspect.Parameter.empty, name


def test_contact_nobody_when_offers_never_pay():
    curve = profit_curve([1, 0, 1], [0.9, 0.2, 0.8], 100, 90, 0.5)
    assert choose_threshold(curve) is None


def test_budget_is_never_exceeded_and_ties_stay_together():
    y, p = [1, 1, 1, 1, 0], [0.9, 0.6, 0.6, 0.6, 0.1]
    curve = profit_curve(y, p, 100, 1, 1.0)
    assert choose_threshold(curve)["contacted"] == 4
    assert choose_threshold(curve, max_contacts=3)["contacted"] == 1
    assert choose_threshold(curve, max_contacts=0) is None


def test_precision_floor():
    y, p = [1, 0, 1, 0, 0], [0.9, 0.7, 0.5, 0.3, 0.1]
    curve = profit_curve(y, p, 100, 1, 1.0)
    assert choose_threshold(curve)["contacted"] == 3
    assert choose_threshold(curve, min_precision=0.9)["contacted"] == 1


def test_equal_profit_contacts_fewer_people():
    # Contacting the last two as well earns 20 and costs 20: no gain.
    curve = profit_curve([1, 1, 0], [0.9, 0.5, 0.5], 20, 10, 1.0)
    assert choose_threshold(curve)["contacted"] == 1


def test_baselines():
    assert baselines([1, 0, 0, 0], 100, 10, 0.5) == {
        "contact_nobody": 0.0, "contact_everybody": 10.0}


def test_bootstrap_brackets_the_estimate_and_repeats(customers):
    y, p = (a[:3000] for a in customers)
    best = choose_threshold(profit_curve(y, p, V, C, 0.3))
    args = (y, p, V, C, 0.3, best["threshold"])
    a = bootstrap_decision(*args, n_boot=300)
    assert a == bootstrap_decision(*args, n_boot=300)
    assert a["profit"][0] < best["profit"] < a["profit"][1]
    assert a["best_threshold"][0] <= best["threshold"] <= a["best_threshold"][1]

    # Same spread as the textbook formula for a sum of independent customers.
    gain = np.where(p >= best["threshold"], y * 0.3 * V - C, 0.0)
    expected_width = 2 * 1.96 * gain.std() * math.sqrt(len(y))
    assert a["profit"][1] - a["profit"][0] == pytest.approx(expected_width, rel=0.2)


def test_bootstrap_reports_when_nothing_pays():
    out = bootstrap_decision([1, 0, 1], [0.9, 0.2, 0.8], 100, 90, 0.5, 0.5, n_boot=20)
    assert out["best_threshold"] is None
    assert out["contact_nobody_share"] == 1


def test_profit_range_agrees_with_resampling():
    rng = np.random.default_rng(0)
    p = rng.beta(1, 3, 4000)
    y = (rng.random(4000) < p).astype(int)
    row = decision.profit_curve(y, p, 700, 40, 0.3, [0.19])[0]
    low, high = decision.profit_range(row, len(y), 700, 40, 0.3)
    boot = decision.bootstrap_decision(y, p, 700, 40, 0.3, 0.19, n_boot=2000)["profit"]
    assert low < row["profit"] < high
    assert (high - low) == pytest.approx(boot[1] - boot[0], rel=0.08)
    assert (low + high) / 2 == pytest.approx(sum(boot) / 2, rel=0.02)


def test_profit_range_by_hand_and_when_nobody_is_contacted():
    # Four customers earning +20, -10, 0 and 0: total 10, squares 500, spread sqrt(500 - 25).
    row = {"tp": 1, "fp": 1, "profit": 10.0}
    low, high = decision.profit_range(row, 4, 100, 10, 0.3)
    assert high - 10 == pytest.approx(1.959964 * 475 ** 0.5, rel=1e-6)
    assert 10 - low == pytest.approx(high - 10)
    assert decision.profit_range({"tp": 0, "fp": 0, "profit": 0.0}, 4, 100, 10, 0.3) == [0.0, 0.0]
