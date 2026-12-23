/**
 * FeatureEngineering.tsx
 *
 * Documents the eight features backend/churn_intel/features.py::engineer_features adds, with
 * the formulas copied from that function. It shows no distributions: the earlier bar charts
 * were typed-in counts that nothing computed (roadmap finding N4), and the formulas for
 * HighSpender, LowEngagement and TenureGroup did not match the code. Counts shown here are
 * derived from the pipeline's reported feature total, not typed in.
 */

import { usePipelineResults } from "@/hooks/usePipelineResults";

// Keep in step with engineer_features(); each formula is that function's own expression.
const ENGINEERED_FEATURES = [
  {
    name: "Tenure_to_Charges",
    formula: "tenure / (MonthlyCharges + 1)",
    what: "Tenure relative to the monthly bill.",
  },
  {
    name: "TenureGroup",
    formula: 'pd.cut(tenure, bins=[-1, 12, 24, 48, 72], labels=["New", "Short-Term", "Mid-Term", "Long-Term"])',
    what: "Lifecycle stage, as four tenure bands.",
  },
  {
    name: "AvgMonthlyCharge",
    formula: "TotalCharges / (tenure + 1)",
    what: "Average spend per month of tenure.",
  },
  {
    name: "HighSpender",
    formula: "MonthlyCharges > 80",
    what: "1 when the monthly bill is above 80, else 0.",
  },
  {
    name: "ServiceCount",
    formula: "count of Yes across OnlineSecurity, OnlineBackup, DeviceProtection, TechSupport, StreamingTV, StreamingMovies",
    what: "How many of the six add-on services the customer has.",
  },
  {
    name: "LowEngagement",
    formula: "ServiceCount <= 2",
    what: "1 when the customer has two or fewer add-on services.",
  },
  {
    name: "IsMonthToMonth",
    formula: "Contract == 'Month-to-month'",
    what: "1 for a month-to-month contract.",
  },
  {
    name: "FiberUser",
    formula: "InternetService == 'Fiber optic'",
    what: "1 for a fibre-optic internet customer.",
  },
];

export default function FeatureEngineering() {
  const { results } = usePipelineResults();

  const engineered = ENGINEERED_FEATURES.length;
  const finalFeatures = results?.dataset_info?.n_features;
  const rawColumns = finalFeatures !== undefined ? finalFeatures - engineered : undefined;

  return (
    <div className="space-y-6">

      <div className="glass-card p-5">
        <div className="flex items-center justify-center gap-6 text-sm flex-wrap">
          <span>
            Raw columns used: <strong>{rawColumns ?? "—"}</strong>
          </span>
          <span>+</span>
          <span>
            Engineered: <strong>{engineered}</strong>
          </span>
          <span>=</span>
          <span>
            Features the model sees: <strong>{finalFeatures ?? "—"}</strong>
          </span>
        </div>
        <p className="text-xs text-muted-foreground text-center mt-3">
          Categorical columns are one-hot encoded inside the model pipeline; the encoded width is
          not reported by the pipeline.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {ENGINEERED_FEATURES.map((f) => (
          <div key={f.name} className="glass-card p-5 space-y-3">
            <h3 className="font-semibold">{f.name}</h3>
            <code className="text-xs bg-muted px-2 py-1 rounded block whitespace-pre-wrap break-words">
              {f.formula}
            </code>
            <p className="text-sm text-muted-foreground">{f.what}</p>
          </div>
        ))}
      </div>

      <div className="glass-card p-5 border-l-2 border-l-warning">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Not shown:</strong> per-feature distributions. The
          pipeline does not report them yet, and charts of typed-in counts were removed.
        </p>
      </div>

    </div>
  );
}
