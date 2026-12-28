# ChurnLens — Architecture (the map, not the detail)

Last verified against the code: 2026-12-28 (branch `final-pass`). If you change a module boundary, update this file in the same PR.

## Shape of the system

```
Browser (React SPA, Vite build)            FastAPI backend (one process)             Files on disk
-------------------------------            -----------------------------             -------------
src/pages/*  (pages, lazy-loaded)   -->  backend/main.py  (HTTP surface)           models/churn_model.pkl   (deployed artifact)
src/services/{api,score}.ts (fetch)        backend/churn_intel/  (domain package)     models/last_run.json     (warm start; gitignored)
src/stores/pipelineStore.ts (zustand)                                                 data/telco_churn.csv     (demo dataset)
src/hooks/useScenario.ts (address)                                                    backend/config.yaml      (costs, splits, paths)
```

Two very different workloads share one process:

| Workload | Endpoints | Cost per call | State |
|---|---|---|---|
| **Serve** | `/predict`, `/health`, chart/read endpoints (`/metrics`, `/shap*`, `/eda`) | tens of ms, ~240 MB resident | reads the pickled artifact and the last pipeline result |
| **Train** | `/run-pipeline` (+ `/pipeline-status`, `/results`), `backend/train.py` | minutes, several GB RAM | in-memory job tracker, writes `models/last_run.json` |

## Backend package `backend/churn_intel/`

| Module | Responsibility |
|---|---|
| `config.py` | Loads `backend/config.yaml` at import; hard-fails on a missing/invalid key (`ConfigError`). |
| `data.py` | `clean_data`, `compute_eda_summary`. |
| `features.py` | The ONE raw-row-to-features path: `engineer_features`, pipeline builders, `risk_level`. The artifact pickles a reference to `churn_intel.features.engineer_features`. |
| `modeling.py` | Out-of-fold (OOF) validation, the model zoo, the selection rule, SHAP helpers. |
| `costs.py` | Derives the customer value and the offer cost from the training rows. |
| `calibration.py` | Logistic calibration of scores into probabilities, and the reliability check. |
| `decision.py` | Expected profit, break-even threshold, baselines, bootstrap ranges. |
| `pipeline.py` | `run_pipeline()` orchestration: OOF selection on the training split, then the locked choice on the test set. |
| `artifacts.py` | Save/load/cache the pickled artifact `{pipeline, threshold, metadata}`. |
| `inference.py` | Single-customer prediction and SHAP over the loaded artifact. |
| `schemas.py` | `CustomerInput` (Literal-typed enums), `validate_training_frame`. |
| `jobs.py` | In-memory job tracker (max 50 jobs). |
| `auth.py` | Optional `X-API-Key` dependency (`CHURNLENS_API_KEY`); refuses training and uploads on a read-only deployment. |
| `settings.py` | Reads the environment variables listed in `DEPLOYMENT.md`, section 6. |
| `guard.py` | Request limit, body size cap and safety headers (DEC-020). |
| `own_data.py` | Stage 2: reads, checks and trains on any company's file. Runs in the visitor's browser (DEC-029). |

Other backend scripts: `train.py` (produces the artifact), `seed_demo_run.py` (warm-start seeding, fast models only), `export_ann_history.py` (the only `torch` importer), `export_decision_parity.py` (reference values for the browser), `diagnostics/catboost_thread_check.py`.

## Frontend

Seven pages (DEC-024, DEC-030): `Home`, `Decide`, `YourData` (trains in the visitor's browser, `src/lib/ownData.ts` and `public/own-data-worker.js`; the worker also writes the contact list, so the page never reads a customer), `Customer`, `Evidence`, `Method` ("Data and method") and `About`, inside `src/layouts/Shell.tsx`. `Privacy` is linked from the footer. `Run` exists only in builds that are not read-only.

The build writes each public page as HTML (`src/entry-server.tsx`, `scripts/prerender.mjs`, DEC-025); `src/main.tsx` takes over once the results are loaded. A new public page goes into `LAZY_PAGES` in `src/lib/pages.ts`.

| File | Responsibility |
|---|---|
| `src/lib/decision.ts` | The arithmetic of `decision.py`, checked against it through `tests/fixtures/decision_parity.json`. |
| `src/lib/scenario.ts` | Reads the four inputs, applies the contact limit, picks which profit range to show. |
| `src/hooks/useScenario.ts` | Keeps the inputs in the address, so that a link shows the same answer. |
| `src/services/score.ts` | Scores one customer; waits for a sleeping API and names what went wrong. |
| `src/lib/links.ts` | Where each address of the first interface leads now. |
| `src/components/Figure.tsx` | A chart with its reading in words and its data as a table. |

The look is described in `docs/DESIGN.md`. `src/data/ann_history.json` and the Optuna trials are recorded experiments, and the Evidence page says so.

## Deployment artifacts

`backend/Dockerfile` (python:3.11-slim, non-root, `--workers 1`), `Dockerfile.frontend` (Vite build served by Caddy), `docker-compose.yml`, `.github/workflows/ci.yml` (jobs: `test`, `frontend`, `docker`, `catboost-thread-check`, `e2e`, `audit` (not required), weekly `slow`).

## Invariants worth protecting

1. The model is chosen on OOF predictions over the training split only, and the threshold is the break-even probability. Only the selected model is scored on the test set (`pipeline.py` docstring).
2. Training and inference use the same fitted sklearn `Pipeline` — no second encoding path.
3. No chart or number may be synthesized in the browser; if the backend cannot supply it, the page says so.
4. Single worker: job tracker and `last_run.json` are process-local state.
5. Renaming `churn_intel.features.engineer_features` (or its module) requires retraining the artifact.
