/**
 * Choosing a file (docs/STAGE2_PLAN.md, PR 2). The worker is played by a fake that records the
 * questions; that the real one answers them the same way is checked in e2e/own-data.spec.ts.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deviceProblem, likelyLeft, likelyTarget, maxMegabytes, sizeProblem, type Column, type Report } from "@/lib/ownData";
import YourData from "./YourData";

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
const RESULT = {
  model: "Logistic Regression", threshold: 0.2, break_even: 0.2,
  decision: { contacted: 300, tp: 150, fp: 150, profit: 12345.6, contact_everybody: 5, interval: [1, 2] },
  validation: { y_true: [], probs: Array(712).fill(0.5) },
};

type Message = { id: number; task: string; content?: ArrayBuffer; columns?: string[] } & Record<string, unknown>;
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
    this.onmessage?.({ data: { id: m.id, step: m.task === "train" ? "Decision Tree" : "Downloading Python" } });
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
  workers = [];
  replies = {
    read: () => ({ answer: { rows: 900, columns: COLUMNS } }),
    values: () => ({ answer: [{ value: "active", count: 600 }, { value: "cancelled", count: 200 }, { value: "paused", count: 90 }] }),
    check: () => ({ answer: REPORT }),
    train: () => ({ answer: RESULT }),
  };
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
    await screen.findByText(/Contact 300 of 712/);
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

it("an old result never stays beside changed choices", async () => {
  await ready();
  fill();
  press("Train the model");
  await screen.findByText(/Contact 300 of 712/);
  expect(screen.getByText(/Expected profit 12,346/)).toBeTruthy();
  type(/Cost of one/, "11");
  expect(screen.queryByText(/Contact 300/)).toBeNull();
});

it("leaving the page stops the work, and nothing is ever requested by the page itself", async () => {
  await ready();
  cleanup();
  expect(workers[0].terminate).toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
