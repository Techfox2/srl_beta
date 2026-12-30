"""Bodies out of formulas, for toon.py. A shape is a function that says for points how far they are from its surface, less than nothing inside.
Shapes melt into each other (`smin`), are cut (`smax`), and become a closed net of triangles in `mesh`. Metres, face towards +z, y up, the person's left at +x.
"""
import json, os, subprocess, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
A = lambda *v: np.array(v, float)
unit = lambda v: np.asarray(v, float) / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
norm = lambda v: np.sqrt((v * v).sum(-1))
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
lerp = lambda a, b, t: a + (b - a) * t
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k / 4
def smax(a, b, k): return -smin(-a, -b, k)
def ell(p, c, r): q = p - c; r = np.asarray(r, float); a = norm(q / r); b = norm(q / (r * r)); return np.where(b > 1e-9, a * (a - 1) / np.maximum(b, 1e-9), -r.min())
def ball(p, c, r): return norm(p - c) - r
def along(p, a, b): d = np.asarray(b, float) - a; return np.clip(((p - a) @ d) / max(d @ d, 1e-12), 0, 1)
def rod(p, a, b, ra, rb=None): a, b = np.asarray(a, float), np.asarray(b, float); t = along(p, a, b); return norm(p - a - t[:, None] * (b - a)) - lerp(ra, ra if rb is None else rb, t)
def block(p, c, half, r=0., R=None): q = p - c; q = q if R is None else q @ R; q = np.abs(q) - (np.asarray(half, float) - r); return norm(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r
def frame(y, z): """Columns: x, y, z of something that points along y and looks towards z."""; y = unit(y); z = unit(np.asarray(z, float) - y * (y @ np.asarray(z, float))); return np.stack([np.cross(y, z), y, z], 1)
def curve(P, n): """A smooth line through the points."""; P = np.asarray(P, float); Q = np.concatenate([[2 * P[0] - P[1]], P, [2 * P[-1] - P[-2]]]); t = np.linspace(0, len(P) - 1 - 1e-9, n); i = t.astype(int); f = (t - i)[:, None]; a, b, c, d = Q[i], Q[i + 1], Q[i + 2], Q[i + 3]; return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)
def lock(p, P, r, out=None, flat=.6, n=9):
    """A strand: a line through P, as thick as r says along the way, pressed flat towards `out` (a point it lies around)."""
    C = curve(P, n); R = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(r)), r); d = np.full(len(p), 9.); lo, hi = C.min(0) - max(r) - .03, C.max(0) + max(r) + .03; near = ((p > lo) & (p < hi)).all(1); d[~near] = norm(np.maximum(np.maximum(lo - p[~near], p[~near] - hi), 0)) + .03; q = p[near]; best = np.full(len(q), 9.)
    for i in range(n - 1):
        a, b = C[i], C[i + 1]; t = along(q, a, b)[:, None]; m = a + t * (b - a); v = q - m; rr = lerp(R[i], R[i + 1], t[:, 0])
        if out is not None: o = unit(m - out); v = v + o * (((v * o).sum(1, keepdims=True)) * (1 / flat - 1)); best = np.minimum(best, (norm(v) - rr) * flat)
        else: best = np.minimum(best, norm(v) - rr)
    d[near] = best; return d
def loft(p, rows):
    """A trunk out of ovals: rows of height, middle x and z, half width, half depth, and how square it is (2: an oval)."""
    r = np.array(rows, float); y = np.clip(p[:, 1], r[0, 0], r[-1, 0]); s = np.linspace(r[0, 0], r[-1, 0], 60); c = curve(np.c_[r[:, 0], r[:, 1:]], 200); g = lambda k: np.interp(y, c[:, 0], c[:, k]); x, z, a, b, e = (g(k) for k in range(1, 6)); u, v = np.abs(p[:, 0] - x) / a, np.abs(p[:, 2] - z) / b; q = (u ** e + v ** e) ** (1 / e); n = np.sqrt((u / a) ** 2 + (v / b) ** 2) / np.maximum(q, 1e-6); d = (q - 1) / np.maximum(n, 1 / np.maximum(a, b)); up = np.maximum(r[0, 0] - p[:, 1], p[:, 1] - r[-1, 0]); return np.where(up > 0, np.sqrt(np.maximum(d, 0) ** 2 + up ** 2), np.maximum(d, up))


FOUR = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], float)
def grad(f, p, e=5e-4): return sum(f(p + d * e)[:, None] * d for d in FOUR) / (4 * e)
def onto(f, p, n=3, most=.004):
    """Moves points the short way to the surface."""
    p = p.copy()
    for _ in range(n): g = grad(f, p); s = -f(p) / np.maximum((g * g).sum(1), .05); p += np.clip(s * np.sqrt((g * g).sum(1)), -most, most)[:, None] * unit(g)
    return p


def field(f, lo, hi, h):
    """Distances on a grid, worked out finely only near the surface."""
    n = np.ceil((np.asarray(hi) - lo) / h / 4).astype(int) * 4 + 1; ax = [lo[i] + h * np.arange(n[i]) for i in range(3)]; c = [a[::4] for a in ax]; D = f(np.stack(np.meshgrid(*c, indexing="ij"), -1).reshape(-1, 3)).reshape([len(a) for a in c])
    for k in range(3): D = np.apply_along_axis(lambda v, k=k: np.interp(ax[k], c[k], v), k, D)
    m = np.abs(D) < 9 * h; i = np.argwhere(m); out = np.empty(len(i)); P = np.stack([ax[k][i[:, k]] for k in range(3)], 1)
    for a in range(0, len(P), 200000): out[a:a + 200000] = f(P[a:a + 200000])
    D[m] = out; assert (D[0] > 0).all() and (D[-1] > 0).all() and (D[:, 0] > 0).all() and (D[:, -1] > 0).all() and (D[:, :, 0] > 0).all() and (D[:, :, -1] > 0).all(), "a shape reaches out of its box"; return D


def net(D, lo, h):
    """Closed quads round everything below 0: one point in every box of the grid the surface goes through."""
    s = D < 0; I = np.indices(np.array(D.shape) - 1).reshape(3, -1).T; tot = np.zeros([k - 1 for k in D.shape], np.int8)
    for x in (0, 1):
        for y in (0, 1):
            for z in (0, 1): tot += s[x:s.shape[0] - 1 + x, y:s.shape[1] - 1 + y, z:s.shape[2] - 1 + z]
    cell = np.argwhere((tot > 0) & (tot < 8)); nr = np.full(tot.shape, -1); nr[tuple(cell.T)] = np.arange(len(cell)); P, C = np.zeros((len(cell), 3)), np.zeros(len(cell)); quads = []
    for ax in range(3):
        o = [k for k in range(3) if k != ax]
        for i in (0, 1):
            for j in (0, 1):
                a = cell.copy(); a[:, o[0]] += i; a[:, o[1]] += j; b = a.copy(); b[:, ax] += 1; da, db = D[tuple(a.T)], D[tuple(b.T)]; x = (da < 0) != (db < 0); t = da[x] / (da[x] - db[x]); q = a[x].astype(float); q[:, ax] += t; P[x] += q; C[x] += 1
        a = [slice(None)] * 3; b = [slice(None)] * 3; a[ax] = slice(0, -1); b[ax] = slice(1, None); e = np.argwhere(s[tuple(a)] != s[tuple(b)]); in_ = s[tuple(e.T)]; c = []
        for i, j in ((-1, -1), (0, -1), (0, 0), (-1, 0)): q = e.copy(); q[:, o[0]] += i; q[:, o[1]] += j; c.append(nr[tuple(q.T)])
        c = np.stack(c, 1); turn = in_ if ax != 1 else ~in_; c[~turn] = c[~turn][:, ::-1]; quads.append(c)
    Q = np.concatenate(quads); V = lo + h * P / C[:, None]; short = norm(V[Q[:, 0]] - V[Q[:, 2]]) <= norm(V[Q[:, 1]] - V[Q[:, 3]]); return V, np.concatenate([np.where(short[:, None], Q[:, [0, 1, 2]], Q[:, [0, 1, 3]]), np.where(short[:, None], Q[:, [0, 2, 3]], Q[:, [1, 2, 3]])])


def edges(F): return np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0)
def normals(V, F):
    n = np.zeros_like(V); f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for q in range(3): np.add.at(n, F[:, q], f)
    return unit(n)


def mesh(f, lo, hi, h, tris, colour=None, keep=None, err=.004, nw=.012, cw=.02):
    """The closed surface of f with about `tris` triangles. keep(V) marks points that must stay. Gives points, triangles, normals."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); V, F = net(field(f, lo, hi, h), lo, h); V = onto(f, V, 3, h); E = edges(F)
    for _ in range(3):
        s, c = np.zeros_like(V), np.zeros(len(V)); np.add.at(s, E[:, 0], V[E[:, 1]]); np.add.at(s, E[:, 1], V[E[:, 0]]); np.add.at(c, E.ravel(), 1); N = unit(grad(f, V)); d = s / c[:, None] - V; V = onto(f, V + .5 * (d - N * (d * N).sum(1, keepdims=True)), 1, h)
    N = unit(grad(f, V)); C = np.zeros((len(V), 3)) if colour is None else colour(V, N); L = np.zeros(len(V), np.uint8) if keep is None else keep(V).astype(np.uint8)
    with tempfile.TemporaryDirectory() as t:
        V.astype(np.float32).tofile(f"{t}/a.v"); np.c_[N, C].astype(np.float32).tofile(f"{t}/a.a"); L.tofile(f"{t}/a.l"); F.astype(np.uint32).tofile(f"{t}/a.i"); json.dump([dict(id="a", tris=tris, err=err, weights=[nw] * 3 + [cw] * 3)], open(f"{t}/job.json", "w")); subprocess.run(["node", os.path.join(HERE, "thin.mjs"), t], check=True); T = np.fromfile(f"{t}/a.o", np.uint32).reshape(-1, 3).astype(int)
    u, i = np.unique(T, return_inverse=True); return V[u], i.reshape(-1, 3), N[u]
def loose(F):
    """How many edges of a net have nothing on their other side."""
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); n = int(F.max()) + 1; a, b = e[:, 0] * n + e[:, 1], e[:, 1] * n + e[:, 0]; ka, ca = np.unique(a, return_counts=True); kb, cb = np.unique(b, return_counts=True); return int(len(np.setxor1d(ka, kb))) + int((ca[np.isin(ka, kb)] != cb[np.isin(kb, ka)]).sum())
def tube(P, side, r, up, n=8, m=2.):
    """A closed sausage: along P, half width r[i] towards side[i], half height up[i] across. Points and triangles."""
    P = np.asarray(P, float); T = unit(np.gradient(P, axis=0)); S = unit(side - T * (side * T).sum(1, keepdims=True)); O = np.cross(T, S); a = np.arange(n) / n * 2 * np.pi; q = lambda t: np.sign(t) * np.abs(t) ** (2 / m); V = P[:, None] + S[:, None] * (np.asarray(r)[:, None, None] * q(np.cos(a))[None, :, None]) + O[:, None] * (np.asarray(up)[:, None, None] * q(np.sin(a))[None, :, None]); k = len(P); i = np.arange(k * n).reshape(k, n); j = np.roll(i, -1, 1); quads = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4); V = np.concatenate([V.reshape(-1, 3), P[[0, -1]]]); F = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]], np.stack([np.full(n, k * n), j[0], i[0]], 1), np.stack([np.full(n, k * n + 1), i[-1], j[-1]], 1)]); return V, F
