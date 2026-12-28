import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { ContactList, type Current } from "@/components/ContactList";
import { Field, FILE_INPUT } from "@/components/Field";
import { OwnResultView, type Basis } from "@/components/OwnResult";
import { Page, Section } from "@/components/Page";
import { count, percent } from "@/lib/format";
import {
  Cancelled,
  canBeTarget,
  deviceProblem,
  DOWNLOAD_MB,
  likelyLeft,
  likelyTarget,
  maxMegabytes,
  OwnDataFile,
  Refused,
  sizeProblem,
  type Column,
  type FileInfo,
  type OwnResult,
  type Report,
  type ValueCount,
} from "@/lib/ownData";
import { parseScenario } from "@/lib/scenario";
import { saveFile } from "@/services/exportUtils";

const REASONS: Record<NonNullable<Column["leave_out"]>, string> = {
  one_value: "Left out: the same for everybody.",
  identifier: "Left out: looks like a customer number or name, different in every row.",
  many_texts: "Left out: more than 50 different texts.",
};
const AMOUNTS = [
  ["value", "Value of a kept customer", "What you earn, in your currency, when someone who was leaving stays."],
  ["cost", "Cost of one offer", "In your currency. Paid for everyone you contact."],
  ["success", "Offers that work, in percent", "Out of 100 leaving customers who get an offer, how many stay? Your file cannot show this."],
] as const;
type Amounts = Record<(typeof AMOUNTS)[number][0], string>;
type Problem = { text: string; retry?: () => void };

const names = (list: string[]) => list.map((n) => `“${n}”`).join(", ");

function ColumnChoice({ column, checked, onChange }: { column: Column; checked: boolean; onChange: () => void }) {
  const id = useId();
  const { name, kind, distinct, missing, examples, leave_out } = column;
  return (
    <li className="flex gap-3 border-b py-3">
      <input id={id} type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-primary" checked={checked} onChange={onChange} aria-describedby={`${id}-about`} />
      <div className="min-w-0">
        <label htmlFor={id} className="font-medium">{name}</label>
        <p id={`${id}-about`} className="text-sm text-muted-foreground">
          {leave_out && <strong className="font-medium text-foreground">{REASONS[leave_out]} </strong>}
          {kind === "number" ? "Numbers" : `${count(distinct)} different ${distinct === 1 ? "text" : "texts"}`}
          {examples.length > 0 && `, such as ${examples.map((e) => (e.length > 30 ? `${e.slice(0, 30)}…` : e)).join("; ")}`}
          {missing > 0 && `. ${count(missing)} empty`}.
        </p>
      </div>
    </li>
  );
}

function Warnings({ report, onLeaveOut, onGoOn }: { report: Report; onLeaveOut: () => void; onGoOn: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  const { suspicious, repeated } = report;
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label="Before training" className="mt-8 border-l-4 border-risk pl-4 outline-none">
      <h3 className="text-xl">Before training</h3>
      {suspicious.length > 0 && (
        <p className="mt-3 max-w-prose">
          {names(suspicious.map((s) => s.name))} {suspicious.length === 1 ? "tells" : "tell"} almost perfectly who left. Was
          this known <em>before</em> the customer left? A cancellation date or a final bill was not, and with it the result
          would be worthless.
        </p>
      )}
      {repeated > 0 && (
        <p className="mt-3 max-w-prose">
          {count(repeated)} {repeated === 1 ? "row is an exact copy of another row" : "rows are exact copies of other rows"}. If
          they are the same customers, remove them from the file: copies make the model look better than it is.
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        {suspicious.length > 0 && (
          <button type="button" className="button" onClick={onLeaveOut}>Leave {suspicious.length === 1 ? "it" : "them"} out and train</button>
        )}
        <button type="button" className="button-quiet" onClick={onGoOn}>Train anyway</button>
      </div>
    </div>
  );
}

function Tool() {
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<FileInfo | null>(null);
  const [target, setTarget] = useState("");
  const [values, setValues] = useState<ValueCount[]>([]);
  const [left, setLeft] = useState("");
  const [used, setUsed] = useState<Set<string>>(new Set());
  const [amounts, setAmounts] = useState<Amounts>({ value: "", cost: "", success: "" });
  const [asked, setAsked] = useState(false); // "Train" was pressed, so empty fields are now mistakes
  const [step, setStep] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [trained, setTrained] = useState<{ result: OwnResult; basis: Basis } | null>(null);
  // Not inside the result, which goes away while an amount is being typed.
  const [current, setCurrent] = useState<Current | null>(null);
  const source = useRef<OwnDataFile | null>(null);
  const jobs = useRef(0); // the number of the latest piece of work; older ones no longer count
  const training = useRef(false);
  const answer = useRef<HTMLDivElement>(null);

  useEffect(() => () => source.current?.cancel(), []);
  useEffect(() => { if (trained) answer.current?.focus(); }, [trained]);

  /** Runs one piece of work, with its progress, and turns every way it can end into words. */
  async function work(first: string, job: (from: OwnDataFile, counts: () => boolean) => Promise<void>) {
    const from = source.current;
    if (!from) return;
    const id = ++jobs.current;
    const counts = () => source.current === from && jobs.current === id;
    setProblem(null);
    setStep(first);
    try {
      await job(from, counts);
    } catch (e) {
      // Another file or column was chosen meanwhile: this work no longer matters.
      if (!counts() || e instanceof Cancelled) return;
      setProblem(e instanceof Refused
        ? { text: e.message }
        : {
          text: "The work stopped with an error. The connection may have failed, or the file may need more memory than this device has.",
          retry: () => void work(first, job),
        });
    } finally {
      if (counts()) setStep(null);
    }
  }

  function stop() {
    source.current?.cancel();
    jobs.current++;
    training.current = false;
    setStep(null);
  }

  /** A choice changed: what was worked out, or is being worked out, belongs to the old one. */
  function outdated() {
    if (training.current) stop();
    setReport(null);
    setTrained(null);
    setCurrent(null);
    setProblem(null);
  }

  /** One question about the current customers. Its answer counts only while `mine` is still shown. */
  async function askAbout(mine: Current, job: (from: OwnDataFile) => Promise<Partial<Current>>) {
    setCurrent(mine);
    let end: Partial<Current>;
    try {
      end = await job(source.current!);
    } catch (e) {
      end = {
        problem: e instanceof Refused
          ? e.message
          : e instanceof Cancelled
            ? "The trained model is gone. Press “Train the model” again, then choose this file again."
            : "This did not work. The file may need more memory than this device has. Choose the file again, or train the model again.",
      };
    }
    setCurrent((now) => (now === mine ? { ...mine, busy: undefined, ...end } : now));
  }

  function chooseCurrent(chosen: File | undefined) {
    if (!chosen) return;
    const tooLarge = sizeProblem(chosen);
    if (tooLarge) return setCurrent({ name: chosen.name, problem: tooLarge });
    void askAbout({ name: chosen.name, busy: "Working out the probabilities" }, async (from) => ({ scored: await from.score(chosen) }));
  }

  function download(line: number) {
    void askAbout({ ...current!, problem: undefined, busy: "Making the list" }, async (from) => {
      saveFile(await from.contacts(line), "contact-list.csv");
      return {};
    });
  }

  async function chooseTarget(name: string) {
    outdated();
    setTarget(name);
    setValues([]);
    setLeft("");
    if (!name) return;
    await work("Counting the values", async (from, counts) => {
      const found = await from.ask<ValueCount[]>({ task: "values", target: name });
      if (!counts()) return;
      setValues(found);
      setLeft(likelyLeft(found));
    });
  }

  function chooseFile(chosen: File | undefined) {
    if (!chosen) return;
    stop();
    source.current = null;
    outdated();
    setInfo(null);
    setTarget("");
    setValues([]);
    setLeft("");
    setAsked(false);
    setFile(chosen);
    const tooLarge = sizeProblem(chosen);
    if (tooLarge) return setProblem({ text: tooLarge });
    source.current = new OwnDataFile(chosen, setStep);
    void work("Reading the file", async (from, counts) => {
      const found = await from.read();
      if (!counts()) return;
      setInfo(found);
      setUsed(new Set(found.columns.filter((c) => !c.leave_out).map((c) => c.name)));
      const likely = likelyTarget(found.columns);
      if (likely) await chooseTarget(likely);
    });
  }

  const { economics, problems } = parseScenario({ ...amounts, budget: "100" });
  const columns = (info?.columns ?? []).filter((c) => c.name !== target);
  const picked = (without: string[] = []) => columns.filter((c) => used.has(c.name) && !without.includes(c.name)).map((c) => c.name);
  const missing = !target ? "Choose the column that says who left."
    : !left ? "Choose the value that means the customer left."
    : picked().length === 0 ? "Choose at least one column to predict from."
    : Object.keys(problems).length > 0 ? "Fill in the three amounts." : null;

  function train(names: string[], confirmed: boolean) {
    setAsked(true);
    if (missing) return;
    outdated();
    void work("Checking the columns", async (from, counts) => {
      training.current = true;
      try {
        const found = await from.ask<Report>({ task: "check", target, left, columns: names });
        if (!counts()) return;
        setReport(found);
        if (!confirmed && (found.suspicious.length > 0 || found.repeated > 0)) return;
        const result = await from.ask<OwnResult>({ task: "train", ...economics });
        if (counts()) setTrained({ result, basis: { file: file!.name, target, left, columns: names, economics, report: found } });
      } finally {
        if (counts()) training.current = false;
      }
    });
  }

  function leaveOutAndTrain() {
    const out = report!.suspicious.map((s) => s.name);
    const rest = picked(out);
    setUsed(new Set(rest));
    if (rest.length > 0) train(rest, true);
    else { outdated(); setProblem({ text: "No column would be left. Choose at least one other column." }); }
  }

  const busy = step !== null;
  const leftCount = values.find((v) => v.value === left)?.count ?? 0;
  const total = values.reduce((n, v) => n + v.count, 0);
  const others = values.filter((v) => v.value !== left);
  const waiting = report && !trained && !busy && !problem && (report.suspicious.length > 0 || report.repeated > 0);

  const shown = trained && Object.keys(problems).length === 0 ? trained : null;

  return (
    <>
      {/* Names from the visitor's file can be long and without a space. */}
      <div className={`[overflow-wrap:anywhere] ${shown ? "print:hidden" : ""}`}>
        <Section title="1. Choose your file">
          <Field
            label="A CSV file of past customers"
            hint={`One row per customer, up to ${maxMegabytes()} MB, with at least 500 customers and 100 who left. The first use downloads about ${DOWNLOAD_MB} MB of tools, so use Wi-Fi.`}
          >
            {(ids) => (
              <input {...ids} {...FILE_INPUT} onChange={(e) => chooseFile(e.target.files?.[0])} />
            )}
          </Field>
          <p className="mt-4 max-w-prose">
            <strong>Your file stays on this device.</strong> The model is trained inside your browser, and the part that reads
            your file cannot connect to any other site. Nothing is stored: closing the page removes everything
            except what you download.
          </p>
          {info && file && (
            <p className="mt-4">{file.name}: {count(info.rows)} rows and {count(info.columns.length)} columns.</p>
          )}
        </Section>

        {info && (
          <form aria-label="Your data" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) train(picked(), false); }}>
            <Section title="2. Who left?">
              <div className="grid gap-6 sm:grid-cols-2">
                <Field label="Column that says who left" problem={asked && !target ? missing! : undefined}>
                  {(ids) => (
                    <select {...ids} className="control" value={target} onChange={(e) => void chooseTarget(e.target.value)}>
                      <option value="">Choose a column</option>
                      {info.columns.filter(canBeTarget).map((c) => <option key={c.name}>{c.name}</option>)}
                    </select>
                  )}
                </Field>
                {values.length > 0 && (
                  <Field label="Value that means “left”" problem={asked && !left ? missing! : undefined}>
                    {(ids) => (
                      <select {...ids} className="control" value={left} onChange={(e) => { outdated(); setLeft(e.target.value); }}>
                        <option value="">Choose a value</option>
                        {values.map((v) => <option key={v.value} value={v.value}>{`${v.value} (${count(v.count)})`}</option>)}
                      </select>
                    )}
                  </Field>
                )}
              </div>
              {left && (
                <p className="mt-4 max-w-prose">
                  {count(leftCount)} of {count(total)} customers left ({percent(leftCount / total)}). Counted as stayed:{" "}
                  {names(others.slice(0, 5).map((v) => v.value))}{others.length > 5 && ` and ${others.length - 5} more values`}.
                  {info.rows > total && ` ${count(info.rows - total)} rows have no value there and are not used.`}
                </p>
              )}
              <p className="mt-4 max-w-prose text-sm text-muted-foreground">
                An empty cell means “not known”. If it means “still a customer” in your file, write that into the cells first.
              </p>
            </Section>

            <Section
              title="3. What may the model use?"
              lead="Keep only what you knew while the customer was still with you. Leave out whatever was filled in because they left."
            >
              <fieldset>
                <legend className="font-medium">{count(picked().length)} of {count(columns.length)} columns chosen</legend>
                <ul className="mt-2 max-w-3xl border-t">
                  {columns.map((c) => (
                    <ColumnChoice
                      key={c.name}
                      column={c}
                      checked={used.has(c.name)}
                      onChange={() => {
                        outdated();
                        const next = new Set(used);
                        if (!next.delete(c.name)) next.add(c.name);
                        setUsed(next);
                      }}
                    />
                  ))}
                </ul>
              </fieldset>
            </Section>

            <Section title="4. What is an offer worth?" lead="These are your figures. Nothing is filled in for you.">
              <div className="grid gap-6 sm:grid-cols-3">
                {AMOUNTS.map(([key, label, hint]) => (
                  <Field key={key} label={label} hint={hint} problem={asked || amounts[key] ? problems[key] : undefined}>
                    {(ids) => (
                      <input
                        {...ids}
                        className="control max-w-[10rem] tabular-nums"
                        inputMode="decimal"
                        autoComplete="off"
                        value={amounts[key]}
                        onChange={(e) => { setAmounts({ ...amounts, [key]: e.target.value }); }}
                      />
                    )}
                  </Field>
                ))}
              </div>
              <button type="submit" className="button mt-8 w-full sm:w-auto" disabled={busy}>Train the model</button>
              {asked && missing && <p role="alert" className="mt-3 font-medium text-risk">{missing}</p>}
              {waiting && <Warnings report={report} onLeaveOut={leaveOutAndTrain} onGoOn={() => train(picked(), true)} />}
            </Section>
          </form>
        )}

        <div role="status">
          {busy && <p className="border-l-4 border-primary pl-4">{step}.</p>}
        </div>
        {busy && (
          <button
            type="button"
            className="button-quiet mt-3"
            onClick={() => {
              stop();
              if (!info) { source.current = null; setProblem({ text: "Stopped. Choose a file to start again." }); }
            }}
          >
            Stop
          </button>
        )}
        {problem && (
          <div role="alert" className="border-l-4 border-risk pl-4">
            <p className="max-w-prose">{problem.text}</p>
            {problem.retry && <button type="button" className="button-quiet mt-3" onClick={problem.retry}>Try again</button>}
          </div>
        )}
      </div>
      {shown && (
        <div ref={answer} tabIndex={-1} className="outline-none">
          <OwnResultView
            {...shown}
            economics={economics}
            contacts={(line) => (
              <ContactList line={line} columns={shown.basis.columns} current={current} onChoose={chooseCurrent} onStop={() => setCurrent(null)} onDownload={download} />
            )}
          />
        </div>
      )}
    </>
  );
}

export default function YourData() {
  // The HTML written at build time shows the page as for a device that can do it.
  const device = useSyncExternalStore(() => () => {}, () => deviceProblem(), () => null);
  return (
    <Page
      title="Your data"
      lead="Choose a file of your past customers. Your browser trains a model on it and works out who would have been worth an offer. The file is not uploaded."
    >
      {device ? <p role="alert" className="max-w-prose border-l-4 border-risk pl-4">{device}</p> : <Tool />}
    </Page>
  );
}
