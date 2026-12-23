"""
export_decision_parity.py - write the reference values the browser's decision model must match.

The site computes profit curves in the browser (DEC-011). This script runs the Python
functions on the same inputs and records the answers in tests/fixtures/decision_parity.json:

    python backend/export_decision_parity.py

Run it after a retrain or a change to decision.py. tests/test_decision_parity.py fails when
the file is stale, and src/lib/decision.test.ts fails when the browser disagrees with it.
"""
import json
import math
import sys
from pathlib import Path

from churn_intel.config import THRESHOLD_GRID
from churn_intel.decision import (
    baselines,
    break_even_threshold,
    choose_threshold,
    locked_threshold,
    profit_curve,
    profit_range,
)
from churn_intel.pipeline import SAVE_RATES, save_rate_sweep

REPO = Path(__file__).resolve().parent.parent
SNAPSHOT = REPO / "models" / "results_snapshot.json"
OUTPUT = REPO / "tests" / "fixtures" / "decision_parity.json"

COLUMNS = ["threshold", "tp", "fp", "contacted", "contacted_share", "precision", "recall", "profit"]

# Predictions that sit exactly on grid thresholds: >= and > give different answers here.
ON_GRID = {
    "y_true": [0, 1, 0, 1, 0, 1, 1, 0],
    "probs": [0.07, 0.07, 0.29, 0.29, 0.57, 0.58, 0.99, 0.01],
}
# Contacting the last two as well earns 20 and costs 20: the higher threshold must win.
EQUAL_PROFIT = {"y_true": [1, 1, 0], "probs": [0.9, 0.5, 0.5]}
NO_CHURNERS = {"y_true": [0, 0, 0], "probs": [0.2, 0.5, 0.8]}


def build_case(name, source, data, value, offer_cost, save_rate, max_contacts) -> dict:
    y, p = data["y_true"], data["probs"]
    curve = profit_curve(y, p, value, offer_cost, save_rate)
    locked = profit_curve(y, p, value, offer_cost, save_rate,
                          [locked_threshold(value, offer_cost, save_rate)])[0]
    line = break_even_threshold(value, offer_cost, save_rate)
    best = choose_threshold(curve)
    limited = choose_threshold(curve, max_contacts=max_contacts)
    return {
        "name": name,
        "input": source,
        "value": value,
        "offer_cost": offer_cost,
        "save_rate": save_rate,
        "max_contacts": max_contacts,
        "columns": COLUMNS,
        "rows": [[row[c] for c in COLUMNS] for row in curve],
        "break_even": line if math.isfinite(line) else None,
        "locked_threshold": locked_threshold(value, offer_cost, save_rate),
        "best": best and best["threshold"],
        "best_within_budget": limited and limited["threshold"],
        "contact_everybody": baselines(y, value, offer_cost, save_rate)["contact_everybody"],
        "locked_range": profit_range(locked, len(y), value, offer_cost, save_rate),
        "sweep": save_rate_sweep(y, p, value, offer_cost),
    }


def build_record(snapshot: dict) -> dict:
    oof = snapshot["validation_oof"]
    return {
        "grid": [float(t) for t in THRESHOLD_GRID],
        "save_rates": list(SAVE_RATES),
        "cases": [
            build_case("real predictions, the run's own values", "snapshot", oof,
                       snapshot["cost_fn"], snapshot["cost_fp"], snapshot["save_rate"], 1000),
            build_case("real predictions, fractional values", "snapshot", oof, 123.45, 6.7, 0.37, 333),
            build_case("real predictions, offers that never pay", "snapshot", oof, 100, 90, 0.5, 1000),
            build_case("probabilities exactly on a threshold", ON_GRID, ON_GRID, 100, 7, 1.0, 3),
            build_case("equal profit at two thresholds", EQUAL_PROFIT, EQUAL_PROFIT, 20, 10, 1.0, 2),
            build_case("no churners at all", NO_CHURNERS, NO_CHURNERS, 100, 1, 0.3, 2),
        ],
    }


def render(record: dict) -> str:
    return json.dumps(record, separators=(",", ":"), allow_nan=False) + "\n"


def main() -> int:
    record = build_record(json.loads(SNAPSHOT.read_text(encoding="utf-8")))
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(render(record), encoding="utf-8", newline="\n")
    print(f"wrote {OUTPUT} ({len(record['cases'])} cases)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
