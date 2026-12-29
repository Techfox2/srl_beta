"""python cast.py <out dir> [name ...]: the people of the opening, in their own clothes. Needs MH, see human.py.

Unlike the drivers they are modelled, dressed and posed as one. Each gets a file with every part of them, a small skeleton (the one of suits.py)
and five things a face can do, and pictures of the skin and the clothes. gfx/cast.ts puts them on the stage.
"""
import os, sys, tempfile
import numpy as np
from PIL import Image
from human import *
from bag import Bag
from heads import HAIR, IMG, cars, expression, hair_pictures, strands
from poses import Rig, X, Y, Z, fingers, turn, unit
from suits import RIG, small
from wear import scalp

S = lambda **k: [({"h": "head", "c": "chin", "k": "cheek", "e": "eyes", "n": "nose", "m": "mouth", "b": "eyebrows", "f": "forehead", "a": "ears", "x": "neck"}[n[0]], n[2:].replace("_", "-"), v) for n, v in k.items()]
A = lambda a, s, c: dict(african=a, asian=s, caucasian=c)
HAIR_AT = {n: i for i, (n, _) in enumerate(HAIR)}
CAST = {
    "dad": dict(body=dict(female=0., **A(.05, .05, .9), age=.36, weight=.68, muscle=.55, height=.58, face=S(k_cheek_volume=.25, c_chin_width=.25, n_nose_volume=.2, b_eyebrows_angle=.4, e_eye_scale=.1, h_head_fat=.15)), skin="middleage_caucasian_male", wear=["outfit_male_casualsuit01", "shoes_shoes02"], hair="Side parting", brow=9, pose="sofa_dad"),
    "mum": dict(body=dict(female=1., **A(.1, .1, .8), age=.3, weight=.52, muscle=.45, height=.45, face=S(k_cheek_bones=.35, m_mouth_scale_horiz=.2, b_eyebrows_angle=.4, e_eye_scale=.2)), skin="middleage_caucasian_female", wear=["outfit_female_casualsuit01", "shoes_shoes04"], hair="Bob", brow=7, pose="sofa_mum"),
    "doctor": dict(body=dict(female=1., **A(0., .55, .45), age=.4, weight=.45, muscle=.5, height=.52, face=S(k_cheek_bones=.4, c_chin_width=-.1, b_eyebrows_angle=.3, m_mouth_upperlip_volume=.1)), skin="middleage_asian_female", wear=["outfit_toigo_female_suit", "shoes_shoes04"], hair="Bun", brow=6, pose="clipboard"),
    "gus": dict(body=dict(female=0., **A(.55, .05, .4), age=.55, weight=.62, muscle=.46, height=.5, face=S(k_cheek_volume=.4, n_nose_scale_horiz=.25, c_chin_width=.3, b_eyebrows_angle=.55, e_eye_scale=.15, a_ear_wing=.3)), skin="middleage_african_male", wear=["outfit_male_worksuit01", "shoes_shoes02"], hair=None, brow=11, pose="wall"),
    "voice": dict(body=dict(female=0., **A(0., .1, .9), age=.5, weight=.5, muscle=.5, height=.55, face=S(c_chin_prominent=.35, k_cheek_bones=.3, n_nose_scale_vert=.2, b_eyebrows_angle=.45, h_head_scale_vert=.2)), skin="middleage_caucasian_male", wear=["outfit_male_elegantsuit01", "shoes_shoes03"], hair="Swept back", brow=12, pose="desk"),
}
FACE = [("blink", (("eye-left-closure", 1.0), ("eye-right-closure", 1.0))), ("smile", (("mouth-corner-puller", .75), ("mouth-elevation", .35), ("eye-left-slit", .25), ("eye-right-slit", .25))), ("open", (("mouth-open", 1.0),)), ("round", (("mouth-pursing", .55), ("mouth-protusion", .5))), ("brows", (("eyebrows-left-up", .8), ("eyebrows-right-up", .8), ("eye-left-opened-up", .3), ("eye-right-opened-up", .3))), ("worry", (("eyebrows-left-inner-up", .9), ("eyebrows-right-inner-up", .9), ("eyebrows-left-down", .25), ("eyebrows-right-down", .25), ("mouth-depression", .45)))]


def posture(P, name):
    r = Rig(P); foot0 = P[REGION == FOOT][:, 1].min(); hip = joint(P, "upperleg01.L____head")
    def sit(high, back, apart=(8, 8), ahead=(0, 0)):
        r.shift = np.array([0, -(hip[1] - foot0) + high, 0]); r.t["root"] = rot(X, -back)
        for s, q, a, h in (("L", 1, apart[0], ahead[0]), ("R", -1, apart[1], ahead[1])): r.t[f"upperleg01.{s}"] = turn((X, -90 + back + 3), (Y, q * a)); r.t[f"lowerleg01.{s}"] = turn((X, 87 - h))
    def arm(s, to, way, palm, elbow, curl=(18, 22, 26, 30), wide=0, thumb=(10, 8, 0)):
        q = 1 if s == "L" else -1; r.t[f"clavicle.{s}"] = turn((Z, q * wide)); r.t.update(fingers(s, curl, thumb)); sh = r.now(f"upperarm01.{s}"); f = lambda v: np.array([v[0] * q, v[1], v[2]], float); way, palm = unit(f(way)), f(palm); palm = unit(palm - way * (palm @ way))
        r.limb(f"upperarm01.{s}", f"lowerarm01.{s}", f"wrist.{s}", sh + f(to), f(elbow)); r.hand(s, way, palm)
    if name == "sofa_dad":
        sit(4.35, 13, (14, 12), (6, -4)); r.t["spine03"] = rot(X, 10); r.t["neck01"] = rot(X, 6); arm("L", (.55, -3.55, 2.7), (-.25, -.28, 1), (0, -1, 0), (.8, -.4, -.6)); arm("R", (.35, -3.5, 2.75), (-.2, -.28, 1), (0, -1, 0), (.8, -.4, -.6), (22, 26, 30, 34))
    elif name == "sofa_mum":
        sit(4.3, 17, (3, 5), (2, 10)); r.t["spine03"] = rot(X, 8); r.t["neck01"] = rot(X, 7); arm("L", (-1.15, -2.35, 2.55), (-.75, .28, .75), (-.45, 0, -.9), (.7, -1, -.2), (46, 50, 54, 56)); arm("R", (-1.0, -2.45, 2.55), (-.75, .28, .75), (-.45, 0, -.9), (.7, -1, -.2), (46, 50, 54, 56))
    elif name == "desk":
        sit(4.6, 2, (9, 9), (4, 4)); r.t["spine03"] = rot(X, 6); arm("L", (-.6, -2.75, 3.1), (-.55, -.05, 1), (0, -1, 0), (.8, -.7, -.3)); arm("R", (-.5, -2.7, 3.2), (-.45, -.05, 1), (0, -1, 0), (.8, -.7, -.3))
    else:
        r.t["upperleg01.L"] = turn((Z, -4), (Y, 9)); r.t["upperleg01.R"] = turn((Z, 5), (Y, -6)); r.t["lowerleg01.L"] = turn((X, 5)); r.t["spine05"] = turn((Z, 1.5)); r.t["spine01"] = turn((Z, -1.5)); r.t["neck01"] = turn((X, 4))
        if name == "clipboard": r.t["neck01"] = turn((X, 12)); arm("L", (-.75, -2.55, 2.35), (-.80, .22, .60), (.25, .75, -.62), (.8, -1, -.3), (34, 38, 42, 46)); arm("R", (-.95, -2.55, 2.3), (-.62, .10, .78), (-.55, -.55, -.62), (.8, -1, -.3), (38, 44, 50, 54))
        elif name == "wall": arm("L", (.6, -3.55, 3.0), (-.35, -.12, 1), (0, -1, 0), (.9, -.7, -.5)); arm("R", (.5, -5.0, .9), (-.05, -1, .25), (-1, 0, -.2), (.6, 0, -1))
    return r


def cut(name, F, uvs, U, target, coarse=.5):
    """The skin's picture without the parts nobody sees. Islands keep their size on the face and shrink elsewhere. Returns the picture and the new places."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    im = IMG(name).convert("RGB"); W = im.width; e = np.concatenate([U[:, [0, 1]], U[:, [1, 2]]]); _, part = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(uvs), len(uvs))), False); used = np.unique(part[U]); out = np.zeros_like(uvs); boxes = []
    for p in used:
        i = np.flatnonzero((part == p)); q = uvs[i]; lo, hi = q.min(0), q.max(0); s = 1. if np.isin(part[U[F]], p).any() else coarse; m = 6; box = (max(0, int(lo[0] * W) - m), max(0, int((1 - hi[1]) * W) - m), min(W, int(hi[0] * W) + m + 1), min(W, int((1 - lo[1]) * W) + m + 1)); boxes.append((i, box, s))
    boxes.sort(key=lambda b: -(b[1][3] - b[1][1]) * b[2]); wide = target; x = y = row = 0; at = []
    for i, b, s in boxes:
        w, h = int(np.ceil((b[2] - b[0]) * s)), int(np.ceil((b[3] - b[1]) * s))
        if x + w > wide: x = 0; y += row; row = 0
        at.append((x, y, w, h)); x += w; row = max(row, h)
    H = (y + row + 3) // 4 * 4; sheet = Image.new("RGB", (wide, H), tuple(int(v) for v in np.asarray(im.resize((8, 8))).reshape(-1, 3).mean(0)))
    for (i, b, s), (x, y, w, h) in zip(boxes, at): sheet.paste(im.crop(b).resize((w, h), Image.LANCZOS), (x, y)); u = uvs[i]; out[i] = np.stack([(x + (u[:, 0] * W - b[0]) * w / (b[2] - b[0])) / wide, 1 - (y + ((1 - u[:, 1]) * W - b[1]) * h / (b[3] - b[1])) / H], 1)
    return sheet, out


def tailor(name, f, V, T, U, uv, waist):
    """The clothes' picture without anybody's marks on it, dyed for the part. V in metres, waist: where a skirt begins."""
    im = IMG(read(f"proxies/{f}.pack")[0]["material"]["diffuse"]).convert("RGB").resize((1024, 1024), Image.LANCZOS); a = np.asarray(im, float) / 255; hsv = np.asarray(im.convert("HSV"), float) / 255; lum = a @ [.3, .59, .11]
    dye = lambda c, l, lo=.55, hi=1.2: np.clip(np.array(c) * np.clip(l / max(np.median(l), 1e-3), lo, hi)[:, None], 0, 1)
    if name == "mum":
        hue = hsv[..., 0]; top = np.zeros(a.shape[:2], bool); top[:440] = True; top[580:880, 735:] = True; blue = top & (hsv[..., 1] > .35) & (hue > .5) & (hue < .75); rest = top & ~blue; l = lum.copy(); l[rest] = np.median(lum[blue]); a[top] = dye((.47, .20, .19), l[top], .85, 1.12)
    elif name == "gus":
        blue = (hsv[..., 2] > .2) & (hsv[..., 1] > .2); shirt = (hsv[..., 1] < .12) & (hsv[..., 2] > .7); a[blue] = dye((.115, .125, .15), lum[blue]); a[shirt] = (.50, .085, .06)
    elif name == "doctor":
        from PIL import ImageDraw; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
        m = Image.new("L", (1024, 1024)); d = ImageDraw.Draw(m); e = np.concatenate([U[:, [0, 1]], U[:, [1, 2]]]); _, part = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(uv), len(uv))), False); on = part[U[:, 0]]; high = np.bincount(on, V[T].mean(1)[:, 1]) / np.maximum(np.bincount(on), 1)
        for u, k_ in zip(U, on):
            if high[k_] < waist: d.polygon([(uv[k, 0] * 1024, (1 - uv[k, 1]) * 1024) for k in u], fill=255, outline=255)
        low = np.asarray(m) > 0; dark = (lum < .35) & (hsv[..., 1] < .2); a[dark & ~low] = np.array((.80, .81, .82)) * (1 + .5 * (lum[dark & ~low] - .19))[:, None]; a[dark & low] = (.085, .10, .14); pale = (lum > .8) & (hsv[..., 1] < .15) & ~low; a[pale] = np.array((.42, .57, .68)) * lum[pale][:, None]
    return Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255))


def normals(V, F):
    n = np.zeros_like(V); f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for q in range(3): np.add.at(n, F[:, q], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def jaw(parts, P):
    """The lower teeth and the tongue stay behind the lower lip when the mouth opens; in the source they stand still too much."""
    skin_, teeth, tongue = parts[0], parts[-2], parts[-1]; k = [n for n, _ in FACE].index("open"); R, D = skin_["R"], skin_["D"][k]; lip = (np.abs(R[:, 0]) < .008) & (REGION <= NECK) & (D[:, 1] < -.02); lip &= R[:, 1] > R[lip, 1].max() - .006; after = R[lip] + D[lip]
    for p in (teeth, tongue):
        d = p["D"][k]; low = d[:, 1] < -.010 if p is teeth else np.ones(len(d), bool); front = low & (np.abs(p["R"][:, 0]) < .008); top = p["R"][front, 1].max(); d[low] = [0, after[:, 1].max() + (.0012 if p is teeth else -.0035) - top, max(.012, after[:, 2].min() + (.006 if p is teeth else .013) - p["R"][front, 2].min())]
        if p is teeth: d[~low] = 0


def make(out, name, C, flow):
    P = human(ideal=.55, **C["body"]); race = C["body"]; expression(P, race, (("mouth-corner-puller", .12),)); r = posture(P, C["pose"]); t, shift = r.out(1); M = pose(P, t, shift); foot = skin(P, M)[REGION == FOOT][:, 1].min(); low = np.array([0, foot, 0])
    to = lambda V, W=None: metres(skin(V, M, W) - low); faces = [expression(P.copy(), race, e) for _, e in FACE]; eye = proxy("eyes_high-poly", P); mid = np.array([0, eye[:, 1].mean(), eye[:, 2].mean()]); rest = lambda V: metres(V - mid); b = Bag(); parts, gone = [], np.zeros(len(P), bool)
    for f in C["wear"]: gone[read(f"proxies/{f}.pack")[1]["deleteVerts"]] = True
    keep = (REGION[QUADS] < 255).all(1) & ~gone[QUADS].any(1); q, u = QUADS[keep], QUV[keep]; T, U = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.concatenate([u[:, [0, 1, 2]], u[:, [0, 2, 3]]]); headish = (REGION[T] <= NECK).all(1); sheet, uv = cut(f"skin_{C['skin']}.jpg", headish, UV, U, 1024); sheet.save(f"{out}/cast-{name}-skin.webp", quality=84, method=6); Q = to(P); allq = np.concatenate([QUADS[:, [0, 1, 2]], QUADS[:, [0, 2, 3]]])
    parts.append(dict(id="skin", V=Q, N=normals(Q, allq[(REGION[allq] < 255).all(1)]), R=rest(P), T=T, U=U, uv=uv, W=WEIGHTS, D=[to(f) - Q for f in faces]))
    def add(id_, f, moves=True, fix=None):
        m, a = read(f"proxies/{f}.pack"); V0 = proxy(f, P); R = a["refs"].reshape(-1, 3); w = a["weights"].reshape(-1, 3); W = (WEIGHTS[R] * w[..., None]).sum(1); W /= np.maximum(W.sum(1, keepdims=True), 1e-9); X_, U_ = polys(a); uv_ = a["uvs"].reshape(-1, 2).astype(float); V = to(V0, W)
        if fix: X_, U_, uv_ = fix(X_, U_, uv_)
        parts.append(dict(id=id_, V=V, N=normals(V, X_), R=rest(V0), T=X_, U=U_, uv=uv_, W=W, D=[to(proxy(f, g), W) - V for g in faces] if moves else []))
    def oneeye(X_, U_, uv_):
        """One picture for both eyes, without the clear shell in front."""
        ce = uv_[U_].mean(1); ok = ~((ce[:, 0] > .84) & (ce[:, 1] < .16)); X_, U_, ce = X_[ok], U_[ok], ce[ok]; right = ce[:, 0] + ce[:, 1] > 1.03; pair, W_ = {}, np.zeros_like(U_)
        for t_ in range(len(U_)):
            for k in range(3): W_[t_, k] = pair.setdefault((U_[t_, k], bool(right[t_])), len(pair))
        return X_, W_, np.array([(uv_[k] - ((.7055, .7015) if s else (.2925, .2900))) / .584 + .5 for k, s in pair])
    grid = lambda k: (lambda X_, U_, uv_: (X_, U_, np.stack([(uv_[:, 0] + k % 4) / 4, 1 - (k // 4 + 1 - uv_[:, 1]) / 4], 1)))
    add("eyes", "eyes_high-poly", fix=oneeye); add("brow", f"eyebrows_eyebrow{C['brow']:03d}", fix=grid(C["brow"] - 1)); add("lashes", "eyelashes_eyelashes01", fix=grid(12)); add("teeth", "teeth_teeth_base"); add("tongue", "tongue_tongue01"); jaw(parts, P)
    for i, f in enumerate(C["wear"]): add("cloth" if not i else "shoes", f, False)
    if C["hair"]: add("hair", HAIR[HAIR_AT[C["hair"]]][1], False)
    garment = next((p["V"], p["T"], p["U"], p["uv"]) for p in parts if p["id"] == "cloth")
    # Everybody throws shade on everybody else.
    occ = np.concatenate([p["V"][p["T"]] for p in parts if p["id"] not in ("brow", "lashes", "teeth", "tongue", "hair")]).astype(np.float32); info = {}
    for p in parts:
        cr = np.stack([p["T"], p["U"]], -1).reshape(-1, 2); w, iv = np.unique(cr, axis=0, return_inverse=True); v = w[:, 0]; N = p["N"][v]; N[np.linalg.norm(N, axis=1) < 1e-6] = [0, 1, 0]; o = N / np.abs(N).sum(1, keepdims=True); neg = o[:, 2] < 0; xy = o[:, :2].copy(); xy[neg] = (1 - np.abs(o[neg][:, [1, 0]])) * np.where(o[neg][:, :2] >= 0, 1, -1); near = np.zeros(len(v)) + 1
        if p["id"] in ("skin", "cloth", "shoes", "eyes"): near = np.clip(cars.shade(p["V"][v].astype(np.float32), N.astype(np.float32), occ, 96, .45), 0, 1)
        bi, bw = small(p["W"][v]); face = p["id"] in ("skin", "eyes", "brow", "lashes", "teeth", "tongue", "hair"); more = [("r", np.clip(p["R"][v], -.6, .6), "h", 3, 2e-4)] if face else []
        if p["id"] == "hair": more.append(("t", strands(p["V"], p["T"], p["uv"], p["U"], flow, HAIR_AT[C["hair"]])[w[:, 1]], "h", 3, .02)); more.append(("rim", rim(p)[v] * 255, "b", 1, 1))
        if p["id"] == "skin": more.append(("k", np.clip(scalp(p["R"], p["T"][(REGION[p["T"]] <= NECK).all(1)]), 0, 1)[v] * 255, "b", 1, 1))
        info[p["id"]] = b.mesh(p["id"], iv.reshape(-1, 3), ("p", p["V"][v], "h", 3, 1e-4), ("n", xy, "h", 2, 4e-3), ("uv", p["uv"][w[:, 1]], "h", 2, 2e-4), ("ao", near * 63, "b", 1, 1), ("bi", bi, "b", 4, 1), ("bw", bw, "b", 4, 1), *more, *[(n, d[v], "h", 3, 2e-5) for (n, _), d in zip(FACE, p["D"]) if np.abs(d[np.unique(v)]).max() > 1e-4])
    go = lambda j: (M[BI[j]] @ np.r_[joint(P, f"{j}____head"), 1])[:3] - low; hips = (go("upperleg01.L") + go("upperleg01.R")) / 2; J = [metres(hips if j is None else go(j)).round(4).tolist() for _, j, _ in RIG]; size = b.save(f"{out}/cast-{name}.bin", joints=J, eyes=metres((M[BI["head"]] @ np.r_[mid, 1])[:3] - low).round(4).tolist(), hair=HAIR_AT[C["hair"]] if C["hair"] else -1)
    for i, f in enumerate(C["wear"]):
        m = read(f"proxies/{f}.pack")[0]["material"]; id_ = "cloth" if not i else "shoes"; px = 1024 if not i else 256; (tailor(name, f, *garment, go("spine05")[1] * .1 + .02) if not i else IMG(m["diffuse"]).convert("RGB").resize((px, px), Image.LANCZOS)).save(f"{out}/cast-{name}-{id_}.webp", quality=80, method=6)
        if m.get("normal") and not i: IMG(m["normal"]).convert("RGB").resize((1024, 1024), Image.LANCZOS).save(f"{out}/cast-{name}-{id_}n.webp", quality=72, method=6)
    print(name, size, info, sheet.size)


def rim(p):
    """0 along the open edge of the big cap, where the hairline frays."""
    from collections import Counter; e = Counter(tuple(sorted(x)) for t in p["T"] for x in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))); o = np.ones(len(p["V"])); from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components; E = np.array(list(e)); _, part = connected_components(coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), (len(o), len(o))), False); n = np.bincount(part)
    for (a, b), c in e.items():
        if c == 1 and n[part[a]] > len(o) * .2: o[a] = o[b] = 0
    return o


if __name__ == "__main__":
    out = os.path.abspath(sys.argv[1]); os.makedirs(out, exist_ok=True); prox = {f"hair{i}": read(f"proxies/{n}.pack") for i, (_, n) in enumerate(HAIR)}
    with tempfile.TemporaryDirectory() as t: flow = hair_pictures(t, prox)
    for n, k in (("teeth_teeth_base.png", 256), ("tongue_tongue01.jpg", 64)): IMG(n).convert("RGBA").convert("RGB").resize((k, k), Image.LANCZOS).save(f"{out}/cast-{n.split('_')[0]}.webp", quality=84)
    for n in sys.argv[2:] or CAST: make(out, n, CAST[n], flow)
