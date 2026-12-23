/**
 * useThresholdCurve.ts - the single source of cost-vs-threshold data.
 *
 * The curve is exact confusion-matrix arithmetic over the selected model's out-of-fold
 * validation predictions. Those predictions ship with the results, so the browser
 * recomputes the curve for the Settings page's FN/FP costs without waiting for the API
 * (DEC-011). src/lib/costCurve.test.ts proves it equals the Python function.
 *
 * If a result has no predictions, the API is asked instead. There is deliberately no
 * fallback that synthesises a curve: a wrong chart is worse than no chart (AUDIT.md 4.B).
 */

import { useEffect, useMemo, useState } from "react";

import { cheapest, costThresholdCurve, isValidCost } from "../lib/costCurve";
import { getThresholdCurve, type ThresholdCurveResponse } from "../services/api";
import { usePipelineStore } from "../stores/pipelineStore";

interface UseThresholdCurveReturn {
  data: ThresholdCurveResponse | null;
  loading: boolean;
  error: string | null;
}

export function useThresholdCurve(): UseThresholdCurveReturn {
  const { results, phase, fnCost, fpCost } = usePipelineStore();

  const [remote, setRemote] = useState<ThresholdCurveResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = phase === "complete" && results !== null;
  const oof = ready ? results.validation_oof : undefined;
  const costsValid = isValidCost(fnCost) && isValidCost(fpCost);

  const local = useMemo<ThresholdCurveResponse | null>(() => {
    if (!results || !oof || !costsValid) return null;
    const curve = costThresholdCurve(oof, fnCost, fpCost);
    return {
      source: "validation_oof",
      model: oof.model ?? results.best_model,
      cost_fn: fnCost,
      cost_fp: fpCost,
      curve,
      optimal: cheapest(curve),
      locked_threshold: results.best_threshold,
      note: oof.note,
    };
  }, [results, oof, costsValid, fnCost, fpCost]);

  const needsApi = ready && !oof;

  useEffect(() => {
    setRemote(null);
    setError(null);
    if (!needsApi) return;

    let cancelled = false;
    setLoading(true);
    getThresholdCurve(fnCost, fpCost)
      .then((curve) => { if (!cancelled) setRemote(curve); })
      .catch((e) => {
        if (!cancelled) setError(`Could not reach the backend to compute the cost curve (${String(e)}).`);
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => {
      cancelled = true;
      setLoading(false);
    };
  }, [needsApi, fnCost, fpCost]);

  if (oof) {
    return {
      data: local,
      loading: false,
      error: costsValid ? null : "Both costs must be greater than zero and at most 1,000,000,000. Change them in Settings.",
    };
  }
  return { data: remote, loading, error };
}
