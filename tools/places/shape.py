"""Shapes: from a kinked line on a map to a road with even curves, and heights a race track could have been built with."""
import math
import numpy as np, osqp, scipy.sparse as sp
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
def even(P, ds):
    Q = np.vstack([P, P[:1]]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; n = max(8, round(L[-1] / ds)); s = np.arange(n) * L[-1] / n; return np.c_[np.interp(s, L, Q[:, 0]), np.interp(s, L, Q[:, 1])], L[-1] / n
def from_start(r):
    P = r["P"]; s = r["start"]
    if s is None: return P
    A, B = P, np.roll(P, -1, 0); d = B - A; t = np.clip(np.einsum("ij,ij->i", np.array(s) - A, d) / np.maximum(1e-9, np.einsum("ij,ij->i", d, d)), 0, 1); q = A + d * t[:, None]; i = int(np.argmin(np.linalg.norm(q - np.array(s), axis=1))); return np.vstack([q[i:i + 1], np.roll(P, -(i + 1), 0)])
def again(P, n):
    """The same closed line with n evenly spaced points, starting where it started."""
    Q = np.vstack([P, P[:1]]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; s = np.arange(n) * L[-1] / n; return np.c_[np.interp(s, L, Q[:, 0]), np.interp(s, L, Q[:, 1])]
def frame(P):
    d = np.roll(P, -1, 0) - np.roll(P, 1, 0); t = d / np.linalg.norm(d, axis=1)[:, None]; return t, np.c_[-t[:, 1], t[:, 0]]  # right of the direction of travel (z points south)
def curv(P):
    """Signed, positive to the left, like the game."""
    a, b, c = np.roll(P, 1, 0), P, np.roll(P, -1, 0); u, v = b - a, c - b; cr = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]; l = (np.linalg.norm(u, axis=1) + np.linalg.norm(v, axis=1)) / 2; return -np.arcsin(np.clip(cr / np.maximum(1e-9, np.linalg.norm(u, axis=1) * np.linalg.norm(v, axis=1)), -1, 1)) / l
def near(P, Q, win=60):
    """Lateral offset of the closed line Q seen from each point of P (same number of points, nearly the same stations)."""
    t, n = frame(P); N = len(P); best = np.full(N, 1e9); off = np.zeros(N)
    for j in range(-win, win + 1):
        A, B = np.roll(Q, -j, 0), np.roll(Q, -j - 1, 0); da = np.einsum("ij,ij->i", A - P, t); db = np.einsum("ij,ij->i", B - P, t); ok = (da <= 0) & (db > 0) | (da >= 0) & (db < 0); f = np.where(ok, da / np.where(da == db, 1, da - db), 0); X = A + (B - A) * f[:, None]; o = np.einsum("ij,ij->i", X - P, n); m = ok & (np.abs(o) < np.abs(best)); best[m] = o[m]; off[m] = o[m]
    return off
def fair(P, tol, rmin, ds=2.0, w=2e-6, sigma=4.0, rounds=16, more=7.0, step=1.5, log=None):
    Q, ds = even(P, ds); n = len(Q); tol = np.full(n, tol) if np.isscalar(tol) else np.interp(np.arange(n) / n, np.arange(len(tol)) / len(tol), tol); tol0 = tol.copy(); R = again(np.c_[gaussian_filter1d(Q[:, 0], sigma / ds, mode="wrap"), gaussian_filter1d(Q[:, 1], sigma / ds, mode="wrap")], n); I = np.arange(n); a, c = (I - 1) % n, (I + 1) % n
    for it in range(rounds):
        d0 = near(R, Q); t, nn = frame(R); h = np.linalg.norm(np.roll(R, -1, 0) - R, axis=1).mean(); k0 = curv(R)
        # moving a curve sideways by e changes its curvature by -(k² e + e″)
        A = sp.csc_matrix((np.r_[np.full(n, 1 / h ** 2), k0 ** 2 - 2 / h ** 2, np.full(n, 1 / h ** 2)], (np.r_[I, I, I], np.r_[a, I, c])), (n, n)); S = 1e4; H = (A.T @ A + w * sp.eye(n)) * S; g = -(A.T @ k0 + w * d0) * S; lo, hi = np.maximum(d0 - tol, -step), np.minimum(d0 + tol, step); lo, hi = np.minimum(lo, hi), np.maximum(lo, hi)
        m = osqp.OSQP(); m.setup(sp.triu(H, format="csc"), g, sp.eye(n, format="csc"), lo, hi, verbose=False, eps_abs=1e-4, eps_rel=1e-5, max_iter=8000, polishing=False); e = np.clip(m.solve().x, lo, hi); e = gaussian_filter1d(e, 2 / ds, mode="wrap"); R = again(R + nn * e[:, None], n); k = np.abs(gaussian_filter1d(curv(R), 3 / ds, mode="wrap"))
        m2 = int(22 / ds) * 2 + 1; tq = np.abs(np.convolve(np.r_[curv(R)[-m2:], curv(R), curv(R)[:m2]], np.ones(m2), "same")[m2:-m2]) * ds; pin = maximum_filter1d((tq > 2.35).astype(float), m2, mode="wrap") > 0; tight = (maximum_filter1d((k > 1 / rmin).astype(float), int(24 / ds) * 2 + 1, mode="wrap") > 0) & pin; move = np.abs(e).max()
        if log is not None: log.append(f"round {it}: moved {move:.2f}, tightest {1 / k.max():.1f} m, off {np.abs(near(R, Q)).max():.2f}")
        if it >= 4 and not tight.any() and move < 0.25: break
        if it >= 2: tol = np.where(tight, np.minimum(tol0 + more, tol + 0.8), tol)
    return R, ds
def fillet(P, R, lo=28, hi=140, join=16.0):
    P = [p for i, p in enumerate(P) if np.linalg.norm(p - P[i - 1]) > 0.05]; P = np.array(P); n = len(P); d = np.roll(P, -1, 0) - P; l = np.linalg.norm(d, axis=1); h = np.arctan2(d[:, 1], d[:, 0]); turn = (h - np.roll(h, 1) + math.pi) % (2 * math.pi) - math.pi; L = np.r_[0, np.cumsum(l)]; T = L[-1]; done = 0
    # vertices that bend, gathered into corners
    v = [i for i in range(n) if abs(turn[i]) > math.radians(9)]; gr = []
    for i in v:
        if gr and L[i] - L[gr[-1][-1]] < join and turn[i] * turn[gr[-1][-1]] > 0: gr[-1].append(i)
        else: gr.append([i])
    if len(gr) > 1 and T - L[gr[-1][-1]] + L[gr[0][0]] < join and turn[gr[0][0]] * turn[gr[-1][-1]] > 0: gr[0] = gr.pop() + gr[0]
    cut = []
    for q, g in enumerate(gr):
        a = sum(turn[i] for i in g)
        if not math.radians(lo) < abs(a) < math.radians(hi): continue
        i0, i1 = g[0], g[-1]; u0, u1 = d[i0 - 1] / l[i0 - 1], d[i1] / l[i1]; X, Y = P[i0], P[i1]; cr = u0[0] * u1[1] - u0[1] * u1[0]
        if abs(cr) < 1e-6: continue
        s = ((Y - X)[0] * u1[1] - (Y - X)[1] * u1[0]) / cr; V = X + u0 * s; t1 = float((V - Y) @ u1)  # V lies s after X along the first leg, t1 after Y along the second (usually negative)
        back = (L[i0] - L[gr[q - 1][-1]]) % T if len(gr) > 1 else T; on = (L[gr[(q + 1) % len(gr)][0]] - L[i1]) % T if len(gr) > 1 else T; t = R * math.tan(abs(a) / 2); t = min(t, s + 0.5 * back, -t1 + 0.5 * on)
        if t <= max(s, -t1) + 0.3: continue
        r = t / math.tan(abs(a) / 2); A, B = V - u0 * t, V + u1 * t; side = np.array([-u0[1], u0[0]]) * np.sign(a); c = A + side * r; m = max(4, int(abs(a) * r / 2)); a0 = math.atan2(*(A - c)[::-1]); arc = [c + r * np.array([math.cos(a0 + a * k / m), math.sin(a0 + a * k / m)]) for k in range(m + 1)]; cut.append((L[i0] - (t - s), L[i1] + (t + t1), arc)); done += 1
    if not cut: return P, 0
    out = []; cut = sorted(((x % T, y % T, z) for x, y, z in cut), key=lambda c: c[0]); inside = lambda s: any((x <= s <= y) if x <= y else (s >= x or s <= y) for x, y, _ in cut); ev = [(L[i], [P[i]]) for i in range(n) if not inside(L[i])] + [(x, z) for x, y, z in cut]; ev.sort(key=lambda e: e[0])
    for _, z in ev: out += list(z)
    return np.array(out), done
def relief(y, ds, gain, wide=170.0):
    """Hills as one remembers them. A survey with a dot every thirty metres has rounded off every crest, and a picture on a screen, much wider than what a driver looks at, flattens the rest. So whatever is
    shorter than a few hundred metres gets `gain` more of itself; the long climbs and the highest and lowest point of the place stay nearly what they are."""
    return y + gain * (y - gaussian_filter1d(y, wide / ds, mode="wrap"))
def level(y, ds, v, crest, dip, steep=0.165, pairs=(), step=6.0, calm=4e3):
    """Heights a race track could have been built with: as close to the survey as the speed allows.

Circuits are built to a simple rule: the faster the road, the gentler every crest and dip. Terrain models know nothing
of it, they contain tree tops, embankments and noise. So the height profile is fitted: least change, while a car at racing
speed gets no lighter over a crest than `crest` g and no heavier in a dip than `dip` g.
    y: closed profile every ds metres. v: speed in m/s, crest/dip: g, all per sample or single. pairs: (over, under, metres between)."""
    n = len(y); T = n * ds; m = max(24, round(T / step)); h = T / m; f = np.arange(m) * n / m; I = np.arange(m); one = lambda a: np.interp(f, np.arange(n + 1), np.r_[np.broadcast_to(a, n), np.broadcast_to(a, n)[0]])
    y0, vv = one(y), np.maximum(one(v), 14.0) ** 2 / 9.81; up, dn = one(dip), one(crest); a, c = (I - 1) % m, (I + 1) % m; mean = y0.mean()
    D2 = sp.csc_matrix((np.r_[np.ones(m), np.full(m, -2.0), np.ones(m)], (np.r_[I, I, I], np.r_[a, I, c])), (m, m)) / h ** 2; D1 = sp.csc_matrix((np.r_[-np.ones(m), np.ones(m)], (np.r_[I, I], np.r_[I, c])), (m, m)) / h; D3 = sp.csc_matrix((np.r_[-np.ones(m), np.ones(m)], (np.r_[I, I], np.r_[I, c])), (m, m)) @ D2 / h
    rows, lo, hi = [sp.diags(vv) @ D2, D1 * 10], [-dn, -one(steep) * 10], [up, one(steep) * 10]
    if len(pairs): k = np.arange(len(pairs)); g = np.array([[int(round(p[0] / n * m)) % m, int(round(p[1] / n * m)) % m] for p in pairs]); rows.append(sp.csc_matrix((np.r_[np.ones(len(k)), -np.ones(len(k))], (np.r_[k, k], np.r_[g[:, 0], g[:, 1]])), (len(k), m))); lo.append(np.array([p[2] for p in pairs], float)); hi.append(np.full(len(k), 1e4))
    P = sp.eye(m) + calm * 1e3 * D3.T @ D3; q = osqp.OSQP(); q.setup(sp.triu(P, format="csc"), -(y0 - mean), sp.vstack(rows, format="csc"), np.concatenate(lo), np.concatenate(hi), verbose=False, eps_abs=2e-5, eps_rel=2e-5, max_iter=60000, polishing=False); r = q.solve(); x = r.x + mean
    s = np.r_[np.arange(m) * h, T]; out = CubicSpline(s, np.r_[x, x[:1]], bc_type="periodic")(np.arange(n) * ds); d2 = (D2 @ x) * vv
    return out, dict(moved=float(np.abs(x - y0).max()), rms=float(np.sqrt(np.mean((x - y0) ** 2))), crest=float(-d2.min()), dip=float(d2.max()), steep=float(np.abs(D1 @ x).max()), status=r.info.status, raw=(float(-(D2 @ y0 * vv).min()), float((D2 @ y0 * vv).max())))
