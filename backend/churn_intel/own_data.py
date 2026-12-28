"""own_data.py — the churn decision for any company's customer file (docs/STAGE2_PLAN.md).

Runs in the visitor's browser (Pyodide) and in the tests. The file never reaches a server.

features.py is not used: the live model needs it unchanged, and its rules only fit the
telecom file. Validation, calibration, model choice and the profit rule are the same
functions as in pipeline.py.

    read_file     bytes -> table of text
    describe      what is in each column, and which columns to leave out by default
    target_values the values of the column that says who left
    prepare       checked table, 0/1 labels, and a report of the rows left out
    suspicious    columns that give the answer away
    analyse       everything the result page shows
    score         current customers from a second file, and the cells the model does not know
    contact_list  who to contact, as a CSV file
    Session       the same steps for one file, JSON in and out, as the web worker calls them
"""

import csv
import io
import json
import re
import warnings

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier

from .calibration import apply_logistic, logistic_params, reliability
from .config import N_SPLITS, RANDOM_STATE, TEST_SIZE
from .decision import (
    baselines,
    bootstrap_decision,
    break_even_threshold,
    locked_threshold,
    profit_curve,
)
from .modeling import by_source_feature, select_model, shap_values_of, validate_model

MAX_BYTES = 20_000_000
MIN_ROWS = 500
MIN_PER_CLASS = 100
MAX_CATEGORIES = 50
SUSPICIOUS_AUC = 0.95
N_REPEATS = 5

#: Cells that mean "no value", compared in lower case.
NO_VALUE = {"", "na", "n/a", "nan", "null", "none", "#n/a"}
MISSING = "(no value)"


class OwnDataError(ValueError):
    """The file or the choices cannot be used. The message is written for the visitor."""


# ── Reading ──────────────────────────────────────────────────────────────────
def read_file(content: bytes) -> pd.DataFrame:
    """Every cell as stripped text, "" for no value. Nothing is converted or dropped."""
    if len(content) > MAX_BYTES:
        raise OwnDataError(f"The file is larger than {MAX_BYTES // 1_000_000} MB.")
    if b"\x00" in content[:4096]:
        raise OwnDataError("This is not a CSV file. In a spreadsheet, use “Save as” and choose CSV.")
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("cp1252", errors="replace")  # what Excel writes on Windows
    first = next(iter(text.splitlines()), "")
    try:
        counts = {s: len(next(csv.reader([first], delimiter=s), [])) for s in ",;\t|"}
        separator = max(counts, key=counts.get)
        if counts[separator] < 2:
            raise OwnDataError("The first line must hold at least two column names.")
        # Read again from the whole text: a quoted name may hold a line break.
        header = [name.strip() for name in next(csv.reader(io.StringIO(text), delimiter=separator))]
        # pandas would rename the second one to "name.1" and say nothing.
        twice = [name for name in header if name and header.count(name) > 1]
        if twice:
            raise OwnDataError(f"Two columns are called “{twice[0]}”. Give each column its own name.")
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            df = pd.read_csv(io.StringIO(text), sep=separator, dtype=str, keep_default_na=False,
                             index_col=False)
        # pandas drops the cells past the last name. Fine when all are empty (a separator at the
        # end of each line), but 12,50 in a comma file would become 12 and move every later cell.
        if any(issubclass(w.category, pd.errors.ParserWarning) for w in caught):
            for number, row in enumerate(csv.reader(io.StringIO(text), delimiter=separator), 1):
                if any(cell.strip() for cell in row[len(header):]):
                    raise OwnDataError(
                        f"Row {number} has more cells than the first line has names. If numbers are "
                        "written like 12,50, save the file with semicolons between the columns.")
    except (pd.errors.ParserError, pd.errors.EmptyDataError, csv.Error) as e:
        raise OwnDataError(f"The file could not be read as a table: {e}") from e
    df = df.fillna("").apply(lambda c: c.str.strip())  # a short line leaves cells without text
    df.columns = [str(c).strip() for c in df.columns]
    df = df[(df != "").any(axis=1)].reset_index(drop=True)
    df.attrs["separator"] = separator
    # A semicolon file usually comes from a country that writes 12,5 for 12.5.
    df.attrs["decimal_comma"] = separator == ";"
    return df


def _has_value(col: pd.Series) -> pd.Series:
    return ~col.str.lower().isin(NO_VALUE)


def _numbers(col: pd.Series, decimal_comma: bool) -> pd.Series:
    """The column as numbers; what is not a finite number becomes NaN."""
    if decimal_comma:
        col = col.str.replace(",", ".", regex=False)
    out = pd.to_numeric(col.where(_has_value(col)), errors="coerce").astype(float)
    return out.where(np.isfinite(out))


def _typed(df: pd.DataFrame, kinds: dict[str, str]) -> pd.DataFrame:
    """The columns in `kinds`, in that order, as the model takes them."""
    comma = df.attrs.get("decimal_comma", False)
    return pd.DataFrame({
        c: _numbers(df[c], comma) if kind == "number"
        else df[c].where(_has_value(df[c]), MISSING).astype(object)
        for c, kind in kinds.items()
    })


# ── Columns ──────────────────────────────────────────────────────────────────
def describe(df: pd.DataFrame) -> list[dict]:
    """One entry per column. `leave_out` is None or the reason to leave it out by default.

    "number" needs every filled cell to be a number: one word in the column makes it text,
    so that nothing the visitor wrote is dropped without a word.
    """
    comma = df.attrs.get("decimal_comma", False)
    out = []
    for name in df.columns:
        col = df[name]
        filled = col[_has_value(col)]
        distinct = int(filled.nunique())
        numbers = _numbers(filled, comma)
        number = distinct > 0 and bool(numbers.notna().all())
        whole = number and bool((numbers % 1 == 0).all())
        every_row_differs = distinct == len(filled) and distinct > MAX_CATEGORIES
        if distinct + (len(filled) < len(col)) < 2:
            reason = "one_value"
        elif every_row_differs and (whole or not number):
            reason = "identifier"
        elif not number and distinct > MAX_CATEGORIES:
            reason = "many_texts"
        else:
            reason = None
        out.append({
            "name": name,
            "kind": "number" if number else "text",
            "distinct": distinct,
            "missing": int(len(col) - len(filled)),
            "examples": [str(v) for v in filled.drop_duplicates().head(3)],
            "leave_out": reason,
        })
    return out


def target_values(df: pd.DataFrame, target: str) -> list[dict]:
    """The values of a column with their counts, most frequent first."""
    col = df[target]
    counts = col[_has_value(col)].value_counts()
    return [{"value": str(v), "count": int(n)} for v, n in counts.items()]


def prepare(df: pd.DataFrame, target: str, left: str, columns: list[str]):
    """(X, y, report). Every row with a value in `target` is used; the others are counted."""
    if target not in df.columns:
        raise OwnDataError(f"The file has no column “{target}”.")
    unknown = [c for c in columns if c not in df.columns]
    if unknown:
        raise OwnDataError(f"The file has no column “{unknown[0]}”.")
    if target in columns:
        raise OwnDataError(f"“{target}” says who left, so it cannot also be used to predict it.")
    if not columns:
        raise OwnDataError("Choose at least one column to predict from.")
    known = _has_value(df[target])
    used = df[known].reset_index(drop=True)
    y = (used[target] == left).to_numpy().astype(int)
    leavers, stayers = int(y.sum()), int(len(y) - y.sum())
    if len(y) < MIN_ROWS:
        raise OwnDataError(f"{len(y):,} customers can be used. At least {MIN_ROWS} are needed.")
    if leavers < MIN_PER_CLASS:
        raise OwnDataError(f"{leavers:,} customers left. At least {MIN_PER_CLASS} are needed.")
    if stayers < MIN_PER_CLASS:
        raise OwnDataError(f"{stayers:,} customers stayed. At least {MIN_PER_CLASS} are needed.")

    kinds = {c["name"]: c["kind"] for c in describe(df[list(columns)])}
    return _typed(used, kinds), y, {
        "rows": len(df),
        "used": len(y),
        # The same customer twice could be in training and in the check, which flatters the model.
        "repeated": int(used.duplicated().sum()),
        "without_answer": int((~known).sum()),
        "leavers": leavers,
        "stayers": stayers,
        "counted_as_stayed": [v["value"] for v in target_values(df, target) if v["value"] != left],
    }


def suspicious(X: pd.DataFrame, y: np.ndarray) -> list[dict]:
    """Columns that separate leavers from stayers almost perfectly on their own.

    Each value (numbers: each of 20 equal groups) is scored by its share of leavers among
    the OTHER folds, so a column of unique texts does not look perfect by itself. An empty
    cell counts as a value: a cancellation date is filled in for leavers only.
    """
    folds = StratifiedKFold(n_splits=N_SPLITS, shuffle=True, random_state=RANDOM_STATE)
    out = []
    for name in X.columns:
        col = X[name]
        if pd.api.types.is_numeric_dtype(col):
            groups = pd.qcut(col, 20, labels=False, duplicates="drop") if col.nunique() > 20 else col
            groups = groups.fillna(np.inf)
        else:
            groups = col
        codes = pd.factorize(groups)[0]
        size = codes.max() + 1
        score = np.empty(len(y))
        for fit, held in folds.split(codes, y):
            n = np.bincount(codes[fit], minlength=size)
            hits = np.bincount(codes[fit], weights=y[fit], minlength=size)
            score[held] = ((hits + y[fit].mean()) / (n + 1))[codes[held]]
        auc = float(roc_auc_score(y, score))
        if auc > SUSPICIOUS_AUC:
            out.append({"name": name, "auc": round(auc, 4)})
    return out


# ── Model ────────────────────────────────────────────────────────────────────
def _pipeline(X: pd.DataFrame, estimator) -> Pipeline:
    numbers = [c for c in X.columns if pd.api.types.is_numeric_dtype(X[c])]
    texts = [c for c in X.columns if c not in numbers]
    return Pipeline([
        ("encode", ColumnTransformer([
            ("num", Pipeline([
                ("fill", SimpleImputer(strategy="median", keep_empty_features=True)),
                ("scale", StandardScaler()),
            ]), numbers),
            # Whether a number is missing can say something about the customer.
            ("gap", _Gaps(), [c for c in numbers if X[c].isna().any()]),
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), texts),
        ])),
        ("model", estimator),
    ])


class _Gaps(SimpleImputer):
    """1 where a number is missing, else 0. Same columns out as in."""

    def fit(self, X, y=None):
        self.n_features_in_ = X.shape[1]
        return self

    def transform(self, X):
        return np.asarray(pd.isna(X), dtype=float)

    def fit_transform(self, X, y=None, **_):
        return self.fit(X).transform(X)


def _sources(encoder: ColumnTransformer) -> list[str]:
    """For each input of the final model, the visitor's column it came from."""
    out = []
    for name, step, columns in encoder.transformers_:
        if name == "cat" and len(columns):
            for column, categories in zip(columns, step.categories_):
                out += [column] * len(categories)
        elif name in ("num", "gap"):
            out += list(columns)
    return out


def _drivers(model: Pipeline, X_train: pd.DataFrame):
    """Mean size of each column's effect, in log-odds. None for a tree (see the plan)."""
    if not isinstance(model.named_steps["model"], LogisticRegression):
        return None
    encoded = model.named_steps["encode"].transform(X_train)
    effects = shap_values_of(model.named_steps["model"], encoded, encoded)
    effects, names = by_source_feature(effects, _sources(model.named_steps["encode"]))
    size = np.abs(effects).mean(axis=0)
    return [{"column": n, "effect": round(float(v), 6)}
            for n, v in sorted(zip(names, size), key=lambda p: -p[1])]


def analyse(X: pd.DataFrame, y: np.ndarray, value: float, offer_cost: float, save_rate: float,
            progress=lambda step: None) -> dict:
    """Train, choose, calibrate and decide. The rules are those of pipeline.run_pipeline."""
    return _train(X, y, value, offer_cost, save_rate, progress)[0]


def _train(X, y, value, offer_cost, save_rate, progress) -> tuple[dict, dict]:
    """The result, and what `score` needs to use the same model on other customers."""
    threshold = locked_threshold(value, offer_cost, save_rate)  # also checks the three amounts
    line = break_even_threshold(value, offer_cost, save_rate)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=TEST_SIZE, random_state=RANDOM_STATE, stratify=y)

    def logistic():
        return _pipeline(X_train, LogisticRegression(max_iter=1000, class_weight="balanced"))

    def tree():
        return _pipeline(X_train, DecisionTreeClassifier(
            max_depth=6, min_samples_split=10, min_samples_leaf=5,
            class_weight="balanced", random_state=RANDOM_STATE))

    builders = {"Logistic Regression": logistic, "Decision Tree": tree}
    models, validated = [], {}
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for name, builder in builders.items():
            progress(name)
            val = validated[name] = validate_model(builder, X_train, y_train, N_REPEATS)
            models.append({
                "name": name,
                "log_loss_mean": round(float(np.mean(val["log_losses"])), 5),
                "log_loss_std": round(float(np.std(val["log_losses"])), 5),
                "auc_mean": round(float(np.mean(val["aucs"])), 4),
            })
        best = select_model(models)["name"]
        progress("Final model")
        model = builders[best]().fit(X_train, y_train)

    raw, probs = validated[best]["raw"], validated[best]["probs"]
    calibration = logistic_params(raw, y_train)
    held_out = apply_logistic(model.predict_proba(X_test)[:, 1], calibration)
    progress("Decision")

    def at_threshold(labels, p):
        return {**profit_curve(labels, p, value, offer_cost, save_rate, [threshold])[0],
                "contact_everybody": baselines(labels, value, offer_cost, save_rate)["contact_everybody"]}

    return {
        "model": best,
        "models": models,
        "threshold": threshold,
        "break_even": line if np.isfinite(line) else None,
        "decision": {
            **at_threshold(y_train, probs),
            "interval": bootstrap_decision(y_train, probs, value, offer_cost, save_rate,
                                           threshold)["profit"],
        },
        "reliability": reliability(y_train, probs),
        "held_out": {**at_threshold(y_test, held_out),
                     "customers": len(y_test),
                     "roc_auc": round(float(roc_auc_score(y_test, held_out)), 4),
                     "max_gap": reliability(y_test, held_out)["max_gap"]},
        "drivers": _drivers(model, X_train),
        # The page recomputes every curve from these when the visitor changes an amount.
        "validation": {"y_true": [int(v) for v in y_train], "probs": [float(p) for p in probs]},
    }, {"model": model, "calibration": calibration, "X_train": X_train}


# ── Current customers ────────────────────────────────────────────────────────
def score(trained: dict, df: pd.DataFrame, target: str, left: str):
    """(customers, probabilities, report) for a second file, with the model as it was trained.

    The model decides what a column is and which values it knows, not the second file: one
    odd cell must not turn a column of numbers into text.
    """
    X_train = trained["X_train"]
    missing = [c for c in X_train.columns if c not in df.columns]
    if missing:
        raise OwnDataError("This file has no column " + ", ".join(f"“{c}”" for c in missing)
                           + ". It needs every column the model uses, with the same names.")
    # An export often still holds those who left. They cannot be kept any more.
    gone = df[target] == left if target in df.columns else pd.Series(False, index=df.index)
    customers = df[~gone].reset_index(drop=True)
    if customers.empty:
        raise OwnDataError("This file holds no current customers.")
    X = _typed(customers, {c: "number" if pd.api.types.is_numeric_dtype(X_train[c]) else "text"
                           for c in X_train.columns})
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # unknown values: reported below
        raw = trained["model"].predict_proba(X)[:, 1]
    return customers, apply_logistic(raw, trained["calibration"]), {
        "rows": len(df),
        "left_already": int(gone.sum()),
        "unknown": [u for c in X.columns if (u := _unknown(customers[c], X[c], X_train[c]))],
    }


def _unknown(cells: pd.Series, col: pd.Series, known: pd.Series) -> dict | None:
    """What the training customers did not have in this column, or None."""
    filled = _has_value(cells)
    outside = 0
    if pd.api.types.is_numeric_dtype(known):
        new = filled & col.isna()
        gaps_known = bool(known.isna().any())
        outside = int(((col < known.min()) | (col > known.max())).sum())
    else:
        new = filled & ~col.isin(known.unique())
        gaps_known = MISSING in known.unique()
    empty = 0 if gaps_known else int((~filled).sum())
    if not (new.any() or empty or outside):
        return None
    return {"name": cells.name, "new": int(new.sum()), "empty": empty, "outside": outside,
            "examples": [str(v) for v in cells[new].drop_duplicates().head(3)]}


#: Where a spreadsheet would see a formula: at the start of a cell, and after any separator
#: inside it, because a spreadsheet in another country may split the file there. Also with the
#: wide signs of Asian keyboards. A plain number may start with a sign.
_FORMULA = re.compile(r'(^|[,;|\t\r\n])([ "]*)(?![+-][\d.,]+(?:$|[;|\t\r\n]))(?=[=+\-@＝＋－＠])')


def _harmless(cell: str) -> str:
    return _FORMULA.sub(r"\1\2'", cell)


def contact_list(customers: pd.DataFrame, probs: np.ndarray, threshold: float) -> str:
    """Everyone from `threshold` up, most likely to leave first, with all of their own columns.

    Written like the file it came from, so that the same spreadsheet opens it.
    """
    order = np.argsort(-probs, kind="stable")
    order = order[probs[order] >= threshold]
    name = "Churn probability"
    while name in customers.columns:
        name += " (new)"
    shown = [f"{p:.4f}" for p in probs[order]]
    if customers.attrs.get("decimal_comma", False):
        shown = [p.replace(".", ",") for p in shown]
    out = io.StringIO()
    writer = csv.writer(out, delimiter=customers.attrs.get("separator", ","))
    writer.writerow([name, *map(_harmless, customers.columns)])
    for p, row in zip(shown, customers.iloc[order].itertuples(index=False, name=None)):
        writer.writerow([p, *map(_harmless, row)])
    return "\ufeff" + out.getvalue()  # the mark tells Excel that accents are UTF-8


class Session:
    """One visitor's file, from reading to the result. Every answer is JSON text."""

    def __init__(self):
        self.df = self.X = self.y = self.who = self.trained = self.current = None

    def read(self, content: bytes) -> str:
        self.__init__()
        self.df = read_file(content)
        return self._answer({"rows": len(self.df), "columns": describe(self.df)})

    def values(self, target: str) -> str:
        return self._answer(target_values(self.df, target))

    def check(self, target: str, left: str, columns: str) -> str:
        """`columns` is a JSON list. A refusal leaves nothing to train on."""
        self.X = self.y = self.trained = self.current = None
        self.X, self.y, report = prepare(self.df, target, left, json.loads(columns))
        self.who = target, left
        return self._answer({**report, "suspicious": suspicious(self.X, self.y)})

    def train(self, value: float, offer_cost: float, save_rate: float, progress=lambda step: None) -> str:
        if self.X is None:
            raise OwnDataError("Choose the columns first.")
        self.trained = self.current = None
        result, self.trained = _train(self.X, self.y, value, offer_cost, save_rate, progress)
        return self._answer(result)

    def score(self, content: bytes) -> str:
        """A second file, of current customers. The first file and the model stay as they are."""
        self.current = None
        if self.trained is None:
            raise OwnDataError("Train the model first.")
        customers, probs, report = score(self.trained, read_file(content), *self.who)
        self.current = customers, probs
        return self._answer({**report, "probs": [float(p) for p in probs]})

    def contacts(self, threshold: float) -> str:
        """The contact list as the text of a CSV file."""
        if self.current is None:
            raise OwnDataError("Choose a file of current customers first.")
        return self._answer(contact_list(*self.current, threshold))

    @staticmethod
    def _answer(data) -> str:
        return json.dumps(data, allow_nan=False)
