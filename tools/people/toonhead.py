"""The heads of the people in the opening, for toon.py: drawn like a good cartoon, solid from every side.

Everything is measured from the middle between the eyes. The face is built with eyes and mouth shut and then cut open along the line where the lids and the lips meet.
Lids slide over the ball of the eye. The mouth opens like water round a plank: `flow` gives an oval hole at the lips and nothing at all further away.
"""
import numpy as np
from solid import *

EYE, LID = .0360, .0382  # the ball, and the lid on top of it
SPAN = np.radians(48)
BASE = dict(wide=1., jaw=1., chin=1., cheek=1., skull=1., nose=1., nosew=1., tip=(0, -.034, .0535), ear=1., ridge=0., muzzle=1., eyes=1., apart=.0490, tilt=2., up=29., low=29., lip=.6, mouth=.034, curl=.0040, fold=0., neck=.047, bag=0., hollow=.95, deep=1., lines=0.)
MOUTH = -.0835


class Head:
    def __init__(s, **k):
        s.k = dict(BASE, **k); s.c = A(s.k["apart"], 0, -.0045); s.turn = np.radians(9); s.lipz = None; s.lipz = float(onto(s.closed, A(0, MOUTH, .045)[None], 8)[0, 2])

    # --- the shape, both sides at once: x is always positive ---
    def skull(s, p):
        k = s.k; q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]; w = k["wide"]; d = ell(q, A(0, .046, -.084), (.1165 * w, .118 * k["skull"], .128)); d = smin(d, ell(q, A(0, -.052, -.046), (.089 * w * (.5 + .5 * k["jaw"]), .092, .086)), .06)
        d = smin(d, ball(q, A(.066 * w, -.083, -.048), .034 * k["jaw"]), .055); d = smin(d, ball(q, A(.059 * w, -.050, -.0065), .0395 * k["cheek"]), .045); d = smin(d, ell(q, A(0, -.123, .004), (.034 * k["chin"], .029, .034)), .04); d = smin(d, ell(q, A(0, -.079, .004), (.046, .036, .037 * k["muzzle"])), .035)
        if k["ridge"]: d = smin(d, lock(q, [[.012, .031, .034], [.045, .043, .031], [.082, .030, .004]], [.010 * k["ridge"], .012 * k["ridge"], .008 * k["ridge"]], n=7), .022)
        return d
    def closed(s, p):
        """Skin with everything shut, without ears and neck."""
        k = s.k; q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]; d = s.skull(p); d = smax(d, -ell(q, s.c + [.001, .003, .058], (.046, .033 * k["deep"], .037 * k["hollow"])), .022); d = smin(d, ball(q, s.c, LID * k["eyes"]), .0055)
        t = A(*k["tip"]); n = k["nose"]; d = smin(d, rod(q, A(0, .014, .030), t + [0, .006, -.006], .0085 * n, .0125 * n), .020); d = smin(d, ell(q, t, (.0175 * n * k["nosew"], .0150 * n, .0155 * n)), .010); d = smin(d, ell(q, t + [.0145 * n * k["nosew"], -.0055, -.0095], (.0095 * n * k["nosew"], .0088 * n, .0105 * n)), .007)
        if k["fold"]: d = d + k["fold"] * .0030 * np.exp(-(lock(q, [[.0255, -.034, .056], [.039, -.050, .050], [.049, -.068, .040], [.050, -.080, .034]], [0, 0], n=8) / .0065) ** 2)
        if k["bag"]: d = d + k["bag"] * .0028 * np.exp(-(lock(q, [[.026, -.036, .030], [.047, -.0435, .030], [.068, -.036, .020]], [0, 0], n=7) / .0055) ** 2)
        if k["lines"]: i = q[:, 2] > 0; d = d + i * k["lines"] * .0016 * sum(np.exp(-((q[:, 1] - y - .10 * q[:, 0] ** 1 * (.05 - q[:, 0]) * 10) / .0030) ** 2) * step(w_, w_ * .55, q[:, 0]) for y, w_ in ((.0680, .050), (.0795, .042)))
        if s.lipz is not None: l = k["lip"]; u = np.clip(q[:, 0] / k["mouth"], 0, 1.15); m = s.line(q[:, 0]); z = s.lipz - .020 * u ** 2; f = np.sqrt(np.maximum(1 - (u / 1.16) ** 2, 0)); a = np.sqrt((q[:, 1] - m - .0042 * l - .001) ** 2 + (q[:, 2] - z + .0035) ** 2) - (.0062 * l * f + .0004); b = np.sqrt((q[:, 1] - m + .0062 * l + .0005) ** 2 + (q[:, 2] - z + .0035) ** 2) - (.0082 * l * f + .0004); d = smin(d, np.maximum(a, q[:, 0] - k["mouth"] * 1.1), .008); d = smin(d, np.maximum(b, q[:, 0] - k["mouth"] * 1.0), .008)
        return d
    def ears(s, p):
        k = s.k; e = k["ear"]; q = np.abs(p) * [1, 0, 0] + p * [0, 1, 1]; c = A(.1165 * k["wide"] + .004, -.010, -.086); R = frame(A(.18, 1, -.16), A(.88, 0, .50)); u = (q - c) @ R; o = ell(u, A(0, 0, 0), (.0245 * e, .0375 * e, .0115)); o = smax(o, -ell(u, A(-.002, .004, .0125), (.0155 * e, .0260 * e, .0105)), .005); return smin(o, ell(u, A(.004, -.004, .001), (.0085, .012, .0065)), .006)
    def neck(s, p): r = s.k["neck"]; return rod(p, A(0, -.075, -.082), A(0, -.235, -.108), r, r * 1.12)
    def skin(s, p): return smin(smin(s.closed(p), s.ears(p), .008), s.neck(p), .030)
    def line(s, x):
        """Where the lips meet."""
        return MOUTH + s.k["curl"] * np.minimum(np.abs(np.asarray(x) / s.k["mouth"]), 1.4) ** 2

    # --- lids ---
    def polar(s, p, side):
        """Angles on the ball of an eye: along it, over it, and the distance from its middle."""
        q = p * [side, 1, 1] - s.c; a, b = np.cos(s.turn), np.sin(s.turn); x, z = q[:, 0] * a - q[:, 2] * b, q[:, 0] * b + q[:, 2] * a; r = norm(q); return np.arctan2(x, z), np.arcsin(np.clip(q[:, 1] / np.maximum(r, 1e-9), -1, 1)), r
    def back(s, al, ep, r, side): a, b = np.cos(s.turn), np.sin(s.turn); x, y, z = np.sin(al) * np.cos(ep) * r, np.sin(ep) * r, np.cos(al) * np.cos(ep) * r; return (np.stack([x * a + z * b, y, z * a - x * b], 1) + s.c) * [side, 1, 1]
    def rims(s, al, shut=0., wide=0., cheek=0., sad=0.):
        """The edge of the upper and of the lower lid, and where they meet."""
        k = s.k; t = np.clip(al / SPAN, -1, 1); b = np.radians(k["tilt"]) * t; c = b - np.radians(15) * (1 - t * t); f = lambda e, g: np.maximum(1 - np.abs(t) ** e, 0) ** g
        u = b + np.radians(k["up"] + 7 * wide - sad * (3 + 8 * t)) * f(2.5, .72); l = b - np.radians(k["low"] + 2 * wide - 9 * cheek) * f(2.3, .74); return lerp(u, c, shut), lerp(l, c, shut), c
    def lids(s, p, side, high, **pose):
        """Slides the lids of the shut face into a pose. high: which of the points belong to the upper one."""
        al, ep, r = s.polar(p, side); u, l, c = s.rims(al, **pose); T, B = np.radians(70), np.radians(-64); e = np.where(high, u + (T - u) * np.clip((ep - c) / (T - c), 0, 1), l + (B - l) * np.clip((ep - c) / (B - c), 0, 1)); go = (np.abs(al) < SPAN) & (ep < T) & (ep > B) & (r < LID * 1.6); w = np.where(go, step(LID * 1.5, LID * 1.12, r), 0); return s.back(al, lerp(ep, e, w), r, side), go

    # --- mouth ---
    def flow(s, p, high):
        w = s.k["mouth"]; v = (p[:, 1] - s.line(p[:, 0])) / w; v = np.where(high, np.maximum(v, 1e-5), np.minimum(v, -1e-5)); z = p[:, 0] / w + 1j * v; k = z - np.sqrt(z - 1) * np.sqrt(z + 1); m = step(-.075, -.02, p[:, 2]); return k.real * m, -k.imag * m
    def drop(s, p): d = s.neck(p) - .006 - s.closed(p); return step(-.040, -.138, p[:, 1]) * step(-.135, -.045, p[:, 2]) * step(-.012, .012, d)
    def speak(s, p, high, what):
        """How the skin moves when the mouth does something."""
        a, b = s.flow(p, high); w = s.k["mouth"]; o = np.zeros_like(p)
        if what == "open": H = .041; j = s.drop(p); o[:, 1] = H * (.5 * b - j); o[:, 0] = -.16 * w * a; o[:, 2] = -.30 * H * j
        if what == "round": g = np.minimum(a * a + b * b, 1); o[:, 0] = -.40 * w * a; o[:, 1] = .0055 * b; o[:, 2] = .0100 * g
        if what == "smile": o[:, 0] = .20 * w * a; o[:, 1] = .0125 * a * a + .0015 * b
        if what == "worry": o[:, 1] = -.0060 * a * a; o[:, 0] = -.08 * w * a
        return o
    def cheeks(s, p): return np.exp(-((np.abs(p[:, 0]) - .064) ** 2 + (p[:, 1] + .043) ** 2) / .024 ** 2) * step(-.05, 0, p[:, 2])


def cut(V, F, N, g, reg, snap):
    """Cuts a net along the line g = 0 where `reg` says so. snap(points) puts points onto the line. Gives the net and which points lie on the line."""
    V, N, F, g = list(V), list(N), F.copy(), np.where(reg, g, 9.); E = edges(F); r = reg[E].all(1); E = E[r]; L = np.median(norm(np.asarray(V)[E[:, 0]] - np.asarray(V)[E[:, 1]])); near = np.flatnonzero(reg & (np.abs(g) < .22 * L))
    for i in near:
        ring = F[(F == i).any(1)]
        if not any((g[t] == 0).sum() >= 2 for t in ring): g[i] = 0; V[i] = snap(V[i][None])[0]
    g = list(g); new = {}
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in new: t = g[a] / (g[a] - g[b]); new[k] = len(V); V.append(snap((V[a] + t * (V[b] - V[a]))[None])[0]); N.append(unit(N[a] + t * (N[b] - N[a]))); g.append(0.)
        return new[k]
    out = []; ok = lambda a, b: reg[a] and reg[b] and g[a] * g[b] < 0
    for t in F:
        t = [int(x) for x in t]; x = [ok(t[i], t[(i + 1) % 3]) for i in range(3)]
        if not any(x): out.append(t); continue
        if sum(x) == 1: i = x.index(True); a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; m = mid(a, b); out += [[a, m, c], [m, b, c]]
        else: i = x.index(False); a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; m, n = mid(b, c), mid(c, a); out += [[a, b, m], [a, m, n], [n, m, c]]
    return np.array(V), np.array(out), np.array(N), np.array(g)


def part(V, F, N, g, u):
    """Opens the net along its line for |u| < 1. Gives it back with the edge above and the edge below, ordered along the line, ends included."""
    on = np.flatnonzero(g == 0); on = on[np.argsort(u[on])]; inside = np.abs(u[on]) < .985; i = np.flatnonzero(inside); a, b = i[0] - 1, i[-1] + 1; assert a >= 0 and b < len(on) and inside[i[0]:i[-1] + 1].all(); e = {tuple(x) for x in edges(F)}; row = on[a:b + 1]; assert all((min(x, y), max(x, y)) in e for x, y in zip(row, row[1:])), "the line has a gap"
    low = {int(v): len(V) + k for k, v in enumerate(row[1:-1])}; V = np.concatenate([V, V[row[1:-1]]]); N = np.concatenate([N, N[row[1:-1]]]); under = np.array([min(g[t], key=lambda q: -abs(q)) < 0 for t in F]); F = F.copy()
    for t in np.flatnonzero(under): F[t] = [low.get(int(v), v) for v in F[t]]
    return V, F, N, row, np.array([row[0], *(low[int(v)] for v in row[1:-1]), row[-1]])
