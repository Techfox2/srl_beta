"""Things every car needs: a body with depth-limited cuts, lamps, wheels, wings, cabins."""
import numpy as np
from functools import lru_cache
from kit import *


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def flare(p, wheels, h=0.02, r0=0.44, r1=0.62, top=1.0):
    """Pushes the skin out round each wheel (z, y, height, inner radius, outer radius)."""
    for w in wheels:
        z, y, hh, a, b = w if len(w) == 5 else (*w, h, r0, r1); rho = np.hypot(p[:, 2] - z, (p[:, 1] - y)); k = 1 - ss(a, b, rho); p[:, 0] += np.sign(p[:, 0]) * hh * k * ss(0.5, 0.75, np.abs(p[:, 0]))
    return p


class Skin:
    """A lofted surface that can also be asked for a copy of itself a few millimetres further in."""
    def __init__(self, keys, radii, span, **kw):
        self.a = (keys, radii, span); self.kw = kw; self.c = {}

    def __call__(self, inset=0.0, mat="paint"):
        k = (round(inset, 5), mat)
        if k not in self.c:
            self.c[k] = loft(*self.a, inset=inset, mat=mat, **self.kw)
        return self.c[k]


class Car:
    def __init__(self):
        self.adds, self.cuts, self.parts, self.skins = [], [], [], []

    def skin(self, s):
        self.skins.append(s); self.adds.append(s()); return s

    def inner(self, d, mat="black"):
        return union(*[s(d, mat) for s in self.skins])

    def cut(self, tool):
        self.cuts.append(tool)

    def recess(self, tool, depth, mat="black"):
        """Cuts along a tool, but only to a depth below the skin; the floor follows the bodywork."""
        self.cuts.append(tool - self.inner(depth, mat))

    def shell(self, tool, d0, d1, mat):
        """A sheet lying d0..d1 below the skin, cut to the tool's outline."""
        return (self.inner(d0, mat) - self.inner(d1, mat)) ^ tool

    def seam(self, line, axis, a, b, w=0.0045, depth=0.012, close=False):
        t = prism(strip(line, w, close), a, b, axis, "gap"); self.recess(t, depth, "gap")

    def add(self, m, part=0):
        """Trim. part: 1 front wing or splitter, 2 rear wing, 3 mirrors, 4 moving flap, 5 steering wheel, 6 cabin, 7 blades of a fan."""
        self.parts.append((m, part))

    def pair(self, m, part=0):
        self.add(m, part); self.add(flip(m), part)

    def body(self):
        b = union(*self.adds)
        for c in self.cuts:
            b -= c
        return b

    def finish(self):
        out = {}
        def put(t, part):
            for k, v in t.items():
                if k == "drop": continue
                out.setdefault((k, part), []).append(v)
        put(tris(self.body()), 0)
        for m, p in self.parts:
            put(tris(m), p)
        return {k: (np.concatenate([a for a, _ in v]), np.concatenate([b for _, b in v])) for k, v in out.items()}


def glaze(c, top, poly, ax, a, b, edge=0.016):
    """A window: hole, tinted pane, dark border."""
    mk = (lambda q, m: prism(q, a, b, ax, m)) if ax != "x" else (lambda q, m: both(prism(q, a, b, ax, m)))
    c.cut(mk(poly, "frit")); c.add((top(0.003, "glass") - top(0.006, "drop")) ^ mk(poly.buffer(-0.001), "drop")); c.add((top(0.002, "frit") - top(0.010, "frit")) ^ mk(poly.buffer(-0.0005).difference(poly.buffer(-edge)), "frit"))


def banner(c, top, poly, y, mat="acc_c"):
    """The sun strip across the top of a windscreen."""
    x0, y0, x1, y1 = poly.bounds; c.add((top(0.0005, mat) - top(0.0035, "drop")) ^ prism(poly.buffer(-0.002).intersection(sg.box(x0, y, x1, y1)), -1.4, 0.5, "z", "drop"))


def wells(c, *w):
    """Wheel housings: (z, y, radius, inner x)."""
    for z, y, r, x in w: c.cut(both(lathe([(x, 0), (1.3, 0), (1.3, r), (x, r)], "well", 72, "x", (0, y, z))))


def louvres(c, skin, x0, x1, z0, z1, n, depth=0.05, rise=0.0, mat="acc_a", y=(0.5, 1.2), slant=0.0, both_sides=True):
    """Slatted opening in a top surface."""
    for s in ((1, -1) if both_sides else (1,)):
        v = shape([(s * x0, z0), (s * x1, z0 + slant), (s * x1, z1 + slant), (s * x0, z1)], 0.015); c.recess(prism(v, *y, "y", "black"), depth, "black"); p = (z1 - z0) / n
        for i in range(n):
            z = z0 + p * (i + 0.12); c.add((skin(-rise, mat) - skin(0.028, mat)) ^ prism(sg.Polygon([(s * x0, z), (s * x1, z + slant), (s * x1, z + slant + p * 0.42), (s * x0, z + p * 0.42)]).intersection(v.buffer(0.002)), *y, "y", mat))


def grille(c, skin, poly, z0, z1, depth, cell=0.022, rim=0.012, mat="mesh", back="black"):
    """A mouth in the nose or tail with honeycomb a little way in and a dark lip."""
    c.recess(prism(poly, z0, z1, "z", back), depth, back); c.add((skin(0.040, mat) - skin(0.044, "drop")) ^ hexmesh(poly.buffer(0.01), (z0 + z1) / 2, cell, cell * 0.13, "z", z1 - z0)); c.add((skin(0.002, back) - skin(0.034, back)) ^ prism(poly.buffer(0.001).difference(poly.buffer(-rim)), z0, z1, "z", back))


def mirrors(c, x, y, z, foot, mat="acc_b", s=(0.082, 0.043)):
    m = loft([[(0, 0, -s[1])], [(0, s[0], -s[1])], [(0, s[0], s[1])], [(0, 0, s[1] + 0.008)]], [0.028, 0.028], (-0.06, 0.045), mat, ends=(0.05, 0.005), step=0.01, cap=4)
    c.pair(move(m, (x, y, z), (0, 0.12, 0)), 3); c.pair(rbox((x - 0.004, y + 0.002, z + 0.047), (s[0] * 1.75, s[1] * 1.6, 0.004), 0.018, "mirror", (0, 0.12, 0)), 3); c.pair(tube([foot, ((foot[0] + x) / 2 + 0.01, (foot[1] + y) / 2 - 0.012, (foot[2] + z) / 2), (x - 0.03, y - 0.03, z + 0.005)], 0.009, "carbon", 8, ry=0.02), 3)


def outline(m, top=9.0, low=-9.0):
    """What a solid covers seen from above, between two heights, as an outline (x, z)."""
    m = m.trim_by_plane((0, 1, 0), low).trim_by_plane((0, -1, 0), -top).rotate([90, 0, 0]); polys = [sg.Polygon(p) for p in m.project().to_polygons() if len(p) > 3]
    from shapely.ops import unary_union
    from shapely.affinity import scale
    return scale(unary_union([p.buffer(0) for p in polys]), 1, -1, origin=(0, 0)).buffer(0.002).buffer(-0.002)


def floor(c, hull, y, zone, wheels, hw=0.60, inset=0.035, high=0.32):
    """The flat bottom and the dark apron under the bumpers. It runs from the splitter to the diffuser and reaches up to the body, so nothing below the car hangs in the air. wheels: (z, half gap) of each axle, where it narrows to hw."""
    plan = outline(hull(inset), high).intersection(sg.box(-2, zone[0], 2, zone[1]))
    for z, g in wheels: plan = plan.difference(sg.box(hw, z - g, 2, z + g)).difference(sg.box(-2, z - g, -hw, z + g))
    c.add(prism(plan.simplify(0.002), y, high, "y", "carbon") - hull(0.012))


def diffuser(c, hull, z0, z1, w, y1, fins, top, y0=0.065, over=0.03):
    """A rising floor with strakes. Its side walls stand in the cut-out of the bumper (top: how high that goes), its edge follows the bumper."""
    from shapely.affinity import translate
    plan = outline(hull(0.004)); plan = plan.union(translate(plan, 0, over + 0.02)).intersection(sg.box(-2, z0 - 0.02, 2, z1 + over + 0.01)); keep = prism(plan.simplify(0.002), 0.0, 1.0, "y", "carbon")
    zs = np.linspace(z0, z1, 12); u = (zs - z0) / (z1 - z0); ys = y0 + (y1 - y0) * u ** 1.6; pr = np.concatenate([np.stack([zs, ys], 1), np.stack([zs, ys + 0.014], 1)[::-1]]); c.add(prism(sg.Polygon(pr), -w, w, "x", "carbon") ^ keep)
    # The strakes end just under the edge. Left as deep as they are in the middle they look like the teeth of a comb from behind.
    for x in np.linspace(-w * 0.80, w * 0.80, fins - 2): c.add(prism(shape([(z0 + 0.06, y0 - 0.005), (z0 + (z1 - z0) * 0.58, y0 + 0.004), (z1 + over, y1 - 0.045), (z1 + over, y1 + 0.01), (z0 + (z1 - z0) * 0.55, y0 + (y1 - y0) * 0.42)], 0.01), x - 0.004, x + 0.004, "x", "carbon", 0.0015) ^ keep)
    side = shape([(z0 + 0.02, y0 - 0.005), (z0 + (z1 - z0) * 0.72, y0 + 0.01), (z1 + over, y0 + (y1 - y0) * 0.55), (z1 + over, y1), (z1 + over * 0.3, top + 0.03), (z0 + 0.02, top + 0.03)], 0.01); c.pair(prism(side, w - 0.010, w, "x", "carbon", 0.0015) ^ keep)
    # Two hangers in the shadow of the cut-out carry it.
    for x in (-w * 0.40, w * 0.40): c.add(prism(shape([(z1 - 0.30, y0 + (y1 - y0) * 0.45), (z1 - 0.10, y0 + (y1 - y0) * 0.75), (z1 - 0.12, top + 0.03), (z1 - 0.28, top + 0.03)], 0.01), x - 0.005, x + 0.005, "x", "carbon"))


def ramp(c, z0, z1, w, y1, fins, y0=0.065, over=0.03):
    """The open rising floor of a single-seater, strakes and all."""
    zs = np.linspace(z0, z1, 12); u = (zs - z0) / (z1 - z0); ys = y0 + (y1 - y0) * u ** 1.6; pr = np.concatenate([np.stack([zs, ys], 1), np.stack([zs, ys + 0.012], 1)[::-1]]); c.add(prism(sg.Polygon(pr), -w, w, "x", "carbon"))
    for x in np.linspace(-w * 0.94, w * 0.94, fins): c.add(prism(shape([(z0 + 0.06, y0 - 0.005), (z0 + (z1 - z0) * 0.58, y0 + 0.004), (z1 + over, y1 - 0.045), (z1 + over, y1 + 0.01), (z0 + (z1 - z0) * 0.55, y0 + (y1 - y0) * 0.42)], 0.01), x - 0.004, x + 0.004, "x", "carbon", 0.0015))


def hexmesh(poly, z, cell=0.022, w=0.0035, axis="z", t=0.006, mat="mesh"):
    """Honeycomb filling an outline."""
    p = shape(poly); x0, y0, x1, y1 = p.bounds; holes = []; dx, dy = cell * 1.5, cell * np.sqrt(3); r = cell - w
    a = np.arange(6) * TAU / 6; h = np.stack([np.cos(a), np.sin(a)], 1) * r; i = 0; x = x0
    while x < x1 + cell:
        y = y0 + (dy / 2 if i % 2 else 0)
        while y < y1 + dy:
            holes.append(sg.Polygon(h + [x, y])); y += dy
        x += dx; i += 1
    from shapely.ops import unary_union
    return prism(p.difference(unary_union(holes)), z - t / 2, z + t / 2, axis, mat)


def slats(x0, x1, ys, z, d=0.05, t=0.006, ang=0.0, mat="black"):
    return union(*[rbox(((x0 + x1) / 2, y, z), (x1 - x0, t, d), 0.002, mat, (ang, 0, 0)) for y in ys])


def rearwing(c, half, y, z, chord, ang, mounts, end, camber=0.07, t=0.1, mat="carbon", endmat="acc_b", gurney=0.012, twist=0.0, part=2, bow=0.02):
    st = [(u * half, y - bow * abs(u) ** 3, z, chord, ang - twist * abs(u) ** 2) for u in np.linspace(-1, 1, 13)]
    c.add(wing(st, mat, t, camber, 22, True, 25), part)
    e = np.array([z + chord * np.cos(ang), y + chord * np.sin(ang)])
    if gurney:
        c.add(rbox((0, e[1] + gurney / 2, e[0] - 0.002), (half * 2 - 0.02, gurney, 0.004), 0.001, mat), part)
    c.pair(prism(shape(end, 0.012), half - 0.004, half + 0.007, "x", endmat, 0.002), part)
    for x, poly in mounts:
        c.pair(prism(shape(poly, 0.012), x - 0.006, x + 0.006, "x", mat, 0.002), part)


def wheel(r, w, rim=0.7, style="y10", rimmat="rim", nutmat="nut", bandmat=None, text=None, disc=True, tread=False, dish=0.3, cover=None, spokemat=None, lipmat=None):
    """Wheel with its axle along x, outside at +x. Returns [(solid, group)], group 1 = spokes, 2 = blur disc shown at speed. tread: an all-weather tyre with grooves. cover: a coloured ring over the outer half of the spokes. spokemat, lipmat: spokes and the edge of the rim in another colour than the barrel."""
    rr, h, out = r * rim, w / 2, []
    # Tyre: flat tread, a round shoulder, a sidewall that bulges and tucks into the rim.
    side = [(0.80, 0.0), (0.93, 0.018), (0.985, 0.10), (1.0, 0.34), (0.995, 0.58), (0.95, 0.82), (0.86, 0.95), (0.80, 1.0)]
    pr = [(h * a, r - (r - rr) * b) for a, b in side]; pr = [(-a, b) for a, b in pr[::-1]] + [(-h * 0.4, r + 0.001), (0, r + 0.0015), (h * 0.4, r + 0.001)] + pr; from numpy import array
    p = resample(array([q for q in pr]), 46, True); p = np.concatenate([p, [(h * 0.7, rr - 0.004), (-h * 0.7, rr - 0.004)]])
    tyre = lathe(p, "rubber", 96)
    if tread:
        cut = Manifold()
        for q in (-0.56, -0.2, 0.2, 0.56): cut += lathe([(h * q - 0.0045, r - 0.006), (h * q + 0.0045, r - 0.006), (h * q + 0.006, r + 0.02), (h * q - 0.006, r + 0.02)], "tread", 96)
        for i in range(48):
            for s in (1, -1): a = (i + (0.5 if s > 0 else 0)) / 48 * TAU; cut += rbox((s * h * 0.79, 0, r), (h * 0.36, 0.0035, 0.018), 0.0, "tread", (0, 0, s * 0.35)).rotate([np.degrees(a), 0, 0])
        tyre -= cut
    out.append((tyre, 0))
    if bandmat:
        for q in (0.40,):
            rb = r - (r - rr) * q; out.append((lathe([(h * 0.985, rb - 0.006), (h * 1.004, rb - 0.006), (h * 1.004, rb + 0.006), (h * 0.985, rb + 0.006)], bandmat, 96), 0))
    if text:
        out.append((sidewall(text, r - (r - rr) * 0.62, h, (r - rr) * 0.34), 0))
    # Barrel, with a stepped lip.
    b = [(-h * 0.84, rr), (-h * 0.84, rr * 1.03), (-h * 0.78, rr * 1.03), (-h * 0.74, rr * 0.985), (h * 0.74, rr * 0.985), (h * 0.80, rr * 1.03), (h * 0.88, rr * 1.03), (h * 0.885, rr * 1.0), (h * 0.80, rr * 0.955), (h * 0.55, rr * 0.93), (-h * 0.2, rr * 0.9), (-h * 0.7, rr * 0.93), (-h * 0.8, rr * 0.97)]
    out.append((lathe(b, rimmat, 72), 0)); out.append((lathe([(-h * 0.25, 0.0), (-h * 0.25, rr * 0.9), (-h * 0.29, rr * 0.9), (-h * 0.29, 0.0)], "well", 40), 0))
    hub = max(rr * 0.2, 0.045); face = h * 0.62
    if disc:
        d = lathe([(-0.016 + 0.01, rr * 0.40), (0.018 + 0.01, rr * 0.40), (0.018 + 0.01, rr * 0.82), (-0.016 + 0.01, rr * 0.82)], "disc", 60)
        for i in range(30):
            for k, q in enumerate((0.50, 0.61, 0.72)):
                a = (i + k * 0.35) / 30 * TAU; d -= lathe([(0, 0), (0.1, 0), (0.1, 0.0042), (0, 0.0042)], "well", 6, "x", (0, np.cos(a) * rr * q, np.sin(a) * rr * q))
        out.append((d, 0)); out.append((lathe([(0.0, hub), (0.05, hub), (0.034, rr * 0.41), (0.0, rr * 0.41)], "dark", 32), 0))
    sp = []
    def spoke(pts, wid, th, ang):
        """pts: (radius, axial, sideways) along the spoke."""
        q = resample(np.array([[ax, np.cos(ang) * rad - np.sin(ang) * s, np.sin(ang) * rad + np.cos(ang) * s] for rad, ax, s in pts]), 9); n = len(q); k = np.linspace(0, 1, n)
        prof = np.array([(-0.5, -0.5), (0.5, -0.5), (0.5, 0.15), (0.28, 0.5), (-0.28, 0.5), (-0.5, 0.15)]); axis = np.array([1.0, 0, 0]); radial = np.array([0, np.cos(ang), np.sin(ang)]); side_ = np.cross(axis, radial)
        W = np.interp(k, [0, 0.5, 1], wid); T_ = np.interp(k, [0, 1], th); V = (q[:, None] + side_[None, None] * (prof[None, :, :1] * W[:, None, None]) + axis[None, None] * (prof[None, :, 1:] * T_[:, None, None])).reshape(-1, 3); V = np.concatenate([V, q[:1], q[-1:]]); m = len(prof); ii = np.arange(n * m).reshape(n, m); F = []
        for j in range(m):
            z = (j + 1) % m; F += [np.stack([ii[:-1, j], ii[1:, j], ii[:-1, z]], 1), np.stack([ii[:-1, z], ii[1:, j], ii[1:, z]], 1), [[ii[0, z], n * m, ii[0, j]]], [[ii[-1, j], n * m + 1, ii[-1, z]]]]
        return solid(V, np.zeros_like(V), np.concatenate(F), spokemat or rimmat, False)
    if lipmat: out.append((lathe([(h * 0.80, rr * 1.034), (h * 0.892, rr * 1.034), (h * 0.898, rr * 0.985), (h * 0.80, rr * 0.945), (h * 0.79, rr * 0.955), (h * 0.878, rr * 0.996)], lipmat, 72), 0))
    n = int("".join(ch for ch in style if ch.isdigit()) or 10); kind = "".join(ch for ch in style if ch.isalpha()); e = h * 0.80
    for i in range(n):
        a = i / n * TAU
        if kind == "y":  # each spoke forks towards the rim
            sp += [spoke([(hub * 0.8, face, 0), (rr * 0.5, face - h * dish * 0.6, 0), (rr * 0.7, face - h * dish * 0.3, s * rr * 0.035), (rr * 0.965, e, s * rr * 0.13)], (0.030, 0.021, 0.017), (0.034, 0.016), a) for s in (-1, 1)]
        elif kind == "t":  # pairs of thin blades
            sp += [spoke([(hub * 0.8, face, s * 0.012), (rr * 0.6, face - h * dish * 0.5, s * rr * 0.075), (rr * 0.965, e, s * rr * 0.11)], (0.022, 0.015, 0.015), (0.032, 0.016), a) for s in (-1, 1)]
        elif kind == "shut":  # a lid over the whole rim with a few slots, for air that has other plans
            break
        elif kind == "blade":  # as few and as thick as on a toy, wider towards the rim
            sp.append(spoke([(hub * 0.8, face, 0), (rr * 0.55, face - h * dish * 0.30, 0), (rr * 0.965, e + 0.004, 0)], (0.058, 0.066, 0.112), (0.056, 0.030), a))
        else:
            sp.append(spoke([(hub * 0.8, face, 0), (rr * 0.55, face - h * dish * 0.55, 0), (rr * 0.965, e, 0)], (0.042, 0.034, 0.046), (0.036, 0.018), a))
    if kind == "shut":
        lid = lathe([(h * 0.60, 0.0), (h * 0.60, rr * 0.93), (h * 0.80, rr * 0.955), (h * 0.845, rr * 0.93), (h * 0.80, rr * 0.62), (face + 0.012, hub), (face + 0.012, 0.0)], spokemat or rimmat, 96)
        for i in range(n): lid -= prism(shape([(-0.010, rr * 0.50), (0.016, rr * 0.50), (0.040, rr * 0.86), (-0.022, rr * 0.86)], 0.007), h * 0.3, h * 1.2, "x", "well").rotate([360 * i / n, 0, 0])
        sp = [lid]
    s = union(*sp); out.append((s, 1))
    out.append((lathe([(face - 0.05, 0.0), (face + 0.012, 0.0), (face + 0.012, hub * 0.7), (face - 0.004, hub), (face - 0.05, hub * 1.05)], rimmat, 40), 0))
    nut = lathe([(face, 0.0), (face + 0.034, 0.0), (face + 0.034, hub * 0.30), (face + 0.03, hub * 0.44), (face, hub * 0.5)], nutmat, 6); out.append((nut - lathe([(face + 0.012, 0), (face + 0.06, 0), (face + 0.06, hub * 0.22), (face + 0.012, hub * 0.22)], "well", 20), 0))
    out.append((lathe([(h * 0.60, hub), (h * 0.62, hub), (h * 0.80, rr * 0.95), (h * 0.78, rr * 0.95)], rimmat, 48), 2))
    if cover: out.append((lathe([(h * 0.66, rr * 0.60), (h * 0.72, rr * 0.595), (h * 0.84, rr * 0.70), (h * 0.885, rr * 0.955), (h * 0.83, rr * 0.965), (h * 0.78, rr * 0.70)], cover, 72), 0))
    return out


_font = None
def glyphs(text, size, mat_w=900, wdth=125, italic=False):
    """Outlines of a word as polygons, from the interface font."""
    global _font
    from fontTools.ttLib import TTFont; from fontTools.varLib.instancer import instantiateVariableFont; from fontTools.pens.recordingPen import DecomposingRecordingPen; import os
    if _font is None:
        d = os.path.join(os.path.dirname(__file__), "../../node_modules/@fontsource-variable/archivo/files/"); f = [x for x in os.listdir(d) if x.startswith("archivo-latin-full-normal") or x.startswith("archivo-latin-standard-normal")] or [x for x in os.listdir(d) if "latin-" in x and "normal" in x and "ext" not in x]
        _font = TTFont(d + sorted(f)[0]); ax = {a.axisTag: (a.minValue, a.maxValue) for a in _font["fvar"].axes}; loc = {}
        if "wght" in ax: loc["wght"] = min(mat_w, ax["wght"][1])
        if "wdth" in ax: loc["wdth"] = min(wdth, ax["wdth"][1])
        _font = instantiateVariableFont(_font, loc)
    gs, cmap = _font.getGlyphSet(), _font.getBestCmap(); k = size / _font["head"].unitsPerEm * 1.4; x, out = 0.0, []
    for ch in text:
        n = cmap.get(ord(ch)); pen = DecomposingRecordingPen(gs); gs[n].draw(pen); rings, cur = [], []
        for op, a in pen.value:
            if op == "moveTo": cur = [a[0]]
            elif op == "lineTo": cur.append(a[0])
            elif op == "qCurveTo":
                p = list(a); s = cur[-1]
                for j in range(len(p) - 1):
                    c = p[j]; e = p[j + 1] if j == len(p) - 2 else ((p[j][0] + p[j + 1][0]) / 2, (p[j][1] + p[j + 1][1]) / 2)
                    for u in (0.34, 0.67, 1): cur.append(((1 - u) ** 2 * s[0] + 2 * u * (1 - u) * c[0] + u * u * e[0], (1 - u) ** 2 * s[1] + 2 * u * (1 - u) * c[1] + u * u * e[1]))
                    s = e
            elif op == "curveTo":
                s = cur[-1]; b, c, e = a
                for u in (0.25, 0.5, 0.75, 1): cur.append(tuple((1 - u) ** 3 * s[q] + 3 * u * (1 - u) ** 2 * b[q] + 3 * u * u * (1 - u) * c[q] + u ** 3 * e[q] for q in (0, 1)))
            elif op == "closePath" and len(cur) > 2: rings.append(np.array(cur))
        p = None
        for r in rings:
            q = sg.Polygon(r).buffer(0); p = q if p is None else p.symmetric_difference(q)
        if p is not None and not p.is_empty:
            out.append((shapely_scale(p, k, x), x)); 
        x += gs[n].width * k
    return out, x


def shapely_scale(p, k, dx):
    from shapely.affinity import affine_transform
    return affine_transform(p, [k, 0, 0, k, dx, 0])


def sidewall(text, rad, h, size, mat="letter", n=2):
    """Raised lettering round the outside of a tyre."""
    gl, wid = glyphs(text, size); out = Manifold()
    for q in range(n):
        for p, _ in gl:
            m = prism(p.simplify(0.0004), 0, 1, "z", mat); me = m.to_mesh(); V = np.asarray(me.vert_properties)[:, :3].astype(float); a = (V[:, 0] - wid / 2) / rad + q * TAU / n; r = rad + V[:, 1] - size * 0.35
            W = np.stack([h * (0.975 + 0.03 * V[:, 2]) - 0.0, r * np.cos(a), -r * np.sin(a)], 1); out += solid(W, np.zeros_like(W), np.asarray(me.tri_verts), mat, False)
    return out
