"""Things made for the head: the scalp for very short and curly hair, a team cap, a headscarf. Built on the average face (metres, eyes at the origin, face -z)."""
import numpy as np
from scipy.spatial import cKDTree


def normals(P, T):
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); o = np.zeros_like(P)
    for k in range(3): np.add.at(o, T[:, k], n)
    return o / np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-12)


def scalp(P, T):
    """How much hair grows on each point, 0 to 1, soft at the hairline."""
    x, y, z = P.T; ax = np.abs(x); front = .058 + .30 * np.maximum(ax - .045, 0)                # height of the hairline over the eyes
    line = np.interp(z, [-.10, -.03, .015, .055, .080, .10, .19], [.062, .050, .012, -.012, -.050, -.066, -.072]); line = np.where(z < -.03, np.maximum(line, front - .9 * np.maximum(z + .075, 0)), line); m = np.clip((y - line) / .016 + .5, 0, 1)
    ear = np.hypot((z - .068) / .024, (y + .012) / .036) < 1; m[ear & (ax > .062)] = 0; used = np.zeros(len(P), bool); used[T.ravel()] = True; m[~used] = 0; return m


def bind(P, T, V):
    """Hangs points on the nearest triangle of the head."""
    c = P[T].mean(1); n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); _, i = cKDTree(c).query(V, k=12); best = np.full(len(V), 9.0); R = np.zeros((len(V), 3), int); W = np.zeros((len(V), 3))
    for k in range(12):
        t = T[i[:, k]]; a, b, d = P[t[:, 0]], P[t[:, 1]], P[t[:, 2]]; v0, v1, v2 = b - a, d - a, V - a; d00, d01, d11, d20, d21 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1), (v2 * v0).sum(1), (v2 * v1).sum(1); q = np.maximum(d00 * d11 - d01 * d01, 1e-16); v, w = np.clip((d11 * d20 - d01 * d21) / q, 0, 1), np.clip((d00 * d21 - d01 * d20) / q, 0, 1); s = np.maximum(v + w, 1); v, w = v / s, w / s; p = a + v0 * v[:, None] + v1 * w[:, None]; e = np.linalg.norm(V - p, axis=1); m = e < best; best[m] = e[m]; R[m] = t[m]; W[m] = np.stack([1 - v - w, v, w], 1)[m]
    return R, W, V - (P[R] * W[..., None]).sum(1)


def cap(P, T):
    """Six panels with an upright front, a button, a wide bent peak. uv: around, up (peak: 2 + how far out, underside 3 + ...)."""
    used = np.unique(T); q = P[used]; q = q[q[:, 1] > .02]; n = 72; az = np.arange(n) / n * 2 * np.pi; mid = np.array([0, 0, .085]); fr = np.clip(np.cos(az), 0, 1)  # az 0 is the front
    u = np.stack([np.sin(az), -np.cos(az)], 1); v = q[:, [0, 2]] - mid[[0, 2]]; band = np.abs(q[:, 1] - np.interp(q[:, 2], [-.09, .19], [.066, .030])) < .016; base = np.array([(v[band] @ d).max() for d in u]) + .0065
    for _ in range(6): base = .25 * np.roll(base, 1) + .5 * base + .25 * np.roll(base, -1)
    low = np.interp(-np.cos(az), [-1, 1], [.056, .018]); top = q[:, 1].max() + .013; t = np.array([0, .05, .13, .24, .36, .48, .60, .72, .83, .92, .985]); rows = []
    for k in t:
        a = k * np.pi / 2; box = .40 + .18 * (1 - fr); out = base * (1 + .035 * np.sin(np.pi * k) * fr) * np.cos(a) ** box; y = low + (top - low) * np.sin(a) ** (1.0 + .25 * fr); p = np.stack([u[:, 0] * out, y, mid[2] - .012 * k ** 2 + u[:, 1] * out], 1); rows.append(p)
    skin_ = cKDTree(q); nn = normals(P, T)[used][P[used][:, 1] > .02]
    for r in rows: d, i = skin_.query(r); lift = np.maximum(.0045 - ((r - q[i]) * nn[i]).sum(1), 0); lift = np.maximum(lift, (np.roll(lift, 1) + np.roll(lift, -1)) / 2); r += nn[i] * lift[:, None]
    G = [rows[1] * [.955, 1, 1] + [0, -.002, (1 - .955) * mid[2]], rows[0] * [.965, 1, 1] + [0, .0, (1 - .965) * mid[2]]] + rows; m = len(G); G = np.concatenate(G + [np.array([[0, top + .0022, rows[-1][:, 2].mean()]])]); i = np.arange(n); j = (i + 1) % n; F = []
    for k in range(m - 1): F += [np.stack([k * n + i, k * n + j, (k + 1) * n + j], 1), np.stack([k * n + i, (k + 1) * n + j, (k + 1) * n + i], 1)]
    F.append(np.stack([(m - 1) * n + i, (m - 1) * n + j, np.full(n, m * n)], 1)); uv = np.concatenate([np.stack([az / 2 / np.pi, np.full(n, h)], 1) for h in np.r_[0, 0, t * .97 + .01]] + [[[0, 1.0]]]); crown = np.concatenate(F); c0 = len(G)
    w = 41; a = np.linspace(-1, 1, w); arc = np.radians(54) * a; g = np.degrees(arc) % 360 / 5; k0 = g.astype(int) % n; f = (g - g.astype(int))[:, None]; root = rows[0][k0] * (1 - f) + rows[0][(k0 + 1) % n] * f; root = root + (mid * [1, 0, 1] + root * [0, 1, 0] - root) * .03; th = a * np.pi / 2; front = root[w // 2, 2]; back = root[0, 2]
    edge = np.stack([np.sin(th) * np.abs(root[0, 0]) * 1.06, root[:, 1], back - (back - front + .070) * np.maximum(np.cos(th), 0) ** .72], 1); P2, U2 = [], []
    prof = [(0, .0016), (.15, .0016), (.4, .0016), (.65, .0016), (.88, .0016), (.975, .0012), (1.0, 0), (.975, -.0012), (.88, -.0016), (.6, -.0016), (.3, -.0016), (.0, -.0016)]
    for s, h in prof: e = root * (1 - s) + edge * s; e[:, 1] += -.026 * (e[:, 0] / .085) ** 2 * (s ** .8) - .010 * s ** 1.4 + .004 * np.sin(np.pi * s) + h; P2.append(e); U2.append(np.stack([(a + 1) / 2, np.full(w, (2 if h >= 0 else 3) + s * .999)], 1))
    i = np.arange(w - 1); F = []
    for k in range(len(prof) - 1): A, B = c0 + k * w + i, c0 + (k + 1) * w + i; F += [np.stack([A, B, B + 1], 1), np.stack([A, B + 1, A + 1], 1)]
    peak = np.concatenate(F); G = np.concatenate([G] + P2); uv = np.concatenate([uv] + U2); f = crown[2 * n * 3:2 * n * 8]; v = np.cross(G[f[:, 1]] - G[f[:, 0]], G[f[:, 2]] - G[f[:, 0]]); crown = crown if (v * (G[f].mean(1) - mid)).sum() > 0 else crown[:, ::-1]; f = peak[: (w - 1) * 6]; v = np.cross(G[f[:, 1]] - G[f[:, 0]], G[f[:, 2]] - G[f[:, 0]]); peak = peak if v[:, 1].sum() > 0 else peak[:, ::-1]; return G, np.concatenate([crown, peak]), uv


def scarf(P, T, h=.0029):
    """The sports kind that fits under a helmet: close round head and neck, a thin hem round the face, soft pulls at the throat."""
    from skimage.measure import marching_cubes
    Q, F = P, T
    for _ in range(2): m = Q[F]; a, b, c = m[:, 0], m[:, 1], m[:, 2]; ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2; k = len(a); Q = np.concatenate([a, b, c, ab, bc, ca]); i = np.arange(k); F = np.concatenate([np.stack(t, 1) for t in ((i, i + 3 * k, i + 5 * k), (i + 3 * k, i + k, i + 4 * k), (i + 5 * k, i + 4 * k, i + 2 * k), (i + 3 * k, i + 4 * k, i + 5 * k))]); Q, inv = np.unique(np.round(Q, 6), axis=0, return_inverse=True); F = inv.ravel()[F]
    n = normals(Q, F); tree = cKDTree(Q); lo, hi = np.array([-.115, -.190, -.140]), np.array([.115, .150, .224]); q = np.stack(np.meshgrid(*[np.arange(a, b, h) for a, b in zip(lo, hi)], indexing="ij"), -1); sh = q.shape[:3]; f = q.reshape(-1, 3); d, i = tree.query(f); s = ((f - Q[i]) * n[i]).sum(1); dist = np.where(s < 0, -d, d).reshape(sh); x, y, z = q[..., 0], q[..., 1], q[..., 2]
    def mix(a, b, k): t = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - t) + a * t - k * t * (1 - t)
    skull = (np.sqrt((x / .076) ** 2 + ((y - .034) / .090) ** 2 + ((z - .088) / .103) ** 2) - 1) * .085; throat = (np.sqrt((x / .050) ** 2 + ((y + .098) / .055) ** 2 + ((z - .020) / .062) ** 2) - 1) * .05; ears = (np.sqrt((x / .080) ** 2 + ((y + .012) / .055) ** 2 + ((z - .066) / .050) ** 2) - 1) * .05
    bun = (np.sqrt((x / .060) ** 2 + ((y - .006) / .056) ** 2 + ((z - .142) / .058) ** 2) - 1) * .055; body = mix(mix(mix(mix(np.minimum(dist, .05), skull, .022), throat, .035), ears, .045), bun, .05); pull = .0011 * np.sin((y * 210 + np.abs(x) * 170 + z * 60) + 1.4 * np.sin(z * 55)) * np.clip((-.062 - y) / .03, 0, 1) * np.clip((-.02 + y + .165) / .03, 0, 1) + .0006 * np.sin(z * 170 - y * 120) * np.clip((z - .02) / .04, 0, 1); body = body - .0048 - pull
    ring = np.sqrt((x / .0615) ** 2 + ((y + .024) / .0885) ** 2) - 1; ring = np.where(y > -.024, np.sqrt((x / .0615) ** 2 + ((y + .024) / .083) ** 2) - 1, ring) * .068; body = np.where(y < -.085, np.maximum(body, dist - .0075), body); body = np.maximum(body, -np.maximum(ring, z - .062)); hem = np.hypot(ring, np.clip(dist, -.02, .05) - .0030) - .0046; body = mix(body, np.maximum(hem, z - .060), .005); body = np.where(y < -.105, np.maximum(body, np.hypot(x, z - .062) - .080), body); body = np.maximum(body, -.160 - y)
    for k in range(3): body = np.moveaxis(body, k, 0); body[0] = np.maximum(body[0], .01); body[-1] = np.maximum(body[-1], .01); body = np.moveaxis(body, 0, k)
    V, F, _, _ = marching_cubes(body, 0, spacing=(h,) * 3); V += lo; return V, F[:, ::-1]


def thin(V, F, target, err):
    """Fewer triangles through the same tool as the cars."""
    import json, os, subprocess, tempfile
    here = os.path.dirname(os.path.abspath(__file__))
    with tempfile.TemporaryDirectory() as d:
        V.astype(np.float32).tofile(f"{d}/a.v"); normals(V, F).astype(np.float32).tofile(f"{d}/a.n"); np.zeros(len(V), np.uint32).tofile(f"{d}/a.c"); F.astype(np.uint32).ravel().tofile(f"{d}/a.0.i"); json.dump(dict(meshes=[dict(id="a", lods=[dict(target=target, err=err, nw=.006, prune=True, loose=False)])]), open(f"{d}/job.json", "w")); print(subprocess.run(["node", os.path.join(here, "..", "cars", "simplify.mjs"), d], capture_output=True, text=True, check=True).stdout.strip()); I = np.fromfile(f"{d}/a.0.0.o", np.uint32).reshape(-1, 3).astype(int)
    u, inv = np.unique(I, return_inverse=True); return V[u], inv.reshape(-1, 3)


def headwear(P, T):
    out = {}; V, F, uv = cap(P, T); out["cap"] = (V, F, *bind(P, T, V), uv); V, F = scarf(P, T); a = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); F = F if (a * (V[F].mean(1) - [0, 0, .06])).sum() > 0 else F[:, ::-1]; V, F = thin(V, F, 7000, .0008); out["scarf"] = (V, F, *bind(P, T, V), np.stack([V[:, 0] * 4, V[:, 1] * 4], 1)); return out
