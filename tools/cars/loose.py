"""python loose.py <car> ...: lists every part of a car that touches nothing, so that no wing or diffuser hangs in the air."""
import sys
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from build import assemble

def pieces(P):
    """Connected shells: triangles that share a corner."""
    keys = list(P); T = np.concatenate([P[k][0] for k in keys]); mat = np.concatenate([np.full(len(P[k][0]), i) for i, k in enumerate(keys)])
    q = np.round(T.reshape(-1, 3) * 2e4).astype(np.int64); q = np.concatenate([q, np.repeat(mat, 3)[:, None]], 1); _, inv = np.unique(q, axis=0, return_inverse=True); I = inv.reshape(-1, 3); n = I.max() + 1
    e = np.concatenate([I[:, [0, 1]], I[:, [1, 2]]]); _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), False); return T, mat, lab[I[:, 0]], keys

def spread(T, step=0.006):
    """Points all over a set of triangles, no further apart than the step. Counted along the long sides and across the shortest, so slivers stay cheap."""
    e = np.stack([np.linalg.norm(T[:, 2] - T[:, 1], axis=1), np.linalg.norm(T[:, 0] - T[:, 2], axis=1), np.linalg.norm(T[:, 1] - T[:, 0], axis=1)], 1); k = e.argmin(1); r = np.arange(len(T)); a, b, c = T[r, k], T[r, (k + 1) % 3], T[r, (k + 2) % 3]
    n = np.ceil(e.max(1) / step).astype(int).clip(1, 500); m = np.ceil(e.min(1) / step).astype(int).clip(1, 500); out = [T.reshape(-1, 3)]
    for q in np.unique(n * 1000 + m):
        s = n * 1000 + m == q; u, v = [x.ravel() for x in np.meshgrid(np.linspace(0, 1, q // 1000 + 1), np.linspace(0, 1, q % 1000 + 1))]; out.append((a[s][:, None] + u[None, :, None] * ((b - a)[s][:, None] + v[None, :, None] * (c - b)[s][:, None])).reshape(-1, 3))
    return np.concatenate(out)

def loose(name, cell=0.005):
    """Parts count as joined when they come within about one cell of each other."""
    _, P, _, _ = assemble(name); T, mat, lab, keys = pieces(P); n = lab.max() + 1; pts, C, O = [], [], []; key = lambda c: (c[:, 0] * 4096 + c[:, 1]) * 4096 + c[:, 2]
    for k in range(n): p = spread(T[lab == k]); p = p[np.unique(np.round(p / 0.002).astype(np.int64), axis=0, return_index=True)[1]].astype(np.float32); pts.append(p); q = np.unique(np.floor(p / cell).astype(np.int64) + 2000, axis=0); C.append(q); O.append(np.full(len(q), k))
    A = np.concatenate(pts); own = np.repeat(np.arange(n), [len(p) for p in pts]); C, O = np.concatenate(C), np.concatenate(O); K = key(C); order = np.argsort(K, kind="stable"); K, O, C = K[order], O[order], C[order]; first = np.concatenate([[True], K[1:] != K[:-1]]); U, lead = K[first], O[first]; pair = [np.stack([O, lead[np.cumsum(first) - 1]], 1)]
    for d in np.ndindex(3, 3, 3):
        w = key(C + np.array(d) - 1); at = np.searchsorted(U, w).clip(0, len(U) - 1); hit = U[at] == w; pair.append(np.unique(np.stack([O[hit], lead[at[hit]]], 1), axis=0))
    pair = np.concatenate(pair)
    m, g = connected_components(coo_matrix((np.ones(len(pair)), (pair[:, 0], pair[:, 1])), (n, n)), False); size = np.array([len(np.concatenate([pts[i] for i in np.flatnonzero(g == k)])) for k in range(m)]); main = np.argmax(size); tree = cKDTree(A[g[own] == main]); found = []
    for k in np.flatnonzero(np.arange(m) != main):
        p = A[g[own] == k]; d = tree.query(p)[0].min(); found.append((d, np.round(p.min(0), 3).tolist(), np.round(p.max(0), 3).tolist(), sorted({f"{keys[i][0]}/{keys[i][1]}" for i in mat[np.isin(lab, np.flatnonzero(g == k))]})))
    return sorted(found, key=lambda x: -x[0])

if __name__ == "__main__":
    for name in sys.argv[1:]:
        f = loose(name); print(name, "is in one piece" if not f else f"has {len(f)} loose parts")
        for d, a, b, k in f: print(f"  {d * 1000:6.1f} mm away  {a} .. {b}  {', '.join(k)}")
