/**
 * decision.ts - who to contact and what it is expected to earn, computed in the browser.
 *
 * A port of backend/churn_intel/decision.py (DEC-011, DEC-013). Contacting a customer costs
 * `offerCost` whether or not they were leaving, and earns `value` only when they were leaving
 * and the offer works (`saveRate`). Every point is an exact count over the selected model's
 * calibrated out-of-fold predictions, which ship with the results. Nothing is estimated.
 *
 * decision.test.ts compares this file with values Python produced. If you change either side,
 * run `python backend/export_decision_parity.py` and make both agree again. The order of the
 * multiplications matters: it keeps the results equal to the last digit.
 */
import type { ValidationOof } from "../services/api";

/** THRESHOLD_GRID in backend/config.yaml: 0.01 to 0.99 in steps of 0.01. */
export const THRESHOLD_GRID: readonly number[] = Object.freeze(
  [...Array(99).keys()].map((i) => (i + 1) / 100),
);

/** SAVE_RATES in backend/churn_intel/pipeline.py. */
export const SAVE_RATES: readonly number[] = Object.freeze(
  [...Array(10).keys()].map((i) => (i + 1) / 10),
);

const MAX_AMOUNT = 1e9;

export interface Economics {
  /** Value kept when a customer who was leaving stays. */
  value: number;
  /** Cost of one offer, paid for every contacted customer. */
  offerCost: number;
  /** Share of offers that keep a customer who was leaving. An assumption, never measured. */
  saveRate: number;
}

export interface ProfitPoint {
  threshold: number;
  tp: number;
  fp: number;
  contacted: number;
  contacted_share: number;
  precision: number;
  recall: number;
  profit: number;
}

type Predictions = Pick<ValidationOof, "y_true" | "probs">;

/** Null when the values can be used, otherwise what is wrong with them. */
export function economicsProblem({ value, offerCost, saveRate }: Economics): string | null {
  const amount = (x: number) => Number.isFinite(x) && x > 0 && x <= MAX_AMOUNT;
  if (!amount(value)) return "The value of a kept customer must be greater than zero and at most 1,000,000,000.";
  if (!amount(offerCost)) return "The cost of an offer must be greater than zero and at most 1,000,000,000.";
  if (!(saveRate > 0 && saveRate <= 1)) return "The offer success rate must be above 0% and at most 100%.";
  return null;
}

/** Churn probability at which a contact pays for itself; Infinity when none ever does. */
export function breakEven({ value, offerCost, saveRate }: Economics): number {
  const gain = saveRate * value;
  return gain === 0 || offerCost > gain ? Infinity : offerCost / gain;
}

/** The break-even probability moved to the nearest grid point; 1 when no contact pays. */
export function thresholdFor(economics: Economics): number {
  const line = breakEven(economics);
  if (line > THRESHOLD_GRID[THRESHOLD_GRID.length - 1]) return 1;
  return THRESHOLD_GRID.reduce((best, t) => (Math.abs(t - line) < Math.abs(best - line) ? t : best));
}

export function profitCurve(
  oof: Predictions,
  { value, offerCost, saveRate }: Economics,
  grid: readonly number[] = THRESHOLD_GRID,
): ProfitPoint[] {
  const churners = oof.y_true.reduce((n, y) => n + y, 0);
  return grid.map((threshold) => {
    let tp = 0, contacted = 0;
    for (let i = 0; i < oof.probs.length; i++) {
      if (oof.probs[i] >= threshold) {
        contacted++;
        tp += oof.y_true[i];
      }
    }
    return {
      threshold,
      tp,
      fp: contacted - tp,
      contacted,
      contacted_share: contacted / oof.probs.length,
      precision: contacted ? tp / contacted : 0,
      recall: churners ? tp / churners : 0,
      profit: tp * saveRate * value - contacted * offerCost,
    };
  });
}

const Z95 = 1.959963984540054;

/** 95% range of a point's profit for a different mix of customers. Refitting the model would
 *  widen it. The three possible amounts per customer and their counts fix the spread. */
export function profitRange(
  point: Pick<ProfitPoint, "tp" | "fp" | "profit">,
  customers: number,
  { value, offerCost, saveRate }: Economics,
): [number, number] {
  const kept = saveRate * value - offerCost;
  const squares = point.tp * kept * kept + point.fp * offerCost * offerCost;
  const spread = Math.sqrt(Math.max(0, squares - (point.profit * point.profit) / customers));
  return [point.profit - Z95 * spread, point.profit + Z95 * spread];
}

/** The most profitable point; on a tie the higher threshold, which contacts fewer people.
 *  Null means "contact nobody": no allowed threshold earns more than zero. */
export function bestPoint(curve: ProfitPoint[], maxContacts = Infinity): ProfitPoint | null {
  let best: ProfitPoint | null = null;
  for (const p of curve) {
    if (p.contacted === 0 || p.contacted > maxContacts) continue;
    if (best === null || p.profit >= best.profit) best = p;
  }
  return best !== null && best.profit > 0 ? best : null;
}

export function contactEverybody(oof: Predictions, { value, offerCost, saveRate }: Economics): number {
  const churners = oof.y_true.reduce((n, y) => n + y, 0);
  return churners * saveRate * value - oof.y_true.length * offerCost;
}

export interface SweepPoint extends ProfitPoint {
  save_rate: number;
  contact_everybody: number;
}

/** What the decision would be if a different share of offers worked. */
export function saveRateSweep(oof: Predictions, value: number, offerCost: number): SweepPoint[] {
  return SAVE_RATES.map((saveRate) => {
    const economics = { value, offerCost, saveRate };
    const [point] = profitCurve(oof, economics, [thresholdFor(economics)]);
    return { save_rate: saveRate, ...point, contact_everybody: contactEverybody(oof, economics) };
  });
}
