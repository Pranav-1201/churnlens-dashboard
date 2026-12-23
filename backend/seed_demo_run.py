"""
seed_demo_run.py — produce a REAL warm-start run for the dashboard, fast.

Runs the actual pipeline on the fast models only and writes models/last_run.json, the
file the API loads at start. CatBoost and the stacking ensemble are skipped here purely
for speed; they also deadlocked when run in FastAPI's background thread on the Windows
development machine.

    python backend/seed_demo_run.py [csv_path]
"""
import os
import sys

import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from churn_intel.artifacts import save_results  # noqa: E402
from churn_intel.pipeline import run_pipeline  # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV = sys.argv[1] if len(sys.argv) > 1 else os.path.join(BASE, "data", "telco_demo_small.csv")
OUT = os.path.join(BASE, "models", "last_run.json")
FAST_MODELS = ["Logistic Regression", "Random Forest", "XGBoost (Calibrated)", "LightGBM"]


def main():
    results = run_pipeline(pd.read_csv(CSV), model_names=FAST_MODELS)
    results["seed_note"] = "Warm-start seed (fast models only; CatBoost/Stacking skipped for speed)."
    save_results(OUT, results)
    print(f"[seed] wrote {OUT}: {results['best_model']} @ t={results['best_threshold']}")


if __name__ == "__main__":
    main()
