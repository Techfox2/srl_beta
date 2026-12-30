"""python toon.py <out dir> [name ...]: the five people of the opening, as solid cartoon figures. Needs numpy and node, nothing else.

Every part is a formula (solid.py), made into a closed net and thinned out. The heads are in toonhead.py, clothes and poses in here.
A part has a colour, a roughness and bones for every point; the head also has the places it goes to when it blinks, smiles, speaks or worries. gfx/cast.ts puts them on the stage.
"""
import os, sys, time
import numpy as np
from bag import Bag
from solid import *
from toonhead import EYE, LID, MOUTH, SPAN, Head, cut, part

BONES = ["hips", "spine", "chest", "neck", "head", "clavL", "armL", "foreL", "handL", "clavR", "armR", "foreR", "handR", "thighL", "shinL", "footL", "thighR", "shinR", "footR"]; B = {n: i for i, n in enumerate(BONES)}
MORPHS = ("blink", "smile", "open", "round", "brows", "worry", "half")
hexed = lambda c: A(*(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)))
mix = lambda a, b, t: a + (np.asarray(b) - a) * np.asarray(t)[..., None]


class Figure:
    """big: how much larger a head is than toonhead.py draws it."""
    def __init__(s, name, eyes, joints, big=1.12): s.name, s.E, s.J, s.big, s.parts, s.solids = name, A(*eyes), {k: A(*v) for k, v in joints.items()}, big, [], []
    def bone(s, n, k): w = np.zeros((k, len(BONES))); w[:, B[n]] = 1; return w
    def onhead(s, id_, V, F, N, col, rough, W="head", **moves): s.add(id_, V * s.big + s.E, F, N, col, rough, W(V) if callable(W) else W, **{k: d * s.big for k, d in moves.items()})
    def around(s, f, lo, hi): s.solids.append((lambda p: f((p - s.E) / s.big) * s.big, A(*lo) * s.big + s.E, A(*hi) * s.big + s.E))
    def add(s, id_, V, F, N, col, rough, W, **moves):
        n = len(V); W = s.bone(W, n) if isinstance(W, str) else W(V) if callable(W) else W; col = np.broadcast_to(col, (n, 3)); s.parts.append(dict(id=id_, V=V, F=F, N=N, C=col, K=np.broadcast_to(rough, n), W=W, D=moves, lit=np.ones(n)))
    def solid(s, id_, f, lo, hi, h, tris, col, rough, W, shade=True, **k):
        """A part out of a formula. col: a colour, or a function of points and normals."""
        c = col if callable(col) else None; V, F, N = mesh(f, lo, hi, h, tris, c, **k); assert loose(F) == 0, (s.name, id_, loose(F)); s.add(id_, V, F, N, c(V, N) if c else col, rough, W)
        if shade: s.solids.append((f, np.asarray(lo, float), np.asarray(hi, float)))
        return V, F, N

    def save(s, out):
        # Whatever is near takes light away.
        for p in s.parts:
            if p["id"] in ("eyes", "teeth"): continue
            a = np.zeros(len(p["V"]))
            for h, w in ((.006, .30), (.014, .27), (.030, .25), (.060, .18)):
                q = p["V"] + p["N"] * h; d = np.full(len(q), h)
                for f, lo, hi in s.solids:
                    i = ((q > lo - h) & (q < hi + h)).all(1)
                    if i.any(): d[i] = np.minimum(d[i], f(q[i]))
                a += w * np.clip(1 - d / h, 0, 1)
            p["lit"] = np.clip(1.06 - .95 * a, .12, 1)
        b, info = Bag(), {}; turn = A(-1, 1, -1)
        for id_ in dict.fromkeys(p["id"] for p in s.parts):
            P = [p for p in s.parts if p["id"] == id_]; n = np.cumsum([0] + [len(p["V"]) for p in P]); cat = lambda k: np.concatenate([p[k] for p in P]); F = np.concatenate([p["F"] + o for p, o in zip(P, n)]); V, N = cat("V") * turn, cat("N") * turn; o = N / np.maximum(np.abs(N).sum(1, keepdims=True), 1e-9); neg = o[:, 2] < 0; xy = o[:, :2].copy(); xy[neg] = (1 - np.abs(o[neg][:, [1, 0]])) * np.where(o[neg][:, :2] >= 0, 1, -1)
            w = cat("W"); i = np.argsort(-w, 1)[:, :4]; v = np.take_along_axis(w, i, 1); q = np.round(v / v.sum(1, keepdims=True) * 255).astype(int); q[:, 0] += 255 - q.sum(1); i = np.where(q > 0, i, 0)
            moves = [(m, np.concatenate([p["D"].get(m, np.zeros_like(p["V"])) for p in P]) * turn, "h", 3, 5e-5) for m in MORPHS if any(m in p["D"] for p in P)]
            info[id_] = b.mesh(id_, F, ("p", V, "h", 3, 1e-4), ("n", xy, "h", 2, 8e-3), ("c", np.clip(cat("C"), 0, 1) * 255, "b", 3, 1), ("k", cat("K") * 100, "b", 1, 1), ("ao", cat("lit") * 63, "b", 1, 1), ("bi", i, "b", 4, 1), ("bw", q, "b", 4, 1), *moves)
        J = [(s.J[n] * turn).round(4).tolist() for n in BONES]; size = b.save(f"{out}/cast-{s.name}.bin", joints=J, eyes=(s.E * turn).round(4).tolist()); print(s.name, size, "bytes", sum(v[1] for v in info.values()), "triangles", info)


# --- Heads ------------------------------------------------------------------------------------------------
def head(f, H, skin, lips=0., blush=.2, brow=(), hair="#333333", lash=.0011, tris=6000, shadow="#5a2a22", lipc="#b5524a"):
    """Skin with lids, lips and what is behind them, eyes, brows, teeth and tongue."""
    M = H.k["mouth"]; skin, lipc, shadow = hexed(skin), hexed(lipc), hexed(shadow); warm = np.clip(skin * A(1.06, .66, .60), 0, 1); W = lambda v: weigh(f, H, v)
    def tone(p, n):
        q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]; g = lambda c, r: np.exp(-((q - A(*c)) ** 2).sum(1) / r ** 2); c = np.tile(skin, (len(p), 1)); c = mix(c, warm, np.clip(blush * (1.25 * g((.066, -.046, .025), .026) + .7 * g((0, -.036, .066), .017)) + (.35 + blush) * .8 * g((.125, -.010, -.080), .030), 0, .8)); l = H.k["lip"]; u = q[:, 0] / M; v = p[:, 1] - H.line(p[:, 0]); s_ = np.sqrt(np.maximum(1 - (u / 1.04) ** 2, 0)); top = (.0088 * l + .0012) * s_ * (1 - .16 * np.exp(-(q[:, 0] / .0045) ** 2)); bot = (.0122 * l + .0012) * s_ ** .8; e = np.where(v > 0, v - top, -v - bot); c = mix(c, lipc, lips * step(.0011, -.0011, e) * step(1.12, .99, u) * step(-.02, .01, p[:, 2])); return mix(c, shadow, .88 * step(.0012, .0003, np.abs(v)) * step(1.10, .98, u) * step(-.02, .01, p[:, 2]))
    def fix(p):
        q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]; m = (np.abs(p[:, 1] - H.line(p[:, 0])) < .016) & (q[:, 0] < M + .007) & (p[:, 2] > 0); e = np.zeros(len(p), bool)
        for side in (1, -1): al, ep, r = H.polar(p, side); e |= (np.abs(al) < SPAN + .16) & (np.abs(ep) < 1.15) & (r < LID * 1.14)
        return m | e
    V, F, N = mesh(H.skin, (-.155, -.305, -.235), (.155, .185, .080), .0028, tris, tone, fix, err=.0030, nw=.018, cw=.03); assert loose(F) == 0; f.around(H.skin, (-.15, -.30, -.23), (.15, .18, .08)); rows = {}
    for side in (1, -1):
        def snap(p, side=side): al, ep, r = H.polar(p, side); q = H.back(al, H.rims(al)[2], r, side); return onto(H.skin, q, 2)
        al, ep, r = H.polar(V, side); g = (ep - H.rims(al)[2]) * LID; V, F, N, g = cut(V, F, N, g, (np.abs(al) < SPAN + .15) & (np.abs(ep) < 1) & (r < LID * 1.4), snap); al = H.polar(V, side)[0]; V, F, N, *rows[side] = part(V, F, N, g, al / SPAN)
    def snap(p): return onto(H.skin, np.c_[p[:, 0], H.line(p[:, 0]), p[:, 2]], 2)
    g = V[:, 1] - H.line(V[:, 0]); V, F, N, g = cut(V, F, N, g, (np.abs(V[:, 0]) < M + .008) & (np.abs(g) < .018) & (V[:, 2] > .01), snap); V, F, N, *rows[0] = part(V, F, N, g, V[:, 0] / M)
    high = {s: H.polar(V, s)[1] >= H.rims(H.polar(V, s)[0])[2] - 1e-6 for s in (1, -1)}; high[0] = V[:, 1] >= H.line(V[:, 0]) - 1e-7
    for s, (_, low) in rows.items(): high[s][low[1:-1]] = False; high[s][rows[s][0]] = True

    lipz = V[rows[0][0], 2]; u = V[rows[0][0], 0] / M; oval = np.sqrt(np.maximum(1 - u * u, 0)); BACK = ((0, 0, 0), (.0035, .0002, .10), (.010, .0050, .25), (.026, .0085, .4), (.040, .0050, .5))
    def pose(what=None, k=1.):
        """Every point of the skin, of the lids' edges and of the inside of the mouth, in one state of the face."""
        lid = dict(blink=dict(shut=1.), half=dict(shut=.5), smile=dict(cheek=.8), brows=dict(wide=1.), worry=dict(sad=1.)).get(what, {}); P = V.copy(); far = np.zeros(len(V), bool)
        for s in (1, -1): Q, go = H.lids(V, s, high[s], **lid); go &= V[:, 0] * s > 0; P[go] = Q[go]; far |= go
        P[far] = onto(H.skin, P[far], 2)
        if what in ("open", "round", "smile", "worry"): P += H.speak(V, high[0], what)
        if what == "smile": i = (V[:, 2] > -.03) & ~far; P[i] = onto(H.skin, P[i], 2); P += N * (H.cheeks(V) * .0050)[:, None]
        if what == "worry": P[:, 1] += .0012 * np.exp(-(V[:, 0] / .02) ** 2 - ((V[:, 1] - .045) / .02) ** 2)
        X = [P]
        for s in (1, -1):
            up, low = rows[s]; al = H.polar(V[up], s)[0]; a, b, _ = H.rims(al, **lid)
            for r_, ep in ((up, a), (low, b)): X += [P[r_], H.back(al, ep, np.full(len(al), EYE - .0014), s)]
        up, low = rows[0]; lift = {"open": 1., "round": .5}.get(what, 0.)
        for r_, q in ((up, 1), (low, -1)):
            for dz, dy, j in BACK: v = P[r_].copy(); v[:, 2] -= dz * (1 - .35 * u * u) * step(1, .9, np.abs(u)); v[:, 1] += q * dy * oval * lift; v[:, 0] *= 1 - .25 * j; X.append(v)
        return np.concatenate(X)
    base = pose(); n0 = len(V); faces, cols, rough = [F], [tone(V, N)], [np.full(n0, .58)]; o = n0; want = []
    for s in (1, -1):
        for r_, down in ((rows[s][0], 1), (rows[s][1], -1)): n = len(r_); a = np.arange(n - 1) + o; q = np.stack([a, a + 1, a + 1 + n, a + n], 1); faces.append(np.concatenate([q[:, :3], q[:, [0, 2, 3]]])); want.append((len(faces) - 1, A(0, -down, 0))); cols += [np.tile(mix(skin * .55, shadow, .5) if down > 0 else mix(skin, warm, .7) * .92, (2 * n, 1))]; rough += [np.full(2 * n, .5)]; o += 2 * n
    n = len(u); deep = [mix(mix(skin, lipc, lips), shadow, .35), mix(lipc, shadow, .55), shadow * .62, shadow * .30, shadow * .12]
    for q in (1, -1):
        for k in range(len(BACK) - 1): a = np.arange(n - 1) + o + k * n; t = np.stack([a, a + 1, a + 1 + n, a + n], 1); faces.append(np.concatenate([t[:, :3], t[:, [0, 2, 3]]])); want.append((len(faces) - 1, A(0, -q, .02)))
        cols += [np.tile(c, (n, 1)) for c in deep]; rough += [np.full(n * len(BACK), .5)]; o += n * len(BACK)
    a = np.arange(n - 1) + o - n * (len(BACK) + 1); b = np.arange(n - 1) + o - n; t = np.stack([a, a + 1, b + 1, b], 1); faces.append(np.concatenate([t[:, :3], t[:, [0, 2, 3]]])); want.append((len(faces) - 1, A(0, 0, 1)))
    wide = pose("open")
    for i, d in want:
        t = faces[i]; c = np.cross(wide[t[:, 1]] - wide[t[:, 0]], wide[t[:, 2]] - wide[t[:, 0]]).sum(0) @ d
        if c < 0: faces[i] = t[:, ::-1]
    allf = np.concatenate(faces); NN = normals(base, allf); NN[:n0] = unit(grad(H.skin, base[:n0])); fl = normals(wide, allf); NN[n0:] = fl[n0:]; moves = {m: pose(m) - base for m in MORPHS}
    f.onhead("skin", base, allf, NN, np.concatenate(cols), np.concatenate(rough), W, **moves)

    # The ball of the eye: only the front. Its picture is painted by the shader, by angle.
    a, r = np.meshgrid(np.arange(24) / 24 * 2 * np.pi, np.linspace(0, 1.40, 11)[1:], indexing="ij"); a, r = a.T.ravel(), r.T.ravel(); d = np.concatenate([[[0, 0, 1]], np.stack([np.sin(r) * np.cos(a), np.sin(r) * np.sin(a), np.cos(r)], 1)]); i = np.arange(24); T = [np.stack([np.zeros(24, int), 1 + i, 1 + (i + 1) % 24], 1)]
    for k in range(9): p, q = 1 + k * 24 + i, 1 + k * 24 + (i + 1) % 24; T += [np.stack([p, p + 24, q + 24], 1), np.stack([p, q + 24, q], 1)]
    for s in (1, -1): f.onhead("eyes", H.c * [s, 1, 1] + d * EYE, np.concatenate(T), d, A(1, 1, 1), .3, "head")

    # Lashes: one dark line along the upper lid. Brows: a soft bar that floats on the forehead.
    dark, hair = mix(hexed(hair) * .35, A(.05, .03, .03), .6), hexed(hair)
    for s in (1, -1):
        t = np.linspace(-1, 1.10, 18); al = t * SPAN; th = lash * np.interp(t, [-1, -.7, 0, .7, .95, 1.10], [.25, .75, 1, 1.25, 1.2, .2])
        def line(**lid): e = H.rims(np.clip(al, -SPAN, SPAN), **lid)[0] + np.maximum(t - .98, 0) * 1.4; return H.back(al, e, np.full(len(al), LID * H.k["eyes"] + .0004), s)
        P0 = line(); side = unit(P0 - H.c * [s, 1, 1]); mk = lambda P: tube(P, unit(P - H.c * [s, 1, 1]), th * 1.1, th, 6); Q, T = mk(P0); T = T if vol(Q, T) > 0 else T[:, ::-1]; f.onhead("brow", Q, T, normals(Q, T), dark, .5, "head", **{m: mk(line(**l))[0] - Q for m, l in (("blink", dict(shut=1.)), ("half", dict(shut=.5)), ("smile", dict(cheek=.8)), ("brows", dict(wide=1.)), ("worry", dict(sad=1.)))})
        pts, wide_, thick = brow; c = curve(np.c_[np.array(pts) * [s, 1], np.full(len(pts), .03)], 14); hb = np.interp(np.linspace(0, 1, 14), np.linspace(0, 1, len(wide_)), wide_) * np.sqrt(np.maximum(1 - np.linspace(-1, 1, 14) ** 8, .02)); top = lambda c: onto(H.closed, np.c_[c[:, :2], np.interp(np.abs(c[:, 0]), [0, .1], [.045, .005])], 10, .01)
        def bar(c): p = top(c); n_ = unit(grad(H.closed, p)); q = np.gradient(p, axis=0); return tube(p + n_ * thick * .45, np.cross(n_, unit(q)), hb, np.minimum(hb, thick), 10, 2.6)
        inner = np.linspace(1, 0, 14)[:, None]; Q, T = bar(c); T = T if vol(Q, T) > 0 else T[:, ::-1]; f.onhead("brow", Q, T, normals(Q, T), hair, .75, "head", brows=bar(c + [0, .0115, 0])[0] - Q, worry=bar(c + inner * [-.003 * s, .0100, 0] - (1 - inner) * [0, .0035, 0])[0] - Q, smile=bar(c + [0, .0020, 0])[0] - Q)

    # One clean row of teeth behind the upper lip, and a tongue on the floor of the mouth.
    x = np.linspace(-1, 1, 15); z = np.interp(np.abs(x) * .024, u[u >= 0] * M, lipz[u >= 0]); P = np.c_[x * .0245, H.line(x * .02) + .0028, z - .0085 - .004 * x * x]; Q, T = tube(P, np.tile(A(0., 1, 0), (15, 1)), .0088 * np.sqrt(1 - .9 * x ** 8), np.full(15, .0032), 8, 3.); T = T if vol(Q, T) > 0 else T[:, ::-1]; f.onhead("teeth", Q, T, normals(Q, T), A(.97, .95, .91), .35, "head", open=np.tile(A(0, .0012, -.001), (len(Q), 1)), round=Q * [-.42, 0, 0] + [0, .0040, .002])
    q = np.linspace(-1, 1, 12); P = np.c_[np.zeros(12), MOUTH - .0060 + .0015 * (1 - q * q), H.lipz - .024 + .013 * q]; Q, T = tube(P, np.tile(A(1., 0, 0), (12, 1)), .0165 * np.sqrt(np.maximum(1 - np.abs(q) ** 3.5, .03)), .0050 * np.sqrt(np.maximum(1 - np.abs(q) ** 3.5, .03)), 10); T = T if vol(Q, T) > 0 else T[:, ::-1]; f.onhead("teeth", Q, T, normals(Q, T), hexed("#c4585a"), .4, "head", open=np.tile(A(0, -.0205, -.009), (len(Q), 1)), round=(Q - Q.mean(0)) * [-.45, -.3, 0] + [0, -.004, -.004])
def vol(V, F): return (V[F[:, 0]] * np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])).sum()


def weigh(f, H, p):
    """A head turns as one; the neck follows, and its foot stays in the collar. Points measured from the eyes."""
    d = np.clip((H.neck(p) - np.minimum(H.closed(p), H.ears(p))) / .016, -1, 1); on = step(-.6, .9, d); y0, y1 = (f.J["neck"][1] - f.E[1]) / f.big, (f.J["head"][1] - f.E[1]) / f.big; t = np.clip((p[:, 1] - y0) / (y1 - y0), 0, 1.4); h = np.maximum(on, step(.35, 1.25, t)); c = step(.15, -.25, (p[:, 1] - y0) / (y1 - y0)) * (1 - on); w = np.zeros((len(p), len(BONES))); w[:, B["head"]] = h * (1 - c); w[:, B["chest"]] = c; w[:, B["neck"]] = 1 - w.sum(1); return np.maximum(w, 0)


# --- Hair -------------------------------------------------------------------------------------------------
TOP = A(0, .046, -.084)
way = lambda az, el: np.stack([np.sin(np.radians(az)) * np.cos(np.radians(el)), np.sin(np.radians(el)), np.cos(np.radians(az)) * np.cos(np.radians(el))], -1)
def spot(H, d, h):
    """Places on the skull: in the directions d from its middle, h above the skin."""
    d = unit(np.atleast_2d(d)); t = np.full(len(d), .06)
    for _ in range(14): t -= .9 * H.skull(TOP + d * t[:, None])
    return TOP + d * (t + h)[:, None]
def strand(H, pts, high, r, flat=.62, n=12):
    """A lock that follows the skull through places (az: degrees round it from the face to the person's left, el: degrees up). high and r: how far off the skin and how thick, along the way."""
    d = curve(way(*np.array(pts, float).T), n); g = lambda v: np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(v)), v); P = spot(H, d, g(high)); q = g(r); return lambda p: lock(p, P, q, TOP, flat, n)
def cap(H, thick, edge, soft=.035):
    """Hair that lies close, only above the line edge(az), and thinner towards it."""
    def f(p): q = p - TOP; e = edge(np.degrees(np.arctan2(q[:, 0], q[:, 2]))); return smax(H.skull(p) - thick * (.30 + .70 * step(0, soft, p[:, 1] - e)), e - p[:, 1], .008)
    return f
def combed(H, thick, edge, flows, extra=None, k=.010, soft=.035):
    """Hair as one body: thick(p, az, el) above the skin, over the line edge(az), with furrows along the way it is combed, some deep and some hardly there: alike they look like braids. flows: (a number that stays the same along a strand, how far apart, how deep, where)."""
    def f(p):
        q = p - TOP; az = np.degrees(np.arctan2(q[:, 0], q[:, 2])); el = np.degrees(np.arctan2(q[:, 1], np.hypot(q[:, 0], q[:, 2]))); e = edge(az); d = H.skull(p) - thick(p, az, el) * (.25 + .75 * step(0, soft, p[:, 1] - e))
        if extra: d = smin(d, extra(p), k)
        near = np.flatnonzero(np.abs(d) < .03)
        if len(near):
            u, a, b = p[near], az[near], el[near]; deep = np.zeros(len(near))
            for s_, far, dep, mask in flows: v = np.abs(s_(u, a, b)) / far; v = v + .24 * np.sin(v * 2.4 + 1); some = .30 + .45 * (.5 + .5 * np.sin(np.round(v) * 2.63 + 1.1)); deep = np.maximum(deep, dep * some * (.5 + .5 * np.cos(2 * np.pi * v)) ** 1.8 * mask(u, a, b) * step(.002, .024, u[:, 1] - e[near]))
            d[near] += deep
        return smax(d, e - p[:, 1], .008)
    return f
def melt(fs, k):
    def f(p):
        d = fs[0](p)
        for g in fs[1:]: d = smin(d, g(p), k)
        return d
    return f
def hair(f, H, shape, colour, tris=4200, rough=.5, h=.0033, light=.10, grey=None):
    """All of it in one piece, a little lighter where it looks up. grey: a second colour, and how much of it is where."""
    c = hexed(colour); lo, hi = A(-.20, -.24, -.29), A(.20, .30, .13); col = lambda p, n: np.clip((c if grey is None else mix(np.tile(c, (len(p), 1)), hexed(grey[0]), grey[1](p))) * (1 + light * np.clip(n[:, 1:2], -1, 1)), 0, 1)
    V, F, N = mesh(shape, lo, hi, h, tris, col, err=.0015, nw=.010, cw=.006); N = unit(grad(shape, V, .0016)); assert loose(F) == 0, (f.name, loose(F)); f.onhead("hair", V, F, N, col(V, N), rough); f.around(shape, lo, hi)
line = lambda *k: (lambda az: np.interp(np.abs(az), [a for a, _ in k], [b for _, b in k]))


# --- Bodies -----------------------------------------------------------------------------------------------
def limbs(f, sides="LR"): return [(q, f.J["arm" + q], f.J["fore" + q], f.J["hand" + q]) for q in sides]
def sleeves(f, r, k=.03, long=1., sides="LR"):
    """Two tubes from the shoulders over the elbows. r: thickness at shoulder, elbow, cuff. long: where they end, 1 is the wrist, under 0 the upper arm."""
    L = limbs(f, sides)
    def g(p):
        d = np.full(len(p), 9.)
        for _, a, b, c in L:
            if long > 0: e = b + (c - b) * long; q = smin(rod(p, a, b, r[0], r[1]), rod(p, b, e, r[1], r[2]), .02); q = smax(q, (p - e) @ unit(c - b), .010)
            else: e = b + (a - b) * -long; q = smax(rod(p, a, b, r[0], r[1]), (p - e) @ unit(b - a), .008)
            d = np.minimum(d, q)
        return d
    return g
def trunk(f, rows, slope):
    """Chest and belly as ovals, and shoulders that slope to the arms. slope: thickness at the neck and at the shoulder."""
    n = f.J["neck"]; S = [f.J["arm" + q] for q in "LR"]
    def g(p):
        d = loft(p, rows)
        for a in S: d = smin(d, rod(p, n * [0, 1, 1] + [np.sign(a[0]) * .03, -.045, 0], a, slope[0], slope[1]), .05)
        return d
    return g
def drape(f, rows, r):
    """Which bones cloth hangs on: the trunk by height, the arms by nearness."""
    J = f.J; t = trunk(f, rows, (.05, .05))
    def w(p):
        W = np.zeros((len(p), len(BONES))); D = [t(p)]; y = p[:, 1]; c = step(J["spine"][1] + .02, J["chest"][1] + .05, y); m = step(J["hips"][1], J["spine"][1] + .05, y); T = np.zeros_like(W); T[:, B["chest"]] = c; T[:, B["spine"]] = m * (1 - c); T[:, B["hips"]] = 1 - m; P = [T]
        for q, a, b, e in limbs(f): x = np.zeros_like(W); on = step(-.03, .07, (p - a) @ unit(b - a)); x[:, B["arm" + q]] = on; x[:, B["clav" + q]] = 1 - on; D.append(rod(p, a, b, r[0], r[1])); P.append(x); D.append(rod(p, b, e, r[1], r[2]) - .001); P.append(f.bone("fore" + q, len(p)))
        k = np.exp(-(np.stack(D, 1) - np.min(D, 0)[:, None]) / .014); k /= k.sum(1, keepdims=True); return sum(k[:, i:i + 1] * v for i, v in enumerate(P))
    return w
def crease(p, at, d, amp, wave, size): q = p - A(*at); return amp * np.cos(2 * np.pi * (q @ unit(d)) / wave) * np.exp(-(q * q).sum(1) / size ** 2)
def leaf(p, C, R, poly, thick, r):
    """A flat piece of cloth: a convex outline in the plane of R's first two columns, as thick as said, with soft edges."""
    q = (p - C) @ R; poly = np.array(poly, float); e = np.roll(poly, -1, 0) - poly; n = unit(np.stack([e[:, 1], -e[:, 0]], 1)); n = n if (n * (poly - poly.mean(0))).sum() > 0 else -n; d = np.max([(q[:, :2] - a) @ m for a, m in zip(poly, n)], 0) + r; h = np.abs(q[:, 2]) - thick / 2 + r; return np.sqrt(np.maximum(d, 0) ** 2 + np.maximum(h, 0) ** 2) + np.minimum(np.maximum(d, h), 0) - r
def ring(p, C, up, a, b, high, thick, flare=0.):
    """A band round the neck: an oval tube with soft edges, wider at the top by `flare`."""
    R = frame(up, A(0, 0, 1)); q = (p - C) @ R; s_ = 1 + flare * q[:, 1]; rad = np.sqrt((q[:, 0] / (a * s_)) ** 2 + (q[:, 2] / (b * s_)) ** 2); d = np.abs(rad - 1) * np.sqrt(a * b) - thick / 2 + .0025; h = np.abs(q[:, 1]) - high / 2 + .0025; return np.sqrt(np.maximum(d, 0) ** 2 + np.maximum(h, 0) ** 2) + np.minimum(np.maximum(d, h), 0) - .0025
def hand(f, side, way, palm, skin, curl=(20, 28, 24), spread=4., thumb=(.62, .70, .30), k=1.12, bare=0., tris=1200, arm=(.040, .028), sleeve=0.):
    """A hand with clear, round fingers. way: where they point, palm: where the palm looks. bare: how much of the arm shows, from the wrist to the elbow. sleeve: and how much above it."""
    q = 1 if side == "L" else -1; W, F_, U_ = f.J["hand" + side], f.J["fore" + side], f.J["arm" + side]; R = frame(A(*way), A(*palm)); c = np.broadcast_to(np.array(curl, float), (4, 3)) if np.ndim(curl) == 1 else np.array(curl, float); up = unit(F_ - W); bones = []
    for i, (x, l) in enumerate(((.0285, .064), (.0098, .071), (-.0090, .066), (-.0272, .052))):
        a, t = A(x, .074 - .004 * (i in (0, 3)), .001), 0.
        for j, (part_, rr) in enumerate(((.46, .0112), (.31, .0106), (.23, .0098))): t += np.radians(c[i, j]); s_ = np.sin(np.radians(spread)) * (1.5 - i) / 1.5; b = a + l * part_ * unit(A(s_, np.cos(t), np.sin(t))); bones.append((i, a, b, rr, rr * .95)); a = b
    ta = A(.026, .016, .006); t1 = ta + .038 * unit(A(*thumb)); t2 = t1 + .030 * unit(A(thumb[0] * .45, thumb[1] + .25, thumb[2] * 1.1))
    def g(p):
        u = ((p - W) @ R) / k * [-q, 1, 1]; d = smin(block(u, A(0, .040, 0), (.0375, .041, .0145), .0140), rod(u, A(0, -.02, 0), A(0, .02, 0), .0255, .0265), .022); d = smin(d, ell(u, A(.022, .026, .009), (.015, .024, .013)), .010); fingers = [np.full(len(p), 9.) for _ in range(4)]
        for i, a, b, r0, r1 in bones: fingers[i] = np.minimum(fingers[i], rod(u, a, b, r0, r1))
        for x in fingers: d = np.where(u[:, 1] < .088, smin(d, x, .009), smin(d, x, .0025))
        d = smin(d, smin(rod(u, ta, t1, .0140, .0124), rod(u, t1, t2, .0124, .0108), .003), .010) * k
        d = smin(d, rod(p, W, W + (F_ - W) * max(bare, .25), arm[1], lerp(arm[1], arm[0], max(bare, .25))), .016); return smin(d, rod(p, F_, F_ + (U_ - F_) * sleeve, arm[0], arm[0] * 1.08), .02) if sleeve else d
    def w(p): t = step(-.045, .012, ((p - W) @ R)[:, 1])[:, None]; o = (step(-.035, .035, (p - F_) @ unit(unit(U_ - F_) + unit(F_ - W))) if sleeve else np.zeros(len(p)))[:, None]; return t * f.bone("hand" + side, len(p)) + (1 - t) * ((1 - o) * f.bone("fore" + side, len(p)) + o * f.bone("arm" + side, len(p)))
    pts = np.array([W + (R @ (v * [-q, 1, 1])) * k for _, a, b, *_ in bones for v in (a, b)] + [W, W + (F_ - W) * max(bare, .25), *([F_ + (U_ - F_) * sleeve] if sleeve else [])] + [W + (R @ (v * [-q, 1, 1])) * k for v in (t1, t2)]); warm = np.clip(hexed(skin) * A(1.04, .74, .68), 0, 1)
    def col(p, n): u = ((p - W) @ R) / k; return mix(np.tile(hexed(skin), (len(p), 1)), warm, .30 * step(.085, .135, u[:, 1]))
    f.solid("hands", g, pts.min(0) - .080, pts.max(0) + .080, .0034, tris, col, .58, w, err=.0025)
def legs(f, colour, r=(.088, .066, .050), shoe="#2b2622", sole="#d8d2c6", rough=.85, hips=(.165, .095, .125)):
    """Trousers and shoes. Nobody looks at them for long."""
    J = f.J; T = [(J["thigh" + q], J["shin" + q], J["foot" + q]) for q in "LR"]
    def g(p):
        d = ell(p, J["hips"] + [0, -.005, -.01], hips)
        for a, b, c in T: d = smin(d, smin(rod(p, a, b, r[0], r[1]), smax(rod(p, b, c, r[1], r[2]), c[1] + .012 - p[:, 1], .008), .012), .03)
        return d
    pts = np.array([v for t in T for v in t]); f.solid("wear", g, pts.min(0) - .17, pts.max(0) + .17, .0085, 1100, hexed(colour), rough, lambda p: near_(f, p, [("thighL", "shinL"), ("shinL", "footL"), ("thighR", "shinR"), ("shinR", "footR")]))
    for q in "LR":
        c = J["foot" + q] * [1, 0, 1]; o = 1 if q == "L" else -1; R = frame(A(0, 1, 0), A(.16 * o, 0, 1)); f.solid("wear", lambda p, c=c, R=R: (lambda u: smax(smin(ell(u, A(0, .045, .075), (.045, .042, .085)), ell(u, A(0, .055, -.012), (.041, .062, .052)), .03), .018 - u[:, 1], .006))((p - c) @ R), c - [.14, .03, .14], c + [.14, .16, .22], .0065, 260, hexed(shoe), .45, "foot" + q); f.solid("wear", lambda p, c=c, R=R: (lambda u: smax(np.minimum(ell(u, A(0, .012, .072), (.050, .05, .092)), ell(u, A(0, .012, -.012), (.045, .05, .058))), np.abs(u[:, 1] - .010) - .010, .006))((p - c) @ R), c - [.14, .03, .14], c + [.14, .06, .22], .0065, 160, hexed(sole), .7, "foot" + q)
def near_(f, p, segs): D = np.stack([rod(p, f.J[a], f.J[b], .05) for a, b in segs], 1); i = D.argmin(1); w = np.zeros((len(p), len(BONES))); w[np.arange(len(p)), [B[segs[k][0]] for k in i]] = 1; return w
def on(g, x, y, z=.5):
    """The point of a shape somebody in front of it sees at x, y, and which way it faces there."""
    p = A(x, y, z)[None]
    for _ in range(40): p = p - [0, 0, 1] * np.clip(g(p), -.02, .05)[:, None] * .8
    return p[0], unit(grad(g, p))[0]
def collar(f, g, W, colour, C, size, up=.012, drop=.024, point=.040, gap=13, open_=.45, rough=.85, tris=1100, thick=.0080):
    """A shirt's collar: a sheet that lies on the neck and the shirt `g`, folded over on top, and runs out into two points in front. gap: degrees between them, open_: how fast they part on the way down."""
    C, (a, b) = A(*C), size; R = frame(A(0, 1, .24), A(0, 0, 1)); s_ = np.sqrt(a * b); under = lambda p: smin(g(p), (lambda q: (np.sqrt((q[:, 0] / a) ** 2 + (q[:, 2] / b) ** 2) - 1) * s_ + .55 * np.minimum(q[:, 1], .02))((p - C) @ R) * .85, .022)
    def f_(p):
        q = (p - C) @ R; th = np.degrees(np.arctan2(np.abs(q[:, 0]) / a, q[:, 2] / b)); y = up - q[:, 1]; out = np.sqrt((q[:, 0] / a) ** 2 + (q[:, 2] / b) ** 2) * s_; low = drop + .010 + point * step(75, 20, th); far = np.hypot(np.maximum(y, 0), np.maximum(out - s_ - .004, 0)); side = (gap + open_ * 1000 * np.maximum(y - .008, 0) - th) * s_ * .0175
        return smax(smax(smax(np.abs(under(p) - .002 - thick / 2) - thick / 2, far - low, .006), -y, .006), side, .005)
    f.solid("wear", f_, C - .19, C + .19, .0037, tris, hexed(colour), rough, W, err=.002)
def button(f, at, n, r=.0062, colour="#e8e2d4", W="chest", rough=.35, thick=.003): at = A(*at); R = frame(n, A(1, 0, .01)); f.solid("wear", lambda p: (lambda u: smax(np.hypot(u[:, 0], u[:, 2]) - r, np.abs(u[:, 1]) - thick, .002))((p - at) @ R), at - r * 1.6, at + r * 1.6, r / 3.4, 60, hexed(colour), rough, W, False)


def dad(f):
    H = Head(wide=1.01, jaw=.90, chin=1.08, cheek=.86, ridge=1., nose=1.10, nosew=1.05, ear=1.08, lip=.70, mouth=.036, curl=.0055, fold=.80, up=22, low=26, tilt=-3, neck=.052, bag=1.5, lines=1.3)
    head(f, H, "#e4a680", lips=.42, blush=.22, hair="#624630", brow=([(.017, .048), (.043, .055), (.080, .042)], [.0066, .0078, .0068, .0040], .0072))
    # Parted on the person's left: the big part goes over the top to the right and rises in front, the small one down the left side, the back is combed down.
    PX = .040; right = lambda p: step(PX + .012, PX - .050, p[:, 0]); over = lambda p: step(PX + .002, PX - .004, p[:, 0]); front = lambda p: step(-.205, -.150, p[:, 2]); high = lambda p: step(.10, .13, p[:, 1])
    thick = lambda p, az, el: .013 + right(p) * front(p) * (.024 * step(6, 44, el) * np.exp(-((az + 14) / 66) ** 2) + .006 * step(20, 60, el)) + .004 * step(110, 150, np.abs(az))
    flows = [(lambda p, a, e: p[:, 2] - .55 * p[:, 0] - .62 * (p[:, 1] - .10), .034, .0165, lambda p, a, e: over(p) * front(p)), (lambda p, a, e: p[:, 2] + .30 * p[:, 0] - .55 * (p[:, 1] - .10), .031, .0140, lambda p, a, e: (1 - over(p)) * front(p)), (lambda p, a, e: a, 24, .0140, lambda p, a, e: 1 - front(p))]
    body = combed(H, thick, line((0, .100), (16, .101), (36, .108), (50, .096), (60, .062), (70, .020), (78, -.010), (86, .018), (100, .030), (112, .0), (126, -.070), (180, -.098)), flows, soft=.018)
    hair(f, H, lambda p: body(p) + .0036 * np.exp(-((p[:, 0] - PX - .10 * np.minimum(p[:, 2] + .06, 0) ** 2 / .1) / .0055) ** 2) * high(p) * step(-.18, -.13, p[:, 2]), "#7d4f2e", tris=4600, rough=.62, grey=("#c2b8ab", lambda p: np.maximum(.95 * step(.092, .025, p[:, 1]) * step(-.15, -.11, p[:, 2]), .36 * (.5 + .5 * np.sin((p[:, 2] - .55 * np.abs(p[:, 0] - PX) - .62 * (p[:, 1] - .10)) * 230)) ** 2)))

    # A blue shirt over a bit of a belly, sleeves down, one button open.
    rows = [(.48, 0, .010, .158, .122, 2.3), (.55, 0, .000, .166, .134, 2.4), (.67, 0, -.030, .163, .134, 2.4), (.81, 0, -.050, .184, .120, 2.5), (.93, 0, -.050, .172, .100, 2.4), (1.005, 0, -.038, .105, .078, 2.2), (1.04, 0, -.032, .070, .070, 2.)]; r = (.066, .057, .046); S, T = sleeves(f, r, long=.92), trunk(f, rows, (.052, .064)); W = drape(f, rows, r)
    def cloth(p):
        d = smin(T(p), S(p), .028)
        for q in "LR": e = f.J["fore" + q]; d = d + crease(p, e + [0, .02, .03], (0, 1, .5), .0035, .036, .055)
        return d + crease(p, (.03, .55, .12), (.15, 1, 0), .0018, .050, .06)
    f.solid("wear", cloth, (-.40, .42, -.22), (.40, 1.16, .30), .0062, 3200, hexed("#466f9c"), .88, W)
    for q in "LR": a, b = f.J["fore" + q], f.J["hand" + q]; u = unit(b - a); e = b - u * .018; f.solid("wear", lambda p, a=a, e=e, u=u: smax(rod(p, a, e, .0505, .0500), np.abs((p - e) @ u + .012) - .022, .006), e - .10, e + .10, .0055, 420, hexed("#4d79a8"), .88, "fore" + q)
    collar(f, cloth, W, "#5381b2", (0, 1.040, -.028), (.060, .062))
    for y in (.955, .875, .795, .715): at, n = on(cloth, 0, y); button(f, at + n * .003, n, W=W)
    legs(f, "#39404d"); skin = "#e4a680"
    hand(f, "L", (-.28, -.20, 1), (0, -1, -.15), skin, (14, 22, 18)); hand(f, "R", (.22, -.20, 1), (0, -1, -.15), skin, (18, 26, 20))



def mum(f):
    H = Head(wide=.97, jaw=.74, chin=.86, cheek=.98, nose=.92, tip=(0, -.033, .0520), ear=.92, lip=1., mouth=.033, curl=.0050, up=28, low=28, tilt=3, neck=.042, hollow=.85, fold=.70, bag=.70)
    head(f, H, "#f0b896", lips=.62, lipc="#b8504c", blush=.34, hair="#5e2f1c", lash=.0019, brow=([(.019, .049), (.046, .057), (.080, .046)], [.0040, .0050, .0044, .0022], .0052))
    # A bob: one solid body, neck and all, that falls from a parting on her right down to the jaw and turns in a little there. The fringe sweeps over to her left.
    PX = -.036; O = A(PX, .10, -.092); turn = lambda p: np.degrees(np.arctan2(p[:, 0] - O[0] * step(-.02, .12, p[:, 1]), p[:, 2] - O[2])); face = lambda p: step(-.075, -.030, p[:, 2])
    fall = lambda p: smax(loft(p, [(-.150, 0, -.098, .108, .090, 2.3), (-.120, 0, -.098, .125, .108, 2.3), (-.07, 0, -.096, .133, .120, 2.3), (.00, 0, -.090, .134, .132, 2.2), (.06, 0, -.086, .128, .134, 2.1), (.10, 0, -.084, .108, .114, 2.)]), p[:, 2] + .046 + .35 * np.maximum(-p[:, 1] - .07, 0) - .25 * np.maximum(p[:, 1], 0), .022)
    thick = lambda p, az, el: .020 + .012 * step(35, 75, el) + step(PX, PX + .01, p[:, 0]) * .010 * np.exp(-((az - 25) / 50) ** 2) * step(0, 45, el)
    sweep = lambda p: lock(p, FR, [.004, .020, .026, .026, .022, .010], TOP, .55, 16); FR = spot(H, curve(way(*np.array([(-22, 62), (2, 41), (28, 30), (50, 14), (62, -8), (68, -30)], float).T), 6), np.array([.004, .014, .015, .014, .013, .010])); other = lambda p: lock(p, FL, [.004, .018, .021, .018, .008], TOP, .55, 14); FL = spot(H, curve(way(*np.array([(-24, 60), (-40, 38), (-56, 18), (-65, -6), (-70, -30)], float).T), 5), np.array([.004, .012, .013, .012, .009]))
    flows = [(lambda p, a, e: turn(p), 27, .0135, lambda p, a, e: step(.150, .110, p[:, 1]) * (1 - face(p) * step(.0, .05, p[:, 1]))), (lambda p, a, e: np.abs(p[:, 0] - PX) * .5 + p[:, 2] * .9 + p[:, 1] * .5, .036, .0085, lambda p, a, e: step(-.10, -.06, p[:, 2]) * step(.055, .085, p[:, 1]))]
    body = combed(H, thick, line((0, .098), (30, .094), (52, .070), (62, .030), (72, -.06), (80, -.20)), flows, lambda p: smin(smin(fall(p), sweep(p), .006), other(p), .006), .018)
    hair(f, H, lambda p: body(p) + .0070 * np.exp(-((p[:, 0] - PX) / .0055) ** 2) * step(.11, .14, p[:, 1]) * step(-.20, -.13, p[:, 2]), "#7a3c24", tris=4600, rough=.60)
    # A dark red jumper with ribs at neck, wrists and hem, and a cable down the front.
    J, red = f.J, "#7c1f2b"; rows = [(.39, 0, .020, .150, .115, 2.3), (.50, 0, -.010, .140, .112, 2.3), (.62, 0, -.040, .138, .112, 2.3), (.73, 0, -.050, .146, .118, 2.3), (.83, 0, -.062, .130, .090, 2.3), (.885, 0, -.070, .088, .070, 2.2), (.910, 0, -.068, .062, .062, 2.)]; r = (.056, .049, .041); S, T = sleeves(f, r, long=.90), trunk(f, rows, (.045, .055)); W = drape(f, rows, r)
    base = lambda p: smin(T(p), S(p), .026) + sum(crease(p, J["fore" + q] + [0, .02, .03], (0, 1, .5), .0030, .034, .05) for q in "LR")
    f.solid("wear", base, (-.30, .30, -.23), (.30, 1.00, .27), .0060, 2800, hexed(red), .95, W)
    for x0 in (-.040, .040):
        for k in (0, np.pi): y = np.linspace(.46, .845, 44); a = (y - .46) * 2 * np.pi / .066 + k; H_ = [on(base, x0 + .0105 * np.sin(t), v) for t, v in zip(a, y)]; V, F = tube([v + n * (.0030 + .0045 * np.cos(t)) for (v, n), t in zip(H_, a)], np.tile(A(1., 0, 0), (44, 1)), np.full(44, .0100), np.full(44, .0070), 6); F = F if vol(V, F) > 0 else F[:, ::-1]; f.add("wear", V, F, normals(V, F), hexed("#86222f"), .95, W)
    for q in "LR":
        a, b = J["fore" + q], J["hand" + q]; u = unit(b - a); e = b - u * .010; X = frame(u, A(0, 1, .2)); f.solid("wear", lambda p, a=a, e=e, u=u, X=X: smax(rod(p, a, e, .0425, .0415) - .0016 * np.cos(14 * np.arctan2((p - e) @ X[:, 0], (p - e) @ X[:, 2])), np.abs((p - e) @ u + .014) - .024, .008), e - .09, e + .09, .0042, 460, hexed(red) * .92, .95, "fore" + q, err=.002)
    f.solid("wear", lambda p: ring(p, A(0, .918, -.066), A(0, 1, .34), .062, .064, .030, .019, .30), (-.12, .84, -.17), (.12, 1.0, .05), .0045, 520, hexed("#6c1a25"), .95, W, err=.002)
    legs(f, "#4b5468", (.074, .056, .042), "#5a3b2c")
    skin = "#f0b896"; hand(f, "L", (-.90, -.10, .42), (-.15, -.55, -.82), skin, (22, 30, 22), k=.98, arm=(.034, .024)); hand(f, "R", (.90, .02, .40), (.10, -.50, -.86), skin, (26, 34, 24), k=.98, arm=(.034, .024))



def coat(f, g, W, colour, r, long, y0, wide, lap, hem, rough=.82, tris=2300, box=None):
    """A jacket over the trunk g: open in front above the button at y0, `wide` at the neck, with lapels. lap: outline of the left one, widths by height."""
    S = sleeves(f, r, long=long); full = lambda p: smin(g(p) - .013, S(p), .026); w = lambda y: .002 + wide * np.clip((y - y0) / (f.J["neck"][1] - .02 - y0), 0, 1) ** .85 + .10 * np.maximum(y0 - y, 0); body = lambda p: smax(smax(full(p), np.where(p[:, 2] > f.J["neck"][2] - .022, w(p[:, 1]) - np.abs(p[:, 0]), -.05), .007), hem - p[:, 1], .008); lo, hi = box; f.solid("wear", body, lo, hi, .0062, tris, hexed(colour), rough, W)
    ys, xs = zip(*lap)
    def flap(p): x, y = np.abs(p[:, 0]), p[:, 1]; return smax(smax(smax(np.abs(full(p) - .0055) - .0045, (x - np.interp(y, ys, xs)) * .75, .004), w(y) - .001 - x, .004), np.maximum(np.maximum(y0 - y, y - ys[-1]), .02 - p[:, 2]), .004)
    f.solid("wear", flap, (-.13, y0 - .02, 0), (.13, ys[-1] + .02, hi[2]), .0038, 560, np.clip(hexed(colour) * 1.06 + .01, 0, 1), rough, W, err=.002)
    collar(f, full, W, colour, f.J["neck"] + [0, .006, .004], (.066, .068), up=.014, drop=.026, point=-.010, gap=48, open_=.9, rough=rough, tris=500, thick=.0085); return full
def cord(f, g, pts, r, off, colour, W, rough=.4, n=34, m=6):
    """Something round that lies on a shape: points in front of it are pushed onto it."""
    C = curve(pts, n); C = onto(lambda p: g(p) - off, C, 6, .02); V, F = tube(C, np.tile(A(.3, .1, 1.), (n, 1)), np.full(n, r), np.full(n, r), m); F = F if vol(V, F) > 0 else F[:, ::-1]; f.add("wear", V, F, normals(V, F), hexed(colour), rough, W); return C
def slab(half, r):
    """A box with narrow slanted edges, so that its faces stay flat in the light."""
    h = np.array(half, float); C = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float); V = np.array([c * (h - r + r * np.eye(3)[k]) for c in C for k in range(3)]); N = np.array([c * np.eye(3)[k] for c in C for k in range(3)]); F = []
    def face(ids): m = V[ids].mean(0); n = np.cross(V[ids[1]] - V[ids[0]], V[ids[2]] - V[ids[0]]); ids = ids if n @ m > 0 else ids[::-1]; F.extend((ids[0], ids[i], ids[i + 1]) for i in range(1, len(ids) - 1))
    at = lambda c, k: int(np.flatnonzero((C == c).all(1))[0]) * 3 + k
    for k in range(3):
        a, b = [x for x in range(3) if x != k]
        for q in (-1, 1):
            def c(u, v): w = np.zeros(3); w[k], w[a], w[b] = q, u, v; return w
            face([at(c(-1, -1), k), at(c(1, -1), k), at(c(1, 1), k), at(c(-1, 1), k)])
            for v in (-1, 1): w = np.zeros(3); w[a], w[b] = q, v; lo, hi = w.copy(), w.copy(); lo[k], hi[k] = -1, 1; face([at(lo, a), at(hi, a), at(hi, b), at(lo, b)])
    for i in range(8): face([i * 3, i * 3 + 1, i * 3 + 2])
    return V, np.array(F), N
def plate(f, at, n, half, r, colour, W, rough=.5, up=(0, 1, 0)): z = unit(n); x = unit(np.cross(A(*up), z)); R = np.stack([x, np.cross(z, x), z], 1); V, F, N = slab(half, r); f.add("wear", A(*at) + V @ R.T, F, N @ R.T, hexed(colour), rough, W)


def doctor(f):
    H = Head(wide=.96, jaw=.70, chin=.84, cheek=.97, nose=.94, nosew=1.10, tip=(0, -.035, .0495), ear=.92, lip=.85, mouth=.032, curl=.0035, up=25, low=25, tilt=5, neck=.042, hollow=.88, deep=.86, fold=.55, bag=.55)
    head(f, H, "#edbf9b", lips=.62, lipc="#b04f49", blush=.26, hair="#2a211f", lash=.0019, brow=([(.019, .047), (.046, .053), (.082, .045)], [.0040, .0050, .0044, .0024], .0050))
    # Combed back from the forehead into a bun, high enough that somebody who lies in front of her still sees it, held by a band.
    K = spot(H, way(np.array([180.]), np.array([66.])), .034)[0]; ax = unit(K - TOP); X = unit(np.cross(A(1, 0, 0), ax)); Y = np.cross(ax, X); spin = lambda p: np.degrees(np.arctan2((p - TOP) @ Y, (p - TOP) @ X))
    knot = lambda p: (lambda q: norm(q) - .051 - .0040 * np.sin(3 * np.arctan2(q @ Y, q @ X) + 120 * norm(q - ax * (q @ ax)[:, None]) + 2))(p - K - ax * .012)
    wisps = [strand(H, [(q * 58, 22), (q * 69, 6), (q * 73, -14), (q * 66, -36)], [.006, .008, .009, .013], [.008, .010, .008, .002], n=10) for q in (1, -1)]
    body = combed(H, lambda p, a, e: .0125 + .006 * step(20, 70, e), line((0, .100), (30, .097), (52, .080), (66, .040), (76, .012), (88, .022), (100, .020), (115, -.030), (135, -.070), (180, -.078)), [(lambda p, a, e: spin(p), 17, .0080, lambda p, a, e: step(.95, .75, (unit(p - TOP) @ ax)) * step(.03, .07, np.hypot(p[:, 0], p[:, 2] + .084)))])
    hair(f, H, lambda p: smin(smin(body(p), knot(p), .006), np.minimum(wisps[0](p), wisps[1](p)), .004), "#2e2422", tris=4600, rough=.42, light=.16, grey=("#8f8a86", lambda p: .55 * np.exp(-((np.abs(p[:, 0]) - .088) / .014) ** 2 - ((p[:, 2] + .035) / .035) ** 2) * step(-.02, .03, p[:, 1])))
    q = np.linspace(0, 2 * np.pi, 25)[:-1]; C = K - ax * .026; ringed = lambda p: (lambda v: np.hypot(np.hypot(v @ X, v @ Y) - .030, v @ ax) - .0075)(p - C); V, F, N = mesh(ringed, C - .06, C + .06, .0045, 360); f.onhead("wear", V, F, N, hexed("#35606e"), .7)
    for q in (1, -1): c = A(q * .1155, -.047, -.070); V, F, N = mesh(lambda p, c=c: ball(p, c, .0062), c - .014, c + .014, .0028, 90); f.onhead("wear", V, F, N, hexed("#d9b25a"), .25)
    # A pale blue blouse, a white coat, a stethoscope, a badge, and a board with papers under the left arm.
    J = f.J; rows = [(.80, 0, .012, .152, .112, 2.3), (.90, 0, -.002, .134, .102, 2.3), (1.00, 0, .000, .136, .108, 2.3), (1.10, 0, .008, .146, .118, 2.3), (1.21, 0, .018, .128, .088, 2.3), (1.272, 0, .032, .084, .068, 2.2), (1.30, 0, .040, .058, .058, 2.)]; r = (.062, .056, .050); T = trunk(f, rows, (.045, .054)); W = drape(f, rows, r)
    f.solid("wear", T, (-.24, .72, -.18), (.24, 1.42, .25), .0065, 600, hexed("#86b4d6"), .85, W); collar(f, T, W, "#9cc6e4", (0, 1.302, .040), (.054, .056), up=.010, drop=.004, point=.044, open_=.6, tris=520, thick=.0065)
    white = "#eceff0"; full = coat(f, T, W, white, r, .90, 1.045, .062, [(1.045, .004), (1.13, .062), (1.185, .092), (1.192, .070), (1.215, .084), (1.27, .078), (1.30, .074)], .56, box=((-.34, .46, -.22), (.34, 1.42, .34)))
    skirt = lambda p: loft(p, [(.50, 0, .012, .188, .140, 2.4), (.70, 0, .012, .182, .138, 2.4), (.86, 0, .008, .165, .127, 2.4), (.93, 0, .000, .150, .117, 2.3), (.98, 0, .000, .132, .100, 2.3)]); f.solid("wear", lambda p: smax(skirt(p), np.where(p[:, 2] > 0, .004 + .09 * np.maximum(1.0 - p[:, 1], 0) - np.abs(p[:, 0]), -.05), .008), (-.24, .42, -.18), (.24, 1.02, .22), .0080, 700, hexed(white), .82, W)
    C = cord(f, full, [(.048, 1.115, .20), (.066, 1.20, .16), (.075, 1.285, .08), (.055, 1.325, -.01), (0, 1.335, -.045), (-.055, 1.325, -.01), (-.075, 1.285, .08), (-.068, 1.19, .17), (-.052, 1.10, .20), (-.050, 1.05, .20)], .0062, .0125, "#25292e", W); p0, n0 = on(full, *C[-1][:2]); f.solid("wear", lambda p, c=p0 + n0 * .012, R=frame(n0, A(1, 0, .01)): (lambda u: smax(np.hypot(u[:, 0], u[:, 2]) - .021, np.abs(u[:, 1]) - .007, .004))((p - c) @ R), p0 - .05, p0 + .05, .0034, 160, hexed("#c3c9ce"), .25, W, False)
    for t in (-1, 1): a = C[0]; f.solid("wear", lambda p, a=a, t=t: lock(p, [a, a + [.006 * t, -.020, .006], a + [.016 * t, -.045, .004], a + [.012 * t, -.062, .006]], [.0042, .0038, .0038, .0060], n=8), a - .09, a + .09, .0030, 120, hexed("#c3c9ce"), .25, W, False)
    b, n = on(full, .098, 1.125); plate(f, b + n * .004, n, (.020, .027, .0025), .002, "#f7f8f8", W); plate(f, b + n * .0065 + [0, .015, 0], n, (.019, .008, .0022), .0015, "#2f7c8f", W); plate(f, b + n * .0065 + [-.009, -.007, 0], n, (.007, .009, .0022), .0015, "#e2b08c", W)
    legs(f, "#3a4558", (.074, .058, .045), "#e9ebec", hips=(.128, .08, .092)); skin = "#edbf9b"
    up, face = unit(A(.10, .66, -.62)), unit(A(-.10, .62, .66)); at = J["handL"] + [.004, .040, .048]
    for half, off, c, k in (((.078, .104, .0045), 0, "#8a5a36", .55), ((.070, .093, .0030), -.0070, "#f4f2ea", .9), ((.030, .012, .0060), -.0110, "#aeb4ba", .3)): plate(f, at + face * off + (up * .102 if off < -.01 else 0), face, half, .0022, c, "handL", k, up)
    hand(f, "L", (-.72, .30, .10), (-.06, .30, -.95), skin, ((30, 26, 16),) * 4, k=1.0, arm=(.036, .026), thumb=(.45, .75, .75)); hand(f, "R", (.42, .55, .72), (.88, -.10, -.40), skin, ((38, 44, 30), (44, 48, 34), (56, 56, 40), (62, 60, 44)), k=1.0, arm=(.036, .026), thumb=(.55, .75, .62))
    c = J["handR"] + unit(A(.42, .55, .72)) * .082 + [.030, .005, -.010]; d = unit(A(-.35, .80, -.50)); f.solid("wear", lambda p: smin(rod(p, c - d * .058, c + d * .070, .0048), rod(p, c - d * .074, c - d * .058, .0012, .0046), .002), c - .10, c + .10, .0030, 160, hexed("#244a86"), .3, "handR")


def gus(f):
    H = Head(wide=1.05, jaw=1.00, chin=1.16, cheek=.90, ridge=1.1, nose=1.18, nosew=1.28, tip=(0, -.036, .0520), ear=1.16, lip=1.05, mouth=.038, curl=.0085, up=26, low=27, tilt=0, neck=.062, fold=.45, bag=.5, hollow=.9, skull=.98)
    head(f, H, "#744430", lips=.60, lipc="#8f4a44", blush=.20, hair="#6b6763", shadow="#3a1614", brow=([(.017, .050), (.046, .055), (.086, .043)], [.0076, .0088, .0078, .0046], .0082))
    hair(f, H, cap(H, .0045, line((0, .096), (28, .094), (48, .084), (60, .050), (70, .018), (77, .000), (86, .024), (100, .032), (114, .0), (128, -.060), (180, -.085)), .02), "#5f5a55", tris=2200, rough=.9, light=.06)
    # A red T-shirt over a big chest, dark overalls with a bib, straps and brass buckles.
    J = f.J; rows = [(.92, 0, .000, .185, .150, 2.4), (1.02, 0, -.005, .198, .168, 2.4), (1.14, 0, -.018, .204, .166, 2.4), (1.26, 0, -.022, .208, .146, 2.4), (1.365, 0, -.012, .180, .112, 2.3), (1.425, 0, .000, .115, .086, 2.2), (1.448, 0, .008, .080, .078, 2.)]; r = (.086, .074, .056); T = trunk(f, rows, (.066, .082)); W = drape(f, rows, r); S = sleeves(f, r, long=-.18); red = lambda p: smin(T(p), S(p), .035)
    f.solid("wear", red, (-.44, .84, -.24), (.44, 1.62, .24), .0070, 2600, hexed("#a62019"), .9, W); f.solid("wear", lambda p: ring(p, A(0, 1.456, .012), A(0, 1, .34), .080, .080, .024, .015, .3), (-.14, 1.36, -.13), (.14, 1.56, .15), .0046, 520, hexed("#8c1a15"), .9, W, err=.002)
    for q in "LR": a, b = J["arm" + q], J["fore" + q]; e = b + (a - b) * .20; u = unit(b - a); f.solid("wear", lambda p, a=a, b=b, e=e, u=u: smax(smax(rod(p, a, b, .0895, .0790), (p - e) @ u, .005), -((p - e) @ u) - .020, .005), e - .13, e + .13, .0062, 380, hexed("#8c1a15"), .9, "arm" + q)
    dark = "#2c3340"; bib = lambda y: np.interp(y, [1.10, 1.16, 1.20, 1.30, 1.325], [.30, .195, .135, .120, .112])
    f.solid("wear", lambda p: smax(smax(T(p) - .011, np.where(p[:, 2] > 0, np.abs(p[:, 0]) - bib(p[:, 1]), np.where(p[:, 1] > 1.10, .3, -.1)), .008), np.maximum(p[:, 1] - 1.325, .80 - p[:, 1]), .008), (-.26, .74, -.22), (.26, 1.38, .22), .0068, 2000, hexed(dark), .85, W)
    f.solid("wear", lambda p: smax(smax(np.abs(T(p) - .0145) - .0045, np.abs(p[:, 0]) - .062, .004), np.maximum(np.abs(p[:, 1] - 1.235) - .042, -p[:, 2]), .006), (-.09, 1.17, 0), (.09, 1.30, .22), .0046, 300, hexed("#363f4f"), .85, W)
    for q in (1, -1):
        band = lambda p, q=q: smax(np.abs(red(p) - .0065) - .0050, np.abs(p[:, 0] - q * (.082 + .10 * np.maximum(1.30 - p[:, 1], 0) * (p[:, 2] < 0) * -1)) - .0185, .005); f.solid("wear", lambda p, band=band: smax(band(p), np.where(p[:, 2] > 0, 1.285, 1.08) - p[:, 1], .006), ((q * .082) - .07, 1.04, -.24), ((q * .082) + .07, 1.56, .24), .0050, 620, hexed(dark), .85, W)
        b, n = on(red, q * .082, 1.300); plate(f, b + n * .013, n, (.022, .017, .0035), .003, "#d3a544", W, .3); button(f, b + n * .015 + [0, -.022, 0], n, .0095, "#d3a544", W, .3, .004)
    legs(f, dark, (.105, .078, .062), "#3b2a20"); skin = "#744430"
    hand(f, "L", (-.35, -.05, 1), (0, -1, -.1), skin, (16, 22, 18), k=1.28, bare=1., sleeve=.55, arm=(.062, .040), tris=1700); hand(f, "R", (.10, -1, .28), (.95, 0, .2), skin, (18, 26, 20), k=1.28, bare=1., sleeve=.55, arm=(.062, .040), tris=1700)


def voice(f):
    H = Head(wide=.98, jaw=.94, chin=1.16, cheek=.84, ridge=.9, nose=1.05, nosew=.95, tip=(0, -.036, .0560), ear=1., lip=.68, mouth=.035, curl=.0048, up=26, low=27, tilt=1, neck=.048, fold=.40, bag=.3, skull=1.02)
    head(f, H, "#e2a681", lips=.42, blush=.18, hair="#6a655f", brow=([(.018, .050), (.045, .057), (.080, .046)], [.0054, .0064, .0056, .0032], .0062))
    # Grey, swept straight back from a high forehead.
    thick = lambda p, a, e: .013 + .017 * step(10, 46, e) * np.exp(-(a / 70) ** 2) * step(92, 60, e)
    comb = [(lambda p, a, e: np.degrees(np.arctan2(p[:, 0], p[:, 1] + .03 - .10 * step(0, -.2, p[:, 2] + .06))), 19, .0085, lambda p, a, e: step(6, 24, e) * step(-.235, -.17, p[:, 2])), (lambda p, a, e: p[:, 1] - .45 * p[:, 2], .031, .0080, lambda p, a, e: step(26, 8, e) * step(.05, .085, np.abs(p[:, 0])) * step(-.20, -.16, p[:, 2])), (lambda p, a, e: a, 22, .0080, lambda p, a, e: step(-.16, -.20, p[:, 2]) * step(40, 20, e))]
    hair(f, H, combed(H, thick, line((0, .101), (22, .098), (42, .088), (56, .062), (68, .020), (76, -.008), (86, .022), (100, .030), (112, .0), (126, -.066), (180, -.092)), comb), "#8d8881", tris=4600, rough=.5, grey=("#c9c5be", lambda p: .7 * step(.06, .0, p[:, 1]) * step(-.13, -.10, p[:, 2])))
    # A headset, a dark suit, a white shirt, a striped tie.
    ear = A(.1165 * .98 + .012, -.012, -.086); a = np.linspace(-1, 1, 25) * np.radians(97); top = lambda t: np.c_[np.sin(t) * .150, .010 + np.cos(t) * .190 - .010, np.full(len(t), -.088)]; V, F = tube(top(a), np.tile(A(0, 0, 1.), (25, 1)), np.full(25, .0125), np.full(25, .0050), 6, 3.); F = F if vol(V, F) > 0 else F[:, ::-1]; f.onhead("wear", V, F, normals(V, F), hexed("#1c1f24"), .4)
    for q in (1, -1):
        for x, rad, w_, c, k in ((.010, .041, .014, "#2b2f36", .85), (.026, .036, .010, "#16181c", .35)): o = ear * [q, 1, 1] + [q * x, 0, 0]; V, F, N = mesh(lambda p, o=o, rad=rad, w_=w_: (lambda v: smax(np.hypot(v[:, 1], v[:, 2]) - rad, np.abs(v[:, 0]) - w_, .010))(p - o), o - .07, o + .07, .0050, 260); f.onhead("wear", V, F, N, hexed(c), k)
    P = curve([(.140, -.020, -.070), (.138, -.060, -.020), (.105, -.105, .040), (.060, -.112, .072)], 20); V, F = tube(P, np.tile(A(0, 1., 0), (20, 1)), np.full(20, .0036), np.full(20, .0036), 6); F = F if vol(V, F) > 0 else F[:, ::-1]; f.onhead("wear", V, F, normals(V, F), hexed("#1c1f24"), .4); V, F, N = mesh(lambda p: ell(p, P[-1], (.0150, .0115, .0115)), P[-1] - .03, P[-1] + .03, .0032, 200); f.onhead("wear", V, F, N, hexed("#24272d"), .95)
    J = f.J; rows = [(.47, 0, .000, .158, .120, 2.3), (.60, 0, -.010, .152, .118, 2.4), (.74, 0, -.012, .160, .122, 2.4), (.86, 0, -.002, .168, .114, 2.5), (.965, 0, .012, .150, .092, 2.4), (1.030, 0, .024, .098, .074, 2.2), (1.062, 0, .030, .066, .066, 2.)]; r = (.067, .058, .049); T = trunk(f, rows, (.052, .064)); W = drape(f, rows, r)
    f.solid("wear", T, (-.27, .40, -.18), (.27, 1.20, .22), .0065, 600, hexed("#eef0f3"), .85, W); collar(f, T, W, "#f6f7f9", (0, 1.066, .034), (.061, .062), up=.012, drop=.006, point=.042, gap=10, open_=.55, tris=560)
    full = coat(f, T, W, "#262b36", r, .93, .815, .058, [(.815, .004), (.88, .060), (.955, .098), (.962, .074), (.985, .090), (1.03, .082), (1.065, .076)], .47, box=((-.40, .38, -.22), (.40, 1.20, .43)))
    for q in "LR": a, b = J["fore" + q], J["hand" + q]; u = unit(b - a); e = b + u * .004; f.solid("wear", lambda p, a=a, e=e, u=u: smax(rod(p, a, e, .043, .043), np.abs((p - e) @ u + .02) - .022, .005), e - .09, e + .09, .0050, 300, hexed("#f6f7f9"), .85, "fore" + q)
    width = lambda y: np.interp(y, [.80, 1.030, 1.036, 1.066], [.033, .0165, .0215, .0255]); base = lambda x, y: on(T, x, y); V, F, C, k, y = [], [], [], 0, .80; m = np.array([-1, -.96, -.5, 0, .5, .96, 1]); offs = np.array([-.004, .0065, .0100, .0112, .0100, .0065, -.004])
    while y < 1.062:
        y1 = min(y + .0135, 1.066); at = [[base(v * width(z + v * .010), z + v * .010 * (z < 1.02)) for v in m] for z in (y, y1)]; o = len(V); V += [p + n * d for row in at for (p, n), d in zip(row, offs)]; C += [hexed(("#8f1d22", "#d9d4c8")[k % 2] if y < 1.03 else "#8f1d22")] * 14; F += [t for i in range(6) for t in ((o + i, o + i + 1, o + i + 8), (o + i, o + i + 8, o + i + 7))]; y, k = y1, k + 1
    V, F = np.array(V), np.array(F); f.add("wear", V, F, normals(V, F), np.array(C), .55, W)
    b, n = on(full, 0.008, .795); button(f, b + n * .004, n, .0095, "#15181e", W); b, n = on(full, .092, .925); plate(f, b + n * .004, n, (.021, .0075, .003), .002, "#f6f7f9", W, .8)
    legs(f, "#262b36", (.086, .064, .050), "#17191d"); skin = "#e2a681"
    hand(f, "L", (-.86, .0, .50), (-.10, -1, .0), skin, (16, 20, 14), k=1.10); hand(f, "R", (.86, .10, .50), (.10, -1, .0), skin, (18, 24, 16), k=1.10)


JOINTS = dict(
    dad=dict(hips=(0, .505, -.003), spine=(0, .61, -.049), chest=(0, .735, -.075), neck=(0, 1.035, -.030), head=(0, 1.135, -.010), clavL=(.024, .98, -.030), armL=(.190, .955, -.040), foreL=(.318, .750, .020), handL=(.240, .655, .235), clavR=(-.024, .98, -.030), armR=(-.190, .955, -.040), foreR=(-.313, .747, .025), handR=(-.222, .660, .240), thighL=(.105, .505, -.003), shinL=(.225, .530, .4025), footL=(.245, .081, .421), thighR=(-.105, .505, -.003), shinR=(-.215, .532, .407), footR=(-.225, .085, .344)),
    mum=dict(hips=(0, .4466, .018), spine=(0, .53, -.030), chest=(0, .664, -.043), neck=(0, .925, -.068), head=(0, 1.035, -.045), clavL=(.022, .872, -.060), armL=(.142, .848, -.055), foreL=(.190, .655, .040), handL=(.062, .610, .205), clavR=(-.022, .872, -.060), armR=(-.142, .848, -.055), foreR=(-.195, .655, .036), handR=(-.070, .602, .205), thighL=(.090, .4466, .018), shinL=(.140, .470, .368), footL=(.170, .070, .356), thighR=(-.090, .4466, .018), shinR=(-.150, .470, .366), footR=(-.185, .072, .406)),
    doctor=dict(hips=(0, .836, .012), spine=(0, .93, -.005), chest=(0, 1.063, .005), neck=(0, 1.300, .034), head=(0, 1.405, .058), clavL=(.022, 1.245, .024), armL=(.146, 1.222, .020), foreL=(.222, 1.020, .060), handL=(.128, .985, .255), clavR=(-.022, 1.245, .024), armR=(-.146, 1.222, .020), foreR=(-.228, 1.020, .070), handR=(-.150, 1.020, .270), thighL=(.088, .836, .012), shinL=(.100, .474, .040), footL=(.105, .081, .010), thighR=(-.088, .836, .012), shinR=(-.100, .474, .042), footR=(-.105, .077, .040)),
    gus=dict(hips=(0, .957, -.004), spine=(0, 1.065, -.020), chest=(0, 1.188, -.025), neck=(0, 1.465, .006), head=(0, 1.570, .030), clavL=(.026, 1.400, -.004), armL=(.222, 1.372, -.006), foreL=(.325, 1.165, .080), handL=(.262, 1.040, .300), clavR=(-.026, 1.400, -.004), armR=(-.222, 1.372, -.006), foreR=(-.305, 1.130, .025), handR=(-.300, .885, .110), thighL=(.115, .957, -.004), shinL=(.128, .555, .027), footL=(.124, .085, -.020), thighR=(-.115, .957, -.004), shinR=(-.121, .555, .028), footR=(-.115, .081, .025)),
    voice=dict(hips=(0, .530, -.004), spine=(0, .636, -.020), chest=(0, .764, -.012), neck=(0, 1.060, .026), head=(0, 1.160, .048), clavL=(.024, 1.005, .012), armL=(.184, .982, .008), foreL=(.278, .800, .130), handL=(.125, .795, .335), clavR=(-.024, 1.005, .012), armR=(-.184, .982, .008), foreR=(-.282, .802, .134), handR=(-.130, .795, .325), thighL=(.112, .530, -.004), shinL=(.200, .540, .410), footL=(.230, .071, .414), thighR=(-.112, .530, -.004), shinR=(-.200, .540, .410), footR=(-.230, .071, .414)),
)
WHO = dict(dad=(dad, (0, 1.224, .076), 1.06), mum=(mum, (0, 1.112, .034), 1.05), doctor=(doctor, (0, 1.490, .138), 1.05), gus=(gus, (0, 1.680, .120), 1.10), voice=(voice, (0, 1.246, .138), 1.06))

if __name__ == "__main__":
    out = os.path.abspath(sys.argv[1]); os.makedirs(out, exist_ok=True)
    for n in sys.argv[2:] or WHO: t = time.time(); make, eyes, big = WHO[n]; f = Figure(n, eyes, JOINTS[n], big); make(f); f.save(out); print(round(time.time() - t, 1), "s")
