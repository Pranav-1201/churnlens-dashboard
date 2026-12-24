import { useMemo } from "react";

import { count, percent } from "@/lib/format";
import { riskBins, type Outcome } from "@/lib/scenario";
import type { ValidationOof } from "@/services/api";

/**
 * Every validation customer, ordered by churn probability from left to right. The line is
 * where an offer starts to pay for itself; customers to its right are contacted.
 */
export function RiskStrip({ oof, outcome }: { oof: ValidationOof; outcome: Outcome }) {
  const bins = useMemo(() => riskBins(oof), [oof]);
  const tallest = Math.max(...bins.map((b) => b.stayed + b.left));
  const { point, customers, churners } = outcome;
  const line = point ? Math.round(point.threshold * 100) : 100;
  const reached = point?.tp ?? 0;
  const wasted = point?.fp ?? 0;
  const groups = [
    { key: "reached", swatch: "bg-risk", n: reached, text: "were leaving, contacted" },
    { key: "wasted", swatch: "bg-primary", n: wasted, text: "were staying, contacted" },
    { key: "missed", swatch: "bg-risk/40", n: churners - reached, text: "were leaving, not contacted" },
    { key: "left alone", swatch: "bg-bar", n: customers - churners - wasted, text: "were staying, not contacted" },
  ];

  return (
    <figure>
      <div className="relative pt-7">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="block h-44 w-full sm:h-56"
          role="img"
          aria-label={
            point
              ? `Customers by churn probability. Those at ${percent(point.threshold, 0)} or more are contacted: ${count(point.contacted)} of ${count(customers)}.`
              : `Customers by churn probability. None of the ${count(customers)} is contacted.`
          }
        >
          {bins.map((b) => {
            const contacted = b.percent >= line;
            const left = (b.left / tallest) * 100;
            const stayed = (b.stayed / tallest) * 100;
            return (
              <g key={b.percent}>
                <rect x={b.percent + 0.1} width={0.8} y={100 - left} height={left} className={contacted ? "fill-risk" : "fill-risk/40"} />
                <rect x={b.percent + 0.1} width={0.8} y={100 - left - stayed} height={stayed} className={contacted ? "fill-primary" : "fill-bar"} />
              </g>
            );
          })}
        </svg>
        {point && (
          <div className="absolute inset-y-0 border-l-2 border-foreground" style={{ left: `${line}%` }}>
            <span className={`absolute top-0 whitespace-nowrap text-sm font-medium ${line > 55 ? "right-2" : "left-2"}`}>
              Contact from {percent(point.threshold, 0)}
            </span>
          </div>
        )}
      </div>
      <div aria-hidden className="flex justify-between border-t border-input pt-1 text-xs text-muted-foreground">
        <span>0%</span>
        <span>Churn probability</span>
        <span>100%</span>
      </div>
      <figcaption>
        <ul className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          {groups.map((g) => (
            <li key={g.key} className="flex items-baseline gap-2">
              <span aria-hidden className={`h-3 w-3 shrink-0 self-center ${g.swatch}`} />
              <span>
                <strong className="tabular-nums">{count(g.n)}</strong> {g.text}
              </span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
