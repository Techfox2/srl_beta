"""python clouds.py <out folder> [--small] [names ...]: the clouds over the circuits, worked out once and kept as pictures.
A ray goes through a layer of heaped clouds for every dot of the sky, and from every step of it another one towards the sun. What comes out are three grey pictures one above
the other: how much sunlight the cloud throws at you, how much light of the sky, and how much of the sky behind it is hidden. The game gives them the colours of the hour.
Across: once round, the sun stands in the middle. Upwards: from the horizon to the zenith, with more room for what is low. Needs numba, numpy and Pillow.
"""
import math, sys, time
import numpy as np
from numba import njit, prange
from PIL import Image

R = 6371.0  # km

def lattice(n, seed): return np.random.default_rng(seed).random((n, n, n, 3)).astype(np.float32)

@njit(fastmath=True, cache=True)
def worley(x, y, z, f, L):
    n = L.shape[0]; x *= f; y *= f; z *= f; i, j, k = math.floor(x), math.floor(y), math.floor(z); best = 9.0
    for a in range(-1, 2):
        for b in range(-1, 2):
            for c in range(-1, 2):
                p = L[(i + a) % f % n, (j + b) % f % n, (k + c) % f % n]; dx = a + p[0] - (x - i); dy = b + p[1] - (y - j); dz = c + p[2] - (z - k); d = dx * dx + dy * dy + dz * dz
                if d < best: best = d
    return 1.0 - min(1.0, math.sqrt(best))

@njit(fastmath=True, cache=True)
def value(x, y, z, f, L):
    n = L.shape[0]; x *= f; y *= f; z *= f; i, j, k = math.floor(x), math.floor(y), math.floor(z); u, v, w = x - i, y - j, z - k; r = 0.0
    U, V, W = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10), w * w * w * (w * (w * 6 - 15) + 10)
    for a in range(2):
        for b in range(2):
            for c in range(2):
                p = L[(i + a) % f % n, (j + b) % f % n, (k + c) % f % n]; g = (p[0] * 2 - 1) * (u - a) + (p[1] * 2 - 1) * (v - b) + (p[2] * 2 - 1) * (w - c)
                r += g * (U if a else 1 - U) * (V if b else 1 - V) * (W if c else 1 - W)
    return r * 1.1 + 0.5

@njit(parallel=True, fastmath=True, cache=True)
def base_noise(n, L):
    out = np.empty((n, n, n), np.float32)
    for a in prange(n):
        for b in range(n):
            for c in range(n):
                x, y, z = a / n, b / n, c / n; p = 0.0; amp = 0.5
                for o in range(4): p += amp * value(x, y, z, 4 << o, L); amp *= 0.5
                p /= 0.9375; w = worley(x, y, z, 4, L) * 0.625 + worley(x, y, z, 8, L) * 0.25 + worley(x, y, z, 16, L) * 0.125
                out[a, b, c] = max(0.0, min(1.0, (p - (w - 1.0)) / (1.0 - (w - 1.0))))
    return out

@njit(parallel=True, fastmath=True, cache=True)
def fine_noise(n, L):
    out = np.empty((n, n, n), np.float32)
    for a in prange(n):
        for b in range(n):
            for c in range(n): x, y, z = a / n, b / n, c / n; out[a, b, c] = worley(x, y, z, 4, L) * 0.55 + worley(x, y, z, 9, L) * 0.28 + worley(x, y, z, 18, L) * 0.17
    return out

@njit(fastmath=True, cache=True)
def tri(T, x, y, z):
    n = T.shape[0]; x = (x - math.floor(x)) * n; y = (y - math.floor(y)) * n; z = (z - math.floor(z)) * n; i, j, k = int(x) % n, int(y) % n, int(z) % n; u, v, w = x - int(x), y - int(y), z - int(z); a, b, c = (i + 1) % n, (j + 1) % n, (k + 1) % n
    return ((T[i, j, k] * (1 - w) + T[i, j, c] * w) * (1 - v) + (T[i, b, k] * (1 - w) + T[i, b, c] * w) * v) * (1 - u) + ((T[a, j, k] * (1 - w) + T[a, j, c] * w) * (1 - v) + (T[a, b, k] * (1 - w) + T[a, b, c] * w) * v) * u

@njit(fastmath=True, cache=True)
def clamp(x, a, b): return a if x < a else b if x > b else x

@njit(fastmath=True, cache=True)
def sm(a, b, x): t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3 - 2 * t)

@njit(fastmath=True, cache=True)
def density(x, y, z, B, F, P, fine):
    """P: base and top of the layer in km, share of the sky, size of the heaps, how frayed, how deep a full cloud is."""
    alt = math.sqrt(x * x + (y + R) ** 2 + z * z) - R; h = (alt - P[0]) / (P[1] - P[0])
    if h <= 0.0 or h >= 1.0: return 0.0
    s = P[3]; wide = tri(B, x * 0.021 + 0.3, 0.37, z * 0.021 + 0.7) * 0.6 + tri(B, x * 0.055, 0.71, z * 0.055 + 0.2) * 0.4; cover = 0.78 * sm(1.05 - P[2] - 0.34, 1.05 - P[2] + 0.34, (wide - 0.58) / 0.21)
    if cover <= 0.02: return 0.0
    top = 0.30 + 0.85 * cover; g = sm(0.0, 0.10, h) * (1.0 - sm(top * 0.45, top, h)); b = clamp((tri(B, x * s, alt * s * 1.25, z * s) - 0.46) / 0.40, 0.0, 1.0) * g; d = clamp((b - (1.0 - cover)) / max(1e-3, cover), 0.0, 1.0)
    if d <= 0.0: return 0.0
    if fine: f = tri(F, x * s * 5.2, alt * s * 5.2, z * s * 5.2); f = f * (1 - sm(0.0, 0.35, h)) + (1 - f) * 0.75 * sm(0.0, 0.35, h) + 0.0; d = clamp((d - f * P[4]) / (1 - f * P[4]), 0.0, 1.0)
    return min(1.0, d * d * 0.9 + d * 0.8)

@njit(fastmath=True, cache=True)
def hg(c, g): return (1 - g * g) / (12.566 * (1 + g * g - 2 * g * c) ** 1.5)

@njit(parallel=True, fastmath=True, cache=True)
def sky(W, H, el, B, F, P, veil):
    out = np.zeros((3, H, W), np.float32); sx, sy, sz = 0.0, math.sin(el), -math.cos(el)
    for row in prange(H):
        e = (math.pi / 2) * (1 - (row + 0.5) / H) ** 1.7; ce, se = math.cos(e), math.sin(e)
        for col in range(W):
            az = (col + 0.5) / W * 2 * math.pi - math.pi; dx, dy, dz = math.sin(az) * ce, se, -math.cos(az) * ce; mu = dx * sx + dy * sy + dz * sz
            b = R * dy; t0 = -b + math.sqrt(b * b + (R + P[0]) ** 2 - R * R); t1 = min(-b + math.sqrt(b * b + (R + P[1]) ** 2 - R * R), t0 + 34.0); T = 1.0; S = 0.0; A = 0.0; j = (math.sin(row * 12.9898 + col * 78.233) * 43758.5453) % 1.0
            st = max(0.018, t0 * 0.0032); t = t0 + st * j; ph0, ph1, ph2, ph3 = 0.72 * hg(mu, 0.76) + 0.28 * hg(mu, -0.18), 0.75 * hg(mu, 0.38) + 0.25 * hg(mu, -0.09), hg(mu, 0.17), hg(mu, 0.06); empty = 0
            while t < t1 and T > 0.012:
                x, y, z = dx * t, dy * t, dz * t; d = density(x, y, z, B, F, P, True)
                if d <= 0.0: empty += 1; t += st * (2.6 if empty > 3 else 1.0); continue
                empty = 0; tau = 0.0; q = 0.0; l = 0.03
                for k in range(7): q += l; tau += density(x + sx * q, y + sy * q, z + sz * q, B, F, P, k < 3) * l; q += 0.0; l *= 1.62
                tau *= P[5]; alt = math.sqrt(x * x + (y + R) ** 2 + z * z) - R; h = (alt - P[0]) / (P[1] - P[0]); up = 0.0
                for k in range(3): up += density(x, y + 0.09 * (k + 1), z, B, F, P, False) * 0.09
                sun = ph0 * math.exp(-tau) + 0.62 * ph1 * math.exp(-tau * 0.42) + 0.40 * ph2 * math.exp(-tau * 0.17) + 0.30 * ph3 * math.exp(-tau * 0.06)
                amb = 0.30 + 0.70 * math.exp(-up * P[5] * 0.16) * (0.45 + 0.55 * h); x_ = d * P[5] * st; a = 1 - math.exp(-x_); S += T * a * sun; A += T * a * amb; T *= 1 - a; t += st
            # Ice, very high up: combed out by the wind.
            if veil > 0:
                t = -b + math.sqrt(b * b + (R + 8.5) ** 2 - R * R); x, z = dx * t, dz * t; u, v = x * 0.93 + z * 0.37, z * 0.93 - x * 0.37; w = tri(B, u * 0.010, 0.13, v * 0.010) - 0.5; n = tri(B, u * 0.016 + w * 0.5, 0.31, v * 0.075 + w * 1.1) * 0.55 + tri(B, u * 0.05 + w, 0.52, v * 0.26 + w * 2.0) * 0.30 + tri(F, u * 0.09, 0.77, v * 0.62) * 0.15
                a = veil * sm(0.62, 0.98, n + (tri(B, x * 0.006 + 0.5, 0.9, z * 0.006) - 0.67) * 0.9) * sm(0.0, 0.22, e); S += T * a * (0.10 + 0.30 * hg(mu, 0.55) + 0.02); A += T * a * 0.75; T *= 1 - a
            out[0, row, col] = S; out[1, row, col] = A; out[2, row, col] = 1 - T
    return out

#        base  top  share size  frayed deep  sun    veil
KINDS = {
    "fair": (1.15, 2.60, 0.45, 0.200, 0.50, 32.0, 0.85, 0.26),
    "low": (1.35, 2.70, 0.46, 0.190, 0.50, 28.0, 0.29, 0.30),
    "grey": (0.75, 1.70, 1.20, 0.150, 0.34, 22.0, 0.95, 0.0),
}
if __name__ == "__main__":
    out = sys.argv[1]; small = "--small" in sys.argv; want = [a for a in sys.argv[2:] if a in KINDS] or list(KINDS); W, H = (768, 192) if small else (3072, 640); L = lattice(64, 11); t = time.time(); B, F = base_noise(128, L), fine_noise(64, L); print(f"noise {time.time() - t:.0f}s", flush=True)
    for k in want:
        q = KINDS[k]; t = time.time(); I = sky(W, H, q[6], B, F, np.array(q[:6], np.float64), q[7]); print(k, "sun up to", round(float(I[0].max()), 2), "mean", round(float(I[0].mean()), 3), "sky", round(float(I[1].mean()), 3), "hidden", round(float(I[2].mean()), 2), f"{time.time() - t:.0f}s", flush=True)
        # The sun part is squeezed: bright edges round the sun are twenty times as bright as the rest.
        g = np.concatenate([np.sqrt(np.clip(I[0] / 1.2, 0, 1)), np.clip(I[1], 0, 1), I[2]]); Image.fromarray((g * 255 + 0.5).astype(np.uint8), "L").save(f"{out}/sky-{k}.webp" if not small else f"{out}/sky-{k}.png", quality=80, method=6)
