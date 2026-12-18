# Working in this repo (for any AI tool or person)

This repo is the source of truth for The Second Apron (formerly NBA Asset Tracker). The public site is the `site/` folder, published to GitHub Pages
from `main`. The Ledger app in Claude (the Second Apron artifact) is an optional extra, republished from this repo with
`scripts/to_ledger.sh`. The public site must keep working without it.

## Rules

1. Work on a branch and open a pull request. Do not push straight to `main`
   (only the scheduled GitHub Actions data jobs and the README status job do that).
   See "Working with multiple AI models" below.
2. Never edit, reorder or rewrite `pipeline/outputs/predictions_log.csv`. It is the locked record of picks.
3. `site/js/nav.js` is the only menu. Pages sit in seven sections with tabs (Home and About, This week, My team, Style lab, League, Front office, Games); add a page (a new `site/<page>.html`) as a tab in `SECTIONS` in `nav.js`; do not build a second menu. Pages load it as `js/nav.js?v=YYYYMMDD`: bump that date in every page when you change `nav.js`, so browsers do not keep the old copy.
4. No secrets in the repo. Keys live in GitHub secrets (`BALLDONTLIE_API_KEY`, `ODDS_API_KEY`, `GEMINI_API_KEY2`) or on the Mac in `.env`. The public AI GM chat reaches Gemini only through the project's Cloudflare Worker (`https://nba-gm-proxy.sreekar-e.workers.dev`, POST `{userPrompt, teamContext, history}` returns `{reply}`; history is the chat session's last 6 turns `[{role: user|model, text}]`, 800 characters each; an optional top-level `tradeReceipt` (from the page's CBA validator: `{asOf, legal, verdict, sides:[{team, sends, receives, salaryOut, salaryIn, payrollBefore, payrollAfter, statusBefore, statusAfter, tier, salaryWorks, ruleText, hardCap, stepien, valueDelta, thisSeasonDelta}]}`, $M) is passed to Gemini as already-verified cap math, so it grades only fit, timeline and asset strategy; likewise an optional `capAudit` (gm.html 5-year sandbox: seasons, firstRoundPicks, assumptions) is treated as verified and graded for title-window vs. apron/repeater lockouts); never put a Gemini key in a page. The Worker's code is in `worker/` (`worker.js`, `wrangler.toml`: 10 questions a minute per IP via the Rate Limiting binding, plus the `GeminiBudget` Durable Object: site-wide caps of 25 chat and 25 query calls a UTC day and 200 each a month, `LIMITS` in `worker.js`; past a cap it answers 503 `{reply|error, limit}` without calling Gemini) and `.github/workflows/deploy-worker.yml` deploys it on pushes to `worker/**` with repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then smoke-tests it. The Worker's `GEMINI_API_KEY` is an encrypted Cloudflare secret that each deploy copies from the repo secret `GEMINI_API_KEY2` (rotated Dec 13, 2026; to rotate again, update that secret and rerun the deploy). Never keep the key as a plain-text Worker variable: wrangler prints those in public deploy logs. Edit the Worker here, not in the Cloudflare dashboard, or the next deploy overwrites it.
5. Data: polite API requests only, no scraping or crawling. Contracts are pulled weekly (one Basketball Reference page, Mondays).
6. Keep it static: plain HTML/JS/CSV, no build step, no new runtime dependencies. The one framework is Preact (owner's
   choice, Dec 18, 2026): new interactive features are built as Preact components written with `htm` tagged templates
   (no JSX), in ES module files loaded with `<script type="module" src="js/pages/<page>.js?v=YYYYMMDD">`, importing
   `site/js/vendor/preact-htm.js` (vendored, never edited, never loaded from a CDN; see `site/js/vendor/README.md`).
   Shared classic scripts (`nav.js`, `csv.js`, `cba.js`, ...) still load first as plain `<script>` tags, and modules read
   them from `window`. Older pages stay plain JS until someone moves them over on purpose.
   Page code lives in `site/js/pages/<page>.js` (a page with more than one script uses `<page>-<part>.js`), loaded with a
   plain `<script src="js/pages/<page>.js?v=YYYYMMDD">` where the inline script used to be; bump that date when you change the
   file. Read CSVs with the shared `parseCSV(text)` or `csv(text)` from `site/js/csv.js` (loaded right after `nav.js` on
   every page); don't paste a new CSV reader into a page. Don't add new inline `<script>` blocks; the only ones left are the tiny theme snippet that must run before paint,
   `index.html`'s redirect and `404.html` (it must work at any depth). `live.html` and `recap.html` still have inline scripts
   until PR #51 lands.
7. Keep CSV columns stable. Pages read columns by name; if you add one, add it at the end.
8. Don't hand-edit the `<!--pwa-->` blocks; `scripts/pwa.py` writes them (manifest, icons, black-translucent iPhone status bar,
   launch screens in `site/img/splash/`). `scripts/make_icons.py` draws the icons and launch screens. Pages run under the iPhone
   status bar and notch, so anything sticky or fixed at the top uses `top:env(safe-area-inset-top,0px)`, and phone layouts
   must work from 320px up to the open iPhone Duo (626px, 890px landscape).

## Working with multiple AI models

Several AI tools (Claude, Gemini, Codex, Jules, Cursor, Copilot) may work in this repo, and the owner can switch the
main one at any time. This file is the one rulebook for all of them; `CLAUDE.md`, `GEMINI.md`,
`.github/copilot-instructions.md` and `.cursor/rules/agents.mdc` only point here. Put new rules here.

**Lead AI.** Whichever model the owner is mainly working with right now. It owns the pipeline (table below),
reviews other AIs' pull requests, and keeps the project's memory in the repo, not in its own chat history:

- Read [docs/ROADMAP.md](docs/ROADMAP.md) and the latest entries in [docs/DECISIONS.md](docs/DECISIONS.md) before
  starting. They say what the project is for, what's next and why things are the way they are.
- When the owner decides something (a feature, a data source, a rule, dropping an idea), add a dated line to
  `docs/DECISIONS.md` in the same pull request. When a roadmap item ships, starts or is dropped, update
  `docs/ROADMAP.md`.
- Nothing a new model needs should live only in one AI's chats or memory. If you learn it from the owner, write it down here.

1. **Branch and pull request, always.** Each AI works on its own branch (name it after the tool and
   the task, e.g. `gemini/fix-recap-copy`) and opens a pull request into `main`. No AI pushes to `main`.
   The "Protect main" ruleset blocks deleting or force-pushing `main` (only the repo admin can bypass).
   It does not force pull requests, because GitHub Actions can't be exempted on a personal repo and the
   data jobs push to `main`; the pull-request rule is on trust. The repo owner, or one reviewer they pick, merges.
2. **One owner per area.** Stay in your lane unless the owner asks otherwise:

   | Area | Owner |
   |---|---|
   | Data pipeline: `pipeline/`, `scripts/`, `.github/workflows/`, `data/` files the jobs write | Lead AI (Claude as of Dec 2026) |
   | Pages: everything in `site/` except `site/data` (`*.html`, `js/nav.js`, shared JS in `js/`, page JS in `js/pages/`, `sw.js`, `img/`), styling and copy | Any AI |
   | `worker/` (Cloudflare Worker) | Any AI, through a pull request here only; never edit it in the Cloudflare dashboard (the next deploy overwrites it) |
   | Secrets | Nobody in code. Keys live in GitHub secrets or the Mac's `.env` (see rule 4) |

3. **Don't edit the same files at once.** Before starting, check open pull requests and open branches;
   if another pull request already touches a file you need, wait for it to merge or build on top of it.
   Keep pull requests small and about one thing. Rebase on `main` before asking for a merge.
4. **Data commits land on `main` all day.** The nightly and weekly jobs commit `data/` and
   `pipeline/data/` straight to `main`. Don't hand-edit files those jobs write (see the data table);
   change the script that writes them instead, or your edit is overwritten on the next run.
5. **The Mac clone is pull-only.** `~/nba-ledger-se-sync` on the owner's Mac pulls `main` every 15 minutes
   (a launchd job, `nba-site-sync`). Don't edit files there: local edits pause the sync.
   The Mac pushes nothing: since Dec 2026 play styles are built on GitHub too (its old `push_styles.sh` is retired).
6. **Say what you did.** Pull request description: what changed, which pages or files, how you tested
   it (see "Testing a change"). If you change a rule or the layout, update this file in the same pull request.

### Handing a task to Gemini

`.github/workflows/gemini-handoff.yml` lets the Lead AI (or the owner) hand Gemini a task through GitHub:

1. Open an issue whose title or body mentions `@gemini-cli` and says the task: what to change, which files,
   what done looks like. Keep it to one small task. A later comment with `@gemini-cli` on the issue, or on
   Gemini's pull request, sends Gemini back to the same branch with that comment as the new request.
2. Only `sreekeyyunni` can trigger it (AI tools work as that account). Anyone else's issue or comment is ignored,
   so strangers can't spend the paid Gemini credit on this public repo.
3. Gemini (Gemini CLI via `google-github-actions/run-gemini-cli`, key `GEMINI_API_KEY2`, `gemini-3.8-flash`,
   at most 25 turns, one run with no fallback rerun since billing is on; a run costs roughly $0.50-2 of the
   ~$8 monthly Gemini budget, see [docs/GEMINI_BUDGET.md](docs/GEMINI_BUDGET.md)) reads this file as its rulebook. It has file tools only:
   no shell, no git, no GitHub token, so it can't run tests or the pipeline.
4. The workflow commits to `gemini/issue-N`, refuses to push anything that looks like an API key, opens a pull
   request into `main` and comments the link on the issue. It never pushes to `main`.
5. The Lead AI reviews and tests the pull request (see "Testing a change") before it merges, like any other AI's.

## Layout

| Path | What it is |
|---|---|
| `site/` | The public website, published as it is (no build step) by `.github/workflows/deploy-site.yml` to GitHub Pages (Settings > Pages > Source = GitHub Actions), and later by Cloudflare (`wrangler.jsonc`). Pages sit at the top of `site/`, so every URL stays `/<page>.html`; shared scripts in `site/js/`, each page's own script in `site/js/pages/`, images in `site/img/`. `manifest.webmanifest`, `sw.js` (its scope must be the whole site), `robots.txt`, `sitemap.xml` and `404.html` must stay at the top of `site/`. `site/data` is a link to `data/` (the deploy follows it), so pages fetch `data/...` and the jobs keep writing `data/`. Nothing outside `site/` is published |
| `site/home.html` | Landing page. A trade reported as agreed (`rumors.json`) or made official (`transactions.csv`) in the last 48 hours takes the lead slot as "Breaking" (teams, players, trade value in, picks) and the ticker's latest move; the daily briefing is one tap away |
| `site/about.html` | About: what the site is for and what it does, no backend details (Home section tab, linked from the Home footer) |
| `site/index.html` | Main app: Home, My team, Players, Teams, Trade machine (hash routes) |
| `gm.html`, `desk.html`, `grader.html`, `offseason.html`, `styles.html`, `sim.html`, `series.html`, `capsheet.html`, `predict.html`, `sentiment.html`, `guess.html` (all in `site/`) | Be the GM, AI GM, Transactions, Offseason, Play styles, Season sim, Starting 5, Cap sheet, Predictions, Sentiment, Guess the player |
| `site/gm.html`, `site/js/pages/gm-*.js` | Be the GM in Preact (Dec 18, 2026), loaded as one module `gm-app.js` that mounts three parts: the season game (`gm-engine.js` holds the rules and state `S` with no DOM, `gm-season.js` draws it: team picker, owner's mandate, five scenarios, deadline trade desk, final report, saved runs and the Claude-app leaderboard), the Trade lab (`gm-lab.js`: CBA receipt, AI GM grade, Mock Deadline Mode, `#sim=` share links) and the 5-year cap and pick sandbox (`gm-dynasty.js`, `window.DynastySandbox` for tests). `gm-ui.js` has the shared bits (badges, `Select`, the Worker call). Links in: `#team=XXX&mandate=...&why=...` (Tough spots) and `#sim=`; keep both formats. The `gm-*.js` imports carry the same `?v=` date as the page's script tag: bump them together |
| `pipeline/live.py`, `data/live_values.csv` | Trade values that move with each night's games (ESPN box scores, game score vs. the player's own three-week norm, $0.25M a point, capped at $10M); `index.html` adds `week_m` to trade values, Home shows movers |
| `site/js/swings.js`, `site/js/pages/live-swings.js` | Swing plays on `live.html`'s win-probability chart, rule-based (no network, no Gemini): `swings.js` finds the scoring trips (a shot plus free throws at the same clock) and runs (8+ net points inside six minutes, the other team held to a third or less) that moved our win chance most (runs 5+ points, trips 10+, at most 5, no overlaps), plus the dagger (after it the winner never dropped under 90%) or the game-winner, and writes each one's why from the play text (scorer, threes, the other side's misses and turnovers, margin and clock). `live-swings.js` (Preact + htm ES module) numbers them on the chart, lists them below it, and for live games shows a "tune in?" meter (how far one three either way would move the win chance). `live.html` hands over its line as `window.wpSwings` with a `wpupdate` event |
| `site/js/livevalue.js` | Trade values that move during tonight's games, in the browser: ESPN live box scores, game score vs. the player's per-minute pace from `data/game_lines.csv` (written by `live.py`) ($0.25M a point; a final game is scored like `live.py` will score it; week plus tonight inside the $10M cap; games already in `game_lines.csv` are skipped). `live.html` shows risers, fallers, team value ranks and a Value column in the box score; `index.html` adds tonight's move to trade values (player page, Players, Trade machine). Polls only while games are live, every 60 seconds |
| `site/js/alerts.js`, `site/sw.js`, `worker/push.js`, `pipeline/push_alerts.py`, `data/push_alerts.json` | Opt-in phone alerts for the picked team, off by default (card on My team). `push_alerts.py` (nightly and injury-watch runs, no network) writes `{updated_at, alerts:[{id, team, kind: value/injury/vegas, title, body, url, at}]}` from `live_values.csv` (a game moving trade value $4M+), `injury_alerts.json` (high or newly out) and `edge_notes.json` (5+ points from the line), keeping 48 hours. The Worker's cron (every 10 minutes) reads that file from raw.githubusercontent.com (or `ALERTS_URL` in `worker/wrangler.toml` [vars] once the repo is private) and sends each alert once per phone: VAPID Web Push, keys made by and kept in the `PushHub` Durable Object (no secret to manage), at most 3 a day per phone, held 10pm-8am in the phone's time zone. Routes: `GET /push/key`, `POST /push/subscribe {subscription, team, kinds, tz}`, `/push/unsubscribe {endpoint}`, `/push/test {endpoint}`. `sw.js` only shows notifications (no caching), and is registered only when someone turns alerts on. iPhone needs the site added to the Home Screen |
| `site/stylelab.html`, `site/js/pages/stylelab*.js`, `site/js/filmtags.js` | Style lab, a Preact page (`stylelab.js` components, `stylelab-model.js` math, `stylelab-playbook.js` court; tests in `tests/stylelab.test.mjs`) (its own top-menu section, beta; first visit with no saved team shows a 30-team picker that saves `localStorage.myTeam`): three introductory steps, a scouting report with tied league ranks and nine illustrative half-court animations (pause, replay, half speed, reduced motion), team style fingerprint (nine roles from `fit.js` `StyleFit.balance`) vs. this season's top 8, a ridge fit of net rating on the roles ("winning formula"), coach's dials and one-for-one swaps (similar salary and trade value, top two kept, fit > 0) that move projected wins (effect x0.6, capped at 5 points of net rating), front-office rank (0.4 asset value, 0.4 projected wins, 0.2 roster balance) and style-adjusted trade value (x(1 + 0.025 x fit)). Team from `#team=XXX`, else `localStorage.myTeam`. Film: `filmtags.js` reads `data/film_tags.json` (`{updated, plays:[{clip_url, game_id, date, ts, off_team, def_team, play_type, coverage, player, screener, shooter, result, confidence}]}`, plays under 0.6 confidence dropped), else maps Film room's `film_room.json`; clips show beside traits, the scouting role and a swap's incoming player, and six film-visible roles blend film into the fingerprint (weight n/(n+40), at most 0.5). Rim protection here is player-only (`StyleFit.balance(team, {noTeamDefense: true})`), since the team term uses defensive rating; the scouting example is score x minutes share. Uses Codex's `js/court-anim.js` `renderPlay(el, play)` to draw a tagged play when that file exists |
| `site/lineup.html`, `site/js/lineup-model.js`, `site/js/pages/lineup.js`, `pipeline/player_impact.py`, `data/player_impact.csv` | Lineup lab (Style lab tab, Preact): drag or tap any five players onto a court. Talent = the five players' blended OBPM/DBPM from `player_impact.csv` (x0.85, past +/-8 counted at 55%); fit = capped interaction terms (spacing from 3-point volume and accuracy, combined usage, creation, rim protection, rebounding, size, pick-and-roll and drive-and-kick pairs), at most 9 points either way; chemistry = pairwise style complementarity from the `fit.js` roles. Net rating per 100, wins pace 41 + 2.7 x net, rank against every team's latest starting five (`game_lines.csv` starters), best fifth man / replacement, best five from one roster, pin to compare, share link `#five=A|B|C|D|E`. `player_impact.py` (weekly, no network) blends this season's Basketball Reference BPM with last season's and a fringe-player prior. Tests: `tests/lineup.test.mjs` |
| `site/franchise.html`, `site/js/pages/franchise-engine.js`, `site/js/pages/franchise.js`, `tests/franchise.test.mjs` | Franchise mode (Front office tab, Preact): run one team for 3, 5 or 8 seasons from today's real rosters, contracts, picks (protections and swaps) and records. Each year: finish/play the season (random pairings to 82 games, injuries, play-in, best-of-7 playoffs), lottery (2019 odds) and 60-pick draft (2027 class from `prospects.csv`, later classes made up; true talent hidden behind a scouting grade; rookie scale by slot), team options and Bird-rights re-signing, four days of free agency (cap room, non-taxpayer/taxpayer MLE with their hard caps, room exception, minimum), trades with any AI team (salary matching, aprons, hard caps and the Stepien rule from `cba.js`; the AI accepts by its own value and counters with the smallest add that gets it done). AI teams contend (top 10), rebuild (bottom 10) or sit in the middle, and re-sign, sign and trade with each other by those modes. Talent = this season's WS/48 shrunk toward average by minutes, aged on a curve with luck; team ratings scaled to real net-rating spread. Engine is pure (no DOM, seeded RNG); the game saves to `localStorage` `franchise.v1`. Run `node --test` after engine changes |
| `site/outlook.html` | Multi-year outlook: contract value by season per team from `trade_values.csv` sv_y1..4, payroll from `cap_sheet.csv`, firsts from `draft_picks.csv` |
| `site/recap.html` | "Who's winning": every team's last two weeks from `data/recap.csv`; also feeds the Home hero (your team, risers, fallers) |
| `site/warroom.html`, `site/js/tradecheck.js`, `pipeline/rumors.py`, `data/rumors.json` | Deadline war room (Front office tab, for the Feb 11, 2027 deadline): rumor feed, hottest names, done deals from `transactions.csv`, and a deal desk that grades any deal on trade value with the salary-matching and apron math, suggests salary filler and links to the Trade grader (`grader.html#paste=`) for picks. `tradecheck.js` grades deals of any number of teams with the shared rules in `cba.js`. `rumors.py` (`.github/workflows/rumors.yml`, every two hours) reads ESPN's news API and the RealGM and CBS Sports RSS feeds, one request each, keeps only headline, link and a short snippet for 21 days, tags teams, players and a deal sketch; Gemini Flash-Lite cleans up new items at most 3 times a day |
| `pipeline/trades.py`, `data/agreed_trades.csv` | Moves traded players to their new teams (no network) after the rumor feed (every two hours) and after each nightly and weekly run: official trades from `transactions.csv` (only when the trade is the player's latest move), deals `rumors.json` marks as agreed in the last 10 days (ESPN news, where insiders' scoops land, plus RealGM and CBS), and hand rows in `agreed_trades.csv` (date, player, from_team, to_team, source, note, status; status `off` cancels a reported deal that fell through). Official beats a same-day report; a later report wins. Changes `Team` in `contracts_clean.csv`, `contract_value.csv`, `trade_values.csv`, recomputes those teams' `team_summary.csv` totals, shifts `team_cap.csv` payroll once per player and team (`pipeline/data/trades_applied.json`), then the cap sheet is rebuilt. A report that drops out (cancelled, or not official after 10 days) is undone, payroll included. Fixes the weekly contract table lagging trades by a week or more |
| `site/tough.html`, `site/js/tough.js` | Tough spots (most screwed teams, contract squeezes, stuck players); `tough.js` scoring is shared with the Home card |
| `pipeline/briefing.py`, `data/daily_recap.json` | Daily Front-Office Briefing on Home: Gemini writes `{headline, bullets[3], updated_at}` from movers, predictions, transactions and trade values, once a day on the 2am ET run. Not the same as `recap.py` (template "Why they're winning" cards) |
| `pipeline/video_scout.py`, `data/video_intel.json` | Postgame Film & Presser Intel on Sentiment: Gemini Flash-Lite watches 1 new public NBA YouTube clip a run (`GEMINI_SCOUT_VIDEOS`; teams on the `odds.csv` slate; first 8 minutes at 0.5 fps), keeps the last 12 |
| `pipeline/voice.py` | `VOICE`: the house writing style added to every reader-facing Gemini prompt (briefing, edge notes, digest, film room, injury lines). The Worker's chat prompt keeps a copy; change both together. Style only, never loosens a job's fact rules |
| `pipeline/gemini_call.py` | Shared Gemini helper: `GEMINI_MODEL` or gemini-3.8-flash, 3.6-flash, then 3.5-flash-lite (`FLASH`), or `LITE` (3.5/3.1 Flash-Lite) for cheap jobs; low thinking, output-token cap, `GEMINI_MAX_CALLS` per run (default 6), logs token use and estimated cost. Billing is on: keep within [docs/GEMINI_BUDGET.md](docs/GEMINI_BUDGET.md). No key means both scripts skip and keep the old files |
| `pipeline/edge_notes.py`, `data/edge_notes.json` | "Where we disagree with Vegas" on `predict.html`: the 5 next-slate games with the biggest model-vs-market win-probability gap (predictions vs. latest pregame line in `odds.csv`), plus film notes from `video_intel.json`; Gemini writes one sentence each. Once a day on the 5:30pm ET run |
| `pipeline/weekly_digest.py`, `data/weekly_digest.md` | Sunday newsletter + 5-post X thread from movers, the model's week and roster moves (`.github/workflows/weekly-digest.yml`, Sundays 14:00 UTC) |
| `pipeline/clv_audit.py`, `data/model_audit.json` | "Model accountability" card on `predict.html`: Brier (us vs. closing line), record against the closing spread, CLV (needs pregame lines, kept since Dec 12, 2026), calibration buckets, plus a 3-bullet Gemini Flash-Lite diagnosis. Once a day on the 2am ET run; numbers are written even without a key |
| `pipeline/injury_watch.py`, `data/injury_alerts.json` | Hourly 21:00-03:00 UTC (`injury-watch.yml`): ESPN injuries re-rated with `predict.team_rating`, compared with the injuries each locked pick counted; flags games whose spread moves 1+ (watch) or 2.5+ points (high). Gemini `gemini-3.5-flash-lite` writes a line only when something is flagged; optional `DISCORD_WEBHOOK_URL` secret. Shown in the Home ticker (high only) and on `predict.html` |
| `pipeline/injury_log.py`, `pipeline/data/injury_history.csv` | Injury history for the ML dataset (`injury-log.yml`, hourly 16:00-03:00 UTC and 08:00 UTC, standard library only, no Gemini): one ESPN injury-list request a run, appends only changes (new, changed, or "Cleared"), so the status at any tip-off is the player's last row before it. Append only |
| `pipeline/ml/` | Experiments, never on the site: ML backtests of the predictor (`README.md` there). `fetch_boxscores.py` saves ESPN box scores since 2021-22 (`ml/data/espn_box/`), `retest.py` builds `ml/data/dataset.csv` (results, closing lines, rest, form, who was missing) and scores models (`ml-dataset.yml`, on `claude/**` pushes). Basketball Reference data stays in `pipeline/ml/` and never goes to `data/` or a page |
| `pipeline/pbp.py`, `pipeline/play_styles.py` | Play styles on GitHub (nightly on the 2am ET run since Dec 16, 2026; Mondays as a backup). `pbp.py` saves each finished game's ESPN play-by-play once in `pipeline/data/pbp/2026-27/<event>.json.gz` (shots with court spots, free throws, rebounds, turnovers; never re-fetched). `play_styles.py` derives the NBA.com-style columns from them: shot zones, catch-and-shoot/pull-up, transition, putbacks, post-ups, cuts and rim finishes come straight from the plays; the pick-and-roll vs. isolation and spot-up vs. off-screen vs. handoff splits, drives, passes, touches, time of possession and rim defense are estimated, and team paint/elbow/post touches and a few weak team play types stay at the last NBA.com values. `pipeline/data/style_calibration.json` holds those splits, models and scale lines, fitted by `scripts/calibrate_styles.py` on the Mac's last NBA.com pull (`pipeline/data/nba_com_2026-12-07/`). Players under 150 minutes keep last season's NBA.com row |
| `pipeline/film_room.py`, `data/film_room.json` | Film room on `recap.html`: Gemini (Flash-Lite, first 5 minutes) tags 3-8 key plays (play type, result, players, why it worked) per official NBA highlight clip. `.github/workflows/film-room.yml` scans the feed every two hours overnight (no Gemini) into a clip queue kept in the Actions cache (`pipeline/data/film_queue.json`, not committed), and tags up to 6 clips a day at 15:30 UTC, teams with no clip in the last 7 days first, so every team gets 1-2 clips a week; keeps 14 days |
| `scripts/readme_status.py`, `.github/workflows/readme-status.yml` | Rewrites only the `<!-- status:start -->` ... `<!-- status:end -->` block in `README.md` (pages, live-pick record, when each feed last changed) after each data job and when pages change, and pushes to `main`. Edit the rest of the README by pull request; never edit inside the block. When you add a page it shows up on its own; when you add a data feed, add it to `FEEDS` |
| `scripts/health_check.py`, `.github/workflows/health-check.yml` | Health check, daily and after each Nightly/Weekly/digest run: data files fresh for their schedule (limits in `FRESH`) and non-empty, scheduled workflows succeeding, site and Worker answering. Problems open one "Site health check failing" issue (GitHub emails the owner), which closes itself once all pass. When you add a data file or schedule, add it to `FRESH` or `WORKFLOWS` |
| `site/query.html` | Ledger query (League tab): a question goes to the Worker's `/query` route, which returns only a JSON plan `{dataset, filters:[{col, op, val}], sortBy, sortDir, limit, chartType, xCol, yCol, summary}` checked against an allow-list (datasets `trade_values`, `team_cap`, `predictions`; ops `= != > >= < <= contains in`). The page re-checks the plan, runs it on the CSVs in the browser, and draws an inline SVG bar or scatter chart. Derived columns: `Conf`, `Pos` (from `positions.csv`), `over_tax_m`, `over_apron1_m`, `over_apron2_m`. Keep the column lists in `query.html` and `worker.js` the same |
| `site/desk.html` public mode | Without the Claude app the AI GM chat posts to the Worker above, with a text snapshot of the team (roster, cap, picks, league table, page-checked legal trades); the trade finder stays below it |
| `site/js/haggle.js`, `site/js/pages/desk-haggle.js` | "Make a deal" on `desk.html` (Preact): AI front offices pitch trades and haggle, all in the browser with no Gemini call. `haggle.js` is the engine: salary matching and the Stepien rule from `cba.js` through `TradeCheck`, picks from `draft_picks.csv`, each team's mode (contender, middle, rebuilder) from `team_power.csv`, and a valuation that blends this season's surplus with trade value plus tax relief. A GM says yes when its gain clears its asking price (greed and patience seeded by team and date, franchise-player premium); otherwise it counters with the change that costs the fan least (add a pick or player, take a bad contract, keep one asset), adds salary filler to fix illegal offers, pitches another deal, or hangs up. The fan's core (3 most productive players, top trade value) isn't shopped unless the goal is rebuild or cut salary. A done deal goes on the trade board or to the chat (`window.deskAsk`) with a `tradeReceipt`, which counts against the Worker's normal chat cap |
| `site/js/nav.js` | Shared top bar, section menu with tabs, and the theme: day/night modes (`localStorage.mode`, toggle in the bar), Inter everywhere, and team colors from `localStorage.myTeam` via `window.teamAccent()` (call it after changing the team). The team is picked on Home and My team. Use the CSS tokens (`--bg`, `--surface`, `--ink`, `--muted`, `--line`, `--accent`, `--good`, `--bad`, `--warn`), not fixed colors, so both modes and team colors work |
| `site/js/sim.js`, `simui.js`, `fit.js` | Season simulator, its UI helpers, play-style fit |
| `site/js/vendor/preact-htm.js` | Preact 10 + hooks + htm in one ES module (npm `htm@3.1.1`, `preact/standalone.module.js`, unchanged). Every Preact page imports this one copy; replace it whole to upgrade |
| `site/js/cba.js`, `tests/cba.test.js` | The one copy of the CBA trade and cap rules (2023 CBA, $M): `CBA.match(lines, payroll, outs, in)` salary matching (standard, aggregated, expanded, cap room, apron limits, hard caps), `status`, `tier`, `taxBill`, `stepien`. Used by the Trade machine, Be the GM and its Trade lab and sandbox, the AI GM desk, the Trade grader and `tradecheck.js`; load it after `csv.js`. Change a rule here, never in a page, and run `node --test` from the repo root (standard library only; it finds `tests/*.test.js` and `.mjs`) |
| `site/js/csv.js` | The shared CSV readers: `parseCSV` (one row per line, missing cells `""`) and `csv` (full quoted fields). `fit.js`, `tradecheck.js`, `tough.js`, `livevalue.js` and the page scripts rely on it, so load it before them |
| `data/` | Everything the pages read at load time (served as `site/data`, a link to this folder); a file a page reads belongs here, not in `pipeline/data/` |
| `site/img/badges/` | Team-color code badges, `<TEAM>.svg`, written by `scripts/make_badges.py` from the team colors in `nav.js`. No official NBA or team logos anywhere on the site (trademark); use `badges/<TEAM>.svg` wherever a team mark is needed |
| `wrangler.jsonc`, `site/.assetsignore`, `site/404.html` | Cloudflare hosting, prepared but not live yet (see [docs/CLOUDFLARE_HOSTING.md](docs/CLOUDFLARE_HOSTING.md)): Cloudflare serves the `site/` folder as static files (following the `site/data` link), minus what `site/.assetsignore` lists. Any `wrangler` command for the AI GM Worker must pass `-c worker/wrangler.toml` (or `-c wrangler.toml` inside `worker/`): wrangler otherwise finds the root `wrangler.jsonc` and would deploy the site instead |
| `docs/` | `ROADMAP.md` (goals, now, next) and `DECISIONS.md` (dated decisions, newest first); the Lead AI keeps both current |
| `pipeline/` | Python run by GitHub Actions (`.github/workflows/nightly-data.yml` twice daily, `weekly-data.yml` Mondays) |
| `scripts/` | `to_ledger.sh` (repo to Claude app), `sync.sh` (old reverse direction), `pwa.py`, `make_icons.py`, `movers.py`, `build_cap_sheet.py` |
| `scripts/seo.py`, `site/img/og.png`, `site/robots.txt`, `site/sitemap.xml` | Search and link-preview tags: `seo.py` writes each page's `<title>` and a `<!--seo-->` block (description, Open Graph, X card, canonical) from its `PAGES` list, plus `robots.txt` and `sitemap.xml`. Don't hand-edit the block; when you add a page, add it to `PAGES` and rerun. `og.png` is the 1200x630 share card (`scripts/make_og.py`). `SITE` holds the public URL and changes at the Cloudflare cutover |
| `site/manifest.webmanifest`, `site/img/icon-*.png`, `site/img/apple-touch-icon.png`, `site/img/splash/` | Home-screen app: install on iPhone with Share > Add to Home Screen. No service worker for caching (data must stay fresh) |

## Data files and who writes them

Writers: **Mac** = the owner's Mac (`refresh.py`, Mondays; no longer needed for the weekly site data),
**Actions** = `pipeline/` twice daily (about 4:30pm and 2am ET), **Weekly** = `weekly-data.yml` on GitHub,
Mondays 9am ET (`pipeline/stats.py`, `contracts.py`, `contract_value.py`, `trade_value.py`, `draft_picks.py`, `adjust.py`,
`alerts.py`, cap sheet, movers, `pbp.py`, `play_styles.py`), **Lead AI** = the integrator. The Mac is only a backup.

| File | Columns (key ones) | Writer |
|---|---|---|
| `contract_value.csv` | Player, Team, G, MP, WS, VORP, salary_m, market_value_m, surplus_m, healthy_surplus_m, ..., star_tier, star_m, games_out, injury_m, injury_note | Weekly (`pipeline/contract_value.py`), then Actions (`pipeline/adjust.py`) |
| `contracts_clean.csv` | Player, Team, 2026-27 ... 2031-32, option_years, flag | Weekly, from `pipeline/data/contracts.csv` (`pipeline/contracts.py`, Basketball Reference, Mondays) |
| `trade_values.csv` | Player, Team, Age, years_left, trade_value_m, sv_y1..sv_y6, rookie_scale, flag, star_m, injury_m | Weekly (`trade_value.py`), then Actions (`adjust.py`) |
| `accolades.csv` | Player, season, honor (All-NBA) for star credit | Actions (`pipeline/accolades.py`, nightly; one Basketball Reference request only when a new season's teams are out) |
| `player_impact.csv` | Player, Team, Pos, MP, OBPM, DBPM, prev_MP, prev_OBPM, prev_DBPM, obpm_est, dbpm_est, bpm_est, usg_pct (Lineup lab) | Weekly (`pipeline/player_impact.py`, from `advanced_2026_27.csv` and `advanced_2025_26.csv`) |
| `positions.csv` | Player, Pos (for Guess the player) | Actions (`adjust.py`) |
| `team_summary.csv` | Team, active_m, dead_m, team_surplus_m, net_m, best/worst_contract, ..., adj_net_m | Weekly, then Actions (`adjust.py`) |
| `team_cap.csv` | payroll, cap, tax, aprons by team | Weekly (`trade_value.py`; payroll from the Mac's Spotrac capture, carried forward) |
| `cap_sheet.csv`, `cap_sheet_lines.csv` | by team and season; lines are Team, season, kind, item, amt_m | Weekly (`scripts/build_cap_sheet.py`) |
| `pipeline/data/advanced_2026_27.csv` | Player, Age, Team, Pos, G, MP, WS, WS/48, BPM, VORP, ... | Weekly (`pipeline/stats.py`, Basketball Reference) |
| `dead_money.csv` | Team, dead_m | Weekly (`contract_value.py`) |
| `dead_2027_28.csv` | Team, dead_m | Mac |
| `draft_picks.csv` | pick_id, year, round, original_team, owner, protection, value_m, ... | Weekly (`draft_picks.py`; ownership carried forward, see `spotrac_inputs.py`) |
| `prospects.csv` | Rank, Name, Pos, School, Class, Age, Height | Mac |
| `player_styles.csv`, `team_styles.csv`, `team_styles_league.csv` | play-type frequencies and efficiency, shot zones, tracking (NBA.com columns) | Actions, 2am ET run, and Weekly as backup (`pipeline/play_styles.py`, from ESPN play-by-play; NBA.com itself is blocked from GitHub) |
| `player_ids.csv` | Player, nba_id (for headshots) | Mac |
| `sentiment_teams.csv`, `sentiment_players.csv`, `sentiment_sources.csv` | week, Team/Player, score, label, ... | Actions (`pipeline/sentiment.py`, `sentiment.yml`, Mondays: Gemini searches the week's coverage, the script does the math; see its docstring for the formulas) |
| `predictions.csv` | date, away, home, home_prob, pick, status, correct, mode, ..., formula_prob, market_prob, market_spread | Actions. Since Dec 13, 2026 `home_prob` blends the betting line with the formula (`MARKET_BLEND` in `predict.py`, from `pipeline/ml/odds_backtest.py`) |
| `odds.csv` (copy of `pipeline/data/odds.csv`) | date, away, home, kind (pregame/close), source, books, home_spread, total, home_prob, fetched_at | Actions (`pipeline/odds.py`: pregame line from The Odds API once a day, 2 of the free 500 monthly credits, ESPN DraftKings as backup; ESPN closing lines after games) |
| `pipeline/outputs/formula_vs_market_log.csv` | date, away, home, formula_prob, market_prob, market_spread for each locked live pick (append only) | Actions (`predict.py`) |
| `team_power.csv` | rank, team, rating, form, wins, losses, out | Actions |
| `sim_data.json` | teams and players for the season sim | Actions |
| `transactions.csv` | id, date, type, team, player, description, source, years, total_m | Actions |
| `recap.csv` | Team, headline, verdict, line1..line3, schedule, l2_w, l2_l, l2_margin, opp_rating, season_w, season_l, trend, updated ("Why they're winning" cards from `pipeline/recap.py`: schedule, box scores in `pipeline/data/game_lines.csv`, injuries, team power; no network) | Actions, Mon/Wed/Fri 2am ET run |
| `daily_recap.json` | headline, bullets (3), updated_at | Actions (`pipeline/briefing.py`, Gemini, 2am ET run; only when `GEMINI_API_KEY` is set) |
| `video_intel.json` | updated_at, items: title, url, teams, published, injury_notes, rotation_shifts, sentiment_signal, sentiment_note | Actions (`pipeline/video_scout.py`, Gemini Flash-Lite, 1 clip a run) |
| `film_room.json` | updated_at, plays: team, game, play_type (P&R, transition, iso, spot-up, post, putback), result, players_involved, why_it_worked_or_failed, video_url, video_title, published, tagged_at | Actions (`pipeline/film_room.py`, `film-room.yml`, daily, Gemini Flash-Lite) |
| `pipeline/data/injury_history.csv` | fetched_at (UTC), date_et, team, player, espn_id, status, type, injury_date, return_date, note; append only | Actions (`pipeline/injury_log.py`, `injury-log.yml`) |
| `rumors.json` | updated_at, deadline, sources, gemini_calls, items: id, title, url, source, published, snippet, kind (rumor/talks/agreed), teams, players [{name, team}], deal {teams, moves [{player, from, to}], picks}, summary, by | Actions (`pipeline/rumors.py`, `rumors.yml`, every two hours; commits only when there are new items) |
| `agreed_trades.csv` | date, player, from_team, to_team, source, note, status | Lead AI (by hand: a deal the feed missed, or status `off` to cancel one that fell through; read by `pipeline/trades.py`) |
| `movers.csv`, `snapshots/` | kind, key, team, value, prev_value, rank, prev_rank, since | Weekly (`scripts/movers.py`) |

Weekly alerts for the followed teams (`pipeline/follow.json`) are posted as a GitHub issue each Monday.

## Value adjustments

`pipeline/adjust.py` adds star credit and injury time (timelines parsed by `pipeline/injury.py`) on top of
the Mac's values. It keeps the Mac's unadjusted files in `pipeline/data/raw/` and always adjusts from those,
so it is safe to rerun. Change the rules there, not in the pages.

## Testing a change

`python3 -m http.server 8000 -d site` from the repo root, then open http://localhost:8000/home.html.
Check phone widths (320px, about 390px, and the iPhone Duo at 466px folded and 626px open) and dark mode. Pages must still work when a data file fails to load.
