"""What makes a cockpit one thing instead of a box of parts: a dashboard made in one mould, from door to door, with the hood over the display and the console growing out of it; doors with an arm rest; trim along the pillars; a tunnel."""
import numpy as np
from kit import *
import mapbox_earcut as earcut


def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def ring(pts, radii, n=6):
    """A closed outline with round corners that always has the same number of points."""
    P = np.asarray(pts, float); K = len(P); R = np.broadcast_to(np.asarray(radii, float), (K,)); out = []
    for i in range(K):
        a, b = P[i - 1] - P[i], P[(i + 1) % K] - P[i]; la, lb = np.linalg.norm(a), np.linalg.norm(b); da, db = a / la, b / lb; h = np.arccos(np.clip(da @ db, -1, 1)) / 2; t = min(R[i] / max(np.tan(h), 1e-3), 0.47 * min(la, lb)); A, B = P[i] + da * t, P[i] + db * t
        for u in np.linspace(0, 1, n): out.append((1 - u) ** 2 * A + 2 * u * (1 - u) * P[i] + u * u * B)
    return np.array(out)


def hide(rings, mat, flat=None):
    """A solid from closed outlines in space, one after the other: (stations, points, 3). flat: turns the first and the last into 2D for closing them."""
    V = np.asarray(rings, float); n, m, _ = V.shape; i = np.arange(n * m).reshape(n, m); j = np.roll(i, -1, 1); F = [np.stack([i[:-1], j[:-1], i[1:]], -1).reshape(-1, 3), np.stack([j[:-1], j[1:], i[1:]], -1).reshape(-1, 3)]
    for k, turn in ((0, True), (n - 1, False)):
        q = V[k]; a = flat(q) if flat else q[:, [2, 1]]; t = earcut.triangulate_float64(np.ascontiguousarray(a, float), np.array([m], np.uint32)).reshape(-1, 3).astype(int); u, v, w = a[t[:, 0]], a[t[:, 1]], a[t[:, 2]]; cw = (v[:, 0] - u[:, 0]) * (w[:, 1] - u[:, 1]) - (v[:, 1] - u[:, 1]) * (w[:, 0] - u[:, 0]); s = np.sign(np.sum(a[:, 0] * np.roll(a[:, 1], -1) - np.roll(a[:, 0], -1) * a[:, 1])); bad = cw * s < 0; t[bad] = t[bad][:, ::-1]; F.append(k * m + (t[:, ::-1] if turn else t))
    return solid(V.reshape(-1, 3), np.zeros((n * m, 3)), np.concatenate(F), mat, False)


class Dash:
    """One mould from door to door. xd: where the driver sits, D, B: how far back and how high its edge is, hw: half its width. hood: how much it swells over the display, wide: how wide that is.
    con: (middle, half width, turn): the console, whose face comes towards the driver and turns to him; reach: how far, low: how far down it goes."""
    def __init__(self, xd, D, B, hw, hood=0.048, wide=0.175, deep=0.42, con=(0.03, 0.115, 0.42), reach=(0.050, 0.155), low=0.245, lean=0.045, brow=0.030, lip=0.030):
        self.xd, self.D, self.B, self.hw, self.hood, self.wide, self.deep, self.con, self.reach, self.low, self.lean, self.brow, self.lip = xd, D, B, hw, hood, wide, deep, con, reach, low, lean, brow, lip
    def h(self, x): return float(np.exp(-(abs(x - self.xd) / self.wide) ** 4))
    def w(self, x): return 0.0 if self.con is None else float(1 - step(self.con[1], self.con[1] + 0.075, abs(x - self.con[0])))
    def face(self, x):
        """Upper and lower end of the front at this place: (z, y)."""
        D, B, w = self.D, self.B, self.w(x); a, b = np.array([D - 0.004, B - 0.058]), np.array([D - self.lean, B - 0.262]); k = 0.0 if self.con is None else self.con[2] * float(np.clip(x - self.con[0], -self.con[1] - 0.075, self.con[1] + 0.075)) * (1 if self.xd < self.con[0] else -1)
        return a + (np.array([D + self.reach[0] + k, B - 0.052]) - a) * w, b + (np.array([D + self.reach[1] + k, B - self.low]) - b) * w
    def build(self, c, top="flock", front="carbon", seam="stitch"):
        D, B, xs = self.D, self.B, np.linspace(-self.hw + 0.015, self.hw - 0.015, 58); T, F, S = [], [], []
        for x in xs:
            h, w = self.h(x), self.w(x); u, l = self.face(x); e = D + self.lip + self.brow * h + max(0.0, u[0] - D - 0.004) * 0.70; y = B + self.hood * h; end = 0.020 * step(self.hw - 0.10, self.hw - 0.015, abs(x))
            r = ring([(D - self.deep, B - 0.075), (D - self.deep, B - 0.022), (D - 0.13, B + 0.008 + h * self.hood * 0.55), (D - 0.03, y + 0.010 - end), (e, y - 0.004 - end), (e - 0.004, y - 0.030 - end), (e - 0.035, B - 0.052), (D - 0.06, B - 0.070)], [0.004, 0.02, 0.09, 0.05, 0.013, 0.010, 0.010, 0.01]); T.append(np.c_[np.full(len(r), x), r[:, 1], r[:, 0]]); S.append((x, y - 0.018 - end, e + 0.0008))
            r = ring([(D - self.deep, B - 0.078), (min(u[0] - 0.06, D - 0.05), B - 0.056), (u[0], u[1]), (l[0], l[1]), (l[0] - 0.030, l[1] - 0.045), (D - self.deep, B - 0.310)], [0.004, 0.004, 0.010, 0.030, 0.02, 0.02]); F.append(np.c_[np.full(len(r), x), r[:, 1], r[:, 0]])
        c.add(hide(T, top)); c.add(hide(F, front)); c.add(tube(S[1:-1], 0.0016, seam, 5, 120)) if seam else None; return self
    def on(self, x, v=0.5, out=0.0):
        """A frame lying on the front at this place: x to the right, y up along the face, looking at the driver. v: 0 upper edge, 1 lower."""
        from inside import frame
        e = 0.004; u, l = self.face(x); q = u + (l - u) * v; a, b = self.face(x - e), self.face(x + e); tx = np.array([2 * e, 0, ((b[0] + (b[1] - b[0]) * v) - (a[0] + (a[1] - a[0]) * v))[0]]); ty = np.array([0, u[1] - l[1], u[0] - l[0]]); n = unit(np.cross(tx, ty)); return frame(np.array([x, q[1], q[0]]) + n * out, n, ty)


def door(c, s, X, y, B, z0, z1, elbow, mat="carbon", soft="suede2"):
    """A door from the inside: a carbon skin with a rounded upper edge, an arm rest with a cushion, a hollow for the handle. s: which side, X: where it is."""
    zs = np.linspace(z0, z1, 28); R, P = [], []; m = y + (B - y) * 0.60
    for z in zs:
        a = float(np.exp(-(abs(z - elbow) / 0.21) ** 4)); k = 0.6 + 0.4 * step(z0, z0 + 0.10, z); r = ring([(X, B - 0.040), (X - 0.034 * k, B - 0.046), (X - 0.030 * k, B - 0.095), (X - 0.022 * k, m + 0.055), (X - (0.026 + 0.058 * a) * k, m + 0.020), (X - (0.028 + 0.058 * a) * k, m - 0.022), (X - 0.024 * k, m - 0.080), (X - 0.050 * k, y + 0.20), (X - 0.040 * k, y + 0.06), (X, y + 0.06)], [0.004, 0.012, 0.02, 0.03, 0.016, 0.016, 0.03, 0.04, 0.02, 0.004], 5); R.append(np.c_[r[:, 0] * s, r[:, 1], np.full(len(r), z)])
        if a > 0.35: r = ring([(X - (0.018 + 0.058 * a) * k, m + 0.0200), (X - (0.024 + 0.058 * a) * k, m + 0.0290), (X - 0.030 * k, m + 0.0330), (X - 0.026 * k, m + 0.0200)], [0.004, 0.008, 0.006, 0.004], 4); P.append(np.c_[r[:, 0] * s, r[:, 1], np.full(len(r), z)])
    fl = lambda q: q[:, [0, 1]]; c.add(hide(R, mat, fl)); c.add(hide(P, soft, fl)); c.add(tube([(s * (X - 0.035), B - 0.0445, z) for z in np.linspace(z0 + 0.03, z1 - 0.02, 12)], 0.0014, "stitch", 5, 60)); return m


def pillar(c, house, eye, za, zb, w=0.040, deep=0.060, mat="flock", inset=0.030, n=16, sides=(1, -1)):
    """Trim along the pillars of the windscreen. It follows the real edge of the roof and turns its narrow side to the driver's eye, so that it hides as little of the road as it can."""
    for s in sides:
        p = []
        for z in np.linspace(za, zb, n): x, y = np.ravel(house.rail(z)); p.append((s * (x - inset), y - inset * 0.55, z + float(np.ravel(house.wrap(z))[0]) * (x / 0.70) ** 2))
        p = np.array(p); t = unit(np.gradient(p, axis=0)); R = []
        for q, k in zip(p, t): d = q - np.asarray(eye); d = unit(d - k * (d @ k)); e = np.cross(k, d); u = ring([(-w / 2, -deep / 2), (w / 2, -deep / 2), (w / 2, deep / 2), (-w / 2, deep / 2)], 0.013, 4); R.append(q + e * u[:, :1] + d * u[:, 1:])
        c.add(hide(R, mat, lambda q: np.c_[(q - q.mean(0)) @ unit(q[1] - q[len(q) // 2]), (q - q.mean(0)) @ unit(np.cross(unit(q[1] - q[len(q) // 2]), np.cross(q[1] - q[0], q[len(q) // 3] - q[0])))]))


def tunnel(c, x0, x1, y, z0, z1, h0, h1, mat="carbon", r=0.035):
    """The middle of the car: a box with round shoulders that falls from the console to the seats."""
    R = []
    for z in np.linspace(z0, z1, 24): k = step(z0, z0 + (z1 - z0) * 0.7, z); h = h0 + (h1 - h0) * k; q = ring([(x0, y), (x0 + 0.010, y + h), (x1 - 0.010, y + h), (x1, y)], [0.005, r, r, 0.005], 7); R.append(np.c_[q, np.full(len(q), z)])
    c.add(hide(R, mat, lambda q: q[:, [0, 1]])); return lambda z: y + h0 + (h1 - h0) * float(step(z0, z0 + (z1 - z0) * 0.7, z))
