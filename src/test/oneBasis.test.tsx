/**
 * Roadmap Q13 / Q15 (findings N5, N16). One basis per comparison.
 *
 * Models are compared on validation (out-of-fold) figures only. Held-out test figures belong
 * to the selected model alone, at the threshold it is deployed with. The pages used to print
 * test accuracy at threshold 0.5 beside an out-of-fold cost at a tuned threshold, for every
 * model, which mixes two measurements and invites choosing a model by its test score.
 *
 * Method: the committed snapshot is loaded and every figure that must not be shown is
 * replaced by a marker value no real figure can equal. If a marker reaches the screen, the
 * CSV or the report, a banned figure is being displayed.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import DashboardHome from "@/pages/DashboardHome";
import FinalSummary from "@/pages/FinalSummary";
import ModelComparison from "@/pages/ModelComparison";
import ModelPage from "@/pages/ModelPage";
import TunedModel from "@/pages/TunedModel";
import { exportReportAsPDF } from "@/services/exportUtils";
import type { PipelineResults } from "@/services/api";
import { usePipelineStore } from "@/stores/pipelineStore";

const exportToCSV = vi.hoisted(() => vi.fn());
vi.mock("@/services/exportUtils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/exportUtils")>()),
  exportToCSV,
}));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

/** How each marker looks once a page formats it (percent, 3 or 4 decimals, count). */
const BANNED = /11\.11%|0\.1111|0\.111\b|0\.2222|0\.222\b|0\.3333|98765|98,765/;

function markedResults(): PipelineResults {
  const raw = JSON.parse(readFileSync(join(__dirname, "../../models/results_snapshot.json"), "utf8"));
  for (const m of raw.models) {
    // Accuracy and the matrix are measured at 0.5, a threshold nothing is deployed with, so
    // they are banned for the selected model too.
    m.accuracy = 0.1111;
    m.confusion_matrix = [[98765, 98765], [98765, 98765]];
    if (m.status !== "Selected") {
      m.roc_auc = 0.2222;
      m.pr_auc = 0.3333;
    }
  }
  return raw as PipelineResults;
}

const results = markedResults();
const selected = results.models.find((m) => m.status === "Selected")!;
const other = results.models.find((m) => m.status === "Runner-up")!;

function show(page: JSX.Element) {
  return render(<MemoryRouter>{page}</MemoryRouter>).container.textContent ?? "";
}

function showModel(slug: string) {
  return render(
    <MemoryRouter initialEntries={[`/m/${slug}`]}>
      <Routes>
        <Route path="/m/:modelId" element={<ModelPage />} />
      </Routes>
    </MemoryRouter>,
  ).container.textContent ?? "";
}

function report(): string {
  const write = vi.fn();
  vi.spyOn(window, "open").mockReturnValue({
    document: { write, close: vi.fn() },
    print: vi.fn(),
  } as unknown as Window);
  void exportReportAsPDF(results);
  return String(write.mock.calls[0][0]);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  usePipelineStore.setState({ phase: "complete", results });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  exportToCSV.mockClear();
});

describe("models are compared on validation figures only", () => {
  it("the fixture really has a selected model and others", () => {
    expect(selected.name).toBe("CatBoost");
    expect(results.models.length).toBeGreaterThan(2);
  });

  const comparisons: [string, () => string][] = [
    ["dashboard home", () => show(<DashboardHome />)],
    ["model comparison", () => show(<ModelComparison />)],
    ["final summary", () => show(<FinalSummary />)],
    ["selected vs runner-up", () => show(<TunedModel />)],
    ["a model that was not selected", () => showModel("xgboost")],
    ["the selected model", () => showModel("catboost")],
    ["PDF report", report],
  ];

  it.each(comparisons)("%s shows no banned figure", (_name, text) => {
    expect(text()).not.toMatch(BANNED);
  });

  it.each(comparisons.slice(0, 4))("%s shows each model's validation AUC and cost", (_name, text) => {
    const shown = text();
    for (const m of [selected, other]) {
      expect(shown).toContain(m.cv_mean.toFixed(4));
      expect(shown).toContain(m.cost!.toLocaleString());
    }
  });

  it("the CSV export holds validation columns only", () => {
    show(<DashboardHome />);
    fireEvent.click(screen.getByRole("button", { name: /csv/i }));
    const rows = exportToCSV.mock.calls[0][0] as Record<string, unknown>[];
    expect(rows).toHaveLength(results.models.length);
    expect(JSON.stringify(rows)).not.toMatch(BANNED);
    expect(rows[0]).toHaveProperty("Validation cost", results.models[0].cost);
  });
});

describe("held-out test figures", () => {
  // Hand-checked from final_evaluation [[356, 679], [8, 366]]: recall 366/374, precision
  // 366/1045, flagged 1045/1409, accuracy 722/1409.
  const FIGURES = ["97.9%", "35.0%", "74.2%", "51.2%", "0.8408", "$32,321"];

  it.each([
    ["the selected model's page", () => showModel("catboost")],
    ["the final summary", () => show(<FinalSummary />)],
    ["the PDF report", report],
  ])("%s shows them at the deployed threshold", (_name, text) => {
    const shown = text();
    for (const figure of FIGURES) expect(shown).toContain(figure);
  });

  it("a model that was not selected says why it has none", () => {
    const shown = showModel("xgboost");
    expect(shown).toContain("Held-out test results are shown for the selected model only");
    expect(shown).not.toContain("$32,321");
  });

  it("are left out, not invented, when the results do not carry them", () => {
    usePipelineStore.setState({ results: { ...results, final_evaluation: undefined } });
    const shown = show(<FinalSummary />);
    expect(shown).toContain("do not include a held-out test evaluation");
    expect(shown).not.toMatch(/NaN|undefined/);
  });
});

describe("the PDF report", () => {
  it("contains no typed-in advice the pipeline did not produce", () => {
    expect(report()).not.toMatch(/Recommendations|Auto-pay|Bundle tech support/i);
  });
});
