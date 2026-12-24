import { useEffect, useId, useMemo, useRef, useState } from "react";

import { BarList } from "@/components/Figure";
import { Page } from "@/components/Page";
import { WithResults } from "@/components/WithResults";
import { useScenario } from "@/hooks/useScenario";
import { choices, customerProblems, withChange, withNumber, type CustomerText } from "@/lib/customer";
import { thresholdFor } from "@/lib/decision";
import { featureLabel } from "@/lib/features";
import { money, percent } from "@/lib/format";
import { CURRENCY } from "@/lib/runtime";
import type { CustomerInput, PipelineResults, PredictionResult } from "@/services/api";
import { ScoreError, scoreCustomer, type ScoreProblem } from "@/services/score";
import { DEFAULT_CUSTOMER_FEATURES, type CustomerShapRow } from "@/types/api";

const KEYS = Object.keys(DEFAULT_CUSTOMER_FEATURES) as (keyof CustomerInput)[];
const GROUPS: [string, (keyof CustomerInput)[]][] = [
  ["Contract and billing", ["Contract", "PaymentMethod", "PaperlessBilling"]],
  ["Services", [
    "InternetService", "OnlineSecurity", "OnlineBackup", "DeviceProtection", "TechSupport",
    "StreamingTV", "StreamingMovies", "PhoneService", "MultipleLines",
  ]],
  ["Household", ["gender", "SeniorCitizen", "Partner", "Dependents"]],
];
const NUMBERS: [keyof CustomerText, string][] = [
  ["tenure", ""], ["MonthlyCharges", CURRENCY], ["TotalCharges", CURRENCY],
];
const PROBLEMS: Record<ScoreProblem, string> = {
  unreachable: "The scoring service could not be reached. The recorded customers still work, because they need no service.",
  busy: "Too many requests in a short time. Wait a minute, then try again.",
  invalid: "The service refused these values. Check the inputs and try again.",
  failed: "The scoring service answered with an error. Try again in a moment.",
};

type Shown = { result: PredictionResult; recorded?: CustomerShapRow };
type Status = "idle" | "scoring" | ScoreProblem;

const inputOf = (row: CustomerShapRow) =>
  Object.fromEntries(KEYS.map((k) => [k, row.customer[k]])) as unknown as CustomerInput;
const textOf = (c: CustomerInput): CustomerText => ({
  tenure: String(c.tenure), MonthlyCharges: String(c.MonthlyCharges), TotalCharges: String(c.TotalCharges),
});

function Result({ shown, results, stale }: { shown: Shown; results: PipelineResults; stale: boolean }) {
  const { economics } = useScenario(results).outcome ?? {};
  const { result, recorded } = shown;
  const p = result.probability;
  const shipped =
    !economics ||
    (economics.value === results.cost_fn && economics.offerCost === results.cost_fp && economics.saveRate === results.save_rate);
  // With the shipped inputs the decision is the API's own (finding N6). With the visitor's
  // inputs it is the same rule, at the line those inputs give.
  const line = shipped ? result.threshold_used : thresholdFor(economics);
  const contact = shipped ? result.prediction === 1 : p >= line;
  const { value, offerCost, saveRate } = economics ?? {
    value: results.cost_fn, offerCost: results.cost_fp, saveRate: results.save_rate,
  };
  const reasons = Object.entries(result.shap_values ?? {})
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 8);

  return (
    <div className={stale ? "border-l-4 border-dashed pl-4" : undefined}>
      <p className="font-serif text-3xl font-semibold leading-tight">
        {contact ? "Contact this customer." : "Leave this customer alone."}
      </p>
      <p className="mt-3 text-lg">
        Churn probability <strong className="tabular-nums">{percent(p)}</strong>. Contacting starts at {percent(line, 0)}.
      </p>
      <p className="mt-3 max-w-prose text-muted-foreground">
        One offer to a customer like this is worth {money(p * saveRate * value - offerCost)} on average, if{" "}
        {percent(saveRate, 0)} of offers work, a kept customer is worth {money(value)} and an offer costs {money(offerCost)}.
        The success rate is an assumption, not a measurement.
      </p>
      {recorded && (
        <p className="mt-3 text-muted-foreground">
          This is a real customer from the held-out data, who {recorded.customer.Churn ? "left" : "stayed"}.
        </p>
      )}
      <h2 className="mt-8 text-xl">What moved the score</h2>
      {reasons.length > 0 ? (
        <>
          <p className="mb-4 mt-1 text-sm text-muted-foreground">
            The eight largest effects, compared with an average customer. They describe the model, not the cause of
            anybody leaving.
          </p>
          <BarList
            items={reasons.map(([name, effect]) => ({
              label: featureLabel(name),
              value: effect,
              text: effect > 0 ? "raises the risk" : "lowers the risk",
              tone: effect > 0 ? "risk" : "primary",
            }))}
          />
        </>
      ) : (
        <p className="mt-1 text-muted-foreground">The service did not return an explanation for this score.</p>
      )}
    </div>
  );
}

function Select({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: [value: string, text: string][];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <select id={id} className="control" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </div>
  );
}

function Tool({ results }: { results: PipelineResults }) {
  const rows = results.customer_shap;
  const first = rows.find((r) => r.prediction === 1) ?? rows[0];
  const [customer, setCustomer] = useState<CustomerInput>(() => (first ? inputOf(first) : DEFAULT_CUSTOMER_FEATURES));
  const [text, setText] = useState<CustomerText>(() => textOf(customer));
  const [shown, setShown] = useState<Shown | null>(first ? { result: first, recorded: first } : null);
  const [picked, setPicked] = useState(first ? String(first.index) : "");
  const [stale, setStale] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [slow, setSlow] = useState(false);
  const request = useRef<AbortController>();
  const answer = useRef<HTMLElement>(null);
  const id = useId();
  const problems = customerProblems(text);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    setSlow(false);
    if (status !== "scoring") return;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, [status]);

  const recordedOptions = useMemo(
    () => rows.map((r): [string, string] => [
      String(r.index),
      `Customer ${r.index + 1}: ${String(r.customer.Contract).toLowerCase()}, ${r.customer.tenure} months, ${percent(r.probability, 0)}`,
    ]),
    [rows],
  );

  const edited = () => {
    request.current?.abort();
    setPicked("");
    setStale(true);
    setStatus("idle");
  };
  const pick = (index: string) => {
    const row = rows.find((r) => String(r.index) === index);
    if (!row) return;
    request.current?.abort();
    setCustomer(inputOf(row));
    setText(textOf(inputOf(row)));
    setShown({ result: row, recorded: row });
    setPicked(index);
    setStale(false);
    setStatus("idle");
  };
  const score = async () => {
    if (Object.keys(problems).length > 0) return;
    request.current?.abort();
    const mine = (request.current = new AbortController());
    setStatus("scoring");
    // On a phone the result is above the form, so bring the visitor to it.
    answer.current?.focus({ preventScroll: true });
    if (answer.current && answer.current.getBoundingClientRect().top < 0) answer.current.scrollIntoView({ block: "start" });
    try {
      const result = await scoreCustomer(
        { ...customer, tenure: Number(text.tenure), MonthlyCharges: Number(text.MonthlyCharges), TotalCharges: Number(text.TotalCharges) },
        { signal: mine.signal },
      );
      if (mine.signal.aborted) return;
      setShown({ result });
      setStale(false);
      setStatus("idle");
    } catch (e) {
      if (!mine.signal.aborted) setStatus(e instanceof ScoreError ? e.problem : "failed");
    }
  };

  return (
    <div className="grid gap-10 border-t py-10 lg:grid-cols-2 lg:gap-14">
      <form className="min-w-0 space-y-8" aria-label="Customer" onSubmit={(e) => { e.preventDefault(); void score(); }}>
        {rows.length > 0 && (
          <Select
            label="Start from a recorded customer"
            value={picked}
            options={[...(picked ? [] : [["", "Your own customer"] as [string, string]]), ...recordedOptions]}
            onChange={pick}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          {NUMBERS.map(([key, unit]) => (
            <div key={key}>
              <label htmlFor={`${id}-${key}`} className="mb-1 block text-sm font-medium">
                {featureLabel(key)}{unit && ` (${unit})`}
              </label>
              <input
                id={`${id}-${key}`}
                className="control tabular-nums"
                inputMode="decimal"
                autoComplete="off"
                value={text[key]}
                aria-invalid={problems[key] ? true : undefined}
                aria-describedby={problems[key] ? `${id}-${key}-problem` : undefined}
                onChange={(e) => { setText(withNumber(text, key, e.target.value)); edited(); }}
              />
              {problems[key] && (
                <p id={`${id}-${key}-problem`} role="alert" className="mt-1 text-sm text-risk">{problems[key]}</p>
              )}
            </div>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          The total follows the months and the monthly charge. Change it last, if you know the real one.
        </p>
        {GROUPS.map(([title, keys]) => (
          <fieldset key={title}>
            <legend className="mb-3 font-serif text-lg font-semibold">{title}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {keys.map((key) => (
                <Select
                  key={key}
                  label={featureLabel(key)}
                  value={String(customer[key])}
                  options={key === "SeniorCitizen" ? [["0", "No"], ["1", "Yes"]] : choices(key, customer).map((o) => [o, o])}
                  onChange={(v) => { setCustomer(withChange(customer, key, key === "SeniorCitizen" ? Number(v) : v)); edited(); }}
                />
              ))}
            </div>
          </fieldset>
        ))}
        <button type="submit" className="button w-full sm:w-auto" disabled={status === "scoring" || Object.keys(problems).length > 0}>
          {status === "scoring" ? "Scoring" : "Score this customer"}
        </button>
      </form>

      <section ref={answer} tabIndex={-1} aria-label="Result" className="order-first min-w-0 scroll-mt-20 outline-none lg:sticky lg:order-none lg:top-24 lg:self-start">
        <div role="status">
          {status === "scoring" && (
            <p className="mb-6 border-l-4 border-primary pl-4">
              {slow
                ? "Still waiting. The scoring service sleeps when nobody uses it, and waking it can take about a minute."
                : "Scoring this customer."}
            </p>
          )}
          {status === "idle" && stale && (
            <p className="mb-6 border-l-4 border-primary pl-4">
              You changed the customer. Choose "Score this customer" to update the result{shown ? " below" : ""}.
            </p>
          )}
        </div>
        {status !== "idle" && status !== "scoring" && (
          <div role="alert" className="mb-6 border-l-4 border-risk pl-4">
            <p>{PROBLEMS[status]}</p>
            <button type="button" className="button-quiet mt-3" onClick={() => void score()}>Try again</button>
          </div>
        )}
        {shown && <Result shown={shown} results={results} stale={stale} />}
      </section>
    </div>
  );
}

export default function Customer() {
  return (
    <Page
      title="Check one customer"
      lead="See the churn probability of a single customer, whether an offer is worth sending, and what moved the score."
    >
      <WithResults>{(results) => <Tool results={results} />}</WithResults>
    </Page>
  );
}
