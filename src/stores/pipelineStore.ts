/**
 * pipelineStore.ts - the results every page reads: the committed snapshot, or a local run.
 * What a visitor enters is not here; it lives in the address (hooks/useScenario.ts).
 */

import { create } from "zustand";
// The committed results of the run that matches the deployed model. Vite emits it as a
// hashed static asset, so every page can load from the CDN with no backend running (and
// the API may be asleep on a free tier). One source of truth: the file the API also loads.
import snapshotUrl from "../../models/results_snapshot.json?url";
import {
  startPipeline,
  startPipelineDemo,
  getPipelineStatus,
  getPipelineResults,
  type JobStatus,
  type PipelineResults,
} from "../services/api";

// ============================================
// TYPES
// ============================================

export type PipelinePhase =
  | "idle"
  | "uploading"
  | "running"
  | "complete"
  | "failed";

export interface PipelineState {
  phase: PipelinePhase;
  jobId: string | null;
  progress: number;
  currentStep: string;
  logs: JobStatus["logs"];
  error: string | null;
  results: PipelineResults | null;
  /** Where `results` came from: the committed snapshot, or a run started in this session. */
  resultsSource: "snapshot" | "run" | null;
  /** Set when the snapshot could not be loaded, so the UI can say why it is empty. */
  snapshotError: string | null;

  runWithFile: (file: File) => Promise<void>;
  runDemo: () => Promise<void>;
  /** Load the committed results so pages render without running the pipeline. */
  loadSnapshot: () => Promise<void>;
}

// ============================================
// POLLING INTERVAL
// ============================================

const POLL_INTERVAL = 2000;

// ============================================
// RESULTS HELPERS
// ============================================

/** Mirror where the results came from onto <html data-results>, so tests and debugging
 *  can see that results arrived without reaching into the store. */
function markResults(source: "snapshot" | "run") {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.results = source;
}

// ============================================
// STORE
// ============================================

export const usePipelineStore = create<PipelineState>((set, get) => ({
  phase: "idle",
  jobId: null,
  progress: 0,
  currentStep: "",
  logs: [],
  error: null,
  // While the pages are written at build time (scripts/prerender.mjs), the results come from there.
  results: import.meta.env.SSR
    ? ((globalThis as { __CHURNLENS_RESULTS__?: PipelineResults }).__CHURNLENS_RESULTS__ ?? null)
    : null,
  resultsSource: null,
  snapshotError: null,

  loadSnapshot: async () => {
    // A run started by the visitor (or already finished) outranks the committed snapshot.
    const { phase, resultsSource } = get();
    if (resultsSource === "run" || phase === "uploading" || phase === "running") return;

    set({ snapshotError: null });
    try {
      const res = await fetch(snapshotUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const results = (await res.json()) as PipelineResults;

      // The visitor may have started a run while the file was downloading.
      const now = get();
      if (now.resultsSource === "run" || now.phase === "uploading" || now.phase === "running") return;

      markResults("snapshot");
      set({
        phase: "complete",
        resultsSource: "snapshot",
        snapshotError: null,
        currentStep: "Complete",
        results,
      });
    } catch (e) {
      set({ snapshotError: `Could not load the saved results: ${String(e)}` });
    }
  },

  runWithFile: async (file: File) => {
    // The current results stay on the other pages until this run has its own.
    set({ phase: "uploading", error: null, progress: 0 });

    try {
      const { job_id } = await startPipeline(file);

      set({
        jobId: job_id,
        phase: "running",
        currentStep: "Queued",
      });

      _startPolling(job_id, set, get);
    } catch (e) {
      set({ phase: "failed", error: String(e) });
    }
  },

  runDemo: async () => {
    // The current results stay on the other pages until this run has its own.
    set({ phase: "uploading", error: null, progress: 0 });

    try {
      const { job_id } = await startPipelineDemo();

      set({
        jobId: job_id,
        phase: "running",
        currentStep: "Queued",
      });

      _startPolling(job_id, set, get);
    } catch (e) {
      set({ phase: "failed", error: String(e) });
    }
  },
}));

// Dev-only: expose the store for debugging and manual QA in the browser console.
// Gated by import.meta.env.DEV so it is stripped from production builds.
if (import.meta.env.DEV && typeof window !== "undefined") {
  (window as unknown as { __pipelineStore?: typeof usePipelineStore }).__pipelineStore =
    usePipelineStore;
}

// ============================================
// POLLING LOGIC
// ============================================

function _startPolling(
  jobId: string,
  set: (partial: Partial<PipelineState>) => void,
  get: () => PipelineState
) {
  const timer = setInterval(async () => {
    if (get().jobId !== jobId) {
      clearInterval(timer);
      return;
    }

    try {
      const status = await getPipelineStatus(jobId);

      set({
        progress: status.progress,
        currentStep: status.current_step,
        logs: status.logs,
      });

      if (status.status === "complete") {
        clearInterval(timer);

        set({
          progress: 100,
          currentStep: "Fetching results...",
        });

        const results = await getPipelineResults(jobId);

        markResults("run");
        set({
          phase: "complete",
          resultsSource: "run",
          currentStep: "Complete",
          results,
        });
      }

      if (status.status === "failed") {
        clearInterval(timer);
        set({
          phase: "failed",
          error: status.error ?? "Pipeline failed",
        });
      }
    } catch (e) {
      console.warn("Polling error:", e);
    }
  }, POLL_INTERVAL);
}
