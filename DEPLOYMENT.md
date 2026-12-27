# ChurnLens — Deployment (Phase 6)

Companion to `README.md` (what the project is) and `HANDOFF.md` (session
history). This covers containerization, serving constraints, and
observability added in Phase 6.

---

## 1. Architecture

```
+------------------+      HTTP (JSON)      +------------------------+
|  Frontend        | ---------------------> |  Backend               |
|  React/Vite/     | <---------------------- |  FastAPI (uvicorn)     |
|  static, served  |                        |  churn_intel package   |
|  by Caddy (SPA)  |                        |  1 worker, in-process  |
+------------------+                        |  job tracker           |
                                             +-----------+------------+
                                                         | pickle
                                                         v
                                             models/churn_model.pkl
                                             (sklearn Pipeline + threshold
                                              + metadata, from train.py)
```

The notebook (notebooks/Cuatomer_Churn_Model.ipynb) is exploratory only
(marked as such in its first cell, Phase 6.4) -- it is not run in
production and is not guaranteed to match the deployed artifact.

---

## 2. Running with Docker

Both services, from the repo root:

    docker compose up --build

Backend: http://localhost:8000 (docs at /docs). Frontend: http://localhost:8080

Or individually:

    docker build -f backend/Dockerfile --build-arg GIT_SHA=$(git rev-parse --short HEAD) -t churnlens-backend .
    docker run -p 8000:8000 -e CHURNLENS_API_KEY=change-me churnlens-backend

    docker build -f Dockerfile.frontend --build-arg VITE_API_BASE_URL=https://api.example.com -t churnlens-frontend .
    docker run -p 8080:80 churnlens-frontend

**No Docker was available on the machine this was built on** -- the images
were written by hand against the pinned requirements.txt and verified via
a new CI job (.github/workflows/ci.yml, "docker" job: builds both images,
smoke-tests /health and asserts app_git_commit was actually baked in,
smoke-tests the frontend's static serving). That CI run is the first real
build+boot evidence for these images -- check its status before trusting
them in a real deploy.

VITE_API_BASE_URL is a Vite build-time env var (baked into the JS bundle
via import.meta.env -- see src/services/api.ts), so it's a Docker build
ARG, not a runtime one: rebuild the frontend image per environment, don't
just re-run it with a different -e.

---

## 3. Serving decisions (Phase 6.2)

**Single worker, by design.** backend/Dockerfile's CMD pins --workers 1.
Two pieces of state are in-process/single-file and are NOT safe to split
across multiple workers or replicas without real work:

- churn_intel.jobs -- the /run-pipeline job tracker is an in-memory dict.
  A second worker (or a restart mid-run) loses visibility into jobs the
  other process created.
- models/last_run.json -- the warm-start file main.py reads/writes is a
  single file with no locking beyond a threading.Lock (which only
  protects against races within one process).

Scaling this beyond one process needs a real job queue (Redis/Celery,
Postgres-backed job table, etc.) and moving last_run.json into shared
storage -- out of scope for this phase; noted here so it isn't scaled
naively later.

**API-key auth.** CHURNLENS_API_KEY env var, unset by default (open --
convenient for local dev and the existing test suite, which never sets
it). Set it in any deployment reachable outside localhost; main.py logs a
warning at startup if it's missing. When set, /run-pipeline and /upload
require a matching X-API-Key header or return 401 (see
backend/churn_intel/auth.py, tests/test_auth.py). /predict, /health, and
the read-only chart endpoints are intentionally left open -- they don't
mutate state or cost meaningful compute per call.

**CatBoost background-thread deadlock -- re-tested on Linux, did not
reproduce.** backend/seed_demo_run.py's docstring records that CatBoost
hangs when trained inside FastAPI's background-task thread on the Windows
dev machine, which is why that script skips it. This phase added
backend/diagnostics/catboost_thread_check.py, which reproduces the real
dispatch path (an actual FastAPI app, BackgroundTasks, 6 sequential
CatBoostClassifier.fit() calls matching oof_probabilities' 5-fold-OOF +
final-fit pattern) with a faulthandler watchdog so a hang would produce
thread dumps instead of a silent timeout.

It did not hang on the Windows dev machine either (contradicting the
plain reading of the original observation), and PR #3's CI run confirms
the same on the actual deploy target -- the `catboost-thread-check` job
on `ubuntu-latest` (run 36028099260, 2026-09-24):

    OK: 6 sequential CatBoost.fit() calls (5-fold OOF + final) inside a
    FastAPI background task completed in 0.2s -- no deadlock on this
    platform (python=3.11.16, platform=linux).

This is real evidence for the specific repro pattern above (synthetic
300-row dataset, no concurrent requests, catboost==1.2.10), not proof the
original observation was wrong -- it may have needed the real Telco
dataset's size/shape, concurrent load, or a different CatBoost version.
If a deadlock does surface under real production load, the documented
fallback is running CatBoost training in a subprocess instead of a
thread.

---

## 4. Observability (Phase 6.3)

- Request logging: every request logs "METHOD path -> status (Nms)" (see
  the log_requests middleware in main.py).
- GET /health now reports, in addition to the existing
  status/sklearn_version/python/feature_count/model_name:
  - app_git_commit -- the commit the running image was built from
    (GIT_SHA build arg; "unknown" for a bare "uvicorn main:app" dev run
    without it set).
  - artifact_git_commit, artifact_trained_at -- from the loaded artifact's
    metadata (already produced by train.py).
  - artifact_age_seconds -- computed from artifact_trained_at; null if no
    artifact is loaded or trained_at is missing/unparseable.

---

## 5. Still open (not done in this phase)

- Docker build/boot: **verified in CI** (PR #3, run 36028099260, `docker`
  job, 1m34s — both images build, `/health` responds with a real
  `app_git_commit`, frontend serves its static build). Still no
  verification from a machine that can run Docker *directly* (none
  available this session) — re-verify there when one is available; a CI
  pass is real evidence but not identical to a local run.
- The CatBoost Linux question: **resolved for the tested repro pattern**
  (see section 3) — did not deadlock. Not proven equivalent to the real
  Telco dataset under production load.
- Multi-worker/multi-replica serving (see section 3) -- needs a real job
  queue.
- TLS/reverse proxy, secrets management for CHURNLENS_API_KEY, and actual
  hosting target (not decided here -- infra-specific).

---

## 6. Environment variables and dependency advisories (CI foundation)

Every environment variable the code reads (checked in source 2026-09-29):

| Variable | Read by | Meaning |
|---|---|---|
| `CHURNLENS_API_KEY` | `backend/churn_intel/auth.py`, `backend/main.py` | Shared secret for `/run-pipeline` and `/upload` (header `X-API-Key`). Unset = open. |
| `GIT_SHA` | `backend/main.py` | Commit baked into the image; reported by `/health` as `app_git_commit`. |
| `RENDER_GIT_COMMIT` | `backend/churn_intel/settings.py` | Set by Render. Reported by `/health` when `GIT_SHA` was not passed to the build. |
| `CHURN_CONFIG` | `backend/churn_intel/config.py` | Optional path to an alternative `backend/config.yaml`. |
| `CHURNLENS_ENV` | `backend/churn_intel/settings.py` | `production` turns on safe defaults: read-only mode, `/docs` and `/openapi.json` hidden, and the API key is mandatory if writes are re-enabled. |
| `CHURNLENS_READ_ONLY` | `backend/churn_intel/settings.py` | `1`/`0`. When on, `/run-pipeline` and `/upload` answer 403. Unset: on exactly when `CHURNLENS_ENV=production`. |
| `CORS_ORIGINS` | `backend/churn_intel/settings.py` | Comma-separated browser origins allowed to call the API (the deployed frontend's origin). `*` is refused at startup. Default: the local dev and docker-compose frontends. |
| `CHURNLENS_MAX_UPLOAD_BYTES` | `backend/churn_intel/settings.py` | Cap for uploaded CSVs; over it answers 413. Default 10,000,000. |
| `CHURNLENS_RATE_LIMIT_PER_MINUTE` | `backend/churn_intel/settings.py` | Requests allowed per client per minute; over it answers 429. `0` = off. Default 120 in production, off otherwise. `/livez` and `/health` are never limited. |
| `CHURNLENS_TRUSTED_PROXIES` | `backend/churn_intel/settings.py` | Number of the host's proxies that append to `X-Forwarded-For`. Default 0. **Set it on any host with a proxy**, or all visitors share one allowance; set too high, callers can forge their address. On Render it is 3 (measured, `docs/LAUNCH.md`). |
| `VITE_API_BASE_URL` | `src/services/api.ts` | API base URL, baked into the frontend bundle at build time (default `http://localhost:8000`). |
| `VITE_API_URL` | `src/services/api.ts` | Alias read before `VITE_API_BASE_URL`; normally unset. |

There is no `.env.example` file yet: the tool that wrote this was blocked from creating one. Copy the table into a `.env` (git-ignored) as needed.

**Public address.** Build the website with `--build-arg SITE_URL=https://<your site>` (or the environment variable `SITE_URL` for `npm run build`) to add canonical links and `sitemap.xml`. On a host other than the Caddy image, check that `/decide` answers with `decide.html` and that an unknown address answers with `404.html` (DEC-025).

**Production mode (Phase B).** Set `CHURNLENS_ENV=production` and `CORS_ORIGINS=https://<your frontend origin>`. The API then serves only: `/predict`, `/health` (503 when the model artifact cannot load, so monitors see a broken model), `/livez`, and the chart endpoints, which read `models/results_snapshot.json`. That snapshot is a committed copy of a full pipeline run; its final evaluation matches the deployed artifact exactly (model, threshold, test costs, ROC-AUC and confusion matrix were compared on 2026-09-29). A newer `models/last_run.json`, if present, takes precedence; a read-only deployment never writes it. Regenerate the snapshot after every retrain (run the pipeline, then copy `models/last_run.json` to `models/results_snapshot.json`) or the dashboard will describe the old model.

CI now also runs a `frontend` job (lint of `src`, type check with a compiled-file count, unit tests, production build) and an informational `audit` job. On 2026-09-29 `npm audit` reported 21 advisories (1 critical in `vitest`, 10 high, including the runtime dependency `axios`); most have a fix available. `pip-audit -r requirements.txt` (CI run on the same day) found 74 known vulnerabilities in 8 packages: pillow 12.1.1 (35), starlette 0.37.2 (14), python-multipart 0.0.9 (14), ujson (4), python-dotenv (2), idna (2), anyio (2), click (1). Fixing them means upgrading FastAPI and its dependencies, which can change pydantic and the pickled artifact's environment, so it is a separate dependency-refresh PR with a full test run. Until then the audit job stays informational. Update 2026-12-27: that refresh is done (PR #28 and #45). `npm audit` reports 0, `pip-audit` 2 (lightgbm 4.6.0 and pillow 13.0.0, no fix listed), so the job is still red and still informational. Dependabot is configured (`.github/dependabot.yml`) but ignores the scikit-learn, catboost, xgboost, lightgbm, numpy and pandas pins, because `models/churn_model.pkl` was trained with them.
