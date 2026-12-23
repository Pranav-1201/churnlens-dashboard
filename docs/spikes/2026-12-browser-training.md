# Can ChurnLens train in the visitor's browser?

Feasibility spike for roadmap Phase 8. Measured on 2026-12-24 (model: `claude-opus-5-6`).

**Yes, for the simple models.** The project's own Python modules ran unchanged in WebAssembly and gave the recorded results. The cost is a download of about 32 MB before the first training.

## What was run

Pyodide 314.0.8 (Python compiled to WebAssembly) in Node on the development laptop, with `backend/churn_intel` from the Phase 4 branch, its `config.yaml`, and the Telco file (7,043 rows). The work was the real one: cleaning, the split, 5 repeats of 5-fold cross-validation with calibration, the decision, the bootstrap range and the final fit.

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

| Step | Seconds |
|---|---|
| Start Python | 1.2 |
| Download and install the packages (fast connection) | 3.1 |
| Import the modules | 4.4 |
| Logistic regression, 5 × 5 folds | 2.0 |
| Decision tree, 5 × 5 folds | 1.6 |
| Random forest of 100 trees, 1 × 5 folds | 1.8 |
| Bootstrap range | 0.4 |
| **Everything, including the parts not listed** | **17.3** |

The WebAssembly memory reached 196 MB. The whole Node process used 624 MB.

## Same results

| Figure | Recorded run | In WebAssembly |
|---|---|---|
| Log loss, logistic regression | 0.41381 ± 0.01077 | 0.41381 ± 0.01077 |
| Validation profit | 177,168 | 177,168 |
| 95% range of the profit | 164,917 to 190,217 | 164,917 to 190,217 |
| Log loss, decision tree | 0.48412 ± 0.01493 | 0.48412 ± 0.01493 |
| Test ROC-AUC | 0.8453 | 0.8453 |

## What this does not show

- It ran in Node, not in a browser, and not on a phone. Both use WebAssembly, but times on a phone will be longer and its memory limit is lower.
- XGBoost, LightGBM, CatBoost and SHAP were not tried. The deployed model needs none of the first three; explanations for a logistic regression can be computed without the SHAP package.
- Only the Telco columns work today. Another company's file needs a step where the visitor says which column means what.

## Recommendation

Build Stage 2 on Pyodide, in a web worker so that the page stays responsive, loaded only after the visitor chooses a file. One implementation then serves the server and the browser. Rewriting the training in TypeScript would save the download but create a second implementation to keep equal.

First step when building: repeat this measurement in a real browser and on a phone.
