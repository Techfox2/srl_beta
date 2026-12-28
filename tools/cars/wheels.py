"""Racing wheels as they are forged: a slick with a real shoulder, a stepped rim, spokes that grow out of the hub and run into the lip, a drilled disc behind them and one big nut in the middle."""
from parts import *
from parts import wheel as plain
from scipy.interpolate import CubicSpline


def wheel(**a):
    """The wheel a car asks for: `spokes` names one of these, everything else is made by parts.wheel."""
    return forged(**a) if "spokes" in a else plain(**a)


def bar(path, wid, thick, mat, n=12, edge=0.32):
    """One arm of a wheel. path: rows (radius, how far outside, sideways); wid, thick: along it. The outer face is narrower than the back, with a bevel between them."""
    P = np.asarray(path, float); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); s = np.linspace(0, d[-1], n); u = s / d[-1]; q = CubicSpline(d, P)(s) if len(P) > 2 else np.stack([np.interp(s, d, P[:, k]) for k in range(3)], 1)
    W = PchipInterpolator(np.linspace(0, 1, len(wid)), wid)(u); T_ = PchipInterpolator(np.linspace(0, 1, len(thick)), thick)(u); t = unit(np.gradient(q, axis=0)); side = unit(np.cross(np.array([0, 1.0, 0]), t)); out = np.cross(t, side); out = out * np.sign(out[:, 1:2] + 1e-9)
    prof = np.array([(-0.5, -0.5), (0.5, -0.5), (0.5, 0.06), (0.44, 0.34), (edge, 0.5), (0, 0.52), (-edge, 0.5), (-0.44, 0.34), (-0.5, 0.06)]); m = len(prof); V = (q[:, None] + side[:, None] * (prof[None, :, :1] * W[:, None, None]) + out[:, None] * (prof[None, :, 1:] * T_[:, None, None])).reshape(-1, 3); V = np.concatenate([V, q[:1], q[-1:]]); i = np.arange(n * m).reshape(n, m); F = []
    for j in range(m): z = (j + 1) % m; F += [np.stack([i[:-1, j], i[1:, j], i[:-1, z]], 1), np.stack([i[:-1, z], i[1:, j], i[1:, z]], 1), [[i[0, z], n * m, i[0, j]]], [[i[-1, j], n * m + 1, i[-1, z]]]]
    V = np.stack([V[:, 1], V[:, 0], V[:, 2]], 1); return solid(V, np.zeros_like(V), np.concatenate(F), mat, False)  # (outside, radius, sideways) -> x, y, z


def forged(r, w, rim=0.70, spokes="fork10", rimmat="forged", lipmat=None, nutmat="nut", bandmat=None, text=None, dish=0.30, face=0.66, vane=None):
    """Axle along x, outside at +x. Returns [(solid, group)], group 1 = spokes, 2 = the blur shown at speed. dish: how deep the middle lies behind the lip, in half widths. face: where the hub's face is. vane: a flat ring of this material over the outer half, as on cars that count every drop of drag."""
    rr, h, out = r * rim, w / 2, []; side = r - rr
    # Tyre: a flat tread, a shoulder of three centimetres, a wall that bulges and stands on the rim with a protecting edge.
    half = [(0.0, r), (h * 0.45, r - 0.0004), (h * 0.76, r - 0.0020), (h * 0.88, r - 0.0062), (h * 0.955, r - 0.0165), (h * 0.992, r - side * 0.34), (h * 1.0, r - side * 0.52), (h * 0.985, r - side * 0.72), (h * 0.950, rr + side * 0.12), (h * 0.915, rr + 0.0035)]
    pr = np.array([(-a, b) for a, b in half[::-1]] + half[1:]); p = resample(pr, 58, True); p = np.concatenate([p, [(h * 0.80, rr - 0.006), (-h * 0.80, rr - 0.006)]]); tyre = lathe(p, "rubber", 96)
    tyre -= lathe([(h * 0.966, rr + side * 0.205), (h * 1.05, rr + side * 0.205), (h * 1.05, rr + side * 0.180), (h * 0.962, rr + side * 0.180)], "tread", 96); out.append((tyre, 0))
    if bandmat: rb = rr + side * 0.80; out.append((lathe([(h * 0.955, rb - 0.0065), (h * 0.998, rb - 0.0065), (h * 0.990, rb + 0.0055), (h * 0.955, rb + 0.0055)], bandmat, 96), 0))
    if text: out.append((sidewall(text, rr + side * 0.46, h * 1.004, side * 0.36), 0))
    # Rim: flanges on both sides, a step behind the lip, the well in the middle.
    b = [(-h * 0.90, rr - 0.002), (-h * 0.90, rr * 1.028), (-h * 0.86, rr * 1.034), (-h * 0.82, rr * 0.99), (h * 0.80, rr * 0.99), (h * 0.85, rr * 1.032), (h * 0.905, rr * 1.034), (h * 0.915, rr * 1.018), (h * 0.905, rr * 0.985), (h * 0.84, rr * 0.965), (h * 0.80, rr * 0.945), (h * 0.55, rr * 0.930), (h * 0.10, rr * 0.90), (-h * 0.70, rr * 0.92), (-h * 0.84, rr * 0.965)]
    out.append((lathe(b, rimmat, 84), 0)); out.append((lathe([(-h * 0.30, 0.0), (-h * 0.30, rr * 0.90), (-h * 0.34, rr * 0.90), (-h * 0.34, 0.0)], "well", 40), 0))
    if lipmat: out.append((lathe([(h * 0.80, rr * 0.950), (h * 0.842, rr * 0.968), (h * 0.907, rr * 0.989), (h * 0.918, rr * 1.018), (h * 0.922, rr * 1.018), (h * 0.915, rr * 0.982), (h * 0.850, rr * 0.958), (h * 0.80, rr * 0.940)], lipmat, 84), 0))
    # Disc: two rings with vanes in between, holes, and the bell that carries it.
    d = lathe([(-0.034, rr * 0.48), (-0.034, rr * 0.85), (-0.018, rr * 0.85), (-0.018, rr * 0.50), (-0.012, rr * 0.50), (-0.012, rr * 0.85), (0.004, rr * 0.85), (0.004, rr * 0.48)], "disc", 64); holes = Manifold()
    for i in range(24):
        for k, q in enumerate((0.55, 0.66, 0.77)): a = (i + k * 0.34) / 24 * TAU; holes += lathe([(-0.002, 0), (0.02, 0), (0.02, 0.0044), (-0.002, 0.0044)], "well", 6, "x", (0, np.cos(a) * rr * q, np.sin(a) * rr * q))
    hub = 0.052; fx = h * face; deep = fx - h * dish; out += [(d - holes, 0), (lathe([(-0.02, hub), (0.030, hub * 1.2), (0.026, rr * 0.36), (0.004, rr * 0.48), (-0.006, rr * 0.48), (0.012, rr * 0.33)], "dark", 40), 0)]
    # Spokes.
    n = int("".join(ch for ch in spokes if ch.isdigit())); kind = "".join(ch for ch in spokes if ch.isalpha()); e, R1 = h * 0.865, rr * 0.968; arm_ = []
    for i in range(n):
        if kind == "fork":  # one root, two tines that open towards the rim
            q = np.pi * R1 / n * 0.56; L = [bar([(hub * 0.9, deep + 0.004, 0), (rr * 0.42, deep + (e - deep) * 0.16, s * 0.004), (rr * 0.68, deep + (e - deep) * 0.48, s * q * 0.46), (R1, e - 0.004, s * q)], (0.031, 0.020, 0.0165, 0.024), (0.034, 0.026, 0.020, 0.016), rimmat) for s in (-1, 1)]
        elif kind == "star":  # straight arms, wide at the hub, slim in the middle, wide again at the lip
            L = [bar([(hub * 0.9, deep + 0.004, 0), (rr * 0.45, deep + (e - deep) * 0.14, 0), (rr * 0.75, deep + (e - deep) * 0.52, 0), (R1, e - 0.004, 0)], (0.044, 0.030, 0.027, 0.048), (0.038, 0.030, 0.022, 0.016), rimmat)]
        elif kind == "twin":  # pairs that run side by side
            L = [bar([(hub * 0.9, deep + 0.004, s * 0.011), (rr * 0.50, deep + (e - deep) * 0.18, s * 0.0165), (R1, e - 0.004, s * 0.023)], (0.018, 0.015, 0.021), (0.036, 0.026, 0.016), rimmat) for s in (-1, 1)]
        elif kind == "cover": L = []
        else:  # "turbine": arms that lean into the way the wheel turns
            L = [bar([(hub * 0.9, deep + 0.004, 0), (rr * 0.45, deep + (e - deep) * 0.18, 0.012), (rr * 0.75, deep + (e - deep) * 0.55, 0.034), (R1, e - 0.004, 0.066)], (0.040, 0.027, 0.028, 0.050), (0.036, 0.028, 0.020, 0.013), rimmat)]
        arm_ += [m.rotate([360 * i / n, 0, 0]) for m in L]
    if kind == "cover":  # a closed lid of carbon, as single-seaters wear it, with slits through which the disc glows; at speed they run together
        lid = lathe([(deep - 0.004, hub * 0.9), (deep + 0.005, rr * 0.36), (e - 0.014, rr * 0.80), (e - 0.003, R1), (e - 0.009, R1), (e - 0.021, rr * 0.79), (deep - 0.002, rr * 0.35), (deep - 0.011, hub * 0.9)], "carbon", 84)
        s = lid - union(*[prism(shape([(-0.0035, rr * 0.50), (0.0035, rr * 0.50), (0.0230, rr * 0.83), (0.0110, rr * 0.83)], 0.003), -h, h * 1.1, "x", "carbon").rotate([360 * i / n, 0, 0]) for i in range(n)])
    else: s = union(*arm_) ^ lathe([(-h, 0), (h * 0.90, 0), (h * 0.90, rr * 0.985), (-h, rr * 0.985)], rimmat, 84)
    out.append((s, 1))
    # Hub, the ring that keeps the nut from turning, and the nut.
    out.append((lathe([(deep - 0.040, 0.0), (deep + 0.010, 0.0), (deep + 0.010, hub * 0.90), (deep + 0.004, hub * 1.10), (deep - 0.012, hub * 1.34), (deep - 0.040, hub * 1.36)], rimmat, 48), 0)); f = deep + 0.008
    nut = lathe([(f, 0.0), (f + 0.024, 0.0), (f + 0.024, 0.0265), (f + 0.021, 0.0300), (f + 0.007, 0.0325), (f + 0.005, 0.0390), (f, 0.0400)], nutmat, 48); cut = lathe([(f + 0.008, 0), (f + 0.05, 0), (f + 0.05, 0.0165), (f + 0.010, 0.0155)], "well", 24)
    for i in range(8): a = (i + 0.5) / 8 * TAU; cut += lathe([(f + 0.0065, 0), (f + 0.05, 0), (f + 0.05, 0.0062), (f + 0.0065, 0.0062)], nutmat, 10, "x", (0, np.cos(a) * 0.0355, np.sin(a) * 0.0355))
    out.append((nut - cut, 0)); out.append((lathe([(f, 0), (f + 0.016, 0), (f + 0.014, 0.0085), (f, 0.0090)], "metal", 20), 0))
    out.append((lathe([(deep, hub), (deep + 0.004, hub), (e, R1), (e - 0.004, R1)], rimmat, 56) if kind != "cover" else lid, 2))
    if vane: out.append((lathe([(h * 0.70, rr * 0.56), (h * 0.73, rr * 0.555), (h * 0.845, rr * 0.66), (h * 0.905, rr * 0.965), (h * 0.86, rr * 0.968), (h * 0.80, rr * 0.66)], vane, 84), 0))
    return out
