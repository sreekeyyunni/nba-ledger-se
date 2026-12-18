# Roadmap

What the project is for and what's next. The Lead AI keeps this current (see AGENTS.md).
Last reviewed: Dec 14, 2026.

## What this is

The Second Apron is a fun NBA product first: every team as a balance sheet, plus tools fans come back to
(trade machine, Be the GM, predictions, Guess the Player). Whether it ever makes money is undecided and is not
a goal for now. It should stay cheap or free to run, fully automated, auditable, and easy to hand to any AI model.

## Owner's goals

- **Launch and get traffic.** Real visitors, not just a working site. Natural moments: the Feb 11, 2027 trade
  deadline (trade tools) and the Feb 19-21 All-Star break in Phoenix.
- **Fully automated and auditable.** No step should need the Mac or a person; every number traceable to its
  source and date (git history, locked predictions log, health check).
- **Privacy for the owner.** The site shouldn't put the owner's real name in front of visitors.
- **Hosting on Cloudflare** is the long-term preference (the AI GM Worker is already there; pages are on GitHub Pages today).
- **Model-agnostic.** The owner can switch the main AI at any time and the project continues without losing context.
- **Maybe monetize later.** Only if it takes off; nothing is built for it yet.

## Now

- Lineup lab (`lineup.html`) shipped Dec 18: watch whether the fit terms read sensibly for real lineups; once
  free lineup data exists (or our own ESPN play-by-play gives five-man stints), fit the term sizes instead of setting them by hand.
- Live games (`live.html`) now flags swing plays on the win-probability chart, Dec 18. Check the wording on a few real
  nights and tune the thresholds in `site/js/swings.js` if it flags too much or too little.
- AI GM haggling (`desk.html` "Make a deal") shipped Dec 18: tune each GM's asking price and patience once fans use it;
  the site's surplus model rates many young players as liabilities, which makes some pitches odd.
- Style lab (`stylelab.html`, beta) is live: tune how much each style role is worth once more of the season is in,
  and check the swap list reads sensibly for every team. Playbook animations and scouting report shipped Dec 16 (PR #62).
  Next, separate tasks: fix the rim protection / points-allowed overlap in the winning formula; weight the scouting
  report's player example by minutes so starters beat bench specialists.
- Public launch before Christmas (target Mon Dec 21): pre-launch fixes in the launch PR; owner buys the domain and sets up
  the `second-apron` Worker (docs/CLOUDFLARE_HOSTING.md), then the cutover PR. After launch: Cloudflare Web Analytics.
- Opt-in phone alerts for your team are built (My team card). Check that real phones receive them after the first
  Worker deploy, iPhone from the Home Screen app included.
- Merge or close open pull requests: #39 (film room daily) and #2 (old landing page from October, likely stale).
- Confirm the new Monday sentiment job's first run looks as good as the hand-made weeks.
- Deadline war room (`warroom.html`) is live for the Feb 11, 2027 deadline; watch the rumor feed's tagging quality
  in its first weeks. Later: move the Trade lab in `gm.html` onto the shared `tradecheck.js`.
- Predictor retest on the richer ML dataset done Dec 15 (`pipeline/ml/results/retest_summary.md`): the line stays
  best, so live picks are unchanged. Rerun once `pipeline/data/injury_history.csv` has a few months of pregame lists.

- Franchise mode (`franchise.html`, beta) is live: watch that AI free agency and trades look sensible over 5-8 seasons,
  and tune player aging and asking prices once real users play it. Hook its final screen to share cards when they land.

## Next (proposed, not decided)

- Traffic plan for the trade deadline: posts on r/nba and X (the Sunday digest already drafts an X thread). Share cards
  for trades and sims shipped Dec 18, 2026 (`sharecard.js`); still to do: a pick-ownership card, and cards for the new
  offseason sim and lineup lab.
- Privacy: the repo and URLs show the owner's GitHub handle and the Worker's `sreekar-e` subdomain. Options: an
  own domain on Cloudflare, a project-only GitHub account or organization, a private repo with public Pages elsewhere.
- Move pages from GitHub Pages to Cloudflare (same static files, no build step) so the repo can go private.
  Prepared Dec 15, 2026: config and steps in [CLOUDFLARE_HOSTING.md](CLOUDFLARE_HOSTING.md); waiting on the owner's
  domain and Cloudflare setup.
- Check data source terms before anything is ever sold (Basketball Reference contracts and stats in particular).

## Considered and not used

- Vercel (the Hobby plan bars commercial use) and Netlify (hard free-tier cap) for hosting, Oct 2026.
