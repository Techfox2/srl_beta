"""The racing helmet. Origin in the middle of the head, face towards -z, metres.

The shell is a smooth surface through measured-looking control points, given as a distance from the middle for every
direction. Offsets of that surface make shell, lining, visor and ridges; openings are cut out with booleans.
"""
import os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cars"))
from kit import *
from scipy.spatial import Delaunay
import shapely, shapely.geometry as sg, shapely.affinity as sa

SIDE = [(-.112, -.125), (-.146, -.110), (-.166, -.078), (-.163, -.048), (-.156, -.022), (-.149, .006), (-.139, .036), (-.122, .068), (-.092, .100), (-.050, .126), (0, .138), (.050, .132), (.098, .108), (.134, .072), (.152, .030), (.155, -.015), (.146, -.060), (.128, -.100), (.105, -.128), (.05, -.150), (0, -.155), (-.06, -.150)]
FRONT = [(.045, .130), (.082, .106), (.108, .071), (.122, .030), (.1265, -.010), (.124, -.050), (.116, -.090), (.102, -.125), (.06, -.150)]
PLAN = {-.076: [(.040, -.160), (.074, -.139), (.099, -.101), (.114, -.055), (.121, 0), (.115, .058), (.095, .102), (.058, .131)], .005: [(.040, -.143), (.075, -.123), (.100, -.088), (.117, -.045), (.123, .052), (.107, .099), (.072, .134), (.035, .150)], .070: [(.040, -.114), (.070, -.095), (.093, -.062), (.105, -.020), (.104, .040), (.086, .084), (.050, .117)], -.118: [(.040, -.122), (.070, -.108), (.090, -.080), (.101, -.040), (.100, .030), (.085, .075), (.05, .103)]}
_pts = np.array([(0, y, z) for z, y in SIDE] + [(s * x, y, 0) for x, y in FRONT for s in (1, -1)] + [(s * x, y, z) for y, r in PLAN.items() for x, z in r for s in (1, -1)])
_R = np.linalg.norm(_pts, axis=1); _D = _pts / _R[:, None]
_k = lambda a, b: np.sqrt(np.maximum(2 - 2 * a @ b.T, 0) + 0.004) ** 3
_n = len(_D); _A = np.zeros((_n + 4, _n + 4)); _A[:_n, :_n] = _k(_D, _D) + np.eye(_n) * 0.012; _A[:_n, _n] = 1; _A[:_n, _n + 1:] = _D; _A[_n:, :_n] = _A[:_n, _n:].T
_W = np.linalg.solve(_A, np.r_[_R, 0, 0, 0, 0])


def radius(d):
    return np.concatenate([_k(q, _D) @ _W[:_n] for q in np.array_split(d, max(1, len(d) // 20000))]) + _W[_n] + d @ _W[_n + 1:]


def ico(level):
    p = (1 + 5 ** .5) / 2; V = unit(np.array([(-1, p, 0), (1, p, 0), (-1, -p, 0), (1, -p, 0), (0, -1, p), (0, 1, p), (0, -1, -p), (0, 1, -p), (p, 0, -1), (p, 0, 1), (-p, 0, -1), (-p, 0, 1)], float))
    F = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
    for _ in range(level):
        E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); u, inv = np.unique(E, axis=0, return_inverse=True); m = len(V) + inv.ravel().reshape(3, -1).T; V = np.concatenate([V, unit(V[u[:, 0]] + V[u[:, 1]])])
        F = np.concatenate([np.stack([F[:, 0], m[:, 0], m[:, 2]], 1), np.stack([m[:, 0], F[:, 1], m[:, 1]], 1), np.stack([m[:, 2], m[:, 1], F[:, 2]], 1), m])
    return V, F


DIR, FACE = ico(6)


def surface(d, off=0.0):
    """Points and normals of the shell, moved out along the normal by `off` (a number or a function of azimuth and height)."""
    f = lambda q: q * radius(q)[:, None]
    a = np.where(np.abs(d[:, :1]) < .8, [[1., 0, 0]], [[0, 1., 0]]); t = unit(np.cross(a, d)); b = np.cross(d, t); e = 0.004
    n = unit(np.cross(f(unit(d + t * e)) - f(unit(d - t * e)), f(unit(d + b * e)) - f(unit(d - b * e)))); n *= np.sign(np.einsum("ij,ij->i", n, d))[:, None]; p = f(d)
    if callable(off):
        g = lambda q: (lambda w: w + surface_n(q) * off(np.arctan2(w[:, 0], -w[:, 2]), w[:, 1])[:, None])(f(q)); surface_n = lambda q: _normal(q)
        P = g(d); N = unit(np.cross(g(unit(d + t * e)) - g(unit(d - t * e)), g(unit(d + b * e)) - g(unit(d - b * e)))); N *= np.sign(np.einsum("ij,ij->i", N, d))[:, None]; return P, N
    return p + n * off, n


def _normal(d):
    f = lambda q: q * radius(q)[:, None]; a = np.where(np.abs(d[:, :1]) < .8, [[1., 0, 0]], [[0, 1., 0]]); t = unit(np.cross(a, d)); b = np.cross(d, t); e = 0.004
    n = unit(np.cross(f(unit(d + t * e)) - f(unit(d - t * e)), f(unit(d + b * e)) - f(unit(d - b * e)))); return n * np.sign(np.einsum("ij,ij->i", n, d))[:, None]


def hull(off, mat):
    p, n = surface(DIR, off); return solid(p, n, FACE, mat)


K = 0.13  # metres of arc per radian, so outlines can be drawn in near-true sizes


def wrap(poly, mat, r0=0.03, r1=0.26):
    """A cutter: an outline drawn as (arc, height) round the vertical axis, pushed outwards from r0 to r1."""
    if poly.geom_type == "MultiPolygon": return union(*[wrap(q, mat, r0, r1) for q in poly.geoms])
    poly = sg.polygon.orient(shapely.segmentize(poly.simplify(1e-5), 0.0035)); rings = [np.asarray(poly.exterior.coords)[:-1]] + [np.asarray(i.coords)[:-1] for i in poly.interiors]; edge = np.concatenate(rings)
    x0, y0, x1, y1 = poly.bounds; g = np.stack(np.meshgrid(np.arange(x0, x1, .010), np.arange(y0, y1, .012)), -1).reshape(-1, 2); inner = poly.buffer(-0.005); g = g[shapely.contains_xy(inner, g[:, 0], g[:, 1])] if not inner.is_empty else g[:0]
    v = np.concatenate([edge, g]); t = Delaunay(v).simplices; c = v[t].mean(1); t = t[shapely.contains_xy(poly, c[:, 0], c[:, 1])]; a, b, q = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; ar = (b[:, 0] - a[:, 0]) * (q[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (q[:, 0] - a[:, 0]); t = t[np.abs(ar) > 1e-12]; ar = ar[np.abs(ar) > 1e-12]; t[ar < 0] = t[ar < 0][:, ::-1]
    f = lambda r: np.stack([r * np.sin(v[:, 0] / K), v[:, 1], -r * np.cos(v[:, 0] / K)], 1); n = len(v); V = np.concatenate([f(r0), f(r1)]); F = [t[:, ::-1], t + n]; o = 0
    for r in rings:
        i = o + np.arange(len(r)); j = o + np.roll(np.arange(len(r)), -1); o += len(r); F += [np.stack([i, j, i + n], 1), np.stack([j, j + n, i + n], 1)]
    return solid(V, np.zeros_like(V), np.concatenate(F), mat, False)


def mirrored(pts):
    """Outline given for the right half, from the top middle round to the bottom middle."""
    p = [tuple(q) for q in pts]; return p + [(-x, y) for x, y in reversed(p) if abs(x) > 1e-9]


def spot(az, y, off=0.0):
    """Point and normal on the shell at an azimuth and a height."""
    r = 0.13
    for _ in range(12):
        d = unit(np.array([[r * np.sin(az), y, -r * np.cos(az)]])); p, n = surface(d); r *= (np.hypot(p[0, 0], p[0, 2]) / r) * 1.0; r += (y - p[0, 1]) * 0.0
        d = unit(np.array([[r * np.sin(az), y, -r * np.cos(az)]])); p, n = surface(d)
    return p[0] + n[0] * off, n[0]


def ground(m, mat="gloss", front=-0.122, slope=0.055):
    """Everything above the bottom rim."""
    y = lambda z: front + slope * (z + 0.14); return m - prism(sg.Polygon([(-.4, -.5), (.4, -.5), (.4, y(.4)), (-.4, y(-.4))]), -.4, .4, "x", mat)


def build():
    out = {}
    def add(m, part=0):
        for mat, v in tris(m).items():
            if mat != "drop": out.setdefault((mat, part), []).append(v)
    eye = shape(mirrored([(0, .043), (.060, .042), (.120, .037), (.165, .026), (.192, .008), (.186, -.008), (.150, -.022), (.100, -.030), (.050, -.034), (0, -.035)]), 0.008, 8)
    pane = shape(mirrored([(0, .056), (.070, .054), (.130, .048), (.180, .038), (.222, .030), (.236, .012), (.222, -.006), (.190, -.016), (.155, -.031), (.100, -.040), (.050, -.044), (0, -.045)]), 0.008, 8)
    # Shell: thin composite with a rolled opening, a step for the visor and hair lines round it.
    cut = lambda poly, a, b, m="gap": (hull(b, m) - hull(a, m)) ^ wrap(poly, m)
    shell = hull(0, "shell") - hull(-0.0065, "liner"); shell -= wrap(eye, "rubber"); shell -= cut(pane.buffer(0.0014), -0.0012, 0.02, "gap")
    # Chin: middle intake and two slanted slots; forehead scoops; outlets at the back.
    mid = shape([(-.030, -.090), (.030, -.090), (.036, -.078), (.030, -.066), (-.030, -.066), (-.036, -.078)], .003); shell -= cut(mid, -0.0055, .02); side = [shape([(s * .058, -.089), (s * .088, -.083), (s * .094, -.069), (s * .064, -.072)], .003) for s in (1, -1)]
    for q in side: shell -= cut(q, -0.0055, .02)
    rear = [shape([(s * (.408 - a), y), (s * (.408 - a - .036), y + .003), (s * (.408 - a - .036), y + .012), (s * (.408 - a), y + .010)], .003) for s in (1, -1) for a, y in ((.012, -.012), (.012, -.034), (.060, -.010), (.060, -.032))]
    for q in rear: shell -= cut(q, -0.0055, .02)
    # Panel line of the chin bar, then the aero kick at the back: grows out of the crown and ends in a sharp edge.
    kick = lambda a, y: 0.0002 + 0.0105 * np.clip((np.abs(a) - 1.75) / 0.75, 0, 1) ** 2 * (3 - 2 * np.clip((np.abs(a) - 1.75) / 0.75, 0, 1)) * np.clip((0.112 - y) / 0.075, 0, 1) ** 1.6
    fin = (hull(kick, "shell") - hull(-0.003, "gloss")) ^ wrap(sg.Polygon([(1.7 * K, .060), (2.05 * K, .047), (2.5 * K, .036), (np.pi * K, .032), ((2 * np.pi - 2.5) * K, .036), ((2 * np.pi - 2.05) * K, .047), ((2 * np.pi - 1.7) * K, .060), ((2 * np.pi - 1.7) * K, .12), (1.7 * K, .12)]), "gloss")
    add(ground(shell)); add(ground(fin))
    for q in [mid] + side:
        ring = q.difference(q.buffer(-0.0022)); add((hull(0.0012, "gloss") - hull(-0.005, "gloss")) ^ wrap(ring, "gloss")); x0, y0, x1, y1 = q.bounds; hexes = sg.MultiPolygon([sg.Polygon([(x + .0021 * np.cos(t), y + .0021 * np.sin(t)) for t in np.arange(6) * np.pi / 3 + np.pi / 6]) for j, y in enumerate(np.arange(y0, y1, .0040)) for x in np.arange(x0 + (j % 2) * .0023, x1, .0046)]); grid = q.buffer(-0.0016).difference(hexes.buffer(0)); add((hull(-0.0028, "mesh") - hull(-0.0042, "mesh")) ^ wrap(grid, "mesh"))
    for q in rear: add((hull(0.0008, "gloss") - hull(-0.005, "gloss")) ^ wrap(q.difference(q.buffer(-0.0016)), "gloss"))
    # Two scoops on the forehead.
    for s in (1, -1):
        o = shape([(s * .027, -.112), (s * .052, -.104), (s * .056, -.070), (s * .046, -.040), (s * .036, -.040), (s * .026, -.072)], .004, 6); bump = lambda a, y: 0.0062 * np.clip((0.134 - y) / 0.030, 0, 1) ** 0.7; g = (hull(0.0068, "gloss") - hull(-0.002, "gloss")) ^ prism(o, .04, .2, "y", "gloss"); hole = prism(shape([(s * .030, -.125), (s * .049, -.125), (s * .051, -.084), (s * .032, -.086)], .002), .03, .2, "y", "gap") ^ (hull(0.0048, "gap") - hull(0.0002, "gap")); add(g - hole)
    # Lips: under the chin and along the rim.
    lip = lambda a, y: 0.0002 + 0.0075 * np.clip((-0.088 - y) / 0.024, 0, 1) ** 1.5 * np.clip((1.45 - np.abs(a)) / 0.6, 0, 1)
    add(ground((hull(lip, "gloss") - hull(-0.003, "gloss")) ^ wrap(shape([(-1.55 * K, -.14), (1.55 * K, -.14), (1.30 * K, -.112), (.95 * K, -.0985), (.55 * K, -.0945), (-.55 * K, -.0945), (-.95 * K, -.0985), (-1.30 * K, -.112)], .004), "gloss")))
    # Lining: foam body, cheek pads, rolled rim.
    foam = hull(-0.0068, "liner") - hull(-0.030, "liner"); foam -= wrap(eye.buffer(0.004), "liner", 0.03, 0.26); add(ground(foam, "liner", -0.1195))
    a = np.linspace(0, TAU, 121); rim = []
    for t in a:
        p, n = spot(t, -0.1185 + 0.055 * 0.0); rim.append(p - n * 0.0035)
    rim = np.array(rim); rim[:, 1] = -0.1215 + 0.055 * (rim[:, 2] + 0.14); add(sweep(circle(0.0050, 10), np.concatenate([rim, rim[1:2]]), "rubber")); inner = rim * [0.83, 1, 0.83] + [0, 0.004, 0]; add(sweep(circle(0.0115, 12, 0.009), np.concatenate([inner, inner[1:2]]), "liner"))
    # Eyeport seal and visor, visor band, pivots, tear-off stud.
    add((hull(0.0004, "rubber") - hull(-0.010, "rubber")) ^ wrap(eye.buffer(0.0015).difference(eye.buffer(-0.0035)), "rubber"))
    glass = (hull(0.0034, "visor") - hull(0.0008, "visor")) ^ wrap(pane, "visor"); add(glass, 1)
    brow = shape(mirrored([(0, .0545), (.070, .0525), (.130, .0465), (.176, .0375), (.176, .021), (.130, .0285), (.070, .0325), (0, .034)]), 0.002); add((hull(0.0043, "band") - hull(0.0030, "band")) ^ wrap(brow, "band"), 1)
    for s in (1, -1):
        p, n = spot(s * 1.665, .0115, 0.0); q = lathe([(-.004, 0), (-.004, .0175), (.0052, .0175), (.0066, .0160), (.0066, .0090), (.0052, .0080), (.0052, 0)], "gloss", 40, "z"); ax = unit(np.cross([0, 0, 1.0], n)); an = np.arccos(np.clip(n[2], -1, 1)); R = np.eye(3) + np.sin(an) * (S := np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])) + (1 - np.cos(an)) * S @ S; T = np.hstack([R, p[:, None]]); add(q.transform(T), 1)
        screw = lathe([(.004, 0), (.004, .0055), (.0064, .0055), (.0072, .0046), (.0072, 0)], "metal", 24, "z") - prism(sg.Polygon([(.003 * np.cos(t), .003 * np.sin(t)) for t in np.arange(6) * np.pi / 3]), .0055, .01, "z", "gap"); add(screw.transform(T), 1)
        p, n = spot(s * 2.38, -.078, 0.0); ax = unit(np.cross([0, 0, 1.0], n)); an = np.arccos(np.clip(n[2], -1, 1)); S = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); R = np.eye(3) + np.sin(an) * S + (1 - np.cos(an)) * S @ S; post = lathe([(-.003, 0), (-.003, .0095), (.0016, .0095), (.0026, .0085), (.0026, .0052), (.0085, .0040), (.0090, .0068), (.0112, .0068), (.0120, .0055), (.0120, 0)], "metal", 28, "z"); add(post.transform(np.hstack([R, p[:, None]])))
    p, n = spot(-.150 / K, .005, 0.0034); add(lathe([(-.001, 0), (-.001, .0032), (.0030, .0032), (.0036, .0026), (.0036, 0)], "metal", 18, "z").transform(np.hstack([np.stack([unit(np.cross([0, 1., 0], n)), np.cross(n, unit(np.cross([0, 1., 0], n))), n], 1), p[:, None]])), 1)
    # Chin strap, seen when the helmet is carried.
    st = [(-.088, -.070, -.030), (-.080, -.112, -.040), (-.045, -.128, -.052), (0, -.133, -.056), (.045, -.128, -.052), (.080, -.112, -.040), (.088, -.070, -.030)]; add(tube(st, 0.0016, "strap", 8, 40, True, 0.011), 2); add(rbox((.036, -.1302, -.053), (.022, .006, .027), .002, "metal", (0, 0, .24)), 2)
    return {k: (np.concatenate([a for a, _ in v]), np.concatenate([b for _, b in v])) for k, v in out.items()}


if __name__ == "__main__":
    import pickle, time; t = time.time(); P = build(); print({k: len(v[0]) for k, v in P.items()}, round(time.time() - t, 1), "s"); pickle.dump(P, open(sys.argv[1], "wb"))
