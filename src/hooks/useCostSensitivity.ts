/**
 * useCostSensitivity.ts - how the cheapest threshold moves as the FN/FP cost ratio changes.
 *
 * The FP cost comes from the Settings store and the ratio is swept. Each point is computed in
 * the browser from the shipped out-of-fold predictions (DEC-011, see useThresholdCurve.ts).
 * If a result has no predictions, the API is asked; on failure this reports an error and
 * never invents a curve.
 */

import { useEffect, useMemo, useState } from "react";

import { costSensitivityCurve, isValidCost } from "../lib/costCurve";
import { getCostSensitivity, type CostSensitivityResponse } from "../services/api";
import { usePipelineStore } from "../stores/pipelineStore";

interface UseCostSensitivityReturn {
  data: CostSensitivityResponse | null;
  loading: boolean;
  error: string | null;
}

export function useCostSensitivity(): UseCostSensitivityReturn {
  const { results, phase, fpCost } = usePipelineStore();

  const [remote, setRemote] = useState<CostSensitivityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = phase === "complete" && results !== null;
  const oof = ready ? results.validation_oof : undefined;

  const local = useMemo<CostSensitivityResponse | null>(() => {
    if (!results || !oof || !isValidCost(fpCost)) return null;
    return {
      source: "validation_oof",
      model: oof.model ?? results.best_model,
      cost_fp: fpCost,
      points: costSensitivityCurve(oof, fpCost),
      cost_derivation: results.cost_derivation,
    };
  }, [results, oof, fpCost]);

  const needsApi = ready && !oof;

  useEffect(() => {
    setRemote(null);
    setError(null);
    if (!needsApi) return;

    let cancelled = false;
    setLoading(true);
    getCostSensitivity(fpCost)
      .then((d) => { if (!cancelled) setRemote(d); })
      .catch((e) => { if (!cancelled) setError(String(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => {
      cancelled = true;
      setLoading(false);
    };
  }, [needsApi, fpCost]);

  if (oof) {
    return {
      data: local,
      loading: false,
      error: local ? null : "The false-positive cost must be greater than zero and at most 1,000,000,000.",
    };
  }
  return { data: remote, loading, error };
}
