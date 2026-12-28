"""What a closed racing car is made of, after how real ones are built: a body whose lines never kink, a glasshouse that grows out of it,
arches with a lip round the tyres, lamps with something behind their glass, and aero parts that follow the bodywork they are bolted to."""
from parts import *
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d


# --- Lines ----------------------------------------------------------------------------------------------
def flow(rows, s=0.07):
    """Rows of (t, v0, v1, ...) -> a function of t without a kink anywhere. It never overshoots, and the ends stay where they are. s: over how many metres a change is spread."""
    a = np.asarray(rows, float); a = a[np.argsort(a[:, 0], kind="stable")]; t0, t1 = a[0, 0], a[-1, 0]
    if len(a) < 3 or s <= 0: return curve(a)
    n = max(64, int((t1 - t0) / 0.006)); t = np.linspace(t0, t1, n); h = t[1] - t[0]; f = PchipInterpolator(a[:, 0], a[:, 1:], axis=0)(t); k = min(n - 2, int(4 * s / h) + 1)
    g = gaussian_filter1d(np.concatenate([2 * f[0] - f[k:0:-1], f, 2 * f[-1] - f[-2:-k - 2:-1]]), s / h, axis=0)[k:k + n]; q = CubicSpline(t, g, axis=0); return lambda x: q(np.clip(x, t0, t1))


def lines(zs, *cols, s=0.07):
    """Stations along the car and columns of numbers -> one smooth function for a corner of the section."""
    return flow(list(zip(zs, *cols)), s)


def hull(zs, keys, radii, crown=None, face=None, tail=None, more=None, ends=(0.07, 0.05), s=0.07, ns=None, nf=7, cap=14, step=0.02):
    """The body. keys: for each corner of the half section (x along the car, y along the car), without the two on the axis; first the bottom and last the ridge are given as y only.
    face(x, y), tail(x, y): how far the front and the rear bumper stand back at that place. more(p): anything else that is done to the finished skin."""
    z0, z1 = zs[0], zs[-1]; O = [0] * len(zs); K = [lines(zs, O, keys[0], s=s)] + [lines(zs, *k, s=s) for k in keys[1:-1]] + [lines(zs, O, keys[-1], s=s)]
    def warp(p):
        p = p.copy(); x, y = np.abs(p[:, 0]), p[:, 1]
        if face: d = face(x, y); w = ss(z0 + 0.75, z0, p[:, 2]) ** 1.3; f = p[:, 2] + d * w
        else: f = p[:, 2]
        if tail: d = tail(x, y); w = ss(z1 - 0.75, z1, p[:, 2]) ** 1.3; f = f - d * w
        p[:, 2] = f; return more(p) if more else p
    return Skin(K, radii, (z0, z1), crown=crown, ends=ends, warp=warp, ns=ns or [8] + [6] * (len(K) - 3) + [9], nf=nf, cap=cap, step=step)


def bulge(p, z, y, h, r0, r1, x0=0.45, lift=0.0):
    """Pushes the skin out, and up, round a wheel."""
    rho = np.hypot(p[:, 2] - z, p[:, 1] - y); k = (1 - ss(r0, r1, rho)) * ss(x0, x0 + 0.25, np.abs(p[:, 0])); p[:, 0] += np.sign(p[:, 0]) * h * k
    if lift: p[:, 1] += lift * (1 - ss(r0, r1, np.abs(p[:, 2] - z))) * ss(x0, x0 + 0.2, np.abs(p[:, 0])) * ss(y + 0.1, y + 0.3, p[:, 1])
    return p


# --- Glasshouse -----------------------------------------------------------------------------------------
class House:
    """Windscreen, roof and rear window as one skin, lofted along the car. rail: rows (z, x, y) of the line where the side glass meets the roof, from the foot of the A-pillar to the end.
    ridge: rows (z, y) of the middle. foot: rows (z, x) of the side glass down at `low`, inside the body. wrap: rows (z, w), how far the corners stand back behind the middle."""
    def __init__(self, rail, ridge, foot, wrap, low=0.70, r=0.09, bow=0.014, dome=0.02, s=0.06, ends=(0.01, 0.02), step=0.016):
        self.z0, self.z1 = ridge[0][0], ridge[-1][0]; self.rail, self.ridge, self.wrap = flow(rail, s), flow(ridge, s), flow(wrap, 0.10); foot = flow(foot, s); z = np.linspace(self.z0, self.z1, 90)
        q = lambda f: (lambda t: f(t)); k1 = lambda t: np.concatenate([foot(t), np.full((np.size(t), 1), low)], 1); k0 = lambda t: np.stack([np.zeros(np.size(t)), np.full(np.size(t), low)], 1); k3 = lambda t: np.concatenate([np.zeros((np.size(t), 1)), self.ridge(t)], 1)
        self.dome = dome; self.skin = Skin([k0, k1, q(self.rail), k3], [0.02, r], (self.z0, self.z1), crown=[0, bow, dome], ends=ends, warp=self.bend, ns=[4, 12, 14], nf=9, cap=6, step=step)
    def bend(self, p): p = p.copy(); p[:, 2] += self.wrap(p[:, 2])[:, 0] * (np.abs(p[:, 0]) / 0.70) ** 2; return p
    def __call__(self, *a): return self.skin(*a)
    def across(self, z, n=14):
        """The section over the roof at a station, from the middle to the rail, as (x, y)."""
        (x, y), m = self.rail(z)[0] if np.ndim(self.rail(z)) > 1 else self.rail(z), float(np.ravel(self.ridge(z))[0]); u = np.linspace(0, 1, n); return np.stack([x * u, m + (y - m) * u + self.dome * 4 * u * (1 - u)], 1)
    def front(self, za, zb, edge=0.035, r=0.05, n=24):
        """Outline (x, y) of a pane between two stations, as seen from ahead or behind. It keeps the same distance from the pillars all the way up."""
        a, b = self.across(np.array([za])[0]), self.across(np.array([zb])[0]); m = np.array([np.ravel(self.rail(z)) for z in np.linspace(za, zb, n)]); h = np.concatenate([a, m[1:-1], b[::-1]]); p = sg.Polygon(np.concatenate([h, h[::-1] * [-1, 1]])).buffer(0); return shape(p.buffer(-edge), r)
    def above(self, za, zb, edge=0.045, r=0.06, n=24):
        """The same for a pane that lies flat, as seen from above: (x, z)."""
        bend = lambda x, z: z + float(np.ravel(self.wrap(z))[0]) * (x / 0.70) ** 2; row = lambda z: np.array([(x, bend(x, z)) for x in np.linspace(0, float(np.ravel(self.rail(z))[0]), 14)]); m = np.array([(float(np.ravel(self.rail(z))[0]), 0) for z in np.linspace(za, zb, n)]); m[:, 1] = [bend(x, z) for x, z in zip(m[:, 0], np.linspace(za, zb, n))]
        h = np.concatenate([row(za), m[1:-1], row(zb)[::-1]]); return shape(sg.Polygon(np.concatenate([h, h[::-1] * [-1, 1]])).buffer(0).buffer(-edge), r)
    def side(self, za, zb, sill, edge=0.035, n=40):
        """Outline (z, y) of the glass in the side, from the rail down to a line (rows z, y)."""
        z = np.linspace(za, zb, n); m = np.array([np.ravel(self.rail(q)) for q in z]); w = z + self.wrap(z)[:, 0] * (m[:, 0] / 0.70) ** 2; low = flow(sill, 0.05); p = sg.Polygon(np.concatenate([np.stack([w, m[:, 1]], 1), np.stack([w[::-1], np.ravel(low(w[::-1]))], 1)])).buffer(0); p = p if p.geom_type == "Polygon" else max(p.geoms, key=lambda g: g.area); return p.buffer(-edge)


def pane(c, top, poly, ax, a, b, edge=0.022, step_=0.0015):
    """A window: the hole, a tinted pane almost level with the metal, and the black print round its edge that hides the glue."""
    mk = (lambda q, m: prism(q, a, b, ax, m)) if ax != "x" else (lambda q, m: both(prism(q, a, b, ax, m)))
    c.cut(mk(poly, "frit") - top(0.030, "frit")); c.cut(mk(poly.buffer(-0.004), "frit")); c.add((top(0.002, "glass") - top(0.005, "drop")) ^ mk(poly.buffer(-0.0012), "drop")); c.add((top(step_, "frit") - top(0.0125, "frit")) ^ mk(poly.buffer(-0.0008).difference(poly.buffer(-edge)), "frit"))


def strip_on(c, top, poly, lo, hi, ax="z", a=-1.6, b=0.6, mat="acc_c"):
    """The league's strip across the top of a windscreen, printed on the glass."""
    x0, _, x1, _ = poly.bounds; c.add((top(0.0004, mat) - top(0.0030, "drop")) ^ prism(poly.buffer(-0.004).intersection(sg.box(x0, lo, x1, hi)), a, b, ax, "drop"))


# --- Finding a place on the skin -------------------------------------------------------------------------
def probe(m, u, v, axis="z", far=False):
    """Where a line along an axis first meets a solid (far: where it leaves it). axis z: (x, y) -> z, y: (x, z) -> y, from above, x: (z, y) -> x, from outside on the right."""
    me = m.to_mesh(); V = np.asarray(me.vert_properties)[:, :3].astype(float); F = np.asarray(me.tri_verts).astype(int); i, j, k = {"z": (0, 1, 2), "y": (0, 2, 1), "x": (2, 1, 0)}[axis]
    a, b, d = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]; e = (b[:, i] - a[:, i]) * (d[:, j] - a[:, j]) - (b[:, j] - a[:, j]) * (d[:, i] - a[:, i]); ok = np.abs(e) > 1e-12; e = np.where(ok, e, 1)
    s = ((u - a[:, i]) * (d[:, j] - a[:, j]) - (v - a[:, j]) * (d[:, i] - a[:, i])) / e; t = ((b[:, i] - a[:, i]) * (v - a[:, j]) - (b[:, j] - a[:, j]) * (u - a[:, i])) / e; hit = ok & (s >= -1e-6) & (t >= -1e-6) & (s + t <= 1 + 1e-6)
    if not hit.any(): raise ValueError(f"nothing at {u}, {v} along {axis}")
    w = (a[:, k] + s * (b[:, k] - a[:, k]) + t * (d[:, k] - a[:, k]))[hit]; return float(w.max() if (axis != "z") != far else w.min())


def section(m, y, t=0.004):
    """What a solid covers at one height, as an outline (x, z)."""
    return outline(m, y + t, y - t)


# --- Openings -------------------------------------------------------------------------------------------
def arch(c, body, z, y, r, x=0.56, lip=0.016, out=0.004, flat=None, mat="paint"):
    """A wheel housing with the rolled edge that a real arch has. flat: height of the straight cut below the wheel's middle."""
    c.cut(both(lathe([(x, 0), (1.4, 0), (1.4, r), (x, r)], "well", 96, "x", (0, y, z)))); a = np.linspace(0, TAU, 97)[:-1]; ring = lambda q: sg.Polygon(np.stack([z + np.cos(a) * q, y + np.sin(a) * q], 1)); band = ring(r + lip).difference(ring(r)).intersection(sg.box(z - 1, max(y - 0.16, 0.12), z + 1, y + 1)); c.add((body(-out, mat) - body(0.020, mat)) ^ both(prism(band, 0.60, 1.4, "x", mat)))


def swing(c, z, t, r, w, turn=18.0, air=0.012):
    """Room for a front wheel that turns: the tyre itself, a little larger, turned to both sides and taken out of the body."""
    h = w / 2 + air; q = lathe([(-h, 0), (-h, r - 0.025), (-h * 0.86, r + air), (h * 0.86, r + air), (h, r - 0.025), (h, 0)], "well", 64); [c.cut(both(q.rotate([0, a, 0]).translate([t, r, z]))) for a in (-turn, -turn / 2, turn / 2, turn)]


def slats(c, skin, poly, n, along="z", depth=0.055, tilt=0.62, y=(0.4, 1.3), mat="carbon", t=0.0045, side=None):
    """An opening in a top surface with blades standing in it, raked like the ones that let the air out of a wheel arch. Everything stays below the skin."""
    x0, z0, x1, z1 = poly.bounds; c.recess(prism(poly, *y, "y", "black"), depth, "black"); keep = prism(poly.buffer(0.001), *y, "y", mat) ^ skin(0.0025, mat); p = (z1 - z0) / n; h = float(np.mean([probe(skin(), (x0 + x1) / 2, z, "y") for z in np.linspace(z0 + 0.01, z1 - 0.01, 4)]))
    out = Manifold()
    for i in range(n):
        z = z0 + p * (i + 0.5); g = probe(skin(), (x0 + x1) / 2, float(np.clip(z, z0 + 0.005, z1 - 0.005)), "y"); out += rbox(((x0 + x1) / 2, g - 0.016, z), (abs(x1 - x0) + 0.06, t, p * 1.18), 0.0015, mat, (-tilt, 0, 0))
    c.add(out ^ keep)


def mouth(c, skin, poly, a, b, depth, axis="z", rim=0.010, inset=0.030, mat="comb"):
    """An opening in the nose or tail: a hole with real depth, honeycomb a little way in, a rounded dark edge."""
    c.recess(prism(poly, a, b, axis, "black"), depth, "black"); c.add((skin(inset, mat) - skin(inset + 0.004, "drop")) ^ prism(poly.buffer(0.004), a, b, axis, "drop")); c.add((skin(-0.0015, "gloss") - skin(0.030, "gloss")) ^ prism(poly.buffer(0.0035).difference(poly.buffer(-rim)), a, b, axis, "gloss"))


# --- Lamps ----------------------------------------------------------------------------------------------
def lamp(c, skin, poly, a, b, depth=0.07, cover="lens", house="gloss", frame_=0.007):
    """The housing of a lamp: a dark tub let into the body, clear or red glass flush with the skin over it, and a thin black joint. What shines is put into it afterwards."""
    t = lambda q, m: prism(q, a, b, "z", m); c.recess(t(poly, house), depth, house); c.add((skin(0.0008, cover) - skin(0.0036, "drop")) ^ t(poly.buffer(-0.002), "drop")); c.add((skin(-0.0004, "frit") - skin(0.012, "frit")) ^ t(poly.buffer(0.0018).difference(poly.buffer(-frame_)), "frit"))


def inlay(c, skin, poly, a, b, d0, d1, mat, axis="z"):
    """A flat thing that follows the skin d0 to d1 below it: a light guide, a reflector, a bar."""
    c.add((skin(d0, mat) - skin(d1, mat)) ^ prism(poly, a, b, axis, mat))


def projector(c, skin, x, y, r, deep=0.030, n=36, core=0.62, bezel="chrome", long=0.055, flat=1.0):
    """One round light: a bright ring, a bowl, and a lens with the lamp in the middle of it. `flat` below 1 makes all of it less deep, where a tyre stands close behind."""
    k = flat; z = probe(skin(), abs(x), y) + deep * k; f = (lambda m: m) if x > 0 else flip; X = abs(x)
    c.add(f(lathe([(z - 0.010 * k, r * 1.00), (z - 0.012 * k, r * 1.10), (z - 0.004 * k, r * 1.17), (z + long * k, r * 1.17), (z + long * k, 0), (z + 0.030 * k, 0), (z + 0.026 * k, r * 0.45), (z + 0.010 * k, r * 0.86)], bezel, n, "z", (X, y, 0)))); c.add(f(ball((X, y, z + 0.022 * k), (r * core, r * core, 0.020 * k), "head", 20)))


# --- Aero ------------------------------------------------------------------------------------------------
def ground(c, body, zb, y0=0.050, t=0.014, out=0.075, wide=1.0, high=0.30, mat="carbon", up=0.0, part=1, zf=-9.0):
    """The splitter: a flat board that follows the bumper above it at an even distance and ends in front of the wheels."""
    p = outline(body(), high); q = p.buffer(out, quad_segs=10).intersection(sg.box(-wide, zf, wide, zb)); q = q.buffer(-0.02).buffer(0.02, quad_segs=6); c.add(prism(q.simplify(0.0012), y0, y0 + t, "y", mat, 0.004), part); return q


def skirt(c, body, z0, z1, y0=0.055, h=0.075, out=0.012, wide=0.10, mat="carbon", kick=0.0):
    """A sill board along the foot of the body, with a small lip that turns up towards the rear wheel."""
    p = outline(body(), 0.34).intersection(sg.box(0.3, z0, 2, z1)); q = p.buffer(out, join_style="mitre").intersection(sg.box(0.3, z0, 2, z1)); q = q.difference(p.buffer(-wide)); c.pair(prism(q.simplify(0.001), y0, y0 + 0.014, "y", mat, 0.003)); inner = p.buffer(-0.004).difference(p.buffer(-0.030)).intersection(sg.box(0.3, z0 + 0.01, 2, z1 - 0.01)); c.pair(prism(inner.simplify(0.001), y0 + 0.006, y0 + h, "y", mat))
    if kick: x = p.bounds[2]; c.pair(prism(shape([(z1 - 0.34, y0), (z1, y0), (z1, y0 + kick), (z1 - 0.07, y0 + kick * 0.92)], 0.02), x + out - 0.006, x + out, "x", mat, 0.0015))


def canard(c, body, y, z0, z1, out=0.075, rise=0.06, t=0.0045, x0=0.45, mat="carbon", fence=0.022):
    """A dive plane: a curved blade that grows out of the corner of the bumper and climbs towards the wheel."""
    p = section(body(), y); r = p.buffer(out, quad_segs=10).difference(p.buffer(-0.012)).intersection(sg.box(x0, z0, 2, z1)); wedge = sg.Polygon([(x0 - 0.1, z0 - 0.02), (x0 - 0.1, z1 + 0.1), (2, z1 + 0.1), (2, z0 + (z1 - z0) * 0.55), (0.98, z0 + (z1 - z0) * 0.30), (x0 + 0.14, z0 - 0.02)]); r = r.intersection(wedge); r = max(r.geoms, key=lambda g: g.area) if r.geom_type == "MultiPolygon" else r
    r = r.buffer(-0.004).buffer(0.004); m = prism(r.simplify(0.0008), y - t / 2, y + t / 2, "y", mat).refine_to_length(0.03); k = lambda q: rise * np.clip((q - z0) / (z1 - z0), 0, 1) ** 1.7; f = lambda P: np.stack([P[:, 0], P[:, 1] + k(P[:, 2]), P[:, 2]], 1); m = bent(m, f, mat); c.pair(m, 1)
    if fence: e = r.difference(r.buffer(-0.0045)).intersection(p.buffer(out + 0.01, quad_segs=10).difference(p.buffer(out - 0.006, quad_segs=10))); e = [g for g in getattr(e, "geoms", [e]) if g.area > 1e-5]; [c.pair(bent(prism(g.simplify(0.0008), y - t / 2, y + fence, "y", mat).refine_to_length(0.03), f, mat), 1) for g in e]


def bent(m, f, mat):
    """The same solid with every corner moved by f."""
    me = m.to_mesh(); V = np.asarray(me.vert_properties)[:, :3].astype(float); return solid(f(V), np.zeros_like(V), np.asarray(me.tri_verts), mat, False)


def swan(c, x, foot, wing_, body=None, t=0.007, w=0.060, over=0.055, mat="carbon", part=2):
    """A pillar that comes up from the deck, goes over the wing and holds it from above, so that the air below it is left alone. foot: (z front, z back, y), wing_: (z, y) of the front edge, chord and angle."""
    (f0, f1, fy), (wz, wy, ch, an) = foot, wing_; e = lambda u, o: (wz + ch * u * np.cos(an) - o * np.sin(an), wy + ch * u * np.sin(an) + o * np.cos(an)); a, b, d, g = e(0.02, over), e(0.50, over * 0.80), e(0.58, 0.004), e(0.14, 0.004)
    o = [(f0, fy), (f0 + (a[0] - f0) * 0.40, fy + (a[1] - fy) * 0.60), (a[0] + 0.004, a[1]), b, d, g, (a[0] + w * 0.75, a[1] - w * 0.75), (f0 + (a[0] - f0) * 0.40 + w * 1.15, fy + (a[1] - fy) * 0.46), (f1, fy)]
    from scipy.interpolate import splprep, splev
    p = shape(o, 0.020); c.pair(prism(p, x - t, x + t, "x", mat, 0.003), part)


def main_wing(c, half, y, z, chord, ang, camber=0.085, t=0.115, end=None, endmat="acc_b", gurney=0.012, mat="carbon", dip=0.0, part=2):
    """A rear wing: a deep profile, thicker at the front, a turned-up edge, and end plates with rounded corners. dip: how much lower it hangs in the middle."""
    st = [(u * half, y - dip * (1 - u * u), z, chord, ang) for u in np.linspace(-1, 1, 15)]; c.add(wing(st, mat, t, camber, 28, True, 31), part); ez, ey = z + chord * np.cos(ang), y + chord * np.sin(ang)
    if gurney: c.add(rbox((0, ey + gurney / 2 - 0.001, ez - 0.003), (half * 2 - 0.012, gurney, 0.004), 0.001, mat), part)
    p = shape(end if end is not None else [(z - 0.05, y - 0.10), (ez + 0.05, y - 0.10), (ez + 0.07, ey + 0.045), (z + chord * 0.55, ey + 0.045), (z - 0.05, y + 0.045)], 0.03, 7); c.pair(prism(p, half - 0.003, half + 0.007, "x", endmat, 0.0025), part)


def pipes(c, places, r, z0, z1, axis="z", mat="titan"):
    """Exhausts: a rolled edge, a wall and a dark inside."""
    for q in places: at_ = (q[0], q[1], 0) if axis == "z" else (0, q[1], q[0]); c.add(lathe([(z0, r * 0.90), (z1 - 0.006, r * 0.90), (z1, r * 0.95), (z1 - 0.001, r * 1.02), (z1 - 0.010, r * 1.03), (z0, r)], mat, 40, axis, at_)); c.add(lathe([(z0 + 0.01, 0), (z0 + 0.02, 0), (z0 + 0.02, r * 0.92), (z0 + 0.01, r * 0.92)], "well", 24, axis, at_))


def hook(c, x, y, z, s=0.030, mat="red", back=0.06):
    """A towing strap."""
    c.add(tube([(x, y + s * 0.45, z + back), (x, y + s * 0.5, z - s * 0.35), (x, y, z - s * 0.95), (x, y - s * 0.5, z - s * 0.35), (x, y - s * 0.45, z + back)], 0.0048, mat, 8, 26, ry=0.011))


def pins(c, skin, pts, r=0.013, y=(0.4, 1.3)):
    """Quick fasteners: a bright disc in a dark ring."""
    for x, z in pts: o = sg.Point(x, z); c.add((skin(-0.0022, "metal") - skin(0.004, "metal")) ^ prism(o.buffer(r * 0.72, quad_segs=5), *y, "y", "metal")); c.add((skin(-0.0010, "black") - skin(0.004, "black")) ^ prism(o.buffer(r, quad_segs=5).difference(o.buffer(r * 0.72, quad_segs=5)), *y, "y", "black"))


def zone(c, skin, tool, mat="carbon", d=0.0030):
    """A part of the body in another material, a hair's breadth lower: bumpers, sills, the black lower half of a tail."""
    c.recess(tool, d, mat)


def venturi(c, body, z0, z1, w, y1, n=5, y0=0.062, roof_=None, mat="carbon", t=0.005, flat=0.80, over=0.0, tyre=None):
    """The tunnel under a tail. It is cut into the bumper, its ceiling climbs to y1, and upright blades stand in it, each cut off along the bumper. over: how far the blades and the last strip of the floor look out behind it."""
    zs = np.linspace(z0, z1 + 0.05, 16); u = np.clip((zs - z0) / (z1 - z0), 0, 1.2); ys = y0 + (y1 - y0) * u ** 1.5; up = sg.Polygon(np.concatenate([np.stack([zs, ys], 1), [(z1 + 0.05, -0.1), (z0, -0.1)]])); wall = shape([(-w, -0.1), (w, -0.1), (w * 0.965, y1 + 0.2), (-w * 0.965, y1 + 0.2)]); tool = prism(up, -2, 2, "x", mat) ^ prism(wall, z0 - 0.1, z1 + 0.3, "z", mat)
    c.cut(tool); plan = outline(body(), 0.62); plan = plan.union(shapely_move(plan, over)) if over else plan; keep = prism(plan.simplify(0.0015), -0.1, 1.0, "y", mat)
    if tyre: ty, tz, tr, tx = tyre; keep -= both(lathe([(tx, 0), (1.3, 0), (1.3, tr), (tx, tr)], mat, 64, "x", (0, ty, tz)))
    for x in np.linspace(-w * flat, w * flat, n): c.add(rbox((x, 0.20, (z0 + z1) / 2 + 0.05), (t, 0.34, z1 - z0 + 0.1), 0.0015, mat) ^ prism(sg.Polygon([(z0 + 0.05, y0 - 0.002), (z0 + (z1 - z0) * 0.45, y0 + 0.012), (z1 + over, y0 + (y1 - y0) * 0.50), (z1 + over + 0.2, y1), (z1 + 0.3, 1), (z0 + 0.05, 1)]), -2, 2, "x", mat) ^ (tool + prism(up.buffer(0.004), -w, w, "x", mat)) ^ keep)
    if over: roof = sg.Polygon(np.concatenate([np.stack([zs, ys + 0.002], 1), np.stack([zs, ys + 0.013], 1)[::-1]])); c.add(prism(roof, -w * 0.97, w * 0.97, "x", mat) ^ keep)


def shapely_move(p, dz):
    from shapely.affinity import translate
    return translate(p, 0, dz)


def belly(c, body, y, z0, z1, wheels, hw=0.58, high=0.32, mat="floor"):
    """The flat floor: as wide as the body, let in at the wheels."""
    p = outline(body(0.02), high).intersection(sg.box(-2, z0, 2, z1))
    for z, g in wheels: p = p.difference(sg.box(hw, z - g, 2, z + g)).difference(sg.box(-2, z - g, -hw, z + g))
    c.add(prism(p.simplify(0.002), y, y + 0.012, "y", mat)); c.add(prism(p.buffer(-0.02).difference(p.buffer(-0.035)).simplify(0.002), y + 0.004, 0.20, "y", mat) - body(0.012))


def side_view(rows):
    """How far a bumper stands back at each height: rows (y, m), smooth in between."""
    f = PchipInterpolator(*np.asarray(sorted(rows), float).T); a, b = min(r[0] for r in rows), max(r[0] for r in rows); return lambda y: f(np.clip(y, a, b))
