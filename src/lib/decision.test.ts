/**
 * DEC-011 parity guard: the browser's decision model must equal the Python functions.
 *
 * tests/fixtures/decision_parity.json is written by backend/export_decision_parity.py, and
 * tests/test_decision_parity.py fails if it is stale, so the two sides cannot drift apart.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { PipelineResults } from "../services/api";
import {
  bestPoint,
  breakEven,
  contactEverybody,
  economicsProblem,
  profitCurve,
  profitRange,
  SAVE_RATES,
  saveRateSweep,
  THRESHOLD_GRID,
  thresholdFor,
  type Economics,
  type ProfitPoint,
  type SweepPoint,
} from "./decision";

interface Case {
  name: string;
  input: "snapshot" | { y_true: number[]; probs: number[] };
  value: number;
  offer_cost: number;
  save_rate: number;
  max_contacts: number;
  columns: (keyof ProfitPoint)[];
  rows: number[][];
  break_even: number | null;
  locked_threshold: number;
  best: number | null;
  best_within_budget: number | null;
  contact_everybody: number;
  locked_range: [number, number];
  sweep: SweepPoint[];
}

const read = (path: string) => JSON.parse(readFileSync(join(__dirname, "../..", path), "utf8"));
const parity = read("tests/fixtures/decision_parity.json") as {
  grid: number[];
  save_rates: number[];
  cases: Case[];
};
const snapshot = read("models/results_snapshot.json") as PipelineResults;

describe("the browser's decision model equals the Python functions", () => {
  it("uses the same thresholds and success rates", () => {
    expect(THRESHOLD_GRID).toEqual(parity.grid);
    expect(SAVE_RATES).toEqual(parity.save_rates);
  });

  it("covers the real predictions and the edge cases", () => {
    expect(parity.cases.length).toBeGreaterThanOrEqual(6);
    expect(snapshot.validation_oof!.probs.length).toBeGreaterThan(5000);
  });

  it.each(parity.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const oof = c.input === "snapshot" ? snapshot.validation_oof! : c.input;
    const e: Economics = { value: c.value, offerCost: c.offer_cost, saveRate: c.save_rate };
    const curve = profitCurve(oof, e);
    expect(curve.map((p) => c.columns.map((k) => p[k]))).toEqual(c.rows);
    expect(breakEven(e)).toBe(c.break_even ?? Infinity);
    expect(thresholdFor(e)).toBe(c.locked_threshold);
    expect(bestPoint(curve)?.threshold ?? null).toBe(c.best);
    expect(bestPoint(curve, c.max_contacts)?.threshold ?? null).toBe(c.best_within_budget);
    expect(contactEverybody(oof, e)).toBe(c.contact_everybody);
    const [locked] = profitCurve(oof, e, [thresholdFor(e)]);
    expect(profitRange(locked, oof.probs.length, e)).toEqual(c.locked_range);
    expect(saveRateSweep(oof, c.value, c.offer_cost)).toEqual(c.sweep);
  });
});

describe("the values a visitor may enter", () => {
  const ok: Economics = { value: 700, offerCost: 40, saveRate: 0.3 };

  it("accepts usable values, up to every offer working", () => {
    expect(economicsProblem(ok)).toBeNull();
    expect(economicsProblem({ ...ok, saveRate: 1 })).toBeNull();
  });

  it.each([
    [{ value: 0 }, /value of a kept customer/],
    [{ value: NaN }, /value of a kept customer/],
    [{ offerCost: -1 }, /cost of an offer/],
    [{ offerCost: 1e9 + 1 }, /cost of an offer/],
    [{ saveRate: 0 }, /success rate/],
    [{ saveRate: 1.01 }, /success rate/],
    [{ saveRate: NaN }, /success rate/],
  ])("refuses %o and says which one is wrong", (wrong, message) => {
    expect(economicsProblem({ ...ok, ...wrong })).toMatch(message);
  });
});
