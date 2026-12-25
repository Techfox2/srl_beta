"""What stands around a circuit, packed small: ground heights, a map of what covers the ground, buildings, single trees.

python place.py [circuits] writes src/client/assets/places/*.bin, which src/client/gfx/real.ts reads, and a picture of each to out/place."""
import json, os, pickle, struct, sys, time, zlib
import numpy as np, shapely
from shapely import wkb
from shapely.geometry import Polygon, MultiPolygon, box
from shapely.strtree import STRtree
from scipy.ndimage import gaussian_filter, percentile_filter, label, binary_dilation, map_coordinates
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw
import terr
from conf import C, K, P as PC
from lines import HERE, local
from overture import AREAS, bounds
OUT = f"{HERE}/../../src/client/assets/places"
GRASS, WOOD, TOWN, SAND, FIELD, PAVED, ROCK, WATER = 0, 1, 2, 3, 4, 5, 6, 8
def polys(g):
    if g is None or g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    if g.geom_type in ("MultiPolygon", "GeometryCollection"): return [q for x in g.geoms for q in polys(x)]
    return []
def hsh(v): v = (int(v) * 2654435761) & 0xffffffff; v ^= v >> 15; v = (v * 2246822519) & 0xffffffff; return ((v ^ (v >> 13)) & 0xffff) / 65536
def planes(v, signed=True):
    """16-bit numbers as differences, low bytes first, then high bytes."""
    v = np.asarray(v, np.int64).ravel()
    if signed: v = np.where(v >= 0, v * 2, -v * 2 - 1)
    assert v.size == 0 or v.max() < 65536, v.max(); return (v & 255).astype(np.uint8).tobytes() + (v >> 8).astype(np.uint8).tobytes()
def grid(h):
    """Heights in decimetres: each row against the one above, then against its neighbour."""
    a = np.round(h * 10).astype(np.int64); d = a.copy(); d[1:] -= a[:-1]; e = d.copy(); e[:, 1:] -= d[:, :-1]; return planes(e)
def build(a, log=print):
    t0 = time.time(); R = pickle.load(open(f"{HERE}/cache/raw/{a}.pkl", "rb")); rows = R["rows"]; S = json.load(open(f"{HERE}/out/spec/{a}.json")); q = PC.get(a, {}); street = C[a]["kind"] == "street"; to, back = local(S["lon"], S["lat"]); y0 = S["y0"]; b = bounds(a); TR = [json.load(open(f"{HERE}/out/spec/{k}.walls.json")) for k in AREAS[a]]
    proj = lambda g: shapely.transform(g, lambda c: np.c_[to(c[:, 0], c[:, 1])]) if g is not None else None
    geo = lambda r: proj(wkb.loads(r["geometry"]) if isinstance(r["geometry"], (bytes, bytearray)) else r["geometry"])
    px, py, pz = (np.concatenate([np.array(t[c]) for t in TR]) for c in "xyz"); PT = np.c_[px, pz]; tree = cKDTree(PT)
    # --- the ground
    PAD, fine, cell = q.get("pad", 640), 10.0, 40; x0, z0 = b[0] - PAD, b[1] - PAD; nx, nz = int(np.ceil((b[2] - b[0] + 2 * PAD) / cell)) + 1, int(np.ceil((b[3] - b[1] + 2 * PAD) / cell)) + 1
    gx, gz = np.meshgrid(x0 + np.arange((nx - 1) * 4 + 1) * fine, z0 + np.arange((nz - 1) * 4 + 1) * fine); H = terr.heights(*back(gx, gz), 14); h = K[a]["h"]; city = street and not q.get("bare")
    dem = H.copy()
    if h.get("low") or city: H = percentile_filter(H, 30, 15); H = gaussian_filter(H, q.get("blur", 3.5))
    elif h.get("clip"): H = percentile_filter(H, 40, 13); H = gaussian_filter(H, 3)
    else: H = gaussian_filter(H, q.get("blur", 1.4))
    H = S["mean"] + (H - S["mean"]) * S["scale"] - y0
    if q.get("cap") is not None: H = np.minimum(H, q["cap"])
    res = py - map_coordinates(H, [(pz - z0) / fine, (px - x0) / fine], order=1, mode="nearest"); d, i = tree.query(np.c_[gx.ravel(), gz.ravel()], workers=2); w = np.exp(-(np.maximum(0, d - 15) / q.get("reach", 170)) ** 2)
    H = H + gaussian_filter((res[i] * w).reshape(H.shape), 1.5); near = d.reshape(H.shape); HN = gaussian_filter(H, 0.9)[::4, ::4]; ground = lambda x, z: map_coordinates(HN, [(np.asarray(z, float) - z0) / cell, (np.asarray(x, float) - x0) / cell], order=1, mode="nearest")
    FC, FP = 250, q.get("far", 5000); fx0, fz0 = b[0] - FP, b[1] - FP; fnx, fnz = int(np.ceil((b[2] - b[0] + 2 * FP) / FC)) + 1, int(np.ceil((b[3] - b[1] + 2 * FP) / FC)) + 1; ux, uz = np.meshgrid(fx0 + np.arange(fnx * 2) * FC / 2, fz0 + np.arange(fnz * 2) * FC / 2); F = terr.heights(*back(ux, uz), 12)
    if h.get("low"): F = percentile_filter(F, 25, 5)
    F = gaussian_filter(F, 0.7)[::2, ::2] - y0; sl = q.get("sea", 0.0) - y0
    if q.get("coast", 1): F = np.where(F < sl + 0.7, sl - 12, F)
    # --- what covers it
    rc = q.get("cell", 8 if street and max(b[2] - b[0], b[3] - b[1]) < 3600 else 16); rnx, rnz = int(np.ceil((b[2] - b[0] + 2 * PAD) / rc)), int(np.ceil((b[3] - b[1] + 2 * PAD) / rc)); im = Image.new("L", (rnx, rnz), TOWN if city else q.get("base", GRASS)); D = ImageDraw.Draw(im)
    def paint(g, v, img=None):
        for p in polys(g):
            f = lambda r: [((x - x0) / rc - 0.5, (z - z0) / rc - 0.5) for x, z in r.coords]
            if p.interiors and v is not None:
                m = Image.new("1", (rnx, rnz)); e = ImageDraw.Draw(m); e.polygon(f(p.exterior), fill=1); [e.polygon(f(r), fill=0) for r in p.interiors]; (img or im).paste(v, mask=m)
            else: (ImageDraw.Draw(img) if img else D).polygon(f(p.exterior), fill=v)
    lc = [r for r in rows["land_cover"]]; mz = max([(r["cartography"] or {}).get("max_zoom") or 0 for r in lc], default=0)
    for r in sorted((r for r in lc if ((r["cartography"] or {}).get("max_zoom") or 0) == mz), key=lambda r: -((r["cartography"] or {}).get("sort_key") or 0)):
        v = dict(forest=WOOD, mangrove=WOOD, urban=TOWN, barren=SAND if q.get("sandy") else FIELD, grass=GRASS, crop=FIELD, shrub=FIELD, wetland=GRASS).get(r["subtype"]); v is not None and paint(geo(r), v)
    LU = dict(residential=TOWN, commercial=TOWN, industrial=TOWN, retail=TOWN, education=TOWN, construction=SAND, park=GRASS, golf=GRASS, recreation=GRASS, agriculture=FIELD, horticulture=GRASS, managed=GRASS, pedestrian=PAVED, cemetery=GRASS)
    LC = dict(grass=GRASS, meadow=GRASS, farmland=FIELD, forest=WOOD, orchard=FIELD, plaza=PAVED, pedestrian=PAVED, pitch=GRASS, golf_course=GRASS, fairway=GRASS, bunker=SAND, vineyard=FIELD, track=None, raceway=None, railway=None, marina=None, playground=GRASS)
    lu = sorted(((geo(r), LC.get(r["class"], LU.get(r["subtype"]))) for r in rows["land_use"]), key=lambda r: -(r[0].area if r[0] is not None else 0))
    for g, v in lu: v is not None and paint(g, v)
    LA = dict(forest=WOOD, wood=WOOD, scrub=FIELD, heath=FIELD, grass=GRASS, grassland=GRASS, beach=SAND, sand=SAND, bare_rock=ROCK, scree=ROCK, dune=SAND, shrubbery=FIELD)
    for r in rows["land"]: v = LA.get(r["class"]); v is not None and paint(geo(r), v)
    for r in rows["infra"]:
        if r["class"] in ("pier", "quay", "breakwater"): paint(geo(r), PAVED)
    wat = Image.new("L", (rnx, rnz), 0); sea = Image.new("L", (rnx, rnz), 0)
    for r in rows["water"]:
        if r["class"] in ("swimming_pool", "fountain", "drain", "ditch", "stream") or r["subtype"] in ("human_made", "stream"): continue
        g = geo(r); paint(g, 1, wat)
        if r["subtype"] in ("ocean", "physical") or r["class"] in ("bay", "sea", "strait"): paint(g, 1, sea)
    for r in rows["infra"]:
        if r["class"] in ("pier", "quay", "breakwater"): paint(geo(r), 0, wat)
    A = np.array(im); wm = np.array(wat) > 0; sm = np.array(sea) > 0; cx, cz = np.meshgrid(x0 + (np.arange(rnx) + 0.5) * rc, z0 + (np.arange(rnz) + 0.5) * rc)
    # the road and its barriers are never in the water
    cor = []; tun = []
    for k, t in zip(AREAS[a], TR):
        n = t["n"]; X, Z, tx, tz, L, Rr = (np.array(t[c]) for c in ("x", "z", "tx", "tz", "L", "R")); s = np.arange(n) * t["ds"]; cov = [(u * S["f"] if k == a else u, v * S["f"] if k == a else v) for u, v in PC.get(k, {}).get("tunnel", [])]
        for i in range(0, n, 2):
            j = (i + 2) % n; g = 1.0; quad = Polygon([(X[i] + tz[i] * (L[i] + g), Z[i] - tx[i] * (L[i] + g)), (X[i] - tz[i] * (Rr[i] + g), Z[i] + tx[i] * (Rr[i] + g)), (X[j] - tz[j] * (Rr[j] + g), Z[j] + tx[j] * (Rr[j] + g)), (X[j] + tz[j] * (L[j] + g), Z[j] - tx[j] * (L[j] + g))]); quad = quad if quad.is_valid else quad.convex_hull; cor.append(quad.buffer(0.05))
            if any(u <= s[i] <= v for u, v in cov): tun.append((quad.buffer(0.05), i, t))
    road = shapely.union_all(cor); shapely.prepare(road); rm = Image.new("L", (rnx, rnz), 0); paint(road.buffer(5), 1, rm); wm &= ~(np.array(rm) > 0)
    lab, nl = label(wm, np.ones((3, 3))); levels = []; seas = set(); order = sorted(range(1, nl + 1), key=lambda i: -(lab == i).sum()) if nl < 400 else [i + 1 for i in np.argsort(-np.bincount(lab.ravel())[1:])[:60]]
    demw = map_coordinates(dem, [(cz - z0) / fine, (cx - x0) / fine], order=1, mode="nearest"); rd = tree.query(np.c_[cx.ravel(), cz.ravel()])[0].reshape(cx.shape)
    for i in order:
        m = lab == i; ar = m.sum() * rc * rc
        if ar < 900 or (ar < 6000 and rd[m].min() > 260): continue
        lv = q.get("sea", 0.0) if (m & sm).any() or q.get("allsea") else S["mean"] + (float(np.median(demw[m])) - S["mean"]) * S["scale"]
        if not (m & sm).any() and not q.get("allsea"):  # a lake beside the road lies below it
            e = int(np.argmin(np.where(m, rd, 1e9))); dd = rd.ravel()[e]; yy = py[tree.query([cx.ravel()[e], cz.ravel()[e]])[1]] + y0; lv = min(lv, yy - 1.2 - dd * 0.0) if dd < 60 else lv
        lv -= y0; c = next((c for c, v in enumerate(levels) if abs(v - lv) < 0.8), None)
        if c is None:
            if len(levels) >= 7: continue
            c = len(levels); levels.append(round(lv, 1))
        A[m] = WATER + c
        if (m & sm).any() or q.get("allsea"): seas.add(c)
    # --- buildings
    B = []; pre = q.get("h", (9, 4)); LOW = dict(house=6.5, detached=6.5, garage=3.2, garages=3.2, shed=3, hut=3, carport=3, terrace=8, bungalow=4.5, retail=7, supermarket=7, industrial=9, warehouse=10, church=17, cathedral=30, stadium=16, grandstand=13, hangar=11, school=10, kiosk=3.5, greenhouse=4, service=3.5, barn=8, farm=7)
    for n, r in enumerate(rows["building"]):
        if r["is_underground"] or r["class"] in ("roof", "carport") and not r["height"]: continue
        for g in polys(geo(r)):
            if g.area < 26: continue
            c = g.representative_point(); dist, near_i = tree.query([c.x, c.y]); hh = r["height"] or ((r["num_floors"] * 3.2 + 1.2) if r["num_floors"] else None)
            u = hsh(n * 7 + 3)
            if hh is None: base = LOW.get(r["class"]); hh = base * (0.85 + 0.3 * u) if base else pre[0] + pre[1] * (2 * u - 1) * (1 if g.area > 140 else 0.5) if g.area > 60 else 3.6 + 3 * u
            B.append([g, float(np.clip(hh, 2.6, 640)), r["class"] or r["subtype"] or "", dist, n])
    log(f"{a}: {len(B)} buildings read, {time.time() - t0:.0f}s"); keep = []
    # which of them can be seen from the road: rays through a map of roofs
    vc = 5.0; vx0, vz0 = b[0] - 2300, b[1] - 2300; vnx, vnz = int((b[2] - b[0] + 4600) / vc) + 1, int((b[3] - b[1] + 4600) / vc) + 1; ids = Image.new("I", (vnx, vnz), 0); dd = ImageDraw.Draw(ids)
    order = sorted(range(len(B)), key=lambda i: B[i][1])
    for i in order: dd.polygon([((x - vx0) / vc, (z - vz0) / vc) for x, z in B[i][0].exterior.coords], fill=i + 1)
    ids = np.array(ids); tops = np.array([0] + [x[1] for x in B]); hits = np.zeros(len(B) + 1)
    VP = [(t["x"][i], t["y"][i], t["z"][i]) for t in TR for i in range(0, t["n"], max(1, int(q.get("eyes", 45) / t["ds"])))]; ang = np.linspace(0, 2 * np.pi, 900, endpoint=False); rad = np.r_[np.arange(6, 400, 5), np.arange(400, 1200, 8), np.arange(1200, 2300, 14)]; ca, sa = np.cos(ang)[:, None], np.sin(ang)[:, None]
    for ex, ey, ez in VP:
        X, Z = ex + ca * rad, ez + sa * rad; ix, iz = ((X - vx0) / vc).astype(int), ((Z - vz0) / vc).astype(int); ok = (ix >= 0) & (iz >= 0) & (ix < vnx) & (iz < vnz); I = np.where(ok, ids[np.clip(iz, 0, vnz - 1), np.clip(ix, 0, vnx - 1)], 0); g = map_coordinates(HN, [(Z - z0) / cell, (X - x0) / cell], order=0, mode="nearest"); e = (g + tops[I] - ey - q.get("eye", 4.0)) / rad; before = np.maximum.accumulate(np.c_[np.full((len(ang), 1), -9.0), e[:, :-1]], axis=1); vis = (I > 0) & (e > before + 0.0015); np.add.at(hits, I[vis], np.minimum(1.0, 60 / np.broadcast_to(rad, I.shape)[vis]))
    score = hits[1:]; idx = np.argsort(-score); cap = q.get("verts", 12000 if street else 5000); used = 0; TREE = STRtree([t[0] for t in tun]) if tun else None; out = []
    for i in idx:
        g, hh, cl, dist, n = B[i]
        if score[i] <= 0 and dist > 45 and cl != "grandstand": continue
        tol = 0.5 if dist < 120 else 1.2 if dist < 400 else 3
        if cl == "sphere" or (g.area > 12000 and hh > 80 and 12.566 * g.area / g.length ** 2 > 0.97): c = g.centroid; r0 = np.sqrt(g.area / np.pi); out.append((np.array([[c.x, c.y], [c.x + r0, c.y]]), hh, 7, 0)); used += 2; continue
        body = [(p, 0) for p in polys(g.difference(road) if road.intersects(g) else g)]
        if TREE is not None:  # over a tunnel the building goes on, above the ceiling
            ov = [tun[j] for j in TREE.query(g)];
            if ov: piece = shapely.union_all([t[0] for t in ov]).intersection(g); lift = max(t[2]["y"][t[1]] for t in ov) + 7.0; body += [(p, lift) for p in polys(piece)]
        for p, lift in body:
            stand = cl == "grandstand" and p.area > 90 and not lift; p = p.simplify(0.9 if stand else tol)
            if not lift and road.intersects(p): p = max(polys(p.difference(road)) or [p], key=lambda q: q.area)  # a corner that was rounded off into the barrier
            if p.is_empty or p.geom_type != "Polygon" or p.area < 18 or not p.is_valid: continue
            p = shapely.geometry.polygon.orient(p, 1.0); v = np.array(p.exterior.coords)[:-1]
            if len(v) < 3 or len(v) > 200: continue
            wdt = p.area / max(1e-6, p.length)
            if wdt < 0.7: continue
            if used + len(v) > cap and not stand: continue
            if stand: out.append((v, n and rows["building"][n]["height"] or float(np.clip(3.5 + 1.1 * wdt, 6, q.get("stand", 24))), 8, 0)); used += len(v); continue
            st = 6 if cl in ("church", "cathedral", "chapel", "mosque", "temple") else 5 if cl in ("industrial", "warehouse", "hangar", "stadium", "grandstand", "supermarket", "retail", "garage", "garages", "barn", "service", "parking") else 4 if cl in ("office", "commercial", "bank", "government") else 3 if cl in ("hotel",) else 2 if cl in ("house", "detached", "terrace", "farm", "bungalow", "hut", "shed") else 1 if cl in ("apartments", "residential", "dormitory") else 0
            out.append((v, hh, st, lift)); used += len(v)
    # --- single trees of the towns
    T = [(p.x, p.y) for r in rows["land"] if r["class"] == "tree" for p in [geo(r)] if p.geom_type == "Point"]
    for r in rows["land"]:
        if r["class"] == "tree_row": g = geo(r); g.geom_type == "LineString" and T.extend((g.interpolate(s).x, g.interpolate(s).y) for s in np.arange(4, g.length, 9))
    T = np.array(T).reshape(-1, 2)
    if len(T): dt = tree.query(T)[0]; ok = (dt < 420) & ~shapely.contains_xy(road.buffer(2.0), T[:, 0], T[:, 1]); T, dt = T[ok], dt[ok]; T = T[np.argsort(dt)[:q.get("trees", 1400)]]; T = T[np.lexsort((T[:, 1], np.round(T[:, 0] / 30)))]
    # --- pack
    n = len(out); nv = np.array([len(v) for v, *_ in out], np.uint8); hd = np.array([round(h * 10) for _, h, *_ in out]); st = np.array([s for _, _, s, _ in out], np.uint8); lf = np.array([round(l * 10) for *_, l in out]); first = np.array([np.round(v[0] * 4) for v, *_ in out]).reshape(-1, 2).astype(int); rest = np.concatenate([np.diff(np.round(v * 4).astype(int), axis=0) for v, *_ in out]) if n else np.zeros((0, 2), int)
    data = grid(HN) + grid(F) + A.astype(np.uint8).tobytes() + nv.tobytes() + st.tobytes() + planes(hd, False) + planes(lf, False) + planes(np.diff(first[:, 0], prepend=0)) + planes(np.diff(first[:, 1], prepend=0)) + planes(rest[:, 0]) + planes(rest[:, 1]) + (planes(np.diff(np.round(T[:, 0] * 4).astype(int), prepend=0)) + planes(np.diff(np.round(T[:, 1] * 4).astype(int), prepend=0)) if len(T) else b"")
    head = dict(near=[cell, nx, nz, round(x0, 1), round(z0, 1)], far=[FC, fnx, fnz, round(fx0, 1), round(fz0, 1)], cover=[rc, rnx, rnz], water=levels, sea=min(seas) if seas else -1, buildings=[n, int(len(rest))], trees=len(T), tunnels={k: [[round(u * S["f"], 1), round(v * S["f"], 1)] for u, v in PC[k]["tunnel"]] for k in AREAS[a] if PC.get(k, {}).get("tunnel")})
    z = zlib.compressobj(9, zlib.DEFLATED, -15); pay = z.compress(data) + z.flush(); hb = json.dumps(head, separators=(",", ":")).encode(); os.makedirs(OUT, exist_ok=True); open(f"{OUT}/{a}.bin", "wb").write(b"SRLP" + struct.pack("<I", len(hb)) + hb + pay)
    # a picture to check it by
    pal = {0: (70, 92, 48), 1: (28, 58, 30), 2: (88, 88, 92), 3: (190, 170, 120), 4: (128, 120, 66), 5: (120, 120, 126), 6: (130, 120, 110)}; img = np.zeros((rnz, rnx, 3), np.uint8)
    for c in range(16): img[A == c] = pal.get(c, (40, 80, 130))
    gy, gxx = np.gradient(H); sh = np.clip(1 + (gxx * 0.06 - gy * 0.06), 0.6, 1.5); sh = map_coordinates(sh, [(cz - z0) / fine, (cx - x0) / fine], order=1, mode="nearest"); pic = Image.fromarray(np.clip(img * sh[..., None], 0, 255).astype(np.uint8)).resize((rnx * 1400 // max(rnx, rnz), rnz * 1400 // max(rnx, rnz))); f = pic.width / (rnx * rc); d2 = ImageDraw.Draw(pic); m = lambda p: ((p[0] - x0) * f, (p[1] - z0) * f)
    for v, hh, s2, l2 in out: len(v) > 2 and d2.polygon([m(p) for p in v], fill=(255, 120, 200) if l2 else (90, 160, 255) if s2 == 8 else tuple(int(min(255, 110 + hh * 2.2 * k)) for k in (1, 0.95, 0.85)), outline=(40, 40, 44))
    for p in T: x, z = m(p); d2.ellipse([x - 1.5, z - 1.5, x + 1.5, z + 1.5], fill=(60, 150, 60))
    for g in cor: d2.polygon([m(p) for p in g.exterior.coords], fill=(240, 80, 60))
    os.makedirs(f"{HERE}/out/place", exist_ok=True); pic.save(f"{HERE}/out/place/{a}.png"); log(f"{a}: {os.path.getsize(f'{OUT}/{a}.bin') / 1024:.0f} KB, near {nx}x{nz}, cover {rnx}x{rnz}, water at {levels}, {n} buildings with {used} corners (tallest {max([h for _, h, *_ in out], default=0):.0f} m), {len(T)} trees, ground {HN.min():.0f}..{HN.max():.0f}, {time.time() - t0:.0f}s")
if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(3) as ex:
        for a, fu in [(a, ex.submit(build, a, print)) for a in (sys.argv[1:] or AREAS)]:
            try: fu.result()
            except Exception as e: import traceback; print(a, "FAILED", type(e).__name__, str(e)[:300], flush=True); traceback.print_exception(e) if len(sys.argv) == 2 else None
