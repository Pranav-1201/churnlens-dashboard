import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { Page } from "@/components/Page";
import { usePipelineStore } from "@/stores/pipelineStore";

/** Train on a file, for local use. A read-only build does not contain this page. */
export default function Run() {
  const { phase, progress, currentStep, error, resultsSource, runDemo, runWithFile } = usePipelineStore();
  const [file, setFile] = useState<File | null>(null);
  const navigate = useNavigate();
  const started = useRef(false);
  const busy = phase === "uploading" || phase === "running";

  useEffect(() => {
    if (started.current && phase === "complete" && resultsSource === "run") navigate("/evidence");
  }, [phase, resultsSource, navigate]);

  const run = (job: () => Promise<void>) => {
    started.current = true;
    void job();
  };

  return (
    <Page title="Run the pipeline" lead="Train every model on a CSV with the Telco columns. This needs the API running locally, several GB of memory and about 15 minutes.">
      <form className="max-w-md space-y-5 border-t py-10" onSubmit={(e) => { e.preventDefault(); if (file) run(() => runWithFile(file)); }}>
        <div>
          <label htmlFor="csv" className="mb-2 block font-medium">CSV file</label>
          <input id="csv" type="file" accept=".csv" className="w-full text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="button" disabled={!file || busy}>Run on this file</button>
          <button type="button" className="button-quiet" disabled={busy} onClick={() => run(runDemo)}>Run on the demo data</button>
        </div>
        {busy && (
          <div role="status">
            <progress className="w-full accent-primary" max={100} value={progress}>{progress}%</progress>
            <p className="mt-1 text-sm">{progress}%: {currentStep || "Sending the file"}</p>
          </div>
        )}
        {phase === "failed" && <p role="alert" className="text-risk">The run failed: {error}</p>}
      </form>
    </Page>
  );
}
