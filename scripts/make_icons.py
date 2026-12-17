"""Write the home-screen app icons and iPhone launch screens in the site's look (black top bar, red slash mark,
NBA blue / red stripe, Inter Black). Run after changing the brand: python3 scripts/make_icons.py
Needs Pillow and the Inter font (Inter-Black); falls back to Pillow's default font.
Writes icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png and splash/*.png."""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, "site", "img")
BAR, BG, BLUE, RED, WHITE = "#0A0B0E", "#0D1015", "#1D428A", "#C8102E", "#FFFFFF"
FONTS = ["/usr/share/fonts/opentype/inter/Inter-Black.otf", "/Library/Fonts/Inter-Black.otf",
         os.path.expanduser("~/Library/Fonts/Inter-Black.otf")]
# iPhone launch screens: (CSS width, CSS height, pixel ratio). iPhone Duo is the folding iPhone (inner and cover screens).
SPLASH = [(375, 667, 2), (414, 896, 2), (375, 812, 3), (390, 844, 3), (393, 852, 3), (402, 874, 3), (414, 896, 3),
          (420, 912, 3), (428, 926, 3), (430, 932, 3), (440, 956, 3), (466, 678, 3), (626, 890, 3)]


def font(px):
    for f in FONTS:
        if os.path.exists(f):
            return ImageFont.truetype(f, px)
    return ImageFont.load_default()


def mark(d, cx, cy, h, text=True):
    """Red slanted bar plus 'SA', centred on (cx, cy), h = letter height in px."""
    f = font(int(h * 1.36))
    tw = d.textlength("SA", font=f) if text else 0
    bw, sk, gap = h * 0.42, h * 0.22, h * 0.2
    x0 = cx - (bw + sk + gap + tw) / 2
    top, bot = cy - h / 2, cy + h / 2
    d.polygon([(x0 + sk, top), (x0 + sk + bw, top), (x0 + bw, bot), (x0, bot)], fill=RED)
    if text:
        d.text((x0 + sk + bw + gap, cy), "SA", font=f, fill=WHITE, anchor="lm")


def stripe(d, w, y0, y1):
    d.rectangle([0, y0, w * 0.72, y1], fill=BLUE)
    d.rectangle([w * 0.72, y0, w, y1], fill=RED)


def icon(size, safe=1.0):
    im = Image.new("RGB", (size, size), BAR)
    d = ImageDraw.Draw(im)
    mark(d, size / 2, size * 0.47, size * 0.24 * safe)
    stripe(d, size, size * 0.925, size)
    return im


def splash(w, h):
    im = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(im)
    u = min(w, h) / 100
    mark(d, w / 2, h * 0.44, u * 16)
    d.text((w / 2, h * 0.44 + u * 18), "THE SECOND APRON", font=font(int(u * 6.2)), fill=WHITE, anchor="mt")
    stripe(d, w, h - u * 2.2, h)
    return im


if __name__ == "__main__":
    for name, size, safe in [("icon-192.png", 192, 1), ("icon-512.png", 512, 1), ("apple-touch-icon.png", 180, 1),
                             ("icon-maskable-512.png", 512, 0.8)]:
        icon(size, safe).save(os.path.join(IMG, name))
    os.makedirs(os.path.join(IMG, "splash"), exist_ok=True)
    for w, h, r in SPLASH:
        splash(w * r, h * r).save(os.path.join(IMG, "splash", f"{w}x{h}@{r}.png"))
    print("icons and", len(SPLASH), "launch screens written")
