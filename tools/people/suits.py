"""python suits.py <out dir> <file>=<suit.npz>[:seat] ...: dresses the simulated suits, thins them out and packs them with a small skeleton.

Every point keeps the place it had on the flat-standing pattern ("r"), so the game can paint stripes, numbers and names on it whatever the pose.
"""
import json, os, struct, subprocess, sys, tempfile, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE]
from human import *
from bag import Bag
import dress, poses
import importlib.util as iu
_s = iu.spec_from_file_location("cars_pack", os.path.join(HERE, "..", "cars", "pack.py")); sys.path.append(os.path.join(HERE, "..", "cars")); cars = iu.module_from_spec(_s); _s.loader.exec_module(cars)

#        name     joint (head of)     parent, and which bones of the big skeleton it replaces
RIG = [("hips", None, -1), ("spine", "spine04", 0), ("chest", "spine02", 1), ("neck", "neck01", 2), ("head", "head", 3)] + [(n + s, j + "." + s, p) for s, o in (("L", 0), ("R", 4)) for n, j, p in (("clav", "clavicle", 2), ("arm", "upperarm01", 5 + o), ("fore", "lowerarm01", 6 + o), ("hand", "wrist", 7 + o))] + [(n + s, j + "." + s, p) for s, o in (("L", 0), ("R", 3)) for n, j, p in (("thigh", "upperleg01", 0), ("shin", "lowerleg01", 13 + o), ("foot", "foot", 14 + o))]
STARTS = {"root": 0, "spine04": 1, "spine02": 2, "neck01": 3, "head": 4, **{f"{b}.{s}": i + o for s, o in (("L", 0), ("R", 4)) for b, i in (("clavicle", 5), ("upperarm01", 6), ("lowerarm01", 7), ("wrist", 8))}, **{f"{b}.{s}": i + o for s, o in (("L", 0), ("R", 3)) for b, i in (("upperleg01", 13), ("lowerleg01", 14), ("foot", 15))}}
PART = dict(suit=0, collar=1, belt=2, strapL=3, strapR=3, zip=4, gloveL=5, gloveR=5, bootL=6, bootR=6, harness=7, yoke=8, cuffAL=1, cuffAR=1, hemL=0, hemR=0)


def small(W):
    """Weights of the big skeleton gathered on the small one, four per point, bytes that add up to 255."""
    g = []
    for b in BONES:
        while b["name"] not in STARTS: b = BONES[BI[b["parent"]]]
        g.append(STARTS[b["name"]])
    w = np.zeros((len(W), len(RIG))); np.add.at(w.T, np.array(g), W.T); i = np.argsort(-w, 1)[:, :4]; v = np.take_along_axis(w, i, 1); v /= v.sum(1, keepdims=True); q = np.round(v * 255).astype(int); q[:, 0] += 255 - q.sum(1); o = np.argsort(np.where(q > 0, i, 99), 1); return np.where(np.take_along_axis(q, o, 1) > 0, np.take_along_axis(i, o, 1), 0), np.take_along_axis(q, o, 1)


def pack(out, name, npz, seat):
    t0 = time.time(); d = dict(np.load(npz)); P, M = d["P"], d["M"]; parts = dress.dress(d, seat); VV, NN, RR, WW, KK, FF, o = [], [], [], [], [], [], 0
    for n, (V, F, W, R) in parts.items():
        VV.append(metres(V)); NN.append(dress.normals(metres(V), F)); RR.append(metres(R)); WW.append(W / np.maximum(W.sum(1, keepdims=True), 1e-9)); KK.append(np.full(len(V), PART[n])); FF.append(dress.split(F) + o); o += len(V)
    V, N, R, W, K, F = (np.concatenate(a) for a in (VV, NN, RR, WW, KK, FF)); N[np.linalg.norm(N, axis=1) < 1e-9] = [0, 1, 0]; N = N / np.linalg.norm(N, axis=1, keepdims=True)
    LODS = [dict(target=26000, err=.0010, nw=.010, prune=False, loose=False), dict(target=9500, err=.0035, nw=.005, prune=True, loose=True), dict(target=2600, err=.006, nw=.010, prune=True, loose=True), dict(target=700, err=.016, nw=.008, prune=True, loose=True)] if seat else [dict(target=36000, err=.0013, nw=.010, prune=False, loose=False), dict(target=5200, err=.004, nw=.010, prune=True, loose=True), dict(target=1300, err=.012, nw=.008, prune=True, loose=True)]
    with tempfile.TemporaryDirectory() as t:
        V.astype(np.float32).tofile(f"{t}/a.v"); N.astype(np.float32).tofile(f"{t}/a.n"); np.zeros(len(V), np.uint32).tofile(f"{t}/a.c"); [F.astype(np.uint32).ravel().tofile(f"{t}/a.{k}.i") for k in range(len(LODS))]; json.dump(dict(meshes=[dict(id="a", lods=LODS)]), open(f"{t}/job.json", "w")); print(subprocess.run(["node", os.path.join(HERE, "..", "cars", "simplify.mjs"), t], capture_output=True, text=True, check=True).stdout.strip()); I = [np.fromfile(f"{t}/a.{k}.0.o", np.uint32).reshape(-1, 3).astype(int) for k in range(len(LODS))]
    head = (REGION[QUADS] <= NECK).all(1); hq = metres(skin(P, M))[QUADS[head]]; occ = np.concatenate([V[F], hq[:, [0, 1, 2]], hq[:, [0, 2, 3]]]) if not seat else V[F]; used = np.unique(np.concatenate([i.ravel() for i in I])); ao = np.zeros(len(V)); ao[used] = cars.shade(V[used].astype(np.float32), N[used].astype(np.float32), occ.astype(np.float32), 128, .55); bi, bw = small(W); oct_ = N / np.abs(N).sum(1, keepdims=True); neg = oct_[:, 2] < 0; xy = oct_[:, :2].copy(); xy[neg] = (1 - np.abs(oct_[neg][:, [1, 0]])) * np.where(oct_[neg][:, :2] >= 0, 1, -1); b = Bag(); info = []
    for k, i in enumerate(I): info.append(b.mesh(f"m{k}", i, ("p", V, "h", 3, 2e-4), ("n", xy, "h", 2, 4e-3), ("r", R, "h", 3, 5e-4), ("k", K, "b", 1, 1), ("ao", np.clip(ao, 0, 1) * 63, "b", 1, 1), ("bi", bi, "b", 4, 1), ("bw", bw, "b", 4, 1)))
    go = lambda j: (M[BI[j]] @ np.r_[joint(P, f"{j}____head"), 1])[:3]; hips = (go("upperleg01.L") + go("upperleg01.R")) / 2; J = [metres(hips if j is None else go(j)).round(4).tolist() for _, j, _ in RIG]
    S = np.diag([-.1, .1, -.1]); mat = lambda j: np.c_[S @ M[BI[j]][:3, :3] @ np.linalg.inv(S), metres(M[BI[j]][:3, 3])].round(5).ravel().tolist()  # how the pose moves chest, neck and head (metres in, metres out)
    size = b.save(f"{out}/{name}.bin", joints=J, chest=mat("spine01"), neckm=mat("neck02"), headm=mat("head"), neck=metres(joint(P, "neck01____head")).round(4).tolist(), carry=None if seat else [*metres(np.array(poses.CARRY["at"])).round(4).tolist(), *(S @ poses.CARRY["turn"] @ np.linalg.inv(S)).round(5).ravel().tolist()], rest=[metres(joint(P, f"{j}____head")).round(4).tolist() for j in ("neck01", "spine04", "upperarm01.L", "lowerarm01.L", "wrist.L", "upperleg01.L", "lowerleg01.L", "foot.L")]); print(name, size, "bytes", info, round(time.time() - t0, 1), "s")


if __name__ == "__main__":
    out = os.path.abspath(sys.argv[1]); os.makedirs(out, exist_ok=True)
    for a in sys.argv[2:]: n, f = a.split("="); seat = f.endswith(":seat"); pack(out, n, f.removesuffix(":seat"), seat)
