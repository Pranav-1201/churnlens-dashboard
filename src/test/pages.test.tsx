/**
 * What every page must do with the committed results (roadmap 2b, Q13, Q15, F16, G3).
 *
 * All of it with a network that refuses every request: a free API instance sleeps when idle,
 * so no page may wait for it (DEC-011).
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppRoutes } from "@/App";
import { money, percent } from "@/lib/format";
import { OLD_ROUTES } from "@/lib/links";
import type { PipelineResults } from "@/services/api";
import { usePipelineStore } from "@/stores/pipelineStore";
import { loadResults, stubLayout } from "./results";

const exportToCSV = vi.hoisted(() => vi.fn());
vi.mock("@/services/exportUtils", () => ({ exportToCSV }));

const PAGES = ["/", "/decide", "/customer", "/evidence", "/method", "/about", "/privacy", "/your-data"]; // also in e2e/production.spec.ts

let address = "";
function Address() {
  const { pathname, search, hash } = useLocation();
  address = pathname + search + hash;
  return null;
}

async function open(path: string) {
  render(<MemoryRouter initialEntries={[path]}><AppRoutes /><Address /></MemoryRouter>);
  await screen.findByRole("heading", { level: 1 }, { timeout: 10_000 });
  return screen.getByRole("main");
}

/** Figures that must not be shown, replaced by values no real figure can equal. */
const BANNED = /777\.8%|7\.7777|7\.778|888\.9%|8\.8888|8\.889|666\.7%|6\.6666|6\.667|98765|98,765/;
function markedResults(): PipelineResults {
  const raw = loadResults();
  for (const m of raw.models) {
    Object.assign(m, { accuracy: 7.7777, confusion_matrix: [[98765, 98765], [98765, 98765]], roc_auc: 8.8888, pr_auc: 6.6666 });
  }
  return raw;
}
const results = markedResults();

beforeEach(() => {
  stubLayout();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("API asleep")));
  vi.stubGlobal("Worker", class { constructor() { throw new Error("no page may start a worker by itself"); } });
  usePipelineStore.setState({ phase: "complete", results, resultsSource: "snapshot", snapshotError: null });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  exportToCSV.mockClear();
});

describe.each(PAGES)("%s", (path) => {
  it("shows its content without any request", async () => {
    const text = (await open(path)).textContent!;
    expect(text.length).toBeGreaterThan(300);
    expect(text).not.toMatch(/NaN|undefined|\[object|Infinity|Loading the results/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows no banned figure", async () => {
    expect((await open(path)).textContent).not.toMatch(BANNED);
  });

  it("has one main heading, no skipped heading level, and its own tab title", async () => {
    await open(path);
    const levels = [...document.querySelectorAll("h1,h2,h3,h4")].map((h) => Number(h.tagName[1]));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    levels.slice(1).forEach((l, i) => expect(l - levels[i]).toBeLessThanOrEqual(1));
    expect(document.title).toContain(screen.getByRole("heading", { level: 1 }).textContent!);
  });

  it("names every control, link and picture", async () => {
    await open(path);
    for (const role of ["textbox", "combobox", "slider", "button", "link", "img", "region"]) {
      expect(screen.queryAllByRole(role, { name: "" }), role).toEqual([]);
    }
  });
});

it("results that did not arrive are explained and can be fetched again", async () => {
  usePipelineStore.setState({ phase: "idle", results: null, snapshotError: "HTTP 500" });
  const loadSnapshot = vi.fn();
  usePipelineStore.setState({ loadSnapshot });
  const main = await open("/decide");
  expect(main.textContent).toContain("The results did not load");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(loadSnapshot).toHaveBeenCalledTimes(1);
});

describe("models are compared on validation figures only", () => {
  it("the evidence page shows every model's log loss, ROC-AUC and profit", async () => {
    const table = within(await open("/evidence")).getByRole("region", { name: /models compared/i });
    expect(results.models.length).toBeGreaterThan(2);
    for (const m of results.models) {
      for (const figure of [m.log_loss_mean.toFixed(4), m.cv_mean.toFixed(4), money(m.profit)]) {
        expect(table.textContent).toContain(figure);
      }
    }
  });

  it("the CSV holds validation columns only", async () => {
    await open("/evidence");
    fireEvent.click(screen.getByRole("button", { name: /csv/i }));
    const rows = exportToCSV.mock.calls[0][0] as Record<string, unknown>[];
    expect(rows).toHaveLength(results.models.length);
    expect(JSON.stringify(rows)).not.toMatch(BANNED);
    expect(rows[0]).toHaveProperty("Validation profit");
  });
});

describe("held-out test figures", () => {
  // Hand-checked from final_evaluation [[642, 393], [40, 334]]: recall 334/374, precision
  // 334/727, contacted 727/1409, accuracy 976/1409. Profit at the training split's 732 and 39:
  // 334 * 0.3 * 732 - 727 * 39 = 44,993, and 374 * 0.3 * 732 - 1409 * 39 = 27,179 for everybody.
  const FIGURES = ["89.3%", "45.9%", "51.6%", "69.3%", "0.8453", "$44,993", "$27,179"];

  it("are shown for the deployed model at its threshold", async () => {
    const text = (await open("/evidence")).textContent;
    for (const figure of FIGURES) expect(text).toContain(figure);
  });

  it("are left out, not invented, when the results do not carry them", async () => {
    usePipelineStore.setState({ results: { ...results, final_evaluation: undefined } });
    const text = (await open("/evidence")).textContent;
    expect(text).toContain("do not include a held-out test evaluation");
    expect(text).not.toMatch(/NaN|undefined|\$44,993/);
  });
});

describe("the visitor's inputs", () => {
  const shippedRange = results.decision!.interval.profit.map(money);

  it("start at the shipped decision, with the recorded range", async () => {
    const text = (await open("/decide")).textContent;
    expect(text).toContain("Contact 2,918 of 5,634 customers.");
    for (const figure of ["$177,168", ...shippedRange]) expect(text).toContain(figure);
  });

  it("change the decision, withdraw the recorded range and go into the address", async () => {
    const main = await open("/decide");
    fireEvent.change(screen.getByRole("textbox", { name: "Offers that work" }), { target: { value: "10" } });
    expect(address).toBe("/decide?success=10");
    const tenPercent = results.decision as unknown as { save_rate_sweep: { contacted: number }[] };
    expect(main.textContent).toContain(`Contact ${tenPercent.save_rate_sweep[0].contacted.toLocaleString("en-US")} of`);
    for (const figure of shippedRange) expect(main.textContent).not.toContain(figure);
    fireEvent.click(screen.getByRole("button", { name: "Reset inputs" }));
    expect(address).toBe("/decide");
  });

  it("are read back from a shared link", async () => {
    const main = await open("/decide?budget=20");
    expect(main.textContent).toContain("Your contact limit sets the line");
    expect(screen.getByRole("textbox", { name: "Contact at most" })).toHaveValue("20");
  });

  it("withdraw the answer when one of them cannot be used", async () => {
    const main = await open("/decide?cost=free");
    expect(screen.getByRole("textbox", { name: "Cost of one offer" })).toBeInvalid();
    expect(screen.getByRole("alert").textContent).toMatch(/cost of an offer/i);
    expect(main.textContent).not.toMatch(/Contact [\d,]+ of/);
  });

  it("follow the visitor to the next page", async () => {
    await open("/decide?success=10");
    const menu = screen.getByRole("navigation", { name: "Main" });
    for (const link of within(menu).getAllByRole("link")) expect(link.getAttribute("href")).toContain("success=10");
  });

  it("the success rate is never shown without saying it was not measured", async () => {
    for (const path of ["/", "/decide"]) {
      expect((await open(path)).textContent).toMatch(/assumption, not measured/i);
      cleanup();
    }
  });
});

describe("addresses of the first interface", () => {
  it.each(Object.entries(OLD_ROUTES))("%s leads to %s", async (from, to) => {
    await open(from.replace(":modelId", "xgboost"));
    expect(address).toBe(to);
  });

  it("an unknown address says so", async () => {
    expect((await open("/nothing-here")).textContent).toContain("Page not found");
  });
});

it("percentages are rounded the same way everywhere", () => {
  expect(percent(0.17759562841530055)).toBe("17.8%");
});
