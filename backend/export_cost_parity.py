"""
export_cost_parity.py - write the reference values the browser's cost curves must match.

The dashboard computes its cost curves in the browser (DEC-011). This script runs the Python
functions on the same inputs and records the answers in tests/fixtures/cost_parity.json:

    python backend/export_cost_parity.py

Run it after a retrain or a change to costs.py. tests/test_cost_parity.py fails when the
file is stale, and src/lib/costCurve.test.ts fails when the browser disagrees with it.
"""
import json
import sys
from pathlib import Path

from churn_intel.config import DEFAULT_COST_RATIOS, THRESHOLD_GRID
from churn_intel.costs import cost_sensitivity_curve, cost_threshold_curve

REPO = Path(__file__).resolve().parent.parent
SNAPSHOT = REPO / "models" / "results_snapshot.json"
OUTPUT = REPO / "tests" / "fixtures" / "cost_parity.json"

COLUMNS = ["threshold", "precision", "recall", "f1", "tp", "fp", "fn", "tn", "cost"]

# Predictions that sit exactly on grid thresholds: >= and > give different answers here.
ON_GRID = {
    "y_true": [0, 1, 0, 1, 0, 1, 1, 0],
    "probs": [0.07, 0.07, 0.29, 0.29, 0.57, 0.58, 0.99, 0.01],
}
# 32 and 96 flagged customers give precisions of 1/32 and 3/32, whose fifth decimal is an
# exact tie: Python rounds it to even (0.0312, 0.0938), a naive port rounds it up.
ROUNDING_TIES = {
    "y_true": [1] + [0] * 31 + [1, 1] + [0] * 62,
    "probs": [0.9] * 32 + [0.4] * 64,
}
NO_CHURNERS = {"y_true": [0, 0, 0], "probs": [0.2, 0.5, 0.8]}


def build_case(name: str, source, data: dict, cost_fn: float, cost_fp: float) -> dict:
    curve = cost_threshold_curve(data["y_true"], data["probs"], cost_fn, cost_fp)
    return {
        "name": name,
        "input": source,
        "cost_fn": cost_fn,
        "cost_fp": cost_fp,
        "columns": COLUMNS,
        "rows": [[row[c] for c in COLUMNS] for row in curve],
        "optimal_threshold": min(curve, key=lambda r: r["cost"])["threshold"],
        "sensitivity": cost_sensitivity_curve(data["y_true"], data["probs"], cost_fp),
    }


def build_record(snapshot: dict) -> dict:
    oof = snapshot["validation_oof"]
    return {
        "grid": [float(t) for t in THRESHOLD_GRID],
        "ratios": list(DEFAULT_COST_RATIOS),
        "cases": [
            build_case("real predictions, the run's own costs", "snapshot", oof,
                       snapshot["cost_fn"], snapshot["cost_fp"]),
            build_case("real predictions, fractional costs", "snapshot", oof, 12.35, 0.7),
            build_case("probabilities exactly on a threshold", ON_GRID, ON_GRID, 10, 3),
            build_case("precision that is an exact rounding tie", ROUNDING_TIES, ROUNDING_TIES, 5, 1),
            build_case("no churners at all", NO_CHURNERS, NO_CHURNERS, 10, 1),
        ],
    }


def render(record: dict) -> str:
    return json.dumps(record, separators=(",", ":")) + "\n"


def main() -> int:
    record = build_record(json.loads(SNAPSHOT.read_text(encoding="utf-8")))
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(render(record), encoding="utf-8", newline="\n")
    print(f"wrote {OUTPUT} ({len(record['cases'])} cases)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
