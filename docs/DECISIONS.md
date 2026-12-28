# Decisions log — why, not just what

Format: ID, date, status, decision, why, evidence/source, model/version that recorded it.
IDs are sequential (`DEC-001`...). Before adding one, list this file and take the next number — do not guess it.

Entries DEC-001 to DEC-009 were back-filled on 2026-09-29 by `claude-sonnet-5-5` (Claude Code) from `HANDOFF.md`, `DEPLOYMENT.md`, `AUDIT.md` and the code; the model that made each original decision was not recorded at the time. Dates are those given in the source documents.

---

**DEC-001 — Select the model and threshold on out-of-fold predictions; touch the test set once** (Phase 1, ~2026-08). Accepted.
Why: earlier versions tuned on the test set and reported a leaked cost (README notes ₹382,500–₹392,500). Source: `backend/churn_intel/pipeline.py` docstring, README "A note on honesty".

**DEC-002 — One serialized sklearn `Pipeline` (engineer -> encode -> model) is both the training and the serving path** (Phase 1). Accepted.
Why: the old hand-rolled `get_dummies`/reindex at inference silently destroyed one-hot inputs (AUDIT §3.A). Consequence: the artifact pickles `churn_intel.features.engineer_features`, so that name and module are frozen unless we retrain.

**DEC-003 — Derive FN/FP costs from the data (CLV formula) instead of hardcoding them** (Phase 2). Accepted, assumptions challengeable.
Why: hardcoded 10,000/500 was a guess. Now `avg_monthly * retained_lifetime * gross_margin` (~730) and `0.20 * avg_monthly * 3` (~39). Assumptions (30% margin, 20% discount, 3 months) live in `backend/config.yaml`.
Open consequence: README result tables still use the old 10,000/500 basis (see the 2026-09-29 audit).

**DEC-004 — `config.yaml` hard-fails on any missing or wrong-typed key; model hyperparameters stay inline in `modeling.py`** (Phase 3 item 4). Accepted by the user's scoping choice.
Why: a silent fallback that trains against a stale value is exactly the failure the audit was removing. Source: HANDOFF §3, §8.

**DEC-005 — Split the god module into the `churn_intel` package; delete the flat shims** (Phase 3 and Phase 5.3). Accepted.

**DEC-006 — Serve with exactly one uvicorn worker** (Phase 6.2). Accepted.
Why: `jobs.py` and `models/last_run.json` are process-local state. Scaling needs a real queue and shared storage. Source: `DEPLOYMENT.md` §3.

**DEC-007 — API-key auth is opt-in via `CHURNLENS_API_KEY`, only on `/run-pipeline` and `/upload`** (Phase 6.2). Accepted with known gaps.
Why: keeps local dev and the test suite frictionless. Gaps (tracked in the 2026-09-29 audit, kept out of this public file): unset means open; the frontend cannot send the header yet.

**DEC-008 — CatBoost background-thread deadlock: did not reproduce; keep the fallback plan** (Phase 6.2). Accepted, not proven.
Evidence: `backend/diagnostics/catboost_thread_check.py`; Windows run and the CI Linux run (`ubuntu-latest`, python 3.11.16) both completed 6 fits in ~0.2 s on a synthetic 300-row set. Untested: real 5,634-row data, concurrent requests, other CatBoost versions. Fallback if it appears: train in a subprocess.

**DEC-009 — CI docker job is the container verification of record** (Phase 6.1). Accepted.
Why: no Docker/WSL on the dev machine; the `ubuntu-latest` runner is the only place the images have been built and booted. Limit: the smoke test only checks `/health` and static serving.

---

**DEC-010 — PROPOSED (2026-09-29, `claude-sonnet-5-5`): deploy as a read-only public demo; keep training offline.** Not yet decided by the maintainer.
Why (measured): the API process uses ~240 MB resident after boot and after 21 `/predict` calls, so it fits a 512 MB free instance; a training run needs several GB and cannot run on any free tier. Proposal: frontend on a static host, backend serving `/predict` plus a committed results snapshot, `/run-pipeline` disabled in production. The full plan is kept outside this repository.
Update 2026-11-15: accepted by the maintainer, and extended by DEC-011.

**DEC-011 — Static-first delivery: ship the results snapshot with the frontend and recompute cost curves in the browser from the real out-of-fold predictions** (2026-11-15, recorded by `claude-fable-5-2`). Accepted by the maintainer.
Why (measured 2026-11-14): in read-only production mode the frontend had no way to load results, so the demo failed and the results pages were empty; and a free API instance sleeps when idle, so charts must not wait for it. The API stays for live single-customer scoring only.
Guard: a CI parity test must show the browser computation equals `cost_threshold_curve` on the same input. `docs/CONSTRAINTS.md` rule 3 was reworded to say this.

**DEC-012 — Product direction: a public "Retention Decision Lab" first, a bring-your-own-data tool second, trained in the visitor's browser** (2026-11-15, recorded by `claude-fable-5-2`). Accepted by the maintainer; stage two is subject to a feasibility spike.
Why: scoring churn is a commodity and logistic regression matches the boosted models here within fold-to-fold noise, so the differentiator is the decision (who to contact, at what expected profit, with what uncertainty), not the model. In-browser training needs no accounts or uploads and costs nothing to host. Hosting stays on free tiers.

**DEC-013 — The decision model gains an offer success rate and charges the offer cost to every contacted customer** (2026-11-15, recorded by `claude-fable-5-2`). Accepted by the maintainer; supersedes the cost function in DEC-003 once implemented.
Why: `business_cost` prices only misses and false alarms, which assumes every offer works. That assumption, not the data, puts the threshold at 0.07. The rule needs calibrated probabilities, so calibration becomes a prerequisite.

**DEC-014 — Remove the Optuna and ANN pages unless their real recorded histories can be exported; show US dollars and drop the currency switcher; allow a full interface restructure (23 pages to about 6)** (2026-11-15, recorded by `claude-fable-5-2`). Accepted by the maintainer.
Why: those two pages still draw generated values; the dataset is in US dollars; the maintainer lifted the "no dashboard redesign" scope guard for this plan (`docs/ROADMAP.md`).
Open at the time: the public contact address (decided 2026-12-23: an email only, added with the About page) and the Telco dataset's terms (see DEC-017).

**DEC-015 — Phase 1 implementation of DEC-011: the browser loads the committed snapshot at start; read-only builds hide the run controls; the what-if page trusts the API's decision** (2026-11-18, recorded by `claude-sonnet-5-5`). Accepted by the maintainer ("Yes to all" to the Phase 1 plan).
How: `models/results_snapshot.json` is imported with Vite's `?url`, so the build emits it as a hashed static asset and there is one copy, not two. `pipelineStore.loadSnapshot()` runs once from `App`, sets `phase: "complete"` and `resultsSource: "snapshot"`, and syncs the model, threshold and costs; a run the visitor starts replaces it. `Landing` auto-navigates only for `resultsSource === "run"`. `VITE_READ_ONLY=true` (build-time) replaces the upload and demo cards with one "Open the dashboard" button and hides "New Run"; the API still answers 403 either way. The what-if page uses the API's `prediction` and `threshold_used` instead of re-deciding against the store threshold (finding N6).
Evidence: the new `e2e` suite (28 routes, reload, landing) was red on the unmodified code (30 failed, 2 passed) and green after (32 passed). Not done here: browser-side cost curves with the parity test; those pages still call the live API.

**DEC-016 — Compare models on validation figures only; show held-out test figures for the selected model alone, at its deployed threshold** (2026-12-23, recorded by `claude-opus-5-6`). Accepted by the maintainer.
Why: the pages, the CSV export and the PDF report printed test accuracy and test matrices at threshold 0.5 beside out-of-fold costs at tuned thresholds, for all seven models. That mixes two measurements and invites choosing a model by its test score (findings N5, N16).
How: `ValidationTable` and `HeldOutCard` are the only components that print these figures, and `src/test/oneBasis.test.tsx` marks every banned value in the snapshot and fails if one reaches a page, the CSV or the report. The report's typed-in recommendations were removed, because the pipeline computes none.
Consequence: the site now states that the deployed threshold catches 97.9% of churners by flagging 74.2% of customers. DEC-013 addresses the cost assumption behind that.
Known leftover: `final_evaluation.protocol` inside the committed snapshot and artifact still says "evaluated once". No page shows it; the next retrain replaces it.

**DEC-017 — The Telco file stays in the repository, credited to IBM under the Apache License 2.0** (2026-12-23, recorded by `claude-opus-5-6`). Accepted by the maintainer.
Why: `data/telco_churn.csv` has the same git blob hash (`3de7a612`) as the file in IBM's Apache-2.0 repository. IBM does not state terms for the data file separately, so `data/README.md` records that uncertainty instead of claiming certainty. Alternatives considered: downloading the file at setup, or asking IBM (the repository is archived).

**DEC-018 — Keep the ANN and Optuna pages, built only from recorded files** (2026-12-23, recorded by `claude-opus-5-6`). Resolves the condition in DEC-014.
Why: both real histories could be exported (`src/data/ann_history.json`, `src/data/optuna_history.json`). The Optuna file is parsed from the notebook's saved output and a test compares it with a fresh export.

**DEC-019 — The browser computes the cost and sensitivity curves; Python stays the reference, checked through a generated file** (2026-12-23, recorded by `claude-opus-5-6`). Implements the guard in DEC-011.
How: `src/lib/costCurve.ts` ports both functions. `backend/export_cost_parity.py` writes `tests/fixtures/cost_parity.json`; pytest fails when that file is stale and vitest fails when the browser differs from it, so neither side needs the other's runtime. The API endpoints remain, and the hooks call them only for a result without predictions.
Evidence: four deliberately wrong ports (`>` for `>=`, naive rounding, rounded cost, last tie wins) each failed the parity test.
Known limit: the snapshot stores predictions rounded to 6 decimals but its shipped curve was computed before rounding, so one point (threshold 0.33) differs by one false alarm. The API has the same difference. Compute both from the same values at the Phase 4 retrain. After any retrain, run the export script again.
Update (DEC-023): the cost curves are gone. The same guard now covers the profit model: `src/lib/decision.ts`, `backend/export_decision_parity.py`, `tests/fixtures/decision_parity.json`.

**DEC-020 — The API limits requests and body size itself, in one small middleware without a new dependency** (2026-12-23, recorded by `claude-opus-5-6`). Accepted (PR #23).
Why: the API will run on a free instance with little memory. FastAPI reads a request body before it checks read-only mode or the API key, so a large request could exhaust memory even where uploads are refused.
How: `churn_intel/guard.py` answers 429 over 120 requests per client per minute in production, answers 413 for bodies over 64 kB on a read-only API, and sets safety headers. Counters are per process, which fits the single worker. `X-Forwarded-For` is believed only for the number of proxies named in `CHURNLENS_TRUSTED_PROXIES`.
Not decided here: that number for the chosen host (measure it on the preview), and a Content-Security-Policy for the static site, which depends on the API's address.

**DEC-021 — Calibrate with a two-parameter logistic fit on the log-odds, and state the offer success rate openly** (2026-12-23, recorded by `claude-opus-5-6`). Accepted by the maintainer; the first step of DEC-013. No pipeline or page uses it yet.
Why: the models train with class weights, so their scores run high (mean 0.378 against a churn rate of 0.265) and cannot be compared with a break-even probability.
How: `churn_intel/calibration.py` fits on out-of-fold scores and is judged only on customers left out of that fit. `churn_intel/decision.py` computes profit as `TP * save_rate * value - contacted * offer_cost`, with a contact budget, a precision floor and bootstrap intervals. `save_rate` has no default, because the dataset holds no evidence about it.
Evidence, on the shipped CatBoost validation predictions with ten equal-count bins: the largest gap between predicted and observed churn is 0.213 raw, 0.036 logistic, 0.037 isotonic; log loss 0.468, 0.418 and 0.424. Logistic is simpler and keeps the ranking. Nine deliberately broken versions each failed the tests.
Consequence: with a value of 730 and an offer cost of 39, the share of customers worth contacting is 50.6% if 3 offers in 10 work and 74.3% if every offer works. The figure of 74% follows from the assumption, not from a fault in the model.
Known limits: the intervals leave out refitting the model and the calibration, and the two costs still come from the whole dataset rather than the training split.
Decided by the maintainer (2026-12-23): the site starts at 30%, labelled as an example assumption that was not measured; visitors can change it.

**DEC-022 — How the Phase 4 retrain chooses the model and the threshold** (2026-12-23, recorded by `claude-opus-5-6`). Written before the training run, so that its results cannot steer the rules. The maintainer delegated the choice.
Model: rank by log loss of cross-calibrated out-of-fold probabilities, over repeated stratified cross-validation on the training split. Log loss is used because it measures the probabilities the decision needs and does not depend on the assumed success rate. Every model whose mean is within one standard deviation (across folds) of the best mean counts as equally good; of those, the simplest is deployed. Order, simplest first: Logistic Regression, Decision Tree, Random Forest, LightGBM, XGBoost (Calibrated), CatBoost, Stacked Model.
Threshold: the break-even probability `offer_cost / (save_rate * value)`, moved to the nearest point of the 0.01 grid. It is not searched for, so it cannot be overfitted. The empirical best threshold is reported beside it.
Costs: derived from the training split only.
Expectation, stated in advance: logistic regression may replace CatBoost. That would be a valid result, not a regression to repair.
Test set: scored for the selected model only. The same held-out rows were also scored in earlier runs, so the test figures are a check, not a fresh confirmation.

**DEC-023 — Logistic regression replaces CatBoost, and the site moves from cost to expected profit** (2026-12-23, recorded by `claude-opus-5-6`). The result of applying DEC-022; proposed, accepted when its pull request is merged.
Result, over 5 repeats of 5-fold cross-validation: Logistic Regression log loss 0.4138 ± 0.0108, Stacked Model 0.4146 ± 0.0107, CatBoost 0.4172 ± 0.0107. Logistic regression has the lowest mean and is also the simplest, so the tie rule did not have to decide. The gaps are well inside one standard deviation: this does not show that it is better, only that nothing shows the others to be.
Calibration: the largest gap over ten groups of held-out-fold customers is 0.018 (0.260 before calibration), inside the roadmap's limit of 0.05. On the 1,409 test customers it is 0.061. That is above 0.05, with about 140 customers per group, where sampling alone moves an observed rate by up to about 0.04 (one standard error).
Decision: threshold 0.18; 51.8% contacted, 88.6% of churners reached, profit 177,168 (95% 164,917 to 190,217) against 108,576 for contacting everybody. Before (DEC-016): 74.2% of test customers flagged.
Also changed: explanations are summed over the one-hot columns of each feature, which is exact because SHAP values add up; `/threshold-curve` and `/cost-sensitivity` are removed, because the browser computes the figures; a `last_run.json` in the old format is ignored.
How the files were made: all seven models were validated in one full run at commit `09220c43`. The report format changed after that run and the machine had too little free memory for a second one, so the selected model alone was refitted with the final code. Its predictions, calibration, decision and test figures were equal to the full run's in every recorded digit, and the other six rows of the comparison come from that run. `python backend/train.py --repeats 5` repeats the whole thing.
Rollback: revert the switch-over merge. The artifact, the results, the parity file and the README belong together.

**DEC-024 — Six pages built around one decision replace the 23-page dashboard** (2026-12-24, recorded by `claude-opus-5-6`). Accepted (PR #30).
Why: the 23 pages followed the notebook's steps, so a visitor had to assemble the answer. The pages were also wider than a phone's screen: the layout test failed on all three sampled pages at 320, 375 and 768 px.
How: Home, Decide and Customer answer "which customers are worth a retention offer?"; Evidence, Data and method, and About show why to believe it. The inputs live in the address, so a link shows the same answer. Old addresses redirect. The rules for the look are in `docs/DESIGN.md`.
The profit range: a visitor's own inputs get a normal-approximation range (`profit_range`), because a bootstrap in the browser would be slow. At the shipped inputs it gives 164,762 to 189,574, against the recorded bootstrap 164,917 to 190,217. The recorded one is shown only for unchanged inputs.
Removed: the component library, the chart pages, `bun.lock` and 38 packages. The first script went from 510 kB to 208 kB.
Not done: the roadmap asks for an automated accessibility check with zero serious violations. The tests cover contrast, headings, accessible names and keyboard use of the menu. A general checker (axe) is not installed.
Rollback: revert the pull request's merge. No data, model or API changes with it, apart from the new function in `decision.py`.

**DEC-025 — Public pages are written as HTML at build time, without a new package** (2026-12-24, recorded by `claude-opus-5-6`). Accepted (PR #31).
Why: the built site was one empty page. Search engines, link previews and visitors on a slow connection saw nothing until the script and the results had loaded.
How: `npm run build` makes a second, server-side build of the same pages, and `scripts/prerender.mjs` writes one HTML file per public address with its own title and description, both taken from the page itself. In the browser, `src/main.tsx` loads the results and the page's script first and then replaces the HTML in one step. React's hydration is not used: the HTML holds the starting inputs, while a shared link can carry others, and hydration requires the two to be equal.
Shared links: `public/start.js` runs before the first paint. It sets the theme. For a link with its own inputs it shows "Working out the answer for this link" in place of the page, so nobody reads the answer to other inputs. Inputs and buttons in the HTML are off until the app takes over, because it replaces them and would lose what was typed. Links work throughout.
Other addresses: `404.html` is an empty page in which the app redirects an old address or says "Page not found". The Caddy image answers with status 404; another host must be set to do the same.
Public address: the build argument `SITE_URL` adds canonical links, a preview picture (`public/preview.png`) and a sitemap. Without it they are left out.
Not done: contact details on the About page (waiting for the LinkedIn and résumé addresses) and visitor statistics (they need an account at a provider, and the privacy page would have to change with them).

**DEC-026 — The Content-Security-Policy is part of the HTML, not a header of the host** (2026-12-24, recorded by `claude-opus-5-6`). Accepted (PR #36).
Why: a header set at the host is not seen by the browser tests, and each host needs its own copy. `scripts/prerender.mjs` writes the policy into every page as a `meta` tag, so the existing tests, which fail on any console error, check it on all pages.
What it allows: the site's own scripts, styles, pictures and fonts, and connections to the site and the scoring service. Inline scripts are refused. Inline `style` attributes are allowed, because the bars in the HTML have their widths there.
Limit: a `meta` policy cannot forbid framing, so `X-Frame-Options: DENY` stays a header (`Caddyfile`, and `public/_headers` for Cloudflare Pages).
Consequence: the scoring service's address is fixed when the site is built, as it already was for the script.
Rollback: revert the pull request's merge.

**DEC-027 — Vite 8 without a React plugin, Vitest 5, jsdom 31, Node 22 in CI** (2026-12-27, recorded by `claude-opus-5-6`). Accepted (PR #45).
Why: all 7 open npm advisories (3 critical, 2 high) were in the old build and test tools, and Vitest 5 needs Node 22. `npm audit` now reports none. No package that reaches a visitor changed.
React plugin: Vite 8 compiles React files itself. The current SWC plugin needs a native file that Windows Application Control blocks on the development machine, so the plugin was removed. Cost: in `npm run dev` a change reloads the page instead of swapping the component in place. `@vitejs/plugin-react` would bring that back, as a new development package.
Old phones: Vite 8 builds for iOS 16.4 and later by default. `build.target` keeps the list Vite 5 used.
Rollback: revert the pull request's merge, then `npm ci`.

**DEC-028 — Stage 2 trains in the visitor's browser with Pyodide, served from our own site** (2026-12-27, recorded by `claude-opus-5-6`). Approved by the maintainer.
Decided: (1) the downloadable contact list is part of the first version; (2) Pyodide (MPL 2.0) is a new dependency, and its files come from our own site; (3) if phones fail the check, the page works on computers only and says so; (4) the menu entry is called "Your data".
Why: one implementation in Python serves the server and the browser, and the visitor's file never leaves the computer. A public file network would learn each visitor's IP address.
Cost: about 32 MB to download, once. The full plan is in `docs/STAGE2_PLAN.md`.
Also decided: Cloudflare Pages builds with Node 22 instead of 20, for production and previews.

**DEC-029 — The Stage 2 engine: one Python module, one worker with its own policy** (2026-12-27, recorded by `claude-opus-5-6`). Accepted (PR #49).
How: `churn_intel/own_data.py` reads and checks any customer file and reuses the validation, calibration, model choice and profit rule. `public/own-data-worker.js` runs it with Pyodide. `scripts/python-files.mjs` puts Python into `dist/python` at build time; every file is checked against a checksum.
Why a plain file in `public/`: a worker follows the policy sent with its own file, so it needs a fixed address for its header. The policy allows WebAssembly and connections to our own site only; a browser test proves that the worker cannot reach the scoring service. `public/_headers` is the source: `vite preview` reads it, and CI compares the Caddy image with it.
Choices: a column is a number only if every filled cell is one. Every value other than the chosen one counts as "stayed", and the answer lists those values. A column is suspicious if it alone reaches a ROC-AUC above 0.95 on customers it was not fitted on.
Cost: each build downloads 27 MB and the site grows by about 40 MB of files, which a visitor loads only when the worker starts. No page starts it yet.
Rollback: revert the pull request's merge.

**DEC-030 — The page "Your data": devices, amounts and wording** (2026-12-27, recorded by `claude-opus-5-6`). Accepted (PR #51 and #52).
Devices: iPhones and iPads are told to use a computer until one has passed the phone check. Phones may use files up to 5 MB, computers up to 20 MB. No phone has shown 5 MB yet.
Amounts: the model does not depend on them, so the page works out new amounts itself with `src/lib/decision.ts`, which is checked against Python (DEC-011). The range from the training is shown only for the amounts of the training. Changing the file, the value that means "left" or a column withdraws the result and stops a running training.
Not in the address: the amounts, the choices and the result. There is no "Copy link", because a link could not show the result.
Who reads the file: the worker, whose policy allows this site only. The page passes the file on unread.
Wording: amounts have no currency symbol, columns keep the visitor's names, and headings claim nothing about the result. The page warns if the choice earns nothing, if the range includes a loss, if contacting everybody earns as much, and if the largest reliability gap is above 10%. The 10% is a judgement: samples of 500 customers had gaps of 9% to 11%.
Rollback: revert the pull request's merge.

**DEC-031 — The contact list for current customers** (2026-12-28, recorded by `claude-opus-5-6`). Accepted (PR #53).
Model: the one that was checked, with its calibration. It is not trained again on all customers, because the check would then describe another model. It lives in the worker's memory until the page is closed.
Columns: the second file needs every column the model uses. The training decides what is a number and which values are known; "known" means known to the fitted model, not present somewhere in the first file. The page reports unknown values, new gaps and numbers outside the range of the training, per column, and still gives a probability.
Who is on it: everyone from the same line as the decision shown, so it follows new amounts. Rows whose "who left" column says "left" are skipped and counted. If the choice earns nothing on past customers, there is no list.
The file: written by the worker and handed over closed. All columns of the visitor's file, the most likely to leave first, in the separator of that file. A cell or column name that a spreadsheet would run as a formula gets an apostrophe in front, also after a separator inside the cell, because a spreadsheet in another country may split the file there. Plain numbers with a sign stay as they are.
Known limit: current customers who were also in the first file are scored by a model that has seen them. The page shows no expected profit for the list.
Rollback: revert the pull request's merge.

**DEC-032 — Known advisories are named in the audit check, and what the final pass changed** (2026-12-28, recorded by `claude-opus-5-6`). Proposed; accepted when its pull request is merged.
Audit: the check was red for two advisories without a fixed version, so nobody could see a third. Both are now named in `ci.yml` with the reason, and the check fails on anything else. It is still not required for merging, because an advisory can appear on any day.
- `lightgbm` 4.6.0, CVE-2026-92786: needs a prepared LightGBM model file. The project loads only the artifact it trained itself, which is a logistic regression.
- `pillow` 13.0.0, CVE-2026-137940: needs a prepared picture. The package is only there because catboost can draw plots, and no code here opens a picture.
Changed after reading everything, each with a test that was seen failing:
- `/predict` answered 500 to Infinity, NaN or half a character, because the refusal repeated the value and could not be written as JSON. Refusals now hold `type`, `loc` and `msg` only, and both charges end at 100,000, the limit the website already named.
- "Your data": a row with more filled cells than the header has names lost the extra cells without a word. 12,50 in a comma file became 12, and every later column moved. The file is now refused with the row and the remedy. Two columns with exactly the same name are refused as intended; pandas had renamed the second.
- "Try again" on a page whose file is gone, as after a new version, now loads the site again. React remembers the failure, so drawing again never helped.
- Pages are printed in the light colours also from the dark theme.
- The artifact cache is marked complete last, so requests during the first load cannot see half of it. Training files with any answer other than Yes or No are refused, because the cleaning step would drop those rows.
Looked at and left: `/metrics`, `/eda` and `/shap*` are used by no page, but they are read-only and documented. A CSV that starts with Excel's `sep=;` line is read with that line as its header; the visitor sees it in the column list.
Rollback: revert the pull request's merge.
