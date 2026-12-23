"""python crowd.py <folder> <part>/<parts>, then python crowd.py <folder> sheet <out.webp>

Everybody who comes to watch: spectators calm and cheering, people in folding chairs, marshals, photographers, guests.
Each is modelled, dressed, posed and rendered small, seen from the front in even light, and put on one sheet of 21 x 6 cells.
Alpha says two things: below 0.4 nothing is there, around 0.75 it is a piece of clothing the game may dye, 1 is everything else.
Needs bpy (Blender as a Python module) and MH, see human.py.
"""
import math, os, sys
import numpy as np
from human import BASE, FOOT, HEAD, MH, NECK, QUADS, QUV, REGION, UV, CHEST, HIPS, UPARM, FOREARM, human, joint, polys, pose, proxy, read, rot, skin
from poses import Rig, X, Y, Z, fingers, turn, unit

CW, CH, COLS, ROWS = 96, 192, 21, 6
SPAN = 2.36  # metres from the bottom to the top of a cell


# --- Who -------------------------------------------------------------------------------------------------
MEN = ["male_casualsuit01", "male_casualsuit02", "male_casualsuit03", "male_casualsuit04", "male_casualsuit05", "male_casualsuit06"]
WOMEN = ["female_casualsuit01", "female_casualsuit02", "female_sportsuit01"]
PRINTED = {"outfit_male_casualsuit02", "outfit_male_casualsuit03", "outfit_male_casualsuit04", "outfit_female_casualsuit01", "outfit_female_casualsuit02", "outfit_female_sportsuit01"}  # shirts with the maker's mark on them stay plain
HAIRM, HAIRF = ["short01", "short02", "short04", "afro01"], ["bob01", "bob02", "ponytail01", "long01", "braid01", "short03"]
TONES = [(.018, .014, .012), (.045, .026, .016), (.11, .06, .032), (.23, .13, .06), (.42, .28, .13), (.30, .29, .28), (.16, .045, .02)]


def cast():
    """The list of cells: (person, pose)."""
    r = np.random.default_rng(20); out = []
    def who(kind="fan"):
        f = bool(r.random() < .42); e = ["caucasian", "caucasian", "caucasian", "african", "asian"][r.integers(5)]; old = r.random() < .22; mid = r.random() < .5
        return dict(female=f, race=e, age=.75 if old else .3 if mid else 0., years="old" if old else "middleage" if mid else "young", weight=float(r.uniform(.35, .85)), height=float(r.uniform(.3, .7)), outfit=(WOMEN if f else MEN)[r.integers(3 if f else 6)], shoes=int(r.integers(1, 7)), hair=(HAIRF if f else HAIRM)[r.integers(6 if f else 4)], tone=5 if old and r.random() < .7 else int(r.integers(7)), cap=r.random() < .34, kind=kind)
    calm = ["down", "hips", "crossed", "phone", "drink", "down", "shade", "crossed", "phone"]; loud = ["both", "wave", "clap", "fist", "both", "shout", "both", "point", "fist"]
    for i in range(36): w = who(); out += [(w, calm[i % 9]), (w, loud[(i * 5 + i // 9) % 9])]
    for i in range(12): out.append((who(), ["sit", "sitdrink", "sitwave"][i % 3]))
    for i in range(8): w = who("marshal"); w.update(outfit="male_worksuit01", cap=True, tone=int(r.integers(5)), age=.3, years="middleage"); out.append((w, ["behind", "flagup", "crossed", "flagout", "hips", "flagup", "radio", "behind"][i]))
    for i in range(6): out.append((who("press"), ["shoot", "shootlow"][i % 2]))
    for i in range(10): f = i % 2 == 0; w = who("guest"); w.update(female=f, outfit=["toigo_female_suit", "male_elegantsuit01", "female_elegantsuit01", "toigo_suit_with_dinner_jacket", "toigo_halter_dress_midi"][i % 5], cap=False); w["female"] = i % 5 in (0, 2, 4); w["hair"] = (HAIRF if w["female"] else HAIRM)[i % 4]; out.append((w, ["drink", "down", "hips", "crossed", "phone"][i // 2]))
    for i in range(18): out.append((who("walker"), ["walk", "walk2"][i % 2]))
    return out[:COLS * ROWS]


# --- How they stand --------------------------------------------------------------------------------------
def posture(P, name, k):
    """Sets the bones. `k` is a number of the person's own, so that no two stand quite alike. Decimetres, x to the person's left, z ahead."""
    if name == "shootlow":
        from poses import crew
        return crew(P, (.47, .0), 6, [("L", (.17, .085, .36), (.10, .5, 1), 0), ("R", (-.13, .15, -.39), (-.05, -1, .35), 58)], [("R", (-.07, 1.13, .30), (-.4, .8, .5), (1, 0, .3), (-.8, -1, -.2)), ("L", (.02, 1.10, .40), (-.45, .3, .9), (0, 1, -.1), (.5, -1, .1))], 0)
    r = Rig(P); g = np.random.default_rng(1000 + k); low = name.startswith("sit"); s_ = lambda a, b: float(g.uniform(a, b)); foot0 = P[REGION == FOOT][:, 1].min()
    hip = joint(P, "upperleg01.L____head")
    if low:
        r.shift = np.array([0, -(hip[1] - foot0) + 3.9, 0]); r.t["root"] = rot(X, -14); r.t["spine03"] = rot(X, 8)
        for s, q in (("L", 1), ("R", -1)): r.t[f"upperleg01.{s}"] = turn((X, -76 + s_(-4, 4)), (Y, q * s_(6, 16))); r.t[f"lowerleg01.{s}"] = turn((X, 84 + s_(-10, 10)))
    elif name.startswith("walk"):
        a = 1 if name == "walk" else -1
        for s, q in (("L", a), ("R", -a)): r.t[f"upperleg01.{s}"] = turn((X, -q * 20)); r.t[f"lowerleg01.{s}"] = turn((X, 26 if q < 0 else 6))
    else:
        r.t["upperleg01.L"] = turn((Z, -s_(3, 7)), (Y, s_(2, 14))); r.t["upperleg01.R"] = turn((Z, s_(3, 7)), (Y, -s_(2, 14))); r.t["lowerleg01.L"] = turn((X, s_(0, 9))); r.t["spine05"] = turn((Z, s_(-3, 3)), (Y, s_(-6, 6)))
    r.t["neck01"] = turn((X, s_(-4, 6))); r.t["head"] = turn((Y, s_(-22, 22)), (X, s_(-5, 5)), (Z, s_(-5, 5)))
    def arm(s, to, way, palm, elbow, curl=(18, 22, 26, 30), wide=0):
        """to: the wrist, from the shoulder: outwards, up, ahead."""
        q = 1 if s == "L" else -1; r.t[f"clavicle.{s}"] = turn((Z, q * wide)); r.t.update(fingers(s, curl, (10, 8, 0))); sh = r.now(f"upperarm01.{s}"); f = lambda v: np.array([v[0] * q, v[1], v[2]], float); way, palm = unit(f(way)), f(palm); palm = unit(palm - way * (palm @ way))
        r.limb(f"upperarm01.{s}", f"lowerarm01.{s}", f"wrist.{s}", sh + f(to), f(elbow)); r.hand(s, way, palm)
    fist = (78, 82, 84, 84); hang = lambda s: arm(s, (s_(.5, 1.1), -5.1, s_(.1, .9)), (-.05, -1, .15), (-1, 0, -.2), (.5, 0, -1)); up = lambda s, c=(6, 8, 10, 14): arm(s, (s_(.6, 2.2), s_(4.4, 5.2), s_(.2, 1.4)), (s_(-.1, .3), 1, s_(0, .25)), (-.2, 0, 1), (1, .1, -.2), c, 24)
    hips = lambda s: arm(s, (1.0, -3.5, .55), (-.75, -.5, -.35), (-.35, .2, -1), (1, 0, -.55), (40, 46, 50, 54))
    if name in ("down", "behind") or name.startswith("walk"): [hang(s) for s in "LR"]
    elif name == "hips": [hips(s) for s in "LR"]
    elif name == "crossed": arm("L", (-2.7, -2.35, 2.05), (-1, .12, -.05), (0, -.1, -1), (.7, -1, .35), (30, 34, 38, 40)); arm("R", (-2.5, -2.0, 2.45), (-1, .05, -.25), (0, -.1, -1), (.7, -1, .35), (30, 34, 38, 40))
    elif name == "phone": [arm(s, (-1.05, .75, 3.0), (-.25, 1, .1), (-.9, 0, -.4), (.6, -1, .1), (36, 40, 44, 48)) for s in "LR"]
    elif name in ("drink", "sitdrink"): arm("R", (-.5, -1.9, 2.7), (-.35, .5, .9), (-1, .1, .1), (.5, -1, -.2), (52, 56, 60, 62)); (hang if not low else lambda s: arm(s, (.4, -3.5, 2.6), (-.1, -.3, 1), (0, -1, 0), (.7, -.4, -.6)))("L")
    elif name == "shade": arm("R", (-1.5, 2.05, 1.5), (-1, .25, .1), (0, -1, -.2), (1, -.1, .35), (8, 8, 8, 8)); hips("L")
    elif name == "sit": [arm(s, (.4, -3.5, 2.6), (-.1, -.3, 1), (0, -1, 0), (.7, -.4, -.6)) for s in "LR"]
    elif name == "sitwave": up("R"); arm("L", (.4, -3.5, 2.6), (-.1, -.3, 1), (0, -1, 0), (.7, -.4, -.6))
    elif name == "both": [up(s, fist if k % 3 == 0 else (6, 8, 10, 14)) for s in "LR"]
    elif name == "wave": up("LR"[k % 2]); hang("RL"[k % 2])
    elif name == "fist": up("LR"[k % 2], fist); arm("RL"[k % 2], (.9, -2.2, 2.4), (-.3, .8, .7), (-1, 0, .2), (.6, -.6, -.6), fist)
    elif name == "clap": [arm(s, (-1.55, 3.9, 1.5), (-.25, 1, .1), (-1, 0, 0), (1, 0, .1), (8, 8, 8, 8), 18) for s in "LR"]
    elif name == "shout": [arm(s, (-1.0, .55, 1.45), (-.25, 1, .1), (-.8, 0, -.7), (.9, -.7, .4), (14, 14, 16, 18)) for s in "LR"]
    elif name == "point": arm("R", (.7, .9, 4.9), (.05, .2, 1), (-1, -.2, 0), (.4, -1, 0), (4, 70, 78, 80)); hips("L")
    elif name == "radio": arm("R", (-1.35, .5, 1.75), (-.2, 1, -.05), (-.7, 0, -.8), (.8, -1, .2), (50, 54, 58, 60)); hang("L")
    elif name == "flagup": arm("R", (1.6, 4.6, 1.0), (.25, 1, .2), (-.3, .1, 1), (1, .1, -.2), fist, 20); hang("L")
    elif name == "flagout": arm("R", (4.7, .9, 1.2), (1, .25, .2), (0, -.4, 1), (.3, -1, -.3), fist); hang("L")
    elif name.startswith("shoot"): arm("R", (-1.1, .75, 1.75), (-.5, .75, .5), (-.8, 0, .3), (.8, -1, .3), (50, 56, 60, 62)); arm("L", (-1.35, .55, 2.6), (-.45, .3, .9), (0, 1, -.1), (.35, -1, .2), (46, 50, 54, 58))
    return r


def build(w, name, k):
    """Meshes of one person: list of (points, triangles, uv per corner, picture, how it is used)."""
    race = {e: 1. if e == w["race"] else 0. for e in ("african", "asian", "caucasian")}; P = human(female=1. if w["female"] else 0., muscle=.55, weight=w["weight"], height=w["height"], age=w["age"], ideal=.6, **race); r = posture(P, name, k); t, shift = r.out(1); M = pose(P, t, shift); Q = skin(P, M)
    out, gone = [], np.zeros(len(Q), bool); wear = [("outfit_" + w["outfit"], "cloth"), (f"shoes_shoes0{w['shoes']}", "plain")]
    for f, use in wear: gone[read(f"proxies/{f}.pack")[1]["deleteVerts"]] = True
    def add(f, use):
        m, a = read(f"proxies/{f}.pack"); V = proxy(f, P); R = a["refs"].reshape(-1, 3); W = a["weights"].reshape(-1, 3); from human import WEIGHTS; B = (WEIGHTS[R] * W[..., None]).sum(1); B /= np.maximum(B.sum(1, keepdims=True), 1e-9); T, U = polys(a); uv = a["uvs"].reshape(-1, 2); reg = REGION[R[T].reshape(len(T), -1)]
        top = np.zeros(len(T), bool)
        if use == "cloth":  # every piece of clothing hangs together; what lies above the hips is a top
            from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
            e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]]]); _, part = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(V), len(V))), False); wa = joint(P, "spine05____head")[1]; ys = np.bincount(part, V[:, 1]) / np.maximum(np.bincount(part), 1); top = ys[part[T[:, 0]]] > wa + .6
        if use == "hair" and w["cap"]:  # nothing grows through a cap
            sk = P[REGION == HEAD]; hold = V[T].mean(1)[:, 1] < sk[:, 1].max() - .95; T, U, top = T[hold], U[hold], top[hold]
        out.append((skin(V, M, B), T, uv[U], f, use, top))
    keep = (REGION[QUADS] < 255).all(1) & ~gone[QUADS].any(1); q, u = QUADS[keep], QUV[keep]; T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); U = np.concatenate([u[:, [0, 1, 2]], u[:, [0, 2, 3]]]); skinf = f"skin_{w['years']}_{w['race']}_{'female' if w['female'] else 'male'}"; out.append((Q, T, UV[U], skinf, "skin", np.zeros(len(T), bool)))
    for f, use in wear: add(f, use)
    add("hair_" + w["hair"], "hair"); add("eyes_low-poly", "eyes"); return P, r, M, out


def render(cells, folder):
    import bpy
    sc = bpy.context.scene; bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 40; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 3; sc.cycles.pixel_filter_type = "BLACKMAN_HARRIS"; sc.render.threads_mode = "FIXED"; sc.render.threads = 1
    sc.render.film_transparent = True; sc.render.resolution_x, sc.render.resolution_y = CW * 2, CH * 2; sc.render.resolution_percentage = 100; sc.view_settings.view_transform = "Standard"; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
    wo = bpy.data.worlds.new("w"); sc.world = wo; wo.use_nodes = True; nt = wo.node_tree; bg = nt.nodes["Background"]; tc, sep, ramp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB"); mp = nt.nodes.new("ShaderNodeMapRange"); mp.inputs[1].default_value = -1; nt.links.new(tc.outputs["Generated"], sep.inputs[0]); nt.links.new(sep.outputs[2], mp.inputs[0]); nt.links.new(mp.outputs[0], ramp.inputs[0]); ramp.color_ramp.elements[0].color = (.32, .31, .30, 1); ramp.color_ramp.elements[1].color = (1.25, 1.27, 1.32, 1); ramp.color_ramp.elements[0].position = .35; nt.links.new(ramp.outputs[0], bg.inputs[0])
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = "ORTHO"; cam.data.ortho_scale = SPAN; cam.location = (0, -12, SPAN / 2 - .04); cam.rotation_euler = (math.pi / 2, 0, 0)
    pics = {}
    def picture(f):
        if f not in pics:
            p = next((os.path.join(MH, "textures", f + e) for e in (".jpg", ".png") if os.path.exists(os.path.join(MH, "textures", f + e))), None); pics[f] = bpy.data.images.load(p) if p else None
        return pics[f]
    def material(name, pic, tint=(1, 1, 1), alpha=False, glow=None, rough=.8):
        m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree; b = n.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value = rough; b.inputs["Specular IOR Level"].default_value = .25
        if glow is not None: e = n.nodes.new("ShaderNodeEmission"); e.inputs[0].default_value = (glow, glow, glow, 1); last = e.outputs[0]
        else: last = b.outputs[0]; b.inputs["Base Color"].default_value = (*tint, 1)
        if pic is not None:
            t = n.nodes.new("ShaderNodeTexImage"); t.image = pic
            if glow is None: x = n.nodes.new("ShaderNodeMix"); x.data_type = "RGBA"; x.blend_type = "MULTIPLY"; x.inputs[0].default_value = 1; n.links.new(t.outputs[0], x.inputs[6]); x.inputs[7].default_value = (*tint, 1); n.links.new(x.outputs[2], b.inputs["Base Color"])
            if alpha: h, tr = n.nodes.new("ShaderNodeMixShader"), n.nodes.new("ShaderNodeBsdfTransparent"); n.links.new(t.outputs[1], h.inputs[0]); n.links.new(tr.outputs[0], h.inputs[1]); n.links.new(last, h.inputs[2]); last = h.outputs[0]
        n.links.new(last, n.nodes["Material Output"].inputs[0]); return m
    for c, (w, name) in cells:
        P, r, M, parts = build(w, name, c // 2 if c < 72 else c); objs, g = [], np.random.default_rng(c // 2 if c < 72 else c); low = min(p[0][p[1]][..., 1].min() for p in parts); to = lambda V: np.stack([V[:, 0], -V[:, 2], V[:, 1] - low], 1) * .1
        def mesh(V, T, uv, mats, which=None):
            me = bpy.data.meshes.new("m"); me.from_pydata(to(V).tolist(), [], T.tolist()); me.uv_layers.new(name="u"); me.uv_layers["u"].data.foreach_set("uv", np.asarray(uv, np.float32).reshape(-1)); [me.materials.append(m) for m in mats]
            if which is not None: me.polygons.foreach_set("material_index", which.astype(np.int32))
            me.polygons.foreach_set("use_smooth", np.ones(len(T), bool)); o = bpy.data.objects.new("o", me); sc.collection.objects.link(o); objs.append(o); return o
        pants = np.array([[1, 1, 1], [.55, .55, .6], [.9, .8, .62], [.35, .35, .38]][g.integers(4)]) if w["kind"] == "fan" else np.ones(3); sets = []
        for V, T, uv, f, use, top in parts:
            if use == "cloth":
                dye = picture(f + "_dye") if w["kind"] in ("fan", "walker", "press") else None; a = [material("top", None if f in PRINTED else dye or picture(f), (.72, .72, .72) if f in PRINTED else (.95, .95, .95) if dye else (1, 1, 1)), material("low", picture(f), tuple(pants))]
                if w["kind"] == "marshal": d = picture(f + "_dye"); a = [material("top", d, (1., .20, .02)), material("low", d, (1., .20, .02))]
                sets.append((mesh(V, T, uv, a, (~top).astype(int)), a, [material("m1", None, glow=1. if dye else 0.), material("m0", None, glow=0.)]))
            else:
                a = [material(use, picture(f), TONES[w["tone"]] if use == "hair" else (.95, .95, .95), alpha=use == "hair", rough=.55 if use == "hair" else .75)]
                sets.append((mesh(V, T, uv, a), a, [material("m0", picture(f) if use == "hair" else None, glow=0., alpha=use == "hair")]))
        props(bpy, sc, objs, sets, P, r, M, w, name, to, material, g)
        sc.render.filepath = f"{folder}/c{c:03d}.png"; bpy.ops.render.render(write_still=True)
        for o, _, m in sets:
            for i, x in enumerate(m): o.data.materials[i] = x
        s0 = sc.cycles.samples; sc.cycles.samples = 12; bg.inputs[1].default_value = 0; sc.view_settings.view_transform = "Raw"; sc.render.filepath = f"{folder}/m{c:03d}.png"; bpy.ops.render.render(write_still=True); sc.cycles.samples = s0; bg.inputs[1].default_value = 1; sc.view_settings.view_transform = "Standard"
        for o in objs: me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
        for m in list(bpy.data.materials): bpy.data.materials.remove(m)
        print(c, w["kind"], name, w["outfit"], flush=True)


def props(bpy, sc, objs, sets, P, r, M, w, name, to, material, g):
    """Caps, phones, cups, cameras, chairs, waistcoats."""
    from human import BI
    at = lambda bone, e="tail": (lambda m, p: m[:3, :3] @ p + m[:3, 3])(M[BI[bone]], joint(P, f"{bone}____{e}")); B = lambda p: to(np.asarray(p, float)[None])[0]
    def put(o, m, mask=None): o.data.materials.clear(); o.data.materials.append(m); objs.append(o); sets.append((o, [m], [material("p0", None, glow=1. if mask else 0.)]))
    def box(c, s, m, rot_=(0, 0, 0), bevel=.004, mask=None):
        bpy.ops.mesh.primitive_cube_add(size=1, location=tuple(c), rotation=rot_); o = bpy.context.object; o.scale = s; b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 2; put(o, m, mask); return o
    hand = lambda s: B((at(f"wrist.{s}", "head") + at(f"finger3-1.{s}", "head")) / 2)
    if w["cap"]:
        h = M[BI["head"]]; sk = [q for q in range(len(REGION)) if REGION[q] == HEAD]; V = P[sk]; topv = V[V[:, 1].argmax()]; hi, side = topv[1], V[V[:, 1] > topv[1] - 1.0]; c = np.array([0, hi - 1.12, (side[:, 2].max() + side[:, 2].min()) / 2]); rx, rz = np.abs(side[:, 0]).max() * 1.16, (side[:, 2].max() - side[:, 2].min()) / 2 * 1.16; n, k = 28, 9; pts, tri = [], []
        for i in range(k + 1):
            a = i / k * math.pi / 2
            for j in range(n): q = j / n * 2 * math.pi; pts.append(c + [rx * math.cos(a) ** .8 * math.cos(q), 1.27 * math.sin(a), rz * math.cos(a) ** .8 * math.sin(q)])
        for i in range(k):
            for j in range(n): a, b = i * n + j, i * n + (j + 1) % n; tri += [(a, b, b + n), (a, b + n, a + n)]
        s0 = len(pts)
        for j in range(13): q = math.radians(22 + 136 * j / 12); e = [rx * math.cos(q), 0, rz * math.sin(q)]; o = math.sin((j / 12) * math.pi) ** .6; pts.append(c + e); pts.append(c + np.array(e) + [0, -.18 * o, .92 * o])
        for j in range(12): a = s0 + j * 2; tri += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
        pts = np.array(pts) @ h[:3, :3].T + h[:3, 3]; me = bpy.data.meshes.new("cap"); me.from_pydata(to(pts).tolist(), [], tri); me.polygons.foreach_set("use_smooth", np.ones(len(tri), bool)); o = bpy.data.objects.new("cap", me); sc.collection.objects.link(o); fan = w["kind"] == "fan"
        put(o, material("cap", None, (.62, .62, .62) if fan else (1., .22, .03)), fan)
    if name == "phone": a = (hand("L") + hand("R")) / 2; box(a + [0, -.02, .055], (.150, .012, .078), material("ph", None, (.012, .012, .014), rough=.25))
    if name in ("drink", "sitdrink"):
        a = hand("R"); bpy.ops.mesh.primitive_cone_add(radius1=.030, radius2=.041, depth=.13, location=tuple(a + [0, -.03, .03])); put(bpy.context.object, material("cup", None, [(.8, .8, .78), (.75, .06, .05), (.05, .2, .55)][g.integers(3)]))
    if name.startswith("shoot"): a = (hand("L") + hand("R")) / 2; k = material("cam", None, (.012, .012, .013), rough=.4); box(a + [0, .03, .03], (.15, .09, .11), k); bpy.ops.mesh.primitive_cylinder_add(radius=.052, depth=.26, location=tuple(a + [0, -.13, .03]), rotation=(math.pi / 2, 0, 0)); put(bpy.context.object, material("lens", None, (.72, .71, .68) if g.random() < .5 else (.015, .015, .016), rough=.35)); bpy.ops.mesh.primitive_cylinder_add(radius=.041, depth=.01, location=tuple(a + [0, -.262, .03]), rotation=(math.pi / 2, 0, 0)); put(bpy.context.object, material("glass", None, (.01, .012, .02), rough=.05))
    if name.startswith("sit"):
        h = B(at("root", "head")); m, f = material("seat", None, [(.02, .10, .32), (.05, .18, .07), (.35, .03, .03), (.05, .05, .055)][g.integers(4)]), material("frame", None, (.45, .46, .48), rough=.35); z = h[2] - .115; box((h[0], h[1] - .16, z), (.50, .46, .012), m); box((h[0], h[1] + .16, z + .30), (.50, .012, .54), m, (-.2, 0, 0))
        for x in (-.27, .27): box((h[0] + x, h[1] - .37, z / 2), (.018, .018, z), f); box((h[0] + x, h[1] + .10, (z + .55) / 2), (.018, .018, z + .55), f); box((h[0] + x, h[1] - .14, z + .20), (.045, .50, .022), m)


def sheet(folder, out):
    """All cells on one picture. Colour bleeds into the empty part, so that small copies keep clean edges."""
    from PIL import Image; from scipy.ndimage import distance_transform_edt, gaussian_filter
    S = np.zeros((ROWS * CH, COLS * CW, 4), np.uint8)
    for c in range(COLS * ROWS):
        f = f"{folder}/c{c:03d}.png"
        if not os.path.exists(f): continue
        a = np.asarray(Image.open(f).resize((CW, CH), Image.LANCZOS)).astype(float); m = np.asarray(Image.open(f"{folder}/m{c:03d}.png").resize((CW, CH), Image.LANCZOS)).astype(float)[..., 0]; cov = np.clip((a[..., 3] / 255 - .32) / .36, 0, 1); cov[:2] = cov[-1:] = 0; cov[:, :1] = cov[:, -1:] = 0; solid = cov > .5
        if not solid.any(): continue
        i = distance_transform_edt(a[..., 3] < 200, return_distances=False, return_indices=True); rgb = a[i[0], i[1], :3]; far = gaussian_filter(rgb, (6, 6, 0)); d = distance_transform_edt(~solid); rgb = np.where((d > 5)[..., None], far, rgb); dye = (m > 110) & solid; al = cov * np.where(dye, .75, 1.)
        S[c // COLS * CH:(c // COLS + 1) * CH, c % COLS * CW:(c % COLS + 1) * CW] = np.dstack([rgb, al * 255]).clip(0, 255).astype(np.uint8)
    Image.fromarray(S).save(out, quality=80, alpha_quality=90, method=6, exact=True); print(out, S.shape, os.path.getsize(out), "bytes")


if __name__ == "__main__":
    folder = os.path.abspath(sys.argv[1]); os.makedirs(folder, exist_ok=True)
    if sys.argv[2] == "sheet": sheet(folder, os.path.abspath(sys.argv[3]))
    else: i, n = map(int, sys.argv[2].split("/")); only = [int(x) for x in sys.argv[3].split(",")] if len(sys.argv) > 3 else None; render([(c, x) for c, x in enumerate(cast()) if (c in only if only else c % n == i)], folder)
