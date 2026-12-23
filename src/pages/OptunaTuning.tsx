/**
 * OptunaTuning.tsx
 *
 * Plots the Optuna study the exploratory notebook actually ran: 30 recorded trials, parsed
 * from the notebook's saved output by backend/export_optuna_history.py into
 * src/data/optuna_history.json. Nothing on this page is generated or typed in.
 *
 * The comparison card is like for like: the study's best cross-validated ROC-AUC against the
 * live pipeline's cross-validated ROC-AUC for the same model family (cv_mean), not against
 * a test-set score, which is a different quantity.
 */

import { MetricCard, ChartCard } from "@/components/DashboardCards";
import { usePipelineResults } from "@/hooks/usePipelineResults";
import { CHART_COLORS } from "@/constants/chartColors";
import history from "@/data/optuna_history.json";
import {
  ScatterChart, Scatter, XAxis, YAxis,
  Tooltip, ResponsiveContainer,
  CartesianGrid, Cell,
} from "recharts";

const TRIALS = history.trials.map((t) => ({
  trial: t.trial,
  rocAuc: t.value,
  isBest: t.trial === history.best_trial,
}));

const VALUES = history.trials.map((t) => t.value);
const WORST = Math.min(...VALUES);

export default function OptunaTuning() {
  const { results } = usePipelineResults();

  // Same model family and same metric as the study: Logistic Regression, CV ROC-AUC.
  const liveLogistic = results?.models.find((m) => m.name === "Logistic Regression");
  const diff = liveLogistic ? history.best_value - liveLogistic.cv_mean : null;
  const insideSpread = diff !== null && liveLogistic ? Math.abs(diff) <= liveLogistic.cv_std : null;

  return (
    <div className="space-y-6">

      {/* Provenance */}
      <div className="rounded-lg px-4 py-3 text-sm bg-muted/40 text-muted-foreground">
        Recorded in the exploratory notebook on {history.recorded_on} ({history.n_trials} trials of
        {" "}{history.model}). This pipeline did not re-run it.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        <ChartCard
          title="Optimization History"
          subtitle={`${history.n_trials} recorded trials: ${history.metric}`}
        >
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis
                dataKey="trial"
                name="Trial"
                tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
              />
              <YAxis
                dataKey="rocAuc"
                name="ROC-AUC"
                domain={["auto", "auto"]}
                tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
              />
              <Tooltip />
              <Scatter data={TRIALS}>
                {TRIALS.map((t, i) => (
                  <Cell
                    key={i}
                    fill={t.isBest ? CHART_COLORS[0] : "hsl(var(--muted-foreground))"}
                    r={t.isBest ? 8 : 4}
                  />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </ChartCard>

        <div className="space-y-4">
          <MetricCard
            title="Best CV ROC-AUC in the study"
            value={history.best_value.toFixed(4)}
            tint="primary"
            subtitle={`Trial #${history.best_trial}`}
          />

          {liveLogistic && diff !== null && (
            <div className="glass-card p-4">
              <p className="text-xs text-muted-foreground mb-2">
                vs this pipeline's Logistic Regression (same metric: cross-validated ROC-AUC)
              </p>
              <div className="grid grid-cols-3 gap-2 text-center text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Optuna best</p>
                  <p className="font-bold">{history.best_value.toFixed(4)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Pipeline</p>
                  <p className="font-bold">
                    {liveLogistic.cv_mean.toFixed(4)} ± {liveLogistic.cv_std.toFixed(4)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Difference</p>
                  <p className="font-bold">{diff >= 0 ? "+" : ""}{diff.toFixed(4)}</p>
                </div>
              </div>
            </div>
          )}

          <ChartCard title="Searched hyperparameter">
            <div className="space-y-2">
              <div className="flex justify-between items-center py-1.5 border-b border-border/30">
                <span className="text-sm text-muted-foreground">Best C</span>
                <span className="text-sm font-mono font-medium text-foreground">
                  {history.best_C.toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/30">
                <span className="text-sm text-muted-foreground">Range searched</span>
                <span className="text-sm font-mono font-medium text-foreground">
                  {history.search_space.C.low} to {history.search_space.C.high} ({history.search_space.C.scale} scale)
                </span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              Only C was searched. The other settings were fixed in the notebook (Section 20).
            </p>
          </ChartCard>
        </div>

      </div>

      <div className="glass-card p-5 border-l-2 border-l-warning">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Reading this:</strong> across the {history.n_trials} trials the
          cross-validated ROC-AUC ranged from {WORST.toFixed(4)} to {history.best_value.toFixed(4)}.
          {insideSpread === null
            ? ""
            : insideSpread
              ? " The best trial is inside the fold-to-fold spread of this pipeline's untuned Logistic Regression, so tuning C made no measurable difference."
              : " The best trial is outside the fold-to-fold spread of this pipeline's untuned Logistic Regression."}
        </p>
      </div>

    </div>
  );
}
