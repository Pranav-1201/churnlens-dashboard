/**
 * Roadmap 2b / DEC-011: a free API instance sleeps when idle, so the profit pages must show
 * their numbers from the shipped results alone. Every request here fails.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import BusinessAnalysis from "@/pages/BusinessAnalysis";
import ThresholdOptimization from "@/pages/ThresholdOptimization";
import type { PipelineResults } from "@/services/api";
import { usePipelineStore } from "@/stores/pipelineStore";

const initial = usePipelineStore.getState();

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("API asleep")));
  const results = JSON.parse(
    readFileSync(join(__dirname, "../../models/results_snapshot.json"), "utf8"),
  ) as PipelineResults;
  usePipelineStore.setState({
    phase: "complete",
    results,
    customerValue: results.cost_fn,
    offerCost: results.cost_fp,
    saveRate: results.save_rate,
    currentThreshold: results.best_threshold,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  usePipelineStore.setState(initial, true);
});

const show = (page: ReactElement) => render(<MemoryRouter>{page}</MemoryRouter>);

describe("profit pages with the API unreachable", () => {
  it("the threshold page shows its curve and where the values come from", () => {
    show(<ThresholdOptimization />);
    expect(screen.queryByText(/unavailable/i)).toBeNull();
    expect(screen.getByText("Where the starting values come from")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("the business page shows its analysis", () => {
    show(<BusinessAnalysis />);
    expect(screen.queryByText(/unavailable/i)).toBeNull();
    expect(screen.getByText(/Business Interpretation/)).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
