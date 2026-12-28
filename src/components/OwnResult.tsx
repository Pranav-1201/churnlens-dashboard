import { useMemo, type ReactNode } from "react";

import { Answer, RangeNote } from "@/components/Answer";
import { BarList, Figure } from "@/components/Figure";
import { Section } from "@/components/Page";
import { ProfitChart } from "@/components/ProfitChart";
import { RiskStrip } from "@/components/RiskStrip";
import { Sweep } from "@/components/Sweep";
import { ReliabilityChart } from "@/components/UnitChart";
import type { Economics } from "@/lib/decision";
import { count, percent, plainAmount } from "@/lib/format";
import type { OwnResult, Report } from "@/lib/ownData";
import { decide, type Outcome } from "@/lib/scenario";

/** What the training was asked for. Shown with the result, so that a printed page explains itself. */
export type Basis = { file: string; target: string; left: string; columns: string[]; economics: Economics; report: Report };

/** Below this many customers one ROC-AUC moves too much (docs/STAGE2_PLAN.md, "Few customers"). */
const STEADY = 2000;
const SHOWN = 12;

const same = (a: Economics, b: Economics) => a.value === b.value && a.offerCost === b.offerCost && a.saveRate === b.saveRate;

/** What the visitor must know before acting on the answer. */
function cautions({ point, range, everybody }: Outcome, maxGap: number): string[] {
  const out: string[] = [];
  if (point && point.profit <= 0) out.push("With these amounts this choice earns nothing on your past customers. Do not act on it.");
  else if (range && range[0] < 0) out.push("The range includes a loss, so it is not certain that these offers pay.");
  if (everybody > 0 && everybody >= (point?.profit ?? 0)) {
    out.push("Contacting everybody earns at least as much, so you do not need a model for this decision.");
  }
  if (maxGap > 0.1) out.push(`The probabilities are off by up to ${percent(maxGap)} in one group of customers, so treat the profit as a rough figure.`);
  return out;
}

export function OwnResultView({ result, basis, economics, contacts }: {
  result: OwnResult;
  basis: Basis;
  economics: Economics;
  /** The part for current customers. `line` is null when offers do not pay. */
  contacts: (line: number | null) => ReactNode;
}) {
  const { validation, reliability, held_out: aside, drivers, models } = result;
  const { value, offerCost, saveRate } = economics;
  // The model does not depend on the amounts, so new amounts need no new training. The range
  // from the training belongs to its own amounts; for others it is worked out here.
  const outcome = useMemo(() => {
    const now = { value, offerCost, saveRate };
    const trained = same(now, basis.economics) ? { range: result.decision.interval } : undefined;
    return decide(validation, { economics: now, budget: 1 }, trained);
  }, [validation, basis, result, value, offerCost, saveRate]);
  const notes = cautions(outcome, reliability.max_gap);
  const { report } = basis;
  const chosen = models.find((m) => m.name === result.model);
  const other = models.find((m) => m.name !== result.model);

  return (
    <>
      <Section title="Result">
        <div className="space-y-8">
          <Answer outcome={outcome} format={plainAmount} />
          {notes.length > 0 && (
            <ul className="max-w-prose space-y-2 border-l-4 border-risk pl-4">
              {notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          )}
          <p className="max-w-prose">
            Worked out on {count(outcome.customers)} of your past customers, each scored by a model that had not seen them.
            The other {count(aside.customers)} were set aside to check the model. Amounts are in your currency. You can
            change the three amounts above: the answer follows without new training.
          </p>
          <RiskStrip oof={validation} outcome={outcome} />
          {outcome.point && <RangeNote />}
          <button type="button" className="button-quiet print:hidden" onClick={() => window.print()}>Print</button>
        </div>
      </Section>

      {contacts(outcome.point && outcome.point.profit > 0 ? outcome.point.threshold : null)}

      <Section title="Before you use it">
        <ul className="max-w-prose list-disc space-y-3 pl-5">
          <li>The profit assumes that {percent(saveRate, 0)} of offers work. Your file cannot show whether that is true.</li>
          <li>
            The columns must describe customers as they were before they left. This page can warn about a suspicious
            column; it cannot prove that all are right.
          </li>
          <li>The model is not saved. It is gone when you close this page, and next month's list needs the training to run again.</li>
        </ul>
      </Section>

      <Section title="Why the line is there">
        <Figure
          title="Expected profit at every possible line"
          reading={
            outcome.point
              ? `The vertical mark is the decision above, at ${percent(outcome.point.threshold, 0)}. Further left, more customers who were staying get an offer. Further right, more customers who were leaving are missed.`
              : "No line is marked, because the decision is to contact nobody."
          }
          columns={["Contact from", "Contacted", "Were leaving", "Expected profit"]}
          rows={outcome.curve.map((p) => [percent(p.threshold, 0), count(p.contacted), count(p.tp), plainAmount(p.profit)])}
        >
          <ProfitChart outcome={outcome} format={plainAmount} />
        </Figure>
      </Section>
      <Sweep
        oof={validation}
        outcome={outcome}
        format={plainAmount}
        lead="The success rate is a guess until you have run a campaign. This is the decision at each rate."
      />

      <Section title="How far to trust the probabilities">
        <Figure
          title="Predicted against actual churn"
          reading={`Your customers in groups of similar probability. The largest gap between prediction and outcome is ${percent(reliability.max_gap)}. On the diagonal, both are equal.`}
          columns={["Customers", "Predicted churn", "Actual churn", "Gap"]}
          rows={reliability.bins.map((b) => [count(b.n), percent(b.predicted), percent(b.observed), percent(b.gap)])}
        >
          <ReliabilityChart bins={reliability.bins} />
        </Figure>
        <p className="mt-6 max-w-prose">
          On the {count(aside.customers)} customers set aside, the largest gap is {percent(aside.max_gap)}. Take one of them
          who left and one who stayed: the model gives the one who left the higher probability in{" "}
          {percent(aside.roc_auc)} of such pairs (ROC-AUC). Guessing reaches 50%.
          {report.used < STEADY && ` With fewer than ${count(STEADY)} customers these two figures can be off by a lot.`}
        </p>
        {chosen && other && (
          <p className="mt-4 max-w-prose text-sm text-muted-foreground">
            Two models were compared by log loss, where lower is better: {chosen.name} {chosen.log_loss_mean.toFixed(4)},
            {" "}{other.name} {other.log_loss_mean.toFixed(4)}. {chosen.name} is used.
          </p>
        )}
      </Section>

      <Section
        title="What drives the prediction"
        lead={drivers
          ? "Average size of each column's effect (mean absolute SHAP value). It shows how much a column matters, not in which direction, and not what causes customers to leave."
          : "Not available for a decision tree, the model used for your file."}
      >
        {drivers && (
          <>
            <BarList items={drivers.slice(0, SHOWN).map((d) => ({ label: d.column, value: d.effect, text: d.effect.toFixed(3) }))} />
            {drivers.length > SHOWN && (
              <p className="mt-4 text-sm text-muted-foreground">{count(drivers.length - SHOWN)} more columns had smaller effects.</p>
            )}
          </>
        )}
      </Section>

      <Section title="What this is based on">
        <dl className="max-w-3xl text-sm">
          {[
            ["File", basis.file],
            ["Left means", `“${basis.left}” in “${basis.target}”`],
            ["Value of a kept customer", plainAmount(value)],
            ["Cost of one offer", plainAmount(offerCost)],
            ["Offers that work", percent(saveRate)],
            ["Customers used", `${count(report.used)} of ${count(report.rows)} rows`],
            ...(report.repeated > 0 ? [["Rows that are copies", count(report.repeated)]] : []),
            [`Columns used (${count(basis.columns.length)})`, basis.columns.join("; ")],
          ].map(([label, text]) => (
            <div key={label} className="grid gap-x-6 border-b py-2 sm:grid-cols-[14rem_1fr]">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 [overflow-wrap:anywhere]">{text}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}
