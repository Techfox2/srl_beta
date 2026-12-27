"""Draws the league's logo, the way it lies on the floor at the end of the opening, into src/client/assets/logo.svg and onto the browser's tab (index.html).

    python tools/logo.py      needs fonttools and brotli

The numbers are those of src/client/gfx/showroom.ts: the swoop, the lanes and the plane with the letters. Change both together, then run tools/icons.mjs.
"""
import os
import re
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = os.path.dirname(os.path.abspath(__file__)); COL = ("#fcf551", "#75e8f1", "#d35faa"); LANE, WIDE = 3.3, 2.35; K = 10  # units per metre
SWOOP = ((-74, -58), (-48, 2), (-34, 11.5), (86, 8.6))
r = lambda v: f"{v:.1f}".rstrip("0").rstrip(".").replace("-0", "0") if abs(v) < .05 else f"{v:.1f}".rstrip("0").rstrip(".")


def at(t):
    p = [sum(b * q[i] for b, q in zip(((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3), SWOOP)) for i in (0, 1)]
    d = [3 * sum(b * (SWOOP[k + 1][i] - SWOOP[k][i]) for k, b in enumerate(((1 - t) ** 2, 2 * t * (1 - t), t * t))) for i in (0, 1)]; return p, d


def lane(off, n=12):
    """A curve beside the swoop, as a chain of cubics through points of it."""
    q = []
    for i in range(n + 1):
        t = i / n; h = 1e-4; f = lambda t: (lambda p, d, l: (p[0] - d[1] / l * off, p[1] + d[0] / l * off))(*at(t), sum(x * x for x in at(t)[1]) ** .5); a, b, c = f(t), f(max(0, t - h)), f(min(1, t + h)); w = min(1, t + h) - max(0, t - h); q.append((a, ((c[0] - b[0]) / w / n / 3, (c[1] - b[1]) / w / n / 3)))
    s = f"M{r(q[0][0][0] * K)} {r(q[0][0][1] * K)}"
    for (a, u), (b, v) in zip(q, q[1:]): s += "C" + " ".join(r(x * K) for x in (a[0] + u[0], a[1] + u[1], b[0] - v[0], b[1] - v[1], *b))
    return s


def letters():
    """The same text on the same canvas of 2048 x 900 that the opening paints: 860 px, the middle at 1010, the baseline at 760."""
    f = instantiateVariableFont(TTFont(os.path.join(HERE, "../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-italic.woff2")), {"wght": 900, "wdth": 125}); g, m, e = f.getGlyphSet(), f.getBestCmap(), 860 / f["head"].unitsPerEm
    names = [m[ord(c)] for c in "SRL"]; wide = sum(g[n].width for n in names) * e; fit = min(1, 1880 / wide); sx, sy = 54 / 2048 * K, 23.7 / 900 * K; pen = SVGPathPen(g, r); x = 0
    for n in names: g[n].draw(TransformPen(pen, (e * fit * sx, 0, 0, -e * sy, (3 - 1024 * 54 / 2048) * K + (1010 + (x * e - wide / 2) * fit) * sx, (-4.6 - 450 * 23.7 / 900) * K + 760 * sy))); x += g[n].width
    return pen.getCommands(), 70 * sy


if __name__ == "__main__":
    d, edge = letters(); L, R, T, B = -318, 372, -140, 142; lean = 40  # the ends of the stripes lean like the letters
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-290 -131 612 264"><clipPath id="c"><path d="M{L + 2 * lean} {T}H{R}L{R - 2 * lean} {B}H{L}Z"/></clipPath><g fill="none" stroke-width="{WIDE * K}" clip-path="url(#c)">'
    svg += "".join(f'<path stroke="{c}" d="{lane((i - 1) * LANE)}"/>' for i, c in enumerate(COL)) + f'</g><path fill="#f3f0ea" stroke="#0b0c12" stroke-width="{edge:.1f}" paint-order="stroke" d="{d}"/></svg>\n'
    open(os.path.join(HERE, "../src/client/assets/logo.svg"), "w").write(svg)
    # The picture on the browser's tab stands in the page itself. As a file, Vite would leave it outside the single-file build, and the logo of the menu with it.
    p = os.path.join(HERE, "../index.html"); page = open(p).read(); uri = "data:image/svg+xml," + svg.strip().replace('"', "'").replace("#", "%23").replace("<", "%3C").replace(">", "%3E"); page, n = re.subn(r'(<link rel="icon" href=")[^"]*', lambda m: m[1] + uri, page); assert n == 1; open(p, "w").write(page); print(len(svg), "bytes")
