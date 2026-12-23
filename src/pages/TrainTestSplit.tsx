/**
 * TrainTestSplit.tsx - split sizes and class balance, all derived from the pipeline results.
 *
 * Sizes come from dataset_info. The held-out class counts are the row sums of the test
 * confusion matrix ([[tn, fp], [fn, tp]]); the training counts are the dataset's class totals
 * (eda) minus the held-out ones. Nothing here is typed in (roadmap finding N4).
 */

import { MetricCard, ChartCard } from "@/components/DashboardCards";
import { usePipelineResults } from "@/hooks/usePipelineResults";

function pct(part: number, whole: number) {
  return `${((part / whole) * 100).toFixed(1)}%`;
}

export default function TrainTestSplit() {
  const { results, noData, isRunning } = usePipelineResults();

  if (noData) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        Results are not loaded yet
      </div>
    );
  }
  if (isRunning) return <div className="text-muted-foreground p-4">Pipeline is running…</div>;

  const info = results?.dataset_info;
  const eda = results?.eda;
  const cm = results?.final_evaluation?.test_confusion_matrix_at_threshold;

  if (!info || !eda || !cm) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        The results do not include the split details
      </div>
    );
  }

  const testNeg = cm[0][0] + cm[0][1];
  const testPos = cm[1][0] + cm[1][1];
  const trainPos = eda.churn_count - testPos;
  const trainNeg = eda.retain_count - testNeg;
  const total = info.train_size + info.test_size;

  return (
    <div className="space-y-6">
      <ChartCard title="Data Split" subtitle="Stratified on the churn label (train_test_split with stratify)">
        <div className="space-y-3">
          <div className="flex rounded-lg overflow-hidden h-12">
            <div
              className="bg-primary flex items-center justify-center text-primary-foreground text-sm font-medium"
              style={{ width: `${(info.train_size / total) * 100}%` }}
            >
              Training: {info.train_size.toLocaleString()} rows ({pct(info.train_size, total)})
            </div>
            <div
              className="bg-muted flex items-center justify-center text-muted-foreground text-sm font-medium"
              style={{ width: `${(info.test_size / total) * 100}%` }}
            >
              Test: {info.test_size.toLocaleString()} ({pct(info.test_size, total)})
            </div>
          </div>
          <p className="text-sm text-muted-foreground text-center">
            Churn rate: {pct(trainPos, info.train_size)} in training, {pct(testPos, info.test_size)} in the test set.
          </p>
        </div>
      </ChartCard>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <MetricCard title="Train Positive" value={trainPos.toLocaleString()} tint="destructive" subtitle="Churned" />
        <MetricCard title="Train Negative" value={trainNeg.toLocaleString()} tint="success" subtitle="Retained" />
        <MetricCard title="Test Positive" value={testPos.toLocaleString()} tint="destructive" subtitle="Churned" />
        <MetricCard title="Test Negative" value={testNeg.toLocaleString()} tint="success" subtitle="Retained" />
      </div>

      <div className="glass-card p-5 border-l-2 border-l-warning">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">How the sets are used:</strong> the model and the
          threshold are chosen on out-of-fold predictions over the training rows only. The test rows
          are scored afterwards. The pipeline does not report scaler or validation-split details, so
          none are shown.
        </p>
      </div>
    </div>
  );
}
