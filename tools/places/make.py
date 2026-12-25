"""Map data to one circuit for the game: a TrackSpec with nodes, plus where on earth it lies. python make.py [circuits]"""
import json, os, sys
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import median_filter, percentile_filter, maximum_filter1d
from conf import C, K
from lines import HERE, lap, length, local
from shape import *
import terr
# The zero of each map, metres above the sea. Kept, so that road and scenery still fit together when a height changes.
Y0 = json.load(open(f"{HERE}/zero.json"))
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def ramp(s, T, a, b, ease):
    """1 between a and b (metres, may be negative or beyond the lap), easing over `ease` outside."""
    out = np.zeros_like(s)
    for k in (-1, 0, 1): q = s + k * T; out = np.maximum(out, smooth(a - ease, a, q) * (1 - smooth(b, b + ease, q)))
    return out
def apart(P, need, ds, rounds=8, skip=40):
    """Pushes parts of the lap that come too close away from each other."""
    from scipy.spatial import cKDTree
    n = len(P); worst = 0; free = np.zeros(n, bool); I = np.arange(n)
    for i, j in crossings(P, ds):
        for q in (i, j): free |= np.abs((I - q + n / 2) % n - n / 2) * ds < 70
    for it in range(rounds):
        t, nn = frame(P); tr = cKDTree(P); e = np.zeros(n); worst = 0; r = need.max() + 1
        for i, js in enumerate(tr.query_ball_point(P, r)):
            js = np.array(js); g = np.abs((js - i + n / 2) % n - n / 2) * ds; js = js[(g > skip) & ~(free[i] & free[js])]
            if not len(js): continue
            v = P[js] - P[i]; d = np.linalg.norm(v, axis=1); j = int(np.argmin(d)); w = (need[i] + need[js[j]]) / 2 - d[j]
            if w > 0 and d[j] > 0.5: worst = max(worst, w); e[i] = -np.sign(v[j] @ nn[i]) * min(1.5, 0.55 * w)
        if worst < 0.15: break
        a = gaussian_filter1d(maximum_filter1d(np.maximum(e, 0), int(24 / ds) | 1, mode="wrap") - maximum_filter1d(np.maximum(-e, 0), int(24 / ds) | 1, mode="wrap"), 9 / ds, mode="wrap"); P = again(P + nn * a[:, None], n)
    return P, worst
def crossings(P, ds):
    n = len(P); A, B = P, np.roll(P, -1, 0); out = []; from scipy.spatial import cKDTree
    for i, js in enumerate(cKDTree(P).query_ball_point(P, 6)):
        for j in js:
            if j <= i or min(j - i, n - j + i) * ds < 60: continue
            p, r, q, s = A[i], B[i] - A[i], A[j], B[j] - A[j]; cr = r[0] * s[1] - r[1] * s[0]
            if abs(cr) < 1e-9: continue
            t = ((q - p)[0] * s[1] - (q - p)[1] * s[0]) / cr; u = ((q - p)[0] * r[1] - (q - p)[1] * r[0]) / cr
            if 0 <= t < 1 and 0 <= u < 1: out.append((i, j))
    return out
def ground(k, h, P, ds, r, T0):
    lon, lat = r["back"](P[:, 0], P[:, 1]); y = terr.heights(lon, lat, 14); n = len(P); s = np.arange(n) * ds; T = n * ds; f = T / T0
    if h.get("clip"): y = median_filter(y, int(130 / ds) | 1, mode="wrap")
    if h.get("low"): y = percentile_filter(y, 25, int(170 / ds) | 1, mode="wrap")
    if "sig" in h: y = gaussian_filter1d(y, h["sig"] / ds, mode="wrap")
    if "anchors" in h and "sig" not in h:
        a = [(q * f, v) for q, v in h["anchors"]]; x = np.array([q for q, _ in a]); v = np.array([q for _, q in a]); X = np.r_[x - T, x, x + T]; V = np.r_[v, v, v]; y = gaussian_filter1d(PchipInterpolator(X, V)(s), 16 / ds, mode="wrap")
    elif "anchors" in h:  # known heights on part of the lap, the ground itself on the rest
        for group in (h["anchors"], h.get("tail", [])):
            if not group: continue
            x = np.array([q * f for q, _ in group]); v = np.array([q for _, q in group]); m = ramp(s, T, x[0], x[-1], 220); y = y * (1 - m) + np.interp(s, x, v) * m
        y = np.maximum(y, 2.5); y = gaussian_filter1d(y, 25 / ds, mode="wrap")
    for group in h.get("fix", []):  # buildings and trees that the survey took for ground: go straight from one known height to the next
        x = np.array([q for q, _ in group], float); v = np.array([np.interp(q % T, s, y) if a is None else a for q, a in group]); f2 = PchipInterpolator(x, v)
        for kk in (-1, 0, 1): z = s + kk * T; on = (z >= x[0]) & (z <= x[-1]); y[on] = f2(z[on])
    if h.get("fix"): y = gaussian_filter1d(y, 14 / ds, mode="wrap")
    m = float(y.mean()); h["mean"] = m
    if h.get("scale"): y = m + (y - m) * h["scale"]
    y = relief(y, ds, h.get("gain", 0.7))
    for group in h.get("known", []):  # places people know by heart: heights that were published, above the zero of the game's map
        x = np.array([q * f for q, _ in group], float); v = np.array([a + Y0[k] if a is not None else np.interp((q * f) % T, s, y) for q, a in group]); f2 = PchipInterpolator(x, v); w = np.zeros(n)
        for kk in (-1, 0, 1): z = s + kk * T; on = (z >= x[0]) & (z <= x[-1]); y[on] = f2(z[on])
    for _ in range(60):  # nothing steeper than a race car track
        g = np.abs(np.roll(y, -1) - y) / ds; bad = maximum_filter1d((g > h.get("steep", 0.2)).astype(float), int(60 / ds) | 1, mode="wrap") > 0
        if not bad.any(): break
        w = gaussian_filter1d(bad.astype(float), 12 / ds, mode="wrap"); y = y * (1 - w) + gaussian_filter1d(y, 12 / ds, mode="wrap") * w
    return y
def around(x, v, T):
    """The game's curve through values that must not swing past their points: banking, width."""
    return PchipInterpolator(np.r_[x[-4:] - T, x, x[:4] + T], np.r_[v[-4:], v, v[:4]])
def pick(P, y, A, limit, tol=0.22, ytol=0.07):
    """As few nodes as the game's curve needs to follow the line."""
    n = len(P); k = np.abs(gaussian_filter1d(curv(P), 1.5, mode="wrap")); ds = length(P) / n; kk = maximum_filter1d(k, int(24 / ds) | 1, mode="wrap"); gap = np.clip(0.75 * np.maximum(1 / np.maximum(kk, 1e-6), 1) ** 0.82, 7.5, 58); idx = [0]; s = 0.0
    c = np.r_[0, np.cumsum(ds / gap)]; m = max(8, int(round(c[-1]))); idx = sorted({int(np.searchsorted(c, q * c[-1] / m)) % n for q in range(m)})
    def curve(ix):
        X = np.c_[P[ix], y[ix]]; h = np.maximum(0.5, np.linalg.norm(np.diff(np.vstack([X[:, :2], X[:1, :2]]), axis=0), axis=1)); t = np.r_[0, np.cumsum(h)]; return CubicSpline(t, np.vstack([X, X[:1]]), bc_type="periodic"), t
    for _ in range(40):
        f, t = curve(idx); ix = np.array(idx + [idx[0] + n]); seg = np.searchsorted(ix, np.arange(n) + (np.arange(n) < idx[0]) * n, "right") - 1; q = np.arange(n) + (np.arange(n) < idx[0]) * n; u = t[seg] + (q - ix[seg]) / np.maximum(1, ix[seg + 1] - ix[seg]) * (t[seg + 1] - t[seg]); X = f(u)
        tt, nn = frame(P); d = X[:, :2] - P; e = np.abs(np.einsum("ij,ij->i", d, nn)); ey = np.abs(X[:, 2] - y); bad = np.maximum(e / tol, ey / ytol)
        for a, v in A: xa = around(np.array(idx, float), v[idx], n)(q); bad = np.maximum(bad, np.abs(xa - v) / a)
        if bad.max() <= 1 or len(idx) >= limit: break
        new = set(idx)
        for j in range(len(idx)):
            a, b = ix[j], ix[j + 1]
            if b - a < max(2, 6 / ds): continue
            g = np.arange(a, b) % n; w = bad[g]
            if w.max() > 1 and len(new) < limit: m = int(np.argmax(w)); lo, hi = int(0.3 * (b - a)), int(np.ceil(0.7 * (b - a))); new.add(int((a + min(max(m, lo), hi)) % n))
        if len(new) == len(idx): break
        idx = sorted(new)
    return idx, float(e.max()), float(ey.max())
def make(k, log=print):
    c, q = C[k], K[k]; h_ = q["h"]; r = lap(k); P = from_start(r); T0 = length(P)
    if q.get("s0"): P, d0 = even(P, 1.0); P = np.roll(P, -int(round(q["s0"] / d0)), 0)
    street = c["kind"] == "street"
    if q.get("shift"):  # two passes over the same tarmac become two roads side by side
        P, d0 = even(P, 2.0); t, nn = frame(P); s = np.arange(len(P)) * d0; sh = np.zeros(len(P))
        for a, b, x, y, v in q["shift"]:
            for kk in (-1, 0, 1): z = s + kk * T0; sh += v * smooth(a, b, z) * (1 - smooth(x, y, z))
        P = P + nn * sh[:, None]
    F, nf = fillet(P, q.get("r", 15 if street else 14)); Q, ds = fair(F, 2.2 if street else 1.6, 11.5 if street else 13); n = len(Q); T = length(Q); f = T / T0; s = np.arange(n) * T / n; ds = T / n
    w = np.full(n, float(q["w"])); m = np.full(n, float(q["m"])); o = np.zeros(n); oval = c["kind"] == "oval"
    for a, b, v in q.get("ws", []): z = ramp(s, T, a * f, b * f, 60); w = w * (1 - z) + v * z
    for a, b, v in q.get("ms", []): z = ramp(s, T, a * f, b * f, 30); m = m * (1 - z) + v * z
    for a, b, v in q.get("o", []): z = ramp(s, T, a * f, b * f, 1); o = np.where(z > 0.5, v, o); z = ramp(s, T, a * f + 20, b * f - 20, 70); w = w * (1 - z) + q["ow"] * z
    Q, worst = apart(Q, w + (max(3.7, 2 * q["m"] + 1.2) if street else 5.0), ds); Q, ds = fair(Q, 0.5, 9, rounds=5, more=2) if worst > 0 else (Q, ds); T = length(Q); n = len(Q); ds = T / n; s = np.arange(n) * ds; w, m, o = [np.interp(np.arange(n) / n, np.arange(len(v)) / len(v), v) for v in (w, m, o)]; o = np.round(o)
    kk = curv(Q); ks = gaussian_filter1d(kk, 14 / ds, mode="wrap"); b = 2.4 * np.tanh(ks / 0.009) * (0.35 if street else 1)
    for a, z, v in q.get("bank", []): g = ramp(s, T, a * f, z * f, 50); b = b * (1 - g) + v * np.sign(gaussian_filter1d(kk, 40 / ds, mode="wrap")) * g
    if q.get("ob"):
        deg, k0, k1, base = q["ob"]; kl = gaussian_filter1d(kk, 30 / ds, mode="wrap"); side = o if not oval else np.ones(n); on = gaussian_filter1d((np.abs(side) > 0).astype(float), 14 / ds, mode="wrap"); sg = gaussian_filter1d(side, 14 / ds, mode="wrap"); v = base + (deg - base) * smooth(k0, k1, np.abs(kl))
        if q.get("tri"): g = ramp(s, T, -330, 240, 40); v = np.where(g > 0.02, base + (q["tri"] - base) * smooth(0.0007, 0.0016, np.abs(kl)) * g, v)
        b = b * (1 - on) + v * np.sign(sg) * on
    b = gaussian_filter1d(b, 12 / ds, mode="wrap"); y = ground(k, q["h"], Q, ds, r, T0)
    if q.get("lift"): y = y + np.abs(np.tan(np.radians(b))) * w / 2 * 0.95
    X = crossings(Q, ds); up = []
    for i, j in X:
        hi, lo = (j, i) if q.get("over") else (i, j); gap = 7.4 + abs(np.tan(np.radians(b[hi]))) * 4; miss = max(0, gap - (y[hi] - y[lo])); d = lambda c0: np.abs((np.arange(n) - c0 + n / 2) % n - n / 2) * ds; L = 150; y = y + miss * 0.62 * smooth(L, 14, d(hi)) - miss * 0.38 * smooth(L, 14, d(lo)); up.append((round(hi * ds), round(lo * ds)))
    # As the road was built: crests and dips that suit the speed, and banking that comes in gently. Speeds come from game.ts; the first time they are guessed from the bends.
    vf = f"{HERE}/out/spec/{k}.v.json"; vv = np.minimum(85, np.sqrt(22 / np.maximum(np.abs(gaussian_filter1d(kk, 10 / ds, mode="wrap")), 1e-4)))
    if os.path.exists(vf): vf = json.load(open(vf)); vv = np.interp(np.arange(n) / n, np.arange(len(vf)) / len(vf), vf)
    cr, dp = [np.full(n, float(x)) for x in q.get("ride", (0.5, 0.95))]
    for a, z, x, u in q.get("rides", []): g = ramp(s, T, a * f, z * f, 60); cr = cr * (1 - g) + x * g; dp = dp * (1 - g) + u * g
    e, il = level(np.tan(np.radians(b)) * w / 2, ds, vv, 0.3, 0.3, steep=0.3, calm=5e2); b = np.degrees(np.arctan(e / (w / 2)))
    st = np.full(n, h_.get("steep", 0.2))
    for a, z, x in q.get("flat", []): g = ramp(s, T, a * f, z * f, 60); st = st * (1 - g) + x * g
    y, ih = level(gaussian_filter1d(y, 5 / ds, mode="wrap"), ds, vv, cr, dp, steep=st, pairs=[(j, i, 7.4 + abs(np.tan(np.radians(b[j]))) * 4) if q.get("over") else (i, j, 7.4 + abs(np.tan(np.radians(b[i]))) * 4) for i, j in X]); y0 = Y0.get(k, np.floor(y.min())); c0 = r["c"]
    if q.get("share"):  # two circuits at one place use one map
        base = json.load(open(f"{HERE}/out/spec/{q['share']}.json")); c0 = (base["lon"], base["lat"]); y0 = base["y0"]; to2, back2 = local(*c0); Q = np.c_[to2(*r["back"](Q[:, 0], Q[:, 1]))]; r["back"] = back2
    idx, e, ey = pick(Q, y - y0, [(0.35, b), (0.4, w)], q.get("nodes", 440))
    side = "none"
    if len(r["pits"]):
        t, nn = frame(Q); z = np.vstack(r["pits"]); off = []
        for p in z: i = int(np.argmin(np.linalg.norm(Q - p, axis=1))); g = min(i, n - i) * ds; off += [(p - Q[i]) @ nn[i]] if g < 260 else []
        if off: side = "right" if np.median(off) > 0 else "left"
    side = q.get("pit", side); nodes = []
    for i in idx:
        z = dict(x=round(float(Q[i, 0]), 1), z=round(float(Q[i, 1]), 1), y=round(float(y[i] - y0), 3), b=round(float(b[i]), 2), w=round(float(max(8, w[i])), 1))
        if o[i] and not oval: z["o"] = int(o[i])
        if abs(m[i] - q["m"]) > 0.15: z["m"] = round(float(m[i]), 1)
        nodes.append(z)
    spec = dict(v=1, id=k, name=q["name"], author="", kind=c["kind"], margin=q["m"], runoff=q["run"], theme=dict(time=q["time"], setting=q["set"]), nodes=nodes)
    if side != "none": spec["pit"] = side
    log(f"{k:14s} {T:6.0f} m (official {C[k]['real']}), {len(nodes)} nodes, off by {e:.2f} m / {ey:.2f} m up, corners rounded {nf}, too close by {worst:.1f}, crossings {up}, heights {y.min():.0f}..{y.max():.0f}, steepest {100 * np.abs(np.roll(y, -1) - y).max() / ds:.1f} %, heights moved {ih['moved']:.1f} m ({ih['raw'][0]:.1f}/{ih['raw'][1]:.1f} g before, {ih['crest']:.2f}/{ih['dip']:.2f} now), banking {il['moved']:.2f} m ({max(il['raw']):.1f} g before), tightest {1 / np.abs(gaussian_filter1d(kk, 1.5, mode='wrap')).max():.1f} m, pit {side}")
    os.makedirs(f"{HERE}/out/spec", exist_ok=True); np.save(f"{HERE}/out/spec/{k}.npy", np.c_[Q, y, w, terr.heights(*r["back"](Q[:, 0], Q[:, 1]), 14)]); json.dump(dict(spec=spec, lon=float(c0[0]), lat=float(c0[1]), y0=float(y0), mean=q["h"].get("mean", 0.0), scale=q["h"].get("scale", 1.0) if "anchors" not in q["h"] or "sig" in q["h"] else 1.0, f=T / T0), open(f"{HERE}/out/spec/{k}.json", "w")); return spec
if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor
    names = sys.argv[1:] or list(K)
    with ProcessPoolExecutor(3) as ex:
        for part in ([k for k in names if "share" not in K[k]], [k for k in names if "share" in K[k]]):
            for k, fu in [(k, ex.submit(make, k, print)) for k in part]:
                try: fu.result()
                except Exception as err: print(k, "FAILED", type(err).__name__, err)
