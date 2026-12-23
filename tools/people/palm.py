"""python palm.py <out dir>: a bare right hand and its forearm, once closed round a tennis ball and once open under it.

The same hand and the same way of closing as in grip.py. Both poses have the same points in the same order, so the game can go from one to the other.
Space: metres, the middle of the held ball is the origin, y up out of the palm, z the way the fingers point, x away from the thumb.
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE]
from grip import *
# Which way the fingers point, the palm looks, and the forearm goes from the elbow to the wrist. The ball lies a little on the side of the thumb.
BALL, WAY, PALM, FORE, MID = .0335, (.0, .14, 1), (.0, 1, -.14), (-.24, .92, .30), np.array([-.007, 0, .004])
ball = lambda p: np.linalg.norm(p - MID, axis=-1) - BALL
# The outer fingers would close beside the ball. For them it is as wide as the hand.
wide_ball = lambda p: np.linalg.norm((p - MID) / [2.1, 1, 1], axis=-1) - BALL


def octa(N):
    o = N / np.abs(N).sum(1, keepdims=True); neg = o[:, 2] < 0; xy = o[:, :2].copy(); xy[neg] = (1 - np.abs(o[neg][:, [1, 0]])) * np.where(o[neg][:, :2] >= 0, 1, -1); return xy


if __name__ == "__main__":
    h = Hand(WAY, PALM, FORE, human(female=.45, muscle=.55, weight=.42), .2); h.hold(wide_ball); c = h.thumb(ball, MID + [-.031, .010, .006]); print("thumb", round(c, 3), "tip", h.spot("finger1-3.R", "tail").round(4), "wrist", h.spot("wrist.R").round(4)); h.shift -= MID; shut = h.points(); R, T, _ = marks(h); wrist = h.spot("wrist.R")
    # Open: the fingers let go and spread a little, the thumb stands off.
    t = dict(h.t)
    for f, bends in ((2, (16, 20, 10)), (3, (12, 22, 12)), (4, (14, 24, 13)), (5, (12, 24, 14))):
        for k in (1, 2, 3): h.bend(f, k, bends[k - 1])
        h.t[f"finger{f}-1.R"] = rot(PALM, (f - 3.2) * -5.5) @ h.t[f"finger{f}-1.R"]
    h.t["finger1-1.R"] = rot(PALM, 26) @ t["finger1-1.R"]; h.t["finger1-2.R"] = rot(h.nail, 6); h.t["finger1-3.R"] = rot(h.nail, 4); wide = h.points(); F = h.F; at = np.stack([np.clip(h.along / .2, 0, 1), R, T], 1); b = Bag(); out = {}
    for name, V in (("s", shut), ("o", wide)): v, q, a = cc(V, F, at); tr = tri(q); n = normals(v, tr); out[name] = (v, n, cars.shade(v.astype(np.float32), n.astype(np.float32), v[tr].astype(np.float32), 96, .06), a, tr)
    v, n, ao, a, tr = out["s"]; w, m, bo, _, _ = out["o"]; info = b.mesh("h", tr, ("p", v, "h", 3, 5e-5), ("n", octa(n), "h", 2, 4e-3), ("q", w, "h", 3, 5e-5), ("m", octa(m), "h", 2, 4e-3), ("ao", np.clip(np.stack([ao, bo], 1), 0, 1) * 63, "b", 2, 1), ("k", np.clip(a, 0, 1) * 255, "b", 3, 1))
    print("palm", b.save(f"{os.path.abspath(sys.argv[1])}/palm.bin", wrist=[round(float(x), 5) for x in wrist]), "bytes", info)
