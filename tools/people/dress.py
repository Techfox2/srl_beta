"""Everything that goes on top of the simulated suit: collar, belt, shoulder straps, zip, gloves and boots.

Works on the result of suit.py. Points are found on the suit in the rest pose, where "left shoulder" is easy to say,
and carried to the same spot of the draped cloth.
"""
import numpy as np
from human import *
from suit import catmull, compact, relax, normals, plain

unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def split(F):
    return np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])


class Cloth:
    """Finds places on the suit: shoot a ray at the rest pose, get the point and normal on the draped one."""
    def __init__(self, d):
        self.T = split(d["F"]); self.S, self.V, self.W = d["rest"], d["V"], d["W"]; n = normals(self.S, d["F"]); self.sign = np.sign((n * (self.S - self.S.mean(0))).sum()); self.N = normals(self.V, d["F"]) * self.sign
        a, b, c = self.S[self.T[:, 0]], self.S[self.T[:, 1]], self.S[self.T[:, 2]]; self.a, self.e1, self.e2 = a, b - a, c - a

    def hit(self, o, d, last=False):
        """First (or last) crossing of rays with the rest suit: triangle, barycentric."""
        o, d = np.atleast_2d(o).astype(float), np.atleast_2d(d).astype(float); d = np.broadcast_to(d, o.shape); tri = np.zeros(len(o), int); uv = np.zeros((len(o), 2)); ok = np.zeros(len(o), bool)
        for i, (p, r) in enumerate(zip(o, d)):
            h = np.cross(r, self.e2); det = (self.e1 * h).sum(1); det = np.where(np.abs(det) < 1e-12, 1e-12, det); s = p - self.a; u = (s * h).sum(1) / det; q = np.cross(s, self.e1); v = (q @ r) / det; t = (self.e2 * q).sum(1) / det; m = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > 1e-6)
            if m.any(): k = np.flatnonzero(m); j = k[(np.argmax if last else np.argmin)(t[k])]; tri[i], uv[i], ok[i] = j, (u[j], v[j]), True
        return tri, uv, ok

    def at(self, h, lift=0.0):
        t, uv, _ = h; w = np.stack([1 - uv.sum(1), uv[:, 0], uv[:, 1]], 1); f = self.T[t]; g = lambda A: (A[f] * w[..., None]).sum(1); n = unit(g(self.N)); return g(self.V) + n * np.reshape(lift, (-1, 1)), n, g(self.W), g(self.S)


def smooth_strip(P, k):
    """Takes the cloth's small folds out of a strip: every row is blurred along its length."""
    for _ in range(k): Q = P.copy(); Q[1:-1] = P[:-2] * .25 + P[1:-1] * .5 + P[2:] * .25; P = Q
    return P


def ribbon(rows, N, thick, closed=False):
    """A flat band from a grid of points (along, across): outside, rolled edges, open underneath."""
    P = np.concatenate([rows[:, :1] - N[:, :1] * thick * 1.4, rows + N * thick * np.r_[.55, np.ones(rows.shape[1] - 2), .55][None, :, None], rows[:, -1:] - N[:, -1:] * thick * 1.4], 1); n, m = P.shape[:2]; i = np.arange(n * m).reshape(n, m); a, b = (i, np.roll(i, -1, 0)) if closed else (i[:-1], i[1:])
    return P.reshape(-1, 3), np.stack([a[:, :-1], b[:, :-1], b[:, 1:], a[:, 1:]], -1).reshape(-1, 4), np.concatenate([np.arange(1), np.arange(m)])[1:]


def rings(F):
    """All open edges as ordered rings."""
    E = np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2); u, inv, c = np.unique(np.sort(E, 1), axis=0, return_inverse=True, return_counts=True); E = E[c[inv.ravel()] == 1]; nxt = dict(E.tolist()); rest, out = set(nxt), []
    while rest:
        a = rest.pop(); r = [a]
        while nxt.get(r[-1]) in rest: r.append(nxt[r[-1]]); rest.discard(r[-1])
        out.append(r)
    return out


def loop(F, V, near, reach):
    """The open edge of the suit around a point, as an ordered ring."""
    E = np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2); key = np.sort(E, 1); u, inv, c = np.unique(key, axis=0, return_inverse=True, return_counts=True); E = E[c[inv.ravel()] == 1]; nxt = dict(E.tolist()); best, rest = None, set(nxt)
    while rest:
        a = rest.pop(); r = [a]
        while nxt.get(r[-1]) in rest: r.append(nxt[r[-1]]); rest.discard(r[-1])
        d = np.linalg.norm(V[r].mean(0) - near)
        if len(r) > 12 and (best is None or d < best[0]): best = (d, r)
    return np.array(best[1])


def resample_ring(P, n):
    Q = np.vstack([P, P[:1]]); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; s = np.arange(n) / n * d[-1]; return np.stack([np.interp(s, d, Q[:, k]) for k in range(P.shape[1])], 1)


def trim(d):
    """Cuts the crumpled last bit off sleeves and trouser legs."""
    F, X, P = d["F"], d["rest"], d["P"]; keep = np.ones(len(F), bool); mid = X[F].mean(1)
    for s in "LR":
        for a, b, cut in ((f"lowerarm01.{s}", f"wrist.{s}", .14), (f"lowerleg01.{s}", f"foot.{s}", .34)):
            r = loop(F, X, joint(P, f"{b}____head"), 9); ax = unit(joint(P, f"{a}____head") - joint(P, f"{b}____head")); ce = X[r].mean(0); near = np.linalg.norm(mid - ce - ((mid - ce) @ ax)[:, None] * ax, axis=1) < 1.3; keep &= ~(near & ((mid - ce) @ ax < cut) & ((mid - ce) @ ax > -2))
    return {**d, "F": F[keep]}


def dress(d, seat=False):
    """Parts of the outfit in the posed source space: name -> (points, quads, weights, rest points)."""
    d = trim(d); c = Cloth(d); P, M, F = d["P"], d["M"], d["F"]; out = {}; fr = {k: joint(P, f"{k}____head") for k in ("neck01", "neck03", "spine04", "root")}; bone = lambda b: M[BI[b]]; go = lambda b, p: (bone(b)[:3, :3] @ np.atleast_2d(p).T).T + bone(b)[:3, 3]
    out["suit"] = (d["V"], F if c.sign > 0 else F[:, ::-1], d["W"], d["rest"])
    # Pinholes left by the pattern, and knitted cuffs at wrists and ankles.
    fill = [];
    for q in rings(F):
        if len(q) < 14: fill += [(q[0], q[k + 1], q[k], q[k]) for k in range(1, len(q) - 1)]
    if fill: X = out["suit"]; out["suit"] = (X[0], np.concatenate([X[1], np.array(fill) if c.sign > 0 else np.array(fill)[:, [0, 2, 1, 1]]]), X[2], X[3])
    for s in "LR":
        for a, b, tip, r1 in ((f"lowerarm01.{s}", f"wrist.{s}", 1, .84), (f"lowerleg01.{s}", f"foot.{s}", -1, .90)):
            if tip < 0:
                r = loop(F, d["rest"], joint(P, f"{b}____head"), 9); A, A0 = (resample_ring(relax_ring(q[r], 3), 64) for q in (d["V"], d["rest"])); W = d["W"][r].mean(0); ce = A.mean(0); ax = unit(joint(P, f"{a}____head") - joint(P, f"{b}____head")); T = np.einsum("b,bij->ij", W, M)[:3, :3]; up = T @ ax; o = A - ce; o = unit(o - (o @ up)[:, None] * up); rows = [A + up * h + o * w for h, w in ((.17, -.01), (.16, .022), (.02, .026), (-.03, .014), (-.035, -.01), (.03, -.03))]; Q = np.stack(rows, 1); n, w_ = Q.shape[:2]; i = np.arange(n * w_).reshape(n, w_); j = np.roll(i, -1, 0); G = np.stack([i[:, :-1], j[:, :-1], j[:, 1:], i[:, 1:]], -1).reshape(-1, 4); q = Q.reshape(-1, 3); G = G if (normals(q, G).reshape(n, w_, 3)[:, 1] * o).sum() > 0 else G[:, ::-1]; out["hem" + s] = (q, G, np.repeat(W[None], len(q), 0), np.stack([A0 + ax * h for h in (.17, .16, .02, -.03, -.035, .03)], 1).reshape(-1, 3)); continue
            r = loop(F, d["rest"], joint(P, f"{b}____head"), 9); W = d["W"][r].mean(0); T = np.einsum("b,bij->ij", W, M); R0 = resample_ring(relax_ring(d["rest"][r], 6), 40); ax = unit(joint(P, f"{b}____head") - joint(P, f"{a}____head")); ce = R0.mean(0); rad = R0 - ce; rad = rad - (rad @ ax)[:, None] * ax; m = np.linalg.norm(rad, axis=1).mean(); u = unit(rad); Q = np.stack([ce + ax * h + u * (m * k + w) for h, k, w in ((-.10, .97, -.02), (.0, 1.0, .02), (.05, .99, .035), (.16, (1 + r1) / 2, .035), (.27, r1, .03), (.31, r1, .0), (.28, r1, -.04))], 1); n, w_ = Q.shape[:2]; i = np.arange(n * w_).reshape(n, w_); j = np.roll(i, -1, 0); G = np.stack([i[:, :-1], j[:, :-1], j[:, 1:], i[:, 1:]], -1).reshape(-1, 4); q = Q.reshape(-1, 3); G = G if (normals(q, G).reshape(n, w_, 3)[:, 2] * u).sum() > 0 else G[:, ::-1]; out[("cuffA" if tip > 0 else "cuffL") + s] = ((T[:3, :3] @ q.T).T + T[:3, 3], G, np.repeat(W[None], len(q), 0), q)
    # Collar: comes out of the neck line, stands up, leans towards the neck.
    r = loop(F, d["rest"], fr["neck01"], 9); st = lambda A: resample_ring(relax_ring(A[r], 10), 72); R, Rr = st(d["V"]), st(d["rest"]); T3 = bone("spine01")[:3, :3]; ax = unit(T3 @ np.array([0, 1.0, .02])); cen = R.mean(0); rad = R - cen; rad = rad - (rad @ ax)[:, None] * ax; out_ = unit(rad); front = np.clip(out_ @ (T3 @ [0, 0, 1.]), 0, 1) ** 2; rows, rr = [], []
    from scipy.spatial import cKDTree
    near = cKDTree(d["V"]); k = near.query(R + out_ * .17)[1]; q0, n0, s0 = relax_ring(d["V"][k], 5), unit(relax_ring(c.N[k], 8)), relax_ring(d["rest"][k], 5)  # a seam tape that lies on the suit and hides the raw edge
    for t, l in ((-.18, -.03), (.0, .022), (.45, .040), (.80, .040)): rows.append(q0 * (1 - t) + R * t + n0 * l); rr.append(s0 * (1 - t) + Rr * t)
    for h, w in ((.03, .010), (.10, -.005), (.21, -.01), (.32, -.02), (.40, -.025), (.435, -.05), (.41, -.09), (.25, -.10), (.0, -.12)):
        hh = np.reshape(h * (1 - .20 * front) if h > 0 else np.full(72, h), (-1, 1)); q = lambda A: A + ax * hh - out_ * (np.maximum(hh, 0) * .36) + out_ * w; rows.append(q(R)); rr.append(Rr + [0, 1, 0] * hh)
    C = np.stack(rows, 1); n, m = C.shape[:2]; i = np.arange(n * m).reshape(n, m); j = np.roll(i, -1, 0); G = np.stack([i[:, :-1], j[:, :-1], j[:, 1:], i[:, 1:]], -1).reshape(-1, 4); Cr = C.reshape(-1, 3); v = normals(Cr, G).reshape(n, m, 3)[:, 3]; G = G if (v * out_).sum() > 0 else G[:, ::-1]; out["collar"] = (Cr, G, one("spine01", len(Cr)), np.stack(rr, 1).reshape(-1, 3))
    # Belt round the waist, from rays that leave the spine at the height of the waist.
    wy = d["P"][META["joints"]["spine04____head"]].mean(0)[1] + .10; az = np.linspace(0, 2 * np.pi, 96, endpoint=False); ys = np.linspace(-.20, .20, 5); D = np.stack([np.sin(az), 0 * az, np.cos(az)], 1); mid = [0, wy, d["rest"][np.abs(d["rest"][:, 1] - wy) < .3][:, 2].mean()]
    g = [c.at(c.hit(np.tile(np.array(mid) + [0, y, 0], (96, 1)), D)) for y in ys]; B = np.stack([q[0] for q in g], 1); W = np.stack([q[2] for q in g], 1); S = np.stack([q[3] for q in g], 1)
    for _ in range(3): B = .25 * np.roll(B, 1, 0) + .5 * B + .25 * np.roll(B, -1, 0)
    mean = B.mean(1, keepdims=True); up = unit(B[:, -1:] - B[:, :1]); up = up * 0 + unit(up.mean(0, keepdims=True)); t = np.roll(mean, -1, 0) - np.roll(mean, 1, 0); N = unit(np.cross(np.broadcast_to(up, t.shape), t)); N *= np.sign((N * (mean - mean.mean(0))).sum()); far = ((B - mean) * N).sum(-1).max(1); far = relax_ring(np.maximum(far, np.maximum(np.roll(far, 1), np.roll(far, -1))), 3); B = mean + up * ys[None, :, None] + N * (far + .012)[:, None, None]
    V_, G, _ = ribbon(B, np.broadcast_to(N, B.shape), .030, True); pad = lambda A: np.concatenate([A[:, :1], A, A[:, -1:]], 1).reshape(-1, A.shape[-1]); out["belt"] = (V_, orient(V_, G, B.mean((0, 1))), pad(W), pad(S))
    # Straps over the shoulders.
    for s, k in (("L", 1), ("R", -1)):
        xs = np.linspace(.86, 1.86, 22); zc = joint(P, f"clavicle.{s}____tail")[2] * .55 + joint(P, "neck01____head")[2] * .45 + .02; zs = np.linspace(-.24, .24, 7); o = np.stack([np.repeat(xs * k, 7), np.full(154, 30.), np.tile(zs + zc, 22)], 1); q = c.at(c.hit(o, [0, -1., 0])); B, N, W, S = (a.reshape(22, 7, -1) for a in q); B = smooth_strip(B, 5); B = smooth_strip(B.transpose(1, 0, 2), 2).transpose(1, 0, 2); N = unit(smooth_strip(N, 6)); V_, G, _ = ribbon(B + N * .035, N, .03); out["strap" + s] = (V_, G if ((normals(V_, G)[8:-8] * pad(N)[8:-8]).sum() > 0) else G[:, ::-1], pad(W), pad(S))
    # Zip flap down the front.
    ys = np.linspace(wy + .28, joint(P, "neck01____head")[1] + .35, 46); xs = np.linspace(-.14, .14, 5); o = np.stack([np.tile(xs, 46), np.repeat(ys, 5), np.full(230, 9.)], 1); h = c.hit(o, [0, 0, -1.]); q = c.at(h); keep = (h[2] & (q[3][:, 2] > joint(P, "neck01____head")[2] + .25)).reshape(46, 5).all(1); B, N, W, S = (a.reshape(46, 5, -1)[keep] for a in q); B, N, W, S = (a[:-1] for a in (B, N, W, S)); B = smooth_strip(B, 6); N = unit(smooth_strip(N, 8)); V_, G, _ = ribbon(B + N * .02, N, .02); out["zip"] = (V_, G if ((normals(V_, G)[8:-8] * pad(N)[8:-8]).sum() > 0) else G[:, ::-1], pad(W), pad(S))
    for s in "LR": out["glove" + s] = glove(P, M, s); out["boot" + s] = boot(P, M, s)
    if seat: del out["belt"]; harness(c, P, M, wy, out)
    return out


def harness(c, P, M, wy, out):
    """What holds the driver: two straps from behind the shoulders to the buckle, two over the lap, and the neck brace on the shoulders."""
    top = joint(P, "upperarm01.L____head")[1]; nz = joint(P, "neck01____head")[2]; by = wy + .15; bz = c.S[(np.abs(c.S[:, 1] - by) < .3) & (np.abs(c.S[:, 0]) < .5)][:, 2].max(); B0, G0, W0, S0, o = [], [], [], [], 0
    for k in (1, -1):
        rows = []
        for u in np.linspace(0, 1, 40):
            if u < .34: v = u / .34; rows.append(((k * (1.02 - .06 * v), 30., nz - .62 + 1.02 * v), (0, -1., 0)))
            else: v = (u - .34) / .66; rows.append(((k * (.96 - .70 * v ** 1.15), top - .02 - (top - .02 - by) * v ** .92, 9.), (0, 0, -1.)))
        for lap in (0, 1):
            if lap: rows = [((k * (.22 + 1.45 * np.sin(a)), by - .16 - .75 * a, 0), None) for a in np.linspace(0, 1.35, 22)]
            pts = [];
            for o_, d_ in rows:
                if d_ is None: ang = np.arctan2(o_[0], 1.0); o_ = np.array([0, o_[1], bz - 1.1]); d_ = unit(np.array([np.sin(ang * 1.05), 0, np.cos(ang * 1.05)]))
                h = c.hit(np.array(o_, float), np.array(d_, float))
                if h[2][0]: q = c.at(h); pts.append([a[0] for a in q])
            C, N, W, S = (np.array([p[i] for p in pts]) for i in range(4)); C = smooth_strip(C, 14); N = unit(smooth_strip(N, 14)); t = np.gradient(C, axis=0); side = unit(np.cross(N, t)); wd = np.linspace(-.24, .24, 5); R = C[:, None] + side[:, None] * wd[None, :, None] + N[:, None] * .05; NN = np.repeat(N[:, None], 5, 1); V_, G, _ = ribbon(R, NN, .022); G = G if (normals(V_, G) * np.repeat(N, 7, 0)).sum() > 0 else G[:, ::-1]; B0.append(V_); G0.append(G + o); o += len(V_); W0.append(np.repeat(W, 7, 0)); S0.append(np.repeat(S, 7, 0))
    q = [a[0] for a in c.at(c.hit([0, by - .05, 9.], [0, 0, -1.]))]; n = q[1]; e1 = unit(np.cross([0, 1., 0], n)); e2 = np.cross(n, e1); a = np.arange(28) / 28 * 2 * np.pi; prof = [(.30, -.05), (.30, .10), (.27, .13), (.12, .135), (.10, .15), (.0, .15)]; V_ = np.concatenate([q[0] + n * h + (e1 * np.cos(a)[:, None] + e2 * np.sin(a)[:, None]) * r for r, h in prof]); i = np.arange(28); j = (i + 1) % 28; G = np.concatenate([np.stack([m * 28 + i, m * 28 + j, (m + 1) * 28 + j, (m + 1) * 28 + i], 1) for m in range(5)]); G = G if (normals(V_, G) @ n).sum() > 0 else G[:, ::-1]; B0.append(V_); G0.append(G + o); W0.append(np.repeat(q[2][None], len(V_), 0)); S0.append(np.repeat(q[3][None], len(V_), 0)); out["harness"] = tuple(np.concatenate(x) for x in (B0, G0, W0, S0))
    # Neck brace: a stiff yoke over the shoulders with a raised back behind the collar.
    az = np.radians(np.linspace(-148, 148, 61)); rows = []; T = M[BI["spine01"]]; go = lambda p: (T[:3, :3] @ np.atleast_2d(p).T).T + T[:3, 3]; mid = np.array([0, 0, nz + .02]); ring = lambda r, y: mid + np.stack([np.sin(az) * r * (1 - .10 * np.cos(az)), y, -np.cos(az) * r * 1.08], 1)
    def ground(r): o = ring(r, np.full(61, 30.)); h = c.hit(o, [0, -1., 0]); y = np.where(h[2], (c.at(h)[3][:, 1]), np.nan); g = np.isfinite(y); return np.interp(np.arange(61), np.flatnonzero(g), y[g])
    back = np.clip(np.cos(az), 0, 1) ** 1.5; y1, y2 = relax_line(ground(1.02), 8), relax_line(ground(1.34), 8); y2 = np.maximum(y2, y1 - .55 + .33 * back); rows = [(1.34, y2 + .02), (1.36, y2 + .09), (1.21, (y1 + y2) / 2 + .16), (1.04, y1 + .16 + .10 * back), (1.00 + .06 * 0, y1 + .20 + .55 * back), (1.03, y1 + .22 + .82 * back), (.98, y1 + .22 + .83 * back), (.95, y1 + .16 + .50 * back), (.96, y1 + .02)]
    C = np.stack([ring(r, y) for r, y in rows], 1); n, m = C.shape[:2]; i = np.arange(n * m).reshape(n, m); G = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4); Cr = C.reshape(-1, 3); G = G if (normals(Cr, G).reshape(n, m, 3)[:, 2, 1]).sum() > 0 else G[:, ::-1]; out["yoke"] = (go(Cr), G, one("spine01", len(Cr)), Cr)


def relax_line(y, n):
    for _ in range(n): y = np.r_[y[0], .25 * y[:-2] + .5 * y[1:-1] + .25 * y[2:], y[-1]]
    return y


def relax_ring(P, n):
    for _ in range(n): P = .25 * np.roll(P, 1, 0) + .5 * P + .25 * np.roll(P, -1, 0)
    return P


def one(b, n):
    W = np.zeros((n, len(BONES)), np.float32); W[:, BI[b]] = 1; return W


def orient(V, G, c):
    return G if (normals(V, G) * (V - c)).sum() > 0 else G[:, ::-1]


def glove(P, M, s):
    """The hand itself, thicker, without nails and creases, and a cuff that runs up over the sleeve."""
    k = 1 if s == "L" else -1; w, e = joint(P, f"wrist.{s}____head"), joint(P, f"lowerarm01.{s}____head"); d = unit(w - e); q = QUADS[(REGION[QUADS] == HAND).all(1) & (np.sign(P[QUADS].mean(1)[:, 0]) == k)]; F, V, W, _ = compact(q, P, WEIGHTS); n = normals(V, F); n *= np.sign((n * (V - V.mean(0))).sum()); V = relax(V, F, 2, .5) + n * .035
    r = loop(F, V, w, 9); R = V[r]; W0 = W[r]; rows, Ws = [R], [W0]; ce = R.mean(0); rr = R - ce; rr = rr - (rr @ d)[:, None] * d; base = np.linalg.norm(rr, axis=1, keepdims=True); u = rr / base; mean = base.mean()
    a = u @ unit(np.cross(d, [0, 0, 1.])); b = u @ np.cross(d, unit(np.cross(d, [0, 0, 1.])))
    for t, rad in ((.10, .99), (.20, .97), (.34, .92), (.5, .9)): rows.append(ce - d * t + u * (mean * rad * (1 if t > .3 else 1) * .72 + base * .28 * rad)); Ws.append(W0 * max(0, 1 - t * 2.2) + one(f"lowerarm02.{s}", len(R)) * min(1, t * 2.2))
    n0, L = len(V), len(R); V2 = np.concatenate([V] + rows[1:]); W2 = np.concatenate([W] + Ws[1:]); i = np.concatenate([r[None], n0 + np.arange((len(rows) - 1) * L).reshape(-1, L)]); j = np.roll(i, -1, 1); G = np.stack([i[:-1], i[1:], j[1:], j[:-1]], -1).reshape(-1, 4); a = normals(V2, G); G = G if (a[n0:] * np.tile(u, (len(rows) - 1, 1))).sum() > 0 else G[:, ::-1]
    n = normals(V, F); F = F if (n * (V - V.mean(0))).sum() > 0 else F[:, ::-1]; F2 = np.concatenate([F, G]); W2 = W2 / W2.sum(1, keepdims=True); return skin(V2, M, W2), F2, W2, V2


def boot(P, M, s):
    """Thin flat sole, high shaft, no toes: a distance field round the foot, turned into a surface."""
    from skimage.measure import marching_cubes
    k = 1 if s == "L" else -1; a = joint(P, f"foot.{s}____head"); sel = (REGION == FOOT) & (np.sign(P[:, 0]) == k); f = P[sel]; toe = f[f[:, 2].argmax()]; heel = f[f[:, 2].argmin()]; floor = f[:, 1].min(); fw = unit((toe - heel) * [1, 0, 1]); L = (toe - heel) @ fw; side = np.array([fw[2], 0, -fw[0]]); up = np.array([0, 1., 0]); o = np.array([heel[0], floor, heel[2]]); wid = np.ptp((f - o) @ side); ank = a - o; az, ay, ax = ank @ fw, ank @ up, ank @ side
    hs = .042; X, Y, Z = np.meshgrid(np.arange(-.85, .85, hs), np.arange(-.12, 3.1, hs), np.arange(-.45, L + .45, hs), indexing="ij"); q = np.stack([X, Y, Z], -1)
    def ell(c, r): v = (q - c) / r; l = np.linalg.norm(v, axis=-1); g = np.linalg.norm(v / r, axis=-1); return l * (l - 1) / np.maximum(g, 1e-9)
    def cap(p0, p1, r0, r1): p0, p1 = np.array(p0), np.array(p1); v = p1 - p0; t = np.clip(((q - p0) @ v) / (v @ v), 0, 1); return np.linalg.norm(q - p0 - t[..., None] * v, axis=-1) - (r0 + (r1 - r0) * t)
    def mix(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
    m = ax; ball = wid * .5 + .02; b = ell([m * .9, .40, .40], [.36, .46, .46]); b = mix(b, cap([m * .7, .42, .5], [m * .35, .36, L * .66], .34, .34), .18); b = mix(b, ell([m * .15 + k * -.02, .27, L * .72], [ball * .95, .295, .62]), .16); b = mix(b, ell([k * -.12, .215, L - .30], [ball * .66, .225, .42]), .20); b = mix(b, cap([m, .55, az * .95], [m, ay + .35, az], .40, .40), .22); b = mix(b, cap([m, ay + .3, az], [m * 1.02, ay + 1.9, az - .02], .345, .36), .16)
    b = np.maximum(b, .02 - Y); b = np.maximum(b, Y - (ay + .80)); V, T, _, _ = marching_cubes(b, 0.0, spacing=(hs,) * 3); V += [-.85, -.12, -.45]; w = o + V[:, :1] * side + V[:, 1:2] * up + V[:, 2:] * fw; W = np.zeros((len(V), len(BONES)), np.float32); t = np.clip((V[:, 1] - ay + .25) / .7, 0, 1); W[:, BI[f"foot.{s}"]] = 1 - t; W[:, BI[f"lowerleg02.{s}"]] = t
    fn = np.cross(w[T[:, 1]] - w[T[:, 0]], w[T[:, 2]] - w[T[:, 0]]); T = T if (fn * (w[T].mean(1) - w.mean(0))).sum() > 0 else T[:, ::-1]; R = np.stack([V[:, 0] * k, V[:, 1], V[:, 2]], 1); return skin(w, M, W), np.concatenate([T, T[:, 2:]], 1), W, R
