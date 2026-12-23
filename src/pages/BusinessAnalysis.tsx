/**
 * BusinessAnalysis.tsx - the model's contact list against the two choices that need no model.
 * Every figure comes from useDecision (exact counts on validation customers).
 */
import { ConfusionMatrix, ChartCard, MetricCard } from "@/components/DashboardCards";
import { ProfitChart } from "@/components/ProfitChart";
import { useDecision } from "@/hooks/useDecision";
import { usePipelineResults } from "@/hooks/usePipelineResults";
import { money, percent, SAVE_RATE_NOTE } from "@/lib/format";

export default function BusinessAnalysis() {
  const { results, noData, isRunning } = usePipelineResults();
  const { data, error } = useDecision();

  if (noData) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        Run the pipeline to see business analysis
      </div>
    );
  }
  if (isRunning) return <div className="text-muted-foreground p-4">Pipeline is running…</div>;
  if (error) {
    return (
      <div className="glass-card p-5 border-l-2 border-l-destructive">
        <h3 className="font-semibold text-foreground mb-1">Profit analysis unavailable</h3>
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
    );
  }
  if (!results || !data) return null;

  const { model, economics, chosen, everybody, asShipped } = data;
  const customers = results.validation_oof?.probs.length ?? 0;
  const churners = results.validation_oof?.y_true.reduce((n, y) => n + y, 0) ?? 0;
  const fn = churners - chosen.tp;
  const interval = asShipped ? results.decision?.interval.profit : undefined;
  const alternative = Math.max(0, everybody);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MetricCard title="Contact nobody" value={money(0)} subtitle="No offers, no customers kept" tint="warning" />
        <MetricCard title="Contact everybody" value={money(everybody)} subtitle={`${customers.toLocaleString()} offers`} tint="warning" />
        <MetricCard
          title="Contact the model's list"
          value={money(chosen.profit)}
          subtitle={
            interval
              ? `95% range ${money(interval[0])} to ${money(interval[1])}`
              : `${chosen.contacted.toLocaleString()} offers`
          }
          tint="success"
        />
      </div>

      <ChartCard
        title="Expected profit by threshold"
        subtitle={`${model} on ${customers.toLocaleString()} validation (out-of-fold) customers`}
      >
        <ProfitChart decision={data} />
      </ChartCard>

      <ChartCard title={`Validation customers at threshold ${chosen.threshold}`}>
        <ConfusionMatrix matrix={[[customers - churners - chosen.fp, chosen.fp], [fn, chosen.tp]]} />
      </ChartCard>

      <div className="glass-card p-5 border-l-2 border-l-primary">
        <h3 className="font-semibold text-foreground mb-2">Business Interpretation</h3>
        <p className="text-sm text-muted-foreground">
          If {percent(economics.saveRate, 0)} of offers work, contacting the{" "}
          {percent(chosen.contacted_share)} of customers above the threshold earns{" "}
          <strong className="text-foreground">{money(chosen.profit)}</strong>. That is{" "}
          <strong className="text-foreground">{money(chosen.profit - alternative)}</strong> more than
          the better choice without a model. It reaches {chosen.tp.toLocaleString()} of{" "}
          {churners.toLocaleString()} churners and sends {chosen.fp.toLocaleString()} offers to
          customers who would have stayed.
        </p>
        <p className="text-xs text-muted-foreground mt-2">
          {SAVE_RATE_NOTE} Change it, the customer value ({money(economics.value)}) or the offer cost
          ({money(economics.offerCost)}) in Settings.
          {interval && " The range covers a different mix of customers only; refitting the model would widen it."}{" "}
          Held-out test results are shown separately, for the selected model only, in the final summary.
        </p>
      </div>
    </div>
  );
}
