/**
 * ModelComparison.tsx - every model on validation (out-of-fold) figures, the basis of the choice.
 */

import { ChartCard } from "@/components/DashboardCards";
import { ValidationTable } from "@/components/ValidationTable";
import { byLogLoss } from "@/lib/ranking";
import { money } from "@/lib/format";
import { usePipelineResults } from "@/hooks/usePipelineResults";
import { CHART_COLORS } from "@/constants/chartColors";

import {
  BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, Cell, ErrorBar,
} from "recharts";

function NoData() {
  return (
    <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
      Run the pipeline first to see model comparison
    </div>
  );
}

// Short label for long model names on chart axes
function shortName(name: string) {
  const map: Record<string, string> = {
    "Logistic Regression": "Logistic",
    "Tuned Logistic":      "Tuned LR",
    "Random Forest":       "RF",
    "Decision Tree":       "DT",
    "Stacked Model":       "Stack",
    "XGBoost":             "XGB",
    "LightGBM":            "LGBM",
    "CatBoost":            "Cat",
  };
  return map[name] ?? name;
}

export default function ModelComparison() {
  const { results, noData, isRunning } = usePipelineResults();

  if (noData)    return <NoData />;
  if (isRunning) return <div className="text-muted-foreground">Pipeline is running...</div>;
  if (!results)  return null;

  const { models = [], selection } = results;
  const ranked = byLogLoss(models);
  const bars = ranked.map((m) => ({
    name: shortName(m.name),
    fullName: m.name,
    selected: m.status === "Selected",
    logLoss: m.log_loss_mean,
    sd: m.log_loss_std,
    profit: m.profit,
  }));

  return (
    <div className="space-y-6">

      {/* HEADER */}
      <div>
        <h2 className="text-xl font-medium">Model Comparison</h2>
        <p className="text-muted-foreground text-sm">
          Selected: <strong>{results.best_model}</strong>, threshold {results.best_threshold}.{" "}
          {selection?.rule}
        </p>
        <p className="text-muted-foreground text-xs mt-1">
          Every figure below is <strong>validation (out-of-fold)</strong>, the basis on which the
          model and its threshold were selected. The test set did not influence that choice; its
          scores are shown for the selected model only, in the final summary.
        </p>
      </div>

      <ChartCard title="Leaderboard" subtitle="Lowest log loss first. Differences smaller than the ± are not evidence that one model is better.">
        <ValidationTable models={models} />
      </ChartCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Log loss" subtitle="How good the probabilities are, lower is better; the lines show ± one SD">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={bars}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, "auto"]} width={70} tickFormatter={(v: number) => v.toFixed(2)} />
              <Tooltip
                formatter={(v: number) => v.toFixed(4)}
                labelFormatter={(_, payload) => payload?.[0]?.payload?.fullName ?? ""}
              />
              <Bar dataKey="logLoss" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                <ErrorBar dataKey="sd" width={4} stroke="hsl(var(--foreground))" />
                {bars.map((b) => <Cell key={b.fullName} fill={b.selected ? CHART_COLORS[2] : CHART_COLORS[0]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Expected profit" subtitle="Validation customers, each model at the break-even threshold">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={bars}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis width={70} tickFormatter={(v: number) => money(v)} />
              <Tooltip
                formatter={(v: number) => money(v)}
                labelFormatter={(_, payload) => payload?.[0]?.payload?.fullName ?? ""}
              />
              <Bar dataKey="profit" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {bars.map((b) => <Cell key={b.fullName} fill={b.selected ? CHART_COLORS[2] : CHART_COLORS[0]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Test-set confusion matrices for all seven models used to sit here (at threshold 0.50,
          beside validation costs at tuned thresholds). They invited choosing a model by test
          score, so test results are shown for the selected model only (roadmap Q13, Q15). */}
      <div className="glass-card p-5 border-l-2 border-l-warning">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Test-set results:</strong> shown for the selected
          model only (see the model page and the final summary). Showing them for every model
          would invite picking a model by its test score, which is not how this one was chosen.
        </p>
      </div>

    </div>
  );
}