import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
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

/** Current members, in a file with other columns first, a new plan, a cell that is a formula, and one who left. */
const current = ["E-mail;Prijs;Plan;Bezoeken;Lidnr;Status", ...Array.from({ length: 60 }, (_, i) =>
  `${i === 0 ? "=1+1" : `lid${i}@example.com`};${20 + (i % 17)},5;${i === 3 ? "goud" : ["basis", "plus", "gezin"][i % 3]};${i % 11};${i + 9000};${i === 7 ? "gestopt" : "actief"}`,
)].join("\n");

/** The contact list of normal Python. */
function listInPython(job: Job, threshold: number): string {
  return JSON.parse(python(job, `
s.train(j["value"], j["offerCost"], j["saveRate"])
s.score(j["current"].encode())
print(s.contacts(j["threshold"]))`, { current, threshold }));
}

const inPython = (job: Job): Result => JSON.parse(python(job, `print(s.train(j["value"], j["offerCost"], j["saveRate"]))`));

function python(job: Job, last: string, more: object = {}): string {
  const code = `
import json, sys
sys.path.insert(0, "backend")
from churn_intel.own_data import Session
j = json.loads(sys.stdin.buffer.read())
s = Session()
s.read(j["csv"].encode())
s.check(j["target"], j["left"], json.dumps(j["columns"]))
${last}`;
  const program = process.env.E2E_PYTHON ?? "python";
  return execFileSync(program, ["-c", code], { input: JSON.stringify({ ...job, ...more }), encoding: "utf8", maxBuffer: 1e8 });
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
  expect((await ask({ task: "values", target: "Status" })).failed).toBeTruthy(); // no file yet
  expect((await ask({ task: "read", csv: "only one column\n1\n" })).refused).toContain("at least two column names");
  // The browser has its own version of pandas, which has to notice this as well.
  expect((await ask({ task: "read", csv: "fee,plan\n12,50,x\n13,75,y\n" })).refused).toContain("more cells");
  expect(await ask({ task: "read", csv: "fee,plan\n12,x,\n13,y,\n" })).toHaveProperty("answer.rows", 2);
  expect(await ask({ task: "read", csv: gym.csv })).toHaveProperty("answer.rows", 1200);
  expect((await ask({ task: "values", target: "Status" })).answer).toHaveLength(2);
  expect((await ask({ task: "check", target: "Status", left: "gestopt", columns: [] })).refused).toContain("at least one column");
});

test("a visitor goes from a file to a decision on a small screen, with the keyboard", async ({ page }) => {
  test.setTimeout(150_000);
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  const serious = async (when: string) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    const found = violations.filter((v) => ["serious", "critical"].includes(v.impact ?? "")).map((v) => `${v.id}: ${v.nodes[0].target}`);
    expect(found, when).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `width ${when}`).toBeLessThanOrEqual(320);
    await page.screenshot({ path: `test-results/pages/your-data-${when.replace(/ /g, "-")}-320.png`, fullPage: true });
  };
  await page.setViewportSize({ width: 320, height: 800 });
  const requests: { url: string; method: string }[] = [];
  page.on("request", (r) => requests.push({ url: r.url(), method: r.method() }));
  await page.goto("/your-data");
  // The gym file with a column that is filled in only for those who left, and a long name.
  const [head, ...rows] = gym.csv.split("\n");
  const withDate = [`${head};opzegdatum_van_het_lidmaatschap_volgens_de_administratie`, ...rows.map((r, i) => `${r};${r.endsWith("gestopt") ? `2026-0${(i % 9) + 1}` : ""}`)];
  // Off until the app has taken over the HTML. A visitor cannot use it before; setInputFiles could.
  await expect(page.getByLabel("A CSV file of past customers")).toBeEnabled();
  await page.getByLabel("A CSV file of past customers").setInputFiles({ name: "leden.csv", mimeType: "text/csv", buffer: Buffer.from(withDate.join("\n")) });
  await expect(page.getByText("leden.csv: 1,200 rows and 6 columns.")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByLabel("Column that says who left")).toHaveValue("Status");
  await expect(page.getByRole("checkbox", { name: "Lidnr" })).not.toBeChecked();
  await page.getByLabel("Value that means").selectOption("gestopt");
  await expect(page.getByText("20 rows have no value there")).toBeVisible();
  await serious("chosen");

  // From here with the keyboard alone.
  await page.getByLabel("Value of a kept customer").focus();
  for (const [i, amount] of ["200", "10", "30"].entries()) {
    await page.keyboard.type(amount);
    if (i < 2) await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Enter");
  const warning = page.getByRole("group", { name: "Before training" });
  await expect(warning).toBeFocused();
  await expect(warning).toContainText("opzegdatum_van_het_lidmaatschap");
  await serious("warned");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const { decision, threshold } = inPython(gym);
  await expect(page.getByText(`Contact ${decision.contacted} of 944 customers.`)).toBeVisible({ timeout: 60_000 });
  await serious("done");

  // A table opened on a small screen scrolls inside itself, with its numbers in one piece.
  await page.getByText("Show the numbers").first().click();
  await serious("numbers");
  const cell = page.getByRole("region", { name: "Expected profit at every possible line" }).getByRole("cell").nth(3);
  expect((await cell.boundingBox())!.height).toBeLessThan(45);

  // Current customers: the downloaded list is the one normal Python makes.
  await page.getByLabel("A CSV file of current customers").setInputFiles({ name: "nu.csv", mimeType: "text/csv", buffer: Buffer.from(current) });
  await expect(page.getByText(/Contact \d+ of 59 current customers\./)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Plan: 1 customer with a value the model has not learned, such as “goud”.")).toBeVisible();
  await serious("listed");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the list" }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe("contact-list.csv");
  const list = readFileSync(await saved.path(), "utf8");
  expect(list).toBe(listInPython(gym, threshold));
  expect(list).toContain("lid11@example.com");
  expect(list).toContain(";'=1+1;");
  expect(list).not.toContain("lid7@example.com");

  // Nothing on the page, the footer included, speaks of the sample data.
  expect(await page.locator("body").innerText()).not.toMatch(/telecom|IBM|\$|Copy link|NaN|undefined/i);

  // Printed: the answer and what it rests on, without the form.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByLabel("Value of a kept customer")).toBeHidden();
  await expect(page.getByRole("definition").filter({ hasText: "leden.csv" })).toBeVisible();
  await page.emulateMedia({ media: null });

  // The file, the choices and the amounts went nowhere: not into a request, the address or storage.
  expect(requests.some((r) => r.url.endsWith("/pyodide.asm.wasm"))).toBe(true);
  expect(requests.filter((r) => r.method !== "GET" || /[?]|leden|gestopt|opzeg|nu\.csv|example\.com|goud/i.test(r.url))).toEqual([]);
  expect(requests.filter((r) => !/^(http:\/\/localhost:4173\/|data:|blob:)/.test(r.url))).toEqual([]);
  expect(page.url()).toBe("http://localhost:4173/your-data");
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).toBe("[{},{}]");
  expect(problems).toEqual([]);
});
