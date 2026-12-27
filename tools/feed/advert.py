"""The league's advert: four shots of our own cars, ray traced in Blender's Cycles.

    python advert.py <folder with car pickles from ../cars/build.py> <out dir> <shot a|b|c|d> [first last step]

Then: ffmpeg -framerate 24 -i %04d.png ... (see all.sh)
"""
import json, os, pickle, sys
import importlib.util as iu
import numpy as np, bpy
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFont, ImageOps
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, "..", "cars")); from mats import M
sys.path.append(os.path.join(HERE, "..", "people")); _q = iu.spec_from_file_location("mats_people", os.path.join(HERE, "..", "people", "mats.py")); sys.modules["mats_people"] = iu.module_from_spec(_q); _q.loader.exec_module(sys.modules["mats_people"])
SPEC = json.load(open(os.path.join(HERE, "..", "cars", "specs.json"))); W, H, FPS = 540, 960, 24
YEL, CYA, PNK = (.93, .87, .06), (.10, .74, .88), (.62, .09, .36); INK = (.010, .011, .016)
lin = lambda h: np.where((c := np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255) <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: tuple(int(round(255 * (12.92 * x if x <= .0031308 else 1.055 * x ** (1 / 2.4) - .055))) for x in c)
ease = lambda t: t * t * (3 - 2 * t)


def font(size, _c={}):
    if size not in _c:
        p = "/tmp/archivo-italic.ttf"
        if not os.path.exists(p):
            from fontTools.ttLib import TTFont
            f = TTFont(os.path.join(HERE, "../../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-italic.woff2")); f.flavor = None; f.save(p)
        f = ImageFont.truetype(p, size); f.set_variation_by_axes([900, 125] if f.get_variation_axes()[0]["name"] in (b"Weight", "Weight") else [125, 900]); _c[size] = f
    return _c[size]


def livery(name, a, b, c, num):
    """Side and top pictures of the paint: three swept stripes and a number, seen from the left."""
    hz = float(np.abs(_parts[name]["paint"][0][:, 2]).max()) + .05; side = Image.new("RGB", (1536, 512), srgb(a)); d = ImageDraw.Draw(side); X = lambda y: (y + hz) / (2 * hz) * 1536; Y = lambda z: 512 - z / 1.6 * 512
    for i, q in enumerate((b, c, YEL if b != YEL else CYA)): o = i * .17; d.polygon([(X(-hz), Y(.98 - o)), (X(-.6), Y(.74 - o)), (X(.7), Y(.30 - o)), (X(.7), Y(.17 - o)), (X(-.72), Y(.61 - o)), (X(-hz), Y(.85 - o))], fill=srgb(q))
    n = str(num); f = font(200); w = d.textlength(n, font=f); left = ImageOps.mirror(side)
    for p in (side, left): x = X(-.05) if p is side else 1536 - X(-.05); ImageDraw.Draw(p).text((x - w / 2, Y(.93)), n, font=f, fill=(240, 236, 228), stroke_width=12, stroke_fill=srgb(INK))
    top = Image.new("RGB", (512, 1536), srgb(a)); d = ImageDraw.Draw(top); hx = 1.15; U = lambda x: (x + hx) / (2 * hx) * 512; T = lambda y: 1536 - (y + hz) / (2 * hz) * 1536
    for i, q in enumerate((b, c, YEL if b != YEL else CYA)): o = -.30 + i * .22; d.polygon([(U(o), T(hz)), (U(o + .15), T(hz)), (U(o + .15), T(-hz)), (U(o), T(-hz))], fill=srgb(q))
    f = font(150); w = d.textlength(n, font=f); d.text((256 - w / 2, T(hz * .62)), n, font=f, fill=(240, 236, 228), stroke_width=11, stroke_fill=srgb(INK)); return side, ImageOps.mirror(left), top, hx, hz


def image(im, name):
    import tempfile
    p = tempfile.mktemp(f"-{name}.png"); im.save(p); r = bpy.data.images.load(p); r.pack(); os.unlink(p); return r


class Nodes:
    def __init__(s, m): m.use_nodes = True; s.t = m.node_tree; s.b = s.t.nodes["Principled BSDF"]
    def add(s, k, ins=(), **a):
        n = s.t.nodes.new(k); [setattr(n, x, v) for x, v in a.items()]
        for i, v in enumerate(ins):
            if v is None: continue
            if hasattr(v, "node"): s.t.links.new(v, n.inputs[i])
            else: n.inputs[i].default_value = v
        return n
    def mix(s, f, a, b): n = s.add("ShaderNodeMix", data_type="RGBA"); [s.t.links.new(v, n.inputs[i]) for i, v in ((0, f), (6, a), (7, b))]; return n.outputs[2]
    def math(s, op, *v): return s.add("ShaderNodeMath", v, operation=op).outputs[0]


def material(k, cols, paint=None, lamps=1.0):
    hx, slot, ro, me, gl = M[k]; m = bpy.data.materials.new(k); N = Nodes(m); b = N.b; I = b.inputs; c = cols[(slot - 1) % 3] if slot else lin(hx); I["Base Color"].default_value = (*c, 1); I["Roughness"].default_value = ro; I["Metallic"].default_value = me
    if k in ("paint", "acc_a", "acc_b"): I["Coat Weight"].default_value = 1; I["Coat Roughness"].default_value = .03; I["Roughness"].default_value = .32
    if k == "paint" and paint:
        side, left, top, hw, hz = paint; tc = N.add("ShaderNodeTexCoord"); p = N.add("ShaderNodeSeparateXYZ", [tc.outputs["Object"]]).outputs; nz = N.add("ShaderNodeSeparateXYZ", [tc.outputs["Normal"]]).outputs; u = N.math("ADD", N.math("MULTIPLY", p[1], 1 / (2 * hz)), .5)
        sv = N.add("ShaderNodeCombineXYZ", [u, N.math("DIVIDE", p[2], 1.6), 0.0]).outputs[0]; tv = N.add("ShaderNodeCombineXYZ", [N.math("ADD", N.math("DIVIDE", p[0], 2 * hw), .5), u, 0.0]).outputs[0]; pic = lambda v, im: N.add("ShaderNodeTexImage", [v], image=image(im, "paint"), extension="EXTEND").outputs[0]
        sides = N.mix(N.math("GREATER_THAN", nz[0], 0.0), pic(sv, left), pic(sv, side)); N.t.links.new(N.mix(N.math("GREATER_THAN", nz[2], .62), sides, pic(tv, top)), I["Base Color"])
    if gl in (1, 2, 3, 4, 6): I["Emission Color"].default_value = (*((1, .02, .01) if gl in (1, 3) else (1, .97, .92) if gl != 4 else c), 1); I["Emission Strength"].default_value = {1: 5, 2: 40, 3: 3, 4: 2, 6: 26}[gl] * lamps
    if k in ("redglass", "amberglass"): I["Transmission Weight"].default_value = .9; I["IOR"].default_value = 1.05; I["Coat Weight"].default_value = 1; I["Coat Roughness"].default_value = 0; I["Emission Strength"].default_value *= .15
    if k in ("glass", "lens"): I["Transmission Weight"].default_value = 1; I["IOR"].default_value = 1.02 if k == "lens" else 1.05; I["Base Color"].default_value = (*((.95,) * 3 if k == "lens" else (.30, .33, .36)), 1); I["Specular IOR Level"].default_value = 1; I["Coat Weight"].default_value = 1; I["Coat Roughness"].default_value = 0
    return m


def mesh(name, P, N):
    n = len(P); me = bpy.data.meshes.new(name); V = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1); Q = np.stack([N[:, 0], -N[:, 2], N[:, 1]], 1); me.vertices.add(n); me.vertices.foreach_set("co", V.astype(np.float32).ravel()); me.loops.add(n); me.loops.foreach_set("vertex_index", np.arange(n)); me.polygons.add(n // 3); me.polygons.foreach_set("loop_start", np.arange(0, n, 3)); me.update(calc_edges=True); me.shade_smooth(); me.normals_split_custom_set(Q.tolist()); return me


_parts, _mesh = {}, {}
def car(name, at=(0, 0), yaw=0.0, cols=(INK, CYA, PNK), num=21, lamps=1.0, skip=(), wheels=False):
    """Returns (body empty, [wheel empties], {material name: material})."""
    if name not in _parts: _parts[name] = {k: (np.asarray(p).reshape(-1, 3), np.asarray(n).reshape(-1, 3)) for k, (p, n) in pickle.load(open(os.path.join(sys.argv[1], f"{name}.pkl"), "rb")).items()}
    s, col = SPEC[name], bpy.context.scene.collection; root = bpy.data.objects.new(name, None); root.location = (*at, 0); root.rotation_euler = (0, 0, yaw); col.objects.link(root); hubs = []; mats = {}; pic = livery(name, *cols, num)
    ax = [(sx * s["tf" if f else "tr"], s["rf"] if f else s["rr"], -s["a"] if f else s["b"], s["rf"] if f else s["rr"]) for f in (1, 0) for sx in (-1, 1)] if wheels else []
    for x, y, z, r in ax: h = bpy.data.objects.new("hub", None); h.location = (x, -z, y); h.parent = root; col.objects.link(h); hubs.append(h)
    for k, (P, N) in _parts[name].items():
        if k in skip: continue
        mats[k] = material(k, cols, pic, lamps); use = np.ones(len(P) // 3, bool)
        if wheels and k in ("rubber", "tread", "letter", "band", "rim", "rimlight", "rimgold", "forged", "silver", "bronze", "nut", "bluenut", "dark", "metal"):
            C = P.reshape(-1, 3, 3).mean(1)
            for h, (x, y, z, r) in zip(hubs, ax):
                w = (np.hypot(C[:, 1] - y, C[:, 2] - z) < r * 1.015) & (np.abs(C[:, 0] - x) < .24)
                if w.any(): g = np.repeat(w, 3); o = bpy.data.objects.new(k, mesh(k, P[g] - [x, y, z], N[g])); o.data.materials.append(mats[k]); o.parent = h; col.objects.link(o); use &= ~w
            g = np.repeat(use, 3); P, N = P[g], N[g]
            if not len(P): continue
            me = mesh(k, P, N)
        else: me = _mesh.get((name, k)) or _mesh.setdefault((name, k), mesh(k, P, N))
        o = bpy.data.objects.new(k, me); (len(me.materials) or me.materials.append(mats[k])); o.material_slots[0].link = "OBJECT"; o.material_slots[0].material = mats[k]; o.parent = root; col.objects.link(o)
    return root, hubs, mats


def area(at, to, size, power, color=(1, 1, 1)):
    l = bpy.data.lights.new("a", "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.energy = power; l.color = color; o = bpy.data.objects.new("a", l); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False; bpy.context.scene.collection.objects.link(o); return o


def glow(at, size, color, power, rot=(0, 0, 0), seen=2.4):
    """A light you can see, and see mirrored. The camera gets a tamer version, or the film burns its colour away."""
    me = bpy.data.meshes.new("tube"); x, y = size[0] / 2, size[1] / 2; me.from_pydata([(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0)], [], [(0, 1, 2, 3)]); o = bpy.data.objects.new("tube", me); m = bpy.data.materials.new("tube"); N = Nodes(m); N.b.inputs["Base Color"].default_value = (0, 0, 0, 1); N.b.inputs["Emission Color"].default_value = (*color, 1); lp = N.add("ShaderNodeLightPath").outputs[0]; N.t.links.new(N.math("ADD", N.math("MULTIPLY", lp, seen - power), power), N.b.inputs["Emission Strength"]); me.materials.append(m); o.location = at; o.rotation_euler = rot; bpy.context.scene.collection.objects.link(o); return o


def spot(at, to, power, color=(1, 1, 1), angle=30, blend=.4, size=.1):
    l = bpy.data.lights.new("s", "SPOT"); l.energy = power; l.color = color; l.spot_size = np.radians(angle); l.spot_blend = blend; l.shadow_soft_size = size; o = bpy.data.objects.new("s", l); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); bpy.context.scene.collection.objects.link(o); return o


def floor(rough=(.05, .34), scale=.55, size=60, lines=False, dark=.018):
    me = bpy.data.meshes.new("floor"); me.from_pydata([(-size, -size * 4, 0), (size, -size * 4, 0), (size, size * 4, 0), (-size, size * 4, 0)], [], [(0, 1, 2, 3)]); o = bpy.data.objects.new("floor", me); m = bpy.data.materials.new("floor"); N = Nodes(m); I = N.b.inputs; tc = N.add("ShaderNodeTexCoord").outputs["Object"]
    a = N.add("ShaderNodeTexNoise", [tc]); a.inputs["Scale"].default_value = scale; a.inputs["Detail"].default_value = 4; r = N.add("ShaderNodeMapRange", [a.outputs[0], .42, .62, *rough]); N.t.links.new(r.outputs[0], I["Roughness"]); g = N.add("ShaderNodeTexNoise", [tc]); g.inputs["Scale"].default_value = 95; g.inputs["Detail"].default_value = 3
    b = N.add("ShaderNodeBump"); b.inputs["Strength"].default_value = .10; b.inputs["Distance"].default_value = .01; N.t.links.new(g.outputs[0], b.inputs["Height"]); N.t.links.new(b.outputs[0], I["Normal"]); I["Base Color"].default_value = (dark, dark * 1.02, dark * 1.12, 1)
    if lines:
        p = N.add("ShaderNodeSeparateXYZ", [tc]).outputs; on = N.math("MULTIPLY", N.math("LESS_THAN", N.math("ABSOLUTE", N.math("SUBTRACT", N.math("ABSOLUTE", p[0]), 2.3)), .07), 1.0); v = N.math("MULTIPLY", g.outputs[0], .055); mx = N.add("ShaderNodeMix"); N.t.links.new(on, mx.inputs[0]); N.t.links.new(v, mx.inputs[2]); mx.inputs[3].default_value = .75; q = N.add("ShaderNodeCombineColor", [mx.outputs[0]] * 3); N.t.links.new(q.outputs[0], I["Base Color"])
    me.materials.append(m); bpy.context.scene.collection.objects.link(o); return o


def camera(fov=30, fstop=2.2):
    c = bpy.data.cameras.new("c"); c.sensor_fit = "VERTICAL"; c.angle = np.radians(fov); o = bpy.data.objects.new("c", c); c.dof.use_dof = True; c.dof.aperture_fstop = fstop; bpy.context.scene.collection.objects.link(o); bpy.context.scene.camera = o; return o


def aim(o, f, p, t, focus=None):
    o.location = p; o.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler(); o.data.dof.focus_distance = (Vector(t if focus is None else focus) - Vector(p)).length
    for x in ("location", "rotation_euler"): o.keyframe_insert(x, frame=f)
    o.data.dof.keyframe_insert("focus_distance", frame=f)


def start(world=(.10, .13, .22), power=.012, look="AgX - Medium High Contrast", exposure=0.0, spp=28):
    bpy.ops.wm.read_factory_settings(use_empty=True); _mesh.clear(); sc = bpy.context.scene; w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (*world, 1); w.node_tree.nodes["Background"].inputs[1].default_value = power; r = sc.render; r.engine = "CYCLES"; r.fps = FPS; r.resolution_x, r.resolution_y = W, H
    sc.cycles.samples = spp; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 6; sc.cycles.transmission_bounces = 6; sc.cycles.sample_clamp_indirect = 4; sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = look; sc.view_settings.exposure = exposure; r.use_persistent_data = True; return sc


def shot_a(n=34):
    """A row of cars wakes up."""
    sc = start(); floor(); sets = [(INK, CYA, PNK, 3), ((.60, .035, .02), (.86, .84, .78), INK, 11), ((.86, .84, .78), (.02, .05, .22), PNK, 27), ((.012, .10, .085), YEL, (.86, .84, .78), 8), (INK, YEL, (.62, .16, .02), 64), ((.07, .035, .33), (.95, .22, .03), (.86, .84, .78), 5), (INK, PNK, CYA, 44)]
    for i, (a, b, c, num) in enumerate(sets):
        _, _, m = car("stock", (i * 2.55, i * .18), 0, (a, b, c), num); t = 3 + i * 3
        for k, v in (("head", 44), ("strip", 26)):
            e = m[k].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
            for f, x in ((t - 1, 0), (t, 1.0), (t + 1, .12), (t + 3, 1.25), (t + 6, 1.0)): e.default_value = v * x; e.keyframe_insert("default_value", frame=f)
    for i, q in enumerate((YEL, CYA, PNK)): glow((9, -5.0 - i * .5, 3.5 - i * .34), (44, .17), q, 20, (np.radians(70), 0, 0))
    area((5, 3.2, 4.6), (5, 2.0, 0), (30, .7), 420, (.86, .92, 1)); area((-7, 7, 2.6), (2, 1.5, .5), (.8, 3), 260, (1, .93, .85)); area((8, -3, 5.5), (8, 0, .6), (34, .8), 1100, (1, .97, .93)); c = camera(33, 4.0)
    for f in range(0, n + 1, 3): k = f / n; aim(c, f, (-5.0 + .75 * k, 5.6 - .5 * k, 1.02 - .10 * k), (3.2 + .2 * k, .62, .60), (.4, 2.4, .6))
    return sc, n


def shot_d(n=48):
    """At speed, from beside the front wheel."""
    sc = start(exposure=.35, power=.03); f0 = floor((.10, .42), 1.3, 40, True); root, hubs, m = car("gt", (0, 0), 0, (INK, CYA, PNK), 21, 1.0, wheels=True); s = SPEC["gt"]; v = 3.0; sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = .55; moving = [(f0, 0.0)]
    for i in range(26): y = -30 + i * 7.5; q = (YEL, CYA, PNK)[i % 3]; moving += [(glow((-5.4, y, 2.7), (.16, 4.2), q, 60, (0, np.radians(60), 0)), y), (glow((5.2, y + 3, 3.1), (.14, 3.4), (1, .95, .88), 50, (0, np.radians(-60), 0)), y + 3)]
    for o, y in moving:
        for f in (0, n): o.location.y = y - v * f + (v * n * .5); o.keyframe_insert("location", frame=f)
    for h in hubs:
        for f in (0, n): h.rotation_euler = (v * f / .34, 0, 0); h.keyframe_insert("rotation_euler", frame=f)
    for o in [x for x, _ in moving] + hubs:
        a = o.animation_data.action
        for fc in (a.fcurves if hasattr(a, "fcurves") else [q for l in a.layers for st in l.strips for bag in st.channelbags for q in bag.fcurves]):
            for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
    area((-6, 4, 3.2), (0, .6, .4), (1.4, 5), 420, (.75, .87, 1)); area((0, 0, 4.4), (0, 0, 0), (1.0, 6), 360, (1, .96, .9)); area((-3.5, 7, .9), (-.6, 1.5, .5), (1.2, 1.2), 90, (1, .85, .7))
    r = np.random.default_rng(3); c = camera(44, 4.0); w = np.cumsum(r.normal(0, .004, (n + 1, 3)), 0); w -= np.linspace(0, 1, n + 1)[:, None] * w[-1]
    for f in range(n + 1):
        k = f / n; j = w[f] + r.normal(0, .0016, 3); root.location.z = .004 * np.sin(f * 1.9) + .003 * np.sin(f * .8); root.keyframe_insert("location", frame=f); aim(c, f, (-2.75 + j[0], 4.5 - .8 * k + j[1], .50 + j[2]), (-.35 + j[1], -.4, .60 + j[2]), (-.95, 1.5, .4))
    return sc, n


def driver(npz, cols, at=(0, 0, 0)):
    """A seated driver in suit, belts and helmet. Returns the middle of the helmet."""
    import dress as D, helmet as HM; from human import BI, joint, metres
    from mats_people import M as PM
    d = dict(np.load(npz)); a, b, c = cols; tone = dict(suit=a, collar=b, belt=INK, strapL=c, strapR=c, zip=INK, harness=(.55, .04, .02), yoke=(.012, .012, .014), gloveL=(.015, .015, .018), gloveR=(.015, .015, .018), bootL=INK, bootR=INK); col = bpy.context.scene.collection; at = np.array(at)
    for n, (V, F, _, _) in D.dress(d, True).items():
        me = bpy.data.meshes.new(n); q = metres(V) + at; me.from_pydata(np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1).tolist(), [], [tuple(dict.fromkeys(map(int, f))) for f in F]); me.shade_smooth(); o = bpy.data.objects.new(n, me); m = bpy.data.materials.new(n); N = Nodes(m); N.b.inputs["Base Color"].default_value = (*tone.get(n, a), 1); N.b.inputs["Roughness"].default_value = .8; N.b.inputs["Sheen Weight"].default_value = .25; w = N.add("ShaderNodeTexNoise", [N.add("ShaderNodeTexCoord").outputs["Object"]]); w.inputs["Scale"].default_value = 900; bu = N.add("ShaderNodeBump"); bu.inputs["Strength"].default_value = .25; bu.inputs["Distance"].default_value = .0006; N.t.links.new(w.outputs[0], bu.inputs["Height"]); N.t.links.new(bu.outputs[0], N.b.inputs["Normal"]); me.materials.append(m); col.objects.link(o)
    H = d["M"][BI["head"]]; S = np.diag([-.1, .1, -.1]); R = S @ H[:3, :3] @ np.linalg.inv(S); c0 = metres((H @ np.r_[joint(d["P"], "head____head"), 1])[:3]) + at + R @ [0, .045, .003]
    pic = Image.new("RGB", (1024, 1024), srgb(a)); dr = ImageDraw.Draw(pic)
    for i, q in enumerate((YEL, CYA, PNK)): o = i * 74; dr.polygon([(1024, 330 + o), (560, 300 + o), (330, 430 + o), (0, 470 + o), (0, 420 + o), (300, 372 + o), (540, 240 + o), (1024, 268 + o)], fill=srgb(q))
    for (k, _), (P, Q) in HM.build().items():
        hx, slot, ro, me_, kind = PM[k]; P = P.reshape(-1, 3) @ R.T + c0; o = bpy.data.objects.new(k, mesh(k, P, Q.reshape(-1, 3) @ R.T)); m = bpy.data.materials.new(k); N = Nodes(m); I = N.b.inputs; I["Base Color"].default_value = (*(b if slot == 2 else lin(hx)), 1); I["Roughness"].default_value = ro; I["Metallic"].default_value = me_
        if k == "shell":
            p = N.add("ShaderNodeSeparateXYZ", [N.add("ShaderNodeTexCoord").outputs["Object"]]).outputs; v = N.add("ShaderNodeCombineXYZ", [N.math("ADD", N.math("DIVIDE", N.math("SUBTRACT", p[1], -c0[2]), .34), .5), N.math("ADD", N.math("DIVIDE", N.math("SUBTRACT", p[2], c0[1]), .34), .5), 0.0]).outputs[0]; N.t.links.new(N.add("ShaderNodeTexImage", [v], image=image(pic, "helmet"), extension="EXTEND").outputs[0], I["Base Color"]); I["Roughness"].default_value = .3; I["Coat Weight"].default_value = 1; I["Coat Roughness"].default_value = .02
        if k == "visor": I["Base Color"].default_value = (.10, .13, .20, 1); I["Metallic"].default_value = 1; I["Roughness"].default_value = .03
        o.data.materials.append(m); col.objects.link(o)
    return np.array([c0[0], -c0[2], c0[1]])


def shot_b(n=31):
    """The helmet, and what it sees."""
    sc = start(power=.02, exposure=.3, spp=20); h = driver(os.path.join(sys.argv[1], "..", "ppl", "suit_medium_sit.npz"), (INK, CYA, PNK), (0, .35, 0)); area(h + [-1.6, .7, .9], h, (.25, 1.6), 26, (.75, .88, 1)); area(h + [1.3, -1.1, .9], h, (.4, 1.6), 60, (1, .82, .72)); area(h + [-.9, -1.3, .8], h, (.4, 1.2), 50, (.8, .9, 1)); area(h + [.1, .3, 1.9], h, (1.2, .3), 16)
    for i, q in enumerate((YEL, CYA, PNK)):
        o = glow(h + [0, 3.0, 0], (.20, 5.0), q, 14, (np.pi / 2, 0, 0))
        for f, x in ((0, -3.6), (n, 3.4)): o.location = h + [x + i * .52, 2.6, .5]; o.rotation_euler = (np.pi / 2, np.radians(-24), 0); o.keyframe_insert("location", frame=f)
    sc.render.use_motion_blur = True; c = camera(24, 2.0)
    for f in range(0, n + 1, 2): k = ease(f / n); a = np.radians(-38 + 20 * k); r = 1.42 - .28 * k; aim(c, f, h + [np.sin(a) * r, np.cos(a) * r, .02 + .03 * k], h + [0, 0, -.045], h + [np.sin(a) * .13, np.cos(a) * .13, 0])
    return sc, n


def shot_c(n=62):
    """One is still empty."""
    sc = start(power=.02, exposure=.45); floor((.06, .30), .5); car("formula", (0, 0), 0, (INK, CYA, PNK), 21, .6)
    for i, q in enumerate((YEL, CYA, PNK)): glow((0, -4.4 - i * .62, .03), (12, .26), q, 12)
    area((-4.2, .5, 2.4), (0, .2, .5), (.4, 8), 170, (.72, .86, 1)); area((4.2, -.5, 2.4), (0, .2, .5), (.4, 8), 130, (1, .82, .74)); area((0, 7.5, 2.0), (0, 2, .4), (3, .4), 60, (.9, .95, 1)); L = spot((0, -.4, 8.5), (0, .12, .4), 0, (1, .97, .92), 17, .55, .12)
    for f, e in ((0, 0), (11, 0), (12, 5200), (14, 1200), (16, 7400), (n, 7400)): L.data.energy = e; L.data.keyframe_insert("energy", frame=f)
    c = camera(36, 3.2)
    for f in range(0, n + 1, 3): k = ease(f / n); aim(c, f, (.9 - .9 * k, 5.6 - 3.7 * k, 2.7 + 1.9 * k), (0, .75 - .72 * k, .45), (0, .25, .62))
    return sc, n


if __name__ == "__main__":
    out, which = sys.argv[2], sys.argv[3]; sc, n = globals()[f"shot_{which}"](); a, b, st = [int(x) for x in (sys.argv[4:7] or [0, n - 1, 1])]; os.makedirs(out, exist_ok=True)
    if os.environ.get("SPP"): sc.cycles.samples = int(os.environ["SPP"])
    if os.environ.get("THREADS"): sc.render.threads_mode = "FIXED"; sc.render.threads = int(os.environ["THREADS"])
    if os.environ.get("PCT"): sc.render.resolution_percentage = int(os.environ["PCT"])
    for f in range(a, b + 1, st):
        p = os.path.join(out, f"{which}{f:04d}.png")
        if not os.path.exists(p): sc.frame_set(f); sc.render.filepath = p; bpy.ops.render.render(write_still=True)
