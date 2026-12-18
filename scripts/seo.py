"""Search and link-preview tags for every page, plus robots.txt and sitemap.xml: python3 scripts/seo.py
Writes a <!--seo--> ... <!--/seo--> block after the <!--pwa--> block (description, Open Graph and X card tags,
canonical link) and sets each page's <title> to "<name> · The Second Apron". Don't hand-edit the block; change
PAGES here and rerun. When the site moves to its own domain, change SITE and rerun (link previews need full URLs).
The share image is site/img/og.png (scripts/make_og.py)."""
import html, os, re

SITE = "https://sreekeyyunni.github.io/nba-ledger-se/"
NAME = "The Second Apron"
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
# page -> (title, description). Title None = just the site name. Pages not listed (404) get no block.
PAGES = {
    "home.html": (None, "Every NBA team as a balance sheet: who's winning this week and why, tonight's picks, contracts, trades and cap math."),
    "about.html": ("About", "What The Second Apron is: a front office in your pocket for NBA fans who don't have time to watch every game."),
    "recap.html": ("Who's winning this week", "Didn't watch? Every NBA team's last two weeks in plain English: why they're winning or losing, who's hot, and how hard the schedule was."),
    "predict.html": ("Tonight's picks", "Tonight's NBA picks with win odds, the Vegas line next to ours, and a public track record of every pick."),
    "live.html": ("Live games", "Live NBA scores, play-by-play and win probability that explains the swing plays, with trade values that move during the game."),
    "sentiment.html": ("Sentiment", "Who's hot in the news: weekly media sentiment for every NBA team and its key players."),
    "grader.html": ("Transactions", "Every NBA signing, waiver and trade this season, graded on contract value and cap impact."),
    "index.html": ("Contracts and trade values", "Every NBA contract valued against production: player trade values, team rankings and a trade machine with real cap rules."),
    "capsheet.html": ("Cap sheet", "Every NBA team's salary cap sheet by season: payroll, tax line, aprons, dead money and room."),
    "styles.html": ("Play styles", "How every NBA team and player plays: shot zones, play types, pace and how styles fit together."),
    "franchise.html": ("Franchise mode", "Run an NBA team for several seasons: the lottery and draft, re-signing, free agency and trades under the real cap and apron rules, against 29 AI front offices."),
    "stylelab.html": ("Style lab", "See how your NBA team plays, what this season's winners look like, and which style changes or swaps would add wins and trade value."),
    "lineup.html": ("Lineup lab", "Put any five NBA players on one floor and see their projected net rating, positional fit and play-style chemistry."),
    "outlook.html": ("Multi-year outlook", "Every NBA team's contract value, payroll and draft picks projected over the next four seasons."),
    "tough.html": ("Tough spots", "Which NBA teams and players are in the worst spots: cap trouble, contract disputes coming, and players stuck where they are."),
    "query.html": ("Ledger query", "Ask the NBA contract and cap data a question in plain English and get a table and chart back."),
    "warroom.html": ("Deadline war room", "NBA trade deadline war room: every trade rumor in one feed, graded on the spot with the salary-matching and apron math done for you."),
    "gm.html": ("Be the GM", "Run your favorite NBA team: front-office challenges, trades that must pass the cap rules, and a five-year cap sandbox."),
    "desk.html": ("AI GM", "Ask an AI general manager anything about your NBA team: contracts, cap space, picks and trades that actually work."),
    "offseason.html": ("Offseason", "Plan your NBA team's summer: cap space, free agents, re-signings and the draft board."),
    "sim.html": ("Season sim", "Simulate the rest of the NBA season thousands of times: playoff odds, seeds and title chances for every team."),
    "series.html": ("Starting 5", "Build a starting five and play a best-of-seven series against another lineup."),
    "guess.html": ("Guess the player", "A daily NBA puzzle: one mystery player, six clues from the numbers. How fast can you get it?"),
}


def block(page, title, desc):
    url = SITE + ("" if page == "home.html" else page)
    full = f"{title} · {NAME}" if title else NAME
    a = lambda s: html.escape(s, quote=True)
    return ("<!--seo-->"
            f'<meta name="description" content="{a(desc)}"><link rel="canonical" href="{a(url)}">'
            f'<meta property="og:type" content="website"><meta property="og:site_name" content="{NAME}">'
            f'<meta property="og:title" content="{a(full)}"><meta property="og:description" content="{a(desc)}">'
            f'<meta property="og:url" content="{a(url)}"><meta property="og:image" content="{SITE}img/og.png">'
            '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
            f'<meta property="og:image:alt" content="{NAME}: every NBA team as a balance sheet">'
            '<meta name="twitter:card" content="summary_large_image">'
            f'<meta name="twitter:title" content="{a(full)}"><meta name="twitter:description" content="{a(desc)}">'
            f'<meta name="twitter:image" content="{SITE}img/og.png">'
            "<!--/seo-->"), full


for page, (title, desc) in PAGES.items():
    p = os.path.join(ROOT, page)
    s = open(p, encoding="utf-8").read()
    s = re.sub(r"<!--seo-->.*?<!--/seo-->", "", s, flags=re.S)
    s = re.sub(r'<meta name="description"[^>]*>', "", s)
    tags, full = block(page, title, desc)
    s = re.sub(r"<title>.*?</title>", f"<title>{html.escape(full)}</title>", s, count=1, flags=re.S)
    m = re.search(r"<!--/pwa-->", s) or re.search(r"<meta[^>]*charset[^>]*>", s, re.I)
    s = s[:m.end()] + tags + s[m.end():]
    open(p, "w", encoding="utf-8").write(s)

with open(os.path.join(ROOT, "robots.txt"), "w") as f:
    f.write(f"User-agent: *\nAllow: /\n\nSitemap: {SITE}sitemap.xml\n")
with open(os.path.join(ROOT, "sitemap.xml"), "w") as f:
    f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
    for page in PAGES:
        f.write(f"  <url><loc>{SITE}{'' if page == 'home.html' else page}</loc></url>\n")
    f.write("</urlset>\n")
print(f"seo tags on {len(PAGES)} pages, robots.txt, sitemap.xml")
