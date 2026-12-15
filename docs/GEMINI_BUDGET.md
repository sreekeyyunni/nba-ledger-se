# Gemini budget

Gemini billing is on (prepaid credits, Dec 15, 2026). The owner's ceiling is **$5-10 a month**; the target
is **about $8 at worst, $3-5 normally**. Every Gemini job must fit the table below. If you add a job or raise
a cap, update this file in the same pull request.

## Prices used

Paid tier, $ per 1M tokens, from ai.google.dev/gemini-api/docs/pricing (checked Dec 15, 2026).
Flash is half price through Dec 31, 2026; the table uses the Jan 1, 2027 list price.

| Model | Input | Output (thinking included) |
|---|---|---|
| gemini-3.8-flash, 3.6-flash | $1.50 | $7.50 |
| gemini-3.5-flash-lite | $0.30 | $2.50 |
| gemini-3.1-flash-lite | $0.25 | $1.50 |

Google Search grounding: 5,000 free requests a month across Gemini 3 models, then $14 per 1,000.
Video: about 70 tokens per frame plus 32 per second of audio (1 fps by default).

## Monthly estimate per job

| Job | Schedule and cap | Model | Est. per month |
|---|---|---|---|
| Daily briefing (`briefing.py`) | 1 call a day, 2am ET run | Flash, low thinking | $0.40 |
| Video scout (`video_scout.py`) | 1 clip a run, 2 runs a day, first 8 min at 0.5 fps | Flash-Lite | $0.75 |
| Edge notes (`edge_notes.py`) | 1 call a day, 5:30pm ET run | Flash, low thinking | $0.35 |
| CLV diagnosis (`clv_audit.py`) | 1 call a day, 2am ET run | Flash-Lite | $0.10 |
| Injury watch (`injury_watch.py`) | only when a game is flagged, at most 7 runs a day | Flash-Lite | $0.10-0.40 |
| Weekly digest (`weekly_digest.py`) | Sundays, 1 call | Flash | $0.15 |
| Film room (`film_room.py`) | up to 6 clips a day (every team 1-2 a week), first 5 min each | Flash-Lite | $2.50 |
| Sentiment (`sentiment.py`) | Mondays, 1 search call + 1 JSON call | Flash | $0.30 (search free) |
| Trade rumor tags (`rumors.py`) | only runs with new trade headlines, at most 3 calls a UTC day (`GEMINI_RUMOR_CALLS_PER_DAY`), up to 30 headlines a call | Flash-Lite | $0.20-0.45 |
| Health check + Worker deploy smoke tests | 1 short chat question a day | Flash | $0.15 |
| **Scheduled jobs total** | | | **about $5.00-5.55** |
| AI GM chat (Worker `/`) | at most 25 a day and 200 a month, site-wide | Flash, low thinking | $0-2.20 (about 1 cent a question) |
| Ledger query (Worker `/query`) | at most 25 a day and 200 a month, site-wide | Flash-Lite | $0-0.40 |
| **Total** | | | **about $5.80 normally, $8.15 if the Worker hits its monthly caps** |
| Gemini handoff (`gemini-handoff.yml`) | only when the owner tags `@gemini-cli`; 25 turns, no rerun | Flash | about $0.50-2 per task, on top |

## Guards in the code

- `pipeline/gemini_call.py`: low thinking by default, an output-token cap on every call, at most
  `GEMINI_MAX_CALLS` (default 6) calls per script run, stops at once on 402 (prepaid balance used up),
  and prints token use and an estimated cost for every call in the job log ("Gemini usage: ...").
- `worker/worker.js`: the `GeminiBudget` Durable Object counts calls site-wide per UTC day and month (`LIMITS`).
  Past a cap the Worker answers 503 with `limit: "day"` or `"month"` and never calls Gemini. The health check
  and the deploy smoke test treat that answer as healthy.
- Free-tier leftovers removed: no retired 2.5 Flash retry (3.5 Flash-Lite is the last fallback now), no second
  handoff run on a fallback model. The 429 retry stays: paid tiers still have per-minute rate limits.

## Backstop outside the code

Set a **Monthly spend cap** in AI Studio (Spend page, Edit spend cap), about $10, and leave auto-reload off,
so even a bug can't spend more than that. When the prepaid balance reaches $0 every call returns 402; the jobs
keep their last files and the Worker says the AI GM is out for the month.
