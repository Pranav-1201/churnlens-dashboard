import { StatusBadge } from "@/components/DashboardCards";
import { CURRENCY } from "@/lib/runtime";
import type { PipelineResults } from "@/services/api";

const HEADINGS = ["Model", "CV ROC-AUC (mean ± std)", "Threshold", "Validation cost", "Status"];

/** Every model on the figures it was selected by: out-of-fold predictions on the training rows. */
export function ValidationTable({ models }: { models: PipelineResults["models"] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            {HEADINGS.map((h) => (
              <th key={h} className="text-left py-2 pr-4 text-muted-foreground font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...models]
            .sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity))
            .map((m) => (
              <tr
                key={m.name}
                className={`border-b border-border/30 ${m.status === "Selected" ? "bg-warning/5" : ""}`}
              >
                <td className="py-2 pr-4 font-medium text-foreground">{m.name}</td>
                <td className="py-2 pr-4 text-foreground">{m.cv_mean.toFixed(4)} ± {m.cv_std.toFixed(4)}</td>
                <td className="py-2 pr-4 text-foreground">{m.threshold ?? "—"}</td>
                <td className="py-2 pr-4 text-foreground">
                  {m.cost != null ? `${CURRENCY}${m.cost.toLocaleString()}` : "—"}
                </td>
                <td className="py-2"><StatusBadge status={m.status} /></td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
