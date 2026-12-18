# The Second Apron

An NBA project, live at **https://sreekeyyunni.github.io/nba-ledger-se/** (formerly NBA Asset Tracker).

Every NBA team as a balance sheet: contract surplus value, cap sheets and a multi-year outlook, a trade machine
and trade grader, Be the GM, an AI GM, offseason planning, nightly game predictions checked against Vegas,
a season sim, play styles, media sentiment, film notes and a daily Guess the Player.

## How it's built

Plain static files, no build step, no frameworks. GitHub Pages serves the `site/` folder from `main`
(`.github/workflows/deploy-site.yml` publishes it as it is):

- `site/`: the website. One page per tool (`home.html`, `index.html`, `gm.html`, `predict.html` and the rest; the
  full list is in the status block below), all sharing one menu and theme in `site/js/nav.js`; page scripts in
  `site/js/`, icons, share image and launch screens in `site/img/`
- `data/*.csv` and `data/*.json`, read by the pages at load time (`site/data` is a link to this folder)
- `pipeline/` (Python) writes the data on GitHub Actions; `scripts/` holds the helpers
- `worker/` is a Cloudflare Worker that lets the public AI GM and Ledger query reach Gemini without a key in any page
- `site/img/badges/*.svg` team-color code badges (no official logos; `scripts/make_badges.py` writes them from the colors in `nav.js`)

This repo is the source of truth. The Ledger app in Claude is an optional extra, republished from it with
`scripts/to_ledger.sh`.

**Contributing (people or any AI tool): read [AGENTS.md](AGENTS.md) first,** then [docs/ROADMAP.md](docs/ROADMAP.md)
and [docs/DECISIONS.md](docs/DECISIONS.md). Together they hold the rules, the owner of each area, every data file,
what's next and why things are the way they are, so any AI model can pick up the project where the last one left off.

## Automation (no Mac needed)

| Job | When | What it does |
|---|---|---|
| Nightly data | ~4:30pm and ~2am ET | Locks tonight's picks, grades last night's, betting lines, live trade values, transactions, Gemini briefing and edge notes |
| Injury watch | Hourly, evenings | Re-rates injuries against locked picks and flags big spread moves |
| Weekly data | Mondays 9am ET | Stats, play styles, contracts, contract and trade values, draft picks, cap sheets, movers, team alerts |
| Weekly digest | Sundays | Newsletter draft and an X thread |
| Film room | Sundays | Gemini tags key plays from official highlight clips |
| Sentiment | Mondays | Gemini reads the week's coverage; the script scores every team and the top players |
| Health check | Daily and after each data job | Opens one issue if a file is stale, a job fails or the site or Worker is down |
| README status | After each data job | Rewrites the status block at the bottom of this file |

- `pipeline/outputs/predictions_log.csv` is the locked-picks record. Never edit or rewrite it.
- Play styles come from ESPN play-by-play in the Monday job, so nothing depends on the Mac any more.
- Keys live only in GitHub secrets and the Worker (see rule 4 in [AGENTS.md](AGENTS.md)).
- Run any job now: Actions tab, pick the job, "Run workflow".

## Extras in the Claude app

The public site is the product. A few extras exist only in the Claude app version and are hidden or show a note here:

- **Trade grader**: "Read it with Claude" and "Save image".
- **Trade machine**: the shared trade board and image downloads.
- **Be the GM**: the shared leaderboard (runs are still saved in your browser).

The AI GM chat works on the public site too, through the Worker.

## Updating the app

1. Change pages or data on a branch here and open a pull request (see [AGENTS.md](AGENTS.md)).
2. After it merges, Pages redeploys in about a minute.
3. Claude republishes the Ledger from `main`: `scripts/to_ledger.sh <folder>` builds its files.

Small tasks can be handed to Gemini by opening an issue that mentions `@gemini-cli`. See
[Handing a task to Gemini](AGENTS.md#handing-a-task-to-gemini).

<!-- status:start -->

## Live status

_Written automatically by `scripts/readme_status.py` after each data run. Don't edit inside this block._

**Model record (live picks this season):** 235-125, 65.3% correct.

**Pages (22):** [About](site/about.html) · [Cap sheet](site/capsheet.html) · [AI GM](site/desk.html) · [Franchise mode](site/franchise.html) · [Be the GM](site/gm.html) · [Transactions](site/grader.html) · [Guess the player](site/guess.html) · [Home](site/home.html) · [Lineup lab](site/lineup.html) · [Live games](site/live.html) · [Offseason](site/offseason.html) · [Multi-year outlook](site/outlook.html) · [Tonight&#x27;s picks](site/predict.html) · [Ledger query](site/query.html) · [Who&#x27;s winning this week](site/recap.html) · [Sentiment](site/sentiment.html) · [Starting 5](site/series.html) · [Season sim](site/sim.html) · [Style lab](site/stylelab.html) · [Play styles](site/styles.html) · [Tough spots](site/tough.html) · [Deadline war room](site/warroom.html)

| Data | Updates | Last changed |
|---|---|---|
| Predictions | twice daily | Dec 17, 8:00PM ET |
| Live trade values | twice daily | Dec 17, 8:00PM ET |
| Betting lines | twice daily | Dec 17, 9:23AM ET |
| Transactions | twice daily | Dec 17, 8:00PM ET |
| Trade rumors | every two hours | Dec 18, 7:58AM ET |
| Daily briefing (Gemini) | twice daily | Dec 17, 8:00PM ET |
| Injury alerts | hourly, evenings | Dec 17, 10:47PM ET |
| Contract and trade values | Mondays, adjusted nightly | Dec 18, 12:35AM ET |
| Player stats | Mondays | Dec 14, 11:39AM ET |
| Weekly digest | Sundays | Dec 13, 11:44PM ET |
| Film room (Gemini) | Sundays | Dec 17, 2:52PM ET |
| Media sentiment (Gemini) | Mondays | Dec 14, 3:45PM ET |
| Play styles | Mondays | Dec 17, 8:00PM ET |

<!-- status:end -->
