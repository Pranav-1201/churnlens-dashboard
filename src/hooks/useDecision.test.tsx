/**
 * AUDIT.md 4.B: what a visitor enters must change the figures, the figures must be exact, and
 * nothing may be shown when the results hold no predictions. The arithmetic itself is
 * compared with Python in src/lib/decision.test.ts.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { PipelineResults } from "../services/api";
import { usePipelineStore } from "../stores/pipelineStore";
import { useDecision } from "./useDecision";

const snapshot = JSON.parse(
  readFileSync(join(__dirname, "../../models/results_snapshot.json"), "utf8"),
) as PipelineResults;
const initial = usePipelineStore.getState();

beforeEach(() =>
  usePipelineStore.setState({
    phase: "complete",
    results: snapshot,
    customerValue: snapshot.cost_fn,
    offerCost: snapshot.cost_fp,
    saveRate: snapshot.save_rate,
  }),
);
afterEach(() => usePipelineStore.setState(initial, true));

const view = () => renderHook(() => useDecision()).result;
const set = (e: { value?: number; offerCost?: number; saveRate?: number }) =>
  act(() => usePipelineStore.getState().setEconomics(e));

describe("useDecision", () => {
  it("starts from the shipped values and agrees with the shipped threshold and profit", () => {
    const { data, error } = view().current;
    const selected = snapshot.models.find((m) => m.status === "Selected")!;
    expect(error).toBeNull();
    expect(data!.asShipped).toBe(true);
    expect(data!.chosen.threshold).toBe(snapshot.best_threshold);
    // The pipeline counts before the predictions are rounded for storage, so one customer
    // sitting on the threshold may move.
    expect(Math.abs(data!.chosen.profit - selected.profit)).toBeLessThanOrEqual(snapshot.cost_fn);
  });

  it("contacts more people when offers work better, and keeps the live threshold", () => {
    const result = view();
    const before = result.current.data!;
    set({ saveRate: 0.6 });
    const after = result.current.data!;
    expect(after.asShipped).toBe(false);
    expect(after.chosen.threshold).toBeLessThan(before.chosen.threshold);
    expect(after.chosen.contacted).toBeGreaterThan(before.chosen.contacted);
    expect(after.deployedThreshold).toBe(snapshot.best_threshold);
    for (const p of after.curve) {
      expect(p.profit).toBe(p.tp * 0.6 * snapshot.cost_fn - p.contacted * snapshot.cost_fp);
    }
  });

  it("says to contact nobody when an offer can never pay", () => {
    const result = view();
    set({ offerCost: snapshot.cost_fn });
    expect(result.current.data!.chosen).toMatchObject({ threshold: 1, contacted: 0, profit: 0 });
    expect(result.current.data!.best).toBeNull();
  });

  it("refuses unusable values and results without predictions", () => {
    const result = view();
    set({ value: 0 });
    expect(result.current.data).toBeNull();
    expect(result.current.error).toMatch(/value of a kept customer.*Settings/);

    act(() => usePipelineStore.setState({ results: { ...snapshot, validation_oof: undefined } }));
    expect(result.current.data).toBeNull();
    expect(result.current.error).toMatch(/do not include the validation predictions/);
  });
});
