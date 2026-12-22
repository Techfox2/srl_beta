"""python heads.py <out dir>: faces, hair and headwear with their pictures. Everything hangs on the same points of the head, so any hair fits any face."""
import os, sys
import numpy as np
from PIL import Image
from human import *
from bag import Bag
from faces import FACES
from wear import headwear, scalp
import importlib.util as iu
_d = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cars"); sys.path.append(_d); _s = iu.spec_from_file_location("cars_pack", os.path.join(_d, "pack.py")); cars = iu.module_from_spec(_s); _s.loader.exec_module(cars)

HAIR = [("Short", "hair_short01"), ("Side parting", "hair_short02"), ("Swept back", "hair_short04"), ("Crop", "hair_culturalibre_hair_02"), ("Messy", "hair_culturalibre_hair_05"), ("Ponytail", "hair_ponytail01"), ("Bun", "hair_rehmanpolanski_hair_bun_brown"), ("Braid", "hair_braid01"), ("Bob", "hair_toigo_curled_under_bob"), ("Fringe", "hair_toigo_blunt_bob_with_bangs"), ("Long parting", "hair_bob01")]
SKINS = ["young_african_female", "young_african_male", "young_asian_female", "young_asian_male", "young_caucasian_female", "young_caucasian_male"]
BIG = (0, 1, 2, 3)  # caps with short strands need the finer picture
ISLE = [((.636, .144, .999, .823), (0, 0), 1.0, False), ((.252, .872, .509, .982), (752, 0), 1.0, True), ((.750, .004, .932, .144), (752, 536), .54, False)]; SIZE = (992, 1392)
IMG = lambda n: Image.open(os.path.join(MH, "textures", n))


def expression(P, f, a):
    e = max((f["african"], "african"), (f["asian"], "asian"), (f["caucasian"], "caucasian"))[1]
    for n, w in a: morph(P, f"expression/units/{e}/{n}", w)
    return P


def atlas_uv(u):
    """From the big body picture to the small head picture (0..1, y up)."""
    o = np.zeros_like(u); done = np.zeros(len(u), bool)
    for (x0, y0, x1, y1), (px, py), s, turned in ISLE:
        k = ~done & (u[:, 0] >= x0) & (u[:, 0] <= x1) & (u[:, 1] >= y0) & (u[:, 1] <= y1); a, b = (u[k, 0] - x0) * 2048 * s, (y1 - u[k, 1]) * 2048 * s  # pixels from the top left corner of the island
        if turned: a, b = b, (x1 - x0) * 2048 * s - a
        o[k] = np.stack([(px + a) / SIZE[0], 1 - (py + b) / SIZE[1]], 1); done |= k
    assert done.all(); return o


def pictures(out):
    means = []
    for i, n in enumerate(SKINS):
        im = IMG(f"skin_{n}.jpg").convert("RGB"); to = Image.new("RGB", SIZE, tuple(int(x) for x in np.asarray(im.crop((1500, 600, 1700, 800))).mean((0, 1))))
        for (x0, y0, x1, y1), at, s, turned in ISLE:
            c = im.crop((round(x0 * 2048), round((1 - y1) * 2048), round(x1 * 2048), round((1 - y0) * 2048)))
            if s != 1: c = c.resize((round(c.width * s), round(c.height * s)), Image.LANCZOS)
            if turned: c = c.transpose(Image.ROTATE_90)
            to.paste(c, at)
        to.save(f"{out}/skin{i}.webp", quality=80, method=6); means.append((np.asarray(to).astype(float) / 255) ** 2.2)
    s = Image.new("L", (1024, 1024))  # brows 1..12, lashes, then one eye
    for k in range(12): s.paste(IMG(f"eyebrows_eyebrow{k + 1:03d}.png").convert("RGBA").getchannel("A").resize((256, 256), Image.LANCZOS), (k % 4 * 256, k // 4 * 256))
    s.paste(IMG("eyelashes_eyelashes01.png").convert("RGBA").getchannel("A").resize((256, 256), Image.LANCZOS), (0, 768)); s.save(f"{out}/brows.webp", quality=82, method=6)
    IMG("eyes_grey.png").convert("RGB").crop((0, 410, 598, 1008)).resize((320, 320), Image.LANCZOS).save(f"{out}/eye.webp", quality=88, method=6); return means


def hair_pictures(out, prox):
    """The strands (grey, with alpha) without unused corners, and one small picture of the way they run, for the shine across them."""
    from PIL import ImageDraw, ImageFilter
    from scipy.ndimage import gaussian_filter as blur
    flow = np.full((3 * 128, 4 * 128, 3), 127.5)
    for i, (_, n) in enumerate(HAIR):
        im = IMG("hair_culturalibre_hair_05_dye.jpg" if n.endswith("_05") else n + "_dye.png").convert("RGBA"); size = 1024 if i in BIG else 64 if n.endswith("_05") else 512; im = im.resize((size, size), Image.LANCZOS); a = prox[f"hair{i}"][1]; _, X = polys(a); uv = a["uvs"].reshape(-1, 2) % 1.0001; used = Image.new("L", (size, size)); d = ImageDraw.Draw(used)
        for t in uv[X] * [size, -size] + [0, size]: d.polygon([tuple(p) for p in t], fill=255)
        used = used.filter(ImageFilter.MaxFilter(7)); px = np.asarray(im).astype(float); al = px[..., 3] * (np.asarray(used) > 0); g = px[..., :3].mean(2); far = blur(g * al, 24) / np.maximum(blur(al, 24), 1e-3); soft = blur(al, 2) / 255; g = np.where(al > 8, g, far); lo = blur(g, size / 90); g = np.where(al > 0, 118 + (lo - lo[al > 60].mean()) * .45 + (g - lo) * 2.1, 118) if size > 64 else g
        Image.fromarray(np.dstack([g, g, g, al]).clip(0, 255).astype(np.uint8)).save(f"{out}/hair{i}.webp", quality=80, alpha_quality=80, method=6)
        gy, gx = np.gradient(blur(g, 1.2) * soft); gy = -gy; k = size / 40; w = blur(soft, k) + 1e-3; xx, yy, xy = (blur(q * (al > 60), k) / w for q in (gx * gx, gy * gy, gx * gy)); c, s_ = yy - xx, -2 * xy; m = np.hypot(c, s_) + 1e-6; small = lambda q: np.asarray(Image.fromarray((q / m).astype(np.float32)).resize((128, 128), Image.BOX)); x, y = i % 4 * 128, i // 4 * 128; flow[y:y + 128, x:x + 128, 0] = 127.5 + 127 * small(c); flow[y:y + 128, x:x + 128, 1] = 127.5 + 127 * small(s_)
    return flow / 127.5 - 1


def strands(P, V, uv, X, flow, i):
    """Which way the hair runs at every corner point: the direction in the picture, laid on the surface, pointing down."""
    from scipy.ndimage import map_coordinates
    x, y = i % 4 * 128, i // 4 * 128; c = np.clip(uv % 1.0001, 0, 1); at = [y + (1 - c[:, 1]) * 127, x + c[:, 0] * 127]; th = .5 * np.arctan2(map_coordinates(flow[..., 1], at, order=1), map_coordinates(flow[..., 0], at, order=1)); p = P[V]; a, b = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]; ua, ub = uv[X][:, 1] - uv[X][:, 0], uv[X][:, 2] - uv[X][:, 0]; T = np.zeros((len(uv), 3)); det = ua[:, 0] * ub[:, 1] - ua[:, 1] * ub[:, 0]; sg = np.sign(det)[:, None]
    du, dv = (a * ub[:, 1:] - b * ua[:, 1:]) * sg, (b * ua[:, :1] - a * ub[:, :1]) * sg
    for q in range(3):
        t = du * np.cos(th[X[:, q]])[:, None] + dv * np.sin(th[X[:, q]])[:, None]; t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-12); t *= np.where(t[:, 1:2] > 0, -1, 1); np.add.at(T, X[:, q], t)
    return T / np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)


def main(out):
    os.makedirs(out, exist_ok=True); b = Bag(); means = pictures(out)
    keep = (REGION[QUADS] <= NECK).all(1); keep &= UV[QUV].mean(1)[:, 0] > .2; Q, U = QUADS[keep], QUV[keep]
    parts = dict(eyes="eyes_high-poly", brows="eyebrows_eyebrow001", lashes="eyelashes_eyelashes01"); prox = {k: read(f"proxies/{v}.pack") for k, v in parts.items()}; prox.update({f"hair{i}": read(f"proxies/{n}.pack") for i, (_, n) in enumerate(HAIR)}); prox.update({f"brow{k}": read(f"proxies/eyebrows_eyebrow{k + 1:03d}.pack") for k in range(12)}); del prox["brows"]; flow = hair_pictures(out, prox)
    ctrl = np.unique(np.concatenate([Q.ravel()] + [a["refs"] for _, a in prox.values()])); where = np.full(len(REST), -1); where[ctrl] = np.arange(len(ctrl)); shapes, ks, marks = [], [], []
    for f in FACES:
        g = {k: v for k, v in f.items() if k not in ("brow", "texture")}; P = human(muscle=.6, weight=.45, **g); expression(P, f, (("mouth-corner-puller", .22), ("mouth-elevation", .05))); hd = P[REGION == HEAD]; size = .224 + .010 * (1 - f["female"]); chin = P[Q[(REGION[Q] == HEAD).all(1)]].reshape(-1, 3); s = size / ((hd[:, 1].max() - chin[(chin[:, 2] > .9)][:, 1].min()) * .1)
        eye = proxy("eyes_high-poly", P); at = np.array([0, eye[:, 1].mean(), eye[:, 2].mean()]); G = lambda A: metres(A - at) * s; row = [G(P)]
        for ex in ((("eye-left-closure", 1.0), ("eye-right-closure", 1.0)), (("mouth-corner-puller", .75), ("mouth-elevation", .35), ("eye-left-slit", .25), ("eye-right-slit", .25))): R = expression(P.copy(), f, ex); row.append(metres(R - P) * s)
        shapes.append([r[ctrl] for r in row]); marks.append([*G(joint(P, "neck01____head")).round(4).tolist(), *G(joint(P, "head____head")).round(4).tolist()]); ks.append({n: [round(float(abs(P[i][q] - P[j][q]) / d * s), 5) for q, (i, j, d) in enumerate(m.get("scale") or [])] or [round(float(s), 5)] * 3 for n, (m, _) in prox.items()})
    mean = np.mean([s[0] for s in shapes], 0); b.put("face", mean, "h", 3, 1e-4)
    for i, (p, bl, sm) in enumerate(shapes): b.put(f"face{i}", p - np.round(mean, 4), "h", 3, 1e-4)
    for n, k in (("blink", 1), ("smile", 2)):
        d = np.mean([s[k] for s in shapes], 0); on = np.flatnonzero(np.linalg.norm(d, axis=1) > 5e-5); b.put(n + ".at", on); b.put(n, d[on], "h", 3, 1e-5)
    W = np.zeros((len(ctrl), 3)); up = {n: i for i, n in enumerate(b_["name"] for b_ in BONES)}
    def group(i):
        while i is not None:
            n = BONES[i]["name"]
            if n == "head": return 2
            if n.startswith("neck"): return 1
            i = up.get(BONES[i]["parent"]) if BONES[i]["parent"] else None
        return 0
    for i in range(len(BONES)): W[:, group(i)] += WEIGHTS[ctrl, i]
    W[W.sum(1) < .5] = [0, 0, 1]; W /= W.sum(1, keepdims=True); b.put("bones", np.clip(W[:, 1:] * 255, 0, 255), "b", 2)
    corner = np.stack([where[Q], U], -1).reshape(-1, 2); u, inv = np.unique(corner, axis=0, return_inverse=True); inv = inv.reshape(-1, 4); T = np.concatenate([inv[:, [0, 1, 2]], inv[:, [0, 2, 3]]]); info = {}
    ct = np.concatenate([where[Q][:, [0, 1, 2]], where[Q][:, [0, 2, 3]]]); import wear; ao = cars.shade(mean.astype(np.float32), wear.normals(mean, ct).astype(np.float32), mean[ct].astype(np.float32), 160, .12)
    info["skin"] = b.mesh("skin", T, ("c", u[:, 0], "h", 1, 1), ("uv", atlas_uv(UV[u[:, 1]]), "h", 2, 1e-4), ("ao", np.clip(ao[u[:, 0]], 0, 1) * 63, "b", 1, 1))
    at = mean[u[:, 0]]; face = (np.abs(at[:, 0]) > .022) & (np.abs(at[:, 0]) < .055) & (at[:, 1] > -.055) & (at[:, 1] < -.022) & (at[:, 2] < .02) | (np.abs(at[:, 0]) < .045) & (at[:, 1] > .03) & (at[:, 1] < .06) & (at[:, 2] < .02); w = atlas_uv(UV[u[:, 1]])[face]; means = [[round(float(np.median(m[((1 - w[:, 1]) * (SIZE[1] - 1)).astype(int), (w[:, 0] * (SIZE[0] - 1)).astype(int), q])), 4) for q in range(3)] for m in means]; print("skin means", face.sum(), means)
    for n, (m, a) in prox.items():
        V, X = polys(a); uv = a["uvs"].reshape(-1, 2).copy(); R = a["refs"].reshape(-1, 3)
        if n == "eyes":  # one picture for both eyes, without the clear shell in front (the shine is done by the material)
            ce = uv[X].mean(1); ok = ~((ce[:, 0] > .84) & (ce[:, 1] < .16)); V, X, ce = V[ok], X[ok], ce[ok]; right = ce[:, 0] + ce[:, 1] > 1.03; pair = {}; nv = []; Y = np.zeros_like(X)
            for t in range(len(X)):
                for q in range(3):
                    key = (X[t, q], bool(right[t])); Y[t, q] = pair.setdefault(key, len(pair))
            keys = list(pair); uv = np.array([(uv[k] - ((.7055, .7015) if r else (.2925, .2900))) / .584 + .5 for k, r in keys]); X = Y
        if n == "lashes" or n.startswith("brow"): k = 12 if n == "lashes" else int(n[4:]); uv = np.stack([(uv[:, 0] + k % 4) / 4, 1 - (k // 4 + 1 - uv[:, 1]) / 4], 1)
        cr = np.stack([V, X], -1).reshape(-1, 2); w, iv = np.unique(cr, axis=0, return_inverse=True); more = []
        if n.startswith("hair"): pts = (mean[where[R]] * a["weights"].reshape(-1, 3)[..., None]).sum(1) + metres(a["offsets"].reshape(-1, 3)) * np.mean([k[n] for k in ks], 0); more = [("t", strands(pts, V, uv, X, flow, int(n[4:]))[w[:, 1]], "h", 3, .02)]
        info[n] = b.mesh(n, iv.reshape(-1, 3), *more, ("r", where[R[w[:, 0]]], "h", 3, 1), ("w", a["weights"].reshape(-1, 3)[w[:, 0]], "h", 3, 2.5e-4), ("o", metres(a["offsets"].reshape(-1, 3))[w[:, 0]], "h", 3, 1e-5), ("uv", uv[w[:, 1]], "h", 2, 1e-4))
    ht = np.array([[c0 for c0 in t] for t in np.concatenate([where[Q][:, [0, 1, 2]], where[Q][:, [0, 2, 3]]])]); tag = REGION[ctrl]; sm = scalp(mean, ht); b.put("scalp", np.clip(sm * 255, 0, 255), "b")
    for n, (V, T3, R3, W3, O3, extra) in headwear(mean, ht).items(): info[n] = b.mesh(n, T3, ("r", R3, "h", 3, 1), ("w", W3, "h", 3, 2.5e-4), ("o", O3, "h", 3, 1e-5), ("uv", extra, "h", 2, 2.5e-4))
    size = b.save(f"{out}/heads.bin", hair=[n for n, _ in HAIR], skins=means, faces=[dict(tone=f["texture"] == "m", brow=int(f["brow"]) - 1, neck=m[:3], head=m[3:], k={n: v for n, v in k.items() if not n.startswith("brow") or n == f"brow{int(f['brow']) - 1}"}) for f, m, k in zip(FACES, marks, ks)]); print("heads.bin", size, len(ctrl), "points", info)


if __name__ == "__main__": main(sys.argv[1])
