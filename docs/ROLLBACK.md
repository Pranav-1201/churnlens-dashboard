# Rollback — the way back out

Last known-good: `main` at `805ede1f` (merge of PR #53, live on both hosts on 2026-12-28). The rollback of the API was drilled on 2026-12-24: 51 seconds. The website's was drilled on 2026-12-27: 7 seconds (section 4).

## 1. Undo a merged PR (code)
```
git fetch
git checkout main && git pull --ff-only
git revert -m 1 <merge-commit-sha>        # new commit; never rewrite published history
git push origin <branch> ; open a PR ; wait for CI
```
`-m 1` keeps the mainline as the parent. Re-run `docs/TEST_CHECKLIST.md` items 1, 2, 9 afterwards.

## 2. Restore the model artifact
The deployed artifact is `models/churn_model.pkl` (+ metadata inside it: `git_commit`, `trained_at`, `sklearn_version`).
```
git log --oneline -- models/churn_model.pkl          # find the last good version
git checkout <good-sha> -- models/churn_model.pkl
```
Then check `/health` shows the expected `artifact_git_commit` and `/predict` returns a sane response. The pickle pins `sklearn` 1.8.0 and `churn_intel.features.engineer_features`; restoring an old artifact onto renamed code fails at load.

## 3. Roll back a container / hosted release
Tag every image with the git SHA (`GIT_SHA` build arg) and keep the previous tag. Rolling back = redeploy the previous tag; confirm `/health` `app_git_commit` equals the old SHA. Hosts with one-click rollback should be used instead of rebuilding.

**API (Render):** service `churnlens-api`, Events, "Rollback" beside the deployment to return to, then "Rollback to this deploy". This turns Auto-Deploy **off**. After the repair is merged, set Settings, Auto-Deploy back to "On Commit", or later merges will not reach the API.

**Website (Cloudflare Pages):** project `churnlens`, Deployments, the menu of an earlier production deployment, "Rollback to this deployment". Automatic deployments stay on, so the next merge replaces the old version. Until the repair is merged, merge nothing else.

If a change touched both the model and the results file, roll back both hosts, so that they describe the same model.

## 4. Drill (do once, record the result here)
1. Deploy a deliberately harmless change (e.g. a version string). 2. Roll back using section 3. 3. Confirm `/health` reports the previous commit and `/predict` still returns the baseline value from `TEST_CHECKLIST.md` #7. 4. Write the date, the time it took, and anything that surprised you below.

Drill log:

- 2026-12-24, API on Render, from `096e1cd` to `aa87b2f` (same API code, so no visitor could notice). 51 seconds from the click until `/health` reported the old commit; no health check failed in between; `/predict` with `{}` returned 0.5547. Surprise: the rollback turned Auto-Deploy off; it was turned on again.
- 2026-12-27, website on Cloudflare Pages, from `db56aec` to `df8b607` (same pages, older build tools) and back. 7 seconds from the click until the old version was served. One request per second during the drill, 47 in all: every one answered 200. Surprise: unlike Render, automatic deployments stayed on.

## 5. After any rollback
Add a `docs/DECISIONS.md` entry (what failed, what was reverted, evidence) and a trace file under `docs/traces/`.
