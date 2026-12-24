import {
  Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

import { CHART_COLORS } from "@/constants/chartColors";
import type { DecisionView } from "@/hooks/useDecision";
import { money } from "@/lib/format";

const TICK = { fontSize: 10, fill: "hsl(var(--muted-foreground))" };

/** Expected profit at every threshold, exactly as computed. */
export function ProfitChart({ decision, current }: { decision: DecisionView; current?: number }) {
  const { curve, chosen, deployedThreshold, asShipped } = decision;
  const line = (x: number, color: string, label: string, dash?: string) => (
    <ReferenceLine
      x={x}
      stroke={color}
      strokeDasharray={dash}
      label={{ value: label, fill: color, fontSize: 10, position: "insideTop" }}
    />
  );
  return (
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={curve}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis dataKey="threshold" tick={TICK} />
        <YAxis tick={TICK} width={70} tickFormatter={(v: number) => money(v)} />
        <Tooltip
          formatter={(v: number) => [money(v), "Expected profit"]}
          labelFormatter={(l) => `Contact when churn probability is at least ${l}`}
        />
        <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" />
        {chosen.threshold < 1 && line(chosen.threshold, CHART_COLORS[1], "Break-even", "5 5")}
        {!asShipped && line(deployedThreshold, CHART_COLORS[2], "Live model", "2 4")}
        {current !== undefined && line(current, CHART_COLORS[0], "Yours")}
        <Area
          type="monotone"
          dataKey="profit"
          stroke={CHART_COLORS[0]}
          fill={CHART_COLORS[0]}
          fillOpacity={0.1}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
