/**
 * ThresholdOptimization.tsx - whom to contact, for the values the visitor sets.
 *
 * Every figure is an exact count over the selected model's calibrated out-of-fold
 * predictions, computed in the browser by src/lib/decision.ts. An early version drew this
 * curve from a formula and showed numbers no model produced. Do not bring that back.
 */
import { useState } from "react";
import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

import { ChartCard, MetricCard } from "@/components/DashboardCards";
import { ProfitChart } from "@/components/ProfitChart";
import { SuccessRateSlider } from "@/components/SuccessRateSlider";
import { Slider } from "@/components/ui/slider";
import { CHART_COLORS } from "@/constants/chartColors";
import { useDecision } from "@/hooks/useDecision";
import { usePipelineResults } from "@/hooks/usePipelineResults";
import { money, percent } from "@/lib/format";
import { usePipelineStore } from "@/stores/pipelineStore";

const TICK = { fontSize: 10, fill: "hsl(var(--muted-foreground))" };

export default function ThresholdOptimization() {
  const { results, noData, isRunning } = usePipelineResults();
  const { data, error } = useDecision();
  // Null follows the break-even point; a number is what the visitor picked.
  const [picked, setPicked] = useState<number | null>(null);
  const setThreshold = usePipelineStore((s) => s.setThreshold);

  if (noData) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        Run the pipeline to see threshold analysis
      </div>
    );
  }
  if (isRunning) return <div className="text-muted-foreground p-4">Pipeline is running…</div>;
  if (error) {
    return (
      <div className="glass-card p-5 border-l-2 border-l-destructive">
        <h3 className="font-semibold text-foreground mb-1">Profit curve unavailable</h3>
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
    );
  }
  if (!results || !data) return null;

  const { model, economics, curve, chosen, best, everybody, sweep, deployedThreshold } = data;
  const nobody = chosen.threshold === 1;
  const threshold = picked ?? Math.min(chosen.threshold, 0.99);
  const row = curve.find((p) => p.threshold === threshold) ?? chosen;
  const derivation = results.cost_derivation;

  return (
    <div className="space-y-6">
      <div className="glass-card p-4 border-l-2 border-l-primary">
        <p className="text-sm text-muted-foreground">
          {nobody ? (
            <>
              <strong className="text-foreground">Contact nobody.</strong> With these values an offer
              costs more than it can earn, even for a customer who is certain to leave.
            </>
          ) : (
            <>
              <strong className="text-foreground">
                Contact customers with a churn probability of {percent(chosen.threshold, 0)} or more.
              </strong>{" "}
              That is {percent(chosen.contacted_share)} of customers. It reaches{" "}
              {percent(chosen.recall)} of those who leave and earns {money(chosen.profit)}, against{" "}
              {money(everybody)} for contacting everybody.
            </>
          )}
        </p>
        <p className="text-xs text-muted-foreground mt-2">
          Measured on {results.validation_oof?.probs.length.toLocaleString()} validation customers
          with {model}. The live model uses {deployedThreshold}. Values you change here affect these
          charts only.
        </p>
      </div>

      <div className="glass-card p-5">
        <SuccessRateSlider />
      </div>

      <ChartCard
        title="Expected profit by threshold"
        subtitle={
          best
            ? `Highest measured profit: ${money(best.profit)} at ${best.threshold}. The break-even point is a rule, not a search, so it can differ slightly.`
            : "No threshold earns more than contacting nobody"
        }
      >
        <ProfitChart decision={data} current={picked ?? undefined} />
      </ChartCard>

      <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-3">
          <span id="threshold" className="text-sm font-medium text-foreground">
            Try a threshold: <strong>{threshold.toFixed(2)}</strong>
          </span>
          {picked !== null && (
            <button className="text-xs text-primary underline" onClick={() => setPicked(null)}>
              Back to break-even
            </button>
          )}
        </div>
        <Slider
          aria-labelledby="threshold"
          min={0.01}
          max={0.99}
          step={0.01}
          value={[threshold]}
          onValueChange={([v]) => {
            // The slider adds steps in floating point; the grid holds exact hundredths.
            const t = Math.round(v * 100) / 100;
            setPicked(t);
            setThreshold(t);
          }}
        />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <MetricCard title="Customers contacted" value={percent(row.contacted_share)} subtitle={`${row.contacted.toLocaleString()} customers`} />
        <MetricCard title="Churners reached" value={percent(row.recall)} subtitle="Recall" tint="success" />
        <MetricCard title="Contacts who were leaving" value={percent(row.precision)} subtitle="Precision" tint="warning" />
        <MetricCard title="Expected profit" value={money(row.profit)} subtitle="Contacting nobody earns $0" />
      </div>

      <ChartCard title="If a different share of offers worked" subtitle="Contact share and churners reached at the break-even threshold for each success rate">
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={sweep}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="save_rate" tick={TICK} tickFormatter={(v: number) => percent(v, 0)} />
            <YAxis domain={[0, 1]} tick={TICK} tickFormatter={(v: number) => percent(v, 0)} />
            <Tooltip formatter={(v: number) => percent(v)} labelFormatter={(l: number) => `${percent(l, 0)} of offers work`} />
            <ReferenceLine x={economics.saveRate} stroke={CHART_COLORS[0]} strokeDasharray="5 5" />
            <Line dataKey="contacted_share" name="Customers contacted" stroke={CHART_COLORS[0]} strokeWidth={2} isAnimationActive={false} />
            <Line dataKey="recall" name="Churners reached" stroke={CHART_COLORS[1]} strokeWidth={2} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                {["Offers that work", "Contact from", "Contacted", "Churners reached", "Expected profit", "If everybody is contacted"].map((h) => (
                  <th key={h} className="text-left py-2 pr-4 text-muted-foreground font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sweep.map((p) => (
                <tr key={p.save_rate} className="border-b border-border/30">
                  <td className="py-1.5 pr-4">{percent(p.save_rate, 0)}</td>
                  <td className="py-1.5 pr-4">{p.threshold === 1 ? "nobody" : p.threshold.toFixed(2)}</td>
                  <td className="py-1.5 pr-4">{percent(p.contacted_share)}</td>
                  <td className="py-1.5 pr-4">{percent(p.recall)}</td>
                  <td className="py-1.5 pr-4">{money(p.profit)}</td>
                  <td className="py-1.5 pr-4">{money(p.contact_everybody)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>

      <div className="glass-card p-5 border-l-2 border-l-warning">
        <h3 className="font-semibold text-foreground mb-2">How the profit is computed</h3>
        <code className="text-sm bg-muted px-3 py-1.5 rounded block text-foreground mb-2">
          Profit = churners contacted × {percent(economics.saveRate, 0)} × {money(economics.value)} − customers contacted × {money(economics.offerCost)}
        </code>
        <p className="text-sm text-muted-foreground">
          Every offer costs money, also when the customer would have stayed. A contact pays for itself
          above {nobody ? "no probability at all" : percent(data.breakEven)}: the offer cost divided by
          the success rate times the value.
        </p>
        {derivation?.method === "clv_derived" && (
          <div className="mt-3 text-xs text-muted-foreground border-t border-border pt-3 space-y-1">
            <p className="text-foreground font-medium">Where the starting values come from</p>
            <p>
              The monthly charge and the lifetime are averages over the training customers. The gross
              margin, the discount, the offer length and the success rate are assumptions.
            </p>
            <p>
              Value of a kept customer = monthly charge ({money(derivation.avg_monthly_charges ?? 0)}) ×
              lifetime ({derivation.retained_lifetime_months} months) × gross margin (
              {derivation.gross_margin}) ≈ {money(derivation.cost_fn ?? 0)}
            </p>
            <p>
              Cost of an offer = discount ({derivation.retention_discount}) × monthly charge × offer
              length ({derivation.offer_duration_months} months) ≈ {money(derivation.cost_fp ?? 0)}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
