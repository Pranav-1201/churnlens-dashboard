"""costs.py — what a kept customer is worth and what an offer costs, from the data.

The profit model that uses them is decision.py.
"""

import pandas as pd

from .config import (
    COST_FN,
    COST_FP,
    GROSS_MARGIN,
    OFFER_DURATION_MONTHS,
    RETENTION_DISCOUNT,
)


def derive_costs(df: pd.DataFrame) -> tuple[int, int, dict]:
    """Derive the two amounts from the dataset instead of guessing them.

    cost_fn, the value kept when a leaving customer stays
        = mean(MonthlyCharges) * mean_tenure_of_retained_customers * GROSS_MARGIN
      i.e. the margin on the revenue a churner would have produced over a typical
      retained customer's lifetime.

    cost_fp, the cost of one retention offer
        = RETENTION_DISCOUNT * mean(MonthlyCharges) * OFFER_DURATION_MONTHS

    Returns (cost_fn, cost_fp, derivation) where `derivation` documents every
    input so the dashboard can show the formula. Falls back to COST_FN/COST_FP
    if the required columns are missing.
    """
    if "MonthlyCharges" not in df.columns or "tenure" not in df.columns:
        return COST_FN, COST_FP, {"method": "fallback_constants",
                                  "reason": "MonthlyCharges/tenure missing"}

    mc = pd.to_numeric(df["MonthlyCharges"], errors="coerce")
    avg_monthly = float(mc.mean())

    # Lifetime proxy: how long a *retained* customer stays.
    if "Churn" in df.columns:
        churn = df["Churn"].astype(str).str.strip().str.lower()
        retained_tenure = pd.to_numeric(df.loc[churn == "no", "tenure"], errors="coerce")
        lifetime = float(retained_tenure.mean()) if retained_tenure.notna().any() \
            else float(pd.to_numeric(df["tenure"], errors="coerce").mean())
    else:
        lifetime = float(pd.to_numeric(df["tenure"], errors="coerce").mean())

    cost_fn = int(round(avg_monthly * lifetime * GROSS_MARGIN))
    cost_fp = int(round(RETENTION_DISCOUNT * avg_monthly * OFFER_DURATION_MONTHS))
    cost_fp = max(cost_fp, 1)  # guard against zero

    derivation = {
        "method": "clv_derived",
        "avg_monthly_charges": round(avg_monthly, 2),
        "retained_lifetime_months": round(lifetime, 2),
        "gross_margin": GROSS_MARGIN,
        "retention_discount": RETENTION_DISCOUNT,
        "offer_duration_months": OFFER_DURATION_MONTHS,
        "cost_fn": cost_fn,
        "cost_fp": cost_fp,
        "cost_fn_formula": "avg_monthly_charges * retained_lifetime_months * gross_margin",
        "cost_fp_formula": "retention_discount * avg_monthly_charges * offer_duration_months",
    }
    return cost_fn, cost_fp, derivation
