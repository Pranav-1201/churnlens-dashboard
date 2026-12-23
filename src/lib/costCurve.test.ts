/**
 * DEC-011 parity guard: the browser's cost curves must equal the Python functions.
 *
 * tests/fixtures/cost_parity.json is written by Python (backend/export_cost_parity.py) and
 * tests/test_cost_parity.py fails if it is stale, so the two sides cannot drift apart.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { CostSensitivityPoint, PipelineResults, ThresholdPoint } from "../services/api";
import {
  cheapest,
  COST_RATIOS,
  costSensitivityCurve,
  costThresholdCurve,
  isValidCost,
  THRESHOLD_GRID,
} from "./costCurve";

interface Case {
  name: string;
  input: "snapshot" | { y_true: number[]; probs: number[] };
  cost_fn: number;
  cost_fp: number;
  columns: (keyof ThresholdPoint)[];
  rows: number[][];
  optimal_threshold: number;
  sensitivity: CostSensitivityPoint[];
}

const read = (path: string) => JSON.parse(readFileSync(join(__dirname, "../..", path), "utf8"));
const parity = read("tests/fixtures/cost_parity.json") as {
  grid: number[];
  ratios: number[];
  cases: Case[];
};
const snapshot = read("models/results_snapshot.json") as PipelineResults;

describe("browser cost curves equal the Python functions", () => {
  it("uses the same thresholds and cost ratios", () => {
    expect(THRESHOLD_GRID).toEqual(parity.grid);
    expect(COST_RATIOS).toEqual(parity.ratios);
  });

  it("covers the real predictions and the edge cases", () => {
    expect(parity.cases.length).toBeGreaterThanOrEqual(5);
    expect(snapshot.validation_oof!.probs.length).toBeGreaterThan(5000);
  });

  it.each(parity.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const oof = c.input === "snapshot" ? snapshot.validation_oof! : c.input;
    const curve = costThresholdCurve(oof, c.cost_fn, c.cost_fp);
    expect(curve.map((p) => c.columns.map((k) => p[k]))).toEqual(c.rows);
    expect(cheapest(curve).threshold).toBe(c.optimal_threshold);
    expect(costSensitivityCurve(oof, c.cost_fp)).toEqual(c.sensitivity);
  });

  it("accepts and refuses the same costs as the API", () => {
    expect([0.5, 1, 1e9].map(isValidCost)).toEqual([true, true, true]);
    expect([0, -1, NaN, Infinity, 1e9 + 1].map(isValidCost)).toEqual(Array(5).fill(false));
  });
});
