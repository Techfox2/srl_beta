"""Ground heights from the open terrain tiles on S3."""
import io, math, os, threading
from concurrent.futures import ThreadPoolExecutor
import numpy as np, requests
from PIL import Image
CA = f"{os.path.dirname(os.path.abspath(__file__))}/cache/terr"; os.makedirs(CA, exist_ok=True); _l = threading.local(); T = {}
def tile(z, x, y):
    k = (z, x, y)
    if k in T: return T[k]
    f = f"{CA}/{z}_{x}_{y}.png"
    if not os.path.exists(f):
        s = _l.__dict__.setdefault("s", requests.Session())
        for t in range(5):
            try:
                r = s.get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", timeout=60)
                if r.status_code == 200: open(f, "wb").write(r.content); break
            except requests.RequestException: pass
        else: raise IOError(k)
    a = np.asarray(Image.open(f).convert("RGB")).astype(np.float64); T[k] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768; return T[k]
def pix(z, lon, lat):
    n = 256 * 2 ** z; lon, lat = np.asarray(lon, float), np.radians(np.asarray(lat, float)); return (lon + 180) / 360 * n, (1 - np.arcsinh(np.tan(lat)) / math.pi) / 2 * n
def heights(lon, lat, z=14):
    """Heights at many points, bilinear."""
    px, py = pix(z, lon, lat); px, py = px - 0.5, py - 0.5; x0, y0 = np.floor(px).astype(int), np.floor(py).astype(int); fx, fy = px - x0, py - y0
    need = {(z, int(a) // 256, int(b) // 256) for dx in (0, 1) for dy in (0, 1) for a, b in set(zip(((x0 + dx) // 256 * 256).ravel().tolist(), ((y0 + dy) // 256 * 256).ravel().tolist()))}
    with ThreadPoolExecutor(12) as e: list(e.map(lambda k: tile(*k), need))
    def at(X, Y):
        out = np.empty(X.shape); tx, ty = X // 256, Y // 256
        for a, b in {(int(a), int(b)) for a, b in zip(tx.ravel(), ty.ravel())}: m = (tx == a) & (ty == b); out[m] = tile(z, a, b)[Y[m] - b * 256, X[m] - a * 256]
        return out
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
