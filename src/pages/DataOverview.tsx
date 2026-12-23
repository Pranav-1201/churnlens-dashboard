/**
 * DataOverview.tsx - everything here comes from the pipeline's own results.
 *
 * The page used to show three typed-in example rows, a typed-in data-type chart and a
 * typed-in missing-value chart (roadmap finding N4). Those were true only for one file and
 * nothing computed them, so they were removed. Column types and missing-value counts are not
 * reported by the pipeline yet; they return once a data profile is part of its results.
 */

import { MetricCard } from "@/components/DashboardCards";
import { usePipelineResults } from "@/hooks/usePipelineResults";

function NoData() {
  return (
    <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
      Results are not loaded yet
    </div>
  );
}

export default function DataOverview() {
  const { results, noData, isRunning } = usePipelineResults();

  if (noData) return <NoData />;
  if (isRunning)
    return <div className="text-muted-foreground p-4">Pipeline is running…</div>;

  const eda = results?.eda;
  const info = results?.dataset_info;

  return (
    <div className="space-y-6">

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <MetricCard
          title="Rows"
          value={eda?.total_customers?.toLocaleString() ?? "—"}
          tint="primary"
        />

        <MetricCard
          title="Features the model sees"
          value={info?.n_features ?? "—"}
          tint="success"
          subtitle="After feature engineering"
        />

        <MetricCard
          title="Churned customers"
          value={eda?.churn_count?.toLocaleString() ?? "—"}
          tint="warning"
          subtitle={eda ? `${eda.retain_count.toLocaleString()} retained` : undefined}
        />

        <MetricCard
          title="Churn rate"
          value={eda ? `${(eda.churn_rate * 100).toFixed(1)}%` : "—"}
          tint="destructive"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <MetricCard
          title="Training rows"
          value={info?.train_size?.toLocaleString() ?? "—"}
          tint="primary"
          subtitle="Used for model and threshold selection"
        />
        <MetricCard
          title="Held-out test rows"
          value={info?.test_size?.toLocaleString() ?? "—"}
          tint="primary"
        />
      </div>

      <div className="glass-card p-5 border-l-2 border-l-warning">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Not shown:</strong> column types and missing-value
          counts. The pipeline does not report them yet, and the typed-in example rows and charts
          that used to stand in for them were removed.
        </p>
      </div>

    </div>
  );
}
