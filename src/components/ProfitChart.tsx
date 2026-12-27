import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { money, percent } from "@/lib/format";
import type { Outcome } from "@/lib/scenario";
import { AXIS, GRID, INK, PRIMARY, TOOLTIP } from "@/lib/chartStyle";

/** The axis has room for seven digits. */
const compact = (v: number) => v.toLocaleString("en-US", { notation: "compact" });

/** Expected profit at every threshold, exactly as computed. */
export function ProfitChart({ outcome, format = money }: { outcome: Outcome; format?: (amount: number) => string }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={outcome.curve} margin={{ top: 20, right: 12, bottom: 20 }} accessibilityLayer={false}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey="threshold" type="number" domain={[0, 1]} tick={AXIS} tickFormatter={(v: number) => percent(v, 0)}
          label={{ value: "Contact from this churn probability", position: "insideBottom", offset: -12, ...AXIS }}
        />
        <YAxis tick={AXIS} width={76} tickFormatter={(v: number) => (Math.abs(v) >= 1e7 ? compact(v) : format(v))} />
        <Tooltip
          {...TOOLTIP}
          formatter={(v: number) => [format(v), "Expected profit"]}
          labelFormatter={(v: number) => `Contact from ${percent(v, 0)}`}
        />
        <ReferenceLine y={0} stroke={INK} />
        {outcome.point && <ReferenceLine x={outcome.point.threshold} stroke={INK} strokeWidth={2} />}
        <Line dataKey="profit" stroke={PRIMARY} strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
