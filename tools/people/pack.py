"""python pack.py <out dir> helmet: packs the helmet the way the cars are packed (see ../cars/pack.py)."""
import json, os, struct, subprocess, sys, tempfile, time, zlib
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, "..", "cars")]
import importlib.util as iu
def _load(name, path):
    s = iu.spec_from_file_location(name, path); m = iu.module_from_spec(s); s.loader.exec_module(m); return m
M = _load("people_mats", os.path.join(HERE, "mats.py")).M; cars = _load("cars_pack", os.path.join(HERE, "..", "cars", "pack.py"))

HELMET = [dict(target=24000, err=0.0007, nw=0.012, prune=False, loose=False), dict(target=3600, err=0.004, nw=0.008, prune=True, loose=True), dict(target=620, err=0.010, nw=0.006, prune=True, loose=True)]


def helmet(out):
    import helmet as h; t0 = time.time(); P = h.build(); names, recs, blobs = [], [], []; V, N, mid, I = cars.flat(P, names); far = {k: v for k, v in P.items() if k[0] not in ("mesh", "strap", "liner", "gap") and k[1] != 2}; Vf, Nf, mf, If = cars.flat(far, names)
    occ = np.concatenate([p for p, _ in P.values()]); cls = np.array([0 if M[a][1] == 4 else 1 for a, _ in names], np.uint32); data = {"body": (V, N, mid), "far": (Vf, Nf, mf)}
    with tempfile.TemporaryDirectory() as d:
        for id_, (v, n, m, i), lods in (("body", (V, N, mid, I), HELMET[:1]), ("far", (Vf, Nf, mf, If), HELMET[1:])):
            v.tofile(f"{d}/{id_}.v"); n.tofile(f"{d}/{id_}.n"); cls[m].tofile(f"{d}/{id_}.c"); [i.tofile(f"{d}/{id_}.{k}.i") for k in range(len(lods))]
        json.dump(dict(meshes=[dict(id="body", lods=HELMET[:1]), dict(id="far", lods=HELMET[1:])]), open(f"{d}/job.json", "w")); print(subprocess.run(["node", os.path.join(HERE, "..", "cars", "simplify.mjs"), d], capture_output=True, text=True, check=True).stdout.strip())
        for id_, n in (("body", 1), ("far", 2)):
            v, nn, m = data[id_]; got = [[np.fromfile(f"{d}/{id_}.{k}.{q}.o", np.uint32) for q in range(2)] for k in range(n)]; used = np.unique(np.concatenate([x for g in got for x in g])); ao = np.ones(len(v)); ao[used] = cars.shade(v[used], nn[used], occ, 96, 0.16)
            for k, g in enumerate(got):
                for q, x in enumerate(g):
                    if len(x): s, nv, ni = cars.pack(v, nn, m, ao, x); recs.append([id_, k, q, nv, ni]); blobs.append(s)
    head = dict(mats=[[M[a][0], *M[a][1:], p] for a, p in names], meshes=recs); z = zlib.compressobj(9, zlib.DEFLATED, -15, 9); body = z.compress(b"".join(blobs)) + z.flush(); h_ = json.dumps(head, separators=(",", ":")).encode()
    open(f"{out}/helmet.bin", "wb").write(b"SRL1" + struct.pack("<I", len(h_)) + h_ + body); print("helmet", len(body) + len(h_) + 8, "bytes", [(r[0], r[1], r[2], r[3], r[4] // 3) for r in recs], round(time.time() - t0, 1), "s")


if __name__ == "__main__":
    globals()[sys.argv[2]](os.path.abspath(sys.argv[1]))
