import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { PipelineResults } from "../services/api";
import { decide, parseScenario, riskBins, shippedFields } from "./scenario";

const results = JSON.parse(
  readFileSync(join(__dirname, "../../models/results_snapshot.json"), "utf8"),
) as PipelineResults;
const oof = results.validation_oof!;
const base = shippedFields(results);
const shippedRange = { range: results.decision!.interval.profit };
const run = (change = {}) => decide(oof, parseScenario({ ...base, ...change }));

describe("the shipped inputs", () => {
  it("give the decision the pipeline recorded", () => {
    const out = decide(oof, parseScenario(base), shippedRange);
    const recorded = (results.decision as unknown as { at_locked: object }).at_locked;
    expect(out.point).toEqual(recorded);
    expect(out.range).toEqual(results.decision!.interval.profit);
    expect(out.shipped).toBe(true);
    expect(out.limited).toBe(false);
  });
});

describe("changed inputs", () => {
  it("never keep the recorded range", () => {
    const out = run({ success: "50" });
    expect(out.range).not.toEqual(shippedRange.range);
    expect(out.range![0]).toBeLessThan(out.point!.profit);
    expect(out.range![1]).toBeGreaterThan(out.point!.profit);
  });

  it("a contact limit is never exceeded, costs profit and drops the recorded range", () => {
    const free = run();
    const out = decide(oof, parseScenario({ ...base, budget: "20" }), shippedRange);
    expect(out.limited).toBe(true);
    expect(out.point!.contacted).toBeLessThanOrEqual(0.2 * oof.probs.length);
    expect(out.point!.threshold).toBeGreaterThan(free.point!.threshold);
    expect(out.point!.profit).toBeLessThan(free.point!.profit);
    expect(out.range).not.toEqual(shippedRange.range);
    expect(out.shipped).toBe(false);
  });

  it("a limit above what the decision needs changes nothing", () => {
    expect(run({ budget: "60" }).point).toEqual(run().point);
  });

  it("say contact nobody when an offer can never pay for itself", () => {
    const out = run({ cost: "500" });
    expect(out.point).toBeNull();
    expect(out.range).toBeNull();
    expect(out.breakEven).toBe(Infinity);
  });
});

describe("what a visitor may type", () => {
  it.each([
    ["value", ""], ["value", "abc"], ["value", "0"], ["cost", "-1"],
    ["success", "0"], ["success", "101"], ["budget", "0"], ["budget", "100.5"], ["budget", ""],
  ])("%s = %o is refused, at that input only", (key, text) => {
    expect(Object.keys(parseScenario({ ...base, [key]: text }).problems)).toEqual([key]);
  });

  it("accepts the shipped values", () => {
    expect(parseScenario(base).problems).toEqual({});
  });
});

it("the risk bins hold every customer once and agree with the decision line", () => {
  const bins = riskBins(oof);
  const { point, churners, customers } = run();
  const from = (n: number) => bins.filter((b) => b.percent >= n);
  const left = (list: typeof bins) => list.reduce((n, b) => n + b.left, 0);
  const all = (list: typeof bins) => list.reduce((n, b) => n + b.left + b.stayed, 0);
  expect(all(bins)).toBe(customers);
  expect(left(bins)).toBe(churners);
  expect(all(from(18))).toBe(point!.contacted);
  expect(left(from(18))).toBe(point!.tp);
});
