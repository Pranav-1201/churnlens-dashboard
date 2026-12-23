# Data files: source and terms

| File | What it is |
|---|---|
| `telco_churn.csv` | IBM's Telco customer churn sample: 7,043 customers, 21 columns. Unmodified. |
| `telco_demo_small.csv` | Derived by this project: 900 of those customers. In 55 rows a whole-number `MonthlyCharges` is written with a decimal (`60` became `60.0`). No other value differs. |

## Source

`telco_churn.csv` is the same file as `data/Telco-Customer-Churn.csv` in IBM's repository
[telco-customer-churn-on-icp4d](https://github.com/IBM-Labs/telco-customer-churn-on-icp4d),
checked on 2026-12-23: both have the git blob hash `3de7a612d1609f25f21a455bda77948729369002`.

## Terms

That repository is published under the Apache License 2.0. A copy is in
[`LICENSE-Apache-2.0.txt`](LICENSE-Apache-2.0.txt). The repository had no `NOTICE` file when checked.

**What is not certain:** IBM's README applies the license to "this code pattern" and does not
mention the data file separately. We rely on the repository's license because the file was
published inside it, and we found no other statement from IBM about the file.

The MIT License in the root of this project covers our code, not these files. This project is not
affiliated with or endorsed by IBM. If you hold rights in the data and want it removed, please open
an issue.
