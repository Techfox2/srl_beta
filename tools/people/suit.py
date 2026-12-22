"""Race suits: a loose shell round the body, dropped on it by a cloth simulation while the body moves into its pose.

    python suit.py <build> <pose> <out.npz>
Needs Blender as a Python module (pip install bpy) and MH (see human.py).
"""
import sys, time
import numpy as np
from human import *
import poses

OPT = dict(bend=8, grow=.04, belt=.075)
BUILDS = {"slim": dict(female=.8, muscle=.58, weight=.36, height=.50), "medium": dict(female=.4, muscle=.66, weight=.44, height=.50), "broad": dict(female=0., muscle=.74, weight=.60, height=.50)}
TALL = {"slim": 1.71, "medium": 1.76, "broad": 1.80}


def catmull(F, *A):
    """One round of Catmull-Clark on quads with open edges. Every array in A is a per-vertex attribute; the first is the position."""
    F = np.asarray(F); n = len(A[0]); E = np.sort(np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2), 1); u, inv, cnt = np.unique(E, axis=0, return_inverse=True, return_counts=True); inv = inv.reshape(-1, 4); m = len(u); out = []
    val = np.bincount(F.ravel(), minlength=n); edge = cnt == 1; rim = np.zeros(n, bool); rim[u[edge].ravel()] = True
    for a in A:
        a = np.asarray(a, float); a2 = a.reshape(n, -1); fc = a2[F].mean(1); s = np.zeros((m, a2.shape[1])); np.add.at(s, inv.ravel(), np.repeat(fc, 4, 0)); mid = a2[u].mean(1); e = np.where(edge[:, None], mid, (a2[u].sum(1) + s) / 4)
        fs = np.zeros_like(a2); np.add.at(fs, F.ravel(), np.repeat(fc, 4, 0)); es = np.zeros_like(a2); ec = np.zeros(n); np.add.at(es, u.ravel(), np.repeat(mid, 2, 0)); np.add.at(ec, u.ravel(), 1); k = np.maximum(val, 1)[:, None]; v = (fs / k + 2 * es / np.maximum(ec, 1)[:, None] + (k - 3) * a2) / k
        bs = np.zeros_like(a2); np.add.at(bs, u[edge].ravel(), np.repeat(mid[edge], 2, 0)); v[rim] = a2[rim] * .5 + bs[rim] * .25; out.append(np.concatenate([v, e, fc]).reshape((-1,) + a.shape[1:]))
    i = np.arange(len(F)); f = n + m + i; e0, e1, e2, e3 = (n + inv[:, k] for k in range(4)); G = np.concatenate([np.stack(q, 1) for q in ((F[:, 0], e0, f, e3), (F[:, 1], e1, f, e0), (F[:, 2], e2, f, e1), (F[:, 3], e3, f, e2))]); return (G, *out)


def compact(F, *A):
    ids, inv = np.unique(F, return_inverse=True); return (inv.reshape(F.shape), *[a[ids] for a in A], ids)


def relax(P, F, n, k=.5, fixed=None):
    """Laplacian smoothing; open edges only slide along themselves."""
    E = np.unique(np.sort(np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2), 1), axis=0); c = np.bincount(E.ravel(), minlength=len(P))[:, None]; P = P.copy()
    for _ in range(n):
        s = np.zeros_like(P); np.add.at(s, E[:, 0], P[E[:, 1]]); np.add.at(s, E[:, 1], P[E[:, 0]]); Q = P + (s / np.maximum(c, 1) - P) * k
        if fixed is not None: Q[fixed] = P[fixed]
        P = Q
    return P


def normals(P, F):
    n = np.cross(P[F[:, 2]] - P[F[:, 0]], P[F[:, 3]] - P[F[:, 1]]) if F.shape[1] == 4 else np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); o = np.zeros_like(P)
    for k in range(F.shape[1]): np.add.at(o, F[:, k], n)
    return o / np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-12)


def frame(P):
    """How far along each limb a point is, for cuffs, looseness and painted panels. All in decimetres of the rest pose."""
    j = lambda b, e="head": joint(P, f"{b}____{e}"); out = {}
    for s, k in (("L", 1), ("R", -1)):
        out["arm" + s] = (j(f"upperarm01.{s}"), j(f"lowerarm01.{s}"), j(f"wrist.{s}")); out["leg" + s] = (j(f"upperleg01.{s}"), j(f"lowerleg01.{s}"), j(f"foot.{s}"))
    out["neck"] = j("neck01"); out["waist"] = j("spine04"); out["hip"] = j("root"); return out


def body(build):
    b = BUILDS[build]; P = human(**b); h = P[REGION <= FOOT]; k = TALL[build] * 10 / (h[:, 1].max() - h[:, 1].min()); P = P * k; P[:, 1] -= P[REGION <= FOOT][:, 1].min(); return P


def plain(Q, F, reg):
    """A body without its small shapes: what a thick suit lets through."""
    a = relax(Q, F, 3, .4); b = relax(Q, F, 200, .5); n = normals(b, F); b = b + n * relax(((Q - b) * n).sum(1)[:, None], F, 60, .5); w = np.isin(reg, (CHEST, HIPS)).astype(float); E = np.unique(np.sort(np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2), 1), axis=0); c = np.bincount(E.ravel(), minlength=len(Q))
    for _ in range(5): s = np.bincount(E[:, 0], w[E[:, 1]], len(Q)) + np.bincount(E[:, 1], w[E[:, 0]], len(Q)); w = .5 * w + .5 * s / np.maximum(c, 1)
    return a * (1 - w[:, None]) + b * w[:, None]


def garment(P, size=.12):
    """The suit in the rest pose. Not an offset of the body: a cut of its own, straight sleeves and trouser legs, made as a distance field and turned into even squares."""
    import bpy
    from scipy.spatial import cKDTree
    from skimage.measure import marching_cubes
    fr = frame(P); F, Q, W, ids = compact(QUADS[(REGION[QUADS] <= FOOT).all(1)], P, WEIGHTS); Q = plain(Q, F, REGION[ids]); G, V, U = catmull(F, Q, W); G, V, U = catmull(G, V, U); n = normals(V, G); n *= np.sign((n * (V - V.mean(0))).sum()); tree = cKDTree(V); h = .10
    lo, hi = np.array([-5.4, fr["legL"][2][1] - .4, V[:, 2].min() - .5]), np.array([5.4, fr["neck"][1] + .8, 3.2]); ax = [np.arange(a, b, h) for a, b in zip(lo, hi)]; q = np.stack(np.meshgrid(*ax, indexing="ij"), -1); near = tree.query(q.reshape(-1, 3), k=6, distance_upper_bound=1.2); i = np.minimum(near[1], len(V) - 1); e = q.reshape(-1, 1, 3) - V[i]; f = (e * n[i]).sum(-1); w = 1 / (near[0] + .02) ** 2; w[~np.isfinite(near[0])] = 0; d = np.where(w.sum(1) > 0, (f * w).sum(1) / np.maximum(w.sum(1), 1e-9), 1.2).reshape(q.shape[:3])
    far = near[0][:, 0].reshape(d.shape); d = np.where(np.isfinite(far) & (np.abs(d) < .6 * far), np.sign(d) * far, d) - .085
    def cone(p, r):
        """A chain of points with a radius each, blended."""
        best = np.full(d.shape, 9.0)
        for a, b, ra, rb in zip(p[:-1], p[1:], r[:-1], r[1:]): v = b - a; t = np.clip(((q - a) @ v) / (v @ v), 0, 1); best = np.minimum(best, np.linalg.norm(q - a - t[..., None] * v, axis=-1) - (ra + (rb - ra) * t))
        return best
    def mix(a, b, k): t = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - t) + a * t - k * t * (1 - t)
    girth = lambda c, v, r=1.6: np.median(np.linalg.norm((lambda e: e - (e @ v)[:, None] * v)(V[(np.abs((V - c) @ v) < .12) & (np.linalg.norm(V - c, axis=1) < r)] - c), axis=1))
    unit = lambda v: v / np.linalg.norm(v)
    for s in "LR":
        a, b, c = fr["leg" + s]; v = unit(c - b); k = girth(b, v, 1.0); top = a * .62 + b * .38; g = girth(a * .72 + b * .28, unit(b - a), 1.15); kn = b + [0, 0, .05]; d = mix(d, cone([a * .92 + b * .08, top, kn, b * .5 + c * .5 + [0, 0, -.12], c + [0, 0, -.02], c - [0, .5, 0]], [g * .80, g * .97, max(k + .16, .72), .70, .59, .56]), .22)
        a, b, c = fr["arm" + s]; k = girth(b, unit(c - b), .8); g = girth(a * .6 + b * .4, unit(b - a), .8); d = mix(d, cone([a * .72 + b * .28, b, b * .4 + c * .6, c], [g + .12, k + .19, .50, .40]), .12)
    for k in range(3): d = np.moveaxis(d, k, 0); d[0], d[-1] = np.maximum(d[0], .3), np.maximum(d[-1], .3); d = np.moveaxis(d, 0, k)
    X, T, _, _ = marching_cubes(d, 0, spacing=(h,) * 3); X += lo; print("field", d.shape, d.min().round(2), d.max().round(2), len(X), X.min(0).round(2), X.max(0).round(2))
    bpy.ops.wm.read_factory_settings(use_empty=True); me = bpy.data.meshes.new("g"); me.from_pydata(X.tolist(), [], T.tolist()); o = bpy.data.objects.new("g", me); bpy.context.scene.collection.objects.link(o); r = o.modifiers.new("r", "REMESH"); r.mode = "VOXEL"; r.voxel_size = size; e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); V2 = np.array([v.co for v in e.vertices]); F2 = np.array([list(p.vertices) for p in e.polygons if len(p.vertices) == 4])
    print("squares", len(V2), len(F2), V2.min(0).round(2), V2.max(0).round(2))
    # Openings: neck, wrists, ankles. Edges are pulled onto the cutting plane so that they are clean.
    nk = fr["neck"]; cuts = [(np.array([0, nk[1] + .06, nk[2]]), unit(np.array([0, 1., .42])), lambda p: (np.hypot(p[:, 0], p[:, 2] - nk[2]) < 1.3) & (p[:, 1] > nk[1] - 1.5))]
    for s in "LR":
        k = 1 if s == "L" else -1; a, b, c = fr["arm" + s]; v = unit(c - b); cuts.append((c - v * .02, v, lambda p, k=k, c=c: (p[:, 0] * k > 2.2) & (np.linalg.norm(p - c, axis=1) < 1.8))); a, b, c = fr["leg" + s]; cuts.append((c + [0, .02, 0], np.array([0, -1., 0]), lambda p, k=k: p[:, 0] * k > 0))
    for o_, v, where in cuts: c = V2[F2].mean(1); F2 = F2[~(where(c) & ((c - o_) @ v > 0))]
    F2, V2, _ = compact(F2, V2); lab = np.arange(len(V2)); E = np.stack([F2, np.roll(F2, -1, 1)], -1).reshape(-1, 2)
    while True:
        l2 = lab.copy(); np.minimum.at(l2, E[:, 0], lab[E[:, 1]]); np.minimum.at(l2, E[:, 1], lab[E[:, 0]])
        if (l2 == lab).all(): break
        lab = l2
    big = np.bincount(lab).argmax(); F2, V2, _ = compact(F2[lab[F2[:, 0]] == big], V2); E = np.sort(np.stack([F2, np.roll(F2, -1, 1)], -1).reshape(-1, 2), 1); u, cnt = np.unique(E, axis=0, return_counts=True); rim = np.zeros(len(V2), bool); rim[u[cnt == 1].ravel()] = True
    for o_, v, where in cuts: k = rim & where(V2) & (np.abs((V2 - o_) @ v) < .5); V2[k] -= ((V2[k] - o_) @ v)[:, None] * v
    V2 = relax(V2, F2, 6, .5, rim); dist, i = tree.query(V2, k=8); w = 1 / (dist + .05) ** 2; W2 = (U[i] * (w / w.sum(1, keepdims=True))[..., None]).sum(1); W2 = relax(W2, F2, 12, .5); W2 /= W2.sum(1, keepdims=True)
    y = V2[:, 1]; arm = np.abs(V2[:, 0]) > 1.9; pin = rim.astype(float); wy = fr["waist"][1] + .10; pin = np.maximum(pin, np.where(~arm, np.exp(-((y - wy) / .16) ** 2) * .55, 0)); return F2, V2, V2, W2, pin, rim, fr


def hem(S, V, F, rim):
    """Sews the edges: the cloth just before an opening runs into it without frills."""
    from scipy.spatial import cKDTree
    d = cKDTree(S[rim]).query(S)[0]; w = np.clip(1 - (d - .10) / .32, 0, 1)[:, None]; E = np.unique(np.sort(np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2), 1), axis=0); c = np.bincount(E.ravel(), minlength=len(V))[:, None]
    for _ in range(60): s = np.zeros_like(V); np.add.at(s, E[:, 0], V[E[:, 1]]); np.add.at(s, E[:, 1], V[E[:, 0]]); Q = V + (s / np.maximum(c, 1) - V) * .5 * w; Q[rim] = V[rim]; V = Q
    return V


def simulate(name, posename, size=.12, frames=(26, 48), quality=5):
    import bpy
    t0 = time.time(); P = body(name); G, V, S, U, pin, rim, fr = garment(P, size); keys = 9; print(name, posename, len(S), "points")
    # The body underneath: the same patch one step coarser, a touch slimmer.
    reg = REGION[QUADS]; BF, BQ, BW, bi = compact(QUADS[(reg <= FOOT).all(1)], P, WEIGHTS); reg_of = REGION[bi]; BQ = plain(BQ, BF, reg_of); BF, BQ, BW = catmull(BF, BQ, BW); BQ = BQ - normals(BQ, BF) * np.sign((normals(BQ, BF) * (BQ - BQ.mean(0))).sum()) * .02
    R = getattr(poses, posename)(P)
    def at(t): return pose(P, *R.out(t))
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.frame_start, sc.frame_end = 1, frames[1]; sc.gravity = (0, 0, -9.81)
    zup = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1) * .1
    def obj(nm, F, pts):
        me = bpy.data.meshes.new(nm); me.from_pydata(zup(pts[0]).tolist(), [], F.tolist()); o = bpy.data.objects.new(nm, me); sc.collection.objects.link(o); o.shape_key_add(name="0", from_mix=False)
        for k, q in enumerate(pts[1:], 1):
            s = o.shape_key_add(name=str(k), from_mix=False); s.data.foreach_set("co", zup(q).astype(np.float32).ravel()); f = lambda j: 1 + (frames[0] - 1) * j / (keys - 1)
            for j, v in ((k - 1, 0), (k, 1), (k + 1, 0)):
                if j < keys: s.value = v; s.keyframe_insert("value", frame=f(j))
        ad = me.shape_keys.animation_data
        for layer in ad.action.layers:
            for st in layer.strips:
                for bag in st.channelbags:
                    for fc in bag.fcurves:
                        for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
        return o
    T = [at(.5 - .5 * np.cos(np.pi * k / (keys - 1))) for k in range(keys)]; B = obj("body", BF, [skin(BQ, m, BW) for m in T]); ax = np.array([0, 0, S[np.abs(S[:, 1] - fr["waist"][1]) < .3][:, 2].mean()]); band = np.exp(-((S[:, 1] - fr["waist"][1] - .10) / .5) ** 2) * (np.abs(S[:, 0]) < 1.9)
    def cinch(t): return (S - ax) * (1 - OPT["belt"] * t * band[:, None] * [1, 0, 1]) + ax  # the belt pulls the waist in while the body moves
    C = obj("suit", G, [skin(cinch(k / (keys - 1)), m, U) for k, m in enumerate(T)])
    co = B.modifiers.new("c", "COLLISION"); B.collision.thickness_outer = .003; B.collision.thickness_inner = .02; B.collision.cloth_friction = 12; B.collision.damping = .6
    vg = C.vertex_groups.new(name="pin")
    for w in np.unique(np.round(pin, 2)):
        if w > .01: vg.add(np.flatnonzero(np.round(pin, 2) == w).tolist(), float(w), "REPLACE")
    m = C.modifiers.new("cloth", "CLOTH"); s = m.settings; s.quality = quality; s.mass = .32; s.air_damping = 1.2; s.tension_stiffness = 22; s.compression_stiffness = 22; s.shear_stiffness = 7; s.bending_stiffness = OPT["bend"]; s.shrink_min = -OPT["grow"]; s.shrink_max = -OPT["grow"]; s.tension_damping = 12; s.compression_damping = 12; s.shear_damping = 8; s.bending_damping = .6; s.vertex_group_mass = "pin"; s.pin_stiffness = 1
    q = m.collision_settings; q.collision_quality = 3; q.distance_min = .003; q.use_self_collision = False; m.point_cache.frame_start, m.point_cache.frame_end = 1, frames[1]
    for f in range(1, frames[1] + 1): sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get(); e = C.evaluated_get(dg).to_mesh(); out = np.empty(len(S) * 3, np.float32); e.vertices.foreach_get("co", out); R = out.reshape(-1, 3) * 10; R = np.stack([R[:, 0], R[:, 2], -R[:, 1]], 1); R = hem(S, R, G, rim)
    M = T[-1]; print("simulated in", round(time.time() - t0, 1), "s; reach", R.min(0).round(2), R.max(0).round(2)); return dict(P=P, M=M, F=G, rest=S, W=U, V=R, rim=rim, pin=pin)


if __name__ == "__main__":
    for a in sys.argv[5:]: k, v = a.split("="); OPT[k] = float(v)
    np.savez_compressed(sys.argv[3], **simulate(sys.argv[1], sys.argv[2], *(float(x) for x in sys.argv[4:5])))
