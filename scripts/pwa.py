"""Add home-screen app tags (manifest, icons, standalone mode, iPhone launch screens) to every page: python scripts/pwa.py
The status bar is black-translucent: the page runs under it and nav.js pads the black top bar by the safe area."""
import glob, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_icons import SPLASH

STARTUP = "".join(
    f'<link rel="apple-touch-startup-image" href="img/splash/{w}x{h}@{r}.png" media="(device-width:{w}px) and '
    f'(device-height:{h}px) and (-webkit-device-pixel-ratio:{r}) and (orientation:portrait)">' for w, h, r in SPLASH)
TAGS = ('<!--pwa--><link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="img/apple-touch-icon.png">'
        '<link rel="icon" href="img/icon-192.png"><meta name="theme-color" content="#0A0B0E"><meta name="apple-mobile-web-app-capable" content="yes">'
        '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">'
        '<meta name="apple-mobile-web-app-title" content="Second Apron">' + STARTUP + '<!--/pwa-->')
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
for p in glob.glob(os.path.join(root, "*.html")):
    s = open(p, encoding="utf-8").read()
    s = re.sub(r"<!--pwa-->.*?<!--/pwa-->", "", s, flags=re.S)
    m = re.search(r"<meta[^>]*charset[^>]*>", s, re.I) or re.search(r"<head[^>]*>", s, re.I)
    s = s[:m.end()] + TAGS + s[m.end():] if m else TAGS + s
    open(p, "w", encoding="utf-8").write(s)
print("pwa tags added")
