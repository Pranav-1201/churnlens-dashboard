import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis,
} from "recharts";

import { BarList, DataTable, Figure } from "@/components/Figure";
import { Page, Section } from "@/components/Page";
import { WithResults } from "@/components/WithResults";
import annHistory from "@/data/ann_history.json";
import optunaHistory from "@/data/optuna_history.json";
import { AXIS, GRID, INK, PRIMARY, RISK, TOOLTIP } from "@/lib/chartStyle";
import { featureLabel } from "@/lib/features";
import { count, money, percent } from "@/lib/format";
import { heldOutResult } from "@/lib/heldOut";
import { byLogLoss } from "@/lib/ranking";
import { exportToCSV } from "@/services/exportUtils";
import type { PipelineResults } from "@/services/api";

const CONTENTS = [
  ["choice", "Choice of model"],
  ["probabilities", "Probabilities"],
  ["held-out", "Customers set aside"],
  ["ranking", "Ranking quality"],
  ["drivers", "What drives the score"],
  ["experiments", "Recorded experiments"],
] as const;

const DIAGONAL: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
const whole = (v: number) => percent(v, 0);

function UnitChart({ data, x, y, xLabel, yLabel, dots = false, children }: {
  data: object[];
  x: string;
  y: string;
  xLabel: string;
  yLabel: string;
  dots?: boolean;
  children: React.ReactNode;
}) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 20 }} accessibilityLayer={false}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey={x} type="number" domain={[0, 1]} tick={AXIS} tickFormatter={whole}
          label={{ value: xLabel, position: "insideBottom", offset: -12, ...AXIS }}
        />
        <YAxis domain={[0, 1]} width={48} tick={AXIS} tickFormatter={whole} />
        <Tooltip {...TOOLTIP} formatter={(v: number) => percent(v)} labelFormatter={(v: number) => `${xLabel}: ${percent(v)}`} />
        {children}
        <Line dataKey={y} name={yLabel} stroke={PRIMARY} strokeWidth={2} dot={dots} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function Choice({ results }: { results: PipelineResults }) {
  const models = byLogLoss(results.models);
  const selected = models.find((m) => m.status === "Selected");
  const other = models.find((m) => m.status === "Runner-up");
  const download = () =>
    exportToCSV(
      models.map((m) => ({
        Model: m.name,
        "Log loss mean": m.log_loss_mean,
        "Log loss SD": m.log_loss_std,
        "CV ROC-AUC mean": m.cv_mean,
        "CV ROC-AUC SD": m.cv_std,
        "Largest calibration gap": m.max_calibration_gap,
        Threshold: m.threshold,
        "Share contacted": m.contacted_share,
        "Validation profit": m.profit,
        Status: m.status,
      })),
      "churnlens-models",
    );
  return (
    <Section
      id="choice"
      title="The simplest model does the job"
      lead={
        selected && other &&
        `${models.length} models were compared by log loss, which measures how good their probabilities are; lower is better. ${selected.name} and ${other.name} differ by ${Math.abs(selected.log_loss_mean - other.log_loss_mean).toFixed(4)}, far less than the ${selected.log_loss_std.toFixed(4)} it varies from one split of the data to the next. The rule, set before training: ${results.selection?.rule ?? "not recorded in these results."}`
      }
    >
      <DataTable
        caption="Models compared on validation customers"
        columns={["Model", "Log loss (mean ± SD)", "ROC-AUC (mean ± SD)", "Calibration gap", "Contacted", "Expected profit", "Status"]}
        rows={models.map((m) => [
          m.status === "Selected" ? <strong key="n">{m.name}</strong> : m.name,
          `${m.log_loss_mean.toFixed(4)}\u00a0±\u00a0${m.log_loss_std.toFixed(4)}`,
          `${m.cv_mean.toFixed(4)}\u00a0±\u00a0${m.cv_std.toFixed(4)}`,
          percent(m.max_calibration_gap),
          percent(m.contacted_share),
          money(m.profit),
          m.status,
        ])}
      />
      <p className="mt-4 max-w-prose text-sm text-muted-foreground">
        Every figure is measured on validation customers: each was scored by a model that had not seen them. Profit
        assumes {whole(results.save_rate)} of offers work.
      </p>
      <button type="button" className="button-quiet mt-4" onClick={download}>Download as CSV</button>
    </Section>
  );
}

function Probabilities({ results }: { results: PipelineResults }) {
  const { calibration } = results;
  if (!calibration) return null;
  return (
    <Section
      id="probabilities"
      title="A 30% risk means about 30 in 100 leave"
      lead="The decision multiplies the churn probability by money, so it has to be a real probability and not only a score."
    >
      <Figure
        title="Predicted against actual churn"
        reading={`Validation customers in ten equal groups. The largest gap is ${percent(calibration.after.max_gap)}. Before correction, the raw scores were off by up to ${percent(calibration.before.max_gap)}. On the diagonal, prediction and outcome are equal.`}
        columns={["Customers", "Predicted churn", "Actual churn", "Gap"]}
        rows={calibration.after.bins.map((b) => [count(b.n), percent(b.predicted), percent(b.observed), percent(b.gap)])}
      >
        <UnitChart data={calibration.after.bins} x="predicted" y="observed" xLabel="Predicted churn" yLabel="Actual churn" dots>
          <ReferenceLine segment={DIAGONAL} stroke={INK} strokeDasharray="4 4" />
        </UnitChart>
      </Figure>
    </Section>
  );
}

function HeldOut({ results }: { results: PipelineResults }) {
  const test = heldOutResult(results);
  if (!test) {
    return (
      <Section id="held-out" title="Customers set aside">
        <p>These results do not include a held-out test evaluation.</p>
      </Section>
    );
  }
  const [[tn, fp], [fn, tp]] = test.matrix;
  const gap = results.final_evaluation?.test_max_calibration_gap;
  return (
    <Section
      id="held-out"
      title="It holds up on customers set aside"
      lead={`${count(test.rows)} customers were kept out of training and out of every choice. At the same line, ${percent(test.threshold, 0)}, the rule earns ${money(test.profit)} on them, against ${money(test.profitContactingEverybody)} for contacting everybody.`}
    >
      <DataTable
        caption="Held-out customers, by decision and outcome"
        columns={["Outcome", "Contacted", "Not contacted"]}
        rows={[
          ["Left", count(tp), count(fn)],
          ["Stayed", count(fp), count(tn)],
        ]}
      />
      <dl className="mt-6 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
        {[
          ["Churners reached (recall)", percent(test.recall)],
          ["Contacts who were leaving (precision)", percent(test.precision)],
          ["Customers contacted", percent(test.flagged)],
          ["ROC-AUC", test.rocAuc.toFixed(4)],
          ["Accuracy, which the rule does not aim for", percent(test.accuracy)],
          ...(gap !== undefined ? [["Largest calibration gap", percent(gap)]] : []),
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 border-b py-2">
            <dt>{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 max-w-prose text-sm text-muted-foreground">
        Shown for {test.model} only, because showing it for every model would invite choosing by test score. Earlier
        versions of this project scored the same customers, so this is a check and not a fresh confirmation.
      </p>
    </Section>
  );
}

function Ranking({ results }: { results: PipelineResults }) {
  const { roc_curve: roc, pr_curve: pr } = results;
  if (!roc && !pr) return null;
  return (
    <Section id="ranking" title="How well it ranks customers" lead="Two standard views of the same validation predictions.">
      <div className="grid gap-10 lg:grid-cols-2">
        {roc && (
          <Figure
            title="ROC curve"
            reading="Share of churners found against share of loyal customers disturbed. The dashed line is guessing."
            columns={["Loyal customers disturbed", "Churners found"]}
            rows={roc.points.map((p) => [percent(p.fpr), percent(p.tpr)])}
          >
            <UnitChart data={roc.points} x="fpr" y="tpr" xLabel="Loyal customers disturbed" yLabel="Churners found">
              <ReferenceLine segment={DIAGONAL} stroke={INK} strokeDasharray="4 4" />
            </UnitChart>
          </Figure>
        )}
        {pr && (
          <Figure
            title="Precision and recall"
            reading={`How many contacts were really leaving, as more churners are found. The dashed line is the churn rate, ${percent(pr.base_rate)}.`}
            columns={["Churners found", "Contacts who were leaving"]}
            rows={pr.points.map((p) => [percent(p.recall), percent(p.precision)])}
          >
            <UnitChart data={pr.points} x="recall" y="precision" xLabel="Churners found" yLabel="Contacts who were leaving">
              <ReferenceLine y={pr.base_rate} stroke={INK} strokeDasharray="4 4" />
            </UnitChart>
          </Figure>
        )}
      </div>
    </Section>
  );
}

function Drivers({ results }: { results: PipelineResults }) {
  const features = [...results.shap_global].sort((a, b) => b.importance - a.importance);
  if (features.length === 0) return null;
  return (
    <Section
      id="drivers"
      title="What drives the score"
      lead={`Average size of each feature's effect over ${count(results.customer_shap.length)} held-out customers (mean absolute SHAP value). It shows how much a feature matters, not in which direction, and not what causes churn.`}
    >
      <BarList items={features.slice(0, 12).map((f) => ({ label: featureLabel(f.feature), value: f.importance, text: f.importance.toFixed(3) }))} />
      {features.length > 12 && (
        <details className="mt-4 text-sm">
          <summary className="link inline-block cursor-pointer py-2">Show the other {features.length - 12} features</summary>
          <DataTable
            caption="Smaller effects"
            columns={["Feature", "Mean absolute SHAP value"]}
            rows={features.slice(12).map((f) => [featureLabel(f.feature), f.importance.toFixed(3)])}
          />
        </details>
      )}
    </Section>
  );
}

function Experiments({ results }: { results: PipelineResults }) {
  const testAuc = results.final_evaluation?.test_roc_auc;
  const logistic = results.models.find((m) => m.name === "Logistic Regression");
  const values = optunaHistory.trials.map((t) => t.value);
  const lowest = Math.min(...values);
  const tuned = logistic && Math.abs(optunaHistory.best_value - logistic.cv_mean) <= logistic.cv_std;
  return (
    <Section
      id="experiments"
      title="Two experiments that did not change the choice"
      lead="Recorded once during research and shown as recorded. Neither is part of the deployed model."
    >
      <div className="grid gap-10 lg:grid-cols-2">
        <Figure
          title="A neural network"
          reading={`One training run (seed ${annHistory.seed}). Validation loss was lowest at epoch ${annHistory.early_stop_epoch}. Its test ROC-AUC was ${annHistory.test_auc.toFixed(4)}${testAuc !== undefined ? `, against ${testAuc.toFixed(4)} for the deployed model` : ""}.`}
          columns={["Epoch", "Training loss", "Validation loss"]}
          rows={annHistory.epochs.map((e) => [e.epoch, e.trainLoss.toFixed(4), e.valLoss.toFixed(4)])}
        >
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={annHistory.epochs} margin={{ top: 8, right: 12, bottom: 20 }} accessibilityLayer={false}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="epoch" tick={AXIS} label={{ value: "Epoch", position: "insideBottom", offset: -12, ...AXIS }} />
              <YAxis domain={["auto", "auto"]} width={48} tick={AXIS} />
              <Tooltip {...TOOLTIP} labelFormatter={(e) => `Epoch ${e}`} />
              <ReferenceLine x={annHistory.early_stop_epoch} stroke={INK} strokeDasharray="4 4" />
              <Line dataKey="trainLoss" name="Training loss" stroke={PRIMARY} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line dataKey="valLoss" name="Validation loss" stroke={RISK} strokeWidth={2} strokeDasharray="6 3" dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
          <p className="text-sm text-muted-foreground">Solid: training loss. Dashed: validation loss.</p>
        </Figure>
        <Figure
          title="Tuning logistic regression"
          reading={`${optunaHistory.n_trials} trials of one setting, its regularisation strength C. ROC-AUC stayed between ${lowest.toFixed(4)} and ${optunaHistory.best_value.toFixed(4)}.${tuned ? " The best trial is within the normal variation of the untuned model, so tuning made no measurable difference." : ""}`}
          columns={["Trial", "C", "ROC-AUC"]}
          rows={optunaHistory.trials.map((t) => [t.trial, t.C.toPrecision(3), t.value.toFixed(4)])}
        >
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 8, right: 12, bottom: 20 }} accessibilityLayer={false}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="trial" name="Trial" type="number" tick={AXIS} label={{ value: "Trial", position: "insideBottom", offset: -12, ...AXIS }} />
              <YAxis dataKey="value" name="ROC-AUC" domain={["auto", "auto"]} width={60} tick={AXIS} tickFormatter={(v: number) => v.toFixed(3)} />
              <Tooltip {...TOOLTIP} />
              <Scatter data={optunaHistory.trials} fill={PRIMARY} isAnimationActive={false} />
            </ScatterChart>
          </ResponsiveContainer>
        </Figure>
      </div>
    </Section>
  );
}

export default function Evidence() {
  return (
    <Page
      title="Why the answer can be trusted"
      lead="How the model was chosen, how good its probabilities are, and how it did on customers it had never seen."
    >
      <WithResults>
        {(results) => (
          <>
            <nav aria-label="On this page" className="border-t py-5">
              <ul className="flex flex-wrap gap-x-6 gap-y-1">
                {CONTENTS.map(([id, text]) => <li key={id}><a className="link inline-block py-1.5" href={`#${id}`}>{text}</a></li>)}
              </ul>
            </nav>
            <Choice results={results} />
            <Probabilities results={results} />
            <HeldOut results={results} />
            <Ranking results={results} />
            <Drivers results={results} />
            <Experiments results={results} />
          </>
        )}
      </WithResults>
    </Page>
  );
}
