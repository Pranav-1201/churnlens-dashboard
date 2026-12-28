# ChurnLens — Session Handoff

Where the project stands, for a new session. Rewritten 2026-12-28; the text before that is in the git history (`git show 805ede1f:HANDOFF.md`). The session log in section 5 is the newest testimony: read its first entry.

---

## 1. Where it stands

ChurnLens tells a company which customers are worth a retention offer. The website is `https://churnlens.pages.dev` (Cloudflare Pages), the scoring API `https://churnlens-api-46di.onrender.com` (Render, free plan). The API address without `-46di` belongs to somebody else. **Every merge to `main` deploys both.**

- All phases of [docs/ROADMAP.md](docs/ROADMAP.md) are built, and so is Stage 2, "Your data" ([docs/STAGE2_PLAN.md](docs/STAGE2_PLAN.md)).
- Open, all with the maintainer: "Your data" on an iPhone, a file near 5 MB and the contact list on an Android phone, a résumé file without a phone number.
- Deliberately not done: error tracking, visitor statistics, an own domain, phone alerts.

**Read first:** `CLAUDE.md`, this file, `docs/CONSTRAINTS.md`, `docs/ARCHITECTURE.md`. `AUDIT.md` is the first audit of July 2026 and describes a project that no longer exists.

---

## 2. How to run

Use the project's Python, `venv\Scripts\python.exe` (3.11.9). The system Python lacks the packages.

```bash
venv/Scripts/python.exe -m pytest -q          # fast tests; "-m slow" is the real training run, about 13 minutes and several GB
npm run test                                  # page tests
npm run lint
cd backend && ../venv/Scripts/python.exe -m uvicorn main:app --reload    # API on :8000; stop it afterwards
npm run dev                                   # website on :8080
```

Expected counts and every other check: [docs/TEST_CHECKLIST.md](docs/TEST_CHECKLIST.md). The browser tests (`e2e/`) run in CI. To undo something: [docs/ROLLBACK.md](docs/ROLLBACK.md).

---

## 3. Working rules the maintainer cares about

- `git fetch` first, `git pull --ff-only` on a clean tree only. Commit and push only when asked, explicit paths only, no AI attribution.
- Watch a new test fail before trusting it. Quote counts. Never loosen a guard test.
- One heavy job at a time: the development laptop runs low on memory.
- No new package without asking. No segmentation, recommender or further redesign without a go-ahead.

---

## 4. Known traps

- **The model file and its packages belong together.** scikit-learn, catboost, xgboost, lightgbm, numpy and pandas change only together with a new training run, and so do `churn_intel/features.py` and `engineer_features`.
- **After a new training run**, commit the artifact, `models/results_snapshot.json` and the README numbers together, and run `python backend/export_decision_parity.py`.
- **`backend/config.yaml` is mandatory** and is read once at import. A missing or wrong key stops every entry point with `ConfigError`.
- **`own_data.py` runs in two Pythons**: the server's and the browser's (Pyodide, newer numpy, pandas and scikit-learn). Only the CI job `e2e` compares them.
- **GitHub starts scheduled workflows hours late.** The alerts come from UptimeRobot, not from `uptime.yml`.
- **A red `audit` check is new** since 2026-12-28: the two advisories without a fix are named in `ci.yml` (DEC-032).
- **On the development laptop** Windows blocks the numba library (so `shap`) and the SWC compiler. Do not work around it; CI covers both. `npx` can hang there: call the tools through `node node_modules/...`.
- **Two git remotes** (`origin`, `lovable`) are the same GitHub repository.

---

## 5. Session log (5-line handoff per session; newest first)

**2026-12-28 (final pass) — model: `claude-opus-5-6` (Claude Code). Security warnings, notes, and a check of everything.**
- Did: read all code, build and deployment files and probed the live hosts. Fixed: `/predict` answered 500 to impossible numbers; "Your data" silently dropped cells when a row had more of them than the header; "Try again" could not recover a page whose file a new version had replaced; the dark theme printed pale text on white paper. The list with evidence is in DEC-032.
- `audit` is now green, and red means something new. This file, the roadmap, the deployment guide and the checklists describe the present again.
- Left: the maintainer's three items in section 1. Not urgent: React 19, Tailwind 4, Recharts 3 and TypeScript 7 exist; merged branches can be deleted.
- Watch out: a refusal of the API (422) no longer repeats the value that was sent.
- Watch out: Pyodide's pandas is not the server's. A change to `read_file` is proven only when `e2e` is green.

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
