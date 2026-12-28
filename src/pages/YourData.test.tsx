/**
 * Choosing a file (docs/STAGE2_PLAN.md, PR 2). The worker is played by a fake that records the
 * questions; that the real one answers them the same way is checked in e2e/own-data.spec.ts.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { plainAmount } from "@/lib/format";
import { deviceProblem, likelyLeft, likelyTarget, maxMegabytes, sizeProblem, type Column, type Report } from "@/lib/ownData";
import { stubLayout } from "@/test/results";
import YourData from "./YourData";

const saveFile = vi.hoisted(() => vi.fn());
vi.mock("@/services/exportUtils", () => ({ saveFile }));

const column = (name: string, over: Partial<Column> = {}): Column => ({
  name, kind: "text", distinct: 3, missing: 0, examples: ["a", "b"], leave_out: null, ...over,
});
const COLUMNS = [
  column("member no", { kind: "number", distinct: 900, leave_out: "identifier" }),
  column("country", { distinct: 1, leave_out: "one_value" }),
  column("note", { distinct: 80, leave_out: "many_texts" }),
  column("visits", { kind: "number", distinct: 12, missing: 7, examples: ["3", "5"] }),
  column("cancel date", { distinct: 40 }),
  column("Status", { distinct: 3 }),
];
const REPORT: Report = {
  rows: 900, used: 890, repeated: 0, without_answer: 10, leavers: 200, stayers: 690, counted_as_stayed: ["active", "paused"], suspicious: [],
};
/** 300 customers at 60%, half of them left; 700 at 5%, of whom 14 left. */
const VALIDATION = {
  y_true: [...Array(1000).keys()].map((i) => (i < 150 || (i >= 300 && i < 314) ? 1 : 0)),
  probs: [...Array(1000).keys()].map((i) => (i < 300 ? 0.6 : 0.05)),
};
const RESULT = {
  model: "Logistic Regression",
  models: [{ name: "Logistic Regression", log_loss_mean: 0.41 }, { name: "Decision Tree", log_loss_mean: 0.45 }],
  decision: { interval: [4321, 7654] },
  reliability: { max_gap: 0.04, bins: [{ n: 700, predicted: 0.05, observed: 0.02, gap: 0.03 }, { n: 300, predicted: 0.6, observed: 0.5, gap: 0.1 }] },
  held_out: { customers: 250, roc_auc: 0.81, max_gap: 0.07 },
  drivers: [{ column: "tenure", effect: 0.7 }, { column: "visits", effect: 0.2 }],
  validation: VALIDATION,
};

/** Five customers, three of them from the line at 17%, one exactly on it. */
const SCORED = { rows: 7, left_already: 2, unknown: [], probs: [0.9, 0.17, 0.1699, 0.3, 0.01] };
const LIST = new Blob(["list"]);

type Message = { id: number; task: string; content?: unknown; columns?: string[] } & Record<string, unknown>;
type Reply = { answer: unknown } | { refused: string } | { failed: string } | null;
let workers: FakeWorker[] = [];
let replies: Record<string, (m: Message) => Reply> = {};
class FakeWorker {
  onmessage: ((e: { data: object }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  asked: Message[] = [];
  terminate = vi.fn();
  constructor(public address: string) { workers.push(this); }
  postMessage(m: Message) {
    this.asked.push(m);
    const step = { read: "Downloading Python", train: "Decision Tree" }[m.task];
    if (step) this.onmessage?.({ data: { id: m.id, step } });
    const reply = replies[m.task](m);
    if (reply) queueMicrotask(() => this.onmessage?.({ data: { id: m.id, ...reply } }));
  }
}
const asked = (task: string) => workers.flatMap((w) => w.asked).filter((m) => m.task === task);

const file = (name = "members.csv", size?: number) => {
  const f = new File(["a,b\n1,2\n"], name);
  if (size !== undefined) Object.defineProperty(f, "size", { value: size });
  return f;
};
const choose = (f = file()) => fireEvent.change(screen.getByLabelText("A CSV file of past customers"), { target: { files: [f] } });
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** Long enough for something wrong to happen. */
const settle = () => act(() => new Promise((done) => setTimeout(done, 30)));
const fill = () => { type(/Value of a kept/, "200"); type(/Cost of one/, "10"); type(/Offers that work/, "30"); };
/** Opens the page with a file read and everything chosen but the amounts. */
async function ready() {
  render(<MemoryRouter><YourData /></MemoryRouter>);
  choose();
  await screen.findByText(/200 of 890 customers left/);
}

beforeEach(() => {
  stubLayout();
  workers = [];
  replies = {
    read: () => ({ answer: { rows: 900, columns: COLUMNS } }),
    values: () => ({ answer: [{ value: "active", count: 600 }, { value: "cancelled", count: 200 }, { value: "paused", count: 90 }] }),
    check: () => ({ answer: REPORT }),
    train: () => ({ answer: RESULT }),
    score: () => ({ answer: SCORED }),
    contacts: () => ({ answer: LIST }),
  };
  saveFile.mockClear();
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("before anything is downloaded", () => {
  it("says how much the first use downloads, and starts nothing", () => {
    render(<MemoryRouter><YourData /></MemoryRouter>);
    expect(screen.getByText(/downloads about 33 MB/)).toBeTruthy();
    expect(workers).toHaveLength(0);
  });

  it("refuses a file that is too large, without starting the worker", () => {
    render(<MemoryRouter><YourData /></MemoryRouter>);
    choose(file("big.csv", 20_000_001));
    expect(screen.getByRole("alert").textContent).toMatch(/21 MB.*at most 20 MB/);
    expect(workers).toHaveLength(0);
  });

  it("tells an iPhone to use a computer instead of offering the file button", () => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)", maxTouchPoints: 5 });
    render(<MemoryRouter><YourData /></MemoryRouter>);
    expect(screen.getByRole("alert").textContent).toMatch(/open it on a computer/);
    expect(screen.queryByLabelText(/CSV file/)).toBeNull();
  });

  it("knows the devices", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605";
    const android = { userAgent: "Mozilla/5.0 (Linux; Android 10; K) Chrome/159 Mobile Safari/537.36", maxTouchPoints: 5 };
    expect(deviceProblem({ userAgent: mac, maxTouchPoints: 5 })).toMatch(/iPad/);
    expect(deviceProblem({ userAgent: mac, maxTouchPoints: 0 })).toBeNull();
    expect(deviceProblem(android)).toBeNull();
    expect([maxMegabytes(android), maxMegabytes({ userAgent: mac, maxTouchPoints: 0 })]).toEqual([5, 20]);
    expect(sizeProblem({ size: 6e6 }, 5)).toMatch(/On a computer it can be up to 20 MB/);
    expect(sizeProblem({ size: 0 })).toMatch(/empty/);
  });
});

describe("the choices", () => {
  it("leave out what cannot help, each with its reason, and the visitor can change it", async () => {
    await ready();
    const box = (name: string) => screen.getByRole("checkbox", { name });
    for (const [name, reason] of [["member no", /customer number/], ["country", /same for everybody/], ["note", /more than 50/]] as const) {
      expect(box(name)).not.toBeChecked();
      expect(box(name)).toHaveAccessibleDescription(reason);
    }
    expect(box("visits")).toBeChecked();
    expect(box("visits")).toHaveAccessibleDescription(/7 empty/);
    fill();
    fireEvent.click(box("note"));
    fireEvent.click(box("cancel date"));
    press("Train the model");
    await screen.findByText(/Contact 300 of 1,000/);
    expect(asked("check")[0]).toMatchObject({ target: "Status", left: "cancelled", columns: ["note", "visits"] });
    expect(asked("train")[0]).toMatchObject({ value: 200, offerCost: 10, saveRate: 0.3 });
  });

  it("never offer the column that says who left as something to predict from", async () => {
    await ready();
    expect(screen.queryByRole("checkbox", { name: "Status" })).toBeNull();
    type(/Column that says who left/, "cancel date");
    expect(await screen.findByRole("checkbox", { name: "Status" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "cancel date" })).toBeNull();
  });

  it("say what counts as stayed and how many rows are not used", async () => {
    await ready();
    expect(screen.getByText(/Counted as stayed: “active”, “paused”/).textContent).toMatch(/10 rows have no value there/);
  });

  it("are guessed only without doubt", () => {
    expect(likelyTarget(COLUMNS)).toBe("Status");
    expect(likelyTarget([...COLUMNS, column("Churn")])).toBe("");
    expect(likelyTarget([column("status text", { distinct: 40 })])).toBe("");
    expect(likelyLeft([{ value: "No", count: 5 }, { value: "Yes", count: 2 }])).toBe("Yes");
    expect(likelyLeft([{ value: "left", count: 5 }, { value: "cancelled", count: 2 }])).toBe("");
  });
});

describe("the amounts", () => {
  it("start empty, and training waits for them", async () => {
    await ready();
    for (const label of [/Value of a kept/, /Cost of one/, /Offers that work/]) expect(screen.getByLabelText(label)).toHaveValue("");
    press("Train the model");
    expect(screen.getByRole("alert").textContent).toBe("Fill in the three amounts.");
    expect(screen.getByLabelText(/Cost of one/)).toBeInvalid();
    await settle();
    expect(asked("check")).toHaveLength(0);
  });
});

describe("warnings before training", () => {
  it("a column that gives the answer away stops the training until the visitor decides", async () => {
    replies.check = (m) => ({ answer: { ...REPORT, suspicious: m.columns!.includes("cancel date") ? [{ name: "cancel date", auc: 1 }] : [] } });
    await ready();
    fill();
    press("Train the model");
    expect((await screen.findByRole("group", { name: "Before training" })).textContent).toContain("“cancel date” tells almost perfectly");
    expect(asked("train")).toHaveLength(0);
    press("Leave it out and train");
    await screen.findByText(/Contact 300/);
    expect(asked("check")[1].columns).toEqual(["visits"]);
    expect(screen.getByRole("checkbox", { name: "cancel date" })).not.toBeChecked();
  });

  it("copies of rows are reported, and the visitor can go on", async () => {
    replies.check = () => ({ answer: { ...REPORT, repeated: 40 } });
    await ready();
    fill();
    press("Train the model");
    expect((await screen.findByRole("group", { name: "Before training" })).textContent).toContain("40 rows are exact copies");
    expect(asked("train")).toHaveLength(0);
    press("Train anyway");
    await screen.findByText(/Contact 300/);
  });
});

describe("when it goes wrong", () => {
  it("a refusal is shown in the engine's words", async () => {
    replies.check = () => ({ refused: "99 customers left. At least 100 are needed." });
    await ready();
    fill();
    press("Train the model");
    expect((await screen.findByRole("alert")).textContent).toBe("99 customers left. At least 100 are needed.");
    expect(asked("train")).toHaveLength(0);
  });

  it("a fault is explained and can be tried again", async () => {
    replies.read = () => ({ failed: "HTTP 503" });
    render(<MemoryRouter><YourData /></MemoryRouter>);
    choose();
    expect((await screen.findByRole("alert")).textContent).toMatch(/connection may have failed/);
    replies.read = () => ({ answer: { rows: 900, columns: COLUMNS } });
    press("Try again");
    await screen.findByText(/200 of 890 customers left/);
    expect(workers).toHaveLength(2);
    expect(workers[0].terminate).toHaveBeenCalled();
  });

  it("training can be stopped, and started again with the same choices", async () => {
    replies.train = () => null;
    await ready();
    fill();
    press("Train the model");
    await screen.findByText("Training the second model.");
    press("Stop");
    expect(workers[0].terminate).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
    replies.train = () => ({ answer: RESULT });
    press("Train the model");
    await screen.findByText(/Contact 300/);
    expect(workers).toHaveLength(2);
    expect(workers[1].asked.map((m) => m.task)).toEqual(["read", "check", "train"]);
  });

  it("another file replaces the first one while that is still being read", async () => {
    replies.read = () => null;
    render(<MemoryRouter><YourData /></MemoryRouter>);
    choose(file("first.csv"));
    await waitFor(() => expect(asked("read")).toHaveLength(1));
    replies.read = () => ({ answer: { rows: 900, columns: COLUMNS } });
    choose(file("second.csv"));
    expect(await screen.findByText(/second\.csv: 900 rows/)).toBeTruthy();
    expect(workers[0].terminate).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

/** Everything on the page as text, without the parts of the form. */
const text = () => document.body.textContent!.replace(/\s+/g, " ");
async function trained(result: object = RESULT) {
  replies.train = () => ({ answer: result });
  await ready();
  fill();
  press("Train the model");
  await screen.findByRole("heading", { name: "Result" });
}

describe("the result", () => {
  it("is worked out from the predictions, with the range of the training", async () => {
    await trained();
    // 150 leavers x 30% x 200, less 300 offers at 10; everybody: 164 x 60 - 10,000.
    expect(text()).toContain("Contact 300 of 1,000 customers.Expected profit 6,000, likely between 4,321 and 7,654. Contacting everybody would lose 160.");
  });

  it("follows new amounts without new training, and then has its own range", async () => {
    await trained();
    type(/Cost of one/, "20");
    expect(text()).toContain("Contact 300 of 1,000 customers.Expected profit 3,000, likely between");
    expect(text()).not.toContain("4,321");
    expect(screen.getByText("Cost of one offer", { selector: "dt" }).nextSibling!.textContent).toBe("20");
    expect(asked("train")).toHaveLength(1);
    type(/Cost of one/, "10");
    expect(text()).toContain("4,321");
  });

  it("is withdrawn while an amount cannot be used, and typing keeps the focus", async () => {
    await trained();
    const cost = screen.getByLabelText(/Cost of one/);
    cost.focus();
    type(/Cost of one/, "");
    expect(screen.queryByRole("heading", { name: "Result" })).toBeNull();
    type(/Cost of one/, "12");
    expect(screen.getByRole("heading", { name: "Result" })).toBeTruthy();
    expect(document.activeElement).toBe(cost);
  });

  it("is withdrawn when a column changes", async () => {
    await trained();
    fireEvent.click(screen.getByRole("checkbox", { name: "visits" }));
    expect(screen.queryByRole("heading", { name: "Result" })).toBeNull();
  });

  it("never comes from training on choices that changed meanwhile", async () => {
    replies.train = () => null;
    await ready();
    fill();
    press("Train the model");
    await screen.findByText("Training the second model.");
    fireEvent.click(screen.getByRole("checkbox", { name: "visits" }));
    expect(workers[0].terminate).toHaveBeenCalled();
    const { id } = asked("train")[0];
    await act(async () => workers[0].onmessage?.({ data: { id, answer: RESULT } }));
    await settle();
    expect(screen.queryByRole("heading", { name: "Result" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("uses the visitor's words, not those of the sample data", async () => {
    await trained();
    expect(text()).not.toMatch(/telecom|IBM|\$|Copy link|NaN|undefined/);
    // The sample data has a column of this name, with a label of its own.
    expect(screen.getByText("tenure")).toBeTruthy();
    expect(screen.queryByText("Months as a customer")).toBeNull();
  });

  it("says what it rests on, for a printed page without the form", async () => {
    await trained();
    const basis = screen.getByRole("heading", { name: "What this is based on" }).closest("section")!.textContent!;
    for (const part of ["members.csv", "“cancelled” in “Status”", "200", "30.0%", "890 of 900 rows", "visits; cancel date"]) expect(basis).toContain(part);
    const files = screen.getAllByLabelText(/CSV file/);
    expect(files).toHaveLength(2);
    for (const input of files) expect(input.closest(".print\\:hidden")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Result" }).closest(".print\\:hidden")).toBeNull();
  });

  it("states its limits", async () => {
    await trained();
    expect(text()).toContain("assumes that 30% of offers work");
    expect(text()).toContain("as they were before they left");
    expect(text()).toContain("The model is not saved");
    expect(text()).toContain("The other 250 were set aside");
    expect(text()).toContain("With fewer than 2,000 customers these two figures can be off by a lot");
  });

  it("leaves out the small-file warning for a large file", async () => {
    replies.check = () => ({ answer: { ...REPORT, used: 2000 } });
    await trained();
    expect(text()).not.toContain("can be off by a lot");
  });

  it("says so when a decision tree has no drivers", async () => {
    await trained({ ...RESULT, model: "Decision Tree", drivers: null });
    expect(text()).toContain("Not available for a decision tree");
  });

  it("warns when it should not be acted on", async () => {
    await trained({ ...RESULT, decision: { interval: [-50, 9000] }, reliability: { ...RESULT.reliability, max_gap: 0.2 } });
    expect(text()).toContain("The range includes a loss");
    expect(text()).toContain("off by up to 20.0%");
    cleanup();
    // Of the 300 contacted only 10 left: the offers cost more than they bring.
    await trained({ ...RESULT, validation: { ...VALIDATION, y_true: VALIDATION.y_true.map((_, i) => (i < 10 ? 1 : 0)) } });
    expect(text()).toContain("Do not act on it");
    cleanup();
    // Everybody left, so an offer pays for everybody.
    await trained({ ...RESULT, validation: { ...VALIDATION, y_true: VALIDATION.y_true.map(() => 1) } });
    expect(text()).toContain("you do not need a model");
  });

  it("can be to contact nobody", async () => {
    await trained();
    expect(text()).not.toMatch(/Do not act on it|do not need a model|includes a loss|off by up to/);
    type(/Cost of one/, "61");
    expect(text()).toContain("Contact nobody.An offer costs 61 and is expected to bring back at most 60");
  });
});

describe("the contact list", () => {
  const chooseCurrent = (f = file("now.csv")) => fireEvent.change(screen.getByLabelText("A CSV file of current customers"), { target: { files: [f] } });

  it("counts the customers from the line up, and downloads them for the same line", async () => {
    await trained();
    const f = file("now.csv");
    chooseCurrent(f);
    await screen.findByText("Contact 3 of 5 current customers.");
    expect(asked("score")[0].content).toBe(f);
    expect(text()).toContain("now.csv: everyone with a churn probability of 17% or more. 2 customers in the file already left and are not counted.");
    press("Download the list");
    await waitFor(() => expect(saveFile).toHaveBeenCalledWith(LIST, "contact-list.csv"));
    expect(asked("contacts")[0].threshold).toBe(0.17);
    expect(text()).toContain("Contact 3 of 5");
  });

  it("follows new amounts without a new file, also after a moment without an amount", async () => {
    await trained();
    chooseCurrent();
    await screen.findByText(/Contact 3 of 5/);
    type(/Cost of one/, "");
    type(/Cost of one/, "15");
    expect(text()).toContain("Contact 2 of 5 current customers.");
    press("Download the list");
    await waitFor(() => expect(asked("contacts")[0]?.threshold).toBe(0.25));
    expect(asked("score")).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "Download the list" })).toBeEnabled());
    type(/Cost of one/, "59");
    expect(text()).toContain("so there is no list to make");
    expect(screen.queryByRole("button", { name: "Download the list" })).toBeNull();
  });

  it("offers no download when nobody reaches the line", async () => {
    replies.score = () => ({ answer: { ...SCORED, probs: [0.1, 0.16] } });
    await trained();
    chooseCurrent();
    await screen.findByText("Contact none of your current customers.");
    expect(screen.queryByRole("button", { name: "Download the list" })).toBeNull();
  });

  it("is not offered when the choice loses money on past customers", async () => {
    await trained({ ...RESULT, validation: { ...VALIDATION, y_true: VALIDATION.y_true.map((_, i) => (i < 10 ? 1 : 0)) } });
    expect(text()).toContain("so there is no list to make");
    expect(screen.queryByLabelText("A CSV file of current customers")).toBeNull();
  });

  it("names the cells the model does not know", async () => {
    replies.score = () => ({ answer: { ...SCORED, unknown: [
      { name: "Plan", new: 1, empty: 0, outside: 0, examples: ["gold"] },
      { name: "Fee", new: 0, empty: 4, outside: 2, examples: [] },
    ] } });
    await trained();
    chooseCurrent();
    await screen.findByText(/Some cells are new to the model/);
    expect(text()).toContain("Plan: 1 customer with a value the model has not learned, such as “gold”.");
    expect(text()).toContain("Fee: 4 customers with an empty cell, which the model has not seen in this column; 2 customers with a number lower or higher than any the model has seen.");
  });

  it("shows a refusal in the engine's words, and another file can follow", async () => {
    replies.score = () => ({ refused: "This file has no column “visits”." });
    await trained();
    chooseCurrent();
    expect((await screen.findByRole("alert")).textContent).toBe("This file has no column “visits”.");
    replies.score = () => ({ answer: SCORED });
    chooseCurrent();
    await screen.findByText(/Contact 3 of 5/);
    expect(screen.queryByRole("alert")).toBeNull();
    chooseCurrent(file("big.csv", 20_000_001));
    expect(screen.getByRole("alert").textContent).toMatch(/at most 20 MB/);
    expect(text()).not.toContain("Contact 3 of 5");
    expect(asked("score")).toHaveLength(2);
  });

  it("can be stopped without losing the model, and a late answer is ignored", async () => {
    replies.score = () => null;
    await trained();
    chooseCurrent();
    await screen.findByText("Working out the probabilities.");
    press("Stop");
    expect(workers[0].terminate).not.toHaveBeenCalled();
    const { id } = asked("score")[0];
    await act(async () => workers[0].onmessage?.({ data: { id, answer: SCORED } }));
    await settle();
    expect(text()).not.toContain("Contact 3 of 5");
    replies.score = () => ({ answer: SCORED });
    chooseCurrent();
    await screen.findByText(/Contact 3 of 5/);
    expect(workers).toHaveLength(1);
  });

  it("asks for a new training when the worker is gone, and starts none without a model", async () => {
    await trained();
    await act(async () => workers[0].onerror?.({ message: "out of memory" }));
    chooseCurrent();
    expect((await screen.findByRole("alert")).textContent).toMatch(/Press “Train the model” again/);
    expect(workers).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("goes away with the result it belongs to", async () => {
    await trained();
    chooseCurrent();
    await screen.findByText(/Contact 3 of 5/);
    fireEvent.click(screen.getByRole("checkbox", { name: "visits" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "visits" }));
    press("Train the model");
    await screen.findByRole("heading", { name: "Who to contact now" });
    expect(text()).not.toContain("Contact 3 of 5");
  });
});

it("plain amounts keep cents only while they matter", () => {
  expect([0.4, 12, 99.5, 1234.56, -3.25, -0.001, 0].map(plainAmount)).toEqual(["0.40", "12", "99.50", "1,235", "-3.25", "0", "0"]);
});

it("leaving the page stops the work, and nothing is ever requested by the page itself", async () => {
  await ready();
  cleanup();
  expect(workers[0].terminate).toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
