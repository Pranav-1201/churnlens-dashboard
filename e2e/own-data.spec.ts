import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// Stage 2 (docs/STAGE2_PLAN.md, PR 1): the engine in the browser gives the answers of normal
// Python, and what it reads cannot leave the browser.

type Job = { csv: string; target: string; left: string; columns: string[]; value: number; offerCost: number; saveRate: number };
type Result = {
  model: string;
  threshold: number;
  models: { name: string; log_loss_mean: number }[];
  decision: { tp: number; contacted: number };
  held_out: { roc_auc: number };
  validation: { y_true: number[]; probs: number[] };
  drivers: { column: string }[] | null;
};
type Reply = { answer?: unknown; refused?: string; failed?: string };

const telecomFile = readFileSync("data/telco_churn.csv", "utf8");
const telecom: Job = {
  csv: telecomFile,
  target: "Churn", left: "Yes", value: 730, offerCost: 39, saveRate: 0.3,
  columns: telecomFile.split(/\r?\n/)[0].split(",").filter((c) => !["customerID", "Churn"].includes(c)),
};

/** Another company: other columns, semicolons, decimal commas, gaps, rows without an answer. */
const gym: Job = {
  csv: ["Lidnr;Bezoeken;Plan;Prijs;Status", ...Array.from({ length: 1200 }, (_, i) => {
    const visits = (i * 7) % 11;
    const gone = (i * 37) % 100 < 85 - 7 * visits;
    const status = i % 60 === 0 ? "" : gone ? "gestopt" : "actief";
    return `${i + 5000};${i % 25 ? visits : ""};${["basis", "plus", "gezin"][i % 3]};${20 + (i % 17)},${i % 10};${status}`;
  })].join("\n"),
  target: "Status", left: "gestopt", columns: ["Bezoeken", "Plan", "Prijs"], value: 200, offerCost: 10, saveRate: 0.3,
};

function inPython(job: Job): Result {
  const code = `
import json, sys
sys.path.insert(0, "backend")
from churn_intel.own_data import Session
j = json.loads(sys.stdin.buffer.read())
s = Session()
s.read(j["csv"].encode())
s.check(j["target"], j["left"], json.dumps(j["columns"]))
print(s.train(j["value"], j["offerCost"], j["saveRate"]))`;
  const python = process.env.E2E_PYTHON ?? "python";
  return JSON.parse(execFileSync(python, ["-c", code], { input: JSON.stringify(job), encoding: "utf8", maxBuffer: 1e8 }));
}

/** Starts the worker on the page and returns a function that gives it one task. */
async function startWorker(page: Page) {
  await page.goto("/about");
  await page.evaluate(() => {
    const worker = new Worker("/own-data-worker.js", { type: "module" });
    let last = 0;
    const ask = ({ csv, ...message }: { csv?: string }) =>
      new Promise((done) => {
        const id = ++last;
        worker.addEventListener("error", (e) => done({ failed: e.message || "the worker did not start" }));
        worker.addEventListener("message", ({ data }) => {
          if (data.id === id && !("step" in data)) done(data);
        });
        worker.postMessage({ ...message, id, content: csv === undefined ? undefined : new TextEncoder().encode(csv).buffer });
      });
    Object.assign(window, { ask });
  });
  return (message: object): Promise<Reply> =>
    page.evaluate((m) => (window as unknown as { ask(m: object): Promise<Reply> }).ask(m), message);
}

test("the browser gives the answers of normal Python, and the file cannot leave", async ({ page }) => {
  test.setTimeout(180_000);
  const requests: { url: string; method: string }[] = [];
  page.on("request", (r) => requests.push({ url: r.url(), method: r.method() }));
  const ask = await startWorker(page);

  for (const { csv, target, left, columns, value, offerCost, saveRate } of [telecom, gym]) {
    expect(await ask({ task: "read", csv })).toHaveProperty("answer");
    expect(await ask({ task: "check", target, left, columns })).toHaveProperty("answer.used");
    const reply = await ask({ task: "train", value, offerCost, saveRate });
    expect(reply.failed).toBeUndefined();
    const got = reply.answer as Result;
    const want = inPython({ csv, target, left, columns, value, offerCost, saveRate });
    expect(got.model).toBe(want.model);
    expect(got.threshold).toBe(want.threshold);
    expect(got.decision.contacted).toBe(want.decision.contacted);
    expect(got.decision.tp).toBe(want.decision.tp);
    expect(got.held_out.roc_auc).toBeCloseTo(want.held_out.roc_auc, 3);
    for (const [i, m] of want.models.entries()) expect(got.models[i].log_loss_mean).toBeCloseTo(m.log_loss_mean, 3);
    expect(got.validation.y_true).toEqual(want.validation.y_true);
    const gaps = got.validation.probs.map((p, i) => Math.abs(p - want.validation.probs[i]));
    expect(Math.max(...gaps)).toBeLessThan(0.001);
    expect(got.drivers?.map((d) => d.column)).toEqual(want.drivers?.map((d) => d.column));
  }

  // The worker's requests are seen at all; without this the next lines would prove nothing.
  expect(requests.some((r) => r.url.endsWith("/pyodide.asm.wasm"))).toBe(true);
  expect(requests.filter((r) => r.method !== "GET" || r.url.includes("?"))).toEqual([]);
  expect(requests.filter((r) => !/^(http:\/\/localhost:4173\/|data:|blob:)/.test(r.url))).toEqual([]);

  // Not only did it send nothing: it cannot, not even to the scoring service.
  const reach = (url: string) => page.workers()[0].evaluate((u) => fetch(u).then(() => "reached", () => "refused"), url);
  expect(await reach("http://localhost:4173/robots.txt")).toBe("reached");
  expect(await reach("http://localhost:8000/livez")).toBe("refused");
});

test("a file that cannot be used is refused with the reason, and the next one works", async ({ page }) => {
  test.setTimeout(120_000);
  const ask = await startWorker(page);
  expect((await ask({ task: "read", csv: "only one column\n1\n" })).refused).toContain("at least two column names");
  expect((await ask({ task: "values", target: "Status" })).failed).toBeTruthy();
  expect(await ask({ task: "read", csv: gym.csv })).toHaveProperty("answer.rows", 1200);
  expect((await ask({ task: "values", target: "Status" })).answer).toHaveLength(2);
  expect((await ask({ task: "check", target: "Status", left: "gestopt", columns: [] })).refused).toContain("at least one column");
});
