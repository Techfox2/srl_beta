"""Renders a car with Cycles so its shape can be judged. python preview.py car out.png [az el dist] ..."""
import sys, importlib, pickle, os
import numpy as np, bpy
from mats import M

def lin(h):
    c = np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def material(k, cols):
    hx, slot, ro, me, gl = M[k]; m = bpy.data.materials.new(k); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; c = cols[(slot - 1) % 3] if slot else lin(hx)
    b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = ro; b.inputs["Metallic"].default_value = me
    if k in ("paint", "acc_a", "acc_b"): b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = 0.02; b.inputs["Roughness"].default_value = 0.35
    if gl in (1, 2, 3, 4, 6): b.inputs["Emission Color"].default_value = (*((1, .02, .01) if gl in (1, 3) else (1, .97, .9) if gl != 4 else c), 1); b.inputs["Emission Strength"].default_value = {1: 1.5, 2: 12, 3: 1, 4: 2, 6: 9}[gl]
    if k in ("glass", "lens"): b.inputs["Transmission Weight"].default_value = 1; b.inputs["IOR"].default_value = 1.02 if k == "lens" else 1.05; b.inputs["Base Color"].default_value = (*((.95,) * 3 if k == "lens" else (.42, .46, .5)), 1); b.inputs["Specular IOR Level"].default_value = 1; b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = 0.0
    if k in ("redglass", "amberglass"): b.inputs["Transmission Weight"].default_value = 0.85; b.inputs["IOR"].default_value = 1.1; b.inputs["Base Color"].default_value = (*((.75, .02, .015) if k == "redglass" else (.9, .30, .02)), 1); b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = 0.0; b.inputs["Emission Strength"].default_value = 0
    return m

def scene(parts, cols):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    for k, (P, N) in parts.items():
        P = P.reshape(-1, 3); N = N.reshape(-1, 3); n = len(P); me = bpy.data.meshes.new(k); V = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1); W = np.stack([N[:, 0], -N[:, 2], N[:, 1]], 1)
        me.vertices.add(n); me.vertices.foreach_set("co", V.astype(np.float32).ravel()); me.loops.add(n); me.loops.foreach_set("vertex_index", np.arange(n)); me.polygons.add(n // 3); me.polygons.foreach_set("loop_start", np.arange(0, n, 3)); me.update(calc_edges=True); me.shade_smooth(); me.normals_split_custom_set(W.tolist())
        o = bpy.data.objects.new(k, me); o.data.materials.append(material(k, cols)); sc.collection.objects.link(o)
    f = bpy.data.meshes.new("floor"); f.from_pydata([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [], [(0, 1, 2, 3)]); fo = bpy.data.objects.new("floor", f); fm = bpy.data.materials.new("floor"); fm.use_nodes = True; q = fm.node_tree.nodes["Principled BSDF"]; q.inputs["Base Color"].default_value = (.16, .165, .18, 1); q.inputs["Roughness"].default_value = 0.35; f.materials.append(fm); sc.collection.objects.link(fo)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.32, .35, .4, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.5
    for loc, size, e, rot in [((0, 0, 6), (3, 9), 420, (0, 0, 0)), ((-6, 5, 3), (1.2, 7), 380, (np.pi / 2.6, 0, np.pi * 1.22)), ((7, -2, 2.4), (1.0, 8), 300, (np.pi / 2.4, 0, np.pi / 2.2)), ((-7, -3, 2.6), (1.0, 8), 260, (np.pi / 2.4, 0, -np.pi / 2.2)), ((0, -8, 3), (6, 1), 200, (np.pi / 2.6, 0, 0))]:
        l = bpy.data.lights.new("a", "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.energy = e; o = bpy.data.objects.new("a", l); o.location = loc; o.rotation_euler = rot; sc.collection.objects.link(o)
    return sc

def shoot(sc, out, az, el, d, tgt=(0, .55, 0), fov=26, res=(int(os.environ.get("W", 960)), int(os.environ.get("H", 540))), spp=int(os.environ.get("SPP", 20))):
    from mathutils import Vector
    c = bpy.data.cameras.new("c"); c.angle = np.radians(fov * 1.6); o = bpy.data.objects.new("c", c); t = Vector((tgt[0], -tgt[2], tgt[1])); p = Vector((np.sin(az) * np.cos(el) * d, np.cos(az) * np.cos(el) * d, np.sin(el) * d)) + t
    o.location = p; o.rotation_euler = (t - p).to_track_quat("-Z", "Y").to_euler(); sc.collection.objects.link(o); sc.camera = o; r = sc.render; r.engine = "CYCLES"; sc.cycles.samples = spp; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 5; r.resolution_x, r.resolution_y = res; r.filepath = out; sc.view_settings.view_transform = "AgX"; r.threads_mode = "AUTO"; bpy.ops.render.render(write_still=True)

if __name__ == "__main__":
    car, out, *v = sys.argv[1:]; parts = pickle.load(open(car, "rb")); cols = [lin(0xC8321E), lin(0xE9E6DF), lin(0x101219)]; sc = scene(parts, cols); v = [float(x) for x in v] or [0.7, 0.2, 9]
    import contextlib
    for i in range(0, len(v), 3):
        shoot(sc, out if len(v) == 3 else out.replace(".png", f"-{i//3}.png"), *v[i:i + 3])
