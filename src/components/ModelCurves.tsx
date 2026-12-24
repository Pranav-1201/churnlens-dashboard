import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

import { ChartCard } from "@/components/DashboardCards";
import { CHART_COLORS } from "@/constants/chartColors";
import { percent } from "@/lib/format";
import type { PipelineResults } from "@/services/api";

const TICK = { fontSize: 10, fill: "hsl(var(--muted-foreground))" };
const DIAGONAL: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
const short = (v: number) => percent(v, 0);

function UnitChart({ data, x, y, xLabel, yLabel, dots, children }: {
  data: object[];
  x: string;
  y: string;
  xLabel: string;
  yLabel: string;
  dots?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ bottom: 16 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis
          dataKey={x} type="number" domain={[0, 1]} tick={TICK} tickFormatter={short}
          label={{ value: xLabel, position: "insideBottom", offset: -8, ...TICK }}
        />
        <YAxis domain={[0, 1]} tick={TICK} tickFormatter={short} />
        <Tooltip formatter={(v: number) => percent(v)} labelFormatter={(v: number) => `${xLabel}: ${percent(v)}`} />
        {children}
        <Line dataKey={y} name={yLabel} stroke={CHART_COLORS[0]} strokeWidth={2} dot={dots} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Reliability, ROC and precision-recall of the selected model, from the recorded points.
 *  A result without points shows nothing: a curve is never drawn from a summary figure. */
export function ModelCurves({ results }: { results: PipelineResults }) {
  const { calibration, roc_curve: roc, pr_curve: pr } = results;
  return (
    <>
      {calibration && (
        <ChartCard
          title="Can the probabilities be trusted?"
          subtitle={`Validation customers in ten equal groups. Largest gap ${percent(calibration.after.max_gap)}, against ${percent(calibration.before.max_gap)} for the raw scores.`}
        >
          <UnitChart data={calibration.after.bins} x="predicted" y="observed" xLabel="Predicted churn" yLabel="Actual churn" dots>
            <ReferenceLine segment={DIAGONAL} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" />
          </UnitChart>
        </ChartCard>
      )}
      {(roc || pr) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {roc && (
            <ChartCard title="ROC curve" subtitle="Validation customers; the dashed line is guessing">
              <UnitChart data={roc.points} x="fpr" y="tpr" xLabel="False positive rate" yLabel="Churners found" dots={false}>
                <ReferenceLine segment={DIAGONAL} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" />
              </UnitChart>
            </ChartCard>
          )}
          {pr && (
            <ChartCard title="Precision-recall curve" subtitle={`Validation customers; the dashed line is the churn rate, ${percent(pr.base_rate)}`}>
              <UnitChart data={pr.points} x="recall" y="precision" xLabel="Recall" yLabel="Precision" dots={false}>
                <ReferenceLine y={pr.base_rate} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" />
              </UnitChart>
            </ChartCard>
          )}
        </div>
      )}
    </>
  );
}
