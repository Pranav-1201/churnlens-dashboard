"""derive_costs() computes the customer value and the offer cost from the data with the
documented formula. They are not the old fixed 10000/500."""
import os

import pandas as pd
import pytest

from churn_intel.config import GROSS_MARGIN, OFFER_DURATION_MONTHS, RETENTION_DISCOUNT
from churn_intel.costs import derive_costs

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                    "data", "telco_churn.csv")


@pytest.mark.skipif(not os.path.exists(DATA), reason="dataset missing")
def test_derive_costs_uses_the_documented_formula():
    df = pd.read_csv(DATA)
    fn, fp, d = derive_costs(df)

    assert d["method"] == "clv_derived"
    assert fn != 10000 or fp != 500, "costs must be derived, not the old constants"

    avg = float(pd.to_numeric(df["MonthlyCharges"], errors="coerce").mean())
    retained = pd.to_numeric(df.loc[df["Churn"].str.lower() == "no", "tenure"], errors="coerce")
    lifetime = float(retained.mean())

    assert fn == round(avg * lifetime * GROSS_MARGIN)
    assert fp == round(RETENTION_DISCOUNT * avg * OFFER_DURATION_MONTHS)
    assert fn > fp > 0


def test_derive_costs_falls_back_without_columns():
    fn, fp, d = derive_costs(pd.DataFrame({"x": [1, 2, 3]}))
    assert d["method"] == "fallback_constants"
    assert (fn, fp) == (10000, 500)


def test_derive_costs_without_churn_uses_mean_tenure_of_everyone():
    """No Churn column means no way to isolate retained customers, so the
    lifetime proxy is the mean tenure across the whole frame."""
    df = pd.DataFrame({"MonthlyCharges": [40.0, 60.0], "tenure": [10, 30]})
    fn, _, d = derive_costs(df)

    lifetime = (10 + 30) / 2
    assert d["retained_lifetime_months"] == lifetime
    assert fn == round(((40.0 + 60.0) / 2) * lifetime * GROSS_MARGIN)


def test_derive_costs_with_no_retained_customers_uses_mean_tenure_of_everyone():
    df = pd.DataFrame({"MonthlyCharges": [40.0, 60.0], "tenure": [10, 30],
                       "Churn": ["Yes", "Yes"]})
    assert derive_costs(df)[2]["retained_lifetime_months"] == (10 + 30) / 2


def test_derive_costs_never_returns_a_zero_false_positive_cost():
    """A near-free plan would otherwise round the FP cost to 0, making every
    retention offer free and the optimal threshold degenerate."""
    df = pd.DataFrame({"MonthlyCharges": [0.1, 0.1], "tenure": [5, 5],
                       "Churn": ["No", "No"]})
    # RETENTION_DISCOUNT * 0.1 * OFFER_DURATION_MONTHS rounds to 0 before the guard.
    assert round(RETENTION_DISCOUNT * 0.1 * OFFER_DURATION_MONTHS) == 0
    assert derive_costs(df)[1] == 1
