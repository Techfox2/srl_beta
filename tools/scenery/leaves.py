"""python leaves.py <out.webp>: what trees and grass are made of. Eight pictures of 512 x 512 on a sheet of 4 x 2, rendered from modelled leaves:
oak, maple, birch, pine, spruce bough, hedge, palm leaf, and a square whose lower half is bark and whose upper half is long grass. Needs bpy.
"""
import math, os, sys
import numpy as np

R = np.random.default_rng(7); N = 512


def blade(length, width, points=5, bend=.25, lobes=0):
    """One leaf along +y with its stalk at the origin: vertices and triangles, bent and folded a little along the middle."""
    t = np.linspace(0, 1, points); w = width * np.sin(np.pi * np.clip(t * .92 + .06, 0, 1)) ** .75
    if lobes: w *= 1 + .34 * np.cos(t * lobes * 2 * np.pi)
    z = -bend * length * t ** 2; f = .22 * w; L = np.stack([-w, t * length, z + f], 1); M = np.stack([0 * t, t * length, z], 1); Q = np.stack([w, t * length, z + f], 1); V = np.concatenate([L, M, Q]); T = []
    for i in range(points - 1):
        for a in (0, points): T += [(a + i, a + points + i, a + points + i + 1), (a + i, a + points + i + 1, a + i + 1)]
    return V, np.array(T)


def turn(V, yaw, pitch, roll):
    cy, sy, cp, sp, cr, sr = math.cos(yaw), math.sin(yaw), math.cos(pitch), math.sin(pitch), math.cos(roll), math.sin(roll)
    V = V @ np.array([[cr, 0, -sr], [0, 1, 0], [sr, 0, cr]]).T; V = V @ np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]).T; return V @ np.array([[cy, -sy, 0], [sy, cy, 0], [0, 0, 1]]).T


class Heap:
    """Meshes by colour."""
    def __init__(self): self.v, self.t, self.c, self.n = [], [], [], 0
    def put(self, V, T, col): self.v.append(V); self.t.append(np.asarray(T) + self.n); self.c.append(np.repeat(np.asarray(col, float)[None], len(V), 0)); self.n += len(V)
    def stick(self, a, b, r0, r1, col):
        a, b = np.asarray(a, float), np.asarray(b, float); d = b - a; d /= np.linalg.norm(d) + 1e-9; u = np.cross(d, [0, 0, 1.0]); u /= np.linalg.norm(u) + 1e-9; w = np.cross(d, u); V, T = [], []
        for p, r in ((a, r0), (b, r1)): V += [p + r * (math.cos(q) * u + math.sin(q) * w) for q in np.arange(5) * 2 * math.pi / 5]
        for i in range(5): j = (i + 1) % 5; T += [(i, j, 5 + j), (i, 5 + j, 5 + i)]
        self.put(np.array(V), T, col)


def twig(h, base, tip, leaves, make, col, wood=(.09, .065, .045), spread=1.0, thick=.012):
    """A bent twig with leaves on both sides that look towards the light."""
    base, tip = np.asarray(base, float), np.asarray(tip, float); mid = (base + tip) / 2 + R.normal(0, .05, 3); P = lambda t: (1 - t) ** 2 * base + 2 * t * (1 - t) * mid + t * t * tip
    for i in range(6): h.stick(P(i / 6), P((i + 1) / 6), thick * (1 - i / 7), thick * (1 - (i + 1) / 7), wood)
    a = math.atan2(*(tip - base)[:2][::-1]) - math.pi / 2
    for i in range(leaves):
        t = .06 + .94 * (i + R.random()) / leaves; s = 1 if i % 2 else -1; V, T = make(); g = 1 + R.normal(0, .22); k = col * np.array([g * (1 + R.normal(0, .09)), g, g * (1 + R.normal(0, .12))]); h.put(turn(V, a - s * (.55 + R.random() * .75) * spread * (1.1 - t * .8), R.normal(.12, .32), R.normal(0, .5)) + P(t) + [0, 0, R.normal(.0, .05)], T, k)


def clump(n, reach, leaves, make, col, **k):
    """Short twigs all over, that point outwards more or less: a piece of a crown about three metres wide, so a leaf is as long as a finger. Deep inside it is dark."""
    h = Heap()
    for i in range(n):
        a = i * 2.39996 + R.normal(0, .3); r = reach * math.sqrt((i + .5) / n) * (.9 + .2 * R.random()); w = a + R.normal(0, .75); L = R.uniform(.22, .46) * (1.15 - .4 * r); tip = np.array([math.cos(a) * r, math.sin(a) * r, .30 * (1 - (r / reach) ** 2) + R.normal(0, .09)]); d = np.array([math.cos(w), math.sin(w), R.uniform(.1, .5)]); up = (tip[2] + .2) / .5; twig(h, tip - d * L, tip, leaves, make, col * np.clip(.50 + .55 * up, .35, 1.1), **k)
    return h


def oak(): return clump(150, .86, 15, lambda: blade(.052 + .022 * R.random(), .016, 7, .2, 2.2), np.array([.105, .165, .042]))
def maple(): return clump(140, .86, 14, lambda: blade(.054 + .022 * R.random(), .021, 5, .28), np.array([.135, .205, .052]))
def birch(): return clump(135, .86, 17, lambda: blade(.036 + .015 * R.random(), .015, 4, .2), np.array([.175, .235, .070]), thick=.005)
def hedge(): return clump(170, .90, 16, lambda: blade(.046 + .018 * R.random(), .018, 4, .15), np.array([.085, .135, .038]), thick=.005)


def pine():
    h = Heap()
    for i in range(62):
        a = i * 2.39996; r = .82 * (.10 + .90 * math.sqrt((i + 1) / 62)); c = np.array([math.cos(a) * r, math.sin(a) * r, .25 * (1 - r)]); h.stick(c * (.62 + .2 * R.random()), c, .009, .005, (.10, .07, .045))
        for q in range(130): d = np.array([math.cos(a), math.sin(a), 0]) * .5 + R.normal(0, .62, 3); d /= np.linalg.norm(d); s = c * (1 - .16 * R.random()); g = 1 + R.normal(0, .24); h.stick(s, s + d * (.085 + .035 * R.random()), .0026, .0012, np.array([.070, .130, .060]) * g)
    return h


def spruce():
    """A flat bough, stalk at the bottom, fingers hanging out to both sides."""
    h = Heap(); h.stick((0, -.97, 0), (0, .93, 0), .02, .005, (.10, .07, .045))
    for i in range(64):
        t = i / 63; y = -.93 + 1.80 * t; L = (.62 * (1 - t) ** .75 + .06) * (.85 + .3 * R.random()); s = 1 if i % 2 else -1; tip = np.array([s * L, y + L * .52, -.10 * L]); h.stick((0, y, 0), tip, .008, .003, (.10, .075, .045))
        for q in range(int(50 + 230 * L)): u = R.random(); p = np.array([0, y, 0]) + (tip - [0, y, 0]) * u; d = np.array([s * .55, .75, 0]) + R.normal(0, .55, 3) * [1, 1, .8]; d /= np.linalg.norm(d); g = 1 + R.normal(0, .17) + .25 * u; h.stick(p, p + d * (.038 + .014 * R.random()), .0040, .0018, np.array([.052, .105, .050]) * g)
    return h


def palm():
    h = Heap(); h.stick((0, -.98, 0), (0, .2, .05), .022, .012, (.16, .17, .07)); h.stick((0, .2, .05), (0, .95, 0), .012, .003, (.15, .18, .07))
    for i in range(110):
        t = i / 109; y = -.72 + 1.66 * t; L = .50 * math.sin(math.pi * min(1, .16 + t * .86)) ** .8 + .03; s = 1 if i % 2 else -1; V, T = blade(L, .019, 5, .35); g = 1 + R.normal(0, .14); h.put(turn(V, -s * (1.02 - .55 * t + R.normal(0, .05)), R.normal(-.05, .1), s * .3) + [0, y, .05], T, np.array([.115, .185, .052]) * g)
    return h


def grass():
    h = Heap()
    for i in range(620): x = R.uniform(-.97, .97); L = (.45 + .5 * R.random()) * (1 - .25 * abs(x)); dry = R.random() < .24; V, T = blade(L, .0060 + .005 * R.random(), 6, .0); V[:, 0] += (V[:, 1] / L) ** 2 * R.normal(0, .17) * L; g = 1 + R.normal(0, .2); h.put(V + [x, 0, R.normal(0, .12)], T, (np.array([.30, .27, .12]) if dry else np.array([.115, .185, .045])) * g)
    for i in range(26): x = R.uniform(-.9, .9); y = .55 + .33 * R.random(); h.stick((x, 0, .1), (x + R.normal(0, .04), y, .1), .004, .003, (.17, .20, .07)); [h.stick((x, y, .1), np.array([x, y, .1]) + d * .035, .010, .008, (.62, .54, .28)) for d in R.normal(0, .7, (5, 3))]
    return h


def render(h, path, window):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = "CYCLES"; s.cycles.device = "CPU"; s.cycles.samples = 48; s.cycles.use_denoising = False; s.cycles.max_bounces = 4; s.render.film_transparent = True; s.view_settings.view_transform = "Standard"; s.render.image_settings.color_mode = "RGBA"
    x0, y0, x1, y1 = window; s.render.resolution_x = N * 2; s.render.resolution_y = int(N * 2 * (y1 - y0) / (x1 - x0)); w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (1, 1.02, 1.06, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1.15
    sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN")); sun.data.energy = 1.5; sun.data.angle = .6; sun.rotation_euler = (.5, .35, 0); s.collection.objects.link(sun)
    V, T, C = np.concatenate(h.v), np.concatenate(h.t), np.concatenate(h.c); me = bpy.data.meshes.new("m"); me.from_pydata(V.tolist(), [], T.tolist()); a = me.color_attributes.new("col", "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.c_[np.clip(C, 0, 1), np.ones(len(C))].astype(np.float32).ravel()); me.polygons.foreach_set("use_smooth", np.ones(len(T), bool)); o = bpy.data.objects.new("o", me); s.collection.objects.link(o)
    m = bpy.data.materials.new("l"); m.use_nodes = True; n = m.node_tree; b = n.nodes["Principled BSDF"]; c = n.nodes.new("ShaderNodeVertexColor"); c.layer_name = "col"; n.links.new(c.outputs[0], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = .6; b.inputs["Specular IOR Level"].default_value = .2; tr, add = n.nodes.new("ShaderNodeBsdfTranslucent"), n.nodes.new("ShaderNodeMixShader"); add.inputs[0].default_value = .22; n.links.new(c.outputs[0], tr.inputs[0]); n.links.new(b.outputs[0], add.inputs[1]); n.links.new(tr.outputs[0], add.inputs[2]); n.links.new(add.outputs[0], n.nodes["Material Output"].inputs[0]); me.materials.append(m)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); s.collection.objects.link(cam); s.camera = cam; cam.data.type = "ORTHO"; cam.data.ortho_scale = max(x1 - x0, y1 - y0); cam.location = ((x0 + x1) / 2, (y0 + y1) / 2, 5); s.render.filepath = path; bpy.ops.render.render(write_still=True); print(path, len(T), "triangles", flush=True)


def bark():
    """Ridges that run up the trunk; repeats from side to side."""
    from scipy.ndimage import gaussian_filter
    n = R.random((N // 2, N)); a = gaussian_filter(n, (9, 1.6), mode="wrap"); b = gaussian_filter(n, (3, .8), mode="wrap"); a = (a - a.min()) / np.ptp(a); b = (b - b.min()) / np.ptp(b); v = np.clip(.62 + .85 * (a - .5) + .40 * (b - .5), .12, 1); return np.dstack([v * 112, v * 98, v * 84, np.full_like(v, 255)]).clip(0, 255)


if __name__ == "__main__":
    from PIL import Image; from scipy.ndimage import distance_transform_edt, gaussian_filter
    out, tmp = os.path.abspath(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else "/tmp"; only = sys.argv[3].split(",") if len(sys.argv) > 3 else None; S = np.zeros((N * 2, N * 4, 4))
    for i, f in enumerate((oak, maple, birch, pine, spruce, hedge, palm, grass)):
        p = f"{tmp}/leaf-{f.__name__}.png"; half = f is grass
        if only is None or f.__name__ in only: render(f(), p, (-1, 0, 1, 1) if half else (-1, -1, 1, 1))
        a = np.asarray(Image.open(p).resize((N, N // 2 if half else N), Image.LANCZOS)).astype(float); near = distance_transform_edt(a[..., 3] < 170, return_distances=False, return_indices=True); rgb = a[near[0], near[1], :3]; cov = np.clip((a[..., 3] / 255 - .25) / .5, 0, 1); cell = np.dstack([rgb, cov * 255])
        if half: cell = np.concatenate([cell, bark()])
        S[i // 4 * N:(i // 4 + 1) * N, i % 4 * N:(i % 4 + 1) * N] = cell
    Image.fromarray(S.clip(0, 255).astype(np.uint8)).save(out, quality=82, alpha_quality=90, method=6, exact=True); print(out, os.path.getsize(out), "bytes")
