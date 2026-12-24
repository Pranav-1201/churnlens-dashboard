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
import { money } from "@/lib/format";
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
    // The results no longer carry these fields for any model. A page that starts to read
    // them again would show a marker.
    m.accuracy = 0.1111;
    m.confusion_matrix = [[98765, 98765], [98765, 98765]];
    m.roc_auc = 0.2222;
    m.pr_auc = 0.3333;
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
    expect(selected.name).toBe("Logistic Regression");
    expect(results.models.length).toBeGreaterThan(2);
  });

  const comparisons: [string, () => string][] = [
    ["dashboard home", () => show(<DashboardHome />)],
    ["model comparison", () => show(<ModelComparison />)],
    ["final summary", () => show(<FinalSummary />)],
    ["selected vs runner-up", () => show(<TunedModel />)],
    ["a model that was not selected", () => showModel("xgboost")],
    ["the selected model", () => showModel("logistic")],
    ["PDF report", report],
  ];

  it.each(comparisons)("%s shows no banned figure", (_name, text) => {
    expect(text()).not.toMatch(BANNED);
  });

  it.each(comparisons.slice(0, 4))("%s shows each model's validation log loss, AUC and profit", (_name, text) => {
    const shown = text();
    for (const m of [selected, other]) {
      expect(shown).toContain(m.cv_mean.toFixed(4));
      expect(shown).toContain(m.log_loss_mean.toFixed(4));
      expect(shown).toContain(money(m.profit));
    }
  });

  it("the CSV export holds validation columns only", () => {
    show(<DashboardHome />);
    fireEvent.click(screen.getByRole("button", { name: /csv/i }));
    const rows = exportToCSV.mock.calls[0][0] as Record<string, unknown>[];
    expect(rows).toHaveLength(results.models.length);
    expect(JSON.stringify(rows)).not.toMatch(BANNED);
    expect(rows[0]).toHaveProperty("Validation profit", results.models[0].profit);
  });
});

describe("held-out test figures", () => {
  // Hand-checked from final_evaluation [[642, 393], [40, 334]]: recall 334/374, precision
  // 334/727, contacted 727/1409, accuracy 976/1409. Profit at the training split's 732 and 39:
  // 334 * 0.3 * 732 - 727 * 39 = 44,993, and 374 * 0.3 * 732 - 1409 * 39 = 27,179 for everybody.
  const FIGURES = ["89.3%", "45.9%", "51.6%", "69.3%", "0.8453", "$44,993", "$27,179"];

  it.each([
    ["the selected model's page", () => showModel("logistic")],
    ["the final summary", () => show(<FinalSummary />)],
    ["the PDF report", report],
  ])("%s shows them at the deployed threshold", (_name, text) => {
    const shown = text();
    for (const figure of FIGURES) expect(shown).toContain(figure);
  });

  it("a model that was not selected says why it has none", () => {
    const shown = showModel("xgboost");
    expect(shown).toContain("Held-out test results are shown for the selected model only");
    expect(shown).not.toContain("$44,993");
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
