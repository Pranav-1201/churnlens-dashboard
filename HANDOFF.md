# ChurnLens — Session Handoff

Living handoff for a fresh Claude Code session. Last updated 2026-12-23.

> **STATUS (2026-11-17): sections 0 to 8 below predate the September plan's Phases A, B and C and are historical.** Phases A, B and C are merged (PR #5, #14, #15). The current plan is [docs/ROADMAP.md](docs/ROADMAP.md); read the newest entry in section 9 first. The backend suite was 114 passed on 2026-11-15 (not 112); the live constitution is v6.35 (not v6.1); there is a `frontend` CI job, a `LICENSE` and a production mode (`CHURNLENS_ENV=production`).

---

## 0. TL;DR

ChurnLens is a full-stack Telco churn app: **FastAPI backend (`backend/`) + React/Vite/shadcn dashboard (`src/`) + Jupyter notebook (`notebooks/`, exploratory only)**. A multi-phase refactor fixed methodological ML bugs (leakage, fabricated charts, hardcoded costs), did engineering hygiene, and now has a first deployment story.

- Phases 1 and 2 merged via PR #1 (`4856d3bb`). **Phases 3 to 5 merged via PR #2** (`294631b6`, from branch `phase3-restructure`; CI green).
- Phase 3: `churn_intel` package, `config.yaml`, broader tests. Phase 4: CORS fix, no traceback leak, honest 202, pandas 3 warnings, `mockData.ts` deleted. Phase 5: pinned and split requirements, CI, retrained artifact and six flat shims deleted.
- **Phase 6 (this session, branch `phase6-deployment`, commits `3dbba30`/`9146d79`):** backend/frontend Dockerfiles + compose + CI docker-build/smoke-test job; `CHURNLENS_API_KEY` auth on `/run-pipeline`/`/upload`; request-logging middleware; `/health` now reports `app_git_commit`/`artifact_git_commit`/`artifact_trained_at`/`artifact_age_seconds`; a CatBoost-background-thread-deadlock re-test (see section 4a — **not conclusively resolved, read the caveat**); `DEPLOYMENT.md`; notebook marked exploratory. See `DEPLOYMENT.md` for details.
- **Suite: 112 passed, 1 deselected** (local 2026-09-24, Python 3.11.9). PR #3's CI `test` job passes on the head commit; the test count itself was measured locally, not read from the CI log.
- **This machine was reset since the last session** (new Windows install, new user profile) — the venv, node_modules, and Python 3.11 itself were gone and were rebuilt/reinstalled this session; see section 4a.

**Read first:** `CLAUDE.md`, this file, `docs/CONSTRAINTS.md`, `docs/ARCHITECTURE.md`, then `AUDIT.md`, `README.md`, `DEPLOYMENT.md`. Project memory: `churnlens-project-state.md`. The external roadmap file (`E:\Projects and Research papers\...\IMPROVEMENT_PLAN.md`) **no longer exists on this machine** (the `E:` drive is gone post-reset) — Phase 6's scope below was carried forward from this file's own section 4, not re-read from that file.

---

## 1. How to run (do this before asserting anything works)

**Use the venv Python** at `D:\MLProject\venv\Scripts\python.exe` (3.11.9). The system Python (`C:\Python313`) lacks the deps and fails at import/collection.

```bash
# Fast suite (the ~13-min train-the-zoo test is marked slow and deselected by default)
venv/Scripts/python.exe -m pytest -q                        # 112 passed, 1 deselected (as of Phase 6)
venv/Scripts/python.exe -m pytest --cov=churn_intel         # adds per-module coverage
venv/Scripts/python.exe -m pytest -m slow                   # the end-to-end train test only

# Backend API, from backend/. Do not leave it running; a prior session had to kill :8000
cd backend && ../venv/Scripts/python.exe -m uvicorn main:app --reload

# Frontend, repo root: Vite dev server on :5173, talks to :8000
npm run dev
```

- Frontend base URL: `http://localhost:8000` (`.env` `VITE_API_BASE_URL`, `src/services/api.ts`, `src/stores/pipelineStore.ts`).
- The `Pandas4Warning`s are fixed (`"str"` added to the `select_dtypes` include lists); `pytest -q` shows none.

---

## 2. Repo layout

**Backend package `backend/churn_intel/`:** `config` (loads `config.yaml`), `data` (`clean_data`, `compute_eda_summary`), `costs` (cost model and curves), `features` (canonical raw-row to features path), `modeling` (OOF, model zoo, SHAP), `pipeline` (`run_pipeline` orchestration), `artifacts` (pickle save/load/cache), `inference` (single-customer predict), `schemas` (pydantic `CustomerInput`, `validate_training_frame`), `jobs` (in-memory job tracker).

**The flat compat shims are gone** (deleted in `d568ae7d`). Import from `churn_intel` directly. `models/churn_model.pkl` now pickles `churn_intel.features.engineer_features`, so renaming that module or function requires retraining (`python backend/train.py`, about 13 minutes, needs several GB of free RAM).

**Config `backend/config.yaml`:** costs, threshold grid, split sizes, random state, demo CSV path. See section 7 for its hard-fail behaviour.

**API:** `backend/main.py`. **Scripts:** `train.py` (produces the artifact), `seed_demo_run.py` (warm-start seeding, fast models only), `export_ann_history.py` (real ANN loss curve; the only `torch` importer).

**Frontend (`src/`):** `pages/*.tsx`, `hooks/`, `services/api.ts`, `stores/pipelineStore.ts`.

**Tests (`tests/`):** `test_artifacts`, `test_config`, `test_cost_model`, `test_data`, `test_encoding_regression`, `test_jobs`, `test_modeling`, `test_predict_api`, `test_schema_validation`, `test_threshold_curve`, `test_threshold_curve_api`. `conftest.py` puts `backend/` on `sys.path`; `pytest.ini` deselects `slow`.

---

## 3. What is done

- **Phase 1, correctness** (`f939907f`): unified sklearn Pipeline artifact; leakage-free model/threshold selection on out-of-fold predictions; test set evaluated once; `/predict` single-row OHE bug fixed by construction.
- **Phase 2, honest charts/costs** (`f258de11`, `48dad903`, `7cd6a97a`): real `cost_threshold_curve()`; frontend sigmoid fabrication deleted; CLV-derived cost matrix and cost-ratio sensitivity; real ANN loss curve.
- **Phase 3 partial** (`ce586966`): logging, lazy `shap`, `requirements.txt` restored, `CustomerInput` tightened with `Literal` enums plus `validate_training_frame()`.
- **Phase 3 item 1** (`f6cef855`): god-module split into `churn_intel`, compat shims kept then (deleted in Phase 5.3).
- **Phase 3 item 4** (`b27bb388`):
  - `churn_intel/config.py` is now `load_config()` plus constants derived at import. Public names unchanged, so no consumer edits were needed.
  - Covers the cost constants and assumptions, `THRESHOLD_GRID` (as start/stop/step, 99 points), `DEFAULT_COST_RATIOS`, `RANDOM_STATE`, `TEST_SIZE`, `VAL_SIZE`, `N_SPLITS`, `DEMO_CSV_PATH`. The 7 model builders' hyperparameters in `modeling.py` were deliberately left inline (user's scoping choice).
  - Removed the hardcoded `D:/MLProject/data/telco_churn.csv` from `main.py`; the path now resolves relative to `config.yaml`.
  - `export_ann_history.py` had two `0.2` split sizes with different meanings; the train/validation one is its own `val_size` key.
  - Declared `pyyaml==6.0.3`, which had been imported only because the dev venv carried it.
  - `tests/test_config.py`: 15 tests, a genuine red then green (watched `ImportError` before writing the loader).
  - Live-verified 2026-09-16: booted uvicorn with `CHURN_CONFIG` pointing at a temp config holding `default_cost_ratios: [1, 7]`, and `/cost-sensitivity` served `[1.0, 7.0]`; restarted on the shipped file, it served all 12 default ratios.
- **pytest-cov** (`23c0e7b4`): `pytest-cov==7.1.0` declared, `.coverage` gitignored.
- **Phase 3 item 7** (`278a89a5`): `test_jobs`, `test_data`, `test_artifacts`, `test_modeling` added; `test_cost_model` extended. Coverage 53% to 72% (artifacts, costs, data, jobs all 100%; modeling 27% to 52%).
  - **Mutation-proven:** 71 single-bug mutants across config, jobs, data, artifacts, modeling and costs; 0 survivors; all 60 new tests (including item 4's 15) observed failing at least once. Four tests that could not fail against their named bug were found and fixed along the way.
  - **Section 8 caveat retired with evidence:** against the real pre-item-6 `CustomerInput` (from `ce586966^`), the 5 bad-categorical tests and the 422 endpoint test fail; the tenure and charge range tests pass, since those limits predate item 6.

---

## 4. Phase 6 (deployment) — done this session

All four rows from the old plan are done on branch `phase6-deployment` (pushed as PR #3, CI green, awaiting merge — see 4a):

1. **6.1 Containerize:** `backend/Dockerfile` (installs from `requirements.txt`, not the dev file; `--workers 1`; non-root), `.dockerignore`, `Dockerfile.frontend` (Vite build served by Caddy, `VITE_API_BASE_URL` as a build ARG), `docker-compose.yml`. Verified via a new CI `docker` job (build both images, smoke-test `/health` and static serving) — **not yet verified on a machine that can run Docker directly** (none available this session either; see 4a).
2. **6.2 Serving decisions:** documented in `DEPLOYMENT.md` §3 (single worker, why). `CHURNLENS_API_KEY` header auth on `/run-pipeline`/`/upload` (`churn_intel/auth.py`, `tests/test_auth.py`, 8 tests). CatBoost background-thread deadlock re-tested (`backend/diagnostics/catboost_thread_check.py` + new CI `catboost-thread-check` job) — **did not reproduce on Windows or on the Linux CI runner** (PR #3, run `36028099260`, 0.2s, `python=3.11.16, platform=linux`); real evidence for the tested repro pattern, not proof the original observation was wrong under real production load — see `DEPLOYMENT.md` §3.
3. **6.3 Observability:** request-logging middleware; `/health` adds `app_git_commit`, `artifact_git_commit`, `artifact_trained_at`, `artifact_age_seconds` (`tests/test_health.py`, 3 tests).
4. **6.4 Docs:** `DEPLOYMENT.md` (new); `README.md` architecture/deploy section; notebook's first cell now states it's exploratory-only.

**Coverage** (CI, 2026-09-20, pre-Phase-6): TOTAL 73%. Remaining gaps are mostly by design: `pipeline.py` and `modeling.py` (OOF loop, SHAP) are exercised only by the slow end-to-end test; `inference.py` SHAP path. Not re-measured for Phase 6's additions (PR #3's CI ran the suite but coverage was not recorded here).

**Mutation-testing method** (used for the item 7 tests): plant one bug per run into a production module, run only that module's tests, restore the original bytes in a `finally` block, then confirm `git diff backend/` is clean. A new test only counts once it has been watched failing.

## 4a. This session's environment rebuild (2026-09-24)

The user reset this laptop; this was the first session back. Before Phase 6:

- `venv/`, `node_modules/`, `__pycache__`, `.pytest_cache`, `.coverage` deleted and rebuilt from scratch (all gitignored, none were source).
- **Python 3.11 was gone** (only 3.10/3.13 installed) — `requirements.txt`'s pins (`contourpy==1.3.3` needs ≥3.11; `pydantic_core==2.16.1` has no cp313 wheel and no Rust toolchain was present to build it) meant only 3.11 works. Installed Python 3.11.9 via `winget install --id Python.Python.3.11` (matches CI's `python-version: "3.11"` and this file's old §1 note) — a real, system-level, but standard and reversible software install.
- Rebuilt venv on 3.11.9: 172 packages, `pip check` clean. `npm install`: 480 packages, clean.
- Verified before starting Phase 6: `pytest -q` → 101 passed, 1 deselected (matched the pre-reset baseline exactly); `npm run test` → 8/8; `npm run build` → clean; backend booted, `/health` returned 200, loaded the existing `models/churn_model.pkl` correctly.
- No Docker, no WSL, no Rust toolchain on this machine (checked, not installed — WSL/Docker Desktop need a reboot and virtualization changes, judged too invasive to do autonomously without asking).
- The external roadmap file on `E:\` no longer exists (that drive is gone) — Phase 6's scope was read from this file's own section 4 instead.
- Pre-existing frontend lint debt noted, not touched (10 errors, mostly `no-explicit-any`) — not new breakage, out of scope for this session's ask.
- Local `main` was 16 commits behind `origin/main` (which already had PR #2 merged) — fast-forwarded before branching `phase6-deployment` off it.

**Pushed and PR'd** (with explicit go-ahead — per this file's own §6 working rule, "commit/push only when asked"): [PR #3](https://github.com/Pranav-1201/churnlens-dashboard/pull/3), branch `phase6-deployment` → `main`. First real CI run of the new jobs, all green: `test` (3m9s), `docker` (1m34s — both images build, `/health` responds with a real `app_git_commit`, frontend serves its static build), `catboost-thread-check` (49s, see section 4 item 2 for the actual output line). Awaiting merge.

---

## 5. Candidate improvement areas (VERIFY before acting)

Resolved: CORS wildcard, hardcoded demo path, `mockData.ts`, pandas warnings, traceback leak, unpinned deps, no CI, shims (all Phases 3 to 5).

1. **No auth** on any endpoint; in-memory `jobs` and a single `last_run.json` are not multi-worker safe (Phase 6.2).
2. **Notebook** `notebooks/Cuatomer_Churn_Model.ipynb` (filename typo) may carry stale numbers (Phase 6.4).
3. **Frontend polish:** error/loading/empty states, accessibility, every chart backed by a real fetch.
4. **Lockfile provenance:** `requirements*.txt` were generated offline from the venv's installed metadata, not by `pip-compile`. They install and pass on CI, but re-generate with `piptools compile requirements.in` from a networked machine when convenient. Windows-only pins need a `; sys_platform == "win32"` marker (`pywinpty` and `colorama` have one; a missing marker broke the first two CI runs).

---

## 6. Working rules the user cares about

- **The user runs sessions under an operating constitution.** The live copy is `Desktop\Claude Prompts\Initial claude prompt.txt` (v6.1 as of 2026-09-16). Check its header with `head -2` at session start **and again on resume**. This session was pasted v3.3 and resumed 28 days later against a live v6.1.
- **`git fetch` first, every session** (user's global CLAUDE.md), then `git pull --ff-only` only when the tree is clean.
- **Verification discipline:** watch tests fail before fixing; show real command output with counts; never claim done without fresh evidence; give live before/after numbers.
- **Stop at phase boundaries for review.** No segmentation / confidence scoring / recommender / dashboard redesign without a go-ahead.
- **Cost matters.** Surface the third cost warning as a continue/narrow/split question. Batch tool calls; do not re-read files.
- **Commit/push only when asked.** Stage explicit paths, never `git add -A`. **No AI attribution** in commits or PRs (global CLAUDE.md).

---

## 7. Known gotchas

- **Junk 0-byte files:** a session hook creates a file named after the token following an arrow or greater-than sign in ANY text it sees, including Python return annotations and commit messages. Run `git status --short` after every commit. Delete only after confirming 0 bytes (or reading the content). Ten were deleted this session.
- **`backend/config.yaml` is mandatory.** A missing file, bad YAML, absent key, or wrong type raises `ConfigError` at import, so every entry point (API, tests, scripts) fails loudly. Point `CHURN_CONFIG` at an alternate file to override. Constants bind at import; editing the YAML needs a process restart.
- **Threshold grid rounding:** `THRESHOLD_GRID` is rounded to 2 decimals, which assumes a 0.01 step. A finer step needs that rounding revisited in `churn_intel/config.py`.
- **CatBoost deadlocks** in the FastAPI background thread (fine in the main process), which is why `seed_demo_run.py` seeds with LR/RF/XGB/LGBM only.
- **sklearn `clone()` rejects CatBoostClassifier**, so the OOF loop uses builder callables.
- **Two git remotes** (`origin`, `lovable`) point at the same GitHub repo; Lovable syncs `main`.
- **Untracked and not ours:** `.claude-flow/` (ruflo tooling). The Lovable de-branding edits and the four `notebooks/` outputs were committed by the user in `e8e02f1c`.
- **CI triggers** only on push to `main` and PRs to `main` (plus a weekly `slow` cron); a plain push to another branch runs nothing. Open a PR to get a run.
- **`.env` is untracked and gitignored** (public repo). It only holds `VITE_API_BASE_URL`.
- **Name-grepping `tests/` is not coverage.** It marked `artifacts.py` and `business_cost` untested; coverage.py measured 74% and covered. Use `--cov`.
- **Line endings:** git warns LF to CRLF on commit; harmless.

---

## 8. Caveats

- **Retired 2026-09-16:** item 6's schema tests had only been seen passing. They were run against the real pre-item-6 `CustomerInput` from `ce586966^`: all 5 bad-categorical cases and the 422 endpoint test fail against it. The tenure and charge range tests still pass there, because those limits already existed; they were never item-6 regression tests.
- **Retired 2026-09-20:** the dependency pins were verified in a clean install on the CI Ubuntu runner (101 passed). Provenance caveat: see section 5, item 4.
- **Still open:** `IMPROVEMENT_PLAN.md` 3.4 specified fallback defaults and YAML hyperparameters; the user chose hard-fail and inline hyperparameters instead. The plan file now records that decision.

---

## 9. Session log (5-line handoff per session; newest first)

**2026-12-28 — model: `claude-opus-5-6` (Claude Code). The contact list (Stage 2, PR 4); the Stage 2 plan is built.**
- Did: `score` and `contact_list` in `own_data.py`, two worker tasks, `src/components/ContactList.tsx`, privacy text. `Field` is now a shared component. Decisions in DEC-031.
- Left: "Your data" on an iPhone (the maintainer asked to be reminded), a file near 5 MB on a phone, a résumé file.
- Watch out: only the worker holds the trained model. `OwnDataFile.score` must never start a new worker, and "Stop" while scoring must not end this one.
- Watch out: "known" values come from the model's training customers (80% of the first file), not from the whole file.

**2026-12-27 (late night) — model: `claude-opus-5-6` (Claude Code). "Your data" is public (Stage 2, PR 3).**
- Did: the result section (`src/components/OwnResult.tsx`), the menu entry, the privacy text, printing. New amounts need no new training. The worker reads the file, not the page. `UnitChart` and `Sweep` are now shared components. Decisions in DEC-030.
- Left: PR 4 (contact list), an iPhone test, a résumé file.
- Watch out: Node has a `navigator` but no `Worker`, so `deviceProblem` must not run at build time; the prerender step fails on its "too old" sentence.
- Watch out: `Answer`, `ProfitChart` and `Sweep` print dollars unless they are given `format={plainAmount}`.

**2026-12-27 (night) — model: `claude-opus-5-6` (Claude Code). Phone check passed; choosing a file (Stage 2, PR 2).**
- Did: the maintainer's Android phone trained three times in 23, 16 and 16.5 seconds (`docs/STAGE2_PLAN.md`). Built `/your-data`: file, who left, columns, amounts, warnings, stop, and a one-sentence result. `src/lib/ownData.ts` talks to the worker.
- Not in the menu, not prerendered and not in the sitemap: on the live host the address answers with status 404 and still opens the page. PR 3 moves it to `LAZY_PAGES`.
- Left: PR 3 (the full result page, menu, privacy text), PR 4 (contact list), a résumé file.
- Watch out: iPhones and iPads get "use a computer" until one has passed a check. The 5 MB limit for phones was not tried on a phone.

**2026-12-27 (later) — model: `claude-opus-5-6` (Claude Code). Stage 2 approved; the phone check is ready to run; the engine is built.**
- Did: the maintainer approved `docs/STAGE2_PLAN.md` with all four recommendations (DEC-028). Built the phone check on the branch `phone`, open at `https://phone.churnlens.pages.dev/phone-check`. Cloudflare now builds with Node 22.
- Measured there in Chrome on the development laptop: the recorded figures, 196 MB of Python memory, 54 seconds with the download (33 MB), 31 seconds without it. The worker's strict policy (`'wasm-unsafe-eval'`, connections to our own site only) did not get in the way.
- Left: the maintainer runs it three times on a phone and sends the table. Then PR 2, choosing a file.
- PR 1, the engine, does not depend on the phone: `backend/churn_intel/own_data.py`, `public/own-data-worker.js`, `scripts/python-files.mjs` (DEC-029, limits measured in the plan). No page uses it yet.
- Watch out: do not merge the branch `phone`. It would put the test page on the live site and 40 MB of files into every build. Delete it after the check.
- Watch out: the laptop took twice as long as in the trial of 2026-12-24, so a phone may need more than the planned minute on later runs.

**2026-12-27 — model: `claude-opus-5-6` (Claude Code). Build tools, website rollback drill, Stage 2 plan.**
- Did: PR #45 (Vite 8, Vitest 5, jsdom 31, Node 22 in CI; npm advisories 7 to 0; DEC-027), website rollback drill (7 seconds), local `venv` brought up to `requirements*.txt` (197 tests pass), Dependabot #13 closed, `docs/STAGE2_PLAN.md` written.
- Left: the maintainer's answers to the four decisions in `docs/STAGE2_PLAN.md`, a résumé file, phone alerts, error tracking.
- Watch out: Cloudflare still builds with `NODE_VERSION=20`. Vite 8 works there, but Node 20 no longer gets fixes; changing it to 22 is a setting in the maintainer's account.
- Watch out: the current SWC plugin for React does not load on the development machine (Windows Application Control). Do not add it back.
- The `audit` check stays red for two Python packages without a listed fix: lightgbm 4.6.0 and pillow 13.0.0.

**2026-12-24 (night) — model: `claude-opus-5-6` (Claude Code). Launch checks.**
- Did: PR #40 (rollback drill, 51 seconds), PR #41 (theme button in the phone's top bar, `uptime.yml`), first score after sleep measured (47.9 seconds), privacy page corrected.
- Then (2026-12-25) UptimeRobot: two monitors, alert tested; they also keep the API awake (`docs/LAUNCH.md`, "Monitoring").
- Left: error tracking, HSTS from 2026-12-31, a résumé file, then Stage 2.
- Watch out: GitHub starts this repository's scheduled workflows 6 to 19 hours late, so `uptime.yml` is not an alert. Its late runs still found that Render sometimes refuses to wake the sleeping service (`docs/LAUNCH.md`, "The live API").
- Watch out: a rollback on Render turns Auto-Deploy off; `docs/ROLLBACK.md` says how to turn it on again.

**2026-12-24 (evening) — model: `claude-opus-5-6` (Claude Code). Everything merged; the API is live.**
- Did: merged PR #26, #30, #31, #34, #33 and #36 (contact details, Content-Security-Policy in the HTML, deployed commit on Render; DEC-026). Closed Dependabot #7. Deployed the API on Render and measured its proxy setting (`docs/LAUNCH.md`, "The live API").
- Then the website went live on Cloudflare Pages; both hosts deploy every merge. Using it showed that changing the months left the old total in the form and gave a meaningless score; the total now follows.
- Left: the open rows of `docs/LAUNCH.md`, a résumé file without a phone number. The accessibility check (axe) is PR #38; it found the faded out-of-date result on the customer page.
- Do not merge Dependabot #13 as it is: it drops the `-r requirements.txt` line and adds about 20 NVIDIA packages.
- Watch out: GitHub reported false conflicts after #26, because `main` and the stacked branches had merged the same two branches separately. Merging `main` into the lowest branch and carrying it up solved it.

**2026-12-24 — model: `claude-opus-5-6` (Claude Code). Roadmap Phase 5 on `phase-5/redesign` (PR #30, stacked on PR #26).**
- Did: replaced the 23 pages by six (DEC-024), with a design system, inputs in the address, redirects for the old addresses, strict type checks, a layout test at five widths and a 300 kB limit in CI. PR #27 to #29 (dependency updates) are merged.
- Then Phase 6 on `phase-6/public-site` (stacked on #30): pages written as HTML at build time, privacy page, 404 page, favicon, sitemap (DEC-025).
- Then the Phase 8 spike (PR #33, one document): the project's Python code trains in WebAssembly with the recorded results; 32 MB to download.
- Left: the maintainer's review, in this order: PR #26, #30, #31, #34, #33. Phases 3 and 7 need the hosting accounts; `docs/LAUNCH.md` lists every step. An accessibility checker (axe) needs approval as a new development package. The About page needs the LinkedIn and résumé addresses.
- Watch out: merge #26 before #30. Sections 0 to 8 above describe the first interface. The local `venv` still has the Python packages from before PR #28; run `venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-dev.txt`.
- Pictures of every page at every width come with each CI run (artifact `playwright-results`). Look at them after a visual change; the tests cannot see ugliness.

**2026-12-23 (later) — model: `claude-opus-5-6` (Claude Code). Roadmap Phase 4: calibrated probabilities, expected profit, logistic regression (DEC-021 to DEC-023).**
- Did: PR #24 (calibration and decision modules) and PR #25 (pipeline) are merged. Branch `phase-4/switch` holds the retrained model, the results, the profit pages, the browser port with its parity test, and the README; its pull request (#26) waits for the maintainer's review, because it changes the deployed model and every headline number.
- Gates this session: pytest 190 passed, 1 deselected; vitest 55 passed in 8 files; `tsc` 0 errors; `eslint src` 0 errors, 7 warnings. `e2e` runs in CI only.
- Also merged: PR #27 (npm advisories 36 to 9, three unused packages removed) and PR #28 (fastapi 0.168, starlette 1.11, pydantic 2.13; `pip-audit` 127 entries to 2, neither with a fix yet). The local `venv` still holds the old versions: run `venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-dev.txt`.
- Left: review and merge PR #26; the preview deployment (needs the maintainer's Cloudflare and Render accounts, a measured `CHURNLENS_TRUSTED_PROXIES`, a Content-Security-Policy); the major upgrades react-router 7, vite 8, vitest 5 and jsdom 31, which keep the `audit` job red; Dependabot #7 and #13; then Phase 5.
- Watch out: after any retrain run `python backend/export_decision_parity.py` and update the README together. Local tree-model explanations need `shap`, which Windows Application Control blocks on this machine; logistic regression and CatBoost do not use it. Sections 0 to 8 of this file are historical.

**2026-12-23 — model: `claude-opus-5-6` (Claude Code). Roadmap Phase 2 finished on branch `phase-2/remaining-honesty`.**
- Did: found Phase 2 mostly built but uncommitted since 2026-11-18 and finished it. Generated, formula-built and typed-in values are gone; one currency; models are compared on validation figures only and test figures appear for the selected model alone (DEC-016); the dataset is credited to IBM (DEC-017, `data/README.md`); ANN and Optuna pages stay, on recorded files (DEC-018).
- Gates this session: pytest 146 passed, 1 deselected (74% coverage); vitest 40 passed in 7 files; `tsc` exit 0, 107 files; `eslint src` 0 errors, 7 warnings; build OK. The Playwright suite was not run locally (low memory): read the CI `e2e` job on the pull request.
- Also did roadmap row 2b on branch `phase-2b/browser-cost-curves`: the cost pages compute their curves in the browser, checked against Python (DEC-019). Gates there: pytest 148 passed, vitest 53 passed in 9 files, `tsc` 0, `eslint src` 0 errors, build OK; PR #22 passed CI, including its two new browser tests. PR #21 (Phase 2) passed CI including `e2e`; its `audit` job is informational and red.
- Started Phase 3 on branch `phase-3/api-hardening` (stacked on 2b): request limit, body cap and safety headers (DEC-020); pytest 163 passed, checked against a real production-mode server.
- Prepared Phase 4 without a training run, on branch `phase-4/decision-model` (`calibration.py`, `decision.py` and their tests, DEC-021; nothing calls them yet): on the shipped validation predictions, logistic calibration cuts the largest reliability gap from 0.21 to 0.036 (target 0.05). Full suite with them: 191 passed, 1 deselected. The pipeline adopts them at the retrain; the raw scores must not be used in the profit rule.
- PRs #21, #22 and #23 were merged the same day with the maintainer's approval.
- Left: connect the Phase 4 modules to the pipeline and retrain, starting at a 30% offer success rate; then the preview deployment, which needs the maintainer's Cloudflare and Render accounts, a measured `CHURNLENS_TRUSTED_PROXIES` and a Content-Security-Policy for the static site. Dependabot #7, #11, #12, #13, #19 and #20 are open. Decided with the maintainer: public contact is an email only, and the About page links GitHub, LinkedIn and a resume (Phase 6).
- Watch out: a `claude-flow` status line leaked about 60 MB per refresh and used 6 GB until the maintainer removed it; if memory runs low, count the `node` processes first.

**2026-11-18 — model: `claude-sonnet-5-5` (Claude Code). Roadmap Phase 0 landed; Phase 1 built on branch `phase-1/production-shows-product`.**
- Did: merged PR #16 and #17, Dependabot #6, #8, #9, #10; `main` now requires `test`, `frontend`, `docker`, `catboost-thread-check`. Phase 1 (DEC-015): the browser loads the committed snapshot at start, read-only builds hide run controls, what-if trusts the API decision, route error boundary, HEAD on `/livez` and `/health`, and a production-mode Playwright suite (CI job `e2e`). That suite was red on the unmodified code (30 failed, 2 passed) and is green after (32 passed).
- Gates this session: pytest 140 passed, 1 deselected (74% coverage); vitest 15 passed in 5 files; `tsc` exit 0, 101 files; `eslint src` 0 errors, 7 warnings; build OK. The CI `e2e` job has not run on GitHub yet: open the PR and read it.
- Left: Phase 2 (remaining honesty: Q9 to Q13, Q15 to Q17, Q12), Dependabot #7, #11, #12, #13 (deferred; #11 cannot be rebased by Dependabot), the dataset licence, the public contact address. Browser-side cost curves (parity test) are not built; threshold and cost pages still call the live API.
- Watch out: Playwright 1.59 needs `npx playwright install chromium-headless-shell` once per machine (build 1217); set `E2E_PYTHON` to the venv python; a red e2e run takes about 9 minutes because each failing route waits out its timeout.

**2026-11-17 — model: `claude-sonnet-5-5` (Claude Code). Roadmap Phase 0 started on branch `phase-0/land-existing`.**
- Did: read the 14 Nov roadmap; confirmed PR #14 and #15 are merged, PR #16 (roadmap docs) and Dependabot #6 to #13 are open, `main` is unprotected (API 404). Added `LICENSE` (MIT, code only), a README "License and data" note that says the dataset's source and terms are unconfirmed, and a status banner at the top of this file.
- Left: merge #16, branch protection (C7), Dependabot triage, then Phase 1 (G1 static snapshot, G2, G4, C9 end-to-end test watched failing first, Q14, F14, B19). Decision recorded with the user: static snapshot, not `GET /results/latest`.
- Watch out: CI `audit` job is already `continue-on-error`, so it shows red but blocks nothing; `npm audit` reports 12 high and 2 critical (tinypool, vitest are dev-only; vite and zod fixes are semver-major). Dependabot #7 (date-fns major) fails `frontend` and `docker`; #12 (fastapi) fails `catboost-thread-check`; those CI runs are weeks old, so re-run before trusting them.
- Model pin: record Phase 1 design decisions in `docs/DECISIONS.md` (next free `DEC-` number) with this model.

**2026-11-15 — model: `claude-fable-5-2` (Claude Code). Audit and plan only, no product code edited.**
- Did: second full audit on `phase-c/honesty-fixes` with the Phase B branch run beside it in production mode and driven in a browser. Gates this session: pytest 114 passed, 1 deselected (coverage 73%); vitest 8 passed; `tsc` 97 files, exit 0; `eslint src` 0 errors; build OK. New roadmap written outside the repo (it supersedes the September one).
- State: sections 0 to 8 of this file predate Phases A, B and C and are stale. Phases A, B and C are all merged (PR #5; PR #14 and PR #15 merged 2026-11-15). The public plan is `docs/ROADMAP.md`; decisions DEC-011 to DEC-014 are in `docs/DECISIONS.md`. Dependabot PRs #6 to #13 are untriaged.
- Left: the roadmap's Phase 0 and Phase 1. The main finding: in read-only production mode the frontend has no way to load results, so the demo button fails and every results page is empty; results also vanish on reload. Several pages still show typed-in or generated values (Optuna, ANN evaluation, SHAP directions, feature and data pages).
- Watch out: vitest and Vite print a long Application Control error about the SWC binary and then run normally, so read the summary line. The venv has no `python-docx` (`py -3.11` does). Seven decisions are waiting on the maintainer and are listed at the end of the roadmap.
- Model pin: this plan was produced by `claude-fable-5-2`; record implementation decisions in `docs/DECISIONS.md` with the model that made them.

**2026-09-29 — model: `claude-sonnet-5-5` (Claude Code).**
- Did: PR #3 (Phase 6) merged, CI green on `main` (`8155402b`); ran a full audit (results kept outside this public repo) and added the AI-collaboration documents: `CLAUDE.md`, `docs/ARCHITECTURE.md`, `FLOW.md`, `DECISIONS.md`, `CONSTRAINTS.md`, `TEST_CHECKLIST.md`, `ROLLBACK.md`, `traces/README.md`.
- Left: nothing from Phases 1-6; a new roadmap (CI for the frontend, deploy blockers, honesty fixes, methodology, hosting) exists outside the repo and needs the maintainer's go-ahead per phase.
- Watch out: the new docs are uncommitted until asked; README result tables use the old 10,000/500 cost basis; this machine runs low on RAM (run heavy jobs one at a time).
- Model pin: earlier phases' models were not recorded; from now on note the model here and in `docs/DECISIONS.md`.
