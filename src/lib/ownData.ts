/**
 * The page's side of public/own-data-worker.js, which trains on a visitor's own file inside
 * their browser (docs/STAGE2_PLAN.md). The page hands the file over unread:
 * the worker reads it, and the worker can connect to this site only.
 */
export type Column = {
  name: string;
  kind: "number" | "text";
  distinct: number;
  missing: number;
  examples: string[];
  leave_out: "one_value" | "identifier" | "many_texts" | null;
};
export type FileInfo = { rows: number; columns: Column[] };
export type ValueCount = { value: string; count: number };
export type Report = {
  rows: number;
  used: number;
  repeated: number;
  without_answer: number;
  leavers: number;
  stayers: number;
  counted_as_stayed: string[];
  suspicious: { name: string; auc: number }[];
};
export type ReliabilityBin = { n: number; predicted: number; observed: number; gap: number };
export type OwnResult = {
  model: string;
  models: { name: string; log_loss_mean: number }[];
  /** For the amounts of the training only. The page works out every other figure from `validation`. */
  decision: { interval: [number, number] };
  reliability: { bins: ReliabilityBin[]; max_gap: number };
  held_out: { customers: number; roc_auc: number; max_gap: number };
  /** Null for a decision tree. */
  drivers: { column: string; effect: number }[] | null;
  validation: { y_true: number[]; probs: number[] };
};
/** Cells of current customers that the training customers did not have in this column. */
export type Unknown = { name: string; new: number; empty: number; outside: number; examples: string[] };
export type Scored = { rows: number; left_already: number; unknown: Unknown[]; probs: number[] };

type Task =
  | { task: "values"; target: string }
  | { task: "check"; target: string; left: string; columns: string[] }
  | { task: "train"; value: number; offerCost: number; saveRate: number };

/** The file or a choice cannot be used. The message is written for the visitor. */
export class Refused extends Error {}
/** The visitor stopped the work. */
export class Cancelled extends Error {}

const MB = 1_000_000;
/** About what the first use downloads; see scripts/python-files.mjs. */
export const DOWNLOAD_MB = 33;
/**
 * The engine takes 20 MB. The phone check used 1 MB and 196 MB of memory. A 5 MB file needs
 * 282 MB, measured on a computer: a cautious step up, not something a phone has shown.
 */
const MAX_MB = { computer: 20, phone: 5 };

type Device = Pick<Navigator, "userAgent" | "maxTouchPoints">;
// An iPad calls itself a Mac, but no Mac has a touch screen.
const isApple = ({ userAgent, maxTouchPoints }: Device) =>
  /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);

/** Why this device cannot do the training, or null. Asked before anything is downloaded. */
export function deviceProblem(device: Device = navigator): string | null {
  if (isApple(device)) return "This page has not been tested on an iPhone or iPad yet. Please open it on a computer.";
  if (typeof WebAssembly === "undefined" || typeof Worker === "undefined") {
    return "This browser is too old for this page. Please update it or use another one.";
  }
  return null;
}

export const maxMegabytes = (device: Device = navigator) => (/Android|Mobi/.test(device.userAgent) ? MAX_MB.phone : MAX_MB.computer);

/** Why this file cannot be used, or null, as far as its size tells. */
export function sizeProblem(file: Pick<File, "size">, limit = maxMegabytes()): string | null {
  if (file.size === 0) return "This file is empty.";
  if (file.size <= limit * MB) return null;
  const more = limit < MAX_MB.computer ? ` On a computer it can be up to ${MAX_MB.computer} MB.` : "";
  return `This file has ${Math.ceil(file.size / MB)} MB. Here it can have at most ${limit} MB.${more}`;
}

const STEPS: Record<string, string> = {
  "Downloading Python": `Downloading the tools, about ${DOWNLOAD_MB} MB the first time`,
  "Downloading the packages": `Downloading the tools, about ${DOWNLOAD_MB} MB the first time`,
  Starting: "Starting the tools",
  "Logistic Regression": "Training the first model",
  "Decision Tree": "Training the second model",
  "Final model": "Training the chosen model on all training customers",
  Decision: "Working out the decision",
};

/** One file in one worker. After `cancel` the next question starts a new worker by itself. */
export class OwnDataFile {
  private worker: Worker | null = null;
  private info: Promise<FileInfo> | null = null;
  private last = 0;
  private waiting = new Map<number, { resolve: (answer: never) => void; reject: (e: Error) => void }>();

  constructor(private file: Blob, private onStep: (text: string) => void) {}

  /** The columns of the file. Starts the worker, which downloads Python, when there is none. */
  read(): Promise<FileInfo> {
    this.info ??= this.start();
    return this.info;
  }

  async ask<T>(task: Task): Promise<T> {
    await this.read();
    return this.send<T>(task);
  }

  /** Current customers, by the trained model. A new worker would have no model, so none is started. */
  score(file: Blob): Promise<Scored> {
    return this.send({ task: "score", content: file });
  }

  /** The list as a CSV file, for the file given to `score` last. */
  contacts(threshold: number): Promise<Blob> {
    return this.send({ task: "contacts", threshold });
  }

  cancel() {
    this.stop(new Cancelled("Stopped"));
  }

  private async start(): Promise<FileInfo> {
    const worker = (this.worker = new Worker("/own-data-worker.js", { type: "module" }));
    worker.onerror = (e) => this.stop(new Error(e.message || "The worker did not start"));
    worker.onmessage = ({ data }) => {
      if ("step" in data) return this.onStep(STEPS[data.step] ?? data.step);
      const question = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if ("answer" in data) question?.resolve(data.answer as never);
      else question?.reject("refused" in data ? new Refused(data.refused) : new Error(data.failed));
    };
    this.onStep("Reading the file");
    try {
      return await this.send<FileInfo>({ task: "read", content: this.file });
    } catch (e) {
      if (this.worker === worker) this.stop(e as Error);
      throw e;
    }
  }

  private send<T>(message: object): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (!this.worker) return reject(new Cancelled("Stopped"));
      const id = ++this.last;
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage({ ...message, id });
    });
  }

  private stop(reason: Error) {
    this.worker?.terminate();
    this.worker = null;
    this.info = null;
    const waiting = [...this.waiting.values()];
    this.waiting.clear();
    waiting.forEach(({ reject }) => reject(reason));
  }
}

/** A column whose name says that it holds who left, to save the visitor a choice. */
export function likelyTarget(columns: Column[]): string {
  const named = columns.filter((c) => c.distinct >= 2 && c.distinct <= 10 && /churn|attrit|cancel|exited|\bleft\b|status/i.test(c.name));
  return named.length === 1 ? named[0].name : "";
}

/** The value that means "left", only when there is no doubt. */
export function likelyLeft(values: ValueCount[]): string {
  const words = values.filter((v) => /^(yes|y|true|1|left|churned|cancell?ed|exited)$/i.test(v.value));
  return words.length === 1 ? words[0].value : "";
}

/** "Who left" needs at least two values and few enough to choose from. */
export const canBeTarget = (c: Column) => c.distinct >= 2 && c.distinct <= 50;
