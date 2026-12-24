"""Roadmap Q5: the README's headline result numbers must match the shipped results.

The README once quoted results from an older cost basis and nothing noticed. This test reads
the committed results and fails when the README disagrees or repeats a replaced figure.
"""
import json
import os

from churn_intel import artifacts

README = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "README.md")

SNAPSHOT = os.path.join(os.path.dirname(README), "models", "results_snapshot.json")

# Headline figures of the cost model that DEC-022 replaced.
STALE_FIGURES = ("32,321", "75,439", "43,118", "125,093")


def expected_figures(results: dict) -> dict[str, str]:
    test, chosen = results["final_evaluation"], results["decision"]["at_locked"]
    figures = {
        "test profit": f"{test['test_profit_at_threshold']:,.0f}",
        "test profit when everybody is contacted": f"{test['test_profit_contact_everybody']:,.0f}",
        "test ROC-AUC": f"{test['test_roc_auc']}",
        "validation profit": f"{chosen['profit']:,.0f}",
        "share of customers contacted": f"{chosen['contacted_share']:.1%}",
    }
    for m in results["models"]:
        figures[f"log loss of {m['name']}"] = f"{m['log_loss_mean']:.4f} ± {m['log_loss_std']:.4f}"
        figures[f"profit of {m['name']}"] = f"{m['profit']:,.0f}"
    return figures


def readme_problems(text: str, results: dict) -> list[str]:
    """Human-readable list of disagreements (empty means consistent)."""
    return [
        f"README does not state the {label} ({figure})"
        for label, figure in expected_figures(results).items() if figure not in text
    ] + [f"README still quotes the stale figure {f}" for f in STALE_FIGURES if f in text]


def _results():
    with open(SNAPSHOT, encoding="utf-8") as fh:
        return json.load(fh)


def test_readme_numbers_match_the_shipped_results():
    with open(README, encoding="utf-8") as fh:
        assert readme_problems(fh.read(), _results()) == []


def test_the_results_belong_to_the_shipped_artifact():
    _, threshold, metadata = artifacts.load_artifact()
    results = _results()
    assert metadata["final_evaluation"] == results["final_evaluation"]
    assert (metadata["model_name"], threshold) == (results["best_model"], results["best_threshold"])


def test_checker_catches_stale_and_missing_numbers():
    results = _results()
    good = " ".join(expected_figures(results).values())
    assert readme_problems(good, results) == []
    assert readme_problems(good + " 32,321", results) == ["README still quotes the stale figure 32,321"]
    profit = f"{results['final_evaluation']['test_profit_at_threshold']:,.0f}"
    assert any("test profit (" in p for p in readme_problems(good.replace(profit, ""), results))
