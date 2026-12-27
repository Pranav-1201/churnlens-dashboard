# Launch checklist

For the first public deployment (roadmap Phases 3 and 7). Work from top to bottom. An item is done when its evidence is written here, with the date. "You" is the maintainer.

## Before deploying

| # | Item | Who | Evidence |
|---|---|---|---|
| 1 | All five required checks are green on `main` | CI | Green on the head of each merged pull request (#26, #30, #31, #33, #34), 2026-12-24 |
| 2 | Accounts at the static host and the container host exist | You | 2026-12-24: Cloudflare Pages and Render |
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
| 11 | Both addresses use HTTPS, and HTTP redirects to it | 2026-12-24: 301 on both |
| 12 | `/health` answers 200 with the expected `app_git_commit` and model name | 2026-12-24: `ccca8e9`, Logistic Regression |
| 13 | An `OPTIONS /predict` from the site's origin is allowed, from another origin it is not | 2026-12-24: 200 and 400 |
| 14 | `/run-pipeline` and `/upload` are refused, and `/docs` is not served | 2026-12-24: 403, 403, 404 |
| 15 | Every page works on a phone and on a computer. A customer can be scored, also after the API has slept | 2026-12-24: on a computer all pages, an old address, a shared link and one scoring; the maintainer checked it on a phone. Scoring after sleep was measured against the API (row 16), not in the page |
| 16 | Time until the first score after sleep, and when awake | 2026-12-24: 47.9 seconds after four hours, then 0.3 to 0.4. The page waits up to 90 seconds and says that the service is waking up. Waking can fail, see "The live API" |
| 17 | A shared link shows its own answer, and its preview shows the picture | 2026-12-24: `/decide?value=900&cost=40` opens with those numbers; the preview tags and the 1200 x 630 picture are served. Not tried in a messaging app |
| 18 | The privacy page still describes what is stored, including at the hosts | 2026-12-24: corrected. It names both hosts and the connection reports Cloudflare asks browsers for (`NEL` header); the service's own log holds the proxy's address, not the visitor's |
| 19 | An uptime monitor asks `/health` and reaches you when it fails. Test it once | 2026-12-25: UptimeRobot, free plan, every 5 minutes, email to the maintainer (see "Monitoring"). Tested with a wrong expected text: the email arrived within 2 minutes. The same evening it reported a real outage of the API |
| 20 | A rollback was drilled and timed (`docs/ROLLBACK.md`, section 4) | 2026-12-24, API: 51 seconds, no failed health check. 2026-12-27, website: 7 seconds, no failed request |
| 21 | One week later: turn on HSTS | 2026-12-27: nothing to do. Browsers already use HTTPS only for every `.dev` address (hstspreload.org lists `dev` as preloaded), and the site calls the API by a fixed `https://` address. Needed again only with another domain |

## The live API

Render, free plan (0.1 processor, 512 MB), Singapore, since 2026-12-24: `https://churnlens-api-46di.onrender.com`. The address without `-46di` belongs to somebody else. Settings: Docker, `backend/Dockerfile`, branch `main`, health check `/health`, and the variables `CHURNLENS_ENV=production`, `PORT=8000`, `CHURNLENS_TRUSTED_PROXIES=3`, `CORS_ORIGINS=https://churnlens.pages.dev`.

- Every merge to `main` deploys it.
- Scoring while awake: 0.23 to 0.46 seconds in five requests, measured from India.
- Request limit: 300 requests in about 5 seconds, each with another forged `X-Forwarded-For`.

| `CHURNLENS_TRUSTED_PROXIES` | Allowed | Refused |
|---|---|---|
| 0 | 300 | 0 (the host's own proxies have many addresses) |
| 3 | 120 | 180 (the same without forged addresses) |
| 4 | 300 | 0 (the forged address is believed) |

So 3 is the visitor's own address. Measure again if the API gets its own domain or another host.
- Memory use is not shown on the free plan.
- **Waking up can fail.** On 2026-12-25 the host answered 502 at once, for at least 80 seconds, at 00:03 and 05:46 UTC, and its log shows no start of the service at those times. At 13:31 UTC it refused for at least 40 seconds and then woke. The service was asleep each time. At 18:29 UTC it refused for about 100 seconds. UptimeRobot now asks `/health` every 5 minutes, which should prevent the sleep, and so the failures; a paid plan does not sleep.

## The live website

Cloudflare Pages, free plan, since 2026-12-24: `https://churnlens.pages.dev`. Every merge to `main` deploys it. Build command `npm ci && npm run build`, output `dist`, variables (the same for production and previews) `NODE_VERSION=22` (20 until 2026-12-27), `SKIP_DEPENDENCY_INSTALL=1` (otherwise the host may install the Python packages too), `VITE_API_BASE_URL=https://churnlens-api-46di.onrender.com`, `VITE_READ_ONLY=true`, `SITE_URL=https://churnlens.pages.dev`.

- Checked: all seven pages answer 200 with their text, an unknown address answers 404, the safety headers are sent, files with a hash in their name are cached for a year.
- Other branches get a preview address of their own. Scoring does not work there, because the API accepts the main address only.
- Web Analytics is off. Turning it on would make the privacy page untrue.

## Monitoring

UptimeRobot, in the maintainer's account, two keyword monitors, every 5 minutes. An alert is sent when the text is missing or the address does not answer.

| Address | Text that must be there |
|---|---|
| `https://churnlens-api-46di.onrender.com/health` | `"status":"ok"` |
| `https://churnlens.pages.dev` | `Which customers are worth a retention offer?</h1>` |

- Change the second text in UptimeRobot when the heading of the first page changes.
- The checks keep the free API awake all month, at most 744 hours. Render includes 750 free hours per workspace, so a second free service there would use them up.
- `.github/workflows/uptime.yml` also scores a customer. Start it by hand after a deployment. Its timer was removed: GitHub started scheduled runs hours late.

## Load

`scripts/load_test.py` runs in the CI job `e2e` against the API in production mode: 20 visitors at once for 15 seconds, each request from its own address, then one visitor who asks too often. It fails if a request fails, if the slowest 5% take over a second, or if the limit does not work.

First run, 2026-12-24, on a GitHub Actions machine: 1,042 answers (69 per second), none failed, half within 283 ms, 95% within 340 ms, slowest 485 ms. The visitor who asked 260 times was refused 140 times.

The free host has a fraction of a processor, so expect slower answers there. Do not run the script against it: a real host replaces the address header, so the request limit would refuse most of the test.
