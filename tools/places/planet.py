"""Adds the pieces of a circuit to ways.json.gz, straight out of the planet file of OpenStreetMap on S3 and without downloading it.

python planet.py name=284560            a relation, as people on the map have put a circuit together
python planet.py 4711=w26411,w38168    single ways under a group number, for circuits nobody has put together

The file is sorted by kind and id, so every block can be found by asking a few others for their first id. A circuit costs a few hundred megabytes of reading."""
import bisect, gzip, json, re, struct, sys, threading, time, zlib
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
import osmium, requests
URL = "https://osm-pds.s3.amazonaws.com/planet-latest.osm.pbf"; HEAD = re.compile(rb"\x00\x00\x00.\x0a\x07OSMData", re.S); RANK = {"n": 0, "w": 1, "r": 2}; ENT = {"n": osmium.osm.NODE, "w": osmium.osm.WAY, "r": osmium.osm.RELATION}; _l = threading.local()
def ses():
    if not hasattr(_l, "s"): _l.s = requests.Session()
    return _l.s
def rng(a, b):
    for t in range(6):
        try:
            r = ses().get(URL, headers={"Range": f"bytes={a}-{b - 1}"}, timeout=120)
            if r.status_code == 206: return r.content
        except requests.RequestException: time.sleep(0.5 + t)
    raise IOError((a, b))
def varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1; r |= (c & 127) << s; s += 7
        if c < 128: return r, i
def blob_at(b, p):
    """Header at p in buffer b: returns (start of blob, its size)."""
    hl = struct.unpack(">I", b[p:p + 4])[0]; i, e, ds = p + 4, p + 4 + hl, 0
    while i < e:
        k, i = varint(b, i); v, i = varint(b, i)
        if k & 7 == 2: i += v
        elif k >> 3 == 3: ds = v
    return e, ds
def first(z):
    """Kind and first id of a block, from the start of its packed data."""
    raw = zlib.decompressobj().decompress(z); i, n = 0, len(raw)
    while i < n:
        k, i = varint(raw, i); w, f = k & 7, k >> 3; l, i = varint(raw, i)
        if w == 0: continue
        if f == 2:
            j = i
            while j < n:
                k2, j = varint(raw, j); f2 = k2 >> 3; l2, j = varint(raw, j)
                if f2 == 2: _, j = varint(raw, j); _, j = varint(raw, j); d, _ = varint(raw, j); return "n", (d >> 1) ^ -(d & 1)
                if f2 in (3, 4): _, j = varint(raw, j); d, _ = varint(raw, j); return "w" if f2 == 3 else "r", d
                return "?", 0
        i += l
    return "?", 0
class Planet:
    def __init__(s):
        s.n = int(ses().head(URL, timeout=60).headers["Content-Length"]); b = rng(0, 200000); i = b.find(b"\x0a\x09OSMHeader") - 4; p, d = blob_at(b, i); s.header = b[i:p + d]; s.read = 0; s.marks = {}
    def probe(s, off):
        """First block that starts at or after off: (start, kind, first id)."""
        span = 700_000; b = b""; at = off
        while True:
            b += rng(at, min(s.n, at + span)); at += span; s.read += span; m = HEAD.search(b)
            if not m: continue
            q, d = blob_at(b, m.start())
            while len(b) < q + d: b += rng(at, min(s.n, at + span)); at += span; s.read += span
            blob = b[q:q + d]; j = 0
            while j < 40:
                k, j2 = varint(blob, j); v, j3 = varint(blob, j2)
                if k & 7 == 0: j = j3; continue
                if k >> 3 == 3: return (off + m.start(), *first(blob[j3:j3 + v]))
                j = j3 + v
            return off + m.start(), "?", 0
    def blocks(s, a, b):
        """Whole blocks from offset a up to offset b."""
        d = rng(a, min(s.n, b + 400)); s.read += b - a; m = HEAD.search(d)
        if not m: return b""
        o = q = m.start()
        while a + q < b and q + 4 < len(d):
            p, z = blob_at(d, q)
            if p + z > len(d): d += rng(a + len(d), min(s.n, a + p + z))
            q = p + z
        return d[o:q]
    def get(s, kind, ids, threads=16):
        """{id: object} for a set of ids: nodes as (lon, lat), ways as (tags, nodes), relations as (tags, members)."""
        t = time.time(); ids = sorted(set(ids)); out = {}; me = RANK[kind]; lock = threading.Lock(); LAST = 1 << 62; lo, hi = dict(n=(0, 0.68), w=(0.65, 0.996), r=(0.97, 1))[kind]; lo, hi = int(lo * s.n), int(hi * s.n)
        def parse(d, want):
            for o in osmium.FileProcessor(osmium.io.FileBuffer(s.header + d, "pbf"), ENT[kind]).with_filter(osmium.filter.IdFilter(want)):
                v = (o.location.lon, o.location.lat) if kind == "n" else (dict(o.tags), [x.ref for x in o.nodes]) if kind == "w" else (dict(o.tags), [[m.type, m.ref, m.role] for m in o.members])
                with lock: out[o.id] = v
        def split(a, ra, b, rb, want):
            """What is wanted lies between block a and offset b; ra and rb are the kinds and ids there."""
            if b - a < 5_000_000 or (b - a < 24_000_000 and len(want) > 12): parse(s.blocks(a, b), want); return []
            x = want[len(want) // 2]; ia = ra[1] if ra and ra[0] == me else None; ib = rb[1] if rb and rb[0] == me else None; u = (x - ia) / (ib - ia) if ia is not None and ib is not None and ib > ia else 0.5
            g = int(a + (b - a) * min(0.97, max(0.03, u))) - 1_200_000; o, k, f = s.probe(max(a + 200, min(g, b - 2_500_000)))
            if o >= b or k == "?": parse(s.blocks(a, b), want); return []
            s.marks[o] = r = (RANK[k], f); c = bisect.bisect_left(want, f) if r[0] == me else (len(want) if r[0] > me else 0); return [q for q in ((a, ra, o, r, want[:c]), (o, r, b, rb, want[c:])) if q[4]]
        pts = [(lo, (me, 0) if kind == "n" else None)] + [(o, r) for o, r in sorted(s.marks.items()) if lo < o < hi] + [(hi, (me + 1, 0))]; ex = ThreadPoolExecutor(threads); jobs = set(); at = lambda r: 0 if not r or r[0] < me else r[1] if r[0] == me else LAST
        for (a, ra), (b, rb) in zip(pts, pts[1:]):
            w = ids[bisect.bisect_left(ids, at(ra)):bisect.bisect_left(ids, at(rb))]
            if w: jobs.add(ex.submit(split, a, ra, b, rb, w))
        while jobs:
            done, jobs = wait(jobs, return_when=FIRST_COMPLETED)
            for j in done: jobs |= {ex.submit(split, *q) for q in j.result()}
        ex.shutdown(); print(f"{kind}: {len(out)} of {len(ids)}, {s.read / 1e6:.0f} MB read, {time.time() - t:.0f} s", flush=True); return out
if __name__ == "__main__":
    from pathlib import Path
    f = Path(__file__).with_name("ways.json.gz"); D = json.load(gzip.open(f, "rt")); P = Planet(); keep = ("oneway", "junction", "service", "raceway", "name", "highway"); want = set(); jobs = [a.split("=", 1) for a in sys.argv[1:]]
    if not jobs: raise SystemExit(__doc__)
    rel = P.get("r", {int(v) for _, v in jobs if v.isdigit()}) if any(v.isdigit() for _, v in jobs) else {}
    for k, v in jobs:
        if v.isdigit(): t, m = rel[int(v)]; D["relations"][k] = [{q: x for q, x in t.items() if q in ("name", "type")}, m]; want |= {i for ty, i, _ in m if ty == "w"}
        else: D["groups"][str(int(k))] = q = [int(x.lstrip("w")) for x in v.split(",")]; want |= set(q)
    W = P.get("w", {i for i in want if str(i) not in D["ways"]}); N = P.get("n", {n for _, ns in W.values() for n in ns if str(n) not in D["nodes"]})
    D["ways"].update({str(i): [{q: x for q, x in t.items() if q in keep}, ns] for i, (t, ns) in W.items()}); D["nodes"].update({str(i): [round(a, 7), round(b, 7)] for i, (a, b) in N.items()})
    with open(f, "wb") as o, gzip.GzipFile(filename="", mode="wb", fileobj=o, mtime=0, compresslevel=9) as z: z.write(json.dumps(D, ensure_ascii=False, separators=(",", ":")).encode())
    print(f"{len(D['ways'])} ways, {len(D['nodes'])} nodes. Now describe the circuit in conf.py.")
