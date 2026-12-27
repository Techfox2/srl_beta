"""Solid modelling kit for the cars.

Everything is a watertight solid with exact normals. Surfaces are lofts of polygons whose corners have a real radius
in metres, so panels stay flat and edges stay tight. Openings, shut lines and ducts are cut out with booleans.
Axes as in the game: x right, y up, nose at -z, metres, origin on the ground under the centre of mass.
"""
import numpy as np
from manifold3d import Manifold, Mesh
from scipy.interpolate import PchipInterpolator
import mapbox_earcut as earcut
import shapely.geometry as sg

TAU = np.pi * 2
REG = {}  # original id -> (material, keep exact normals)


def curve(rows):
    """Rows of (t, v0, v1, ...) -> a function of t. Monotone between rows, so it never overshoots."""
    if callable(rows):
        return rows
    a = np.asarray(rows, float)
    a = a[np.argsort(a[:, 0], kind="stable")]
    if len(a) == 1:
        return lambda t: np.repeat(a[:, 1:], np.size(t), 0)
    f = PchipInterpolator(a[:, 0], a[:, 1:], axis=0)
    return lambda t: f(np.clip(t, a[0, 0], a[-1, 0]))


def unit(v, axis=-1):
    return v / np.maximum(np.linalg.norm(v, axis=axis, keepdims=True), 1e-12)


def solid(V, N, F, mat, exact=True, merge=None):
    """A closed triangle mesh as a boolean-ready solid that remembers its normals and its material."""
    V = np.asarray(V, float); N = np.asarray(N, float); F = np.asarray(F, np.uint32)
    vol = np.einsum("ij,ij->i", V[F[:, 0]], np.cross(V[F[:, 1]], V[F[:, 2]])).sum()
    if vol < 0:
        F = F[:, ::-1]
    i = Manifold.reserve_ids(1); REG[i] = (mat, exact)
    kw = {}
    if merge is not None and len(merge[0]):
        kw = dict(merge_from_vert=np.asarray(merge[0], np.uint32), merge_to_vert=np.asarray(merge[1], np.uint32))
    me = Mesh(vert_properties=np.hstack([V, N]).astype(np.float32), tri_verts=np.ascontiguousarray(F), run_original_id=np.array([i], np.uint32), run_index=np.array([0, F.size], np.uint32), **kw)
    if merge is None:
        me.merge()
    m = Manifold(me)
    if m.status().name != "NoError":
        raise ValueError(f"not a solid: {m.status().name} ({mat})")
    return m


# --- Lofts --------------------------------------------------------------------------------------------
def _inset(P, e):
    """Moves every edge of a half section inwards by e (one value per station). First and last point stay on the axis."""
    S, K, _ = P.shape
    d = unit(P[:, 1:] - P[:, :-1])
    n = np.stack([-d[..., 1], d[..., 0]], -1)  # points inwards for a section that runs bottom -> outside -> top
    Q = P.copy(); e = np.broadcast_to(np.asarray(e, float), (S,))[:, None]
    for i in range(K):
        if i == 0:
            m = n[:, 0]; k = m[:, 1:2]; Q[:, 0, 1] += (e / np.where(np.abs(k) < 0.25, np.sign(k + 1e-9) * 0.25, k))[:, 0]
        elif i == K - 1:
            m = n[:, -1]; k = m[:, 1:2]; Q[:, -1, 1] += (e / np.where(np.abs(k) < 0.25, np.sign(k + 1e-9) * 0.25, k))[:, 0]
        else:
            a, b = n[:, i - 1], n[:, i]; c = np.maximum(1 + (a * b).sum(-1, keepdims=True), 0.35)
            Q[:, i] += e * (a + b) / c
    Q[:, 1:-1, 0] = np.maximum(Q[:, 1:-1, 0], 1e-4)
    return Q


def _section(P, R, C, nf, ns):
    """Rounds the corners of half sections P (stations, keys, 2). Returns points and the columns where a hard edge splits."""
    S, K, _ = P.shape
    T1, T2, W = P.copy(), P.copy(), np.ones((S, K))
    for i in range(1, K - 1):
        a, b = P[:, i - 1] - P[:, i], P[:, i + 1] - P[:, i]
        la, lb = np.linalg.norm(a, axis=1), np.linalg.norm(b, axis=1)
        da, db = a / np.maximum(la, 1e-9)[:, None], b / np.maximum(lb, 1e-9)[:, None]
        cosv = np.clip((da * db).sum(1), -1, 1); half = np.arccos(cosv) / 2
        t = np.minimum(R[:, i] / np.maximum(np.tan(half), 1e-3), 0.47 * np.minimum(la, lb))
        T1[:, i] = P[:, i] + da * t[:, None]; T2[:, i] = P[:, i] + db * t[:, None]; W[:, i] = np.sin(half)
    cols, hard = [], []
    for i in range(K):
        if 0 < i < K - 1:
            if np.all(R[:, i] <= 1e-6):
                hard.append(len(cols)); cols += [P[:, i], P[:, i]]
            else:
                for u in np.linspace(0, 1, nf + 1):
                    w = 2 * u * (1 - u) * W[:, i]; q = (1 - u) ** 2 + w + u * u
                    cols.append(((1 - u) ** 2 * T1[:, i] + w[:, None] * P[:, i] + u * u * T2[:, i]) / q[:, None])
        else:
            cols.append(P[:, i])
        if i < K - 1:
            a, b = T2[:, i], T1[:, i + 1]; d = unit(b - a); n = np.stack([d[:, 1], -d[:, 0]], -1)
            for k in range(1, ns[i]):
                u = k / ns[i]; cols.append(a + (b - a) * u + n * (C[:, i] * 4 * u * (1 - u))[:, None])
    return np.stack(cols, 1), hard


def loft(keys, radii, span, mat="paint", crown=None, nf=5, ns=6, step=0.022, ends=(0.03, 0.03), cap=8, inset=0.0, warp=None, axis="z", yc=None, extra=()):
    """A mirrored solid from half sections.

    keys: one entry per corner, each a list of rows (t, x, y) along the car, starting on the axis underneath and ending
    on the axis on top. radii: corner radius per key, a number or rows (t, r). span: first and last station.
    ends: radius that rolls the section over at each end. warp: bends the finished shape. axis: "z" lofts along the car,
    "y" upwards (keys are then (y, x, z), from the front axis point round the side to the back).
    """
    K = len(keys); t0, t1 = span[0] + inset, span[1] - inset
    r0, r1 = (max(e - inset, 0.002) for e in ends)
    n = max(8, int((t1 - t0) / step)); core = np.linspace(t0 + r0, t1 - r1, n)
    a = np.linspace(0, np.pi / 2, 7)[:-1]
    ts = np.concatenate([t0 + r0 * (1 - np.sin(a[::-1] * 0 + np.linspace(0, np.pi / 2, 7)[:-1])), core, t1 - r1 * (1 - np.sin(np.linspace(0, np.pi / 2, 7)[1:]))])
    ts = np.unique(np.round(np.concatenate([ts, np.asarray(extra, float)]), 7)) if len(extra) else np.unique(np.round(ts, 7))
    P = np.stack([curve(k)(ts) for k in keys], 1)
    if axis == "y":
        P = P.copy()  # (x, z) with the front first: same winding as (x, y) from below
    R = np.stack([(np.full(len(ts), float(r)) if np.isscalar(r) else curve(r)(ts)[:, 0]) for r in ([0] + list(radii) + [0])], 1)
    C = np.zeros((len(ts), K - 1)) if crown is None else np.stack([(np.full(len(ts), float(c)) if np.isscalar(c) else curve(c)(ts)[:, 0]) for c in crown], 1)
    d0, d1 = ts - t0, t1 - ts
    e = np.where(d0 < r0, r0 - np.sqrt(np.maximum(r0 ** 2 - (r0 - d0) ** 2, 0)), 0) + np.where(d1 < r1, r1 - np.sqrt(np.maximum(r1 ** 2 - (r1 - d1) ** 2, 0)), 0)
    soft = np.all(R <= 1e-6, axis=0)
    Q = _inset(P, e + inset); R = np.where(soft, 0, np.maximum(R - (e + inset)[:, None], 0.001))
    ns = [ns] * (K - 1) if np.isscalar(ns) else list(ns)
    G, hard = _section(Q, R, C, nf, ns)
    S, M, _ = G.shape
    # Caps: shrink the end sections onto a point.
    def caps(sec, first):
        c = np.array([0.0, (sec[0, 1] + sec[-1, 1]) / 2 if yc is None else yc])
        s = np.linspace(0, 1, cap + 1)[1:-1]
        return c, [c + (sec - c) * k for k in (s if first else s[::-1])]
    c0, A = caps(G[0], True); c1, B = caps(G[-1], False)
    G = np.concatenate([np.array(A).reshape(-1, M, 2), G, np.array(B).reshape(-1, M, 2)])
    T = np.concatenate([np.full(len(A), ts[0]), ts, np.full(len(B), ts[-1])])
    half = np.stack([G[..., 0], G[..., 1], np.broadcast_to(T[:, None], G.shape[:2])], -1)
    mir = half[:, -2:0:-1] * np.array([-1, 1, 1]); ring = np.concatenate([half, mir], 1); RR = ring.shape[1]
    pole = np.array([[0, c0[1], ts[0]], [0, c1[1], ts[-1]]])
    if axis == "y":
        ring = ring[..., [0, 2, 1]]; pole = pole[:, [0, 2, 1]]
    if warp is not None:
        ring = warp(ring.reshape(-1, 3)).reshape(ring.shape); pole = warp(pole)
    # Normals from the surface itself, split at hard edges.
    dv = np.empty_like(ring); nx, pv = np.roll(ring, -1, 1), np.roll(ring, 1, 1); dv = nx - pv
    splits = [(j, j + 1) for j in hard]
    for j in hard:  # the mirrored pair
        m = 2 * (M - 1) - j; splits.append((m - 1, m))
    for a_, b_ in splits:
        dv[:, a_] = ring[:, a_] - ring[:, (a_ - 1) % RR]; dv[:, b_] = ring[:, (b_ + 1) % RR] - ring[:, b_]
    full = np.concatenate([np.repeat(pole[:1][None], RR, 1).reshape(1, RR, 3), ring, np.repeat(pole[1:][None], RR, 1).reshape(1, RR, 3)])
    du = full[2:] - full[:-2]
    N = unit(np.cross(du, dv)); bad = ~np.isfinite(N).all(-1) | (np.linalg.norm(np.cross(du, dv), axis=-1) < 1e-12)
    N[bad] = 0
    U = len(ring); V = np.concatenate([ring.reshape(-1, 3), pole]); idx = np.arange(U * RR).reshape(U, RR)
    skip = {a_ for a_, _ in splits}
    F = []
    for j in range(RR):
        if j in skip:
            continue
        k = (j + 1) % RR; a_, b_, c_, d_ = idx[:-1, j], idx[:-1, k], idx[1:, j], idx[1:, k]
        F += [np.stack([a_, b_, c_], 1), np.stack([b_, d_, c_], 1)]
        F += [np.array([[idx[0, k], idx[0, j], U * RR]]), np.array([[idx[-1, j], idx[-1, k], U * RR + 1]])]
    F = np.concatenate(F)
    NN = np.concatenate([N.reshape(-1, 3), [unit(N[0].sum(0)), unit(N[-1].sum(0))]])
    # The normals must point out of the solid.
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); vol = np.einsum("ij,ij->i", V[F[:, 0]], np.cross(V[F[:, 1]], V[F[:, 2]])).sum()
    if (np.einsum("ij,ij->i", fn, NN[F[:, 0]]).sum() * np.sign(vol)) < 0:
        NN = -NN
    mf = [idx[:, b_] for a_, b_ in splits]; mt = [idx[:, a_] for a_, b_ in splits]
    return solid(V, NN, F, mat, True, (np.concatenate(mf) if mf else [], np.concatenate(mt) if mt else []))


# --- Simple solids ------------------------------------------------------------------------------------
def _tri(poly):
    poly = sg.polygon.orient(poly.simplify(2e-5)); rings = [np.asarray(poly.exterior.coords)[:-1]] + [np.asarray(i.coords)[:-1] for i in poly.interiors]
    v = np.concatenate(rings).astype(np.float64); t = earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype(np.uint32)).reshape(-1, 3).astype(int)
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; cw = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) < 0; t[cw] = t[cw][:, ::-1]
    return v, t, rings


AX = {"x": lambda u, v, w: np.stack([w, v, u], -1), "y": lambda u, v, w: np.stack([u, w, v], -1), "z": lambda u, v, w: np.stack([u, v, w], -1)}


def shape(pts, r=0.0, res=5):
    """2D outline with rounded corners."""
    p = pts if hasattr(pts, "geom_type") else sg.Polygon(pts)
    if not p.is_valid:
        p = p.buffer(0)
    if r > 0:
        p = p.buffer(-r, join_style="mitre").buffer(2 * r, quad_segs=res).buffer(-r, quad_segs=res) if p.buffer(-r).area > 0 else p
    return p


def strip(pts, w, close=False, cap="flat"):
    """A line of width w, for shut lines."""
    l = sg.LinearRing(pts) if close else sg.LineString(pts)
    return l.buffer(w / 2, cap_style=cap, join_style="round", quad_segs=3)


def prism(poly, a, b, axis="x", mat="black", bevel=0.0):
    """A 2D outline pushed along an axis. In "x" the outline is (z, y), in "y" (x, z), in "z" (x, y)."""
    poly = shape(poly)
    if poly.geom_type == "MultiPolygon":
        out = Manifold()
        for q in poly.geoms:
            out += prism(q, a, b, axis, mat, bevel)
        return out
    f = AX[axis]; layers = [(a, 0.0), (b, 0.0)] if bevel <= 0 else [(a, bevel), (a + bevel, 0.0), (b - bevel, 0.0), (b, bevel)]
    if bevel > 0:
        # Rings with matching point counts: move along the averaged normals.
        v, t, rings = _tri(poly); inner = []
        for r in rings:
            e = unit(np.roll(r, -1, 0) - r); n = np.stack([e[:, 1], -e[:, 0]], -1); m = n + np.roll(n, 1, 0); inner.append(r - bevel * m / np.maximum((m * m).sum(1, keepdims=True) / 2, 0.5))
        area = lambda q: 0.5 * np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])
        if area(inner[0]) * np.sign(area(rings[0])) > abs(area(rings[0])):
            inner = [2 * r - i for r, i in zip(rings, inner)]
        vi = np.concatenate(inner); sets = [vi if e_ > 0 else v for _, e_ in layers]
    else:
        v, t, rings = _tri(poly); sets = [v, v]
    n = len(v); V = np.concatenate([f(s[:, 0], s[:, 1], np.full(n, w)) for s, (w, _) in zip(sets, layers)])
    F = [t[:, ::-1], t + n * (len(layers) - 1)]; o = 0
    for r in rings:
        i = o + np.arange(len(r)); j = o + np.roll(np.arange(len(r)), -1); o += len(r)
        for k in range(len(layers) - 1):
            F += [np.stack([i + n * k, j + n * k, i + n * (k + 1)], 1), np.stack([j + n * k, j + n * (k + 1), i + n * (k + 1)], 1)]
    return solid(V, np.zeros_like(V), np.concatenate(F), mat, False)


def frames(path):
    """Tangent, side and up vectors along a path that twist as little as possible."""
    p = np.asarray(path, float); t = unit(np.gradient(p, axis=0)); a = np.array([0, 1, 0]) if abs(t[0, 1]) < 0.9 else np.array([1, 0, 0]); u = [unit(a - t[0] * (a @ t[0]))]
    for i in range(1, len(p)):
        q = u[-1] - t[i] * (u[-1] @ t[i]); u.append(unit(q))
    u = np.array(u); return t, np.cross(t, u), u


def resample(pts, n, smooth=True):
    p = np.asarray(pts, float); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    s = np.linspace(0, d[-1], n)
    if smooth and len(p) > 2:
        from scipy.interpolate import CubicSpline
        return CubicSpline(d, p)(s)
    return np.stack([np.interp(s, d, p[:, k]) for k in range(p.shape[1])], 1)


def sweep(prof, path, mat, scale=None, twist=None):
    """Pushes a closed 2D profile (side, up) along a path."""
    pr = np.asarray(prof, float); p = np.asarray(path, float); t, s, u = frames(p); n, m = len(p), len(pr)
    k = np.ones((n, 2)) if scale is None else np.broadcast_to(np.asarray(scale, float).reshape(n, -1), (n, 2))
    if twist is not None:
        c, q = np.cos(twist)[:, None], np.sin(twist)[:, None]; s, u = s * c + u * q, u * c - s * q
    V = (p[:, None] + s[:, None] * (pr[None, :, :1] * k[:, None, :1]) + u[:, None] * (pr[None, :, 1:] * k[:, None, 1:])).reshape(-1, 3)
    V = np.concatenate([V, p[:1], p[-1:]]); i = np.arange(n * m).reshape(n, m); F = []
    for j in range(m):
        q = (j + 1) % m; F += [np.stack([i[:-1, j], i[1:, j], i[:-1, q]], 1), np.stack([i[:-1, q], i[1:, j], i[1:, q]], 1), [[i[0, q], n * m, i[0, j]]], [[i[-1, j], n * m + 1, i[-1, q]]]]
    return solid(V, np.zeros_like(V), np.concatenate(F), mat, False)


def circle(r, n=12, ry=None):
    a = np.arange(n) / n * TAU; return np.stack([np.cos(a) * r, np.sin(a) * (ry or r)], 1)


def tube(pts, r, mat="black", n=10, seg=None, smooth=True, ry=None):
    p = resample(pts, seg or max(2, len(pts) * 6 if smooth and len(pts) > 2 else len(pts)), smooth); return sweep(circle(r, n, ry), p, mat)


def lathe(prof, mat, n=48, axis="x", at=(0, 0, 0), arc=TAU):
    """Turns a closed (along, radius) outline round an axis."""
    pr = np.asarray(prof, float); m = len(pr); a = np.arange(n) / n * TAU
    A, R = pr[:, 0][None], np.maximum(pr[:, 1], 0)[None]; c, s = np.cos(a)[:, None], np.sin(a)[:, None]; A = np.broadcast_to(A, (n, m))
    V = {"x": np.stack([A, R * c, R * s], -1), "y": np.stack([R * c, A, R * s], -1), "z": np.stack([R * c, R * s, A], -1)}[axis].reshape(-1, 3) + np.asarray(at, float)
    i = np.arange(n * m).reshape(n, m); F = []
    for j in range(m):
        q = (j + 1) % m; u, w = i, np.roll(i, -1, 0)
        F += [np.stack([u[:, j], u[:, q], w[:, j]], 1), np.stack([u[:, q], w[:, q], w[:, j]], 1)]
    F = np.concatenate(F); key = np.round(V, 6); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    f = inv[F]; ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 2] != f[:, 0]); U = np.zeros((inv.max() + 1, 3)); U[inv] = V
    return solid(U, np.zeros_like(U), f[ok], mat, False)


def foil(t=0.1, camber=0.05, n=18):
    """Wing section, chord 1, leading edge at 0, sucks downwards."""
    x = (1 - np.cos(np.linspace(0, np.pi, n))) / 2; y = 5 * t * (0.2969 * np.sqrt(x) - 0.126 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1036 * x ** 4) + 0.0016; c = -4 * camber * x * (1 - x)
    return np.concatenate([np.stack([x, c + y], 1), np.stack([x, c - y], 1)[::-1]])


def wing(st, mat="carbon", t=0.1, camber=0.05, n=18, smooth=True, m=None):
    """A wing from stations (x, y, z of the leading edge, chord, angle in rad)."""
    s = np.asarray(st, float)
    if smooth:
        c = curve(s); x = np.linspace(s[:, 0].min(), s[:, 0].max(), m or max(3, int(np.ptp(s[:, 0]) / 0.05))); s = np.concatenate([x[:, None], c(x)], 1)
    f = foil(t, camber, n); k = len(f); V = []
    for x, y, z, ch, a in s:
        q = f * ch; V.append(np.stack([np.full(k, x), y + q[:, 1] * np.cos(a) + q[:, 0] * np.sin(a), z + q[:, 0] * np.cos(a) - q[:, 1] * np.sin(a)], 1))
    n_ = len(V); V = np.concatenate(V); c0, c1 = V[:k].mean(0), V[-k:].mean(0); V = np.concatenate([V, [c0], [c1]]); i = np.arange(n_ * k).reshape(n_, k); F = []
    for j in range(k):
        q = (j + 1) % k; F += [np.stack([i[:-1, j], i[1:, j], i[:-1, q]], 1), np.stack([i[:-1, q], i[1:, j], i[1:, q]], 1), [[i[0, q], n_ * k, i[0, j]]], [[i[-1, j], n_ * k + 1, i[-1, q]]]]
    return solid(V, np.zeros_like(V), np.concatenate(F), mat, False)


def rbox(c, s, r=0.01, mat="black", rot=None, axis="z"):
    """A box with rounded edges; rot = (x, y, z) in radians."""
    s = np.asarray(s, float); r = min(r, s.min() * 0.49); o = {"z": (0, 1, 2), "y": (0, 2, 1), "x": (2, 1, 0)}[axis]
    p = sg.box(-s[o[0]] / 2, -s[o[1]] / 2, s[o[0]] / 2, s[o[1]] / 2); p = p.buffer(-r).buffer(r, quad_segs=3) if r > 0 else p
    return move(prism(p, -s[o[2]] / 2, s[o[2]] / 2, axis, mat, r * 0.6), c, rot)


def ball(c, s, mat="black", n=24):
    a = np.linspace(-np.pi / 2, np.pi / 2, n // 2 + 1); pr = np.stack([np.sin(a), np.cos(a)], 1); pr[[0, -1], 1] = 0
    m = lathe(pr, mat, n, "x"); return m.scale(np.broadcast_to(np.asarray(s, float), (3,))).translate(np.asarray(c, float))


def move(m, t=(0, 0, 0), rot=None):
    if rot is not None:
        m = m.rotate(np.degrees(np.asarray(rot, float)))
    return m.translate(np.asarray(t, float))


def flip(m):
    return m.mirror(np.array([1.0, 0, 0]))


def both(m):
    return m + flip(m)


def union(*ms):
    out = Manifold()
    for m in ms:
        out += m
    return out


# --- Getting triangles back out ------------------------------------------------------------------------
def smooth_normals(V, F, angle=35.0):
    """Corner normals: neighbours blend unless the edge between them is sharper than the angle."""
    key = np.round(V, 5); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); f = inv[F]
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); area = np.linalg.norm(fn, axis=1); un = fn / np.maximum(area, 1e-14)[:, None]
    m = len(F); corner = f.ravel(); face = np.repeat(np.arange(m), 3); order = np.argsort(corner, kind="stable"); cs, fs = corner[order], face[order]
    st = np.flatnonzero(np.r_[True, cs[1:] != cs[:-1]]); cnt = np.diff(np.r_[st, len(cs)]); out = np.zeros((m * 3, 3)); lim = np.cos(np.radians(angle))
    for c in np.unique(cnt):
        rows = st[cnt == c]; ix = rows[:, None] + np.arange(c)
        for part in np.array_split(ix, max(1, len(ix) * c * c // 4_000_000 + 1)):
            g = fs[part]; u = un[g]; w = area[g][..., None] * u; on = (u @ u.transpose(0, 2, 1)) > lim; out[order[part]] = np.einsum("bij,bjk->bik", on.astype(float), w)
    n = unit(out); z = np.linalg.norm(out, axis=1) < 1e-14; n[z] = np.repeat(un, 3, 0)[z]; return n.reshape(m, 3, 3)


def tris(m, angle=35.0):
    """Triangles of a finished solid by material: {mat: (P (n,3,3), N (n,3,3))}."""
    me = m.to_mesh(); V = np.asarray(me.vert_properties); F = np.asarray(me.tri_verts).astype(int); ri = np.asarray(me.run_index); ro = np.asarray(me.run_original_id)
    P = V[:, :3].astype(float); N = V[:, 3:6].astype(float) if V.shape[1] >= 6 else np.zeros_like(P); out = {}
    flat = smooth_normals(P, F, angle); fn = unit(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]))
    for a, b, o in zip(ri[:-1] // 3, ri[1:] // 3, ro):
        if a == b:
            continue
        mat, exact = REG[int(o)]; f = F[a:b]; n = flat[a:b].copy()
        if exact:
            q = unit(N[f]); s = np.einsum("ijk,ik->ij", q, fn[a:b]); good = s > 0.2; n[good] = q[good]
        out.setdefault(mat, []).append((P[f], n))
    return {k: (np.concatenate([p for p, _ in v]), np.concatenate([n for _, n in v])) for k, v in out.items()}
