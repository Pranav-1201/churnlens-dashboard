import type { ModelMetric } from "../types/api";

/** Best first by the figure the models are ranked on (DEC-022). */
export const byLogLoss = (models: ModelMetric[]) =>
  [...models].sort((a, b) => a.log_loss_mean - b.log_loss_mean);
