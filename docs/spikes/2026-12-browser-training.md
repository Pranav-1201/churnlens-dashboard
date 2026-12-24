# Can ChurnLens train in the visitor's browser?

Feasibility spike for roadmap Phase 8. Measured on 2026-12-24 (model: `claude-opus-5-6`).

**Yes, for the simple models.** The project's own Python modules ran unchanged in WebAssembly and gave the recorded results. The cost is a download of about 32 MB before the first training.

## What was run

Pyodide 314.0.8 (Python compiled to WebAssembly) in Node on the development laptop, with `backend/churn_intel` from the Phase 4 branch, its `config.yaml`, and the Telco file (7,043 rows). The same job then ran in a real browser: Chromium on a GitHub Actions machine, once at full speed and once with the processor slowed down 4 times, to imitate a phone.

The work was the real one: cleaning, the split, 5 repeats of 5-fold cross-validation with calibration, the decision, the bootstrap range and the final fit.

## Download

| Part | Size |
|---|---|
| Python itself, compressed | 6.0 MB |
| scipy | 13.9 MB |
| scikit-learn | 4.4 MB |
| pandas | 4.2 MB |
| numpy | 2.9 MB |
| Six small packages | 0.9 MB |
| **Total** | **32.2 MB** |

The browser can keep these files, so a second visit need not download them again. The website itself is about 70 kB of script.

## Time

Seconds, on a fast connection:

| Step | Node, laptop | Chromium | Chromium, 4 times slower |
|---|---|---|---|
| Start Python | 1.2 | 1.5 | 5.3 |
| Download and install the packages | 3.1 | 2.0 | 7.9 |
| Import the modules | 4.4 | 4.7 | 19.0 |
| Logistic regression, 5 × 5 folds | 2.0 | 2.0 | 9.1 |
| Decision tree, 5 × 5 folds | 1.6 | 1.7 | 7.4 |
| Random forest of 100 trees, 1 × 5 folds | 1.8 | 1.9 | 8.4 |
| Bootstrap range | 0.4 | 0.4 | 1.7 |
| **Everything, including the parts not listed** | **17.3** | **14.8** | **61.5** |

The WebAssembly memory reached 196 MB in all three. Loading takes longer than training: with logistic regression alone, most of the wait is the download and the import.

## Same results

All three runs gave the same figures.

| Figure | Recorded run | In WebAssembly |
|---|---|---|
| Log loss, logistic regression | 0.41381 ± 0.01077 | 0.41381 ± 0.01077 |
| Validation profit | 177,168 | 177,168 |
| 95% range of the profit | 164,917 to 190,217 | 164,917 to 190,217 |
| Log loss, decision tree | 0.48412 ± 0.01493 | 0.48412 ± 0.01493 |
| Test ROC-AUC | 0.8453 | 0.8453 |

## What this does not show

- It did not run on a phone. The slowed-down browser imitates a slower processor, not a phone's lower memory limit or a slow connection.
- XGBoost, LightGBM, CatBoost and SHAP were not tried. The deployed model needs none of the first three; explanations for a logistic regression can be computed without the SHAP package.
- Only the Telco columns work today. Another company's file needs a step where the visitor says which column means what.

## Recommendation

Build Stage 2 on Pyodide, in a web worker so that the page stays responsive, loaded only after the visitor chooses a file. One implementation then serves the server and the browser. Rewriting the training in TypeScript would save the download but create a second implementation to keep equal.

First step when building: repeat this measurement on a phone.
