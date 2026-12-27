# Stage 2 plan: bring your own data

Status: **approved by the maintainer on 2026-12-27**, with all four decisions as recommended (DEC-028). In progress: PR 0, the phone check. (Model: `claude-opus-5-6`.)

## What a visitor gets

A new page, "Your data". The visitor chooses a CSV of past customers, says which column shows who left, and enters what a customer is worth and what an offer costs. The browser trains the model and shows who would have been worth an offer, the expected profit with its range, and how far the probabilities can be trusted. The file never leaves the computer.

The trial (`docs/spikes/2026-12-browser-training.md`) showed that the project's Python code runs in a browser and gives the recorded results. It costs a 32 MB download, once. It has not been tried on a phone.

## How it works

| Part | Plan |
|---|---|
| Python in the browser | Pyodide, in a web worker, so the page stays responsive. Loaded only after the visitor chooses a file and sees the download size |
| Where its files come from | Our own site. The build downloads a fixed version and checks each file's checksum; nothing is committed. The largest file is 13.9 MB, and Cloudflare Pages allows 25 MiB |
| Training code | `backend/churn_intel`, copied at build time. No second implementation in TypeScript |
| New code | `backend/churn_intel/own_data.py`: checks, column choices and features for any company's file. It reuses the validation, calibration and decision functions |
| Models | Logistic regression and a decision tree, chosen by the existing rule (DEC-022). No boosting, no 800-tree forest: too slow in a browser. What drives the prediction is shown for logistic regression only; for a tree the page says that it is not available, because the `shap` package was not tried in a browser |
| Results | Kept in memory only. Closing or reloading the page removes them |

`features.py` stays unchanged. The live model calls it, and its rules only fit the telecom file (at most 72 months as a customer, "high spender" above 80, fixed service names).

## Rules for the visitor's file

- **Who left:** the visitor picks the column and the value that means "left". Rows without a value are counted and reported. Today's code drops everything except `Yes` and `No` without saying so.
- **Columns left out by default, each with its reason:** identifiers, columns with one value, text columns with more than 50 different values. The visitor can change the choice.
- **Columns that give the answer away,** such as a cancellation date: if one column alone separates leavers almost perfectly (ROC-AUC above 0.95), the page warns and asks before it trains.
- **Money:** the visitor enters it. No amount is guessed. The fallback amounts in `config.yaml` are never used here.
- **Refused, with the reason:** fewer than 500 rows, fewer than 100 leavers or 100 stayers, or a file above 20 MB. These are starting values. PR 1 measures whether they hold.

## Privacy

"Your file never leaves your computer" has to be enforced, not only promised.

- A worker loaded from an address follows the security policy sent with its own file, not the policy in the page (DEC-026). So the worker's file needs its own header: connections to our own site only, not to the scoring service. It goes into `public/_headers`, `Caddyfile` and the test server.
- That policy must allow WebAssembly (`'wasm-unsafe-eval'`). The other pages keep today's policy.
- A browser test chooses a file, trains, and fails if any request carries data or goes to another host.
- The privacy page gets a section about this, in the same pull request that makes the page public.

## Work, one pull request each

| PR | Content | Done when | Sessions |
|---|---|---|---|
| 0. Phone check | A hidden test page on a preview address: loads Python and trains on the telecom data | The maintainer ran it three times on a phone: no crash, first run under 2 minutes on Wi-Fi, later runs under 1 minute (the trial, slowed down 4 times, took 61 seconds with three models) | 0.5 |
| 1. Engine | `own_data.py`, the build step, the worker and its security policy | In CI, the browser and normal Python give equal results on the telecom file and on one unrelated file; the trial's figures still hold (log loss 0.41381, validation profit 177,168, test ROC-AUC 0.8453) | 1 to 1.5 |
| 2. Choosing a file | Upload, column choices, warnings, refusals, progress, cancel | Every rule above has a test that was seen failing; works by keyboard, at 320 px and with a screen reader | 1 |
| 3. Results | Decision, profit curve, reliability, what drives the prediction, print; link in the menu; privacy text | The no-data-sent test passes; no text says "telecom" about the visitor's data; "Copy link" is absent, because a link would show the telecom answer | 1 |
| 4. Contact list | A second file of current customers is scored; the visitor downloads who to contact | Same columns required; unknown values reported; cells that a spreadsheet would run as a formula are made harmless | 0.5 to 1 |

Total: 4 to 5 sessions. The roadmap said 3 to 4; the contact list and the phone check are the difference. PR 1 to 3 stay out of the menu until PR 3 is merged.

**If the phone check fails:** the page works on computers, and a phone gets a sentence saying so before anything is downloaded. The rest of the plan stays.

The page is on the branch `phone`, which is not merged, so nothing of it reaches the live site. It says nothing about files larger than the telecom file (7,043 rows, 1 MB); PR 1 measures the limits.

The check counts only for the kind of phone it was done on. There are older reports of Pyodide failing in Safari and of iPhones closing pages that use much memory. Until an iPhone has passed, iPhones get the same sentence.

## Limits the page must state

- The profit is calculated on past customers. It assumes the visitor's success rate for offers, which their file cannot show.
- The file must describe customers as they were *before* they left. The page can warn about suspicious columns; it cannot prove this.
- A model trained in a browser tab is not saved. Next month's customers need the training to run again.

## Decisions for the maintainer

All four were answered "yes" on 2026-12-27.

1. **Contact list (PR 4) in the first version?** Recommended: yes. Without it, a visitor learns whether offers pay, but not whom to contact. It is last, so it can still be dropped.
2. **Pyodide as a new dependency, served from our own site?** Recommended: yes. It is open source (MPL 2.0). The alternative is a public file network, which would learn each visitor's IP address.
3. **Computers only, if phones fail the check?** Recommended: yes. The alternative is to rewrite the training in TypeScript and keep two versions equal.
4. **Menu name "Your data"?** Recommended: yes.

## Undo

Each pull request is reverted by itself. Until PR 3 no menu entry points to the page. The scoring service, the live model and the existing pages do not change, apart from the menu and the privacy text.
