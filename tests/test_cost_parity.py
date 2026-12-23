"""DEC-011. The browser computes the cost curves; Python stays the reference.

src/lib/costCurve.test.ts compares the browser with tests/fixtures/cost_parity.json. That
only means something while the file holds what the Python functions return today.
"""
import json

import export_cost_parity as exp


def _committed():
    return json.loads(exp.OUTPUT.read_text(encoding="utf-8"))


def test_committed_parity_file_equals_a_fresh_export():
    snapshot = json.loads(exp.SNAPSHOT.read_text(encoding="utf-8"))
    assert _committed() == json.loads(exp.render(exp.build_record(snapshot))), (
        "stale: run `python backend/export_cost_parity.py`, then the frontend tests"
    )


def test_the_edge_cases_really_contain_their_edge():
    """A reference file without the hard inputs would let a wrong port pass."""
    ties = exp.build_case("t", None, exp.ROUNDING_TIES, 5, 1)
    precisions = {row[1] for row in ties["rows"]}
    assert {0.0312} <= precisions

    on_grid = exp.build_case("g", None, exp.ON_GRID, 10, 3)
    flagged = {row[0]: row[4] + row[5] for row in on_grid["rows"]}
    assert flagged[0.07] == 7 and flagged[0.08] == 5
    assert flagged[0.29] == 5 and flagged[0.3] == 3
