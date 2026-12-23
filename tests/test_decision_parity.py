"""DEC-011. The browser computes the profit curves; Python stays the reference.

src/lib/decision.test.ts compares the browser with tests/fixtures/decision_parity.json. That
only means something while the file holds what the Python functions return today.
"""
import json

import export_decision_parity as exp


def test_committed_parity_file_equals_a_fresh_export():
    snapshot = json.loads(exp.SNAPSHOT.read_text(encoding="utf-8"))
    committed = json.loads(exp.OUTPUT.read_text(encoding="utf-8"))
    assert committed == json.loads(exp.render(exp.build_record(snapshot))), (
        "stale: run `python backend/export_decision_parity.py`, then the frontend tests"
    )


def test_the_edge_cases_really_contain_their_edge():
    """A reference file without the hard inputs would let a wrong port pass."""
    on_grid = exp.build_case("g", None, exp.ON_GRID, 100, 7, 1.0, 3)
    contacted = {row[0]: row[3] for row in on_grid["rows"]}
    assert contacted[0.07] == 7 and contacted[0.08] == 5
    assert contacted[0.29] == 5 and contacted[0.3] == 3

    tie = exp.build_case("t", None, exp.EQUAL_PROFIT, 20, 10, 1.0, 2)
    profit = {row[0]: row[7] for row in tie["rows"]}
    assert profit[0.5] == profit[0.9] == max(profit.values()) and tie["best"] == 0.9
