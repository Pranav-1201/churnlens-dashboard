/**
 * TunedModel.tsx - the selected model beside the runner-up, on validation (out-of-fold)
 * figures only, the basis they were chosen on (roadmap Q13).
 */

import { ChartCard, MetricCard } from "@/components/DashboardCards";
import { usePipelineResults } from "@/hooks/usePipelineResults";
import { money, percent } from "@/lib/format";

function NoData() {
  return (
    <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
      Run the pipeline to see model comparison
    </div>
  );
}

export default function TunedModel() {
  const { results, noData, isRunning } = usePipelineResults();

  if (noData) return <NoData />;
  if (isRunning) return <div className="text-muted-foreground p-4">Pipeline is running…</div>;
  if (!results) return null;

  const { models } = results;

  const selected = models.find((m) => m.status === "Selected") ?? models[0];
  const runnerUp = models.find((m) => m.status === "Runner-up") ?? models[1];

  if (!selected || !runnerUp) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        Need at least 2 models to compare. Run the full pipeline.
      </div>
    );
  }

  const gap = selected.log_loss_mean - runnerUp.log_loss_mean;
  const spread = Math.max(selected.log_loss_std, runnerUp.log_loss_std);

  return (
    <div className="space-y-6">

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[
          { m: runnerUp, subtitle: "Runner-up" },
          { m: selected, subtitle: "Selected" },
        ].map(({ m, subtitle }) => (
          <ChartCard key={m.name} title={m.name} subtitle={subtitle}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <MetricCard
                title="Log loss"
                value={m.log_loss_mean.toFixed(4)}
                subtitle={`± ${m.log_loss_std.toFixed(4)}, lower is better`}
              />
              <MetricCard
                title="CV ROC-AUC"
                value={m.cv_mean.toFixed(4)}
                subtitle={`± ${m.cv_std.toFixed(4)} across folds`}
              />
              <MetricCard title="Customers contacted" value={percent(m.contacted_share)} subtitle={`At threshold ${m.threshold}`} />
              <MetricCard title="Validation profit" value={money(m.profit)} />
            </div>
          </ChartCard>
        ))}
      </div>

      <div className="glass-card p-5 border-l-2 border-l-warning">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Why {selected.name}:</strong>{" "}
          {results.selection?.rule} The log loss of the two differs by {Math.abs(gap).toFixed(4)}, and
          one standard deviation across validation folds is {spread.toFixed(4)}.{" "}
          {Math.abs(gap) <= spread
            ? "So these results do not show that either model is better, and the simpler one is used."
            : "So the difference is larger than the fold-to-fold spread."}
        </p>
      </div>

    </div>
  );
}
