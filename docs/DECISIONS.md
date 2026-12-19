# Decisions

One dated line per decision, newest first, with the pull request or commit when there is one. Add a line in the
same pull request whenever the owner decides something (see AGENTS.md). Earlier entries were rebuilt from the git
history on Dec 14, 2026, so they record what changed more than the full reasoning.

## December 2026

- 2026-12-19 (later): Owner wanted it cleaner ("the picks are the picks"): Home drops the picks record and instead opens
  with last night's scores, upsets marked, folded into one headlines block with the latest trade and news. Picks stay on Predictions.
- 2026-12-19: Home opens with the picks result (owner: "the front page should show results of tonight's picks, and maybe be
  part of the headlines"): "Picks went X-Y last night" with how Vegas favorites did, and a strip of every game with our pick,
  the final score and ✓/✗. It flips to tonight's games once the first one is final. Shown win or lose.

- 2026-12-18: The Trade machine and the Trade grader's deal table and grades are drawn by Preact views (`index-trade.js`,
  `grader-view.js`); the rules, grading and data stay in `index.js` and `grader.js`. Same text and links, checked side by side
  against the live pages. Follows the Be the GM rebuild (owner said go).

- 2026-12-18: Every trade and sim result can be shared as a card (owner: "all of it", "go crazy"): an image plus a link
  that reopens the same state, on the Trade machine, war room, Trade grader, Season sim and Starting 5, then the
  rebuilt Be the GM (Trade lab and season result) in a follow-up. Link previews come from the Worker (`/s/<id>`), since GitHub Pages can't vary its tags by hash; cards are
  kept 45 days, 300 a day site-wide. For the Reddit and X push around the deadline and the launch.
- 2026-12-18: Be the GM (`gm.html`: season game, Trade lab, 5-year sandbox) rebuilt as Preact components (owner said go after
  the Preact decision; trade machine and grader next). Same rules, text, URLs, share links and look: the old and new pages were
  played side by side on seeded seasons and matched element for element before the switch.

- 2026-12-18: Style lab rebuilt in Preact around film (owner: "style lab is so basic", said yes to the film plan). Clips from
  tagged official NBA highlights sit beside each trait, the scouting role and a swap's incoming player; six film-visible roles
  (shot creation, shooting, rim pressure, rim running, rebounding, post) blend tagged plays into the stat fingerprint, at most
  half the weight, growing with the number of plays. Reads `data/film_tags.json` (format agreed with Codex, PR #81) and falls
  back to Film room's tags. Rim protection in Style lab now comes from the players only (the team term used defensive rating,
  half of the net rating it is regressed on), and the scouting example weights by minutes.
- 2026-12-18: Franchise mode (`franchise.html`, Front office tab): owner said "all of it" to five new feature ideas; this is
  the multi-year offseason sim. Built on the shared `cba.js` rules and Preact; runs entirely in the browser with today's data,
  no server, saved only in the visitor's browser. Later classes of draft prospects are made-up names (no real minors).
- 2026-12-18: Lineup lab (`lineup.html`, Style lab tab), one of five new features the owner asked for ("all of it", "go crazy"):
  any five players on one floor, projected net rating from blended box plus-minus plus capped fit terms (spacing, usage,
  creation, rim protection, rebounding, size, style pairs) and pairwise play-style chemistry. Built with Preact.
  Fit sizes are set by hand from public lineup research, not fitted on lineup data (none is free); retune later.
- 2026-12-18: Smarter AI GM (owner said "all of it" to the five new features): AI front offices pitch CBA-legal
  trades and haggle on `desk.html`. The haggling runs in the browser with no Gemini call, so it costs nothing and keeps
  working when the Worker's daily cap is hit; only "Get the AI GM's take" on a finished deal uses the existing chat cap.
- 2026-12-18: Preact for new interactive features (owner: five new features "make the case to do React"). Preact
  + hooks + htm, vendored as one 13 KB ES module (`site/js/vendor/preact-htm.js`), so there is still no build step, no
  CDN at runtime, and GitHub Pages, Cloudflare and the Gemini handoff keep working. New features (offseason sim,
  AI GM trade haggling, lineup lab, explained win probability, share cards) are components; Be the GM and the trade machine
  are being rebuilt in it, and other older pages stay plain JS until moved on purpose. Supersedes the Dec 17 "no React" line.
- 2026-12-18: The CBA salary-matching, apron, tax and Stepien rules (copied in six page scripts) now live once in
  `site/js/cba.js`, with unit tests in `tests/cba.test.js` (owner said yes to the next cleanup). Same results on every
  page; the rule sentences now read the same everywhere (the Trade lab and war room take the AI GM desk's wording).
  A reactive store, JSDoc type checks and tests in Actions were scoped and dropped for now (owner wants new features).
- 2026-12-18: Live win probability explains itself (owner picked all five "set the site apart" ideas, "go crazy"): `live.html`
  numbers the swing plays on the chart and says why each mattered, plus a "tune in?" meter for live games. Rule-based
  from ESPN's play text, no Gemini, so it costs nothing and works for every game in real time.
- 2026-12-17: Gemini write-ups (briefing, edge notes, weekly digest, film room, injury lines, AI GM chat) get one
  house voice, `VOICE` in `pipeline/voice.py` (mirrored in `worker/worker.js`): owner found them robotic and wants
  the feel of top NBA columnists. Lead with a take, one or two numbers, say what they mean; no stat dumps or filler.
  Style only: the fact rules stay, and no real writer is named or imitated on the site. Adds ~350 input tokens a call.

- 2026-12-17: Page code moves out of the HTML into `site/js/pages/<page>.js` (owner asked why the repo was "more HTML
  than JS": 61% of the page files was inline JavaScript). Plain script files, still no build step or framework; React was
  considered and not chosen (rewrite of every page, build step, Gemini handoff can't run builds). Next: shared helpers
  (CSV reader in 11 pages, the CBA salary-matching math in four places) move into common files.
- 2026-12-17: Breaking trades lead Home (owner: "why isn't this my headline"): a deal reported agreed or made official in
  the last 48 hours replaces the briefing in the lead slot, with the briefing one tap away.
- 2026-12-17: Deals reported as agreed move players on their own (owner: deals are announced before they're official
  and he wants the latest): `trades.py` reads agreed deals from the rumor feed and runs every two hours with it; a report
  that isn't official within 10 days, or is marked `off` in `agreed_trades.csv`, is undone. X's API isn't free, so
  insider scoops come through ESPN's news feed.
- 2026-12-17: Repo tidied into folders (owner found the root cluttered and picked this layout): the public website
  lives in `site/` (pages at its top so every URL stays the same, `js/` for page scripts, `img/` for icons, share
  image, launch screens and badges; `site/data` links to `data/`). GitHub Pages now deploys `site/` with
  `.github/workflows/deploy-site.yml` (Pages source = GitHub Actions); Cloudflare will serve `site/` too.
  `game_lines.csv` moved from `pipeline/data/` to `data/` because a page reads it.
- 2026-12-17: Breaking trades reach the site the same night (owner asked to refresh with breaking trade news):
  `pipeline/trades.py` moves traded players on rosters, trade values, team totals, payroll and the cap sheet from
  official transactions plus reported deals in `data/agreed_trades.csv`, instead of waiting for the weekly contract table.
- 2026-12-16: Style lab playbook (Codex, PR #62; owner approved after Claude's review): a scouting report with style ranks
  (ties and middle ranks worded honestly), nine illustrative half-court animations with pause, replay and half speed,
  and plainer stats notes. The three steps stay. Model changes (rim protection overlaps points allowed) are a separate task.
- 2026-12-16: Play styles (and so Style lab) refresh every night instead of only Mondays (owner said yes): `pbp.py` +
  `play_styles.py` on the 2am ET nightly run, ESPN only, free, about a minute of Actions a day. Monday job stays as backup.
- 2026-12-16: Style lab up front (owner's ask): its own item in the top menu and a strip at the top of Home; the first
  visit asks the fan to pick a team (30 badges, saved as the site's team), later visits open that team with a Change team button.
- 2026-12-16: Style lab made easier to find and read (owner said it wasn't clear): a "New: Style lab" strip and team-card link on Home, a pointer on Play styles, and three plain steps at the top of the page.
- 2026-12-15: Style lab (My team tab, `stylelab.html`): a team's play-style fingerprint next to this season's winners,
  a "winning formula" (how each style role lines up with net rating), and what-ifs (coach's dials, one-for-one swaps)
  that move projected wins, a front-office rank and style-adjusted trade value. Owner's idea; approved after the mockup.
  In the browser on existing files (fit.js), no new data job. Effects are damped and capped since they come from one season.
- 2026-12-15: Go public as a product before Christmas (owner's ask; doesn't need to be complete). Launch target Mon Dec 21,
  push around the Christmas Day games. Pre-launch fixes: backup times for the nightly data job (GitHub dropped the 2am ET
  run on Dec 15), link-preview tags and share card on every page, robots.txt and sitemap, a styled 404, and no vendor or
  backend names in visitor-facing copy ("AI-written" instead of the model's name). Own domain on Cloudflare is the owner's step.
- 2026-12-15: The site should look good and install like an app on iPhone, including the folding iPhone Duo (owner's ask).
  Home-screen app with the black top bar running under the status bar, new "/SA" icon and launch screens, phone layouts
  checked from 320px to the open Duo. No caching service worker, so data never goes stale.
- 2026-12-15: Public prediction track record on `predict.html` to build trust before promoting the site: every
  pick carries a confidence tier (Toss-up, Lean, Confident, Strong) with that tier's season hit rate, and a Track
  record card shows live picks by tier and week by week next to the Vegas favorites in the same games. Live picks
  only; the calibration rows moved out of Model accountability into it. Owner picked it from the upgrade list.
- 2026-12-15: Build a better ML dataset and retest the predictor (owner said yes): ESPN box scores since 2021-22
  for who was missing, Bet Better + ESPN closing lines, rest/form features, walk-forward by season
  (`pipeline/ml/retest.py`). Start an append-only injury history (`pipeline/injury_log.py`, hourly) so future
  tests know who was out before tip-off. Basketball Reference data stays private to `pipeline/ml/` experiments.
- 2026-12-15: Deadline war room (Front office tab): rumor feed from free public news feeds (ESPN news API, RealGM and
  CBS Sports RSS; headline, link and snippet only, no article text), graded on the spot with the same CBA
  salary math as the Trade lab, plus salary-filler suggestions. Gemini Flash-Lite tags rumors at most 3 times a day.
  Owner picked it from the upgrade list (with push alerts, explain-a-game and a public track record).
- 2026-12-15: Phone alerts for your team (big trade-value swings, injury news that moves a game, disagreements with
  Vegas). Owner's rule: strictly optional, off by default, easy to turn off. Free only: Web Push with VAPID keys made
  and kept by the Worker (no new secrets), phones stored in a Durable Object with only the push address, team, kinds
  and time zone; at most 3 a day, none 10pm-8am local. iPhone needs the site on the Home Screen.
- 2026-12-15: Trade values and team value ranks move during games, in the browser (`livevalue.js` on `live.html` and
  the Ledger), on top of the overnight numbers, which stay the official base. Owner asked for it from the idea list.
- 2026-12-15: Gemini billing is on (prepaid credits); the owner's ceiling is $5-10 a month. Budget about $8 with
  per-job caps, Flash-Lite for simple jobs, low thinking, and a site-wide daily/monthly cap on the public Worker.
  Free-tier fallbacks that doubled spend (handoff rerun, 2.5 Flash) are gone. See docs/GEMINI_BUDGET.md.
- 2026-12-15: No official NBA or team logos on the site (trademark risk before promoting it). Every team mark is a
  team-color code badge (`badges/<TEAM>.svg`, from `scripts/make_badges.py`); the `logos/` PNGs are deleted.
- 2026-12-14: Keep the project model-agnostic: one rulebook (AGENTS.md) for every AI, a "Lead AI" role instead of
  naming Claude, project memory in `docs/`, pointer files for Claude, Gemini, Copilot and Cursor. Claude stays the
  Lead AI for now; this is insurance, not a switch.
- 2026-12-14: Media sentiment moves from a Monday hand step to `pipeline/sentiment.py` (Gemini with Google Search
  reads the coverage; the script does the scoring, same formulas as the hand-made weeks).
- 2026-12-14: README gets a status block rewritten by GitHub Actions after every data run (#40).
- 2026-12-14: Play styles come from ESPN play-by-play on GitHub, calibrated on the last NBA.com pull; the Mac is
  no longer needed (#36).
- 2026-12-14: Film room: Gemini tags key plays from official highlight clips on Sundays (#35).
- 2026-12-13: Live games page with scores, play by play and win probability (#34).
- 2026-12-13: Daily health check that opens a GitHub issue (and email) when data goes stale or a job fails (#32).
- 2026-12-13: Remove the owner's first name from repo text for privacy (#30).
- 2026-12-13: Hand small tasks to Gemini through GitHub issues that mention `@gemini-cli`; Gemini works on its own
  branch and opens a pull request, never pushes to `main` (#28).
- 2026-12-13: "Protect main" ruleset: no force pushes or deletion of `main`; pull requests are on trust because the
  data jobs push to `main` (#26).
- 2026-12-13: Rename the site to The Second Apron; new look with day/night modes and team colors.
- 2026-12-13: Gemini powers the public AI GM, the daily briefing and postgame film intel; the key lives only in
  GitHub secrets and an encrypted Cloudflare Worker secret, never in a page. Worker code lives in the repo and
  deploys from it.
- 2026-12-12: Ledger query: plain-English questions become a checked JSON plan run in the browser (#23).
- 2026-12-12: Be the GM 5-year cap and pick sandbox with CBA checks (#22).
- 2026-12-12: Predictions blend the betting line with the formula; model accountability (CLV, Brier) and an hourly
  injury watch (#19, #21).
- 2026-12-12: One rulebook for all AI tools: CLAUDE.md and GEMINI.md only point to AGENTS.md (#20).

## November 2026

- 2026-11-22: Home redesign from the owner's own mockup.
- 2026-11-13: Trade values move with each night's games (`pipeline/live.py`).
- 2026-11-01: The Monday refresh, including weekly contracts, moves to GitHub Actions (#3, #5).

## October 2026

- 2026-10-28: The GitHub repo is the source of truth; the Claude Ledger app is republished from it.
- 2026-10-28: Nightly predictions, season sim and transactions run on GitHub Actions instead of the Mac.
- 2026-10-28: All-NBA teams pulled automatically for star credit in contract values.
- 2026-10-26: Stack: plain static HTML/JS/CSV with no build step and no frameworks; Python for data (React/Vite
  and Next.js were discussed in October and not used).
- 2026-10-25: Publish the NBA Asset Tracker as a static site (#1). Data from polite API requests and one
  Basketball Reference contracts page a week; no scraping.
- 2026-10: Start with contract value (production priced against salary), then the draft pick map, then team
  balance sheets; Guess the Player and a prediction model after.
