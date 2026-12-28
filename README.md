# 📉 ChurnLens: which customers are worth a retention offer?

![Python](https://img.shields.io/badge/Python-3.11-blue)
![ML](https://img.shields.io/badge/Machine%20Learning-End%20to%20End-green)
![Status](https://img.shields.io/badge/Project-Live-blue)

---

**Live site: [churnlens.pages.dev](https://churnlens.pages.dev)**

---

## 📌 Overview

ChurnLens predicts which telecom customers are likely to leave, and turns the prediction into a
decision: **whom to contact with a retention offer, and what that is expected to earn**.

A website shows the result for any customer value, offer cost and offer success rate. Every figure
comes from the pipeline's recorded results, or is recomputed from its recorded predictions.

On the page "Your data" a company can use its own CSV of past customers. The model is trained in the
browser, so the file never leaves the computer.

---

## 💰 The decision

An offer costs money for every customer contacted, also when the customer would have stayed. It earns
something only when the customer was leaving **and** the offer works:

```
expected profit = churners contacted × success rate × customer value − customers contacted × offer cost
```

So a contact pays for itself when the churn probability is above
`offer cost / (success rate × customer value)`. That is the threshold. It is computed, not searched for,
so it cannot be overfitted.

| Input | Value | Where it comes from |
| --- | --- | --- |
| Customer value | 732 | average monthly charge 64.93 × lifetime 37.59 months × gross margin 30% |
| Offer cost | 39 | 20% off the average monthly charge for 3 months |
| Success rate | 30% | **an example assumption, not measured**: the dataset holds no record of past offers |

Amounts are in the dataset's currency, US dollars. The averages are measured on the training customers.
The margin, the discount, the offer length and the success rate are assumptions, kept in
`backend/config.yaml`. Visitors can change the three inputs above on the website.

### Result

On 5,634 validation customers, contacting everybody with a churn probability of 0.18 or more means
contacting 51.8% of customers. That reaches 88.6% of the churners and earns **177,168**
(95% range 164,917 to 190,217), against 108,576 for contacting everybody and 0 for
contacting nobody. The range covers a different mix of customers only; refitting the model would widen it.

On the 1,409 held-out test customers the same rule earns **44,993**, against 27,179 for contacting
everybody, with a test ROC-AUC of 0.8453. Earlier versions of this project scored the same test
customers, so this is a check, not a fresh confirmation.

The success rate matters more than the model. If 10% of offers worked, the rule would contact
17.8% of customers; if every offer worked, 74.0%.

### Probabilities, not just scores

The rule needs real probabilities. The models are trained with class weights, so their raw scores run
too high: the largest gap between predicted and actual churn over ten equal groups is
0.260. After a two-parameter logistic calibration, judged on customers left out of the fit, it is
0.018.

---

## 📊 Business Impact Visualization

![SHAP global importance](notebooks/shap_global_xgboost.png)
![Calibration curves](notebooks/calibration_curves.png)

Both figures come from the research notebook. The website shows the deployed model's own.

---

## 🧠 Model selection

Seven models are compared by the **log loss** of their calibrated out-of-fold probabilities, over
5 repeats of 5-fold cross-validation on the training split. Every model within one standard deviation of
the best mean counts as equally good, and the **simplest** of those is deployed. The rule was written
down before the training run (DEC-022 in `docs/DECISIONS.md`).

| Model | Log loss (mean ± SD) | ROC-AUC (mean ± SD) | Largest calibration gap | Contacted | Validation profit | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Logistic Regression | 0.4138 ± 0.0108 | 0.8475 ± 0.0093 | 0.018 | 51.8% | 177,168 | Selected |
| Stacked Model | 0.4146 ± 0.0107 | 0.8493 ± 0.0091 | 0.027 | 47.2% | 177,865 | Runner-up |
| CatBoost | 0.4172 ± 0.0107 | 0.8444 ± 0.0093 | 0.036 | 50.3% | 175,174 | Evaluated |
| XGBoost (Calibrated) | 0.4207 ± 0.0117 | 0.8430 ± 0.0090 | 0.033 | 51.5% | 175,054 | Evaluated |
| Random Forest | 0.4225 ± 0.0102 | 0.8407 ± 0.0089 | 0.027 | 52.3% | 173,441 | Evaluated |
| LightGBM | 0.4281 ± 0.0093 | 0.8339 ± 0.0086 | 0.053 | 53.6% | 172,492 | Evaluated |
| Decision Tree | 0.4841 ± 0.0149 | 0.8166 ± 0.0098 | 0.114 | 62.4% | 165,846 | Evaluated |

Deployed model: **Logistic Regression**. The leading models differ by less than the spread between folds, so
these results do not show that any of them is better.

The PyTorch neural network is trained for reference (test ROC-AUC 0.8375 in one seeded run). It is not a
candidate, because it has no out-of-fold probabilities.

> **A note on honesty:** the first version of this project tuned its threshold on the test set and drew
> its cost curve from a formula. Both are gone. The website computes its profit curve in the browser
> from the shipped predictions (`src/lib/decision.ts`), and CI compares it with the Python functions
> (`tests/test_decision_parity.py`, `src/lib/decision.test.ts`).

---

## ⚙️ Complete ML Pipeline

```
Data Loading → EDA → Cleaning → sklearn Pipeline (Feature Engineering +
Encoding + Model) → Out-of-Fold Validation (calibration + model selection) →
Single Test-Set Evaluation → Artifact Saving → Inference
```

The preprocessing and the model live in **one fitted `sklearn.Pipeline`**,
serialized as a single artifact — training and inference cannot encode a
customer differently by construction.

---

## 📊 Models Used

* Logistic Regression (Baseline + Tuned)
* Decision Tree
* Random Forest
* XGBoost (Calibrated with Isotonic Regression)
* LightGBM
* CatBoost
* Stacking Ensemble
* Artificial Neural Network (PyTorch)

---

## 📈 Evaluation metrics

* Log loss and calibration gap (used to choose the model)
* Expected profit against contacting everybody or nobody
* ROC-AUC, PR-AUC, precision, recall and the confusion matrix

---

## 🔍 Explainability

* SHAP Global Feature Importance
* SHAP Individual Predictions

👉 Helps identify **key churn drivers**

---

## 🤖 Deep Learning (ANN)

* PyTorch-based neural network
* Dropout + BatchNorm
* Early stopping + checkpointing
* Class imbalance handled using weighted loss

---

## 📂 Project Structure

```
├── backend/                  # FastAPI app + training pipeline
│   ├── main.py               #   API endpoints (/run-pipeline, /predict, ...)
│   ├── churn_intel/           #   the package: features, models, calibration, decision, API parts
│   ├── config.yaml            #   every assumption in one place
│   └── train.py               #   one-command reproduction (python train.py)
├── src/                       # the website: React + TypeScript (Vite, Tailwind)
├── data/
│   └── telco_churn.csv
├── models/
│   └── churn_model.pkl        # single artifact: pipeline + threshold + metadata
├── notebooks/
│   └── Cuatomer_Churn_Model.ipynb   # exploratory/research only — not run in
│                                    #   production, not kept in lockstep with
│                                    #   backend/churn_intel/ (see its own first
│                                    #   cell, and DEPLOYMENT.md)
├── tests/                     # pytest: encoding regression + API consistency
├── AUDIT.md                   # findings from the correctness audit
├── requirements.txt
└── README.md
```

---

## 🏗️ Architecture

**FastAPI backend** (`backend/`, package `churn_intel`) does data cleaning,
feature engineering, model training/selection, the profit model, and inference
behind a REST API. **The website** (`src/`, React and Vite)
works out every decision in the browser from the recorded predictions; it calls the API only
to score a new customer. **Jupyter notebook** (`notebooks/`) is exploratory research only — see
the note in its first cell and `DEPLOYMENT.md`.

The backend serializes one artifact (`models/churn_model.pkl`): the fitted
sklearn `Pipeline` + chosen threshold + metadata (model name, feature names,
training date, git commit). Inference always goes through that same
pipeline, so training and serving cannot encode a customer differently by
construction (Phase 1).

## 🚀 Running and deploying

- **Docker (recommended)** — see `DEPLOYMENT.md` for `docker compose up`,
  individual image builds, the single-worker constraint, API-key auth, and
  observability (`/health` fields, request logging) added in Phase 6.
- **Local dev** — see `HANDOFF.md` §2 for the exact venv Python path, test
  commands, and how to run the API/frontend dev servers directly.

## ⚙️ Installation & Setup

```bash
git clone https://github.com/Pranav-1201/churnlens-dashboard.git
cd churnlens-dashboard
python -m venv venv
```

Activate:

```bash
venv\Scripts\activate  # Windows
source venv/bin/activate  # Mac/Linux
```

Install dependencies:

```bash
pip install -r requirements.txt
```

---

## 🚀 Inference (Production-Ready)

```python
import pickle
import pandas as pd
from churn_intel.calibration import apply_logistic   # needs backend/ on sys.path

with open("models/churn_model.pkl", "rb") as f:
    artifact = pickle.load(f)

pipeline = artifact["pipeline"]     # full sklearn Pipeline: raw rows in, uncalibrated scores out
threshold = artifact["threshold"]   # break-even threshold, for calibrated probabilities
metadata = artifact["metadata"]     # model name, calibration, feature names, training date, git commit

# Raw customer rows — no manual encoding, the pipeline does everything
input_df = pd.DataFrame([{
    "gender": "Female", "SeniorCitizen": 0, "Partner": "Yes", "Dependents": "No",
    "tenure": 24, "PhoneService": "Yes", "MultipleLines": "Yes",
    "InternetService": "Fiber optic", "OnlineSecurity": "Yes", "OnlineBackup": "No",
    "DeviceProtection": "Yes", "TechSupport": "No", "StreamingTV": "Yes",
    "StreamingMovies": "No", "Contract": "One year", "PaperlessBilling": "Yes",
    "PaymentMethod": "Credit card (automatic)", "MonthlyCharges": 95.0,
    "TotalCharges": 2280.0,
}])

scores = pipeline.predict_proba(input_df)[:, 1]
probs = apply_logistic(scores, metadata["calibration"])
predictions = (probs >= threshold).astype(int)
```

To retrain from scratch and regenerate the artifact:

```bash
cd backend
python train.py
```

---

## 🎯 Real-World Applications

* Telecom churn prediction
* SaaS & subscription retention
* Banking & insurance analytics
* E-commerce personalization

---

## 📌 Key Takeaways

✔ Accuracy alone is misleading
✔ A threshold should follow from what a contact costs and earns
✔ A simple model wins when nothing shows a complex one to be better
✔ An honest, smaller number beats an inflated, leaked one

---

## 📄 License and data

The code is released under the [MIT License](LICENSE).

The MIT License covers the code only. The dataset (`data/telco_churn.csv`) is IBM's Telco customer
churn sample, identical to the file in IBM's
[telco-customer-churn-on-icp4d](https://github.com/IBM-Labs/telco-customer-churn-on-icp4d)
repository, which is published under the Apache License 2.0. IBM does not state terms for the data
file separately; [`data/README.md`](data/README.md) records the source, the terms and that
uncertainty.

## 👨‍💻 Author

**Pranav**

---

## ⭐ Final Thought

> Machine Learning is not about predicting correctly.
> It is about making the **right decision at the right cost**.
