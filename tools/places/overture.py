"""What stands around each circuit, from the open Overture map: reads single tiles out of its files on S3 by range requests.

python overture.py [circuits] keeps the raw objects in cache/raw. REL is the release; each one stays online for about two months, so a new one may be needed."""
import io, json, os, pickle, re, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
import requests, pyarrow.compute as pc, pyarrow.parquet as pq
from conf import C, K
from lines import local
REL = "2026-12-16.0"; BASE = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/"; HERE = os.path.dirname(os.path.abspath(__file__)); CA = f"{HERE}/cache"; os.makedirs(f"{CA}/raw", exist_ok=True)
_l = threading.local()
def ses():
    if not hasattr(_l, "s"): _l.s = requests.Session()
    return _l.s
def keys(t):
    out, tok = [], None
    while True:
        r = ses().get(BASE, params={"list-type": 2, "prefix": f"release/{REL}/theme={t}/", **({"continuation-token": tok} if tok else {})}, timeout=60).text
        out += [(k, int(s)) for k, s in re.findall(r"<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>", r)]; m = re.search(r"<NextContinuationToken>([^<]+)<", r)
        if not m: return out
        tok = m.group(1)
class Remote(io.RawIOBase):
    def __init__(s, key, size): s.u, s.size, s.p, s.tail = BASE + key, size, 0, None
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.p
    def seek(s, o, w=0): s.p = o if w == 0 else s.p + o if w == 1 else s.size + o; return s.p
    def read(s, n=-1):
        if n < 0: n = s.size - s.p
        if n == 0: return b""
        T = 1 << 22
        if s.p >= s.size - T:
            if s.tail is None: s.tail = s._get(max(0, s.size - T), s.size)
            o = s.p - max(0, s.size - T); d = s.tail[o:o + n]
        else: d = s._get(s.p, min(s.size, s.p + n))
        s.p += len(d); return d
    def readinto(s, b): d = s.read(len(b)); b[:len(d)] = d; return len(d)
    def _get(s, a, b):
        for t in range(5):
            try:
                r = ses().get(s.u, headers={"Range": f"bytes={a}-{b-1}"}, timeout=120)
                if r.status_code in (200, 206) and len(r.content) == b - a: return r.content
            except requests.RequestException: pass
        raise IOError(s.u)
def index(t):
    f = f"{CA}/{t.replace('/', '_').replace('=', '-')}.json"
    if os.path.exists(f): return json.load(open(f))
    def one(ks):
        k, size = ks; m = pq.ParquetFile(Remote(k, size)).metadata; sc = [m.row_group(0).column(i).path_in_schema for i in range(m.num_columns)]; ix = {n: sc.index("bbox." + n) for n in ("xmin", "xmax", "ymin", "ymax")}; g = []
        for r in range(m.num_row_groups):
            st = {n: m.row_group(r).column(i).statistics for n, i in ix.items()}; g.append([st["xmin"].min, st["xmax"].max, st["ymin"].min, st["ymax"].max])
        return [k, size, g]
    with ThreadPoolExecutor(16) as e: out = list(e.map(one, keys(t)))
    json.dump(out, open(f, "w")); return out
def get(t, box, cols, f=None):
    """Rows whose box touches (x0, y0, x1, y1)."""
    x0, y0, x1, y1 = box; jobs = [(k, s, i) for k, s, g in index(t) for i, (a, b, c, d) in enumerate(g) if a <= x1 and b >= x0 and c <= y1 and d >= y0]
    def one(j):
        k, s, i = j; q = pq.ParquetFile(Remote(k, s)); tb = q.read_row_group(i, columns=["bbox", *cols]); bb = tb.column("bbox").combine_chunks()
        g = lambda n: pc.struct_field(bb, n); m = pc.and_(pc.and_(pc.less_equal(g("xmin"), x1), pc.greater_equal(g("xmax"), x0)), pc.and_(pc.less_equal(g("ymin"), y1), pc.greater_equal(g("ymax"), y0)))
        return tb.filter(m).to_pylist()
    with ThreadPoolExecutor(8) as e: rows = [r for x in e.map(one, jobs) for r in x]
    return rows if f is None else [r for r in rows if f(r)]
AREAS = {}
for k in K: AREAS.setdefault(K[k].get("share", k), []).append(k)
def bounds(a):
    b = [1e9, 1e9, -1e9, -1e9]
    for k in AREAS[a]: w = json.load(open(f"{HERE}/out/spec/{k}.walls.json")); b = [min(b[0], min(w["x"])), min(b[1], min(w["z"])), max(b[2], max(w["x"])), max(b[3], max(w["z"]))]
    return b
def fetch(a):
    f = f"{HERE}/cache/raw/{a}.pkl"
    if os.path.exists(f): return
    t0 = time.time(); s = json.load(open(f"{HERE}/out/spec/{a}.json")); to, back = local(s["lon"], s["lat"]); b = bounds(a); street = C[a]["kind"] == "street"
    def box(p): q, r = back(b[0] - p, b[3] + p), back(b[2] + p, b[1] - p); return (q[0], q[1], r[0], r[1])
    far = 2300 if street else 700; near = box(800); out = {}
    big = lambda r: True if not street else (r["bbox"]["xmin"] < near[2] and r["bbox"]["xmax"] > near[0] and r["bbox"]["ymin"] < near[3] and r["bbox"]["ymax"] > near[1]) or (r["height"] or (r["num_floors"] or 0) * 3.3) > 45
    out["building"] = get("buildings/type=building", box(far), ["geometry", "height", "num_floors", "class", "subtype", "roof_shape", "min_height", "is_underground"], big)
    for t in ("water", "land", "land_use", "land_cover"): out[t] = get(f"base/type={t}", box(1200), ["geometry", "subtype", "class"] + (["cartography"] if t == "land_cover" else []))
    out["infra"] = get("base/type=infrastructure", box(500), ["geometry", "subtype", "class"], lambda r: r["class"] in ("pier", "bridge", "quay", "breakwater", "wall", "tower", "ferris_wheel"))
    pickle.dump(dict(rows=out, lon=s["lon"], lat=s["lat"], y0=s["y0"], bounds=b), open(f, "wb")); print(a, {k: len(v) for k, v in out.items()}, f"{time.time() - t0:.0f}s", flush=True)
if __name__ == "__main__":
    for t in ("buildings/type=building", "base/type=water", "base/type=land", "base/type=land_use", "base/type=land_cover", "base/type=infrastructure"): index(t)
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(4) as ex:
        for a, fu in [(a, ex.submit(fetch, a)) for a in (sys.argv[1:] or AREAS)]:
            try: fu.result()
            except Exception as e: print(a, "FAILED", type(e).__name__, str(e)[:200], flush=True)
