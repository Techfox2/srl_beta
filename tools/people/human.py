"""People, from the MakeHuman base mesh, targets and proxies (all CC0, see CREDITS.md).

Needs the unpacked `assets` folder of the npm package ara3d-data in the environment variable MH:
    npm pack ara3d-data@1.4.0 && tar xf ara3d-data-1.4.0.tgz && export MH=$PWD/package/assets
Units of the source are decimetres, y up, face towards +z. Everything leaving this file is in metres, face towards -z.
"""
import gzip, json, os, struct
import numpy as np

MH = os.environ.get("MH", "")
_T = {"Float32Array": "<f4", "Uint32Array": "<u4", "Uint16Array": "<u2", "Int16Array": "<i2", "Uint8Array": "u1", "Int8Array": "i1"}
_cache = {}


def read(f):
    """One .pack file: (meta, arrays)."""
    if f not in _cache:
        b = gzip.decompress(open(os.path.join(MH, f), "rb").read()); n = struct.unpack("<I", b[4:8])[0]; h = json.loads(b[8:8 + n]); d = b[8 + n:]
        _cache[f] = (h["meta"], {q["name"]: np.frombuffer(d, np.dtype(_T[q["type"]]), q["length"], q["offset"]).copy() for q in h["arrays"]})
    return _cache[f]


META, BASE = read("base.pack")
REST = BASE["positions"].reshape(-1, 3).astype(float); REGION = BASE["regions"]; QUADS = BASE["faceVerts"].reshape(-1, 4).astype(int); QUV = BASE["faceUVs"].reshape(-1, 4).astype(int); UV = BASE["uvs"].reshape(-1, 2).astype(float)
HEAD, NECK, CHEST, HIPS, UPARM, FOREARM, HAND, THIGH, SHANK, FOOT = range(10)


def morph(P, name, w):
    """Adds a target. Indices and offsets are stored as running differences."""
    meta, a = read("targets.pack"); o, n, s = meta["targets"][name]; q = slice(o, o + n); f = lambda k: np.cumsum(a[k + "lo"][q].astype(np.int64) | (a[k + "hi"][q].astype(np.int64) << 8)).astype(np.uint16).astype(np.int16) * s
    P[np.cumsum(a["idx"][q].astype(np.int64))] += np.stack([f("x"), f("y"), f("z")], 1) * w


def slider(P, group, name, v):
    """Signed slider: name has a -decr/-incr or another pair of ends. Both sides of the face at once."""
    T = read("targets.pack")[0]["targets"]; ends = [("-decr", "-incr"), ("-down", "-up"), ("-in", "-out"), ("-backward", "-forward"), ("-concave", "-convex"), ("-compress", "-uncompress")]
    for side in (("l-", "r-") if f"{group}/l-{name}-incr" in T or any(f"{group}/l-{name}{e}" in T for p in ends for e in p) else ("",)):
        for a, b in ends:
            k = f"{group}/{side}{name}{a if v < 0 else b}"
            if k in T: morph(P, k, abs(v)); break
        else: raise KeyError((group, name))


def human(female=0.5, african=1 / 3, asian=1 / 3, caucasian=1 / 3, muscle=0.6, weight=0.45, height=0.5, ideal=0.6, age=0.0, face=()):
    """female 0..1 and age 0 (young) .. 1 (old) blend smoothly, everything else like the MakeHuman sliders."""
    P = REST.copy(); mu = {"averagemuscle": 1 - abs(muscle - .5) * 2, ("maxmuscle" if muscle > .5 else "minmuscle"): abs(muscle - .5) * 2}; we = {"averageweight": 1 - abs(weight - .5) * 2, ("maxweight" if weight > .5 else "minweight"): abs(weight - .5) * 2}
    for g, gw in (("female", female), ("male", 1 - female)):
        for y, yw in (("young", 1 - age), ("old", age)):
            if gw * yw <= 0: continue
            for e, w in (("african", african), ("asian", asian), ("caucasian", caucasian)):
                if w: morph(P, f"macrodetails/{e}-{g}-{y}", w * gw * yw)
            for a, x in mu.items():
                for b, z in we.items():
                    w = x * z * gw * yw
                    if w <= 0: continue
                    morph(P, f"macrodetails/universal-{g}-{y}-{a}-{b}", w)
                    if ideal: morph(P, f"macrodetails/proportions/{g}-{y}-{a}-{b}-idealproportions", w * ideal)
                    if height != .5: morph(P, f"macrodetails/height/{g}-{y}-{a}-{b}-{'max' if height > .5 else 'min'}height", w * abs(height - .5) * 2)
    for g, n, v in face: slider(P, g, n, v)
    return P


def proxy(f, P):
    """Clothes, hair, eyes: every vertex hangs on three points of the body."""
    m, a = read(f"proxies/{f}.pack"); R = a["refs"].reshape(-1, 3); W = a["weights"].reshape(-1, 3); O = a["offsets"].reshape(-1, 3); s = m.get("scale") or []
    k = np.array([abs(P[e[0]][q] - P[e[1]][q]) / e[2] if e else 1. for q, e in enumerate(s)]) if len(s) == 3 else np.ones(3); return (P[R] * W[..., None]).sum(1) + O * k


def polys(a):
    """Triangles of a proxy: (vertex indices, uv indices)."""
    n = a["faceSizes"].astype(int); o = np.r_[0, np.cumsum(n)]; V, U = [], []
    for i, k in enumerate(n):
        f, u = a["faceVerts"][o[i]:o[i + 1]], a["faceUVs"][o[i]:o[i + 1]]
        for q in range(1, k - 1): V.append((f[0], f[q], f[q + 1])); U.append((u[0], u[q], u[q + 1]))
    return np.array(V, int), np.array(U, int)


# --- Skeleton -------------------------------------------------------------------------------------------
BONES = META["bones"]; BI = {b["name"]: i for i, b in enumerate(BONES)}
_o, _b, _v = BASE["wOff"], BASE["wBone"], BASE["wVal"]; WEIGHTS = np.zeros((len(REST), len(BONES)), np.float32); np.add.at(WEIGHTS, (np.repeat(np.arange(len(REST)), np.diff(_o)), _b), _v); WEIGHTS /= np.maximum(WEIGHTS.sum(1, keepdims=True), 1e-9)


def joint(P, name):
    return P[META["joints"][name]].mean(0)


def rot(axis, deg):
    a = np.asarray(axis, float); a = a / np.linalg.norm(a); t = np.radians(deg); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def pose(P, turns, root=np.zeros(3)):
    """World matrices of all bones. `turns`: bone -> rotation in world axes, applied at the head of the bone, on top of its parents."""
    n = len(BONES); H = np.array([joint(P, b["head"]) for b in BONES]); M = [None] * n
    def get(i):
        if M[i] is None:
            b = BONES[i]; p = get(BI[b["parent"]]) if b["parent"] else np.vstack([np.c_[np.eye(3), root], [0, 0, 0, 1]]); R = turns.get(b["name"], np.eye(3)); L = np.eye(4); L[:3, :3] = R; L[:3, 3] = H[i] - R @ H[i]; M[i] = p @ L
        return M[i]
    return np.array([get(i) for i in range(n)])


def skin(P, M, W=None):
    W = WEIGHTS if W is None else W; T = np.einsum("vb,bij->vij", W, M); return np.einsum("vij,vj->vi", T[:, :3, :3], P) + T[:, :3, 3]


def metres(P):
    """Source space to game space: metres, face towards -z, right hand on the +x side."""
    return np.asarray(P) * [-0.1, 0.1, -0.1]


def expand(P, t):
    """Turns finger curls into bone rotations: every finger bends about the line across its own knuckles."""
    t = dict(t)
    for s in ("L", "R"):
        c = t.pop(("curl", s), None); th = t.pop(("thumb", s), None)
        if c is not None:
            for f, d in zip((2, 3, 4, 5), c):
                a, b, e = joint(P, f"finger{f}-1.{s}____head"), joint(P, f"finger{f}-3.{s}____tail"), joint(P, f"metacarpal1.{s}____tail") - joint(P, f"metacarpal4.{s}____tail"); e = e / np.linalg.norm(e); k = 1 if s == "R" else -1
                for q, g in ((1, .9), (2, 1.05), (3, .7)): t[f"finger{f}-{q}.{s}"] = rot(e, k * d * g)
        if th is not None:
            for q, g in ((1, .5), (2, .7), (3, .8)): t[f"finger1-{q}.{s}"] = rot((1, 0, 0), th[0] * g) @ rot((0, 1, 0), th[1] * g) @ rot((0, 0, 1), th[2] * g)
    return t
