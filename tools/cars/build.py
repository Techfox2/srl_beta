"""python build.py <car> [out.pkl]: models a car and stores its triangles by (material, part)."""
import sys, importlib, pickle, time
import numpy as np

def assemble(name, flat=False):
    from parts import tris; from wheels import wheel; import json
    m = importlib.import_module(name); c = m.build(); P = c.finish(); A = json.load(open(__file__.replace("build.py", "specs.json"))); S = A.get(name.replace("_", "-")) or A[name.split("_")[0]]; W = {}
    for k, a in m.WHEELS.items():
        out = {}
        for s, g in wheel(**a):
            for mat, v in tris(s).items(): out.setdefault((mat, g), []).append(v)
        W[k] = {q: (np.concatenate([a for a, _ in v]), np.concatenate([b for _, b in v])) for q, v in out.items()}
    return c, P, W, S

def together(P, W, S):
    """One picture-ready set of triangles by material."""
    out = {}
    for (mat, _), (p, n) in P.items(): out.setdefault(mat, []).append((p, n))
    for k, z, t, r in (("f", -S["a"], S["tf"], S["rf"]), ("r", S["b"], S["tr"], S["rr"])):
        for s in (1, -1):
            for (mat, g), (p, n) in W[k].items():
                if g == 2: continue
                q, m = p.copy(), n.copy()
                if s < 0 and mat == "letter": q[..., ::2] *= -1; m[..., ::2] *= -1  # turned round, or the tyre's name would be mirrored
                elif s < 0: q[..., 0] *= -1; m[..., 0] *= -1; q, m = q[:, ::-1], m[:, ::-1]
                out.setdefault(mat, []).append((q + [s * t, r, z], m))
    return {k: (np.concatenate([a for a, _ in v]), np.concatenate([b for _, b in v])) for k, v in out.items()}

if __name__ == "__main__":
    t = time.time(); c, P, W, S = assemble(sys.argv[1]); o = together(P, W, S); print(sys.argv[1], round(time.time() - t, 1), "s", sum(len(v[0]) for v in P.values()), "body tris", {k: sum(len(v[0]) for v in w.values()) for k, w in W.items()})
    pickle.dump(o, open(sys.argv[2], "wb"))
