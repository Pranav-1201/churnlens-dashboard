import { StatusBadge } from "@/components/DashboardCards";
import { money, percent } from "@/lib/format";
import { byLogLoss } from "@/lib/ranking";
import type { PipelineResults } from "@/services/api";

const HEADINGS = [
  "Model", "Log loss (mean ± SD)", "CV ROC-AUC (mean ± SD)", "Calibration gap", "Contacted", "Validation profit", "Status",
];

/** Every model on out-of-fold predictions over the training rows, the basis it was chosen on. */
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
          {byLogLoss(models).map((m) => (
            <tr
              key={m.name}
              className={`border-b border-border/30 ${m.status === "Selected" ? "bg-warning/5" : ""}`}
            >
              <td className="py-2 pr-4 font-medium text-foreground">{m.name}</td>
              <td className="py-2 pr-4 text-foreground">{m.log_loss_mean.toFixed(4)} ± {m.log_loss_std.toFixed(4)}</td>
              <td className="py-2 pr-4 text-foreground">{m.cv_mean.toFixed(4)} ± {m.cv_std.toFixed(4)}</td>
              <td className="py-2 pr-4 text-foreground">{m.max_calibration_gap.toFixed(3)}</td>
              <td className="py-2 pr-4 text-foreground">{percent(m.contacted_share)}</td>
              <td className="py-2 pr-4 text-foreground">{money(m.profit)}</td>
              <td className="py-2"><StatusBadge status={m.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
