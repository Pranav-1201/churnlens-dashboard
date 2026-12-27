import type { ReactNode } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { AXIS, GRID, INK, PRIMARY, TOOLTIP } from "@/lib/chartStyle";
import { percent } from "@/lib/format";
import type { ReliabilityBin } from "@/lib/ownData";

const DIAGONAL: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
const whole = (v: number) => percent(v, 0);

/** A line between two shares, both from 0% to 100%. */
export function UnitChart({ data, x, y, xLabel, yLabel, dots = false, diagonal = false, children }: {
  data: object[];
  x: string;
  y: string;
  xLabel: string;
  yLabel: string;
  dots?: boolean;
  diagonal?: boolean;
  children?: ReactNode;
}) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 20 }} accessibilityLayer={false}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey={x} type="number" domain={[0, 1]} tick={AXIS} tickFormatter={whole}
          label={{ value: xLabel, position: "insideBottom", offset: -12, ...AXIS }}
        />
        <YAxis domain={[0, 1]} width={48} tick={AXIS} tickFormatter={whole} />
        <Tooltip {...TOOLTIP} formatter={(v: number) => percent(v)} labelFormatter={(v: number) => `${xLabel}: ${percent(v)}`} />
        {diagonal && <ReferenceLine segment={DIAGONAL} stroke={INK} strokeDasharray="4 4" />}
        {children}
        <Line dataKey={y} name={yLabel} stroke={PRIMARY} strokeWidth={2} dot={dots} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export const ReliabilityChart = ({ bins }: { bins: ReliabilityBin[] }) => (
  <UnitChart data={bins} x="predicted" y="observed" xLabel="Predicted churn" yLabel="Actual churn" dots diagonal />
);
