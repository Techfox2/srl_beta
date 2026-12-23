"""python grip.py <out dir>: hands in gloves, closed round the grip of a steering wheel.

The hand is the MakeHuman one. It is held at the grip, then every finger bends joint by joint until it touches, the way a real one does.
After that it is thickened and smoothed into a glove, and a cuff is put over the wrist. Space: metres, x away from the middle of the wheel
(right hand), y up along the grip, z towards the driver, the grip runs through the origin.
"""
import json, os, subprocess, sys, tempfile
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE]
from human import *
from bag import Bag
import poses
import importlib.util as iu
_s = iu.spec_from_file_location("cars_pack", os.path.join(HERE, "..", "cars", "pack.py")); sys.path.append(os.path.join(HERE, "..", "cars")); cars = iu.module_from_spec(_s); _s.loader.exec_module(cars)
unit = lambda v: np.asarray(v, float) / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
wheel = lambda p: np.asarray(p) * [-.1, .1, -.1]  # source space to the space above; also its own way back but for the factor


def bar(p, a=.0150, b=.0190, n=2.6):
    """Distance to the grip: a rounded bar along y, a wide and b deep (half sizes). Exact enough close to it."""
    q = np.abs(p[..., [0, 2]]) / [a, b]; return ((q ** n).sum(-1) ** (1 / n) - 1) * min(a, b)


class Hand:
    """The right hand and a piece of the forearm, posed."""
    def __init__(self, way, palm, fore, shape=None, reach=.062):
        self.P = P = human(female=.3, muscle=.62, weight=.45) if shape is None else shape; self.r = r = poses.Rig(P); s = "R"
        A, B, C = r.j(f"upperarm01.{s}"), r.j(f"lowerarm01.{s}"), r.j(f"wrist.{s}"); src = lambda v: unit(np.asarray(v, float) * [-1, 1, -1]); w, pl, f = src(way), src(palm), src(fore)
        r.aim(f"lowerarm01.{s}", C - B, r.j(f"metacarpal1.{s}", "tail") - r.j(f"metacarpal4.{s}", "tail"), f, src((0, 1, .3))); r.hand(s, w, unit(pl - w * (pl @ w)))
        el, wr = joint(P, f"lowerarm01.{s}____head"), joint(P, f"wrist.{s}____head"); along = ((P - wr) @ unit(el - wr)) * .1; side = P[:, 0] < 0
        near = side & (((REGION == HAND) & (along < .03)) | (((REGION == FOREARM) | (REGION == HAND)) & (along < reach))); q = QUADS[near[QUADS].all(1)]; self.ids, inv = np.unique(q, return_inverse=True); self.F = inv.reshape(-1, 4); self.along = along[self.ids]; self.W = WEIGHTS[self.ids]; self.palm, self.way = unit(np.asarray(palm, float)), unit(np.asarray(way, float)); self.shift = np.zeros(3); self.t = {}
        self.bone = {f"{f}{k}": BI[f"finger{f}-{k}.{s}"] for f in range(1, 6) for k in (1, 2, 3)}
    def turns(self): return expand(self.P, {**self.r.t, **self.t})
    def points(self):
        M = pose(self.P, self.turns(), self.r.shift); return wheel(np.einsum("vb,bij,vj->vi", self.W, M[:, :3, :], np.c_[self.P[self.ids], np.ones(len(self.ids))])) + self.shift
    def spot(self, b, e="head"):
        M = pose(self.P, self.turns(), self.r.shift)[BI[b]]; return wheel(M[:3, :3] @ joint(self.P, f"{b}____{e}") + M[:3, 3]) + self.shift
    def axis(self):
        a, b = joint(self.P, "metacarpal1.R____tail"), joint(self.P, "metacarpal4.R____tail"); return unit(a - b)
    def bend(self, f, k, deg): self.t[f"finger{f}-{k}.R"] = rot(self.axis(), deg)
    def hold(self, sdf, skin=.0016, lift=.0):
        """Lays the palm against the bar, then closes finger by finger."""
        kn = np.mean([self.spot(f"metacarpal{i}.R", "tail") for i in (1, 2, 3, 4)], 0); self.shift -= kn + self.palm * .028 - self.way * .012 - [0, lift, 0]; W = self.W; flesh = (W[:, [BI[f"metacarpal{i}.R"] for i in (1, 2, 3, 4)] + [BI["wrist.R"]]].sum(1) > .5) & (self.along < .0)
        for _ in range(40):
            d = sdf(self.points()[flesh]).min() - skin
            if abs(d) < 2e-4: break
            self.shift += self.palm * np.clip(d, -.004, .004) * .8
        for f, most in ((2, (82, 95, 62)), (3, (84, 98, 64)), (4, (86, 100, 66)), (5, (88, 100, 66))):
            for k in (1, 2, 3):
                on = W[:, [self.bone[f"{f}{q}"] for q in range(k, 4)]].sum(1) > .6 if k < 3 else W[:, self.bone[f"{f}3"]] > .5; last = 0
                for a in np.arange(0, most[k - 1] + .1, 2.0):
                    self.bend(f, k, a)
                    if sdf(self.points()[on]).min() < skin: self.bend(f, k, last); break
                    last = a
    def thumb(self, sdf, goal, skin=.0016, seed=3, rounds=900):
        """Tries bends of the thumb until its tip lies at `goal` without going into the bar."""
        rng = np.random.default_rng(seed); W = self.W; on = W[:, [self.bone[f"1{k}"] for k in (1, 2, 3)]].sum(1) > .5; best, x = 1e9, np.zeros(5); step = np.array([26, 26, 20, 24, 22.])
        def put(x):
            self.t["finger1-1.R"] = rot((1, 0, 0), x[0]) @ rot((0, 1, 0), x[1]) @ rot((0, 0, 1), x[2]); e = self.nail; self.t["finger1-2.R"] = rot(e, x[3]); self.t["finger1-3.R"] = rot(e, x[4])
        a, b, c = (joint(self.P, f"finger1-{k}.R____head") for k in (1, 2, 3)); tip = joint(self.P, "finger1-3.R____tail"); self.nail = unit(np.cross(b - a, tip - c)) if np.linalg.norm(np.cross(unit(b - a), unit(tip - c))) > .05 else np.array([0, 1., 0])
        for i in range(rounds):
            y = x + rng.normal(size=5) * step * (1 if i < 200 else .35 if i < 600 else .1); put(y); p = self.points()[on]; d = sdf(p); t = self.spot("finger1-3.R", "tail"); lim = np.abs(y / [55, 55, 40, 50, 60]); bad = np.maximum(lim - 1, 0).sum()
            cost = np.linalg.norm(t - goal) * 60 + np.maximum(skin - d, 0).max() * 900 + abs(max(d[np.linalg.norm(p - t, axis=1) < .012].min(), 0) - skin) * 120 + bad * 6 + (lim ** 2).sum() * .12
            if cost < best: best, x = cost, y
        put(x); return best


def cc(V, F, at):
    """One step of Catmull-Clark on quads with open edges. `at`: more values per point that come along."""
    n = len(V); D = np.c_[V, at]; E = np.sort(np.concatenate([F[:, [i, (i + 1) % 4]] for i in range(4)]), 1); ue, inv, cnt = np.unique(E, axis=0, return_inverse=True, return_counts=True); inv = inv.ravel(); fp = D[F].mean(1); m = len(F); ef = np.zeros((len(ue), D.shape[1])); np.add.at(ef, inv, np.tile(fp, (4, 1))); mid = D[ue].mean(1); inner = cnt == 2; ep = np.where(inner[:, None], (mid * 2 + ef) / 4, mid)
    val = np.zeros(n); np.add.at(val, ue.ravel(), 1); fs, fc = np.zeros_like(D), np.zeros(n); np.add.at(fs, F.ravel(), np.repeat(fp, 4, 0)); np.add.at(fc, F.ravel(), 1); es = np.zeros_like(D); np.add.at(es, ue[:, 0], mid); np.add.at(es, ue[:, 1], mid); rim = np.zeros(n, bool); rim[ue[~inner].ravel()] = True
    vv = val[:, None]; vp = (fs / np.maximum(fc, 1)[:, None] + 2 * es / vv + (vv - 3) * D) / vv; bs, bc = np.zeros_like(D), np.zeros(n); np.add.at(bs, ue[~inner][:, 0], mid[~inner]); np.add.at(bs, ue[~inner][:, 1], mid[~inner]); np.add.at(bc, ue[~inner].ravel(), 1); two = rim & (bc == 2); vp[two] = (bs[two] / 2 + D[two]) / 2; vp[rim & ~two] = D[rim & ~two]
    e = inv.reshape(4, m).T + n; f = np.arange(m) + n + len(ue); Q = np.concatenate([np.stack([F[:, i], e[:, i], f, e[:, (i + 3) % 4]], 1) for i in range(4)]); D = np.concatenate([vp, ep, fp]); return D[:, :3], Q, D[:, 3:]


def tri(F): return np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])
def normals(V, T):
    n = np.zeros_like(V); f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); [np.add.at(n, T[:, k], f) for k in range(3)]; return unit(n)
def relax(V, F, w, rounds, keep=None):
    """Smooths without shrinking (a step in, a step out). w: how much per point."""
    E = np.unique(np.sort(np.concatenate([F[:, [i, (i + 1) % 4]] for i in range(4)]), 1), axis=0); c = np.zeros(len(V)); np.add.at(c, E.ravel(), 1)
    for _ in range(rounds):
        for k in (.55, -.57): s = np.zeros_like(V); np.add.at(s, E[:, 0], V[E[:, 1]]); np.add.at(s, E[:, 1], V[E[:, 0]]); V = V + (s / c[:, None] - V) * (w * k)[:, None]
    return V


def marks(h):
    """For every point of the hand at rest: how far round its finger it is (0 back .. 1 inside), and how far along (0 wrist .. 1 tip)."""
    P = h.P; p = P[h.ids]; j = lambda b, e="head": joint(P, f"{b}.R____{e}"); m1, m4 = j("metacarpal1", "tail"), j("metacarpal4", "tail"); wr = j("wrist"); mid = (m1 + m4) / 2; back = unit(np.cross(unit(m1 - m4), unit(mid - wr))); back = back * np.sign(back @ (p[h.along < 0].mean(0) - p[h.along < 0].mean(0) + back)); W = h.W; rows = np.arange(len(p))
    fing = np.stack([W[:, [h.bone[f"{f}{k}"] for k in (1, 2, 3)]].sum(1) for f in range(1, 6)], 1); which = fing.argmax(1); on = fing.max(1)
    def ring(o, ax, ref): d = p - o; d = d - np.outer(d @ ax, ax); r = unit(ref - ax * (ref @ ax)); return np.arccos(np.clip(unit(d) @ r, -1, 1)) / np.pi
    body = ring((wr + mid) / 2, unit(mid - wr), back); R = body.copy(); T = np.clip(((p - wr) @ unit(mid - wr)) / np.linalg.norm(mid - wr) * .5, 0, .5)
    for f in range(1, 6):
        a, b = j(f"finger{f}-1"), j(f"finger{f}-3", "tail"); q = j(f"finger{f}-2"); ref = back if f > 1 else unit(np.cross(unit(q - a), unit(m1 - m4))) * 1.0; ref = ref if f > 1 else back * .55 + unit(m1 - m4) * .85; ax = unit(b - a); s = which == f - 1; k = np.clip(on * 1.6 - .3, 0, 1) * s; R = R * (1 - k) + ring(a, ax, ref) * k; T = T * (1 - k) + (.5 + .5 * np.clip((p - a) @ ax / np.linalg.norm(b - a), 0, 1)) * k
    return R, T, back


def glove(h, thick=.0014):
    """Turns the posed hand into a glove with a cuff. Gives points, quads and per point: kind (0 glove, 1 cuff, 2 strap), round, along."""
    V, F = h.points(), h.F; R, T, _ = marks(h); n = normals(V, tri(F)); tipw = np.clip((T - .82) / .12, 0, 1); V = relax(V, F, np.clip(.35 + tipw * .65, 0, 1), 5); n = normals(V, tri(F)); up = np.clip(h.along / .03, 0, 1); up = up * up * (3 - 2 * up); V = V + n * (thick + up * .0045)[:, None]; at = np.stack([np.clip((h.along + .004) / .066, 0, 1), R, T], 1); return V, F, at


def hem(V, F, at, inner=.0022, deep=.016):
    """Turns the open end of the cuff inwards, so that it is a sleeve and not a sheet of paper."""
    E = np.concatenate([F[:, [i, (i + 1) % 4]] for i in range(4)]); k = np.sort(E, 1); _, inv, cnt = np.unique(k, axis=0, return_inverse=True, return_counts=True); E = E[cnt[inv.ravel()] == 1]; nxt = dict(E.tolist()); a = max(nxt, key=lambda q: at[q, 0]); loop = [a]
    while nxt[loop[-1]] != a: loop.append(nxt[loop[-1]])
    L = np.array(loop); mid = V[L].mean(0); ax = unit(np.cross(V[L] - mid, V[np.roll(L, -1)] - mid).sum(0)); ax = ax * np.sign(ax @ (mid - V.mean(0))); r = unit((V[L] - mid) - np.outer((V[L] - mid) @ ax, ax)); n, m = len(V), len(L); rings = [V[L] + ax * .0012 - r * .0004, V[L] + ax * .0014 - r * inner * .8, V[L] - r * inner * 1.3, V[L] - ax * deep - r * inner * 2.2]; V = np.concatenate([V, *rings]); at = np.concatenate([at] + [at[L]] * 4); idx = [L] + [n + m * i + np.arange(m) for i in range(4)]
    return V, np.concatenate([F] + [np.stack([np.roll(p, -1), p, q, np.roll(q, -1)], 1) for p, q in zip(idx, idx[1:])]), at


def pack(out, name, h, bare=False):
    """One hand with everything its shader needs, shaded together with the bar it holds."""
    V, F, at = glove(h); V, F, at = cc(V, F, at); V, F, at = hem(V, F, at); T = tri(F); N = normals(V, T); a = np.linspace(0, 2 * np.pi, 25); f = lambda v: np.sign(v) * np.abs(v) ** (2 / 2.6); q = np.stack([f(np.cos(a)) * .0145, f(np.sin(a)) * .0185], 1); wall = np.array([[[q[i, 0], y0, q[i, 1]], [q[j, 0], y0, q[j, 1]], [q[k, 0], y1, q[k, 1]]] for i in range(24) for (j, k, y0, y1) in ((i + 1, i + 1, -.08, .08), (i + 1, i, .08, -.08))])
    ao = cars.shade(V.astype(np.float32), N.astype(np.float32), np.concatenate([V[T], wall]).astype(np.float32), 128, .10); o = N / np.abs(N).sum(1, keepdims=True); neg = o[:, 2] < 0; xy = o[:, :2].copy(); xy[neg] = (1 - np.abs(o[neg][:, [1, 0]])) * np.where(o[neg][:, :2] >= 0, 1, -1); b = Bag()
    info = b.mesh("h", T, ("p", V, "h", 3, 5e-5), ("n", xy, "h", 2, 4e-3), ("ao", np.clip(ao, 0, 1) * 63, "b", 1, 1), ("k", np.clip(at, 0, 1) * 255, "b", 3, 1)); print(name, b.save(f"{out}/{name}.bin", wrist=[round(float(v), 5) for v in h.spot("wrist.R")]), "bytes", info)


def build(way=(-.30, .10, -.92), palm=(-1, 0, .22), fore=(-.20, .60, -.76), a=.0150, b=.0190, goal=(-.012, .050, .024)):
    h = Hand(way, palm, fore); f = lambda p: bar(p, a, b); h.hold(f); c = h.thumb(f, np.array(goal)); print("thumb", round(c, 3), "tip", h.spot("finger1-3.R", "tail").round(4), "wrist", h.spot("wrist.R").round(4)); return h


if __name__ == "__main__":
    pack(os.path.abspath(sys.argv[1]), "grip", build())
