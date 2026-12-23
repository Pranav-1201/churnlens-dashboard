import { ChartCard, ConfusionMatrix, MetricCard } from "@/components/DashboardCards";
import { heldOutResult, percent } from "@/lib/heldOut";
import { CURRENCY } from "@/lib/runtime";
import type { PipelineResults } from "@/services/api";

/** Held-out test results of the selected model. The only place the interface shows them. */
export function HeldOutCard({ results }: { results: PipelineResults }) {
  const test = heldOutResult(results);

  if (!test) {
    return (
      <ChartCard title="Held-out test results" subtitle="Not available">
        <p className="text-sm text-muted-foreground">
          These results do not include a held-out test evaluation.
        </p>
      </ChartCard>
    );
  }

  return (
    <ChartCard
      title={`Held-out test results: ${test.model}`}
      subtitle={`${test.rows.toLocaleString()} customers not used for selection, at the deployed threshold ${test.threshold}`}
    >
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-4">
        <MetricCard title="Churners caught" value={percent(test.recall)} subtitle="Recall" />
        <MetricCard title="Flags that were right" value={percent(test.precision)} subtitle="Precision" />
        <MetricCard title="Customers flagged" value={percent(test.flagged)} subtitle="Share of the test set" />
        <MetricCard title="Test cost" value={`${CURRENCY}${test.cost.toLocaleString()}`} />
        <MetricCard title="Test ROC-AUC" value={test.rocAuc.toFixed(4)} />
        <MetricCard title="Accuracy" value={percent(test.accuracy)} subtitle="Low by design: the threshold minimises cost" />
      </div>
      <ConfusionMatrix matrix={test.matrix} />
    </ChartCard>
  );
}
