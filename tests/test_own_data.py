"""Stage 2: the decision for any company's file (docs/STAGE2_PLAN.md, "Rules for the visitor's file")."""
import json

import numpy as np
import pandas as pd
import pytest
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import train_test_split

from churn_intel import own_data as od
from churn_intel.config import RANDOM_STATE, TEST_SIZE


def gym(n=1500, seed=3) -> pd.DataFrame:
    """An unrelated company with nothing in common with the telecom columns."""
    rng = np.random.default_rng(seed)
    visits = rng.poisson(6, n)
    plan = rng.choice(["basic", "plus", "family"], n, p=[0.5, 0.3, 0.2])
    fee = np.round(rng.normal(35, 8, n), 2)
    p = 1 / (1 + np.exp(-(0.6 - 0.45 * visits + 0.9 * (plan == "basic") + 0.02 * (fee - 35))))
    gone = rng.random(n) < p
    return pd.DataFrame({
        "member no": np.arange(n) + 70_000,
        "Visits last month": visits,
        "Plan": plan,
        "Fee": fee,
        "Country": "NL",
        "Note": [f"note {i % 90}" for i in range(n)],
        "Status": np.where(gone, "cancelled", "active"),
    })


def read(df: pd.DataFrame, sep=",") -> pd.DataFrame:
    return od.read_file(df.to_csv(index=False, sep=sep).encode())


USED = ["Visits last month", "Plan", "Fee"]


@pytest.fixture(scope="module")
def result():
    X, y, _ = od.prepare(read(gym()), "Status", "cancelled", USED)
    return X, y, od.analyse(X, y, 200, 10, 0.3)


# ── Reading ──────────────────────────────────────────────────────────────────
def test_separators_accents_and_decimal_commas_read_the_same():
    df = gym(600)
    plain = od.prepare(read(df), "Status", "cancelled", USED)[0]
    german = df.assign(Fee=df["Fee"].map(lambda v: f"{v:.2f}".replace(".", ",")))
    other = od.prepare(read(german, ";"), "Status", "cancelled", USED)[0]
    pd.testing.assert_frame_equal(plain, other)
    assert list(od.read_file("Preis €;Año\n1;2\n".encode("cp1252")).columns) == ["Preis €", "Año"]
    assert list(od.read_file("\ufeffa,b\n1,2\n".encode()).columns) == ["a", "b"]


def test_a_comma_in_a_comma_file_is_not_a_decimal_comma():
    df = od.read_file(b'a,b\n"1,250",x\n"2,500",y\n')
    assert od.describe(df)[0]["kind"] == "text"


@pytest.mark.parametrize("content, words", [
    (b"a,b\n" + b"1,2\n" * 5_000_001, "larger than 20 MB"),
    (b"PK\x03\x04\x00\x00", "not a CSV"),
    (b"", "two column names"),
    (b"just one column\n1\n", "two column names"),
    (b"a,b\n1,2\n1,2,3,\"4\n", "could not be read"),
    (b" a,a \n1,2\n", "Two columns are called"),
    (b"a,b,a\n1,2,3\n", "Two columns are called"),
    (b"fee,plan\n12,50,x\n13,75,y\n", "more cells than the first line has names"),
    (b"a" * 200_000 + b",b\n1,2\n", "could not be read"),
], ids=["large", "spreadsheet", "empty", "one-column", "broken", "same-name", "exactly-the-same-name",
        "decimal-commas-in-a-comma-file", "endless-name"])
def test_unreadable_files_are_refused_with_the_reason(content, words):
    with pytest.raises(od.OwnDataError, match=words):
        od.read_file(content)


def test_empty_cells_at_the_end_of_every_line_lose_nothing():
    df = od.read_file(b"a,b\n1,2, ,\n3,4,,\n")
    assert df.to_dict("list") == {"a": ["1", "3"], "b": ["2", "4"]}
    assert len(od.read_file(b"a,b,,\n1,2,,\n").columns) == 4  # nameless columns are not "the same name"
    # A name may hold a line break, so the header can be longer than the first line of the file.
    assert od.read_file(b'a,"b\nc",d\n1,2,3,\n4,5,6,\n').to_dict("list") == {
        "a": ["1", "4"], "b\nc": ["2", "5"], "d": ["3", "6"]}


# ── Columns ──────────────────────────────────────────────────────────────────
def test_columns_left_out_by_default_each_with_its_reason():
    reasons = {c["name"]: c["leave_out"] for c in od.describe(read(gym()))}
    assert reasons == {"member no": "identifier", "Visits last month": None, "Plan": None, "Fee": None,
                       "Country": "one_value", "Note": "many_texts", "Status": None}


def test_a_measured_number_that_never_repeats_is_not_an_identifier():
    df = read(pd.DataFrame({"weight": np.linspace(50, 99.5, 600), "x": ["a", "b"] * 300}))
    assert od.describe(df)[0]["leave_out"] is None


def test_one_word_keeps_a_column_as_text_and_empty_words_do_not():
    df = od.read_file(b"a,b,c\n1,1,\n2,NA,\nmany,null,x\n")
    assert [(c["kind"], c["missing"]) for c in od.describe(df)] == [("text", 0), ("number", 2), ("text", 2)]
    assert od.describe(df)[2]["leave_out"] is None  # filled or not is information


# ── Who left ─────────────────────────────────────────────────────────────────
def test_rows_without_an_answer_are_counted_not_hidden():
    df = gym()
    df.loc[:49, "Status"] = ""
    df.loc[50:59, "Status"] = "paused"
    X, y, report = od.prepare(read(df), "Status", "cancelled", USED)
    assert (report["rows"], report["used"], report["without_answer"]) == (1500, 1450, 50)
    assert len(X) == len(y) == 1450 and y.sum() == report["leavers"] == (df["Status"] == "cancelled").sum()
    assert report["counted_as_stayed"] == ["active", "paused"]


@pytest.mark.parametrize("change, words", [
    (lambda d: d.head(499), "At least 500 are needed"),
    (lambda d: d.assign(Status=["cancelled"] * 99 + ["active"] * 1401), "99 customers left"),
    (lambda d: d.assign(Status=["active"] * 99 + ["cancelled"] * 1401), "99 customers stayed"),
])
def test_too_few_customers_are_refused(change, words):
    with pytest.raises(od.OwnDataError, match=words):
        od.prepare(read(change(gym())), "Status", "cancelled", USED)


@pytest.mark.parametrize("columns, words", [
    ([], "at least one"), (["Status"], "says who left"), (["Nope"], "no column")])
def test_impossible_choices_are_refused(columns, words):
    with pytest.raises(od.OwnDataError, match=words):
        od.prepare(read(gym()), "Status", "cancelled", columns)


def test_columns_that_give_the_answer_away_are_named():
    df = gym()
    gone = df["Status"] == "cancelled"
    df["cancel date"] = [f"2026-{i % 12 + 1:02}-{i % 28 + 1:02}" if g else "" for i, g in enumerate(gone)]
    df["final bill"] = np.where(gone, 0, df["Fee"])
    df["id text"] = [f"m{i}" for i in range(len(df))]  # unique: must not look perfect
    X, y, _ = od.prepare(read(df), "Status", "cancelled", USED + ["cancel date", "final bill", "id text"])
    assert [s["name"] for s in od.suspicious(X, y)] == ["cancel date", "final bill"]


# ── Result ───────────────────────────────────────────────────────────────────
def test_the_model_learns_what_the_file_holds(result):
    X, y, r = result
    # The probabilities the file was made with: no model can rank better, except by luck.
    best = roc_auc_score(y, -0.45 * X["Visits last month"] + 0.9 * (X["Plan"] == "basic") + 0.02 * X["Fee"])
    assert next(m for m in r["models"] if m["name"] == r["model"])["auc_mean"] == pytest.approx(best, abs=0.01)
    assert r["held_out"]["roc_auc"] == pytest.approx(best, abs=0.05)
    assert r["drivers"][0]["column"] == "Visits last month"
    assert {d["column"] for d in r["drivers"]} == set(USED)
    assert len(r["validation"]["y_true"]) + r["held_out"]["customers"] == len(y)
    assert r["reliability"]["max_gap"] < 0.1


def test_the_decision_follows_the_amounts(result):
    X, y, r = result
    assert r["threshold"] == pytest.approx(0.17)  # 10 / (0.3 * 200), on the 0.01 grid
    d = r["decision"]
    assert d["profit"] == pytest.approx(d["tp"] * 0.3 * 200 - d["contacted"] * 10)
    assert d["interval"][0] < d["profit"] < d["interval"][1]
    p = np.array(r["validation"]["probs"])
    assert d["contacted"] == (p >= r["threshold"]).sum()


def test_the_result_is_plain_json(result):
    assert json.loads(json.dumps(result[2], allow_nan=False)) == result[2]


def test_it_repeats(result):
    X, y, r = result
    assert od.analyse(X, y, 200, 10, 0.3) == r


def test_an_offer_that_never_pays_contacts_nobody(result):
    X, y, _ = result
    r = od.analyse(X, y, 20, 10, 0.3)
    assert r["break_even"] is None and r["decision"]["contacted"] == 0 and r["decision"]["profit"] == 0
    json.dumps(r, allow_nan=False)


def test_gaps_in_the_numbers_are_kept_and_used():
    df = gym()
    gone = (df["Status"] == "cancelled").to_numpy()
    rng = np.random.default_rng(1)
    df["Age"] = np.where(rng.random(len(df)) < np.where(gone, 0.7, 0.1), "", "40").astype(object)
    X, y, report = od.prepare(read(df), "Status", "cancelled", USED + ["Age"])
    assert report["used"] == len(df)
    # A column whose only number ends up among the held-out customers: nothing to learn from.
    held_out = train_test_split(X, y, test_size=TEST_SIZE, random_state=RANDOM_STATE, stratify=y)[1].index
    X["Rare"] = np.nan
    X.loc[held_out[0], "Rare"] = 1.0
    r = od.analyse(X, y, 200, 10, 0.3)
    assert "Age" in [d["column"] for d in r["drivers"][:2]]
    assert {d["column"]: d["effect"] for d in r["drivers"]}["Rare"] == 0


def test_a_tree_shows_no_drivers():
    """Two columns that only matter together: a line cannot separate them, a tree can."""
    rng = np.random.default_rng(0)
    a, b = rng.random(2000), rng.random(2000)
    y = ((a > 0.5) != (b > 0.5)) ^ (rng.random(2000) < 0.1)
    df = read(pd.DataFrame({"a": a.round(4), "b": b.round(4), "left": np.where(y, "1", "0")}))
    r = od.analyse(*od.prepare(df, "left", "1", ["a", "b"])[:2], 200, 10, 0.3)
    assert r["model"] == "Decision Tree" and r["drivers"] is None


def test_the_telecom_file_works_like_any_other():
    with open("data/telco_churn.csv", "rb") as f:
        df = od.read_file(f.read())
    columns = [c["name"] for c in od.describe(df) if not c["leave_out"] and c["name"] != "Churn"]
    assert len(columns) == 19 and "customerID" not in columns
    X, y, report = od.prepare(df, "Churn", "Yes", columns)
    assert report["used"] == 7043 and od.suspicious(X, y) == []
    assert X["TotalCharges"].isna().sum() == 11
    r = od.analyse(X, y, 730, 39, 0.3)
    assert r["model"] == "Logistic Regression"
    assert r["held_out"]["roc_auc"] == pytest.approx(0.8453, abs=0.01)  # the live model's figure


# ── Session: what the web worker calls ───────────────────────────────────────
def test_a_session_gives_the_same_answers_as_json(result):
    s = od.Session()
    content = gym().to_csv(index=False).encode()
    assert json.loads(s.read(content))["rows"] == 1500
    assert {v["value"] for v in json.loads(s.values("Status"))} == {"cancelled", "active"}
    report = json.loads(s.check("Status", "cancelled", json.dumps(USED)))
    assert report["repeated"] == 0 and report["suspicious"] == []
    steps = []
    assert json.loads(s.train(200, 10, 0.3, steps.append)) == result[2]
    assert steps == ["Logistic Regression", "Decision Tree", "Final model", "Decision"]


def test_a_refused_choice_cannot_be_trained_on():
    s = od.Session()
    s.read(gym().to_csv(index=False).encode())
    s.check("Status", "cancelled", json.dumps(USED))
    with pytest.raises(od.OwnDataError):
        s.check("Status", "cancelled", "[]")
    with pytest.raises(od.OwnDataError, match="Choose the columns first"):
        s.train(200, 10, 0.3)


def test_repeated_customers_are_counted():
    df = gym()
    twice = pd.concat([df, df.head(200)])
    assert od.prepare(read(twice), "Status", "cancelled", USED)[2]["repeated"] == 200


# ── Current customers ────────────────────────────────────────────────────────
@pytest.fixture(scope="module")
def session():
    s = od.Session()
    s.read(gym().to_csv(index=False).encode())
    s.check("Status", "cancelled", json.dumps(USED))
    s.train(200, 10, 0.3)
    return s


def score(session, df, sep=",") -> dict:
    return json.loads(session.score(df.to_csv(index=False, sep=sep).encode()))


def held_out_rows() -> pd.DataFrame:
    df = gym()
    return train_test_split(df, test_size=TEST_SIZE, random_state=RANDOM_STATE,
                            stratify=df["Status"] == "cancelled")[1]


def test_a_second_file_gets_the_probabilities_of_the_checked_model(session, result):
    rows = held_out_rows()
    got = score(session, rows.drop(columns="Status"))
    aside = result[2]["held_out"]
    assert roc_auc_score(rows["Status"] == "cancelled", got["probs"]) == pytest.approx(aside["roc_auc"], abs=1e-4)
    assert sum(p >= result[2]["threshold"] for p in got["probs"]) == aside["contacted"]
    assert (got["rows"], got["left_already"], got["unknown"]) == (len(rows), 0, [])
    # The order of the columns and the way of writing numbers do not matter.
    other = rows[["Fee", "Plan", "member no", "Visits last month"]]
    other = other.assign(Fee=other["Fee"].map(lambda v: str(v).replace(".", ",")))
    assert score(session, other, ";")["probs"] == got["probs"]


def test_customers_who_already_left_are_not_on_the_list(session):
    rows = held_out_rows()
    got = score(session, rows)
    assert got["left_already"] == (rows["Status"] == "cancelled").sum() > 0
    assert len(got["probs"]) == (rows["Status"] == "active").sum()
    with pytest.raises(od.OwnDataError, match="no current customers"):
        score(session, rows[rows["Status"] == "cancelled"])
    with pytest.raises(od.OwnDataError, match="no current customers"):
        score(session, rows.head(0))


def test_every_missing_column_is_named(session):
    with pytest.raises(od.OwnDataError, match="no column “Visits last month”, “Fee”"):
        score(session, gym().drop(columns=["Visits last month", "Fee"]))


def test_cells_the_model_does_not_know_are_reported(session):
    rows = gym(20, seed=5).drop(columns="Status")
    rows["Visits last month"], rows["Fee"], rows["Plan"] = 5, 35, "basic"
    rows = rows.astype(object)
    rows.loc[0, "Plan"], rows.loc[1:3, "Plan"] = "", "gold"
    rows.loc[0:1, "Fee"], rows.loc[2, "Fee"] = "free", ""
    rows.loc[4:5, "Fee"] = [3500, -3500]
    got = score(session, rows)
    assert got["unknown"] == [
        {"name": "Plan", "new": 3, "empty": 1, "outside": 0, "examples": ["gold"]},
        {"name": "Fee", "new": 2, "empty": 1, "outside": 2, "examples": ["free"]},
    ]
    assert len(got["probs"]) == 20  # one word did not turn the column of numbers into text


def test_known_means_known_to_the_model_not_seen_in_the_first_file():
    """A value that only customers in the check had was never learned from."""
    df = gym().astype(object)
    df.loc[held_out_rows().index[0], "Plan"] = "gold"
    df.loc[held_out_rows().index[1], "Plan"] = ""
    s = od.Session()
    s.read(df.to_csv(index=False).encode())
    s.check("Status", "cancelled", json.dumps(["Plan"]))
    s.train(200, 10, 0.3)
    [plan] = score(s, df.assign(Status="active"))["unknown"]
    assert (plan["new"], plan["empty"], plan["examples"]) == (1, 1, ["gold"])


def test_gaps_like_those_in_training_are_not_reported_and_numbers_alone_are_enough():
    df = gym().astype(object)
    df.loc[::10, "Fee"] = ""
    s = od.Session()
    s.read(df.to_csv(index=False).encode())
    s.check("Status", "cancelled", json.dumps(["Fee", "Visits last month"]))
    s.train(200, 10, 0.3)
    assert score(s, df.head(50))["unknown"] == []


def test_the_list_holds_the_right_customers_most_likely_first(session):
    rows = held_out_rows().drop(columns="Status")
    probs = dict(zip(rows["member no"].astype(str), score(session, rows)["probs"]))
    out = od.read_file(json.loads(session.contacts(0.4)).encode())
    assert list(out.columns) == ["Churn probability", *rows.columns]
    assert set(out["member no"]) == {m for m, p in probs.items() if p >= 0.4}
    assert 0 < len(out) < len(rows)
    assert [f"{probs[m]:.4f}" for m in out["member no"]] == list(out["Churn probability"])
    assert list(out["Churn probability"]) == sorted(out["Churn probability"], reverse=True)
    assert json.loads(session.contacts(1.0)).splitlines()[1:] == []


def test_formulas_are_made_harmless_and_everything_else_is_kept(session):
    cells = ['=HYPERLINK("http://x","y")', "+1+cmd|' /C calc'!A0", "-2+3", "@SUM(A1)", "＝1+1", "\t=1+1",
             "-5", "+31612345678", "-12,50", "a=b", 'say "hi"; bye', "two\nlines", "Ünal", "-", "+31 6 123"]
    rows = gym(len(cells)).drop(columns="Status").rename(columns={"Note": "=1+1"})
    rows["=1+1"] = cells
    rows["Churn probability"] = "theirs"
    rows["Fee"] = "12,5"
    score(session, rows, ";")
    text = json.loads(session.contacts(0.0))
    assert text.startswith("\ufeffChurn probability (new);member no;")
    out = od.read_file(text.encode())
    assert out.attrs["decimal_comma"] and out["Churn probability (new)"].str.contains(",").all()
    out = out.set_index(out["member no"].astype(int)).loc[rows["member no"]]
    want = ["'" + c.strip() for c in cells[:6]] + cells[6:13] + ["'-", "'+31 6 123"]
    assert list(out["'=1+1"]) == want


@pytest.mark.parametrize("cell, want", [
    ("a;=1+1", "a;'=1+1"), ("a,=1+1", "a,'=1+1"), ("a\t@x", "a\t'@x"), ("a|-2+3", "a|'-2+3"), ("a\n=1", "a\n'=1"),
    ('a; "=1+1"', "a; \"'=1+1\""), ("=1;=2", "'=1;'=2"), ("-1,=2", "'-1,'=2"), ("a;-5;+3,2", "a;-5;+3,2"),
    ("-2 +cmd|x", "'-2 +cmd|x"), ("'=1", "'=1"), ("x=1; y-2", "x=1; y-2"), ("me@example.com", "me@example.com"),
])
def test_a_formula_is_also_harmless_where_another_spreadsheet_would_split(cell, want):
    assert od._harmless(cell) == want


def test_the_list_needs_a_model_and_a_file():
    s = od.Session()
    content = gym().to_csv(index=False).encode()
    s.read(content)
    s.check("Status", "cancelled", json.dumps(USED))
    with pytest.raises(od.OwnDataError, match="Train the model first"):
        s.score(content)
    s.train(200, 10, 0.3)
    with pytest.raises(od.OwnDataError, match="current customers first"):
        s.contacts(0.5)
    s.score(content)
    # Another file that is refused must not leave the list of the one before.
    with pytest.raises(od.OwnDataError):
        s.score(b"a,b\n1,2\n")
    with pytest.raises(od.OwnDataError, match="current customers first"):
        s.contacts(0.5)
    s.score(content)
    s.check("Status", "cancelled", json.dumps(["Plan"]))
    with pytest.raises(od.OwnDataError, match="Train the model first"):
        s.score(content)
