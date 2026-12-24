"""A canopy without a corner in it: an egg, longer behind than in front, that can be asked for a copy of itself a few millimetres further in, like Skin in parts.py."""
import numpy as np
from kit import solid, unit


class Dome:
    """zc, y0: the middle of its foot. front, back, half, high: how far it reaches from there. p: how square it is, (sideways, upwards, lengthways): 2 is an ellipse, more is boxier. nip(z): width there against the widest place. sink(z): how much lower the ridge is there. sill: how far the walls go down below the foot."""
    def __init__(self, zc, y0, front, back, half, high, p=(2.2, 2.3, 2.1), nip=None, sink=None, sill=0.12, n=(96, 40)):
        self.q = (zc, y0, front, back, half, high, p, nip, sink, sill, n); self.c = {}

    def points(self, az, el):
        """Points of the skin: az goes round from the nose, el up from the foot, both in radians."""
        zc, y0, front, back, half, high, (px, py, pz), nip, sink, _, _ = self.q
        r = lambda v, p: np.sign(v) * np.abs(v) ** (2 / p); c = np.cos(el); x = half * r(np.sin(az), px) * r(c, py); L = np.where(np.cos(az) > 0, front, back); z = zc - L * r(np.cos(az), pz) * r(c, py); y = y0 + high * r(np.sin(el), py)
        if nip is not None: x = x * nip(z)
        if sink is not None: y = y - sink(z) * r(np.sin(el), py)
        return np.stack([x, y, z], -1)

    def __call__(self, inset=0.0, mat="paint"):
        k = (round(inset, 5), mat)
        if k in self.c: return self.c[k]
        *_, sill, (n, m) = self.q; az = np.arange(n) / n * 2 * np.pi; el = (np.linspace(0, 1, m) ** 1.15) * (np.pi / 2 - 0.0); A, E = np.meshgrid(az, el[:-1], indexing="ij"); P = self.points(A, E); h = 1e-4
        du = self.points(A + h, E) - self.points(A - h, E); dv = self.points(A, np.minimum(E + h, np.pi / 2 - 1e-6)) - self.points(A, np.maximum(E - h, 0)); N = unit(np.cross(dv, du)); mid = P.mean((0, 1)); flip_ = np.sign(((P - mid) * N).sum(-1).mean()); N = N * flip_; N[:, 0, 1] = 0; N = unit(N)
        P = P - N * inset; top = self.points(np.zeros(1), np.full(1, np.pi / 2))[0] - [0, inset, 0]; foot = P[:, 0] - [0, sill, 0]; V = np.concatenate([P.reshape(-1, 3), foot, [top], [foot.mean(0)]]); NN = np.concatenate([N.reshape(-1, 3), N[:, 0], [[0, 1, 0]], [[0, -1, 0]]]); M = m - 1
        i = np.arange(n * M).reshape(n, M); j = np.roll(i, -1, 0); f = n * M + np.arange(n); g = np.roll(f, -1); t = n * M + n; F = [np.stack([i[:, :-1], j[:, :-1], i[:, 1:]], -1).reshape(-1, 3), np.stack([j[:, :-1], j[:, 1:], i[:, 1:]], -1).reshape(-1, 3), np.stack([i[:, -1], j[:, -1], np.full(n, t)], -1), np.stack([f, g, i[:, 0]], -1), np.stack([g, j[:, 0], i[:, 0]], -1), np.stack([g, f, np.full(n, t + 1)], -1)]
        self.c[k] = solid(V, NN, np.concatenate(F), mat, True); return self.c[k]
