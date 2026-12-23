/**
 * TunedModel.tsx - the selected model beside the runner-up, from results.models.
 *
 * Both are compared on validation (out-of-fold) figures only, the basis they were chosen on.
 * The page used to show test accuracy and test matrices at threshold 0.5 beside validation
 * costs at tuned thresholds (roadmap Q13). Test figures for the selected model are in the
 * final summary.
 */

import { ChartCard, MetricCard } from "@/components/DashboardCards";
import { usePipelineResults } from "@/hooks/usePipelineResults";
import { usePipelineStore } from "@/stores/pipelineStore";

function NoData() {
  return (
    <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
      Run the pipeline to see model comparison
    </div>
  );
}

export default function TunedModel() {
  const { currency } = usePipelineStore();
  const { results, noData, isRunning } = usePipelineResults();

  if (noData) return <NoData />;
  if (isRunning) return <div className="text-muted-foreground p-4">Pipeline is running…</div>;
  if (!results) return null;

  const { models } = results;

  // Selected = lowest validation cost, Runner-up = second lowest
  const selected = models.find((m) => m.status === "Selected") ?? models[0];
  const runnerUp = models.find((m) => m.status === "Runner-up") ?? models[1];

  if (!selected || !runnerUp) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        Need at least 2 models to compare. Run the full pipeline.
      </div>
    );
  }

  const aucGap = selected.cv_mean - runnerUp.cv_mean;
  const insideSpread = Math.abs(aucGap) <= Math.max(selected.cv_std, runnerUp.cv_std);
  const saving = selected.cost != null && runnerUp.cost != null ? runnerUp.cost - selected.cost : null;

  return (
    <div className="space-y-6">

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[
          { m: runnerUp, subtitle: "Runner-up" },
          { m: selected, subtitle: "Selected (lowest validation cost)" },
        ].map(({ m, subtitle }) => (
          <ChartCard key={m.name} title={m.name} subtitle={subtitle}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <MetricCard
                title="CV ROC-AUC"
                value={m.cv_mean.toFixed(4)}
                subtitle={`± ${m.cv_std.toFixed(4)} across folds`}
              />
              <MetricCard title="Threshold" value={m.threshold ?? "—"} />
              <MetricCard
                title="Validation cost"
                value={m.cost != null ? `${currency}${m.cost.toLocaleString()}` : "—"}
              />
            </div>
          </ChartCard>
        ))}
      </div>

      {/* CV comparison */}
      <div className="glass-card p-5">
        <h3 className="font-semibold text-foreground mb-3">ROC-AUC in each fold</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[runnerUp, selected].map((m) => (
            <div key={m.name}>
              <p className="text-sm font-medium mb-2">{m.name}</p>
              <div className="flex gap-2">
                {(m.cv_scores ?? []).map((s, i) => (
                  <div key={i} className="flex-1 text-center bg-muted/50 rounded p-2">
                    <p className="text-xs text-muted-foreground">F{i + 1}</p>
                    <p className="text-xs font-mono font-bold">{s.toFixed(4)}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="glass-card p-5 border-l-2 border-l-warning">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Why {selected.name}:</strong> it has the lowest
          validation cost (missed churners × {currency}{results.cost_fn.toLocaleString()} + unneeded
          offers × {currency}{results.cost_fp.toLocaleString()})
          {saving !== null ? `, ${currency}${saving.toLocaleString()} below ${runnerUp.name}` : ""}.{" "}
          {insideSpread
            ? `Their ROC-AUC gap (${Math.abs(aucGap).toFixed(4)}) is smaller than the fold-to-fold spread, so it does not show either model to rank customers better.`
            : `Their ROC-AUC gap (${Math.abs(aucGap).toFixed(4)}) is larger than the fold-to-fold spread.`}
        </p>
      </div>

    </div>
  );
}
