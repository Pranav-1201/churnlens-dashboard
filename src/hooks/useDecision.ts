/**
 * useDecision.ts - the single source of profit figures for the values set in the interface.
 *
 * Everything is exact arithmetic over the selected model's calibrated out-of-fold
 * predictions, which ship with the results, so nothing here waits for the API (DEC-011).
 * src/lib/decision.test.ts proves it equals the Python functions. A result without
 * predictions gives an error: a wrong chart is worse than no chart (AUDIT.md 4.B).
 */
import { useMemo } from "react";

import {
  bestPoint,
  breakEven,
  contactEverybody,
  economicsProblem,
  profitCurve,
  saveRateSweep,
  thresholdFor,
  type Economics,
  type ProfitPoint,
  type SweepPoint,
} from "../lib/decision";
import { usePipelineStore } from "../stores/pipelineStore";

export interface DecisionView {
  model: string;
  economics: Economics;
  curve: ProfitPoint[];
  breakEven: number;
  /** The break-even threshold on the grid, and what it does to the validation customers. */
  chosen: ProfitPoint;
  /** The threshold with the highest measured profit, or null when nobody is worth contacting. */
  best: ProfitPoint | null;
  everybody: number;
  sweep: SweepPoint[];
  /** The threshold the live model uses, whatever the visitor has entered. */
  deployedThreshold: number;
  /** True while the values are the ones the results were produced with. */
  asShipped: boolean;
}

export function useDecision(): { data: DecisionView | null; error: string | null } {
  const { results, phase, customerValue, offerCost, saveRate } = usePipelineStore();
  const oof = phase === "complete" ? results?.validation_oof : undefined;

  // Independent of the success rate, so moving that slider does not recompute it.
  const sweep = useMemo(
    () =>
      oof && !economicsProblem({ value: customerValue, offerCost, saveRate: 1 })
        ? saveRateSweep(oof, customerValue, offerCost)
        : [],
    [oof, customerValue, offerCost],
  );

  return useMemo(() => {
    if (phase !== "complete" || !results) return { data: null, error: null };
    if (!oof) return { data: null, error: "These results do not include the validation predictions." };
    const economics = { value: customerValue, offerCost, saveRate };
    const problem = economicsProblem(economics);
    if (problem) return { data: null, error: `${problem} Change it in Settings.` };

    const curve = profitCurve(oof, economics);
    return {
      data: {
        model: oof.model ?? results.best_model,
        economics,
        curve,
        breakEven: breakEven(economics),
        chosen: profitCurve(oof, economics, [thresholdFor(economics)])[0],
        best: bestPoint(curve),
        everybody: contactEverybody(oof, economics),
        sweep,
        deployedThreshold: results.best_threshold,
        asShipped:
          customerValue === results.cost_fn &&
          offerCost === results.cost_fp &&
          saveRate === results.save_rate,
      },
      error: null,
    };
  }, [phase, results, oof, customerValue, offerCost, saveRate, sweep]);
}
