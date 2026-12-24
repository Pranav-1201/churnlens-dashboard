import sys, time; sys.path.insert(0, "/app/backend")
T = time.time(); t = T
def lap(what):
    global t; n = time.time(); print(f"  {what}: {n - t:.1f} s"); t = n
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import roc_auc_score
from churn_intel.data import clean_data
from churn_intel.costs import derive_costs
from churn_intel.config import RANDOM_STATE, TEST_SIZE, SAVE_RATE
from churn_intel.features import build_model_pipeline
from churn_intel.modeling import validate_model
from churn_intel.calibration import reliability
from churn_intel.decision import locked_threshold, profit_curve, bootstrap_decision
lap("import")
df = pd.read_csv("/app/data/telco_churn.csv"); c = clean_data(df)
y = c["Churn"].values.astype(int); X = c.drop(columns=["Churn"])
a, b, ya, yb = train_test_split(X, y, test_size=TEST_SIZE, random_state=RANDOM_STATE, stratify=y)
V, C, _ = derive_costs(df.loc[a.index]); lap("read, clean, split")
lr = lambda: build_model_pipeline(LogisticRegression(max_iter=1000, class_weight="balanced"), scale_numeric=True)
dt = lambda: build_model_pipeline(DecisionTreeClassifier(max_depth=6, min_samples_split=10, min_samples_leaf=5, class_weight="balanced", random_state=RANDOM_STATE))
rf = lambda: build_model_pipeline(RandomForestClassifier(n_estimators=100, max_depth=8, class_weight="balanced", random_state=RANDOM_STATE))
for name, f, r in [("logistic regression, 1 x 5 folds", lr, 1), ("logistic regression, 5 x 5 folds", lr, 5), ("decision tree, 5 x 5 folds", dt, 5), ("random forest of 100, 1 x 5 folds", rf, 1)]:
    v = validate_model(f, a, ya, r); lap(name)
    th = locked_threshold(V, C, SAVE_RATE); p = profit_curve(ya, v["probs"], V, C, SAVE_RATE, grid=[th])[0]
    print("   ", dict(ll=round(np.mean(v["log_losses"]), 5), sd=round(np.std(v["log_losses"]), 5), auc=round(np.mean(v["aucs"]), 4), th=th, profit=round(p["profit"]), gap=reliability(ya, v["probs"])["max_gap"]))
    if name.startswith("logistic") and r == 5: keep = v
i = bootstrap_decision(ya, keep["probs"], V, C, SAVE_RATE, th); lap("bootstrap range"); print("   ", V, C, i["profit"])
m = lr().fit(a, ya); print("    test AUC", round(roc_auc_score(yb, m.predict_proba(b)[:, 1]), 4)); lap("final fit")
print("  all Python work:", round(time.time() - T, 1), "s")
