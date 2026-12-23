/**
 * Encoding.tsx - how the features are encoded, described from
 * backend/churn_intel/features.py (make_encoder, build_model_pipeline, build_catboost_pipeline).
 *
 * The page used to list 26 typed-in one-hot column names and the headline "20 raw to 41
 * encoded columns", while the model sees 27 features (roadmap finding N4). The feature list
 * shown now comes from the results; the encoded width is not reported by the pipeline, so no
 * encoded-column count is shown.
 */

import { ChartCard } from "@/components/DashboardCards";
import { usePipelineResults } from "@/hooks/usePipelineResults";

export default function Encoding() {
  const { results, noData, isRunning } = usePipelineResults();

  if (noData) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        Results are not loaded yet
      </div>
    );
  }
  if (isRunning) return <div className="text-muted-foreground p-4">Pipeline is running…</div>;

  const features = results?.feature_names ?? [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <ChartCard title="How features are encoded" subtitle="From features.py, applied inside the model pipeline">
        <div className="space-y-3 text-sm text-muted-foreground">
          <div className="bg-muted/50 rounded-lg p-3">
            <p className="font-medium text-foreground mb-1">Most models: one-hot</p>
            <p>
              Numeric columns pass through (scaled for the models that need it). Every other column
              is one-hot encoded, and a category unseen at prediction time becomes all zeros instead
              of an error (<code>handle_unknown="ignore"</code>).
            </p>
          </div>
          <div className="bg-muted/50 rounded-lg p-3">
            <p className="font-medium text-foreground mb-1">CatBoost: categories kept as text</p>
            <p>
              The CatBoost pipeline skips one-hot encoding. Categorical columns are passed as plain
              strings (missing values become the word "Missing") and CatBoost handles them itself
              through its <code>cat_features</code> setting.
            </p>
          </div>
          <p className="text-xs">
            The width after one-hot encoding is not reported by the pipeline, so it is not shown.
          </p>
        </div>
      </ChartCard>

      <ChartCard title={`Features entering the encoders (${features.length})`} subtitle="As reported by the pipeline">
        <div className="max-h-96 overflow-y-auto space-y-1">
          {features.length === 0 ? (
            <p className="text-sm text-muted-foreground">The results do not include the feature list.</p>
          ) : (
            features.map((name) => (
              <div key={name} className="text-xs text-foreground py-0.5 px-2 bg-muted/30 rounded">
                {name}
              </div>
            ))
          )}
        </div>
      </ChartCard>
    </div>
  );
}
