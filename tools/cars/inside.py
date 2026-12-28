"""python inside.py <car> <out dir>: what the driver sees from the seat, close enough to read the labels.

Two groups of solids: "fix" stands still in the car, "turn" sits on the steering wheel (its own space: x right, y up, z towards
the driver, hub at the origin). Flat pictures (labels, screens, lights) are only frames here: the game draws what is on them.
Read by src/client/gfx/inside.ts.
"""
import json, os, sys, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, "..", "people")]
from kit import *
from bag import Bag
from moulded import Dash, door as doorcard, hide, pillar, ring, step, tunnel

#          colour, slot, roughness, metalness, look: 0 plastic 1 carbon 2 suede 3 rubber 4 brushed metal 5 webbing 6 foam 7 paint 8 gloss, light: 0 none 1 always 2 warning
MATS = {
    "plastic": (0x26282D, 0, .62, 0, 0, 0), "grey": (0x3A3D44, 0, .55, 0, 0, 0), "carbon": (0x2C2F35, 0, .32, .1, 1, 0), "suede": (0x2A2B30, 0, .96, 0, 2, 0), "suede2": (0x35373D, 0, .96, 0, 2, 0), "rubber": (0x1F2022, 0, .80, 0, 3, 0),
    "alu": (0xA9ACB2, 0, .38, 1, 4, 0), "dark": (0x3A3D44, 0, .42, .85, 4, 0), "steel": (0xC9CBD0, 0, .22, 1, 4, 0), "gold": (0xB08A3C, 0, .35, 1, 4, 0), "blueano": (0x2456B8, 0, .34, .9, 4, 0), "redano": (0xB3261C, 0, .34, .85, 4, 0),
    "cage": (0xFFFFFF, 4, .42, .1, 7, 0), "accent": (0xFFFFFF, 2, .42, .05, 7, 0), "accent2": (0xFFFFFF, 3, .42, .05, 7, 0), "stitch": (0xFFFFFF, 2, .8, 0, 5, 0), "web": (0xFFFFFF, 2, .85, 0, 5, 0), "webdark": (0x2C2E34, 0, .9, 0, 5, 0), "foam": (0x2E3035, 0, .95, 0, 6, 0),
    "red": (0xC4221A, 0, .42, 0, 0, 0), "yellow": (0xF0C020, 0, .42, 0, 0, 0), "green": (0x2FA04A, 0, .42, 0, 0, 0), "blue": (0x2B6FD6, 0, .42, 0, 0, 0), "white": (0xE4E2DC, 0, .45, 0, 0, 0), "orange": (0xE2701C, 0, .42, 0, 0, 0), "black": (0x131417, 0, .5, 0, 0, 0), "gloss": (0x050608, 0, .10, 0, 8, 0), "pink": (0xD35FAA, 0, .42, 0, 0, 0), "cyan": (0x4FC3D0, 0, .42, 0, 0, 0),
    "flock": (0x2A2C32, 0, 1, 0, 2, 0), "panel": (0x2E3137, 0, .5, .3, 7, 0), "sheet": (0x6A6E76, 0, .5, .55, 7, 0), "glow": (0xBFEFFF, 0, .4, 0, 0, 1), "warn": (0xFF3020, 0, .4, 0, 0, 2), "beam": (0x9FE8FF, 0, .12, 0, 0, 2), "film": (0x9A5A1E, 0, .3, .1, 8, 0), "webred": (0xA8211B, 0, .85, 0, 5, 0), "gum": (0x1C1D20, 0, .66, 0, 0, 0),
}


class Inside:
    def __init__(self):
        self.solids = {"fix": [], "turn": []}; self.flats = []; self.at = (0, 0, 0, 0); self.grip = (.135, 0.0)
        # Half width, height of the belt line, from where to where: whatever is painted in there gets the colour of the inside.
        self.box = (0, 0, 0, 0); self.more = {}
    def add(self, m, g="fix"): self.solids[g].append(m)
    def flat(self, kind, what, frame, w, h, g="fix", **more):
        """A picture w x h in the middle of a frame (4x4, looking along its z). kind: text, dial, screen, led, mirror."""
        F = np.asarray(frame, float); c, x, y = F[:3, 3], F[:3, 0], F[:3, 1]; self.flats.append(dict(k=kind, t=what, g=g, c=[round(float(v), 5) for v in c], x=[round(float(v) * w / 2, 5) for v in x], y=[round(float(v) * h / 2, 5) for v in y], **more))


def frame(p, look=(0, 0, 1), up=(0, 1, 0)):
    """Axes of a panel: its middle, which way it looks, what is up on it."""
    z = unit(np.asarray(look, float)); x = unit(np.cross(np.asarray(up, float), z)); M = np.eye(4); M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x, np.cross(z, x), z, p; return M
def put(m, F): return m.transform(np.asarray(F, float)[:3, :4])
def at(F, x=0., y=0., z=0.):
    """The same frame, moved within itself."""
    G = np.array(F, float); G[:3, 3] = G[:3, :3] @ [x, y, z] + G[:3, 3]; return G
def turned(F, deg):
    G = np.array(F, float); a = np.radians(deg); c, s = np.cos(a), np.sin(a); G[:3, 0], G[:3, 1] = G[:3, 0] * c + G[:3, 1] * s, G[:3, 1] * c - G[:3, 0] * s; return G


# --- Small parts, face up along z ----------------------------------------------------------------------
def turnpart(prof, mat, n=20): return lathe(prof, mat, n, "z")
def screw(r=.0032, mat="steel"):
    h = turnpart([(-.002, 0), (-.002, r), (r * .45, r), (r * .62, r * .86), (r * .62, 0)], mat, 12); return h - prism(sg.Point(0, 0).buffer(r * .52, quad_segs=2), r * .15, r, "z", "black")
def key(r=.0062, mat="red", ring="dark", h=.0055):
    """A push button: a collar and a cap with a hollow for the finger."""
    a = np.linspace(0, 1, 5); cup = [(h - .0011 * (1 - t * t), r * .82 * t) for t in a]
    return turnpart([(0, r * 1.02), (0, r * 1.36), (h * .42, r * 1.36), (h * .55, r * 1.26), (h * .55, r * 1.02)], ring, 24) + turnpart([(0, 0), (0, r * .96), (h * .92, r * .96), (h, r * .86)] + cup[::-1], mat, 24)
def knob(r=.0105, h=.0125, mat="dark", mark="white", ridges=14):
    """A rotary switch with grooves for the fingers and a line on top."""
    a = np.linspace(0, TAU, ridges * 4, endpoint=False); o = sg.Polygon(np.stack([np.cos(a), np.sin(a)], 1) * (r * (.93 + .07 * np.cos(a * ridges)))[:, None]); return prism(o, .0012, h, "z", mat, .0011) + turnpart([(0, 0), (0, r * 1.12), (.0016, r * 1.12), (.0016, 0)], "plastic", 24) + rbox((0, r * .52, h), (.0016, r * .86, .0009), .0004, mark)
def toggle(up=True, mat="steel", guard=None):
    """A lever switch: nut, collar, lever. guard: colour of a flap that has to be lifted first."""
    m = prism(sg.Point(0, 0).buffer(.0072, quad_segs=1).buffer(0), 0, .0022, "z", "alu", .0004) + turnpart([(0, 0), (0, .0052), (.0045, .0052), (.0055, .0042), (.0055, 0)], "alu", 16); t = np.radians(17 if up else -17); lever = turnpart([(0, 0), (0, .0017), (.012, .0025), (.0165, .0031), (.018, .0026), (.0186, 0)], mat, 14); m += move(lever.rotate([-np.degrees(t), 0, 0]), (0, 0, .004))
    if guard: m += move(prism(shape([(-.0085, -.011), (.0085, -.011), (.0085, .013), (-.0085, .013)], .003), 0, .017, "z", guard, .0012) - prism(shape([(-.0068, -.02), (.0068, -.02), (.0068, .011), (-.0068, .011)], .002), -.001, .0152, "z", guard), (0, 0, .001))
    return m
def led(r=.0022): return turnpart([(0, 0), (0, r * 1.5), (.0012, r * 1.5), (.0012, r)], "dark", 14)
def pad(w, h, mat="plastic", t=.0028): return prism(shape([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], min(w, h) * .22), 0, t, "z", mat, t * .42)
def plate(w, h, t=.004, mat="carbon", r=.01): return prism(shape([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], r), -t, 0, "z", mat, min(.0012, t * .3))
def hose(pts, r, mat="plastic", ring=.012):
    """A ribbed tube along a way."""
    L = np.linalg.norm(np.diff(np.asarray(pts, float), axis=0), axis=1).sum(); n = max(8, int(L / ring) * 4); p = resample(pts, n); k = 1 - .10 * (np.arange(n) % 4 > 1); return sweep(circle(r, 14), p, mat, scale=np.stack([k, k], 1))
def cable(pts, r=.003, mat="black", seg=None): return tube(pts, r, mat, 7, seg or max(8, len(pts) * 5))


class Panel:
    """A plate with switches: things are placed on it in its own plane, with a label under each."""
    def __init__(self, c, F, g="fix"): self.c, self.F, self.g = c, F, g
    def add(self, m, x=0., y=0., z=0.): self.c.add(put(m, at(self.F, x, y, z)), self.g); return self
    def text(self, t, x, y, h=.0030, w=None, col="#e9e6dc", z=.0004, **k): self.c.flat("text", t, at(self.F, x, y, z), w or h * (len(t) * .74 + .5), h * 1.35, self.g, col=col, **k); return self
    def key(self, x, y, label="", mat="red", r=.0062, ring="dark", below=True, h=.0032, col="#e9e6dc"):
        self.add(key(r, mat, ring), x, y)
        if label: self.text(label, x, y + (-1 if below else 1) * (r * 1.36 + h * .85), h, col=col)
        return self
    def knob(self, x, y, label="", steps=12, r=.0105, mat="dark", ang=0., h=.0030, col="#f4d24a"):
        self.c.flat("dial", f"{steps}", at(self.F, x, y, .0004), r * 3.5, r * 3.5, self.g, col="#d9d6cc"); self.c.add(put(knob(r, mat=mat), turned(at(self.F, x, y), ang)), self.g)
        if label: self.text(label, x, y + r * 2.02, h, col=col)
        return self
    def toggle(self, x, y, label="", up=True, guard=None, lamp=None, h=.0030):
        self.add(toggle(up, guard=guard), x, y)
        if label: self.text(label, x, y - .0165, h)
        if lamp: self.add(led(), x, y + .0155); self.c.flat("led", lamp, at(self.F, x, y + .0155, .0014), .0046, .0046, self.g)
        return self
    def screws(self, w, h, r=.0030, mat="steel"):
        for x in (-1, 1):
            for y in (-1, 1): self.add(screw(r, mat), x * w / 2, y * h / 2)
        return self


# --- Steering wheels -----------------------------------------------------------------------------------
def rim(path, a=.0150, b=.0190, mat="suede", n=20, seg=60, scale=None, close=False):
    """The part the hands hold: a rounded bar along a way in the plane of the wheel. a: half its width in the plane, b: half its depth."""
    t = np.arange(n) / n * TAU; k = 2 / 2.6; f = lambda v: np.sign(v) * np.abs(v) ** k; pr = np.stack([f(np.cos(t)) * b, f(np.sin(t)) * a], 1); p = np.asarray(path, float); p = resample(np.c_[p, np.zeros(len(p))], seg)
    tan = unit(np.gradient(p, axis=0)); z = np.array([0, 0, 1.]); side = np.cross(z, tan); s = np.ones(len(p)) if scale is None else np.interp(np.linspace(0, 1, len(p)), np.linspace(0, 1, len(scale)), scale)
    V = (p[:, None] + z * (pr[None, :, :1] * s[:, None, None]) + side[:, None] * (pr[None, :, 1:] * s[:, None, None])).reshape(-1, 3); m = n; N = len(p); i = np.arange(N * m).reshape(N, m); V = np.concatenate([V, p[:1], p[-1:]]); F = []
    for j in range(m):
        q = (j + 1) % m; F += [np.stack([i[:-1, j], i[1:, j], i[:-1, q]], 1), np.stack([i[:-1, q], i[1:, j], i[1:, q]], 1), [[i[0, q], N * m, i[0, j]]], [[i[-1, j], N * m + 1, i[-1, q]]]]
    return solid(V, np.zeros_like(V), np.concatenate(F), mat, False)
def seam(path, off=-.0142, z=.006, mat="stitch", step=.0052):
    """Stitches along the inside of the rim."""
    p = np.asarray(path, float); p = resample(np.c_[p, np.zeros(len(p))], 200); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; n = int(d[-1] / step); s = np.linspace(step, d[-1] - step, n); q = np.stack([np.interp(s, d, p[:, k]) for k in range(3)], 1); t = unit(np.gradient(q, axis=0)); side = np.cross([0, 0, 1.], t); out = Manifold()
    for a, b, c in zip(q, t, side): e = a + c * off; out += tube([e + [0, 0, z] - b * .0016, e + [0, 0, z * .2] + b * .0016 - c * np.sign(off) * -.0012], .00055, mat, 5, 2, False)
    return out
def paddles(c, x=.062, y=.012, z=-.034, mat="carbon", w=.058, h=.052):
    for s in (1, -1): c.add(move(prism(shape([(-.012, -h * .45), (w * .75, -h * .5), (w, -h * .15), (w, h * .5), (w * .3, h * .62), (-.012, h * .4)], .008), -.0016, .0016, "z", mat, .0007).rotate([0, 8, 0]) if s > 0 else flip(prism(shape([(-.012, -h * .45), (w * .75, -h * .5), (w, -h * .15), (w, h * .5), (w * .3, h * .62), (-.012, h * .4)], .008), -.0016, .0016, "z", mat, .0007).rotate([0, 8, 0])), (s * x, y, z)), "turn"); c.add(move(rbox((0, 0, 0), (.022, .018, .012), .003, "alu"), (s * (x - .012), y, z + .006)), "turn")
def column(c, r=.026, back=-.30):
    c.add(turnpart([(-.050, 0), (-.050, .040), (-.030, .040), (-.026, .030), (-.012, .030), (-.012, 0)], "alu", 36), "turn"); c.add(turnpart([(-.026, .031), (-.026, .0345), (-.018, .0345), (-.018, .031)], "redano", 36), "turn"); c.col = (r, back)


def round_wheel(c, R=.172, mat="suede"):
    """Stock cars: a deep suede rim on three drilled spokes, a pad in the middle, two buttons for the thumbs."""
    a = np.linspace(0, TAU, 97); P = np.stack([np.sin(a), np.cos(a)], 1) * R; c.add(rim(P, .0150, .0165, mat, 22, 97), "turn"); c.add(rim(np.stack([np.sin(np.linspace(-.075, .075, 7)), np.cos(np.linspace(-.075, .075, 7))], 1) * R, .0154, .0169, "accent", 22, 7), "turn"); c.add(seam(P[4:-4], -.0148, .004), "turn")
    pl = sg.Point(0, 0).buffer(.052, quad_segs=16)
    for g in (90, 270, 180):
        t = np.radians(g); d = np.array([np.sin(t), np.cos(t)]); n = np.array([d[1], -d[0]]); pl = pl.union(sg.Polygon([d * .03 + n * .030, d * (R - .002) + n * .0155, d * (R - .002) - n * .0155, d * .03 - n * .030]))
    pl = shape(pl.buffer(.006).buffer(-.006), 0)
    for g in (90, 270, 180):
        t = np.radians(g); d = np.array([np.sin(t), np.cos(t)])
        for r_, k in ((.080, .0095), (.106, .0080), (.129, .0066)): pl = pl.difference(sg.Point(*(d * r_)).buffer(k, quad_segs=6)) if g == 180 else pl
    c.add(prism(pl, -.009, -.004, "z", "alu", .0012), "turn"); c.add(turnpart([(-.006, 0), (-.006, .045), (.012, .043), (.020, .034), (.0235, .020), (.024, 0)], "suede2", 40), "turn"); F = frame((0, 0, .0245)); c.flat("text", "SRL", F, .040, .018, "turn", col="#f2efe8", b=1); c.add(turnpart([(.0125, .0436), (.0135, .0452), (.0150, .0440)], "accent", 40), "turn")
    for s in (1, -1):
        p = Panel(c, frame((s * .098, 0, -.004)), "turn"); p.add(prism(shape([(-.030, -.012), (.030, -.012), (.030, .012), (-.030, .012)], .004), 0, .0065, "z", "plastic", .0014)); q = Panel(c, at(p.F, 0, 0, .0065), "turn")
        if s > 0: q.key(-.013, .001, "RADIO", "green", .0056, h=.0026).key(.013, .001, "DRINK", "blue", .0056, h=.0026)
        else: q.key(-.013, .001, "FAN", "white", .0056, h=.0026).key(.013, .001, "KILL", "red", .0056, h=.0026)
    for k in range(6): t = k / 6 * TAU; c.add(move(screw(.003), (np.cos(t) * .0475, np.sin(t) * .0475, -.004)), "turn")
    column(c); c.grip = (R, 0.0)


def cup_wheel(c):
    """One make: a small closed rim with a flat bottom, a carbon spider, lit keys under the thumbs."""
    a = np.radians(np.linspace(-128, 128, 60)); P = np.stack([np.sin(a) * .148, np.cos(a) * .140 + .002], 1); P = np.concatenate([[[0, -.092], [-.060, -.093]], P[(P[:, 1] > -.080)], [[.060, -.093], [0, -.092]]]); c.add(rim(P, .0150, .0180, "suede", 22, 110), "turn"); c.add(seam(P[2:-2], -.0146, .005), "turn"); c.add(rim(np.stack([np.sin(np.linspace(-.07, .07, 5)) * .148, np.cos(np.linspace(-.07, .07, 5)) * .140 + .002], 1), .0154, .0184, "accent", 22, 6), "turn")
    pl = shape([(-.142, .016), (-.100, .046), (-.060, .058), (.060, .058), (.100, .046), (.142, .016), (.142, -.012), (.096, -.040), (.042, -.094), (-.042, -.094), (-.096, -.040), (-.142, -.012)], .016).difference(shape([(-.030, -.060), (.030, -.060), (.022, -.082), (-.022, -.082)], .007)); c.add(prism(pl, -.012, 0, "z", "carbon", .0030), "turn")
    for s in (1, -1): island(c, s, [(.040, -.004), (.044, .046), (.074, .046), (.110, .024), (.112, -.006), (.080, -.020)], .0055)
    p = Panel(c, frame((0, 0, .0055)), "turn"); c.add(turnpart([(0, 0), (0, .034), (.006, .0335), (.0100, .029), (.0100, 0)], "suede2", 48), "turn"); c.add(turnpart([(.0062, .0337), (.0074, .0346), (.0086, .0322), (.0074, .0316)], "accent", 48), "turn"); c.flat("text", "SRL CUP", frame((0, 0, .0104)), .046, .0105, "turn", col="#f2efe8", b=1)
    for s, L in ((-1, (("PIT", "orange"), ("RADIO", "green"), ("LIGHT", "white"), ("NEUT", "blue"))), (1, (("PUSH", "red"), ("DRINK", "cyan"), ("WIPE", "white"), ("ACK", "yellow")))):
        for (x, y), (t, m) in zip(((.056, .034), (.082, .029), (.060, .009), (.092, .006)), L): p.key(s * x, y, t, m, .0061, h=.0028)
    q = Panel(c, frame((0, 0, 0)), "turn"); q.knob(-.056, -.038, "ABS", 11, .0095, "blueano", 40).knob(.056, -.038, "TC", 11, .0095, "redano", -60); [q.add(screw(), x, y) for x, y in ((-.022, .050), (.022, .050), (-.126, .002), (.126, .002), (-.030, -.088), (.030, -.088))]; paddles(c, .070, .018); column(c); c.grip = (.146, 0.004)


def handle(c, s, top, bottom, x, mat="rubber", out=.010):
    """One grip of a wheel without a rim: thicker in the middle, rounded at the ends."""
    y = np.linspace(top, bottom, 26); u = np.linspace(-1, 1, 26); P = np.stack([s * (x + out * (1 - u * u) - out * .6), y], 1); m = rim(P, .0150, .0190, mat, 22, 40, scale=[.45, .80, .95, 1, 1, 1, 1, 1, .95, .80, .45]); c.add(m, "turn"); return P


def u_rim(c, hx, top, bot, mat="suede", r=.042, lean=.013, a=.0150, b=.0185):
    """A rim that is open at the top: two grips and the flat bar that joins them below, in one piece."""
    P = np.array([(-hx + lean, top), (-hx - .003, .0), (-hx + .010, bot), (hx - .010, bot), (hx + .003, .0), (hx - lean, top)]); R = [0, .16, r, r, .16, 0]; out = [P[0]]
    for i in range(1, 5): u, v = P[i - 1] - P[i], P[i + 1] - P[i]; lu, lv = np.linalg.norm(u), np.linalg.norm(v); h = np.arccos(np.clip(u @ v / lu / lv, -1, 1)) / 2; t = min(R[i] / np.tan(h), .47 * min(lu, lv)); A, B = P[i] + u / lu * t, P[i] + v / lv * t; out += [(1 - k) ** 2 * A + 2 * k * (1 - k) * P[i] + k * k * B for k in np.linspace(0, 1, 9)]
    out = np.array(out + [P[5]]); c.add(rim(out, a, b, mat, 22, 120, scale=[.40, .84, .98, 1, 1, 1, .90, .72, .68, .68, .72, .90, 1, 1, 1, .98, .84, .40]), "turn"); q = resample(np.c_[out, np.zeros(len(out))], 160, False)[:, :2]; c.add(seam(q[8:46], -a * .97, .004), "turn"); c.add(seam(q[114:152], -a * .97, .004), "turn"); return out
def island(c, s, pts, z=.006, mat="plastic"): c.add(prism(shape([(s * x, y) for x, y in pts], .010), 0, z, "z", mat, .0020), "turn")


def gt_wheel(c):
    """Open at the top, flat at the bottom, a carbon spider between the grips and a raised field for each thumb."""
    u_rim(c, .140, .092, -.098); pl = shape([(-.130, .060), (-.100, .076), (-.060, .054), (.060, .054), (.100, .076), (.130, .060), (.136, 0), (.124, -.060), (.070, -.072), (.046, -.094), (-.046, -.094), (-.070, -.072), (-.124, -.060), (-.136, 0)], .014).difference(shape([(-.034, -.066), (.034, -.066), (.026, -.086), (-.026, -.086)], .007)); c.add(prism(pl, -.013, 0, "z", "carbon", .0032), "turn")
    for s in (1, -1): island(c, s, [(.044, .012), (.050, .050), (.096, .070), (.119, .058), (.121, .010), (.082, .002)]); island(c, s, [(.030, -.012), (.110, -.010), (.106, -.050), (.062, -.064), (.034, -.050)], .0035)
    p = Panel(c, frame((0, 0, .006)), "turn"); q = Panel(c, frame((0, 0, .0035)), "turn"); c.add(turnpart([(0, 0), (0, .036), (.005, .036), (.0085, .031), (.0085, 0)], "plastic", 48), "turn"); c.add(turnpart([(.0050, .0362), (.0060, .0372), (.0070, .0350), (.0060, .0342)], "accent", 48), "turn"); c.flat("text", "SRL GT", frame((0, .001, .0088)), .050, .012, "turn", col="#f2efe8", b=1)
    for x, y, t, m in [(-.104, .054, "RADIO", "green"), (-.078, .043, "PIT", "orange"), (-.105, .027, "FLASH", "yellow"), (.104, .054, "N", "white"), (.078, .043, "DRINK", "cyan"), (.105, .027, "RED", "red"), (-.066, .021, "-", "blue"), (.066, .021, "+", "blue")]: p.key(x, y, t, m, .0062, h=.0028)
    q.knob(-.086, -.031, "ABS", 12, .0110, "blueano", 60).knob(-.050, -.032, "MAP", 10, .0095, "dark", 0).knob(.050, -.032, "FUEL", 10, .0095, "dark", -45).knob(.086, -.031, "TC", 12, .0110, "redano", 30)
    r = Panel(c, frame((0, 0, 0)), "turn"); [r.add(screw(), x, y) for x, y in ((-.124, .054), (.124, .054), (-.112, -.056), (.112, -.056), (-.030, .046), (.030, .046))]; paddles(c, .070, .014, w=.062, h=.062); column(c); c.grip = (.142, 0.004)


def face(c, w, h, y=.012, bez=.008):
    """A screen set into the wheel, with its row of lights above."""
    F = frame((0, y, .0062)); c.add(put(prism(shape([(-w / 2 - bez, -h / 2 - bez), (w / 2 + bez, -h / 2 - bez), (w / 2 + bez, h / 2 + bez + .013), (-w / 2 - bez, h / 2 + bez + .013)], .006), -.012, .0012, "z", "plastic", .0016) - prism(sg.box(-w / 2, -h / 2, w / 2, h / 2), 0, .01, "z", "gloss"), F), "turn"); c.flat("screen", "main", at(F, 0, 0, .0003), w, h, "turn"); n = 15
    for i in range(n): c.flat("led", f"rev{i}/{n}", at(F, (i - (n - 1) / 2) * (w / n), h / 2 + bez * .75 + .0035, .0016), w / n * .62, .0052, "turn")


def formula_wheel(c, volt=False):
    """A block of carbon that carries the whole car: screen, lights, rotaries, paddles."""
    for s in (1, -1): handle(c, s, .078, -.074, .125, "rubber", .008)
    pl = shape([(-.122, .070), (-.096, .088), (.096, .088), (.122, .070), (.130, .02), (.128, -.03), (.112, -.072), (.070, -.092), (-.070, -.092), (-.112, -.072), (-.128, -.03), (-.130, .02)] if not volt else [(-.118, .072), (-.080, .086), (.080, .086), (.118, .072), (.130, 0), (.108, -.064), (.060, -.074), (.050, -.090), (-.050, -.090), (-.060, -.074), (-.108, -.064), (-.130, 0)], .014); body = prism(pl, -.026, .0035, "z", "carbon", .0060); c.add(body, "turn"); [island(c, q, [(.062, .004), (.060, .066), (.090, .078), (.112, .062), (.118, .014), (.100, -.002)], .0052) for q in (1, -1)]; w, h = (.098, .057) if not volt else (.092, .054); face(c, w, h, .030 if not volt else .032); p = Panel(c, frame((0, 0, .0050)), "turn")
    if volt:
        K = [(-.076, .056, "RADIO", "green"), (.076, .056, "PIT", "orange"), (-.096, .034, "SURGE", "red"), (.096, .034, "REGEN", "cyan"), (-.074, .022, "-", "blue"), (.074, .022, "+", "blue"), (-.096, .006, "DRINK", "white"), (.096, .006, "FCY", "yellow")]
        for x, y, t, m in K: p.key(x, y, t, m, .0058, h=.0028)
        p.knob(-.062, -.030, "TORQUE", 10, .0110, "blueano", 50).knob(0, -.052, "ENERGY", 12, .0140, "gold", 20).knob(.062, -.030, "BRAKE", 10, .0110, "redano", -40); c.add(rbox((0, .0775, .0055), (.120, .0035, .0016), .0008, "accent"), "turn")
    else:
        K = [(-.066, .060, "RADIO", "green"), (.066, .060, "PIT", "orange"), (-.094, .052, "N", "white"), (.094, .052, "DRINK", "cyan"), (-.074, .034, "-10", "blue"), (.074, .034, "+1", "blue"), (-.099, .024, "OVR", "red"), (.099, .024, "DRS", "yellow"), (-.072, .008, "BB-", "pink"), (.072, .008, "BB+", "pink"), (-.034, -.018, "MARK", "white"), (.034, -.018, "OIL", "orange")]
        for x, y, t, m in K: p.key(x, y, t, m, .0056, h=.0027)
        p.knob(-.092, -.022, "ENTRY", 12, .0095, "blueano", 60).knob(.092, -.022, "EXIT", 12, .0095, "redano", -60).knob(-.062, -.050, "TYRE", 10, .0108, "gold", 30).knob(0, -.052, "STRAT", 12, .0128, "dark", 0).knob(.062, -.050, "ENGINE", 12, .0108, "alu", -30)
    for x in (-.108, .108): p.add(screw(.0026), x, .066 if not volt else .064).add(screw(.0026), x * .86, -.074 if not volt else -.056)
    paddles(c, .064, .020, -.034, w=.056, h=.048); paddles(c, .056, -.040, -.030, w=.050, h=.040); column(c, .022); c.grip = (.128, 0.004)


def proto_wheel(c):
    """Long races, night, traffic: two rubber grips on a deep carbon body, a big screen, lit keys, rotaries along the lower edge."""
    for s in (1, -1): handle(c, s, .080, -.082, .134, "rubber", .008)
    c.add(prism(shape([(-.126, .066), (-.104, .086), (-.050, .092), (.050, .092), (.104, .086), (.126, .066), (.134, 0), (.122, -.066), (.092, -.090), (-.092, -.090), (-.122, -.066), (-.134, 0)], .014), -.024, .0030, "z", "carbon", .0060), "turn"); face(c, .108, .060, .026); [island(c, s, [(.069, -.010), (.069, .068), (.088, .074), (.114, .060), (.120, .020), (.112, -.012)], .0052) for s in (1, -1)]; [island(c, s, [(.012, -.028), (.104, -.022), (.104, -.052), (.088, -.072), (.012, -.072)], .0044) for s in (1, -1)]
    p = Panel(c, frame((0, 0, .0052)), "turn"); K = [(-.080, .062, "RADIO", "green"), (.080, .062, "FLASH", "yellow"), (-.102, .054, "PIT", "orange"), (.102, .054, "BOOST", "red"), (-.080, .038, "-", "blue"), (.080, .038, "+", "blue"), (-.104, .028, "DRINK", "cyan"), (.104, .028, "SLOW", "pink"), (-.082, .012, "N", "white"), (.082, .012, "ACK", "white"), (-.104, .002, "LIFT", "yellow"), (.104, .002, "TALK", "green")]
    for x, y, t, m in K: p.key(x, y, t, m, .0056, h=.0026)
    q = Panel(c, frame((0, 0, .0044)), "turn"); q.knob(-.084, -.044, "TC", 12, .0100, "redano", 40).knob(-.038, -.050, "MAP", 12, .0100, "blueano", -20).knob(.038, -.050, "HYBRID", 12, .0100, "gold", 60).knob(.084, -.044, "BRAKE", 12, .0100, "alu", -50); r = Panel(c, frame((0, 0, .0030)), "turn"); [r.add(screw(.0026), x, y) for x, y in ((-.112, .072), (.112, .072), (-.098, -.080), (.098, -.080))]; paddles(c, .068, .016, w=.058, h=.056); column(c); c.grip = (.137, 0.002)


# --- What is built into the car ------------------------------------------------------------------------
def screen(c, p, eye, w, h, what="main", lights=12, bez=.010, mat="plastic", tilt=None):
    """A display in a housing with a row of shift lights, turned towards the eye."""
    F = frame(p, np.asarray(eye, float) - p if tilt is None else tilt); up = .017 if lights else 0
    c.add(put(prism(shape([(-w / 2 - bez, -h / 2 - bez), (w / 2 + bez, -h / 2 - bez), (w / 2 + bez, h / 2 + bez + up), (-w / 2 - bez, h / 2 + bez + up)], .008), -.024, .003, "z", mat, .002) - prism(sg.box(-w / 2, -h / 2, w / 2, h / 2), .0008, .01, "z", "gloss"), F)); c.flat("screen", what, at(F, 0, 0, .0012), w, h)
    for i in range(lights): c.flat("led", f"rev{i}/{lights}", at(F, (i - (lights - 1) / 2) * (w / lights), h / 2 + bez * .6 + .009, .0034), w / lights * .62, .0068)
    for x in (-1, 1): c.add(put(screw(.0028), at(F, x * (w / 2 + bez * .5), -h / 2 - bez * .45, .003)))
    return F
def hood(c, x, y, z, w, h, d, mat="flock", t=.006):
    """The little roof that keeps the sun off the display."""
    o = shape([(-w / 2, 0), (-w / 2, h * .72), (-w * .34, h), (w * .34, h), (w / 2, h * .72), (w / 2, 0)], h * .30); m = prism(o, z - d, z, "z", mat, .002) - prism(shape(o.buffer(-t)).union(sg.box(-w / 2 + t, -.02, w / 2 - t, h * .3)), z - d + .01, z + .01, "z", mat); c.add(m.translate([x, y, 0]))
def pipe(c, pts, r=.019, mat="cage", smooth=.05, g="fix"):
    """A bent steel tube: straight runs with round corners."""
    p = [np.asarray(q, float) for q in pts]; out = [p[0]]
    for a, b, d in zip(p[:-2], p[1:-1], p[2:]):
        u, v = unit(a - b), unit(d - b); k = min(smooth, .45 * np.linalg.norm(a - b), .45 * np.linalg.norm(d - b)); s, e = b + u * k, b + v * k; out += [(1 - q) ** 2 * s + 2 * q * (1 - q) * b + q * q * e for q in np.linspace(0, 1, 7)]
    out.append(p[-1]); c.add(sweep(circle(r, 16), np.array(out), mat), g)
def wrap(c, a, b, r=.030, ties=4):
    """Foam round a tube near the head, held by straps."""
    a, b = np.asarray(a, float), np.asarray(b, float); c.add(tube([a, b], r, "foam", 18, 2, False)); d = b - a
    for k in np.linspace(.12, .88, ties): q = a + d * k; u = unit(d) * .0045; c.add(tube([q - u, q + u], r + .0012, "webdark", 18, 2, False))
def gusset(c, p, u, v, s=.055, t=.0022, mat="cage"):
    p, u, v = np.asarray(p, float), unit(np.asarray(u, float)), unit(np.asarray(v, float)); n = unit(np.cross(u, v)); M = np.eye(4); M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = u, np.cross(n, u), n, p; w = np.linalg.inv(M[:3, :3]) @ v; o = sg.Polygon([(0, 0), (s, 0), (s * .9, s * .12), (w[0] * s + s * .12, w[1] * s * .9), (w[0] * s, w[1] * s)]).buffer(0); c.add(put(prism(o, -t, t, "z", mat, .0006), M))
def cage(c, z, y, roof, dash, belt, hw, x, extra=True, pad_=True, r=.0145):
    """Roll cage of a closed car: legs along the pillars, bars across the door, the hoop behind the seat. The bar over the windscreen is left out, because it would lie right across the view, and the legs stand as far out and are as thin as they can be."""
    ry, rw, hz = roof - .045, hw * .76, z + .36; s_ = 1 if x > 0 else -1
    for s in (1, -1):
        leg = [(s * (hw - .05), y, dash - .02), (s * (hw - .035), belt - .04, dash - .07), (s * (rw + .055), ry + .01, dash + .40), (s * (rw - .02), ry - .02, hz)]; pipe(c, leg, r)
        for a, b in ((.18, .36), (.36, .16)): pipe(c, [(s * (hw - .03), y + a, dash + .02), (s * (hw - .012), y + (a + b) / 2, (dash + hz) / 2), (s * (hw - .03), y + b, hz)], .016)
        gusset(c, (s * (rw + .050), ry + .005, dash + .42), (0, -.05, 1), (s * .30, -.75, -1), .05)
        if pad_ and s == s_: wrap(c, (s * (rw + .000), ry - .012, dash + .70), (s * (rw - .02), ry - .02, hz - .06))
    pipe(c, [(-hw + .03, y, hz), (-hw + .03, belt, hz), (-rw, ry - .03, hz), (-rw + .09, ry, hz), (rw - .09, ry, hz), (rw, ry - .03, hz), (hw - .03, belt, hz), (hw - .03, y, hz)], r)
    if extra: pipe(c, [(-rw + .06, ry + .01, dash + .66), (rw - .08, ry - .005, hz)], .016)
def brow(c, hw):
    """The edge of the roof over the windscreen, as far up as it can be without leaving the picture."""
    _, ey, ez = c.eye; c.add(prism(shape([(ez - .35, ey + .152), (ez - .31, ey + .140), (ez + .10, ey + .19), (ez + .10, ey + .28), (ez - .35, ey + .28)], .012), -hw * 1.25, hw * 1.25, "x", "flock", .006))
def fascia(c, dash, belt, hw, mat="flock", drop=.30, lip=.03, deep=.42):
    c.add(prism(shape([(dash - deep, belt - .02), (dash - .06, belt + .006), (dash + .004, belt - .006), (dash + lip, belt - .055), (dash + lip * .55, belt - .15), (dash - .10, belt - drop * .86), (dash - deep, belt - drop)], .028), -hw + .03, hw - .03, "x", mat, .010)); c.add(tube([(-hw + .06, belt - .036, dash + lip * .86), (hw - .06, belt - .036, dash + lip * .86)], .0022, "stitch", 6, 2, False))
def keypad(p, x, y, cols, rows, dx, dy, labels, w=.022, h=.016):
    """Rubber keys that glow: (text, colour of the light)."""
    for i, (t, col) in enumerate(labels): px, py = x + (i % cols - (cols - 1) / 2) * dx, y - (i // cols - (rows - 1) / 2) * dy; p.add(pad(w, h), px, py); p.text(t, px, py, min(.0050, w / (len(t) * .74 + .9)), w * .92, col, .0030, lit=1)
def strap(c, a, b, w=.020, mat="webdark", sag=.02):
    a, b = np.asarray(a, float), np.asarray(b, float); m = (a + b) / 2 - [0, sag, 0]; c.add(sweep([(-w / 2, -.0011), (w / 2, -.0011), (w / 2, .0011), (-w / 2, .0011)], resample([a, m, b], 14), mat))
def bottle(c, p, r=.055, l=.30, mat="red"):
    c.add(lathe([(0, 0), (0, r * .5), (.012, r * .9), (.03, r), (l - .05, r), (l - .02, r * .8), (l, r * .35), (l + .03, r * .33), (l + .03, 0)], mat, 32, "z", p)); c.add(tube([np.add(p, (0, r + .004, l * .30)), np.add(p, (0, r + .004, l * .33))], .008, "steel", 8, 2, False)); [c.add(lathe([(k, r), (k, r + .0025), (k + .018, r + .0025), (k + .018, r)], "steel", 32, "z", p)) for k in (l * .25, l * .65)]


def stock():
    """A stock car is built with a ruler and a rivet gun: a curved sheet across the car, a hood over the display, a board of levers turned to the driver, bars as thick as a wrist in the door, a net in the window."""
    import stock as car
    c = Inside(); x, z, y, roof, dash, belt, hw = -.34, .36, .17, 1.245, -.40, .885, .72; c.box = (hw, belt, dash - .60, z + 1.0); c.eye = eye = np.array([-.34, 1.115, .26]); c.at = (x, .720, -.125, .32); round_wheel(c); H = car.glass(); frame_of(c, H, x, y, dash, belt, hw, z + .36, -.72, .02, True, .0155)
    m = Dash(x, dash, belt, hw, hood=.104, wide=.165, con=(.075, .150, .50), reach=(.045, .135), brow=.048); m.c = c; m.build(c, "flock", "panel"); pillar(c, H, eye, -.72, .02); screen(c, (x, belt + .006, dash + .100), eye, .206, .102, "main", 10, .007)
    F = m.on(.075, .47, .001); c.add(put(plate(.288, .186, .004, "sheet", .012), at(F, 0, 0, .003))); p = Panel(c, at(F, 0, 0, .003)); [p.add(turnpart([(-.001, 0), (-.001, .0036), (.0010, .0034), (.0018, .0018), (.0020, 0)], "steel", 10), i * .0345, j * .083) for i in range(-3, 4) for j in (-1, 1)]
    row = [("IGNITION", "red", "on"), ("FUEL PUMP", None, "on"), ("FAN 1", None, "on"), ("FAN 2", None, "off"), ("BRAKE FAN", None, "on"), ("LIGHTS", None, "off")]
    for i, (t, g, l) in enumerate(row): p.toggle(-.112 + i * .0445, .042, t, l == "on", g, "green" if l == "on" else "off", .0034)
    p.add(key(.0145, "green", "alu", .008), -.108, -.028).text("START", -.108, -.053, .0050); p.knob(-.044, -.026, "BIAS", 10, .0125, "alu", 30, .0040).knob(.022, -.026, "WIPER", 6, .0105, "dark", -60, .0036); pull(p, .098, -.026, h=.0050); p.text("DO NOT TOUCH THE RED ONE", .028, -.056, .0046, w=.088, col="#14161c", tape=1).text("TILDA", .028, -.069, .0040, w=.022, col="#14161c", tape=1)
    # Three small instruments that need no computer, in a pod of their own between the hood and the levers.
    G = frame((x + .232, belt + .030, dash + .020), eye - np.array([x + .232, belt + .030, dash + .020])); c.add(put(prism(shape([(-.074, -.024), (.074, -.024), (.074, .024), (-.074, .024)], .012), -.030, 0, "z", "plastic", .003), G)); g = Panel(c, G)
    for i in range(3): px = -.048 + i * .048; g.add(turnpart([(0, 0), (0, .0215), (.006, .0215), (.006, .0190), (.0030, .0190), (.0030, 0)], "dark", 36), px, 0); c.flat("screen", f"g{i}", at(G, px, 0, .0036), .0370, .0370)
    # The passenger's half: a box of electrics under a strap, cables, the bottle, the hose with fresh air.
    G = m.on(.50, .45, .001); q = Panel(c, G); q.add(rbox((0, 0, .016), (.17, .100, .034), .008, "dark")).text("POWER UNIT", 0, .020, .0080, z=.0335, b=1).text("SRL-ST 04", 0, .002, .0056, z=.0335, col="#9aa0ad"); [q.add(rbox((0, .0, .0175), (.012, .106, .0375), .003, "webdark"), k * .062, 0) for k in (-1, 1)]
    for i in range(6): c.add(cable([(.42 + i * .010, belt - .20, dash + .02), (.44 + i * .012, belt - .27, dash + .08), (.47 + i * .008, belt - .38, dash + .07), (.48, y + .02, dash + .02)], .0032, ("black", "black", "red", "black", "yellow", "black")[i]))
    bottle(c, (.34, y + .10, dash + .16)); tunnel(c, -.10, .13, y, dash + .10, z + .40, .36, .24, "sheet"); c.add(hose([(.56, belt - .10, dash + .06), (.63, belt + .06, dash + .06), (.53, roof - .080, dash + .44), (.12, roof - .070, z + .1)], .024, "black"))
    for q in (.10, .46): pipe(c, [(q, belt + .000, dash - .20), (q * .92, roof - .060, dash + .36)], .0095)
    for s in (1, -1): c.add(prism(shape([(dash + .02, y + .04), (dash + .05, belt - .060), (z + .34, belt - .040), (z + .34, y + .04)], .03), *sorted((s * (hw - .018), s * (hw - .012))), "x", "sheet"))
    # The net hangs from a rod and is clipped in at the front.
    n = -hw + .040; c.add(tube([(n + .035, belt + .232, dash + .42), (n + .030, belt + .236, z + .28)], .005, "steel", 8, 2, False))
    for k in range(5): f = k / 4; strap(c, (n, belt - .02, dash + .30 + f * .36), (n + .034, belt + .228, dash + .43 + f * .25), .020, "webdark", 0.0)
    for k in range(5): f = (k + .5) / 5; strap(c, (n + .034 * f, belt - .02 + .248 * f, dash + .30 + .13 * f), (n + .034 * f, belt - .02 + .248 * f, dash + .66 + .02 * f), .020, "webdark", 0.0)
    brow(c, hw); return c


def cup():
    """Half a road car is left: a soft dashboard in one piece, a hood for one display, a field of lit keys on the console, carbon in the doors."""
    import cup as car
    c = Inside(); x, z, y, roof, dash, belt, hw = -.33, .06, .16, 1.235, -.62, .860, .70; c.box = (hw, belt, dash - .60, z + 1.0); c.eye = eye = np.array([-.33, 1.080, -.035]); c.at = (x, .710, -.415, .30); cup_wheel(c); H = car.glass(); frame_of(c, H, x, y, dash, belt, hw, z + .36, -.92, -.28, False)
    m = Dash(x, dash, belt, hw, hood=.090, wide=.150, con=(.040, .120, .44), reach=(.045, .165), low=.255, brow=.050, lip=.036); m.c = c; m.build(c); pillar(c, H, eye, -.94, -.26); screen(c, (x, belt + .008, dash + .106), eye, .180, .090, "main", 10, .007)
    # A band in the second colour runs along the dashboard into the doors.
    L = [m.on(q, .10, .0012)[:3, 3] for q in np.linspace(.20, hw - .05, 14)]; c.add(sweep([(-.0065, -.0006), (.0065, -.0006), (.0065, .0010), (-.0065, .0010)], np.array(L), "accent"))
    p = rubber_keys(m, .040, .42, 5, 2, [("IGN", "#ffd24a"), ("PUMP", "#7fe08a"), ("LIGHT", "#dfe6ee"), ("RAIN", "#ff6a5e"), ("WIPER", "#dfe6ee"), ("HEAT", "#ff9a3c"), ("FAN", "#7fc8ff"), ("ABS", "#ffd24a"), ("TC", "#ffd24a"), ("PAGE", "#dfe6ee")], .226, .146, .043, .036)
    p.add(key(.0145, "green", "alu", .008), -.084, -.040).text("START", -.084, -.0615, .0044); p.knob(-.028, -.040, "BIAS", 12, .0120, "blueano", 45, .0036); p.toggle(.026, -.036, "MASTER", True, "red", "green", .0034); pull(p, .084, -.038, h=.0044)
    for q in (x - .212, x + .196): c.add(put(vent(.030), m.on(q, .22, .004)))
    F = m.on(.44, .48, .0006); c.flat("text", "SRL CUP", at(F, 0, 0, 0), .160, .034, col="#f2efe8", b=1)
    t = tunnel(c, -.095, .115, y, dash + .10, z + .30, .440, .235); T = Panel(c, frame((.010, t(z - .12) + .0010, z - .12), (0, 1, .10), (0, 0, -1))); T.add(plate(.120, .100, .003, "dark", .012), 0, 0, .003); T = Panel(c, at(T.F, 0, 0, .003)); T.knob(-.026, .010, "BRAKE", 12, .0170, "redano", 20, .0048).toggle(.030, .012, "FAN", False, None, "off", .0036)
    for s in (1, -1): doorcard(c, s, hw - .012, y, belt, dash + .01, z + .32, z - .02)
    bottle(c, (.36, y + .09, dash + .16), .05, .28); brow(c, hw); return c


def shadow():
    """Nineteen eighty-something: a flat sheet of metal with round instruments, a row of levers, a stick with a wooden ball on it. Whoever widened the car did not get as far as in here."""
    import shadow as car
    c = Inside(); x, z, y, roof, dash, belt, hw = -.33, .02, .155, 1.135, -.76, .770, .66; c.box = (hw, belt, -.96, z + 1.0); c.eye = eye = np.array([-.33, 1.000, -.075]); c.at = (x, .648, -.455, .33); round_wheel(c, .166, "gum"); H = car.glass(); frame_of(c, H, x, y, dash, belt, hw, z + .36, -1.00, -.12, False)
    m = Dash(x, dash, belt, hw, hood=.106, wide=.185, deep=.26, con=(.060, .165, .34), reach=(.040, .105), low=.215, brow=.044); m.c = c; m.build(c, "flock", "flock"); pillar(c, H, eye, -1.00, -.12, .036); screen(c, (x, belt + .006, dash + .092), eye, .262, .098, "main", 0, .007)
    F = m.on(.060, .46, .001); c.add(put(plate(.326, .138, .004, "alu", .010), at(F, 0, 0, .003))); p = Panel(c, at(F, 0, 0, .003)).screws(.304, .112)
    for i, (t, g, l) in enumerate((("IGNITION", "red", "on"), ("PUMP L", None, "on"), ("PUMP R", None, "on"), ("LAMPS", None, "off"), ("FAN", None, "on"), ("HORN", None, "off"))): p.toggle(-.125 + i * .050, .030, t, l == "on", g, "green" if l == "on" else "off", .0036)
    p.add(key(.0150, "red", "alu", .009), -.118, -.030).text("START", -.118, -.054, .0050, col="#14161c"); p.knob(-.050, -.028, "BIAS", 10, .0120, "dark", 30, .0040, "#14161c").knob(.015, -.028, "WIPER", 6, .0100, "dark", -60, .0036, "#14161c"); p.add(turnpart([(0, 0), (0, .017), (.004, .017), (.012, .012), (.018, .006), (.018, 0)], "red", 24), .118, -.028).text("FIRE", .118, -.054, .0050, col="#a01810"); p.text("NO RADIO. LISTEN TO THE ENGINE", .066, -.050, .0042, w=.070, col="#14161c", tape=1)
    G = m.on(.46, .42, .003); c.add(put(plate(.270, .100, .003, "alu", .008), G)); q = Panel(c, G).screws(.248, .078); q.text("SRL", -.080, .010, .030, .080, col="#14161c", b=1).text("GUEST CAR. BRING IT BACK", -.076, -.026, .0060, w=.105, col="#14161c")
    for i in range(6): q.add(rbox((0, 0, .004), (.014, .026, .008), .002, "black"), .020 + (i % 3) * .036, .020 - (i // 3) * .040).add(rbox((0, .003, .009), (.007, .009, .006), .001, "white"), .020 + (i % 3) * .036, .020 - (i // 3) * .040)
    # Walls beside the feet: what lies behind them is the inside of the boxes, and daylight.
    c.add(both(prism(shape([(-1.12, y + .02), (-1.12, belt - .10), (dash - .02, belt - .012), (dash + .10, belt - .030), (dash + .14, y + .02)], .02), hw - .030, hw - .018, "x", "flock"))); c.add(both(rbox((hw + .06, belt - .040, dash + .10), (.200, .012, .420), .004, "flock")))
    # The tunnel, with a gate of bright steel and the stick.
    c.add(prism(shape([(dash + .02, y), (dash + .05, belt - .20), (z - .30, y + .23), (z + .25, y + .20), (z + .25, y)], .03), -.12, .07, "x", "flock", .006)); T = frame((-.025, y + .262, z - .30), (0, 1, .30), (0, 0, -1)); c.add(put(plate(.085, .100, .004, "steel", .006), T)); [c.add(put(rbox((k * .022, 0, .0006), (.006, .070, .002), .0008, "black"), T)) for k in (-1, 0, 1)]; c.add(put(rbox((0, 0, .0006), (.050, .006, .002), .0008, "black"), T)); c.add(tube([(-.003, y + .255, z - .30), (-.006, y + .335, z - .290), (-.010, y + .405, z - .265)], .0052, "steel", 10)); c.add(ball((-.011, y + .425, z - .258), (.0235, .0235, .0235), "film", 26)); c.flat("text", "1 3 5", frame((-.011, y + .4460, z - .2525), (0, 1, .25), (0, 0, -1)), .016, .005, col="#f2efe8", b=1)
    bottle(c, (.34, y + .09, dash + .16), .05, .28); [c.add(cable([(.20 + i * .012, belt - .13, dash + .05), (.24 + i * .01, belt - .26, dash + .10), (.26 + i * .012, y + .05, dash + .04)], .0032, ("black", "red", "yellow", "black")[i])) for i in range(4)]
    brow(c, hw); door(c, x, z, y, dash, belt, hw, "sheet"); return c


def vent(r=.034):
    m = turnpart([(-.02, r * .80), (-.02, r * 1.06), (.004, r * 1.06), (.006, r), (.002, r * .84)], "plastic", 32) + turnpart([(-.024, 0), (-.024, r * .80), (-.020, r * .80), (-.020, 0)], "black", 32)
    for k in (-.5, 0, .5): m += rbox((0, k * r, -.006), (2 * r * np.sqrt(1 - k * k) * .80, .0022, .016), .001, "plastic", (-.3, 0, 0))
    return m + rbox((0, 0, -.004), (.004, r * 1.5, .010), .001, "grey")
def door(c, x, z, y, dash, belt, hw, mat="carbon"):
    """The door beside the driver: a carbon skin, a strap to pull it shut, foam behind the elbow."""
    s = 1 if x > 0 else -1; c.add(prism(shape([(dash + .00, y + .08), (dash + .03, belt - .06), (z + .30, belt - .045), (z + .30, y + .08)], .04), *sorted((s * (hw - .020), s * (hw - .012))), "x", mat, .002)); strap(c, (s * (hw - .035), belt - .11, dash + .16), (s * (hw - .035), belt - .12, z + .02)); c.add(rbox((s * (hw - .055), belt - .19, z + .10), (.060, .17, .34), .025, "foam")); P = Panel(c, frame((s * (hw - .024), belt - .20, dash + .20), (-s, 0, 0))); P.add(turnpart([(0, 0), (0, .020), (.006, .020), (.010, .016), (.010, 0)], "redano", 24)).text("PULL", 0, .030, .0060, col="#ff8070")


def rubber_keys(m, x, v, cols, rows, labels, w=.215, h=.150, dx=.041, dy=.030):
    """The field of soft keys that all of them have by now, let into the console: a frame, a dark plate, keys that glow."""
    F = m.on(x, v, .001); c = m.c; c.add(put(plate(w + .014, h + .014, .006, "dark", .017), at(F, 0, 0, .002))); c.add(put(plate(w, h, .006, "black", .013), at(F, 0, 0, .0042))); p = Panel(c, at(F, 0, 0, .0042)); keypad(p, 0, h / 2 - .014 - rows * dy / 2, cols, rows, dx, dy, labels, dx * .84, dy * .78); return p
def pull(p, x, y, t="FIRE", h=.0046, col="#ff8070"): p.add(turnpart([(0, 0), (0, .017), (.004, .017), (.012, .012), (.018, .006), (.018, 0)], "red", 24), x, y).text(t, x, y - .0260, h, col=col)


def frame_of(c, H, x, y, dash, belt, hw, hz, za, zb, bars=True, r=.0140):
    """The cage as it is welded in: legs that lie against the pillars, along the edge of the roof to the hoop behind the seat, a cross in it, bars at the height of the hip."""
    rail = lambda z, k: (lambda q: (q[0] - k, q[1] - k * .55, z + float(np.ravel(H.wrap(z))[0]) * (q[0] / .70) ** 2))(np.ravel(H.rail(z)))
    for s in (1, -1):
        P = [np.array(rail(z, .046)) for z in np.linspace(za, zb, 7)] + [np.array(rail(z, .055)) for z in np.linspace(zb + .15, hz - .02, 3)]; f = P[0]; P = [np.array([hw - .045, y, dash - .02]), np.array([hw - .040, belt - .10, max(f[2] + .05, dash - .20)])] + P; pipe(c, [p * [s, 1, 1] for p in P], r)
        if bars: pipe(c, [(s * (hw - .055), y + .30, dash + .02), (s * (hw - .060), y + .36, (dash + hz) / 2), (s * (hw - .055), y + .42, hz)], .017); pipe(c, [(s * (hw - .055), y + .14, dash + .02), (s * (hw - .060), y + .20, (dash + hz) / 2), (s * (hw - .055), y + .26, hz)], .017)
        gusset(c, np.array(rail(zb, .062)) * [s, 1, 1], (0, -.45, -1), (0, -.1, 1), .06)
    # Behind the doors a panel to the back of the car, and a shelf from there to the window. Over the shoulder you would otherwise look out through the arch of the rear wheel.
    c.add(both(rbox((hw - .008, (y + belt - .034) / 2, hz + .56), (.008, belt - .034 - y, 1.18), .002, "flock"))); c.add(both(rbox((hw + .066, belt - .038, hz + .25), (.156, .008, 1.00), .002, "flock")))
    a = np.array(rail(hz - .02, .055)); pipe(c, [(-hw + .03, y, hz), (-hw + .03, belt, hz), a * [-1, 1, 0] + [0, 0, hz], (-a[0] + .10, a[1] + .030, hz), (a[0] - .10, a[1] + .030, hz), a * [1, 1, 0] + [0, 0, hz], (hw - .03, belt, hz), (hw - .03, y, hz)], r + .002); wrap(c, np.array(rail(hz - .32, .055)) * [np.sign(x), 1, 1], np.array(rail(hz - .08, .055)) * [np.sign(x), 1, 1])


def gt():
    """One piece of dark flock from door to door over one piece of carbon. The hood over the display grows out of it, and so does the console, whose keys look at the driver."""
    import gt as car
    c = Inside(); x, z, y, roof, dash, belt, hw = -.33, .52, .155, 1.200, -.17, .850, .70; c.box = (hw, belt, dash - .60, z + 1.0); c.eye = eye = np.array([-.33, 1.070, .425]); c.at = (x, .762, .045, .30); gt_wheel(c); H = car.glass(); frame_of(c, H, x, y, dash, belt, hw, z + .36, -.46, .20, False)
    m = Dash(x, dash, belt, hw, hood=.094, wide=.152, con=(.045, .112, .46), brow=.052); m.c = c; m.build(c); pillar(c, H, eye, -.50, .22); screen(c, (x, belt - .010, dash + .102), eye, .188, .094, "main", 12, .007)
    p = rubber_keys(m, .045, .44, 5, 3, [("IGN", "#ffd24a"), ("PUMP", "#7fe08a"), ("LIGHT", "#dfe6ee"), ("RAIN", "#ff6a5e"), ("WIPER", "#dfe6ee"), ("RADIO", "#7fe08a"), ("HEAT", "#ff9a3c"), ("FAN", "#7fc8ff"), ("AIR", "#7fc8ff"), ("ALT", "#ffd24a"), ("ABS", "#ffd24a"), ("TC", "#ffd24a"), ("JACK", "#ff9a3c"), ("DIM", "#dfe6ee"), ("PAGE", "#dfe6ee")])
    p.add(key(.0145, "green", "alu", .008), -.078, -.050).text("START", -.078, -.0690, .0044); p.toggle(-.026, -.046, "MASTER", True, "red", "green", .0032).toggle(.022, -.046, "PUMP 2", False, None, "off", .0032); pull(p, .078, -.044, h=.0044)
    for q in (x - .215, x + .200): c.add(put(vent(.029), m.on(q, .20, .004)))
    F = m.on(.44, .40, .0006); c.flat("text", "SRL GT", at(F, 0, .012, 0), .150, .040, col="#f2efe8", b=1); c.flat("text", "SIMULATED RACING LEAGUE", at(F, 0, -.022, 0), .150, .0105, col="#9aa0ad"); c.add(put(plate(.300, .0030, .0010, "accent", .0010), at(F, 0, -.036, .0006)))
    t = tunnel(c, -.085, .105, y, dash + .10, z + .30, .440, .250); T = Panel(c, frame((.010, t(z - .12) + .0010, z - .12), (0, 1, .10), (0, 0, -1))); T.add(plate(.130, .110, .003, "dark", .012), 0, 0, .003); T = Panel(c, at(T.F, 0, 0, .003)); T.knob(-.030, .012, "BRAKE", 12, .0170, "gold", 20, .0048).toggle(.030, .014, "FOG", False, None, "off", .0036)
    for s in (1, -1): doorcard(c, s, hw - .012, y, belt, dash + .01, z + .32, z - .02)
    bottle(c, (.36, y + .09, dash + .16), .05, .28); brow(c, hw); return c


def proto():
    """Lying down in a carbon tub that is hardly wider than the shoulders. The wheel carries the display, a board of keys lies under the right hand, and the screen begins where the feet end."""
    import proto as car
    c = Inside(); x, z, y, roof, dash, belt, hw = -.17, .12, .06, 1.000, -.44, .635, .43; c.box = (hw, belt, dash - .60, z + 1.0); c.eye = eye = np.array([-.17, .915, .00]); c.at = (x, .648, -.352, .34); proto_wheel(c); H = car.glass("a")
    m = Dash(x, dash, belt, hw, hood=.022, wide=.190, deep=.70, con=(.215, .100, .62), reach=(.050, .125), low=.170, lean=.030, brow=.012, lip=.026); m.c = c; m.build(c, "flock", "carbon"); pillar(c, H, eye, -1.06, -.26, .036, .055, inset=.024)
    p = rubber_keys(m, .215, .46, 4, 3, [("IGN", "#ffd24a"), ("PUMP", "#7fe08a"), ("LIGHT", "#dfe6ee"), ("RAIN", "#ff6a5e"), ("HYB", "#ff7fc4"), ("WIPER", "#dfe6ee"), ("FAN", "#7fc8ff"), ("HEAT", "#ff9a3c"), ("DOORS", "#ff9a3c"), ("RADAR", "#7fe08a"), ("DIM", "#dfe6ee"), ("PAGE", "#dfe6ee")], .176, .142, .040, .027)
    p.add(key(.0120, "green", "alu", .007), -.062, -.042).text("START", -.062, -.0605, .0040); p.toggle(-.022, -.036, "MASTER", True, "red", "green", .0030).toggle(.018, -.036, "FOG", False, None, "off", .0030); pull(p, .062, -.038, h=.0040)
    # The walls of the tub: they come up beside the arms, with a cushion on the edge and a line of light in the second colour.
    for s in (1, -1):
        doorcard(c, s, hw + .010, y, belt + .040, dash - .02, z + .34, z - .10); rail = lambda q, k: (lambda r: np.array([s * (r[0] - k), r[1] - k * .55, q + float(np.ravel(H.wrap(q))[0]) * (r[0] / .70) ** 2]))(np.ravel(H.rail(q))); pipe(c, [(s * (hw - .03), y + .05, dash - .04), (s * (hw + .010), belt + .02, dash - .06)] + [rail(q, .048) for q in np.linspace(-.84, -.20, 6)] + [rail(q, .045) for q in (.05, .30)], .0130, "cage", .05)
        c.add(put(vent(.022), m.on(s * .365, .22, .003))) if s < 0 else None
    c.flat("text", "SRL PROTOTYPE", m.on(x, .60, .0008), .120, .013, col="#9aa0ad", b=1)
    wrap(c, rail(-.05, .045) * [-1, 1, 1], rail(.28, .045) * [-1, 1, 1], .022, 3); tunnel(c, .050, .160, y, dash + .06, z + .34, .34, .20); bottle(c, (.30, y + .07, dash + .20), .045, .26); [c.add(cable([(.30 + i * .010, belt - .16, dash + .02), (.32 + i * .008, belt - .24, dash + .08), (.33, y + .10, dash + .04)], .003, ("black", "orange", "black")[i])) for i in range(3)]
    brow(c, hw * 1.6); return c


def yoke(c):
    """Not a wheel any more: two grips on a blade, as in an aeroplane that hasn't been built. The big key in the middle wakes the fans."""
    for s in (1, -1): handle(c, s, .066, -.076, .152, "suede", .007); c.add(rbox((s * .150, .070, -.010), (.020, .010, .030), .003, "redano"), "turn")
    c.add(prism(shape([(-.150, .040), (-.112, .034), (-.070, .062), (.070, .062), (.112, .034), (.150, .040), (.150, -.028), (.104, -.040), (.060, -.078), (-.060, -.078), (-.104, -.040), (-.150, -.028)], .012), -.014, .0040, "z", "carbon", .0028), "turn"); p = Panel(c, frame((0, 0, .0040)), "turn"); p.add(prism(shape([(-.050, -.017), (.050, -.017), (.050, .017), (-.050, .017)], .006), 0, .0026, "z", "dark", .0010), 0, .026).text("ZENITH", 0, .030, .0105, col="#bff6ff", z=.0030, b=1).text("NO RULES APPLY", 0, .016, .0040, col="#8fa3ad", z=.0030)
    for x, y, t, m in [(-.110, .018, "RADIO", "green"), (.110, .018, "PIT", "orange"), (-.112, -.012, "DRINK", "cyan"), (.112, -.012, "ACK", "white"), (-.082, .040, "-", "blue"), (.082, .040, "+", "blue")]: p.key(x, y, t, m, .0060, h=.0029)
    p.add(turnpart([(0, 0), (0, .0190), (.003, .0190), (.0036, .0170), (.0036, 0)], "dark", 40), 0, -.040).add(turnpart([(.0030, 0), (.0030, .0150), (.0058, .0142), (.0070, .0110), (.0072, 0)], "beam", 40), 0, -.040).text("FANS", 0, -.040, .0074, col="#0a1216", z=.0076, b=1); p.knob(-.050, -.036, "TORQUE", 12, .0095, "blueano", 40).knob(.050, -.036, "BRAKE", 12, .0095, "redano", -40)
    for x, y in ((-.066, .054), (.066, .054), (-.052, -.070), (.052, -.070)): p.add(screw(.0026), x, y)
    c.add(rbox((0, .0585, .0050), (.110, .0032, .0016), .0008, "accent"), "turn"); paddles(c, .074, .006, w=.058, h=.056); column(c, .024); c.grip = (.153, -.004)


def zenith():
    """A seat under a black glass canopy. In front a screen as wide as the shoulders, on both sides levers whose purpose you find out by pulling them. One of them you shouldn't."""
    c = Inside(); x, z, y, roof, dash, belt, hw = 0., .10, .08, 1.040, -.46, .640, .295; c.box = (hw + .04, belt, dash - .40, z + .9); c.eye = eye = np.array([0, .925, .015]); c.at = (x, .640, -.340, .34); yoke(c)
    # The dash hangs in one curve from sill to sill.
    c.add(prism(shape([(dash - .34, belt - .03), (dash - .06, belt + .020), (dash + .02, belt + .004), (dash + .035, belt - .05), (dash - .05, belt - .17), (dash - .34, belt - .20)], .028), -hw, hw, "x", "carbon", .010)); c.add(tube([(-hw + .02, belt + .000, dash + .034), (hw - .02, belt + .000, dash + .034)], .0024, "glow", 6, 2, False))
    F = screen(c, (0, belt + .062, dash + .020), eye, .300, .090, "main", 16, .009, "carbon"); c.add(put(rbox((0, -.066, -.012), (.050, .050, .020), .006, "dark"), F))
    for s in (1, -1):
        # Side walls with a lit seam, a rail to hold on to, and round vents.
        c.add(prism(shape([(dash + .02, y + .10), (dash + .02, belt - .01), (z + .30, belt + .020), (z + .42, y + .10)], .05), *sorted((s * (hw + .012), s * (hw + .004))), "x", "carbon", .002)); c.add(tube([(s * (hw + .002), belt - .085, dash + .06), (s * (hw + .002), belt - .075, z + .24)], .0022, "glow", 6, 2, False)); pipe(c, [(s * (hw - .010), belt + .020, dash - .02), (s * (hw - .004), belt + .045, dash + .16), (s * (hw + .010), belt + .060, z + .22)], .010, "accent", .05)
        c.add(put(vent(.022), frame((s * .238, belt + .018, dash + .040), (-s * .45, .25, 1)))); c.add(both(rbox((.235, y + .30, z - .16), (.075, .040, .56), .014, "suede2")) if s > 0 else rbox((0, y + .02, dash - .1), (.02, .01, .02), .002, "carbon"))
    # The hoop where the two panes of the canopy meet.
    c.add(tube([(-.325, .700, -.355), (-.315, .800, -.340), (-.255, .945, -.315), (-.140, 1.022, -.300), (0, 1.044, -.296), (.140, 1.022, -.300), (.255, .945, -.315), (.315, .800, -.340), (.325, .700, -.355)], .0065, "accent", 12, 60)); c.add(rbox((0, 1.026, -.286), (.110, .020, .018), .005, "plastic")); c.flat("led", "rev7/16", frame((0, 1.026, -.2765)), .020, .0050)
    # Left: a quadrant of levers. Right: switches under flaps, and the handle.
    G = frame((-.236, y + .330, -.080), (0, 1, .10), (0, 0, -1)); c.add(put(plate(.070, .200, .004, "dark", .010), G)); q = Panel(c, G)
    for i, (t, m, a) in enumerate((("FAN L", "blueano", .30), ("FAN R", "blueano", .30), ("TURBINE", "gold", .55))): yy = .064 - i * .056; q.add(turnpart([(0, 0), (0, .0048), (.060, .0036), (.060, 0)], "steel", 12).rotate([-np.degrees(a), 0, 0]), -.010, yy).add(ball((0, .060 * np.sin(a), .064 * np.cos(a)), (.011, .011, .011), m, 18), -.010, yy).text(t, .020, yy, .0042)
    H = frame((.236, y + .330, -.080), (0, 1, .10), (0, 0, -1)); c.add(put(plate(.070, .200, .004, "dark", .010), H)); r = Panel(c, H); r.toggle(-.014, .070, "IGNITE", True, "red", "green", .0036).toggle(.016, .070, "CANOPY", False, "yellow", "off", .0036).toggle(-.014, .024, "LAMPS", True, None, "green", .0036).toggle(.016, .024, "DE-ICE", False, None, "off", .0036)
    r.add(move(tube([(-.020, 0, 0), (-.020, 0, .020), (0, 0, .030), (.020, 0, .020), (.020, 0, 0)], .0044, "yellow", 10, 24)), 0, -.040).text("DON'T", 0, -.062, .0066, col="#ff5a48", b=1)
    c.add([hose([(s * .16, belt - .10, dash + .02), (s * .20, belt - .22, dash + .10), (s * .23, y + .08, dash + .06)], .010, "rubber") for s in (1,)][0]); [c.add(cable([(-.15 - i * .012, belt - .10, dash + .02), (-.18 - i * .008, belt - .22, dash + .09), (-.21, y + .08, dash + .05)], .0032, ("glow", "orange", "black")[i])) for i in range(3)]
    for s in (1, -1): c.add(rbox((s * .075, y + .13, dash - .16), (.070, .100, .010), .004, "alu", (-.35, 0, 0))); c.add(put(plate(.060, .088, .003, "rubber", .008), frame((s * .075, y + .132, dash - .152), (0, .35, 1))))
    brow(c, .62); return c


def tub_(c, y, z, w, eye, front, name):
    """The tub of a single-seater from the inside. One padded edge runs from the nose round both shoulders; below it the carbon curves in to the elbows and holds two small boards of switches; over the knuckles a low hood keeps the sun off."""
    O = np.array([(-.085, -.520), (-.150, -.440), (-.200, -.330), (-w + .010, -.200), (-w, -.060), (-w, .120), (-w, .320)]); L = np.r_[O[::-1], O * [-1, 1]]; L = resample(np.c_[L[:, 0], np.zeros(len(L)), L[:, 1]], 120)[:, [0, 2]]; t = unit(np.gradient(L, axis=0)); out = np.stack([t[:, 1], -t[:, 0]], 1); out *= np.sign((out * (L - [0, .0])).sum(1))[:, None]; side = step(-.42, -.10, L[:, 1]); front_ = step(-.30, -.50, L[:, 1])
    def around(pts, rad, mat, a=0, b=None):
        R = []
        for (px, pz), n, s, f in list(zip(L, out, side, front_))[a:b]: q = ring([(e(s, f) if callable(e) else e) for e in pts], rad, 5); R.append(np.c_[px + n[0] * q[:, 0], y + q[:, 1], z + pz + n[1] * q[:, 0]])
        c.add(hide(R, mat, lambda q: np.c_[(q[:, [0, 2]] - q[0, [0, 2]]) @ unit(q[len(q) // 2, [0, 2]] - q[0, [0, 2]]), q[:, 1]]))
    # The edge: a roll of soft leather, higher beside the shoulders, on a lip of carbon.
    around([lambda s, f: (.020, -.030), lambda s, f: (.020, .004 + .010 * s), lambda s, f: (-.004 - .016 * s, .008 + .014 * s), lambda s, f: (-.022 - .024 * s, -.006), lambda s, f: (-.020 - .022 * s, -.040 - .030 * s), lambda s, f: (.000, -.050 - .030 * s)], [.006, .010, .012, .012, .016, .012], "suede2"); around([lambda s, f: (.030, -.060), lambda s, f: (.030, .000), lambda s, f: (.018, .004), lambda s, f: (.016, -.060)], [.003, .004, .003, .003], "carbon")
    around([lambda s, f: (.016, -.036), lambda s, f: (-.006, -.040), lambda s, f: (-.012, -.110), lambda s, f: (.002, -.190), lambda s, f: (.012, -.330), lambda s, f: (.024, -.330)], [.004, .008, .040, .06, .02, .004], "carbon")
    seam_ = np.stack([L[:, 0] - out[:, 0] * (.012 + .016 * side), y + .0085 + .0145 * side, z + L[:, 1] - out[:, 1] * (.012 + .016 * side)], 1); c.add(tube(seam_[4:-4], .0012, "stitch", 5, 150))
    # The hood over the wheel.
    R = []
    for u in np.linspace(-1, 1, 30): xx = u * .165; lift = .026 * (1 - abs(u) ** 2.6); q = ring([(-.560, -.030), (-.560, -.006 + lift * .3), (-.500, .002 + lift * .8), (-.445 - .03 * abs(u), .004 + lift), (-.436 - .03 * abs(u), -.008 + lift), (-.470, -.030)], [.004, .02, .04, .010, .006, .02], 5); R.append(np.c_[np.full(len(q), xx), y + q[:, 1], z + q[:, 0]])
    c.add(hide(R, "carbon"))
    P = Panel(c, frame((-(w - .004), y - .112, z - .13), (1, .22, .06))); P.add(plate(.150, .062, .004, "dark", .012), 0, 0, .003); P = Panel(c, at(P.F, 0, 0, .003)); P.toggle(-.046, .006, "MASTER", True, "red", "green", .0030).toggle(-.008, .006, "IGN", True, None, "green", .0030); P.add(turnpart([(0, 0), (0, .012), (.004, .012), (.010, .008), (.014, .005), (.014, 0)], "red", 22), .042, .004).text("FIRE", .042, -.016, .0034, col="#ff8070")
    Q = Panel(c, frame((w - .004, y - .112, z - .13), (-1, .22, .06))); Q.add(plate(.130, .058, .004, "dark", .012), 0, 0, .003); Q = Panel(c, at(Q.F, 0, 0, .003)); Q.knob(-.032, .004, "DIFF", 10, .0100, "blueano", 30, .0032).knob(.030, .004, "BIAS", 12, .0100, "gold", -50, .0032)
    if name: c.flat("text", name, frame((0, y + .0305, z - .482), (0, 1, .36)), .11, .014, col="#f2efe8", b=1)
    for s in (1, -1): c.add(cable([(s * .05, y - .30, z - .40), (s * .10, y - .22, z - .36), (s * (w - .02), y - .20, z - .10)], .0035, "black" if s > 0 else "orange"))


def formula():
    c = Inside(); y, z = .645, .10; c.box = (.232, y - .02, z - .62, z + .60); c.eye = eye = np.array([0, .855, .035]); c.at = (0, y - .050, z - .375, .36); formula_wheel(c); tub_(c, y, z, .235, eye, (0, y - .008, z - .555), ""); return c
def volt():
    c = Inside(); y, z = .600, -.035; c.box = (.232, y - .02, z - .62, z + .60); c.eye = eye = np.array([0, .815, -.095]); c.at = (0, y - .050, z - .380, .36); formula_wheel(c, True); tub_(c, y, z, .235, eye, (0, y - .008, z - .555), "SRL VOLT"); return c


def kart():
    """Nothing but a wheel, a stopwatch and two pedals that say what they do."""
    c = Inside(); c.eye = eye = np.array([0, .860, .175]); c.at = (0, .595, -.225, .62); R = .150; a = np.linspace(0, TAU, 73); P = np.stack([np.sin(a), np.cos(a)], 1) * R; c.add(rim(P, .0135, .0150, "suede", 20, 73), "turn"); c.add(rim(np.stack([np.sin(np.linspace(-.09, .09, 6)), np.cos(np.linspace(-.09, .09, 6))], 1) * R, .0139, .0154, "yellow", 20, 6), "turn"); c.add(seam(P[4:-4], -.0132, .004), "turn")
    pl = sg.Point(0, 0).buffer(.044, quad_segs=12)
    for g in (90, 270, 180): t = np.radians(g); d = np.array([np.sin(t), np.cos(t)]); n = np.array([d[1], -d[0]]); pl = pl.union(sg.Polygon([d * .02 + n * .020, d * (R - .004) + n * .0125, d * (R - .004) - n * .0125, d * .02 - n * .020]))
    c.add(prism(shape(pl.buffer(.005).buffer(-.005)), -.008, -.003, "z", "alu", .0012), "turn"); [c.add(move(screw(.0034), (np.cos(k) * .030, np.sin(k) * .030, -.003)), "turn") for k in np.radians((30, 90, 150, 270))]
    F = frame((0, .046, .006)); w, h = .074, .037; c.add(put(prism(shape([(-w / 2 - .009, -h / 2 - .013), (w / 2 + .009, -h / 2 - .013), (w / 2 + .009, h / 2 + .013), (-w / 2 - .009, h / 2 + .013)], .009), -.010, .0040, "z", "plastic", .003) - prism(sg.box(-w / 2, -h / 2, w / 2, h / 2), .0022, .01, "z", "gloss"), F), "turn"); c.flat("screen", "main", at(F, 0, 0, .0026), w, h, "turn")
    for i in range(10): c.flat("led", f"rev{i}/10", at(F, (i - 4.5) * w / 10, h / 2 + .0075, .0044), .0050, .0040, "turn")
    p = Panel(c, at(F, 0, 0, .004), "turn"); [p.add(key(.0038, "yellow", "dark", .003), x, -h / 2 - .0062) for x in (-.020, 0, .020)]; column(c); c.grip = (R, 0.0)
    for s, t, m in ((-1, "STOP", "#ffffff"), (1, "GO", "#ffffff")): c.flat("text", t, frame((s * .165, .205, -.6235), (0, .22, 1)), .056, .022, col=m, b=1)
    c.add(put(plate(.020, .012, .001, "plastic", .002), frame((0, .47, -.40), (0, .3, 1)))); G = frame((0, .455, -.4865), (0, .52, 1)); c.flat("text", "NO BUMPING", at(G, 0, .010, 0), .150, .020, col="#ffffff", b=1); c.flat("text", "YES, THAT MEANS YOU", at(G, 0, -.012, 0), .150, .012, col="#ffffff"); return c


def helmet():
    """A full-face helmet from the inside, the eyes at the origin: shell, lining, seal, pads, breath guard, microphone, and the two projectors that stand where others have only a visor. "turn" is the frame of the visor, on its hinges."""
    c = Inside(); c.eye = np.zeros(3); C, R = np.array([0, .014, .046]), np.array([.100, .118, .147]); rad = np.radians; hinge = np.array([0, .006, .030])
    def ray(az, el): return np.stack([np.sin(az) * np.cos(el), np.sin(el), -np.cos(az) * np.cos(el)], -1)
    def reach(d, more=0.):
        """How far it is from the eye to the lining, or to a layer behind it."""
        r = R + more; q, o = d / r, -C / r; a, b, k = (q * q).sum(-1), (q * o).sum(-1), (o * o).sum() - 1; return (-b + np.sqrt(b * b - a * k)) / a
    def on(az, el, more=0.): d = ray(np.asarray(az, float), np.asarray(el, float)); return d * reach(d, more)[..., None]
    WIDE = 55.; end = lambda az, g: np.maximum(0, 1 - (np.minimum(np.abs(az), WIDE + g) / (WIDE + g)) ** 2.3) ** (1 / 2.3); up = lambda az, g=0.: 1 + (21.5 + g) * end(az, g); lo = lambda az, g=0.: 1 - (25.5 + g * 1.1) * end(az, g)
    def rim_(grow=0., n=132):
        """The edge of the opening as seen from the eyes, closed, from the middle of the top. A real one goes further round the sides than any screen shows, so this one is narrower: you see its corners."""
        t = np.linspace(0, np.pi / 2, n // 4 + 1); az = (WIDE + grow) * np.sin(t) ** (2 / 2.3); r = np.r_[np.c_[az, up(az, grow)], np.c_[az, lo(az, grow)][-2::-1]]; l = np.c_[-r[:, 0], r[:, 1]][-2:0:-1]; q = np.r_[r, l]; return rad(q[:, 0]), rad(q[:, 1])
    def cone(grow=0., far=.34, m=10):
        """Everything one sees through the opening, as a solid to cut with."""
        az, el = rim_(grow); n = len(az); V, F = [np.zeros((1, 3))], []; k = np.linspace(1, 0, m + 1)[:-1]
        for q in k: V.append(ray(az * q, rad(1) + (el - rad(1)) * q) * far)
        V.append(ray(np.zeros(1), np.full(1, rad(1))) * far); i = np.arange(n); j = (i + 1) % n; F.append(np.stack([np.zeros(n, int), 1 + i, 1 + j], 1))
        for a in range(m - 1): u, w = 1 + a * n, 1 + (a + 1) * n; F += [np.stack([u + i, w + i, u + j], 1), np.stack([u + j, w + i, w + j], 1)]
        F.append(np.stack([1 + (m - 1) * n + i, np.full(n, 1 + m * n), 1 + (m - 1) * n + j], 1)); V = np.concatenate(V); return solid(V, np.zeros_like(V), np.concatenate(F), "black", False)
    def egg(more, mat): return ball(C, R + more, mat, 56)
    neck = lambda y: rbox((0, y - .2, .06), (.6, .4, .6), .001)
    c.add(egg(.034, "carbon") - egg(.022, "carbon") - cone(0.) - neck(-.082)); c.add(egg(.022, "foam") - egg(.009, "foam") - cone(1.4) - neck(-.078)); c.add(egg(.010, "flock") - egg(0., "flock") - cone(3.0) - neck(-.076))
    # The rubber on the edge, and a line of colour where the shell ends.
    def along(grow, more, prof, mat, g="fix"): az, el = rim_(grow, 128); p = on(np.r_[az, az[:2]], np.r_[el, el[:2]], more); c.add(sweep(prof, p, mat), g)
    along(-.3, .028, circle(.0056, 14, .0042), "gum"); along(.75, .0212, circle(.0008, 8), "accent"); along(2.4, .0072, circle(.0026, 12), "suede2")
    def cushion(a, h, mat, sew=True, n=19, deep=.006, bulge=4., round_=.0):
        """A pad on the lining, thick in the middle and sewn down at the edge. a: from and to sideways in degrees, and how far from the edge of the opening it begins and ends, upwards or downwards."""
        a0, a1, e0, e1 = a; lift = lambda az: (up(np.clip(np.degrees(az), -47, 47)) if e0 > 0 else lo(np.clip(np.degrees(az), -47, 47))); u = np.linspace(-1, 1, n); U, W = np.meshgrid(u, u, indexing="ij"); k = np.minimum(1, (U ** 2 + W ** 2)) * round_; X, Y = U * (1 - k * .16 * W ** 2), W * (1 - k * .16 * U ** 2); az, el = rad((a0 + a1) / 2 + (a1 - a0) / 2 * X), rad((e0 + e1) / 2 + (e1 - e0) / 2 * Y); el = el + rad(lift(az)); d = ray(az, el); l = reach(d); t = (1 - np.abs(U) ** bulge) ** .5 * (1 - np.abs(W) ** bulge) ** .5
        top, low = d * (l - .0006 - h * t)[..., None], d * (l + deep)[..., None]; V = np.concatenate([top.reshape(-1, 3), low.reshape(-1, 3)]); i = np.arange(n * n).reshape(n, n); q = lambda i, o: [np.stack([i[:-1, :-1] + o, i[1:, :-1] + o, i[:-1, 1:] + o], -1).reshape(-1, 3), np.stack([i[1:, :-1] + o, i[1:, 1:] + o, i[:-1, 1:] + o], -1).reshape(-1, 3)]; F = q(i, 0) + [f[:, ::-1] for f in q(i, n * n)]
        e = np.r_[i[0, :-1], i[:-1, -1], i[-1, :0:-1], i[:0:-1, 0]]; f = np.roll(e, -1); F += [np.stack([e, f, e + n * n], 1), np.stack([f, f + n * n, e + n * n], 1)]; c.add(solid(V, np.zeros_like(V), np.concatenate(F), mat, False))
        if sew:
            for s in (.80, .84): z = .9 * s; w = np.r_[np.c_[np.linspace(-z, z, 20), np.full(20, -s)], np.c_[np.full(18, s), np.linspace(-z, z, 18)], np.c_[np.linspace(z, -z, 20), np.full(20, s)], np.c_[np.full(18, -s), np.linspace(z, -z, 18)]]; az, el = rad((a0 + a1) / 2 + (a1 - a0) / 2 * w[:, 0]), rad((e0 + e1) / 2 + (e1 - e0) / 2 * w[:, 1]); el = el + rad(lift(az)); d = ray(az, el); t = (1 - np.abs(w[:, 0]) ** bulge) ** .5 * (1 - np.abs(w[:, 1]) ** bulge) ** .5; p = d * (reach(d) - .0009 - h * t)[:, None]; c.add(tube(np.r_[p, p[:1]], .00042, "stitch", 4, 96)) if s == .80 else None
    cushion((-27, 27, 3.2, 21), .011, "suede2"); [cushion((*sorted((s * 29, s * 62)), 3.4, 25), .010, "suede2") for s in (1, -1)]; [cushion((*sorted((s * 25, s * 66)), -46, -2.6), .021, "suede", bulge=3.) for s in (1, -1)]; [cushion((*sorted((s * 67, s * 104)), -44, 2), .022, "suede", bulge=3.) for s in (1, -1)]; cushion((-23, 23, -40, -9), .006, "foam", False)
    # Air holes over the brow.
    for x in range(-3, 4):
        if x: d = ray(rad(x * 6.2), rad(up(x * 6.2) + 14.)); p = d * (reach(d) - .0110); c.add(put(turnpart([(-.002, .0014), (-.002, .0027), (.0004, .0027), (.0004, .0014)], "dark", 18), frame(p, -d)))
    e = rad(up(0.) + 5.7); F = frame(ray(0., e) * (reach(ray(0., e)) - .0112), -ray(0., e)); c.flat("text", "SRL 21", F, .021, .0044, col="#fcf551", b=1)
    # The guard over the nose: rubber, two humps and a hollow between them.
    n = 41; a = np.linspace(-34, 34, n); top = -24.6 - 6.2 * np.exp(-(a / 6.5) ** 2) - 9 * np.maximum(0, np.abs(a) / 34 - .42) ** 1.4; far = .071 + .010 * np.cos(rad(a * 1.6)); V = []
    for k, (th, dn) in enumerate(((0, 0), (.0022, 0), (.0030, -26), (0, -26))): V.append(ray(rad(a), rad(top + dn)) * (far + th + (.006 if dn else 0))[:, None])
    V = np.stack(V, 1).reshape(-1, 3); i = np.arange(n * 4).reshape(n, 4); F_ = []
    for j in range(4): q = (j + 1) % 4; F_ += [np.stack([i[:-1, j], i[1:, j], i[:-1, q]], 1), np.stack([i[:-1, q], i[1:, j], i[1:, q]], 1)]
    F_ += [[[i[0, 0], i[0, 1], i[0, 2]], [i[0, 0], i[0, 2], i[0, 3]]], [[i[-1, 0], i[-1, 2], i[-1, 1]], [i[-1, 0], i[-1, 3], i[-1, 2]]]]; c.add(solid(V, np.zeros_like(V), np.concatenate(F_), "gum", False)); c.add(tube(ray(rad(a), rad(top)) * (far + .0011)[:, None], .0018, "gum", 7, 60))
    for k in range(-2, 3): g = ray(rad(k * 9. + np.zeros(6)), rad(np.linspace(-33, -45, 6))) * (.0785 + .010 * np.cos(rad(k * 14.4)))[None, None]; c.add(tube(g, .0011, "black", 6, 12))
    # The microphone on its bent arm, from the left cheek to the mouth.
    m = [ray(rad(x), rad(y)) * z for x, y, z in ((-66, -30, .080), (-50, -27, .072), (-36, -28.5, .066), (-25, -31, .062))]; c.add(hose(m, .0017, "black", .0022)); c.add(ball(m[-1], (.0066, .0052, .0052), "foam", 26)); c.add(ball(m[0], .0052, "plastic", 18))
    # Two projectors under the brow, a flat cable between them.
    for s in (1, -1):
        d = ray(rad(s * 31.), rad(up(31.) + 1.1)); P = frame(d * .0800, unit(np.array([-s * .46, -.24, -1.]))); P[:3, :3] *= .62; c.add(put(prism(shape([(-.0085, -.0056), (.0085, -.0056), (.0085, .0056), (-.0085, .0056)], .0022), -.0125, .0060, "z", "plastic", .0011), P)); [c.add(put(rbox((0, .0052, -.0100 + k * .0026), (.0150, .0016, .0011), .0004, "dark"), P)) for k in range(5)]
        c.add(put(turnpart([(.0040, 0), (.0040, .0050), (.0098, .0050), (.0098, .0039), (.0072, .0034), (.0072, 0)], "dark", 30), P)); c.add(put(turnpart([(.0071, 0), (.0071, .0034), (.0077, .0031), (.0090, 0)], "beam", 26), P)); c.add(put(turnpart([(0, 0), (0, .0010), (.0010, .0010), (.0010, 0)], "beam", 12), at(turned(P, 0), -s * .0052, .0036, -.0128)))
        c.add(put(plate(.0050, .0012, .0006, "gold", .0003), at(P, 0, -.0036, -.0122)))
    a = np.linspace(-29, 29, 34); p = ray(rad(a), rad(up(a) + 1.9)); c.add(sweep([(-.0014, -.0002), (.0014, -.0002), (.0014, .0002), (-.0014, .0002)], p * (reach(p, .010) - .0025)[:, None], "film"))
    # Straps that let others lift your helmet off. Everybody hopes they stay where they are.
    for s in (1, -1):
        P = [ray(rad(s * x), rad(y)) * z for x, y, z in ((44, -34, .0735), (43, -28, .0700), (42, -23.6, .0688), (41, -22.6, .0712), (40.5, -24, .0745))]; c.add(sweep([(-.0034, -.0004), (.0034, -.0004), (.0034, .0004), (-.0034, .0004)], resample(P, 22), "webred"))
    d = ray(rad(42.6), rad(-26.4)); c.flat("text", "PULL", frame(d * .0685, -d, (-.12, 1, 0)), .0060, .0022, col="#ffffff"); d = ray(rad(-42.6), rad(-26.4)); c.flat("text", "PULL", frame(d * .0685, -d, (.12, 1, 0)), .0060, .0022, col="#ffffff")
    c.flat("text", "SIZE M   1420 g   NOT A TOY", frame(on(rad(0), rad(up(0.) + 11.2), -.0126), -ray(0., rad(up(0.) + 11.2))), .022, .0019, col="#8d9098")
    # The frame of the visor, seen from behind, turning on its hinges.
    c.at = (*hinge, 0); az, el = rim_(4.4, 128); p = on(np.r_[az, az[:2]], np.r_[el, el[:2]], .0405) - hinge; c.add(sweep([(-.0042, -.0011), (.0042, -.0011), (.0042, .0011), (-.0042, .0011)], p, "black"), "turn"); q = on(rad(-31.), rad(-25.4), .0415) - hinge; c.add(rbox(q, (.018, .007, .006), .0022, "yellow", (0, rad(31), 0)), "turn")
    for s in (1, -1): c.add(lathe([(.106 * s, 0), (.106 * s, .015), (.112 * s, .015), (.112 * s, 0)], "dark", 30, "x"), "turn")
    c.more = dict(shell=[*C.tolist(), *(R + .0405).tolist()], edge=[[round(float(np.degrees(x)), 2), round(float(np.degrees(y)), 2)] for x, y in zip(*rim_(4.4, 96))])
    c.eyes = [np.array(e) for e in ((0, 0, 0), (.02, .004, 0), (-.02, .004, 0), (0, .02, .004), (0, -.02, .004), (0, -.06, -.004), (.02, -.09, 0), (-.02, -.09, 0), (0, -.14, -.01), (0, -.22, -.02), (0, -.34, -.04))]; return c


SHELL = None
def shell_of(name):
    """The bodywork without glass and without the simple cabin that belongs to it."""
    global SHELL
    if name == "helmet": SHELL = np.zeros((0, 3, 3)); return SHELL
    here = os.getcwd(); os.chdir(HERE); from build import assemble; _, B, _, _ = assemble(name.replace("-", "_")); os.chdir(here); SHELL = np.concatenate([p for (mat, part), (p, _) in B.items() if part not in (5, 6) and mat not in ("glass", "lens", "drop", "farglass")]); return SHELL


CARS_ = {"stock": stock, "cup": cup, "gt": gt, "proto": proto, "formula": formula, "formula-oval": formula, "volt": volt, "kart": kart, "shadow": shadow, "zenith": zenith, "helmet": helmet}


def tris_of(c):
    """{group: (points, normals, material index)} with one list of materials for both."""
    names, out = [], {}
    for g, L in c.solids.items():
        P, N, m = [], [], []
        for s in L:
            for mat, (p, n) in tris(s, 40).items():
                if mat not in names: names.append(mat)
                P.append(p); N.append(n); m.append(np.full(len(p), names.index(mat)))
        out[g] = (np.concatenate(P), np.concatenate(N), np.concatenate(m))
    return names, out


def seen(G, off, eyes):
    """Leaves out whatever none of these eyes can see: the outside, and what lies inside something else."""
    from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
    T = np.concatenate([G["fix"][0], G["turn"][0] + off]); sc = rs.EmbreeScene(); TriangleMesh(sc, T.astype(np.float32)); ok = np.zeros(len(T), bool)
    for w in ((.34, .33, .33), (.8, .1, .1), (.1, .8, .1), (.1, .1, .8), (.48, .48, .04), (.04, .48, .48), (.48, .04, .48)):
        p = np.einsum("j,ijk->ik", w, T)
        for e in eyes: d = p - e; l = np.linalg.norm(d, axis=1); r = sc.run(np.broadcast_to(e, d.shape).astype(np.float32).copy(), (d / l[:, None]).astype(np.float32), query="INTERSECT", output=True); ok |= (r["primID"] == np.arange(len(T))) | (np.abs(r["tfar"] - l) < 2e-4)
    n = len(G["fix"][0]); return {"fix": tuple(a[ok[:n]] for a in G["fix"]), "turn": tuple(a[ok[n:]] for a in G["turn"])}


def weld(P, N, m):
    P = np.round(P.reshape(-1, 3) / 1e-4).astype(np.int64); N = N.reshape(-1, 3); q = np.round(N * 50).astype(np.int64); m = np.repeat(m, 3); _, first, inv = np.unique(np.c_[P, q, m], axis=0, return_index=True, return_inverse=True); I = inv.reshape(-1, 3); s = np.zeros((len(first), 3)); np.add.at(s, inv.ravel(), N); V = P[first] * 1e-4
    ok = (I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2]); ok &= np.linalg.norm(np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]), axis=1) > 1e-10; return V, unit(s), m[first], I[ok]
def octa(N):
    o = N / np.maximum(np.abs(N).sum(1, keepdims=True), 1e-9); neg = o[:, 2] < 0; xy = o[:, :2].copy(); xy[neg] = (1 - np.abs(o[neg][:, [1, 0]])) * np.where(o[neg][:, :2] >= 0, 1, -1); return xy
def open_sky(V, N, occ, own, rays=160):
    """How much of the sky each point sees through the windows, plus what the lit parts around it throw back once."""
    from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
    sc = rs.EmbreeScene(); TriangleMesh(sc, occ.astype(np.float32)); u = (np.arange(rays) + .5) / rays; ph = np.arange(rays) * 2.399963; z = np.sqrt(1 - u * .985); rad = np.sqrt(1 - z * z); D = np.stack([rad * np.cos(ph), rad * np.sin(ph), z], 1); a = np.where(np.abs(N[:, :1]) < .8, [[1., 0, 0]], [[0, 1., 0]]); t = unit(np.cross(a, N)); b = np.cross(N, t); O = (V + N * .0012).astype(np.float32); sky = np.zeros(len(V)); hits = []
    for d in D: w = (t * d[0] + b * d[1] + N * d[2]).astype(np.float32); h = sc.run(O.copy(), w, query="INTERSECT"); free = h < 0; sky += np.where(free, np.clip(.35 + .65 * (w[:, 1] + .35), .15, 1), 0); hits.append(h.astype(np.int32))
    sky /= rays; face = np.full(len(occ), .05); n = len(own); face[:n] = sky[own].mean(1); back = np.zeros(len(V))
    for h in hits: k = h >= 0; back[k] += face[h[k]]
    return sky + .32 * back / rays


def pack(name, out):
    t0 = time.time(); shell = shell_of(name); c = CARS_[name](); names, G = tris_of(c); full = G; G = seen(G, np.array(c.at[:3]), c.eyes) if hasattr(c, "eyes") else G; t = -c.at[3]; R = np.array([[1, 0, 0], [0, np.cos(t), -np.sin(t)], [0, np.sin(t), np.cos(t)]]); W = {g: weld(*G[g]) for g in ("fix", "turn")}; car = lambda g, V: V @ R.T + c.at[:3] if g == "turn" else V; tr = {g: car(g, W[g][0])[W[g][3]] for g in W}; bag = Bag(); info = []
    for g, (V, N, m, I) in W.items():
        o = "turn" if g == "fix" else "fix"; ao = open_sky(car(g, V), N @ R.T if g == "turn" else N, np.concatenate([tr[g], tr[o], shell] + ([] if full is G else [full["fix"][0], full["turn"][0] + np.array(c.at[:3])])), I); info.append(bag.mesh(g, I, ("p", V, "h", 3, 1e-4), ("n", octa(N), "h", 2, 4e-3), ("m", m, "b", 1, 1), ("ao", np.clip(np.sqrt(ao), 0, 1) * 63, "b", 1, 1)))
    size = bag.save(f"{out}/{name}.bin", at=[round(float(v), 4) for v in c.at], eye=[round(float(v), 4) for v in c.eye], grip=[round(float(v), 4) for v in c.grip], box=[round(float(v), 4) for v in c.box], mats=[list(MATS[n]) for n in names], flats=c.flats, **c.more); print(name, size, "bytes", info, len(c.flats), "flats", round(time.time() - t0, 1), "s")


if __name__ == "__main__" and len(sys.argv) > 2 and not sys.argv[2].endswith(".npz"): pack(sys.argv[1], os.path.abspath(sys.argv[2]))
elif __name__ == "__main__":
    t0 = time.time(); shell_of(sys.argv[1]); c = CARS_[sys.argv[1]](); names, G = tris_of(c); print(sys.argv[1], {g: len(v[0]) for g, v in G.items()}, len(c.flats), "flats", round(time.time() - t0, 1), "s")
    if len(sys.argv) > 2 and sys.argv[2].endswith(".npz"): np.savez(sys.argv[2], names=names, eye=c.eye, at=c.at, grip=c.grip, flats=json.dumps(c.flats), **{f"{g}_{k}": v for g, q in G.items() for k, v in zip("pnm", q)})
