"""Wren's photo: a laptop on a desk at night, taken with a phone. The screen shows a picture from the game.

    python laptop.py <screenshot of a night grid, 16:10> <out.webp> [samples]

The screenshot: node tools/shot.mjs grid.png "/dev.html?track=proving-oval&car=stock&n=21&s=40&d=-3&h=2.6&back=0&fwd=30&ld=0&lh=0.6&fov=50" 1152 720
"""
import os, sys, tempfile
import numpy as np, bpy
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); SPP = int(sys.argv[3]) if len(sys.argv) > 3 else 160; W, H = 960, 1200
YEL, CYA, PNK = (252, 245, 81), (117, 232, 241), (211, 95, 170)


def font(size, italic=True, weight=900, width=125):
    from fontTools.ttLib import TTFont
    n = "standard-italic" if italic else "standard-normal"; p = os.path.join(tempfile.gettempdir(), f"archivo-{n}.ttf")
    if not os.path.exists(p): f = TTFont(os.path.join(HERE, f"../../node_modules/@fontsource-variable/archivo/files/archivo-latin-{n}.woff2")); f.flavor = None; f.save(p)
    f = ImageFont.truetype(p, size); f.set_variation_by_axes([weight, width] if f.get_variation_axes()[0]["name"] in (b"Weight", "Weight") else [width, weight]); return f


def logo(im, x, y, wide):
    """src/client/assets/logo.svg, painted onto a picture: four times as large, then made smaller."""
    import re; from fontTools.pens.recordingPen import RecordingPen; from fontTools.svgLib.path import parse_path; from shapely.geometry import LineString, Polygon
    s = open(os.path.join(HERE, "../../src/client/assets/logo.svg")).read(); L, T, w, h = map(float, re.search(r'viewBox="([^"]+)"', s)[1].split()); k = wide * 4 / w; top = Image.new("RGBA", (wide * 4, round(h * k))); g = ImageDraw.Draw(top)
    def runs(d):
        pen = RecordingPen(); parse_path(d, pen); out = []
        for op, a in pen.value:
            if op == "moveTo": out.append([a[0]])
            elif op == "lineTo": out[-1].append(a[0])
            elif op in ("curveTo", "qCurveTo"): p = [out[-1][-1], *a]; n = len(p) - 1; out[-1] += [tuple(sum((1, n, n * (n - 1) // 2, 1)[j if j < n else 0] * (1 - u) ** (n - j) * u ** j * q[c] for j, q in enumerate(p)) for c in (0, 1)) for u in np.linspace(.1, 1, 10)]
        return out
    def fill(shape, c):
        for q in getattr(shape, "geoms", [shape]):
            m = Image.new("L", top.size); f = ImageDraw.Draw(m); f.polygon([((a - L) * k, (b - T) * k) for a, b in q.exterior.coords], fill=255); [f.polygon([((a - L) * k, (b - T) * k) for a, b in r.coords], fill=0) for r in q.interiors]; top.paste(c, (0, 0), m)
    cut = Polygon(runs(re.search(r'<clipPath.*?<path d="([^"]+)"', s)[1])[0]); width = float(re.search(r'<g [^>]*stroke-width="([\d.]+)"', s)[1])
    for c, d in re.findall(r'<path stroke="(#\w+)" d="([^"]+)"', s): fill(LineString(runs(d)[0]).buffer(width / 2, cap_style="flat").intersection(cut), c)
    ink = re.search(r'<path fill="(#\w+)" stroke="(#\w+)" stroke-width="([\d.]+)"[^>]* d="([^"]+)"', s); text = Polygon()
    for r in runs(ink[4]): text = text.symmetric_difference(Polygon(r))
    fill(text.buffer(float(ink[3]) / 2, join_style="mitre"), ink[2]); fill(text, ink[1]); top = top.resize((wide, round(h * k / 4)), Image.LANCZOS); im.paste(top, (x, y), top)


def screen(path):
    """The league's page as the laptop shows it."""
    im = Image.open(path).convert("RGB").resize((1536, 960), Image.LANCZOS); a = np.asarray(im).astype(np.float32); x, y = np.meshgrid(np.linspace(0, 1, 1536), np.linspace(0, 1, 960)); k = np.clip(1.0 - 1.02 * np.exp(-(x / .66) ** 4) * (1 - .30 * np.abs(y - .5)), .07, 1); a = a * 1.15 * k[..., None]; im = Image.fromarray(a.clip(0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
    logo(im, 74, 40, 250); d.text((76, 270), "You're in,", font=font(150), fill=(243, 240, 234)); d.text((70, 414), "Wren.", font=font(150), fill=(243, 240, 234)); d.text((84, 606), "Seat 20 of 21. First race tonight.", font=font(50, False, 560, 100), fill=(214, 214, 224))
    for i in range(21):
        q = 84 + i * 40; s = [(q + 11, 704), (q + 35, 704), (q + 24, 778), (q, 778)]
        if i < 20: d.polygon(s, fill=(YEL, CYA, PNK)[i % 3] if i != 19 else (255, 255, 255))
        else: d.line(s + s[:1], fill=(243, 240, 234), width=4)
    return im


def start():
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; b = w.node_tree.nodes["Background"]; b.inputs[0].default_value = (.06, .075, .13, 1); b.inputs[1].default_value = .035; r = sc.render; r.engine = "CYCLES"; r.resolution_x, r.resolution_y = W, H
    c = sc.cycles; c.samples = SPP; c.use_denoising = True; c.max_bounces = 7; c.transmission_bounces = 6; c.sample_clamp_indirect = 5; c.caustics_reflective = c.caustics_refractive = False; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = 1.0; return sc


def mat(name, color, rough=.5, metal=0., coat=0., emit=None, power=0., bump=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]; I = b.inputs; I["Base Color"].default_value = (*color, 1); I["Roughness"].default_value = rough; I["Metallic"].default_value = metal; I["Coat Weight"].default_value = coat; I["Coat Roughness"].default_value = .04
    if emit: I["Emission Color"].default_value = (*emit, 1); I["Emission Strength"].default_value = power
    if bump: n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = bump[0]; n.inputs["Detail"].default_value = 6; q = t.nodes.new("ShaderNodeBump"); q.inputs["Strength"].default_value = bump[1]; q.inputs["Distance"].default_value = .002; t.links.new(n.outputs[0], q.inputs["Height"]); t.links.new(q.outputs[0], I["Normal"])
    return m


def wood():
    """Oiled oak, a little scratched, with rings where cups stood."""
    m = mat("wood", (.2, .1, .05), .4); t = m.node_tree; b = t.nodes["Principled BSDF"]; tc = t.nodes.new("ShaderNodeTexCoord"); mp = t.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1.1, 14, 1); t.links.new(tc.outputs["Object"], mp.inputs[0]); n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 3.1; n.inputs["Detail"].default_value = 9; n.inputs["Distortion"].default_value = .7; t.links.new(mp.outputs[0], n.inputs["Vector"])
    r = t.nodes.new("ShaderNodeValToRGB"); e = r.color_ramp.elements; e[0].position, e[1].position = .30, .74; e[0].color = (.036, .017, .008, 1); e[1].color = (.17, .088, .043, 1); t.links.new(n.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], b.inputs["Base Color"])
    g = t.nodes.new("ShaderNodeTexNoise"); g.inputs["Scale"].default_value = 9; g.inputs["Detail"].default_value = 5; t.links.new(tc.outputs["Object"], g.inputs["Vector"]); k = t.nodes.new("ShaderNodeMapRange"); [setattr(k.inputs[i], "default_value", v) for i, v in ((1, .35), (2, .7), (3, .24), (4, .52))]; t.links.new(g.outputs[0], k.inputs[0]); t.links.new(k.outputs[0], b.inputs["Roughness"]); q = t.nodes.new("ShaderNodeBump"); q.inputs["Strength"].default_value = .18; q.inputs["Distance"].default_value = .0012; t.links.new(n.outputs[0], q.inputs["Height"]); t.links.new(q.outputs[0], b.inputs["Normal"]); return m


def put(o, m, at=(0, 0, 0), rot=(0, 0, 0), parent=None):
    o.location = at; o.rotation_euler = rot; o.data.materials.append(m); bpy.context.scene.collection.objects.link(o); o.parent = parent; return o


def box(size, m, at=(0, 0, 0), rot=(0, 0, 0), bevel=.0, parent=None, seg=3):
    x, y, z = (v / 2 for v in size); me = bpy.data.meshes.new("b"); me.from_pydata([(i * x, j * y, k * z) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)], [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); o = put(bpy.data.objects.new("b", me), m, at, rot, parent)
    if bevel: q = o.modifiers.new("v", "BEVEL"); q.width = bevel; q.segments = seg; me.shade_smooth(); o.modifiers.new("n", "WEIGHTED_NORMAL")
    return o


def lathe(profile, m, at, n=64):
    P = [(r * np.cos(a), r * np.sin(a), z) for r, z in profile for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]; k = len(profile); F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(k - 1) for j in range(n)]; me = bpy.data.meshes.new("l"); me.from_pydata(P, [], F); me.shade_smooth(); return put(bpy.data.objects.new("l", me), m, at)


def tube(points, radius, m, at=(0, 0, 0), rot=(0, 0, 0)):
    c = bpy.data.curves.new("t", "CURVE"); c.dimensions = "3D"; c.bevel_depth = radius; c.bevel_resolution = 5; c.resolution_u = 14; s = c.splines.new("NURBS"); s.points.add(len(points) - 1); s.use_endpoint_u = True; s.order_u = 4
    for p, q in zip(s.points, points): p.co = (*q, 1)
    return put(bpy.data.objects.new("t", c), m, at, rot)


def picture(im, m, strength):
    p = tempfile.mktemp(".png"); im.save(p); i = bpy.data.images.load(p); i.pack(); os.unlink(p); t = m.node_tree; n = t.nodes.new("ShaderNodeTexImage"); n.image = i; b = t.nodes["Principled BSDF"]; t.links.new(n.outputs[0], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = strength; b.inputs["Base Color"].default_value = (0, 0, 0, 1)


def lamp(at, to, size, power, color):
    l = bpy.data.lights.new("a", "AREA"); l.size = size; l.energy = power; l.color = color; o = bpy.data.objects.new("a", l); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False; bpy.context.scene.collection.objects.link(o)


def build(shot):
    sc = start(); r = np.random.default_rng(4); alu = mat("alu", (.30, .31, .33), .36, 1., bump=(900, .05)); key = mat("key", (.012, .012, .014), .42); dark = mat("dark", (.008, .008, .010), .30); black = mat("bezel", (.004, .004, .005), .12, coat=1.)
    box((1.9, 1.45, .03), wood(), (.1, .03, -.015), bevel=.004); box((4, .05, 3), mat("wall", (.10, .11, .14), .9, bump=(60, .25)), (0, 1.35, .9))
    # The laptop: body, a sunken keyboard with real gaps, trackpad, hinge, lid.
    L = bpy.data.objects.new("laptop", None); sc.collection.objects.link(L); L.rotation_euler = (0, 0, np.radians(7)); w, d = .318, .222; box((w, d, .013), alu, (0, 0, .0085), bevel=.0042, parent=L, seg=4); box((w * .93, d * .47, .0012), dark, (0, .036, .0149), bevel=.0006, parent=L)
    for row in range(6):
        y = .036 + (2.5 - row) * .0168; cells = [1.0] * 14 if row not in (4, 5) else [1.9] + [1.0] * 10 + [2.1] if row == 4 else [1, 1, 1, 1.3, 5.2, 1.3, 1, .85, .85, .5]; g = .0022; u = (w * .905 - g * (len(cells) - 1)) / sum(cells); x = -w * .4525
        for c in cells: box((u * c, .0142 if row else .0100, .0016), key, (x + u * c / 2, y - (0 if row else .001), .0160), (r.normal(0, .004), r.normal(0, .004), 0), .0009, L, 2); x += u * c + g
    box((.104, .066, .0004), mat("pad", (.26, .27, .29), .30, 1.), (0, -.066, .0151), bevel=.0002, parent=L); hinge = bpy.data.objects.new("hinge", None); hinge.parent = L; hinge.location = (0, d / 2 - .004, .0135); hinge.rotation_euler = (np.radians(-21), 0, 0); sc.collection.objects.link(hinge)
    tube([(-w * .36, 0, 0), (-w * .1, 0, 0), (w * .1, 0, 0), (w * .36, 0, 0)], .0036, dark).parent = hinge; box((w, .0055, .212), alu, (0, .003, .110), bevel=.0024, parent=hinge); box((w * .985, .0012, .206), black, (0, -.0004, .110), bevel=.0005, parent=hinge)
    me = bpy.data.meshes.new("s"); a, b = w * .955 / 2, w * .955 / 1.6; me.from_pydata([(-a, 0, 0), (a, 0, 0), (a, 0, b), (-a, 0, b)], [], [(0, 1, 2, 3)]); uv = me.uv_layers.new(); uv.data.foreach_set("uv", [0, 0, 1, 0, 1, 1, 0, 1]); m = mat("screen", (0, 0, 0), .25, coat=.35); picture(screen(shot), m, 2.7); put(bpy.data.objects.new("s", me), m, (0, -.0012, .016), parent=hinge)
    # Tea, forgotten. The bag's string hangs over the rim.
    c = (.262, .068, 0); lathe([(.0, .004), (.030, .004), (.036, .0), (.0385, .003), (.0405, .03), (.0410, .092), (.0400, .0935), (.0385, .092), (.0378, .03), (.034, .008), (.0, .0075)], mat("mug", (.56, .52, .46), .22, coat=.6), c); lathe([(0, .074), (.0382, .074)], mat("tea", (.055, .018, .004), .06), c)
    tube([(.0395, 0, .078), (.062, 0, .083), (.0735, 0, .058), (.064, 0, .030), (.0385, 0, .022)], .0052, bpy.data.materials["mug"], c, (0, 0, np.radians(-38))); s = mat("string", (.7, .68, .62), .9); tube([(c[0] - .01, c[1] - .012, .074), (c[0] - .022, c[1] - .031, .093), (c[0] - .025, c[1] - .0365, .092), (c[0] - .026, c[1] - .040, .05), (c[0] - .022, c[1] - .043, .034)], .0005, s); box((.021, .0006, .024), mat("tag", (.70, .63, .16), .8), (c[0] - .0215, c[1] - .0437, .023), (np.radians(-5), 0, np.radians(28)))
    # A cable, a pencil, sticky notes, coins, headphones: what lies on a desk.
    tube([(-.165, .03, .006), (-.20, .035, .004), (-.27, .10, .003), (-.33, .05, .003), (-.42, .16, .003), (-.60, .13, .003)], .0021, mat("cable", (.62, .62, .62), .55)); tube([(.15, -.150, .0038), (.18, -.166, .0038), (.23, -.193, .0038), (.27, -.214, .0038)], .0036, mat("pencil", (.62, .30, .02), .4, coat=.3)); note = mat("note", (.72, .60, .10), .85)
    for i in range(7): box((.074, .074, .00018), note, (-.236 + r.normal(0, .0006), -.05 + r.normal(0, .0006), .0003 + i * .0003), (0, 0, np.radians(14 + r.normal(0, .8))))
    ink = mat("ink", (.012, .02, .10), .6)
    for j, line in enumerate((.040, .047, .030)):
        y = .018 - j * .015; q = [(-.026 + x, y + .0022 * np.sin(x * 900 + j) + r.normal(0, .0008), 0) for x in np.linspace(0, line, 22)]; tube(q, .00042, ink, (-.236, -.05, .0024), (0, 0, np.radians(14)))
    for x, y, z in ((.300, -.060, 0), (.317, -.071, 0), (.306, -.066, .0021)): lathe([(0, .0021), (.0104, .0021), (.0112, .0016), (.0112, .0004), (.0104, 0)], mat("coin", (.45, .33, .14), .33, 1.), (x, y, z), 40)
    # The window behind it: a street at night, far out of focus.
    for i in range(46):
        x, z = r.uniform(-1.5, 1.5), .10 + abs(r.normal(0, .34)); q = [(1, .62, .24), (1, .80, .52), (.45, .75, 1), (1, .22, .12), (.9, .95, 1)][r.choice(5, p=[.38, .27, .14, .11, .10])]; o = lathe([(0, 0), (.0085 * r.uniform(.5, 1.3), 0)], mat("far", (0, 0, 0), 1., emit=q, power=r.uniform(4, 15)), (x, 1.30, z), 18); o.rotation_euler = (np.pi / 2, 0, 0)
    for x in (-.62, .42): box((.045, .05, 1.7), mat("frame", (.05, .05, .055), .5), (x, 1.24, .85), bevel=.004)
    box((3.4, .06, .035), bpy.data.materials["frame"], (0, 1.22, .055), bevel=.004)
    lamp((1.1, -.35, .85), (.1, .05, 0), .35, 5.2, (1, .62, .32)); lamp((-1.2, .9, 1.0), (0, .1, 0), .9, 1.6, (.38, .52, 1)); lamp((0, -.9, 1.3), (0, 0, .1), 1.0, .45, (.7, .75, 1))
    k = bpy.data.cameras.new("c"); k.lens = 27; k.sensor_width = 36; k.sensor_height = 36; k.sensor_fit = "VERTICAL"; k.dof.use_dof = True; k.dof.aperture_fstop = 3.4; o = bpy.data.objects.new("c", k); sc.collection.objects.link(o); sc.camera = o; p, t = Vector((.052, -.352, .300)), Vector((.030, .070, .092)); q = (t - p).to_track_quat("-Z", "Y").to_euler(); q.rotate_axis("Z", np.radians(-4.5)); o.location = p; o.rotation_euler = q; k.dof.focus_distance = (Vector((0, .13, .12)) - p).length; return sc


def phone(im):
    """What a phone makes of it: bloom, a moiré shimmer, noise, sharpening, corners that fall off."""
    a = np.asarray(im.convert("RGB")).astype(np.float32) / 255; hot = np.clip(a - .72, 0, 1); b = sum(np.asarray(Image.fromarray((hot * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(s))).astype(np.float32) / 255 * k for s, k in ((6, .5), (24, .5), (70, .6))); a = 1 - (1 - a) * (1 - b.clip(0, 1)); h, w = a.shape[:2]; y, x = np.mgrid[0:h, 0:w].astype(np.float32); r = np.random.default_rng(9); lum = a.mean(2, keepdims=True)
    a *= 1 + .018 * np.sin(x * .93 + y * .21 + 3 * np.sin(y * .012))[..., None] * (lum > .30); d = np.hypot((x - w / 2) / w, (y - h / 2) / h); a *= (1 - .55 * d ** 2.2)[..., None]; a *= np.array([1.02, 1.0, 1.05]); g = r.normal(0, 1, (h, w, 1)) * .020 + r.normal(0, 1, (h, w, 3)) * .012; a += g * (1.25 - lum); im = Image.fromarray((a.clip(0, 1) * 255).astype(np.uint8)); return im.filter(ImageFilter.UnsharpMask(1.6, 55, 2))


if __name__ == "__main__":
    sc = build(sys.argv[1]); p = tempfile.mktemp(".png"); sc.render.filepath = p; bpy.ops.render.render(write_still=True); im = phone(Image.open(p)); os.unlink(p); im.resize((760, 950), Image.LANCZOS).save(sys.argv[2], quality=76, method=6); print(os.path.getsize(sys.argv[2]))
