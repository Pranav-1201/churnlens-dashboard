/**
 * DataCleaning.tsx - the cleaning steps backend/churn_intel/data.py::clean_data performs,
 * described from that function. Counts come from the pipeline results only.
 *
 * The page used to print counts that were true for one file ("11 blank values", row numbers
 * 488, 753, 936, "21 to 20 columns") and said every blank became zero; the code zeroes only
 * rows with tenure 0 and fills the rest with the column median (roadmap finding N4). The
 * pipeline does not report how many values each step changed, so none are shown.
 */

import { usePipelineResults } from "@/hooks/usePipelineResults";

// Keep in step with clean_data(), in order.
const STEPS = [
  {
    title: "Required columns are checked",
    detail: "tenure, MonthlyCharges, TotalCharges and Churn must be present. If one is missing the run stops with an error that names it.",
  },
  {
    title: "TotalCharges becomes a number",
    detail: "Converted with pd.to_numeric(errors='coerce'), so blanks and other text turn into missing values.",
  },
  {
    title: "New customers get zero total charges",
    detail: "Rows with tenure == 0 have TotalCharges set to 0: no time has passed, so nothing has been billed.",
  },
  {
    title: "Remaining missing TotalCharges use the median",
    detail: "Any value still missing is filled with the median of the TotalCharges column.",
  },
  {
    title: "The churn label becomes 1 or 0",
    detail: "Yes becomes 1 and No becomes 0. Rows whose label is neither are dropped.",
  },
  {
    title: "customerID is dropped",
    detail: "The identifier is removed when present, because it carries no signal.",
  },
];

export default function DataCleaning() {
  const { results, noData, isRunning } = usePipelineResults();

  if (noData) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        Results are not loaded yet
      </div>
    );
  }
  if (isRunning) return <div className="text-muted-foreground p-4">Pipeline is running…</div>;

  const eda = results?.eda;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        {STEPS.map((step, i) => (
          <div key={step.title} className="glass-card p-5 border-l-2 border-l-primary">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary text-sm font-bold shrink-0 mt-0.5">
                {i + 1}
              </div>
              <div className="flex-1 space-y-1">
                <h3 className="font-semibold text-foreground">{step.title}</h3>
                <p className="text-sm text-muted-foreground">{step.detail}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {eda && (
        <div className="glass-card p-5 border-l-2 border-l-success">
          <p className="text-sm text-foreground">
            Labelled rows in this run: <strong>{eda.total_customers.toLocaleString()}</strong>
            {" "}({eda.retain_count.toLocaleString()} retained, {eda.churn_count.toLocaleString()} churned).
          </p>
          <p className="text-xs text-muted-foreground mt-2">
            The pipeline does not report how many values each step changed, so no per-step counts are shown.
          </p>
        </div>
      )}
    </div>
  );
}
