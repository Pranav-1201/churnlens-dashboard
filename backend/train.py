"""
train.py — one-command reproduction of the full training pipeline.

    python train.py [--data CSV] [--out churn_model.pkl] [--results results_snapshot.json]
                    [--repeats 3]

Runs the exact same run_pipeline() the API uses, then serializes the winning
pipeline (preprocessing + model + threshold + metadata) as a single artifact, and the
results the site shows. Both come from one run, so they always describe the same model.
"""

import argparse
import json
import os

import pandas as pd

from churn_intel.artifacts import save_results
from churn_intel.pipeline import run_pipeline

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DATA = os.path.join(BASE_DIR, "..", "data", "telco_churn.csv")
DEFAULT_OUT = os.path.join(BASE_DIR, "..", "models", "churn_model.pkl")
DEFAULT_RESULTS = os.path.join(BASE_DIR, "..", "models", "results_snapshot.json")


def main():
    parser = argparse.ArgumentParser(description="Train ChurnLens and save the model artifact")
    parser.add_argument("--data", default=DEFAULT_DATA, help="Path to the raw Telco CSV")
    parser.add_argument("--out", default=DEFAULT_OUT, help="Where to write the artifact")
    parser.add_argument("--results", default=DEFAULT_RESULTS, help="Where to write the results")
    parser.add_argument("--repeats", type=int, default=3, help="Cross-validation repeats")
    args = parser.parse_args()

    df = pd.read_csv(args.data)
    print(f"[train] Loaded {len(df)} rows from {args.data}")

    results = run_pipeline(
        df,
        progress_callback=lambda pct, msg: print(f"[train] [{pct:3d}%] {msg}"),
        artifact_path=args.out,
        n_repeats=args.repeats,
    )
    if not results["customer_shap"]:
        raise SystemExit("[train] Explanations failed (see the log). Results were not written; "
                         "do not ship the artifact of this run.")
    save_results(args.results, results)

    print("\n[train] Model comparison (validation, out-of-fold):")
    header = f"{'model':<24} {'log loss':>17} {'cv_auc':>15} {'profit':>10} {'status':>10}"
    print(header)
    print("-" * len(header))
    for m in sorted(results["models"], key=lambda r: r["log_loss_mean"]):
        print(f"{m['name']:<24} {m['log_loss_mean']:>8.4f} ± {m['log_loss_std']:.4f} "
              f"{m['cv_mean']:>6.4f} ± {m['cv_std']:.4f} {m['profit']:>10,.0f} {m['status']:>10}")

    print("\n[train] Final evaluation (held-out test set):")
    print(json.dumps(results["final_evaluation"], indent=2))


if __name__ == "__main__":
    main()
