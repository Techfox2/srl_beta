"""python talk.py <heads.bin> <out dir>: the mouth of the twelve faces. Needs MH, see human.py.

heads.bin holds a blink and a smile. This adds what a mouth does when somebody speaks, for the very same points, and the teeth and the tongue behind the lips.
heads.bin itself stays as it is: its points are found again by where they are.
"""
import json, os, struct, sys, zlib
import numpy as np
from scipy.spatial import cKDTree
from bag import Bag
from faces import FACES
from heads import IMG, Image, expression
from human import *
from wear import normals

FACE = [("open", (("mouth-open", 1.0),)), ("round", (("mouth-pursing", .55), ("mouth-protusion", .5)))]


def points(path):
    """The mean face of heads.bin."""
    d = open(path, "rb").read(); n = struct.unpack("<I", d[4:8])[0]; meta = json.loads(d[8:8 + n]); raw = np.frombuffer(zlib.decompress(d[8 + n:], -15), np.uint8); o = 0
    for name, kind, c, k, step in meta["arrays"]:
        size = c * k * (1 if kind == "b" else 2)
        if name == "face": z = raw[o:o + size].reshape(k, 2, c).astype(np.int32); z = z[:, 0] | z[:, 1] << 8; v = (z >> 1) ^ -(z & 1); return np.cumsum(v, 1).astype(np.int16).T * step
        o += size


def main(heads, out):
    at = points(heads); rows = []
    for f in FACES:
        g = {k: v for k, v in f.items() if k not in ("brow", "texture")}; P = human(muscle=.6, weight=.45, **g); expression(P, f, (("mouth-corner-puller", .22), ("mouth-elevation", .05))); keep = (REGION[QUADS] <= NECK).all(1) & (UV[QUV].mean(1)[:, 0] > .2); Q = QUADS[keep]; hd = P[REGION == HEAD]; size = .224 + .010 * (1 - f["female"]); chin = P[Q[(REGION[Q] == HEAD).all(1)]].reshape(-1, 3); s = size / ((hd[:, 1].max() - chin[(chin[:, 2] > .9)][:, 1].min()) * .1)
        eye = proxy("eyes_high-poly", P); mid = np.array([0, eye[:, 1].mean(), eye[:, 2].mean()]); G = lambda A: metres(A - mid) * s; E = [expression(P.copy(), f, e) for _, e in FACE]
        rows.append([G(P)] + [metres(e - P) * s for e in E] + [G(proxy("teeth_teeth_base", P)), metres(proxy("teeth_teeth_base", E[0]) - proxy("teeth_teeth_base", P)) * s, G(proxy("tongue_tongue01", P)), metres(proxy("tongue_tongue01", E[0]) - proxy("tongue_tongue01", P)) * s])
    M = [np.mean([r[i] for r in rows], 0) for i in range(len(rows[0]))]; d, i = cKDTree(M[0]).query(at); print("points found again:", len(at), "furthest", round(d.max() * 1000, 3), "mm"); assert d.max() < 3e-4; b = Bag()
    for (n, _), D in zip(FACE, M[1:3]): D = D[i]; on = np.flatnonzero(np.linalg.norm(D, axis=1) > 5e-5); b.put(n + ".at", on); b.put(n, D[on], "h", 3, 1e-5)
    # Teeth and tongue: behind the lower lip when it goes down. In the source they stand still too much.
    R, D = M[0], M[1]; lip = (np.abs(R[:, 0]) < .008) & (REGION <= NECK) & (D[:, 1] < -.02); lip &= R[:, 1] > R[lip, 1].max() - .006; after = R[lip] + D[lip]; info = {}
    for n, k in (("teeth_teeth_base.png", 256), ("tongue_tongue01.jpg", 64)): IMG(n).convert("RGBA").convert("RGB").resize((k, k), Image.LANCZOS).save(f"{out}/cast-{n.split('_')[0]}.webp", quality=84)
    for name, f, V, d in (("teeth", "teeth_teeth_base", M[3], M[4]), ("tongue", "tongue_tongue01", M[5], M[6])):
        a = read(f"proxies/{f}.pack")[1]; X_, U_ = polys(a); uv = a["uvs"].reshape(-1, 2).astype(float); t = name == "teeth"; low = d[:, 1] < -.010 if t else np.ones(len(d), bool); front = low & (np.abs(V[:, 0]) < .008); d[low] = [0, after[:, 1].max() + (.0012 if t else -.0035) - V[front, 1].max(), max(.012, after[:, 2].min() + (.006 if t else .013) - V[front, 2].min())]; d[~low] = 0
        N = normals(V, X_); cr = np.stack([X_, U_], -1).reshape(-1, 2); w, iv = np.unique(cr, axis=0, return_inverse=True); v = w[:, 0]; info[name] = b.mesh(name, iv.reshape(-1, 3), ("p", V[v], "h", 3, 1e-4), ("nn", N[v], "h", 3, 4e-3), ("uv", uv[w[:, 1]], "h", 2, 2e-4), ("open", d[v], "h", 3, 2e-5))
    k = int(cKDTree(at).query(after.mean(0) - D[lip].mean(0))[1]); print("talk.bin", b.save(f"{out}/talk.bin", lip=k), info)


if __name__ == "__main__": main(sys.argv[1], sys.argv[2])
