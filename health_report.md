Checked 2026-12-15 03:30 UTC.

## Problems

- `data/game_stories.json`: missing
- Workflow `game-stories.yml`: couldn't read its runs (HTTP Error 404: Not Found)
- Site: https://sreekeyyunni.github.io/nba-ledger-se/ didn't load (<urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>)
- AI GM Worker: request failed (<urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>)
- Live games: ESPN scoreboard didn't answer (<urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>)

## Scheduled jobs

| Workflow | Last success | Last run |
|---|---|---|
| `nightly-data.yml` | 0h ago | success |
| `injury-watch.yml` | 15h ago | success |
| `weekly-data.yml` | 11h ago | success |
| `weekly-digest.yml` | 23h ago | success |
| `film-room.yml` | 0h ago | success |
| `sentiment.yml` | 10h ago | success |

## Data files

| File | Schedule | Last changed | |
|---|---|---|---|
| `data/accolades.csv` | no age limit | 2.1 days | ok |
| `data/cap_sheet.csv` | no age limit | 11h | ok |
| `data/cap_sheet_lines.csv` | no age limit | 11h | ok |
| `data/contract_value.csv` | nightly | 0h | ok |
| `data/contracts_clean.csv` | no age limit | 11h | ok |
| `data/daily_recap.json` | nightly, Gemini | 0h | ok |
| `data/dead_2027_28.csv` | no age limit | 2.1 days | ok |
| `data/dead_money.csv` | no age limit | 2.1 days | ok |
| `data/draft_picks.csv` | no age limit | 11h | ok |
| `data/edge_notes.json` | nightly, Gemini | 29h | ok |
| `data/film_room.json` | daily film room, Gemini | 0h | ok |
| `data/game_stories.json` | nightly game stories, Gemini | ? | ⚠️ |
| `data/injury_alerts.json` | hourly injury watch | 15h | ok |
| `data/live_values.csv` | nightly | 0h | ok |
| `data/model_audit.json` | nightly | 0h | ok |
| `data/movers.csv` | Monday weekly | 11h | ok |
| `data/odds.csv` | nightly | 18h | ok |
| `data/player_ids.csv` | no age limit | 2.1 days | ok |
| `data/player_styles.csv` | Monday weekly (ESPN play-by-play) | 11h | ok |
| `data/positions.csv` | no age limit | 11h | ok |
| `data/predictions.csv` | nightly | 0h | ok |
| `data/prospects.csv` | no age limit | 2.1 days | ok |
| `data/recap.csv` | Mon/Wed/Fri recap | 18h | ok |
| `data/sentiment_players.csv` | no age limit | 7h | ok |
| `data/sentiment_sources.csv` | no age limit | 7h | ok |
| `data/sentiment_teams.csv` | Monday sentiment, Gemini | 7h | ok |
| `data/sim_data.json` | nightly | 0h | ok |
| `data/team_cap.csv` | no age limit | 2.1 days | ok |
| `data/team_power.csv` | nightly | 0h | ok |
| `data/team_styles.csv` | Monday weekly (ESPN play-by-play) | 11h | ok |
| `data/team_styles_league.csv` | Monday weekly (ESPN play-by-play) | 11h | ok |
| `data/team_summary.csv` | nightly | 0h | ok |
| `data/trade_values.csv` | nightly | 0h | ok |
| `data/transactions.csv` | nightly (quiet days happen) | 18h | ok |
| `data/video_intel.json` | nightly, Gemini | 0h | ok |
| `data/weekly_digest.md` | Sunday digest | 23h | ok |
| `pipeline/data/advanced_2026_27.csv` | Monday weekly | 11h | ok |
| `pipeline/data/pbp/2026-27/index.csv` | Monday weekly (ESPN play-by-play) | 11h | ok |
