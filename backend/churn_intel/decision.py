"""decision.py — who to contact, and what that is expected to earn (DEC-013).

Contacting a customer costs `offer_cost` whether or not they were leaving. It
earns `value` only when the customer was going to churn AND the offer works,
which happens with probability `save_rate`:

    profit = TP * save_rate * value - (TP + FP) * offer_cost

"Contact nobody" is therefore 0. An earlier version charged only for offers sent to
loyal customers and assumed every offer works (DEC-003, replaced by DEC-013).

`save_rate` never has a default. The dataset holds no evidence about it, so a
caller has to state the assumption.

The closed-form threshold needs calibrated probabilities (see calibration.py).
"""

import math

import numpy as np

from .config import RANDOM_STATE, THRESHOLD_GRID

Z95 = 1.959963984540054  # two-sided 95% point of the normal distribution


def _check_economics(value, offer_cost, save_rate):
    if not (math.isfinite(value) and value >= 0):
        raise ValueError(f"value must be a finite number >= 0, got {value!r}")
    if not (math.isfinite(offer_cost) and offer_cost >= 0):
        raise ValueError(f"offer_cost must be a finite number >= 0, got {offer_cost!r}")
    if not 0 <= save_rate <= 1:
        raise ValueError(f"save_rate must be between 0 and 1, got {save_rate!r}")


def _check_predictions(y_true, y_prob):
    y = np.asarray(y_true).astype(int)
    p = np.asarray(y_prob, dtype=float)
    if y.ndim != 1 or y.shape != p.shape or len(y) == 0:
        raise ValueError("y_true and y_prob must be non-empty and the same length")
    return y, p


def break_even_threshold(value, offer_cost, save_rate) -> float:
    """Churn probability at which contacting a customer pays for itself.

    Returns infinity when no customer is worth contacting, i.e. when even a
    certain churner earns back less than the offer costs.
    """
    _check_economics(value, offer_cost, save_rate)
    gain = save_rate * value
    if gain == 0 or offer_cost > gain:
        return math.inf
    return offer_cost / gain


def locked_threshold(value, offer_cost, save_rate, grid=None) -> float:
    """The break-even probability moved to the nearest grid point (DEC-022).

    1.0, which no calibrated probability reaches, when no customer is worth
    contacting.
    """
    grid = THRESHOLD_GRID if grid is None else np.asarray(grid, dtype=float)
    line = break_even_threshold(value, offer_cost, save_rate)
    if line > grid[-1]:
        return 1.0
    return float(grid[int(np.argmin(np.abs(grid - line)))])


def _counts(y, p, grid):
    """(tp, contacted) at every grid threshold, contacting where p >= t."""
    reached = np.searchsorted(grid, p, side="right")  # grid points at or below p
    size = len(grid) + 1
    # A customer that reaches k grid points is contacted at grid[0..k-1].
    contacted = np.bincount(reached, minlength=size)[::-1].cumsum()[::-1][1:]
    tp = np.bincount(reached[y == 1], minlength=size)[::-1].cumsum()[::-1][1:]
    return tp, contacted


def profit_curve(y_true, y_prob, value, offer_cost, save_rate, grid=None) -> list[dict]:
    """Expected profit and share contacted at every threshold on the grid."""
    _check_economics(value, offer_cost, save_rate)
    y, p = _check_predictions(y_true, y_prob)
    grid = THRESHOLD_GRID if grid is None else np.asarray(grid, dtype=float)
    tp, contacted = _counts(y, p, grid)
    profit = tp * save_rate * value - contacted * offer_cost
    churners = int(y.sum())
    return [
        {
            "threshold": float(t),
            "tp": int(a),
            "fp": int(n - a),
            "contacted": int(n),
            "contacted_share": float(n / len(y)),
            "precision": float(a / n) if n else 0.0,
            "recall": float(a / churners) if churners else 0.0,
            "profit": float(m),
        }
        for t, a, n, m in zip(grid, tp, contacted, profit)
    ]


def choose_threshold(curve, max_contacts=None, min_precision=None):
    """The most profitable row of `curve` that respects the limits.

    Returns None for "contact nobody": no allowed threshold earns more than 0.
    Customers who share a score are contacted together or not at all, so the
    budget is never exceeded. Equal profit goes to the higher threshold, which
    contacts fewer people.
    """
    allowed = [
        r for r in curve
        if r["contacted"] > 0
        and (max_contacts is None or r["contacted"] <= max_contacts)
        and (min_precision is None or r["precision"] >= min_precision)
    ]
    best = max(allowed, key=lambda r: (r["profit"], r["threshold"]), default=None)
    return best if best is not None and best["profit"] > 0 else None


def baselines(y_true, value, offer_cost, save_rate) -> dict:
    """Profit of the two policies that need no model."""
    _check_economics(value, offer_cost, save_rate)
    y = np.asarray(y_true).astype(int)
    return {
        "contact_nobody": 0.0,
        "contact_everybody": float(y.sum() * save_rate * value - len(y) * offer_cost),
    }


def profit_range(row, customers, value, offer_cost, save_rate) -> list[float]:
    """95% range of the profit in one `profit_curve` row, without resampling.

    Every customer adds one of three amounts: `save_rate * value - offer_cost` (a contacted
    churner), `-offer_cost` (a contacted loyal customer) or 0. The counts therefore fix the
    spread of the total, and the normal approximation gives the range. It answers the same
    question as `bootstrap_decision`, fast enough to follow a visitor's inputs, and leaves
    out the same thing: refitting the model or the calibration would widen it.
    """
    _check_economics(value, offer_cost, save_rate)
    kept = save_rate * value - offer_cost
    squares = row["tp"] * kept * kept + row["fp"] * offer_cost * offer_cost
    spread = math.sqrt(max(0.0, squares - row["profit"] * row["profit"] / customers))
    return [row["profit"] - Z95 * spread, row["profit"] + Z95 * spread]


def bootstrap_decision(y_true, y_prob, value, offer_cost, save_rate, threshold,
                       n_boot=1000, level=0.95, seed=RANDOM_STATE, grid=None) -> dict:
    """Percentile intervals from resampling customers with replacement.

    `profit` is the profit at the fixed `threshold`; `best_threshold` is the
    threshold each resample would have picked for itself. Both leave out the
    uncertainty from refitting the model or the calibration, so the real
    uncertainty is wider. A resample where nothing pays has no threshold; it is
    counted in `contact_nobody_share` and left out of that interval.
    """
    _check_economics(value, offer_cost, save_rate)
    y, p = _check_predictions(y_true, y_prob)
    grid = THRESHOLD_GRID if grid is None else np.asarray(grid, dtype=float)
    rng = np.random.default_rng(seed)
    gain = np.where(p >= threshold, y * save_rate * value - offer_cost, 0.0)

    profits, picks = np.empty(n_boot), []
    for i in range(n_boot):
        idx = rng.integers(0, len(y), len(y))
        profits[i] = gain[idx].sum()
        tp, contacted = _counts(y[idx], p[idx], grid)
        curve = tp * save_rate * value - contacted * offer_cost
        if curve.max() > 0:
            picks.append(grid[len(grid) - 1 - int(np.argmax(curve[::-1]))])

    tail = 100 * (1 - level) / 2

    def interval(values):
        return [float(v) for v in np.percentile(values, [tail, 100 - tail])]

    return {
        "level": level,
        "n_boot": n_boot,
        "profit": interval(profits),
        "best_threshold": interval(picks) if picks else None,
        "contact_nobody_share": 1 - len(picks) / n_boot,
    }
