"""Draw og.png, the 1200x630 link-preview card (Reddit, X, iMessage) in the site's look:
python3 scripts/make_og.py. Needs Pillow and the Inter font (falls back to Pillow's default)."""
import os
from PIL import Image, ImageDraw, ImageFont
from make_icons import BAR, BG, BLUE, RED, WHITE, stripe

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIGHTBLUE, MUTED = "#6E9BFF", "#A7B0BE"


def font(weight, px):
    for d in ["/usr/share/fonts/opentype/inter/", "/Library/Fonts/", os.path.expanduser("~/Library/Fonts/")]:
        f = os.path.join(d, f"Inter-{weight}.otf")
        if os.path.exists(f):
            return ImageFont.truetype(f, px)
    return ImageFont.load_default()


W, H = 1200, 630
im = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(im)
d.rectangle([0, 0, W, 14], fill=BAR)
stripe(d, W, 0, 10)
x, h, y = 80, 76, 160
f = font("Black", 86)
d.polygon([(x + 18, y), (x + 18 + 34, y), (x + 34, y + h), (x, y + h)], fill=RED)
d.text((x + 72, y + h / 2), "THE SECOND", font=f, fill=WHITE, anchor="lm")
tw = d.textlength("THE SECOND ", font=f)
d.text((x + 72 + tw, y + h / 2), "APRON", font=f, fill=LIGHTBLUE, anchor="lm")
d.rectangle([x, 278, W - x, 285], fill=WHITE)
d.text((x, 330), "Every NBA team as a balance sheet.", font=font("Bold", 50), fill=WHITE)
d.text((x, 400), "Who's winning this week and why, tonight's picks,", font=font("Medium", 34), fill=MUTED)
d.text((x, 446), "trade values, cap math and Be the GM.", font=font("Medium", 34), fill=MUTED)
d.rectangle([0, H - 10, W, H], fill=BLUE)
d.rectangle([W * 0.72, H - 10, W, H], fill=RED)
im.save(os.path.join(ROOT, "site", "img", "og.png"))
print("og.png written")
