"""python pack.py <car> <out dir>: models a car, makes three levels of detail, bakes shading, writes one compact file.

File: "SRL1", u32 header length, header (JSON), then a raw-deflate stream. Read by src/client/gfx/carfile.ts.
"""
import json, os, subprocess, struct, sys, tempfile, time, zlib
import numpy as np
from build import assemble
from mats import M

STEP = 1e-4  # positions are stored in tenths of a millimetre
INSIDE = {"cabin", "seat", "cage", "belt", "screen"}
GLASS = {"glass", "lens", "redglass", "amberglass"}


def lib(names):
    return [[M[m][0], *M[m][1:], p] for m, p in names]


def weld(P, N, mid):
    P = np.round(P.reshape(-1, 3) / STEP).astype(np.int64); N = N.reshape(-1, 3); q = np.round(N * 60).astype(np.int64); mid = np.repeat(mid, 3)
    key = np.concatenate([P, q, mid[:, None]], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); I = inv.reshape(-1, 3)
    s = np.zeros((len(first), 3)); np.add.at(s, inv.reshape(-1), N); s /= np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-9); V = P[first] * STEP
    ok = (I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2]); a, b, c = V[I[:, 0]], V[I[:, 1]], V[I[:, 2]]; ok &= np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-11
    return V.astype(np.float32), s.astype(np.float32), mid[first].astype(np.uint32), I[ok].astype(np.uint32)


def flat(groups, names):
    P, N, m = [], [], []
    for (mat, part), (p, n) in groups.items():
        k = (mat, part); 
        if k not in names: names.append(k)
        P.append(p); N.append(n); m.append(np.full(len(p), names.index(k)))
    return weld(np.concatenate(P), np.concatenate(N), np.concatenate(m))


def shade(V, N, occ, rays=112, far=1.1):
    """How much open sky each vertex sees, 0..1, weighted towards the surface normal."""
    r = np.random.default_rng(7); u = (np.arange(rays) + 0.5) / rays; ph = np.arange(rays) * 2.399963; z = np.sqrt(1 - u * 0.985); rad = np.sqrt(1 - z * z); D = np.stack([rad * np.cos(ph), rad * np.sin(ph), z], 1)
    a = np.where(np.abs(N[:, :1]) < 0.8, [[1.0, 0, 0]], [[0, 1.0, 0]]); t = np.cross(a, N); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; b = np.cross(N, t); out = np.zeros(len(V))
    from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
    sc = rs.EmbreeScene(); TriangleMesh(sc, occ.astype(np.float32)); O = (V + N * 0.0058).astype(np.float32)
    for d in D:
        w = (t * d[0] + b * d[1] + N * d[2]).astype(np.float32); hit = sc.run(O, w, query="DISTANCE"); out += np.clip(hit / far, 0, 1) ** 0.7
    return out / rays


def pack(V, N, mid, ao, I):
    """Vertices in order of first use; everything as differences, bytes split into planes, so that deflate can bite."""
    I = I.reshape(-1); _, first = np.unique(I, return_index=True); order = I[np.sort(first)]; mp = np.full(len(V), -1, np.int64); mp[order] = np.arange(len(order)); I = mp[I]; n = len(order); assert n < 65536, n
    P = np.round(V[order] / STEP).astype(np.int64) + 32768; d = np.diff(P, axis=0, prepend=0); w16 = lambda x: ((x + 32768) & 0xFFFF) - 32768; z = lambda x: ((w16(x) << 1) ^ (w16(x) >> 31)) & 0xFFFF; planes = lambda x: (x & 255).astype(np.uint8).tobytes() + (x >> 8).astype(np.uint8).tobytes()
    q = N[order].astype(np.float64); q /= np.abs(q).sum(1, keepdims=True); o = q[:, :2].copy(); neg = q[:, 2] < 0; o[neg] = (1 - np.abs(q[neg][:, 1::-1])) * np.where(q[neg][:, :2] >= 0, 1, -1); o = np.round(o * 1000).astype(np.int64); do = np.diff(o, axis=0, prepend=0)
    hw = np.maximum.accumulate(np.concatenate([[0], I + 1]))[:-1]; code = hw - I; by = lambda x: np.diff(x.astype(np.int64), prepend=0).astype(np.uint8).tobytes()
    s = b"".join([planes(z(d[:, k])) for k in range(3)] + [planes(z(do[:, k])) for k in range(2)] + [by(mid[order]), by(np.round(ao[order] * 63).astype(np.int64)), planes(code)]); return s, n, len(I)


def pure(V, N, mid, ao, lists, kind, weak):
    """Thinning a mesh may join corners of two materials. What lies between them would be drawn as everything whose number lies between theirs, a red lamp in a black grille. So each triangle gets one material, the one most of its corners have,
    and corners of its own where it needs them. weak: a panel gap never wins, or it would spread over the panel. Gives back the corners and the triangles of paint, trim and glass."""
    T = np.concatenate(lists).reshape(-1, 3).astype(np.int64); m = mid[T].astype(np.int64); a, b, c = m.T; pick = np.where(b == c, b, a)
    for x in (a, b, c): pick = np.where(weak[pick] & ~weak[x], x, pick)
    wrong = m != pick[:, None]
    if wrong.any():
        key, inv = np.unique(np.stack([T[wrong], np.broadcast_to(pick[:, None], T.shape)[wrong]], 1), axis=0, return_inverse=True); T[wrong] = len(V) + inv.ravel(); o = key[:, 0]; V, N, mid, ao = np.concatenate([V, V[o]]), np.concatenate([N, N[o]]), np.concatenate([mid, key[:, 1].astype(mid.dtype)]), np.concatenate([ao, ao[o]])
    return V, N, mid, ao, [T[kind[pick] == q].reshape(-1) for q in range(3)]


# nw: how much a bend in the light counts against one in the shape, in metres. shine: how much more it counts on painted panels. With too little of it a door reflects like crumpled foil.
LODS = [dict(target=74000, err=0.0009, nw=0.05, shine=40, prune=False, loose=False), dict(target=17000, err=0.0045, nw=0.03, shine=10, prune=True, loose=False), dict(target=4600, err=0.022, nw=0.02, shine=6, prune=True, loose=True)]
WHEEL = [dict(target=6800, err=0.0018, nw=0.02, prune=False, loose=False), dict(target=900, err=0.012, nw=0.01, prune=True, loose=True)]


def main(name, out):
    t0 = time.time(); c, P, W, S = assemble(name); names, wnames, jobs, blobs, head = [], [], [], [], {"car": name.replace("_", "-")}
    far = {}
    for (m, p), v in P.items():
        if m in ("mesh", "lens", "drop", "amberglass", "optic") or p in (5, 6) and not getattr(c, "open", False) or (m in INSIDE and hasattr(c, "closed")): continue
        k = ("farglass", 0) if m == "glass" else ("redlens", p) if m == "redglass" else (m, p); far[k] = tuple(np.concatenate([a, b]) for a, b in zip(far[k], v)) if k in far else v
    import importlib; only = hasattr(importlib.import_module(name), "BODY")  # another body for a car that already has wheels
    meshes = [("body", P, names, LODS[:1]), ("far", far, names, LODS[1:])] + ([] if only else [("w" + k, {(m, g): v for (m, g), v in w.items()}, wnames, WHEEL) for k, w in W.items()]); data = {}
    occ = [p for (m, q), (p, _) in P.items() if m not in GLASS]; 
    for k, z, t, r in (("f", -S["a"], S["tf"], S["rf"]), ("r", S["b"], S["tr"], S["rr"])):
        for s in (1, -1): occ += [p * [s, 1, 1] + [s * t, r, z] for (m, g), (p, _) in W[k].items() if g != 2]
    occ = np.concatenate(occ); g = 30.0; ground = np.array([[[-g, 0, -g], [g, 0, g], [g, 0, -g]], [[-g, 0, -g], [-g, 0, g], [g, 0, g]]]); occ = np.concatenate([occ, ground])
    with tempfile.TemporaryDirectory() as d:
        for id_, grp, nm, lods in meshes:
            V, N, mid, I = flat(grp, nm); data[id_] = (V, N, mid); cls = np.array([2 if a in GLASS else 0 if M[a][1] and b == 0 and id_[0] != "w" else 1 for a, b in nm], np.uint32)[mid]
            V.tofile(f"{d}/{id_}.v"); N.tofile(f"{d}/{id_}.n"); cls.tofile(f"{d}/{id_}.c"); [I.tofile(f"{d}/{id_}.{k}.i") for k in range(len(lods))]; jobs.append(dict(id=id_, lods=lods))
        json.dump(dict(meshes=jobs), open(f"{d}/job.json", "w")); print(name, subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "simplify.mjs"), d], capture_output=True, text=True, check=True).stdout.strip())
        recs = []
        for id_, _, nm, lods in meshes:
            V, N, mid = data[id_]; got = [[np.fromfile(f"{d}/{id_}.{k}.{q}.o", np.uint32) for q in range(3)] for k in range(len(lods))]; used = np.unique(np.concatenate([x for g_ in got for x in g_])); ao = np.ones(len(V))
            if id_[0] == "w": off = [S["tf"], S["rf"], -S["a"]] if id_ == "wf" else [S["tr"], S["rr"], S["b"]]; ao[used] = np.maximum(shade(V[used] + off, N[used], occ, 80), 0.10)
            else: ao[used] = shade(V[used], N[used], occ)
            kind = np.array([2 if a in GLASS else 0 if M[a][1] and b == 0 and id_[0] != "w" else 1 for a, b in nm]); weak = np.array([a == "gap" for a, _ in nm])
            for k, g_ in enumerate(got):
                V1, N1, m1, a1, g1 = pure(V, N, mid, ao, g_, kind, weak)
                for q, x in enumerate(g1):
                    if len(x): s, nv, ni = pack(V1, N1, m1, a1, x); recs.append([id_, k, q, nv, ni]); blobs.append(s)
    head.update(mats=lib(names), wheel=lib(wnames), meshes=recs, wheelAt=list(getattr(c, "wheel", (0, 0, 0, 0))), driver=list(c.driver)); z = zlib.compressobj(9, zlib.DEFLATED, -15, 9); body = z.compress(b"".join(blobs)) + z.flush(); h = json.dumps(head, separators=(",", ":")).encode()
    open(f"{out}/{name.replace('_', '-')}.bin", "wb").write(b"SRL1" + struct.pack("<I", len(h)) + h + body); print(name, len(h) + len(body) + 8, "bytes", [(r[0], r[1], r[2], r[3], r[4] // 3) for r in recs], round(time.time() - t0, 1), "s")


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)) or "."); [main(n, os.path.abspath(sys.argv[1])) for n in sys.argv[2:]]
