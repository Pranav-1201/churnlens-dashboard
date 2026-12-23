"""
export_optuna_history.py - record the REAL Optuna trial history from the exploratory notebook.

The Optuna page used to draw its "30 trials" chart from Math.random(). The notebook's
Section 20 already ran the study and printed every trial, so this script does not retrain
anything: it parses those recorded log lines out of the saved notebook output and writes
them to src/data/optuna_history.json, which the page plots.

    python backend/export_optuna_history.py

What the record is, and is not (it is copied into the JSON so the page can say it):
a Logistic Regression `C` search on the notebook's own 80% training split, scored by 5-fold
stratified cross-validated ROC-AUC. It is the notebook's exploratory study, not this
repository's pipeline, and it was not re-run.
"""
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
NOTEBOOK = REPO / "notebooks" / "Cuatomer_Churn_Model.ipynb"
OUTPUT = REPO / "src" / "data" / "optuna_history.json"

# Optuna's log line, with or without the ANSI colour codes the notebook output carries.
_TRIAL = re.compile(
    r"\[I (?P<when>\d{4}-\d{2}-\d{2}) [\d:,]+\].*?Trial (?P<n>\d+) finished with value: "
    r"(?P<value>[-+0-9.eE]+) and parameters: \{'C': (?P<c>[-+0-9.eE]+)\}"
)


def parse_trials(output_text: str) -> list[dict]:
    """Return one dict per recorded trial, in trial order. Raises if a trial number repeats
    or the sequence has a gap, because a silently shortened history would be a quiet lie."""
    trials = []
    for m in _TRIAL.finditer(output_text):
        trials.append(
            {
                "trial": int(m["n"]),
                "value": float(m["value"]),
                "C": float(m["c"]),
                "recorded_on": m["when"],
            }
        )
    trials.sort(key=lambda t: t["trial"])
    numbers = [t["trial"] for t in trials]
    if numbers != list(range(len(numbers))):
        raise ValueError(f"trial numbers are not 0..n-1 without gaps: {numbers}")
    return trials


def find_study_output(notebook: dict) -> str:
    """Text output of the cell that creates the study and runs it."""
    for cell in notebook["cells"]:
        source = "".join(cell.get("source", []))
        if cell.get("cell_type") == "code" and "optuna.create_study" in source:
            return "".join(
                "".join(o.get("text", [])) for o in cell.get("outputs", []) if "text" in o
            )
    raise ValueError("no notebook cell creates an Optuna study")


def build_record(notebook: dict) -> dict:
    trials = parse_trials(find_study_output(notebook))
    if not trials:
        raise ValueError("the study cell has no recorded trials")
    best = max(trials, key=lambda t: t["value"])
    return {
        "source": "notebooks/Cuatomer_Churn_Model.ipynb, Section 20 (recorded output, not re-run)",
        "recorded_on": trials[0]["recorded_on"],
        "model": "Logistic Regression",
        "search_space": {"C": {"low": 1e-4, "high": 10, "scale": "log"}},
        "metric": "ROC-AUC, mean of 5-fold stratified cross-validation on the notebook's 80% training split",
        "n_trials": len(trials),
        "best_trial": best["trial"],
        "best_value": best["value"],
        "best_C": best["C"],
        "trials": [{"trial": t["trial"], "value": t["value"], "C": t["C"]} for t in trials],
    }


def main() -> int:
    notebook = json.loads(NOTEBOOK.read_text(encoding="utf-8"))
    record = build_record(notebook)
    OUTPUT.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUTPUT} ({record['n_trials']} trials, best {record['best_value']:.4f} at C={record['best_C']:.4f})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
