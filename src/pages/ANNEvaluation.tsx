/**
 * ANNEvaluation.tsx
 *
 * Shows only what was actually recorded for the ANN: the seeded training run exported to
 * src/data/ann_history.json by backend/export_ann_history.py. That run recorded a test
 * ROC-AUC and its loss history. It did not record a confusion matrix, a profit, an accuracy
 * or ROC points, so none of those are shown (earlier versions drew a formula ROC curve and
 * printed a cost that matched neither cost basis; see AUDIT / roadmap findings N2).
 *
 * The comparison is like for like: the ANN's test ROC-AUC against the pipeline's test
 * ROC-AUC (final_evaluation, the selected model only).
 */

import { MetricCard } from "@/components/DashboardCards";
import { usePipelineResults } from "@/hooks/usePipelineResults";
import annHistory from "@/data/ann_history.json";

export default function ANNEvaluation() {
  const { results } = usePipelineResults();

  const bestModel = results?.models.find((m) => m.status === "Selected");
  const testAuc = results?.final_evaluation?.test_roc_auc;
  const diff = testAuc !== undefined ? annHistory.test_auc - testAuc : null;
  const insideSpread = diff !== null && bestModel ? Math.abs(diff) <= bestModel.cv_std : null;
  const recordedOn = annHistory.generated_at.slice(0, 10);

  return (
    <div className="space-y-6">

      <div className="rounded-lg px-4 py-3 text-sm bg-muted/40 text-muted-foreground">
        One seeded training run (seed {annHistory.seed}), recorded on {recordedOn} by
        {" "}<code>backend/export_ann_history.py</code>. Only values from that run are shown.
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard title="Test ROC-AUC" value={annHistory.test_auc.toFixed(4)} tint="primary" />
        <MetricCard title="Best validation loss" value={annHistory.best_val_loss.toFixed(4)} tint="primary" />
        <MetricCard
          title="Early stop"
          value={`Epoch ${annHistory.early_stop_epoch}`}
          tint="primary"
          subtitle={`patience ${annHistory.hyperparams.patience} of max ${annHistory.hyperparams.max_epochs} epochs`}
        />
      </div>

      <div className="glass-card p-5 border-l-2 border-l-primary">
        <h3 className="font-semibold text-foreground mb-3">
          ANN vs {bestModel ? bestModel.name : "the selected model"} (test ROC-AUC)
        </h3>
        {bestModel && testAuc !== undefined && diff !== null ? (
          <>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-xs text-muted-foreground">ANN</p>
                <p className="text-lg font-bold text-foreground">{annHistory.test_auc.toFixed(4)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{bestModel.name}</p>
                <p className="text-lg font-bold text-foreground">{testAuc.toFixed(4)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Difference</p>
                <p className="text-lg font-bold text-foreground">
                  {diff >= 0 ? "+" : ""}{diff.toFixed(4)}
                </p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground mt-3">
              {insideSpread
                ? `The gap is smaller than ${bestModel.name}'s fold-to-fold spread (±${bestModel.cv_std.toFixed(4)}), so this single run does not show the ANN to be better or worse.`
                : `The gap is larger than ${bestModel.name}'s fold-to-fold spread (±${bestModel.cv_std.toFixed(4)}).`}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Pipeline results are not loaded, so there is nothing to compare against.</p>
        )}
      </div>

      <div className="glass-card p-5 border-l-2 border-l-warning">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Not recorded:</strong> this run did not save a
          confusion matrix, a profit figure, an accuracy or ROC curve points for the ANN, so none
          are shown. The ANN is not part of the deployed pipeline, which is a scikit-learn pipeline
          without PyTorch.
        </p>
      </div>

    </div>
  );
}
