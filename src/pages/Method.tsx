import { BarList, DataTable } from "@/components/Figure";
import { Page, Section } from "@/components/Page";
import { WithResults } from "@/components/WithResults";
import { ENGINEERED_FEATURES, featureLabel } from "@/lib/features";
import { count, money, percent } from "@/lib/format";
import { DATA_URL, REPO_URL } from "@/lib/links";
import { CURRENCY } from "@/lib/runtime";
import type { PipelineResults } from "@/services/api";

/** "(-0.072, 7.2]" as the pipeline writes it, to "0 to 7". The first edge is widened below the
 *  smallest value by pandas, so a negative edge means "from the start". */
function range(bin: string, unit = ""): string {
  const [low, high] = bin.replace(/[([\]\s]/g, "").split(",").map(Number);
  return `${unit}${Math.round(Math.max(0, low))} to ${unit}${Math.round(high)}`;
}

const CLEANING = [
  "Check that months, monthly charge, total charge and the outcome are present. Stop with an error if not.",
  "Read total charges as numbers. New customers with no months yet get zero; any other missing value gets the median.",
  "Turn the outcome into 1 (left) or 0 (stayed), and drop rows that say neither.",
  "Drop the customer number, which says nothing about leaving.",
];

function Decision({ results }: { results: PipelineResults }) {
  const d = results.cost_derivation;
  return (
    <Section
      id="decision"
      title="The decision rule"
      lead="An offer is paid for every customer contacted. It earns something only when the customer was leaving and the offer works."
    >
      <p className="max-w-prose border-l-4 border-primary pl-4 font-serif text-xl">
        Contact when churn probability is above offer cost ÷ (success rate × customer value).
      </p>
      <p className="mt-6 max-w-prose">
        With the starting inputs that is {money(results.cost_fp)} ÷ ({percent(results.save_rate, 0)} × {money(results.cost_fn)}),
        or {percent(results.cost_fp / (results.save_rate * results.cost_fn))}, used as {percent(results.best_threshold, 0)}. The
        line is computed from the inputs and not searched for, so it cannot be fitted to chance.
      </p>
      {d && d.avg_monthly_charges !== undefined && d.retained_lifetime_months !== undefined && d.gross_margin !== undefined &&
        d.retention_discount !== undefined && (
        <div className="mt-6"><DataTable
          caption="Where the starting inputs come from"
          columns={["Input", "Start", "Measured on the training customers", "Assumed"]}
          rows={[
            ["Customer value", money(results.cost_fn), `${CURRENCY}${d.avg_monthly_charges} a month for ${d.retained_lifetime_months} months`, `${percent(d.gross_margin, 0)} margin`],
            ["Offer cost", money(results.cost_fp), `${CURRENCY}${d.avg_monthly_charges} a month`, `${percent(d.retention_discount, 0)} discount for ${d.offer_duration_months} months`],
            ["Success rate", percent(results.save_rate, 0), "Nothing: the data has no record of offers", "All of it"],
          ]}
        /></div>
      )}
    </Section>
  );
}

function Protocol({ results }: { results: PipelineResults }) {
  const { dataset_info: info, selection } = results;
  const steps = [
    `Set aside ${count(info.test_size)} of ${count(info.total_rows)} customers, with the same share of churners as the rest. Every choice below uses the other ${count(info.train_size)}.`,
    `Score each of those ${count(info.train_size)} customers with models that did not see them, by cross-validation${selection ? `, repeated ${selection.n_repeats} times` : ""}.`,
    "Correct the scores with a two-parameter logistic curve, judged on customers left out of its fit, so that they are probabilities.",
    `Choose the model by a rule written down before training. ${selection?.rule ?? ""}`,
    "Compute the contact line from the inputs, using the rule above.",
    "Score the customers set aside with the finished model, and report the result. Earlier versions of the project scored them too, so this is a check and not fresh proof.",
  ];
  return (
    <Section id="protocol" title="How the model was built">
      <ol className="max-w-prose list-decimal space-y-3 pl-6 marker:text-muted-foreground">
        {steps.map((s) => <li key={s}>{s}</li>)}
      </ol>
    </Section>
  );
}

function Data({ results }: { results: PipelineResults }) {
  const { eda } = results;
  return (
    <Section
      id="data"
      title="The data"
      lead={
        <>
          {count(eda.total_customers)} customers of a telecom company, published by IBM as a sample. {count(eda.churn_count)} of
          them ({percent(eda.churn_rate)}) left. Amounts are in US dollars.{" "}
          <a className="link" href={DATA_URL}>IBM's repository</a>
        </>
      }
    >
      <div className="grid gap-10 lg:grid-cols-3">
        <div>
          <h3 className="mb-4 text-lg">Share who left, by contract</h3>
          <BarList max={1} items={eda.by_contract.map((c) => ({ label: c.Contract, value: c.churn_rate, text: percent(c.churn_rate), tone: "risk" }))} />
        </div>
        {eda.tenure_distribution && (
          <div>
            <h3 className="mb-4 text-lg">By months as a customer</h3>
            <BarList max={1} items={eda.tenure_distribution.map((b) => ({ label: range(b.bin), value: b.churn_rate, text: percent(b.churn_rate), tone: "risk" }))} />
          </div>
        )}
        {eda.monthly_charges_distribution && (
          <div>
            <h3 className="mb-4 text-lg">By monthly charge</h3>
            <BarList max={1} items={eda.monthly_charges_distribution.map((b) => ({ label: range(b.bin, CURRENCY), value: b.churn_rate, text: percent(b.churn_rate), tone: "risk" }))} />
          </div>
        )}
      </div>
    </Section>
  );
}

function Preparation({ results }: { results: PipelineResults }) {
  const names = results.feature_names ?? [];
  return (
    <Section id="preparation" title="Preparing the data">
      <ol className="max-w-prose list-decimal space-y-3 pl-6 marker:text-muted-foreground">
        {CLEANING.map((s) => <li key={s}>{s}</li>)}
      </ol>
      <h3 className="mt-8 text-lg">Features added</h3>
      <p className="mb-3 mt-1 max-w-prose text-muted-foreground">
        The model uses {names.length || results.dataset_info.n_features} features: {(names.length || results.dataset_info.n_features) - ENGINEERED_FEATURES.length} from
        the data and these {ENGINEERED_FEATURES.length}. Categories become yes-or-no columns inside the model.
      </p>
      <DataTable
        caption="Features added"
        columns={["Feature", "How it is computed"]}
        rows={ENGINEERED_FEATURES.map(([name, formula]) => [featureLabel(name), <code key={name}>{formula}</code>])}
      />
    </Section>
  );
}

function Limits() {
  return (
    <Section id="limits" title="What this cannot tell you">
      <ul className="max-w-prose list-disc space-y-3 pl-6 marker:text-muted-foreground">
        <li>How many offers work. Only a trial can: contact a random part of the customers above the line, and compare.</li>
        <li>Whether an offer annoys a customer who had not thought of leaving. The rule counts such a contact as wasted money and nothing worse.</li>
        <li>What causes churn. The model finds patterns, and changing a customer's contract may not change their mind.</li>
        <li>How your customers behave. The probabilities belong to one company's customers at one time.</li>
      </ul>
    </Section>
  );
}

export default function Method() {
  return (
    <Page title="Data and method" lead="Where the numbers come from, step by step, and where they stop being reliable.">
      <WithResults>
        {(results) => (
          <>
            <Decision results={results} />
            <Protocol results={results} />
            <Data results={results} />
            <Preparation results={results} />
            <Limits />
          </>
        )}
      </WithResults>
      <Section title="Code and terms">
        <p className="max-w-prose">
          The code is public under the MIT License in the <a className="link" href={REPO_URL}>project's repository</a>,
          which also records every design decision. The data is IBM's, from a repository under the Apache License 2.0.
          This project is not affiliated with IBM.
        </p>
      </Section>
    </Page>
  );
}
