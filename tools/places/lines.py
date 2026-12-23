"""The lap of every circuit as one closed line in racing direction, starting at the start line, from the pieces on the map (ways.json.gz).

python lines.py picture.png [circuits] draws them."""
import gzip, heapq, json, math, os, sys
import numpy as np
from conf import C
HERE = os.path.dirname(os.path.abspath(__file__)); D = json.load(gzip.open(f"{HERE}/ways.json.gz", "rt")); W = {int(k): v for k, v in D["ways"].items()}; N = {int(k): v for k, v in D["nodes"].items()}; REL, COMP = D["relations"], {int(k): v for k, v in D["groups"].items()}

def local(lon0, lat0):
    """Metres east and south of a point (good to a few centimetres over a circuit)."""
    a, e2 = 6378137.0, 0.00669437999; s = math.sin(math.radians(lat0)); n = a / math.sqrt(1 - e2 * s * s); m = a * (1 - e2) / (1 - e2 * s * s) ** 1.5
    kx, kz = math.radians(1) * n * math.cos(math.radians(lat0)), math.radians(1) * m
    return (lambda lon, lat: ((lon - lon0) * kx, -(lat - lat0) * kz)), (lambda x, z: (lon0 + x / kx, lat0 - z / kz))

PIT = ("pit_lane", "pitlane", "pit", "Pit Lane", "alternative", "building")
def ways_of(rel):
    t, m = REL[rel]; return [(i, r) for ty, i, r in m if ty == "w" and i in W], t

def graph(ids, xy, skip=()):
    """Node -> {node: (length, way, along)}; along is +1 with the drawing direction of a one-way piece, -1 against it."""
    g = {}
    for i in ids:
        if i in skip: continue
        t, ns = W[i]; one = t.get("oneway") in ("yes", "1", "true") or t.get("junction") == "roundabout"; back = t.get("oneway") == "-1"
        for a, b in zip(ns, ns[1:]):
            if a == b or a not in xy or b not in xy: continue
            d = math.dist(xy[a], xy[b]); g.setdefault(a, {}); g.setdefault(b, {})
            if b not in g[a] or g[a][b][0] > d: g[a][b] = (d, i, 1 if one else -1 if back else 0); g[b][a] = (d, i, -1 if one else 1 if back else 0)
    return g

def prune(g):
    """Takes dead ends away."""
    q = [n for n in g if len(g[n]) < 2]
    while q:
        n = q.pop()
        if n not in g: continue
        for m in list(g[n]):
            g[m].pop(n, None)
            if len(g[m]) < 2: q.append(m)
        del g[n]
    return g

def path(g, a, b, ban=frozenset(), against=6.0):
    """Shortest way from a to b; driving against a one-way piece costs extra."""
    Q = [(0.0, a, None)]; seen = {}
    while Q:
        d, n, p = heapq.heappop(Q)
        if n in seen: continue
        seen[n] = p
        if n == b: break
        for m, (l, w, o) in g[n].items():
            if m not in seen and (n, m) not in ban and (m == b or m not in ban): heapq.heappush(Q, (d + l * (against if o < 0 else 1.0), m, n))
    if b not in seen: return None
    out = [b]
    while seen[out[-1]] is not None: out.append(seen[out[-1]])
    return out[::-1]

def area(P):
    x, z = P[:, 0], P[:, 1]; return 0.5 * float(np.sum(x * np.roll(z, -1) - np.roll(x, -1) * z))  # z points south: positive = clockwise on the map

def length(P): return float(np.sum(np.linalg.norm(np.roll(P, -1, 0) - P, axis=1)))

def bridge(g, xy, reach=45.0):
    """Loose ends that nearly meet are joined."""
    ends = [n for n in g if len(g[n]) == 1]; done = 0
    for a in ends:
        near = set(); st = [(a, 0.0)]
        while st:  # what already hangs on this end within a short walk
            n, d = st.pop()
            if n in near or d > 3 * reach: continue
            near.add(n); st += [(m, d + g[n][m][0]) for m in g[n]]
        c = [(math.dist(xy[a], xy[b]) * (1 if len(g[b]) == 1 else 1.6), b) for b in g if b not in near and math.dist(xy[a], xy[b]) < reach]
        if c: d, b = min(c); g[a][b] = g[b][a] = (d, -1, 0); done += 1
    return done

def ring(ids, via=None, cw=None, reach=45.0, ends=True):
    """ids: way ids. via: ways the lap runs over, in order (their middle nodes); without it the pieces must form one ring."""
    ids = [i for i in ids if i in W]; pts = [N[n] for i in ids for n in W[i][1] if n in N]; lon0, lat0 = (np.min(pts, 0) + np.max(pts, 0)) / 2; to, back = local(lon0, lat0); xy = {n: to(*N[n]) for i in ids for n in W[i][1] if n in N}; g = graph(ids, xy)
    if ends: bridge(g, xy, reach)
    prune(g)
    if via:
        mid = [v if v in g else next((n for n in sorted(W[v][1], key=lambda n: abs(W[v][1].index(n) - len(W[v][1]) // 2)) if n in g), None) for v in via]; out = []
        for a, b in zip(mid, mid[1:] + mid[:1]):
            p = path(g, a, b, frozenset(out[1:-1]) if len(out) > 2 else frozenset())
            if p is None: p = path(g, a, b)
            if p is None: raise SystemExit(f"no way from {a} to {b}")
            out += p if not out else p[1:]
        out = out[:-1]
    else:
        deg = {len(g[n]) for n in g}
        if deg != {2}: raise SystemExit(f"junctions left: {[(n, xy[n]) for n in g if len(g[n]) > 2][:9]}")
        s = next(iter(g)); out = [s]; p, c = None, s
        while True:
            c, p = [m for m in g[c] if m != p][0], c
            if c == s: break
            out.append(c)
    P = np.array([xy[n] for n in out])
    if cw is not None and (area(P) > 0) != cw: P = P[::-1]; out = out[::-1]
    return dict(P=P, ids=out, c=(lon0, lat0), g=g, xy=xy)
def pits_of(k):
    c = C[k]; return c.get("pit") or ([i for i, r in ways_of(c["rel"])[0] if r in ("pit_lane", "pitlane", "Pit Lane")] if "rel" in c else [])
def lap(k):
    c = C[k]; ids = [i for i, r in ways_of(c["rel"])[0] if r not in PIT] if "rel" in c else list(COMP[c["group"]]) if c["group"] in COMP else []
    ids = [i for i in ids if i not in c.get("skip", ())]; via = c.get("via")
    if c.get("px"):  # points picked on the drawing of gmap.py
        pts = [N[n] for i in ids for n in W[i][1] if n in N]; lon0, lat0 = (np.min(pts, 0) + np.max(pts, 0)) / 2; to, _ = local(lon0, lat0); al = {n: to(*N[n]) for i in ids for n in W[i][1] if n in N}; A = np.array([to(*p) for p in pts]); lo, hi = A.min(0), A.max(0); s = 1460 / max(hi - lo); via = [min(W[q[2]][1] if len(q) > 2 else al, key=lambda n: math.dist(al[n], (lo[0] + (q[0] - 20) / s, lo[1] + (q[1] - 20) / s))) for q in c["px"]]
    r = ring(c.get("use") or ids, via, c["cw"] if not via else None, c.get("reach", 45.0), ends=c.get("ends", not via)); to, back = local(*r["c"]); r["to"], r["back"] = to, back
    r["pits"] = [np.array([to(*N[n]) for n in W[i][1] if n in N]) for i in pits_of(k) if i in W]; s = c.get("start"); P = r["P"]
    if s and not isinstance(s, int) and s[0] == "bulge":  # the middle of a tri-oval: furthest from the pit lane that cuts it off
        q = np.array([to(*N[n]) for n in W[s[1]][1]]); a, b = q[0], q[-1]; u = (b - a) / np.linalg.norm(b - a); v = P - a; al, d = v @ u, np.abs(v @ np.array([-u[1], u[0]])); ok = (al > 0) & (al < np.linalg.norm(b - a)) & (d < 200); s = back(*P[np.argmax(np.where(ok, d, -1))])
    if s and not isinstance(s, int) and s[0] == "px":
        pts = [N[n] for i in COMP[c["group"]] for n in W[i][1] if n in N]; lo0 = (np.min(pts, 0) + np.max(pts, 0)) / 2; t2, b2 = local(*lo0); A = np.array([t2(*q) for q in pts]); lo, hi = A.min(0), A.max(0); k2 = 1460 / max(hi - lo); s = b2(lo[0] + (s[1] - 20) / k2, lo[1] + (s[2] - 20) / k2)
    p = to(*N[s]) if isinstance(s, int) else to(*s[:2]) if s and s[-1] != "xz" else s[:2] if s else None; r["start"] = p; r["key"] = k
    return r
if __name__ == "__main__":
    from PIL import Image, ImageDraw
    names = sys.argv[2:] or list(C); cols = 5; S = 400; im = Image.new("RGB", (cols * S, ((len(names) + cols - 1) // cols) * S), "#111418"); d = ImageDraw.Draw(im)
    for q, k in enumerate(names):
        X, Y = (q % cols) * S, (q // cols) * S
        try: r = lap(k)
        except SystemExit as e: print(k, "FAILED", e); d.text((X + 6, Y + 6), f"{k}: {str(e)[:200]}", fill="#f66"); continue
        P = r["P"]; lo, hi = P.min(0), P.max(0); s = (S - 60) / max(hi - lo); f = lambda p: (X + 30 + (p[0] - lo[0]) * s, Y + 40 + (p[1] - lo[1]) * s)
        for p in r["pits"]: d.line([f(a) for a in p], fill="#e0b13a", width=3)
        d.line([f(a) for a in P] + [f(P[0])], fill="#59b3e6", width=2)
        cum = np.r_[0, np.cumsum(np.linalg.norm(np.roll(P, -1, 0) - P, axis=1))]
        for t in range(0, int(cum[-1]), 500):
            i = np.searchsorted(cum, t + 1) - 1; a, b = P[i], P[(i + 1) % len(P)]; u = (b - a) / max(1e-6, np.linalg.norm(b - a)); c0 = a + u * (t - cum[i]); n = np.array([-u[1], u[0]]); w = 7 / s; d.line([f(c0 - u * w + n * w), f(c0 + u * w), f(c0 - u * w - n * w)], fill="#fff", width=2)
        if r["start"] is not None: x, y = f(r["start"]); d.ellipse([x - 5, y - 5, x + 5, y + 5], outline="#f55", width=3)
        L = cum[-1]; print(f"{k:14s} {L:7.0f} m, official {C[k]['real']}, {100 * (L / C[k]['real'] - 1):+.1f} %, {len(P)} points, pit pieces {len(r['pits'])}, start {'yes' if r['start'] is not None else 'NO'}"); d.text((X + 6, Y + 4), f"{k} {L:.0f} m ({C[k]['real']})", fill="#fff")
    im.save(sys.argv[1])
