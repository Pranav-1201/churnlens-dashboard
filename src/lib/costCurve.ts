/**
 * costCurve.ts - the cost curves, computed in the browser from the real predictions.
 *
 * A port of `cost_threshold_curve` and `cost_sensitivity_curve` in
 * backend/churn_intel/costs.py (DEC-011). Every point is an exact confusion matrix over
 * the selected model's out-of-fold validation predictions, which ship with the results.
 * Nothing is interpolated or estimated.
 *
 * costCurve.test.ts compares this file with values Python produced. If you change either
 * side, run `python backend/export_cost_parity.py` and make both agree again.
 */
import type { CostSensitivityPoint, ThresholdPoint, ValidationOof } from "../services/api";

/** THRESHOLD_GRID in backend/config.yaml: 0.01 to 0.99 in steps of 0.01. */
export const THRESHOLD_GRID = Object.freeze([...Array(99).keys()].map((i) => (i + 1) / 100));

/** `default_cost_ratios` in backend/config.yaml. */
export const COST_RATIOS = Object.freeze([1, 2, 3, 5, 8, 10, 15, 20, 30, 50, 75, 100]);

/** MAX_COST in backend/main.py. */
const MAX_COST = 1e9;

/** The API's own bounds, so the page refuses exactly what the API refuses. */
export function isValidCost(cost: number): boolean {
  return Number.isFinite(cost) && cost > 0 && cost <= MAX_COST;
}

/** Python's round(x, 4) for 0 <= x <= 1. toFixed rounds an exact tie up, Python rounds it
 *  to even. A tie at the fifth decimal is only possible for odd multiples of 1/32. */
function round4(x: number): number {
  const k = x * 32;
  if (Number.isInteger(k) && k % 2 === 1) {
    const below = Math.floor(x * 10000);
    return (below % 2 === 0 ? below : below + 1) / 10000;
  }
  return Number(x.toFixed(4));
}

export function costThresholdCurve(
  oof: Pick<ValidationOof, "y_true" | "probs">,
  costFn: number,
  costFp: number,
): ThresholdPoint[] {
  return THRESHOLD_GRID.map((threshold) => {
    let tp = 0, fp = 0, fn = 0, tn = 0;
    for (let i = 0; i < oof.probs.length; i++) {
      const churned = oof.y_true[i] === 1;
      if (oof.probs[i] >= threshold) {
        if (churned) tp++;
        else fp++;
      } else if (churned) fn++;
      else tn++;
    }
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
    return {
      threshold,
      precision: round4(precision),
      recall: round4(recall),
      f1: round4(f1),
      tp, fp, fn, tn,
      cost: Math.trunc(fn * costFn + fp * costFp),
    };
  });
}

/** Lowest cost; on a tie the lowest threshold wins, as Python's min() does. */
export function cheapest(curve: ThresholdPoint[]): ThresholdPoint {
  return curve.reduce((best, p) => (p.cost < best.cost ? p : best));
}

export function costSensitivityCurve(
  oof: Pick<ValidationOof, "y_true" | "probs">,
  costFp: number,
): CostSensitivityPoint[] {
  // The confusion matrices do not depend on the costs, so count them once.
  const counts = costThresholdCurve(oof, 1, 1);
  return COST_RATIOS.map((ratio) => {
    const costFn = ratio * costFp;
    const best = cheapest(
      counts.map((p) => ({ ...p, cost: Math.trunc(p.fn * costFn + p.fp * costFp) })),
    );
    return {
      ratio,
      cost_fn: costFn,
      cost_fp: costFp,
      optimal_threshold: best.threshold,
      optimal_cost: best.cost,
      recall_at_optimal: best.recall,
      precision_at_optimal: best.precision,
    };
  });
}
