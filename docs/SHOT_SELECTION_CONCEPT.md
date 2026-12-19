# Where do these teams look for shots?

For review only. No site changes proposed for deployment yet.

Show two half courts side by side, or stack them on phones. Start with the share of attempts in each zone. Let the fan switch to shooting percentage to see whether a team converts those shots. Use the same color scale on both courts and print the numbers in each zone. Keep a text comparison available for small screens and screen readers.

## Boston versus Denver

Boston takes about 12 more threes per 100 shot attempts than Denver. Almost the entire gap comes from above the break, where Boston takes about 11 more. The two teams use the corners at nearly the same rate.

| Zone | Boston attempts per 100 | Denver attempts per 100 |
| --- | ---: | ---: |
| Restricted area | 24.1 | 28.7 |
| Rest of the paint | 15.7 | 19.2 |
| Mid-range | 10.8 | 14.6 |
| Corner three | 11.8 | 11.1 |
| Above-the-break three | 37.7 | 26.4 |

Source: `data/team_styles.csv` at `7780c4b`. Multiply each zone’s `_fga_share` by 100. Rounding can affect totals. Three-point shares before rounding are 49.47% and 37.50%. Use `_fg_pct` for accuracy and mark missing values unavailable.

These are season-wide shot profiles. They cannot establish which play produced a shot, where each defender stood or how the teams would perform against each other. Avoid invented player paths. If animation helps, use it to show the change in zone shares when switching teams.
