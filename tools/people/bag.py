"""A small file for named arrays: numbers rounded to a step, stored as running differences, deflated. Read by src/client/gfx/bag.ts."""
import json, struct, zlib
import numpy as np


class Bag:
    def __init__(self): self.rows, self.blobs = [], []

    def put(self, name, a, kind="h", k=1, step=1.0):
        """kind: h = 16 bit, b = bytes, i = triangle corners in drawing order. k numbers per row."""
        q = np.round(np.asarray(a, float).reshape(-1, k) / step).astype(np.int64)
        if kind == "h":
            assert q.min() >= -32768 and q.max() <= 32767, (name, q.min(), q.max())
            for c in range(k): d = np.diff(q[:, c], prepend=0).astype(np.int16).astype(np.int32); z = ((d << 1) ^ (d >> 31)) & 0xFFFF; self.blobs += [(z & 255).astype(np.uint8).tobytes(), (z >> 8).astype(np.uint8).tobytes()]
        elif kind == "b":
            assert q.min() >= 0 and q.max() <= 255, (name, q.min(), q.max())
            for c in range(k): self.blobs.append((np.diff(q[:, c], prepend=0) & 255).astype(np.uint8).tobytes())
        else:
            v = q.ravel(); hw = np.maximum.accumulate(np.r_[-1, v[:-1]]) + 1; z = hw - v; assert z.min() >= 0 and z.max() < 65536, name; self.blobs += [(z & 255).astype(np.uint8).tobytes(), (z >> 8).astype(np.uint8).tobytes()]
        self.rows.append([name, kind, len(q), k, step])

    def mesh(self, name, tris, *streams):
        """Orders corners by first use, so that streams and indices pack well. streams: (suffix, per-vertex array, kind, k, step)."""
        t = np.asarray(tris).ravel(); u, first, inv = np.unique(t, return_index=True, return_inverse=True); o = np.argsort(first); rank = np.empty(len(u), int); rank[o] = np.arange(len(u))
        for s, a, kind, k, step in streams: self.put(f"{name}.{s}", np.asarray(a)[u[o]], kind, k, step)
        self.put(f"{name}.i", rank[inv], "i"); return len(u), len(t) // 3

    def save(self, path, **meta):
        h = json.dumps(dict(arrays=self.rows, **meta), separators=(",", ":")).encode(); z = zlib.compressobj(9, zlib.DEFLATED, -15, 9); b = z.compress(b"".join(self.blobs)) + z.flush(); open(path, "wb").write(b"SRLB" + struct.pack("<I", len(h)) + h + b); return len(h) + len(b) + 8
