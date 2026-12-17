# Moving the site to Cloudflare (so the repo can go private)

Status: **prepared, not switched.** GitHub Pages still serves the site. Written Dec 15, 2026 from the official docs
linked at the bottom; re-check the numbers if this sits for months.

## Why

The owner wants the repo private, so nothing public links the site to a personal account. Two things stand in the way:

1. **GitHub Pages needs a paid plan on a private repo.** GitHub Free serves Pages from public repos only
   (Pro, Team and Enterprise can serve from private ones). Flipping the repo private turns the current site off.
2. **Actions minutes stop being free.** Standard runners are free on public repos. On a private repo, GitHub Free
   includes **$12 of runner time a month**: 2,000 minutes on the normal 2-CPU Linux runner ($0.006/min) or
   6,000 on the 1-CPU `ubuntu-slim` runner ($0.002/min). Every job is rounded up to a whole minute. With no
   payment method, jobs are **blocked** (not billed) once the $12 is used, so the data would just stop updating
   until the next month.

## Hosting choice: Cloudflare Workers static assets, built from the repo by Cloudflare

Same static files, no build step, free. Cloudflare pulls the repo on every push to `main` and serves it
(`wrangler.jsonc` in the repo root serves the `site/` folder; `site/.assetsignore` lists the few exceptions).

Why not a classic Cloudflare **Pages** project:

| | Pages (Git) | Workers static assets + Workers Builds (chosen) |
|---|---|---|
| Builds on the free plan | 500 a month | No count limit; 3,000 build minutes a month |
| Our pushes to `main` | ~250 a month from the data jobs alone, 400-700 in a busy build month | each build is about a minute |
| Static requests | free | free and unlimited |
| Custom domain | yes | yes (domain must be on Cloudflare DNS, which it will be) |
| Uses GitHub Actions minutes | no | no |

Cloudflare also recommends Workers over Pages for new projects. If the owner prefers Pages anyway, the same
files work there (output directory `site`, no build command), but data-heavy months could hit the 500-build cap.

What gets published: the `site/` folder only (pages, `js/`, `img/`, the manifest, `sw.js`, and `site/data`, a link to
`data/` that wrangler follows on upload). **Not** published: everything outside `site/` (pipeline code and its working
data, workflows, `docs/`, `scripts/`, `worker/`) and markdown files (`site/.assetsignore`). Today GitHub Pages serves all of those, so this
also shrinks what's public. Checked before the `site/` move (Dec 17, 2026) with `wrangler deploy --dry-run` and `wrangler dev` (107 files; `/`, every
page and `data/*.csv` load; `/pipeline/*.py`, `/AGENTS.md`, `/worker/*`, `/.github/*` are 404).

One behaviour change: Cloudflare serves `gm.html` at `/gm` and redirects `/gm.html` there (query and `#hash`
kept), so old links and the `#sim=` share links still work.

## Actions minutes: today vs. after this change

Estimated from the last month of runs (job times from the Actions API) and each workflow's schedule.
Minutes are per month, each job rounded up.

| Workflow | Runs/month | Today (2-CPU) | After (runner) |
|---|---|---|---|
| Nightly data | 60 × ~4 min | 240 min | 240 min (2-CPU) |
| Film room feed scans | 270 × 1 | 270 | 270 (1-CPU) |
| Film room daily tagging | 30 × ~9 | 270 | 270 (2-CPU) |
| Injury watch | 210 × 1 | 210 | 210 (1-CPU) |
| Health check | ~405 today (fires after every film scan) | 405 | ~105 (1-CPU) |
| README status | ~605 today (fires after every film scan and injury watch) | 605 | ~95 (1-CPU) |
| Weekly data, sentiment, digest | ~16 | ~36 | ~36 (2-CPU) |
| On demand (Worker deploys, backtests, Gemini handoffs, PR tests) | varies | ~150 | ~150 |
| GitHub Pages builds | ~150 | (free today) | 0, Cloudflare builds instead |
| **Total** | | **~2,190 min ≈ $13.10** | **≈ $5.50** (2-CPU $3.90 + 1-CPU $1.60) |

So **today's workflows would not fit** a private repo's free $12; after this PR they use about 45% of it.

What this PR changes in `.github/workflows/`:
- `health-check.yml` and `readme-status.yml` no longer run after every 2-hourly film scan or hourly injury watch
  (the daily health check and the next nightly run still cover those feeds).
- Light jobs run on `ubuntu-slim` (1 CPU, a third of the price, 15-minute cap): health check, README status,
  injury watch, film-room feed scans, Worker deploy.

If more is needed later: film scans every 4 hours instead of 2 (saves ~$0.25), injury watch only on game days,
and keep the new workflows in the open balldontlie/ML pull requests on `ubuntu-slim` where they're light.
Check actual use at GitHub Settings > Billing and licensing > Usage after the first private week.

## What the owner does (dashboards) vs. what the Lead AI does (repo)

### Owner, in Cloudflare
1. **Buy the domain** in Cloudflare (Domain Registration). Check that WHOIS redaction is on for the registrant.
2. **Rename the workers.dev subdomain** (Workers & Pages > Overview, "Your subdomain", Change) from the current
   one that contains your name to something neutral. This breaks the AI GM Worker's old address, so do it on the
   same day as step 5 below, or tell the Lead AI first.
3. **Create the site:** Workers & Pages > Create > Import a repository > connect GitHub and allow the Cloudflare
   app on **only** `nba-ledger-se` > Worker name `second-apron` (the same name as in `wrangler.jsonc`), production branch
   `main`, root directory `/` (the repo root, where `wrangler.jsonc` is; it points at `site/`), no build command,
   deploy command `npx wrangler deploy` (the default).
   Then the Worker's Settings > Build > Branch control: uncheck **Enable Preview Builds**, so only `main` deploys.
4. **Check it** at the `second-apron.<subdomain>.workers.dev` address Cloudflare shows.
5. **Attach the domain:** the `second-apron` Worker > Settings > Domains & Routes > Add > Custom domain:
   the bare domain and `www`. Optionally also add `api.<domain>` to the `nba-gm-proxy` Worker, so the AI GM no
   longer lives at a workers.dev address.
6. Tell the Lead AI the domain.

### Lead AI, in the repo (one pull request, after step 6)
- Worker: `SITE_ORIGINS = "https://<domain>,https://www.<domain>"` in `worker/wrangler.toml` `[vars]` (the CORS
  code for it is already in this PR), and the AI GM URL in the pages if it moves to `api.<domain>`.
- `scripts/health_check.py` `SITE`, the Origin header in `deploy-worker.yml`, `gm.html` `PLAY_URL`, README link,
  AGENTS.md (hosting line, layout).
- `scripts/seo.py` `SITE`, then rerun it (link-preview tags, canonical links, robots.txt, sitemap.xml need full URLs).
- `wrangler.jsonc`: `workers_dev: false`, so only the domain serves the site.
- Delete `.github/workflows/deploy-site.yml` (the GitHub Pages deploy) once Cloudflare serves the site, and its
  entry in `WORKFLOWS` in `scripts/health_check.py`.
- If the push-alerts Worker cron (PR #53) is merged: set `ALERTS_URL` in `worker/wrangler.toml` `[vars]` to
  `https://<domain>/data/push_alerts.json`, because raw.githubusercontent.com stops serving a private repo.
- Check any other job or page that reads from raw.githubusercontent.com or github.io before the flip.
- Confirm the health check passes against the new site, then hand back for the flip.

### Owner, in GitHub (last, after the new site has worked for a day or two)
7. Settings > Billing and licensing: confirm there is no payment method or the Actions budget is $0, so an
   over-run blocks jobs instead of charging.
8. Delete the stale branches that still carry the personal email in old commit metadata (see repo-privacy notes).
9. **Settings > General > Danger Zone > Change visibility > Private.** GitHub Pages goes off; the
   `sreekeyyunni.github.io/nba-ledger-se` address stops working, which is the point (a redirect there would keep
   the link to the account alive).
10. On the Mac, check the `~/nba-ledger-se-sync` auto-pull still works: a private repo needs signed-in git (GitHub
    Desktop or `gh auth login` sets this up). If it fails it only pauses the Mac copy; the site doesn't need it.

Nothing else changes for visitors or for the jobs: Actions, secrets, the Gemini handoff and Claude's access all
keep working on a private repo.

## Sources (checked Dec 15, 2026)
- GitHub Actions billing: https://docs.github.com/en/billing/concepts/product-billing/github-actions
- GitHub runner prices and per-job rounding: https://docs.github.com/en/billing/reference/actions-runner-pricing
- `ubuntu-slim` runner: https://docs.github.com/en/actions/reference/runners/github-hosted-runners
- GitHub Pages plans: https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site
- Cloudflare Pages limits: https://developers.cloudflare.com/pages/platform/limits
- Workers Builds limits: https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing
- Workers static assets billing: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations
