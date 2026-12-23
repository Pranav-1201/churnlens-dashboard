import type { ReactNode } from "react";

import type { PipelineResults } from "@/services/api";
import { usePipelineStore } from "@/stores/pipelineStore";

/** Shows its content once the results have arrived, and says so when they are late or missing. */
export function WithResults({ children }: { children: (results: PipelineResults) => ReactNode }) {
  const results = usePipelineStore((s) => s.results);
  const error = usePipelineStore((s) => s.snapshotError);
  const load = usePipelineStore((s) => s.loadSnapshot);

  if (results) return <>{children(results)}</>;
  if (error) {
    return (
      <div role="alert" className="max-w-prose border-t py-10">
        <h2 className="text-xl">The results did not load</h2>
        <p className="mt-2 text-muted-foreground">
          The page is working, but the file with the results could not be fetched. Check your connection and try again.
        </p>
        <button type="button" className="button mt-5" onClick={() => void load()}>Try again</button>
      </div>
    );
  }
  return (
    <div role="status" className="border-t py-10 text-muted-foreground">
      <p>Loading the results</p>
      <div className="mt-6 h-56 rounded bg-muted" />
    </div>
  );
}
