# ChurnLens — Execution flow (how a request actually travels)

Last verified against the code: 2026-12-23 (branch `phase-4/switch`). Use this to find which files a change touches.

## 1. `POST /predict` (the hot path, ~70 ms warm)

```
client JSON
  -> main.py:predict()                       validates with schemas.CustomerInput (422 on bad enum/range)
  -> inference.predict(request.dict())
       -> artifacts.load_artifact()          first call unpickles models/churn_model.pkl, then cached
       -> pipeline.predict_proba(DataFrame)  Pipeline: engineer_features -> one-hot + scale -> LogisticRegression
       -> inference.calibrated(...)          raw score -> probability, with the artifact's own calibration
       -> risk_level(prob, threshold)        bands derived from the locked threshold
       -> get_shap_values(...)               exact linear SHAP in log-odds, added up per original feature; None (never fake) on failure
  <- PredictionResponse {probability, prediction, risk_level, threshold_used, shap_values}
```

Note: `probability` is calibrated. The SHAP values explain the score before calibration.

## 2. `POST /run-pipeline` (training job, minutes and GBs of RAM)

```
main.py:run_pipeline_endpoint  (X-API-Key checked by auth.require_api_key when CHURNLENS_API_KEY is set)
  -> read CSV (demo file from config.yaml or upload) -> schemas.validate_training_frame (422)
  -> jobs.create_job() -> BackgroundTasks -> main._run_pipeline_job(job_id, df)
       -> pipeline.run_pipeline(df, progress_callback)
            data.compute_eda_summary -> data.clean_data
            train_test_split (stratified) -> costs.derive_costs (training rows) -> StratifiedKFold OOF per model (modeling.validate_model)
            modeling.select_model (DEC-022) -> break-even threshold -> evaluate test set ONCE -> SHAP -> results dict
       -> _last_results = results ; models/last_run.json written ; jobs.mark_complete
client polls GET /pipeline-status/{job_id}, then GET /results/{job_id}
```

## 3. Read path of the API

`/metrics`, `/eda`, `/shap/{i}`, `/shap-global` all read `_last_results` (module-level dict in `main.py`, loaded at import from `models/last_run.json` if its format is current, else from `models/results_snapshot.json`). With no previous run they return 404/204. The website does not use these endpoints; it loads the snapshot itself (section 5).

No page waits for the API: `useScenario` calls `src/lib/scenario.ts`, which computes every decision in the browser with `src/lib/decision.ts` from the predictions in the loaded results. A change to `decision.py` therefore also touches `decision.ts` and `tests/fixtures/decision_parity.json` (run `python backend/export_decision_parity.py`, also after every retrain).

## 4. Offline training

`python backend/train.py` -> `pipeline.run_pipeline(..., artifact_path=...)` -> `artifacts.save_artifact` writes `models/churn_model.pkl` with metadata (`model_name`, `threshold`, `feature_names`, `trained_at`, `git_commit`, `sklearn_version`, `cost_fn`, `cost_fp`, `save_rate`, `calibration`, `final_evaluation`).

## 5. Frontend data flow

`src/services/api.ts` (base URL from `VITE_API_URL` / `VITE_API_BASE_URL`, default `http://localhost:8000`) -> `src/stores/pipelineStore.ts` (run state, results) -> `WithResults` (loading and missing states) -> pages. Scoring one customer goes through `src/services/score.ts`. There is no auth header handling in the frontend yet.

Where `results` comes from (DEC-015): at start `src/main.tsx` (or `App`, when the page arrived empty) calls `loadSnapshot()`, which fetches `models/results_snapshot.json` as a static asset (Vite `?url`) and fills the store, so no page waits for a pipeline run or for the API. A run started in the browser (`runDemo`, `runWithFile`) replaces it. `<html data-results="snapshot|run">` shows which. Builds with `VITE_READ_ONLY=true` hide the run and upload controls. Route errors are caught by `RouteErrorBoundary` in `Shell`. The production-mode end-to-end tests are `e2e/production.spec.ts` and `e2e/layout.spec.ts` (`npm run test:e2e`, CI job `e2e`).

## Where bugs tend to live (gaps between files)

- `features.py` <-> pickled artifact: module/function rename silently breaks loading.
- `pipeline.py` results dict <-> `src/types/api.ts` <-> pages: a renamed key becomes an empty chart.
- `config.yaml` costs <-> README and website numbers: both must be regenerated when costs change.
