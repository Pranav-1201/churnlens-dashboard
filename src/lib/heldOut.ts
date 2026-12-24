import type { PipelineResults } from "../services/api";

/** The selected model on the held-out test set, at the threshold it is deployed with. */
export interface HeldOutResult {
  model: string;
  threshold: number;
  /** [[tn, fp], [fn, tp]] */
  matrix: number[][];
  rows: number;
  profit: number;
  profitContactingEverybody: number;
  rocAuc: number;
  recall: number;
  precision: number;
  /** Share of all test customers the model would contact. */
  flagged: number;
  accuracy: number;
}

/**
 * Exact arithmetic on the pipeline's recorded test confusion matrix. Returns null when the
 * results carry no final evaluation, so callers say "not available" instead of guessing.
 */
export function heldOutResult(results: PipelineResults | null | undefined): HeldOutResult | null {
  const ev = results?.final_evaluation;
  if (!ev) return null;
  const [[tn, fp], [fn, tp]] = ev.test_confusion_matrix_at_threshold;
  const rows = tn + fp + fn + tp;
  if (rows === 0) return null;
  return {
    model: ev.model,
    threshold: ev.threshold,
    matrix: ev.test_confusion_matrix_at_threshold,
    rows,
    profit: ev.test_profit_at_threshold,
    profitContactingEverybody: ev.test_profit_contact_everybody,
    rocAuc: ev.test_roc_auc,
    recall: tp + fn > 0 ? tp / (tp + fn) : 0,
    precision: tp + fp > 0 ? tp / (tp + fp) : 0,
    flagged: (tp + fp) / rows,
    accuracy: (tp + tn) / rows,
  };
}
