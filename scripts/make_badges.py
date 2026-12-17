"""Write site/img/badges/<TEAM>.svg: a team-color code badge for each team (no official logos).

Colors come from site/js/nav.js (P = primary where nav.js swaps it, else C; S = second color), so the
badges match the site's team colors. Run after changing those colors in nav.js:
    python3 scripts/make_badges.py
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def table(src, name):
    m = re.search(r"\b" + name + r"=\{([^}]*)\}", src)
    return dict(re.findall(r'(\w{3}):"(#[0-9A-Fa-f]{6})"', m.group(1)))


def lum(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def contrast(a, b):
    x, y = lum(a), lum(b)
    return (max(x, y) + 0.05) / (min(x, y) + 0.05)


SVG = ('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="{t}">'
       '<clipPath id="r"><rect x="2" y="2" width="60" height="60" rx="13"/></clipPath>'
       '<g clip-path="url(#r)"><rect width="64" height="64" fill="{bg}"/>'
       '<path d="M0 50h64v14H0z" fill="{s}"/><path d="M40 0h10L30 64H20z" fill="{s}" opacity=".22"/></g>'
       '<rect x="2.5" y="2.5" width="59" height="59" rx="12.5" fill="none" stroke="#8A94A6" stroke-opacity=".45"/>'
       '<text x="32" y="38.5" text-anchor="middle" font-family="Inter,\'Helvetica Neue\',Arial,sans-serif" '
       'font-weight="800" font-size="21" textLength="46" lengthAdjust="spacingAndGlyphs" fill="{ink}">{t}</text></svg>\n')


def main():
    src = open(os.path.join(ROOT, "site", "js", "nav.js"), encoding="utf-8").read()
    C, S, P = table(src, "C"), table(src, "S"), table(src, "P")
    out = os.path.join(ROOT, "site", "img", "badges")
    os.makedirs(out, exist_ok=True)
    for t in sorted(C):
        bg = P.get(t, C[t])
        s = S[t] if contrast(S[t], bg) >= 1.4 else ("#FFFFFF" if lum(bg) < 0.2 else "#000000")
        ink = "#FFFFFF" if contrast("#FFFFFF", bg) >= 3 else "#111111"
        with open(os.path.join(out, t + ".svg"), "w", encoding="utf-8") as f:
            f.write(SVG.format(t=t, bg=bg, s=s, ink=ink))
    print(len(C), "badges written to", out)


if __name__ == "__main__":
    main()
