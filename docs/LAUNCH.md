# Launch checklist

For the first public deployment (roadmap Phases 3 and 7). Work from top to bottom. An item is done when its evidence is written here, with the date. "You" is the maintainer.

## Before deploying

| # | Item | Who | Evidence |
|---|---|---|---|
| 1 | All five required checks are green on `main` | CI | Green on the head of each merged pull request (#26, #30, #31, #33, #34), 2026-12-24 |
| 2 | Accounts at the static host and the container host exist | You | |
| 3 | The accessibility check of Phase 5 reports no serious violation | CI (`e2e/accessibility.spec.ts`) | Added in PR #38, merged only when it passes |
| 4 | The About page has its contact details | Email and LinkedIn are there (2026-12-24). Open: a résumé without a phone number | |
| 5 | The GitHub repository description names the current model | You | 2026-12-24 |

## Settings

| # | Where | Setting |
|---|---|---|
| 6 | API | `CHURNLENS_ENV=production`, `CORS_ORIGINS=https://<site>`, build argument `GIT_SHA` |
| 7 | API | `CHURNLENS_TRUSTED_PROXIES=3` on Render, measured (see "The live API" below) |
| 8 | Website build | `VITE_API_BASE_URL=https://<api>`, `VITE_READ_ONLY=true`, `SITE_URL=https://<site>` |
| 9 | Website host | `/decide` answers with `decide.html`; an unknown address answers with `404.html` and status 404 |
| 10 | Website build | The Content-Security-Policy is written into every page and allows connections to `VITE_API_BASE_URL` only, so a new API address needs a new build (DEC-026) |

## After deploying, on the public address

| # | Check | Evidence |
|---|---|---|
| 11 | Both addresses use HTTPS, and HTTP redirects to it | |
| 12 | `/health` answers 200 with the expected `app_git_commit` and model name | 2026-12-24: `ccca8e9`, Logistic Regression |
| 13 | An `OPTIONS /predict` from the site's origin is allowed, from another origin it is not | |
| 14 | `/run-pipeline` and `/upload` are refused, and `/docs` is not served | 2026-12-24: 403, 403, 404 |
| 15 | Every page works on a phone and on a computer. A customer can be scored, also after the API has slept | |
| 16 | Time until the first score after sleep, and when awake | |
| 17 | A shared link shows its own answer, and its preview shows the picture | |
| 18 | The privacy page still describes what is stored, including at the hosts | |
| 19 | An uptime monitor asks `/health` and reaches you when it fails. Test it once | |
| 20 | A rollback was drilled and timed (`docs/ROLLBACK.md`, section 4) | |
| 21 | One week later: turn on HSTS | |

## The live API

Render, free plan (0.1 processor, 512 MB), Singapore, since 2026-12-24: `https://churnlens-api-46di.onrender.com`. The address without `-46di` belongs to somebody else. Settings: Docker, `backend/Dockerfile`, branch `main`, health check `/health`, and the variables `CHURNLENS_ENV=production`, `PORT=8000`, `CHURNLENS_TRUSTED_PROXIES=3`. `CORS_ORIGINS` follows when the website has its address.

- It is built from the public repository address without access to the GitHub account, so a merge does not deploy it. Use "Manual Deploy".
- Scoring while awake: 0.23 to 0.46 seconds in five requests, measured from India.
- Request limit: 300 requests in about 5 seconds, each with another forged `X-Forwarded-For`.

| `CHURNLENS_TRUSTED_PROXIES` | Allowed | Refused |
|---|---|---|
| 0 | 300 | 0 (the host's own proxies have many addresses) |
| 3 | 120 | 180 (the same without forged addresses) |
| 4 | 300 | 0 (the forged address is believed) |

So 3 is the visitor's own address. Measure again if the API gets its own domain or another host.
- Memory use is not shown on the free plan.

## Load

`scripts/load_test.py` runs in the CI job `e2e` against the API in production mode: 20 visitors at once for 15 seconds, each request from its own address, then one visitor who asks too often. It fails if a request fails, if the slowest 5% take over a second, or if the limit does not work.

First run, 2026-12-24, on a GitHub Actions machine: 1,042 answers (69 per second), none failed, half within 283 ms, 95% within 340 ms, slowest 485 ms. The visitor who asked 260 times was refused 140 times.

The free host has a fraction of a processor, so expect slower answers there. Do not run the script against it: a real host replaces the address header, so the request limit would refuse most of the test.
