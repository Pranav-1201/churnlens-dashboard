"""Roadmap Q9. The Optuna page plots recorded trials, so the export must be exact.

Three layers: the parser on a small hand-built log (hermetic), the parser on the real
saved notebook, and the committed JSON the page imports (it must equal a fresh export,
so it cannot drift from the notebook it claims to come from).
"""
import json
from pathlib import Path

import pytest

import export_optuna_history as exp

REPO = Path(__file__).resolve().parent.parent

LOG = (
    "\x1b[32m[I 2026-07-07 09:52:52,630]\x1b[0m A new study created in memory with name: no-name-1\x1b[0m\n"
    "\x1b[32m[I 2026-07-07 09:52:52,748]\x1b[0m Trial 0 finished with value: 0.84 and parameters: "
    "{'C': 0.01}. Best is trial 0 with value: 0.84.\x1b[0m\n"
    "\x1b[32m[I 2026-07-07 09:52:52,900]\x1b[0m Trial 1 finished with value: 0.85 and parameters: "
    "{'C': 0.5}. Best is trial 1 with value: 0.85.\x1b[0m\n"
)


def test_parses_trials_in_order_with_their_values():
    trials = exp.parse_trials(LOG)
    assert [t["trial"] for t in trials] == [0, 1]
    assert [t["value"] for t in trials] == [0.84, 0.85]
    assert [t["C"] for t in trials] == [0.01, 0.5]
    assert trials[0]["recorded_on"] == "2026-07-07"


def test_a_gap_in_trial_numbers_is_an_error_not_a_shorter_history():
    gappy = LOG.replace("Trial 1 finished", "Trial 2 finished")
    with pytest.raises(ValueError, match="gaps"):
        exp.parse_trials(gappy)


def test_a_repeated_trial_number_is_an_error():
    dup = LOG + LOG.splitlines()[1] + "\n"
    with pytest.raises(ValueError, match="gaps"):
        exp.parse_trials(dup)


def test_the_real_notebook_holds_thirty_trials_and_the_recorded_best():
    notebook = json.loads(exp.NOTEBOOK.read_text(encoding="utf-8"))
    record = exp.build_record(notebook)
    assert record["n_trials"] == 30
    # The notebook printed "Best ROC-AUC: 0.8477" for this study.
    assert round(record["best_value"], 4) == 0.8477
    assert record["best_value"] == max(t["value"] for t in record["trials"])
    assert record["recorded_on"] == "2026-07-07"


def test_committed_json_equals_a_fresh_export():
    committed = json.loads((REPO / "src" / "data" / "optuna_history.json").read_text(encoding="utf-8"))
    notebook = json.loads(exp.NOTEBOOK.read_text(encoding="utf-8"))
    assert committed == exp.build_record(notebook)


def test_study_cell_missing_is_an_error():
    with pytest.raises(ValueError, match="no notebook cell"):
        exp.find_study_output({"cells": [{"cell_type": "code", "source": ["print(1)"], "outputs": []}]})
