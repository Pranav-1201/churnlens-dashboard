/**
 * score.ts - ask the API for one customer's churn probability.
 *
 * There is deliberately no local fallback: a formula in the browser would be a made-up
 * score shown as a model result. A free API instance sleeps when idle and answers late or
 * with 502/503 while it wakes, so those are tried again until the deadline.
 */
import { apiBaseUrl, type CustomerInput, type PredictionResult } from "./api";

export type ScoreProblem = "unreachable" | "busy" | "invalid" | "failed";

export class ScoreError extends Error {
  constructor(readonly problem: ScoreProblem) {
    super(problem);
  }
}

const WAKING = new Set([502, 503, 504]);

export async function scoreCustomer(
  customer: CustomerInput,
  { signal, deadline = 90_000, pause = 3_000 }: { signal?: AbortSignal; deadline?: number; pause?: number } = {},
): Promise<PredictionResult> {
  const stop = new AbortController();
  const abort = () => stop.abort();
  signal?.addEventListener("abort", abort);
  const timer = setTimeout(abort, deadline);
  try {
    while (!stop.signal.aborted) {
      const res = await fetch(`${apiBaseUrl()}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(customer),
        signal: stop.signal,
      }).catch(() => null);
      if (res?.ok) return (await res.json()) as PredictionResult;
      if (res && !WAKING.has(res.status)) {
        throw new ScoreError(res.status === 429 ? "busy" : res.status === 422 ? "invalid" : "failed");
      }
      if (!stop.signal.aborted) await new Promise((r) => setTimeout(r, pause));
    }
    throw new ScoreError("unreachable");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
