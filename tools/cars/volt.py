"""The electric single-seater, after the fourth-generation cars of 2026: a flat wedge of a nose, a front wing folded
into two boxes, pods as wide as the tyres, big blades in front of and behind the pods, a gull wing on curved plates.
"""
from parts import *
from openwheel import arm, suspension
from cabin import steering

WHEELS = dict(f=dict(r=0.35, w=0.285, rim=0.655, style="t7", rimmat="dark", nutmat="nut", text="TARN", tread=True, cover="acc_b"), r=dict(r=0.36, w=0.33, rim=0.64, style="t7", rimmat="dark", nutmat="nut", text="TARN", tread=True, cover="acc_b"))


def rows(zs, *cols):
    """Stations along the car and one list of numbers per column -> rows for a loft key."""
    return list(zip(zs, *cols))


def fin(P, Q, mat, t=0.06, camber=0.0, n=12, m=44, side=1.0, off=0.0, span=(0.0, 1.0), chord=(0.0, 1.0)):
    """A thin wing that may bend round corners: from its leading edge P to its trailing edge Q, two curves through space.
    off: metres outwards along its own normal. span, chord: which part of it to build."""
    from scipy.interpolate import CubicSpline
    P, Q = np.asarray(P, float), np.asarray(Q, float); M = (P + Q) / 2; d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(M, axis=0), axis=1))]); s = np.linspace(span[0], span[1], m) * d[-1]
    p, q = CubicSpline(d, P)(s), CubicSpline(d, Q)(s); c = q - p; N = unit(np.cross(np.gradient((p + q) / 2, axis=0), c)) * side; p, c = p + c * chord[0] + N * off, c * (chord[1] - chord[0]); L = np.linalg.norm(c, axis=1)
    f = foil(t, camber, n); k = len(f); V = (p[:, None] + c[:, None] * f[None, :, :1] + N[:, None] * f[None, :, 1:] * L[:, None, None]).reshape(-1, 3); V = np.concatenate([V, [V[:k].mean(0)], [V[-k:].mean(0)]]); i = np.arange(m * k).reshape(m, k); F = []
    for j in range(k):
        w = (j + 1) % k; F += [np.stack([i[:-1, j], i[1:, j], i[:-1, w]], 1), np.stack([i[:-1, w], i[1:, j], i[1:, w]], 1), [[i[0, w], m * k, i[0, j]]], [[i[-1, j], m * k + 1, i[-1, w]]]]
    return solid(V, np.zeros_like(V), np.concatenate(F), mat, False)


def blade(r, mat, t=0.010, n=26, m=9):
    """An upright plate that curves in and out. r: rows of (height, x, z of the front edge, z of the rear edge)."""
    c = curve(r); a = np.asarray(r, float); y = np.linspace(a[:, 0].min(), a[:, 0].max(), n); x, z0, z1 = c(y).T; u = np.linspace(0, 1, m); G = np.stack([np.repeat(x[:, None], m, 1), np.repeat(y[:, None], m, 1), z0[:, None] + (z1 - z0)[:, None] * u], -1)
    N = unit(np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))); th = t * np.clip(np.minimum(u, 1 - u) * 7, 0.18, 1)[None, :, None] / 2; A, B = G + N * th, G - N * th; V = np.concatenate([A.reshape(-1, 3), B.reshape(-1, 3)]); i = np.arange(n * m).reshape(n, m); o = n * m; F = []
    q = lambda a_, b_, c_, d_: [np.stack([a_, b_, c_], -1).reshape(-1, 3), np.stack([b_, d_, c_], -1).reshape(-1, 3)]
    F += q(i[:-1, :-1], i[:-1, 1:], i[1:, :-1], i[1:, 1:]); F += q(i[:-1, 1:] + o, i[:-1, :-1] + o, i[1:, 1:] + o, i[1:, :-1] + o)
    for e in (i[:, 0][::-1], i[:, -1], i[0, :], i[-1, :][::-1]): F += q(e[:-1], e[:-1] + o, e[1:], e[1:] + o)
    return solid(V, np.zeros_like(V), np.concatenate(F), mat, False)


def build():
    c = Car(); ZF, ZR, rf, rr = -1.62, 1.46, 0.35, 0.36
    # --- Nose and chassis: one long wedge with a flat top and tight edges.
    z = [-3.04, -2.96, -2.62, -2.20, -1.80, -1.40, -1.00, -0.60, -0.10, 0.20]; O = [0] * 10
    yb = [0.196, 0.190, 0.196, 0.206, 0.206, 0.175, 0.115, 0.078, 0.068, 0.068]; ye = [0.214, 0.243, 0.360, 0.478, 0.556, 0.592, 0.602, 0.602, 0.600, 0.600]; yt = [0.224, 0.256, 0.378, 0.500, 0.584, 0.624, 0.634, 0.628, 0.62, 0.62]
    xb = np.array([0.066, 0.086, 0.108, 0.135, 0.158, 0.185, 0.225, 0.275, 0.30, 0.30]); xt = np.array([0.082, 0.106, 0.146, 0.186, 0.216, 0.244, 0.272, 0.300, 0.32, 0.32])
    c.skin(Skin([rows(z, O, yb), rows(z, xb, yb), rows(z, xt, ye), rows(z, xt * 0.58, [b - 0.002 for b in yt]), rows(z, O, yt)], [0.02, 0.009, 0.10], (-3.04, 0.20), ends=(0.05, 0.03), ns=[5, 6, 5, 5], warp=lambda p: np.stack([p[:, 0], p[:, 1], p[:, 2] + 0.055 * (np.abs(p[:, 0]) / 0.1) ** 2 * ss(-2.80, -3.02, p[:, 2])], 1)))
    # --- Pods: a flat deck out to the edge of the tyres, the flank tucked in below it, a waist like a bottle at the back.
    z = [-1.02, -0.60, -0.20, 0.10, 0.35, 0.65, 0.95, 1.22, 1.42]; O = [0] * 9; sx = np.array([0.862, 0.872, 0.872, 0.858, 0.785, 0.650, 0.482, 0.330, 0.240]); sy = np.array([0.552, 0.556, 0.556, 0.556, 0.552, 0.540, 0.516, 0.486, 0.462])
    c.skin(Skin([rows(z, O, [0.075] * 9), rows(z, [0.70, 0.69, 0.68, 0.66, 0.59, 0.475, 0.345, 0.235, 0.17], [0.075] * 9), rows(z, [0.775, 0.785, 0.79, 0.775, 0.70, 0.565, 0.41, 0.28, 0.20], [0.33] * 7 + [0.31, 0.30]), rows(z, sx - 0.004, sy - 0.034), rows(z, sx - 0.022, sy), rows(z, [0.40, 0.42, 0.44, 0.44, 0.42, 0.36, 0.27, 0.18, 0.13], [0.594, 0.598, 0.60, 0.602, 0.60, 0.590, 0.566, 0.532, 0.505]), rows(z, O, [0.600, 0.604, 0.606, 0.608, 0.606, 0.597, 0.573, 0.54, 0.512])], [0.03, 0.22, 0.012, 0.014, 0.20], (-1.02, 1.42), ends=(0.012, 0.012), ns=[4, 6, 6, 2, 6, 5], warp=lambda p: np.stack([p[:, 0], p[:, 1], p[:, 2] - ss(-0.45, -1.02, p[:, 2]) * 0.24 * np.clip((np.abs(p[:, 0]) - 0.30) / 0.56, 0, 1) ** 1.2], 1)))
    # --- The collar round the driver's shoulders, running out into the engine cover.
    z = [-0.36, -0.24, -0.10, 0.06, 0.35, 0.70, 1.05, 1.40]; O = [0] * 8
    c.skin(Skin([rows(z, O, [0.40] * 8), rows(z, [0.345, 0.375, 0.415, 0.435, 0.415, 0.335, 0.235, 0.145], [0.50, 0.50, 0.50, 0.50, 0.50, 0.49, 0.46, 0.43]), rows(z, [0.325, 0.335, 0.345, 0.345, 0.315, 0.235, 0.150, 0.090], [0.598, 0.632, 0.668, 0.680, 0.678, 0.660, 0.625, 0.580]), rows(z, [0.245, 0.250, 0.250, 0.235, 0.180, 0.115, 0.070, 0.044], [0.606, 0.688, 0.748, 0.768, 0.770, 0.752, 0.712, 0.665]), rows(z, O, [0.610, 0.700, 0.765, 0.785, 0.80, 0.785, 0.745, 0.70])], [0.05, 0.12, 0.075], (-0.36, 1.40), ends=(0.02, 0.008), ns=[4, 5, 6, 6]))
    # --- Roll hoop and spine: an upright arch in front, falling away behind, sawn off over the rear axle.
    z = [0.075, 0.20, 0.45, 0.80, 1.10, 1.40]; O = [0] * 6
    c.skin(Skin([rows(z, O, [0.55] * 6), rows(z, [0.165, 0.185, 0.185, 0.135, 0.095, 0.065], [0.70, 0.70, 0.69, 0.665, 0.63, 0.59]), rows(z, [0.112, 0.114, 0.092, 0.058, 0.040, 0.030], [0.815, 0.82, 0.825, 0.795, 0.755, 0.710]), rows(z, [0.068, 0.064, 0.046, 0.028, 0.020, 0.015], [0.975, 0.968, 0.930, 0.862, 0.808, 0.755]), rows(z, O, [1.004, 0.996, 0.955, 0.884, 0.828, 0.773])], [0.10, 0.10, 0.034], (0.075, 1.40), ends=(0.014, 0.006), ns=[3, 5, 6, 4]))
    c.cut(prism(shape([(-0.083, 0.822), (0.083, 0.822), (0.046, 0.962), (-0.046, 0.962)], 0.030), 0.0, 0.34, "z", "black")); c.add(prism(sg.box(-0.007, 0.80, 0.007, 0.98), 0.092, 0.24, "z", "acc_b", 0.004))
    # The tail is open: a dark hole with a thin rim.
    c.cut(c.inner(0.011, "black") ^ prism(sg.box(-0.5, 0.40, 0.5, 1.0), 1.24, 1.60, "z", "black"))
    # --- Intakes: the whole front of the pod, between the chassis and the outer blade, open to the back under the shoulder.
    for s in (1, -1):
        c.cut(prism(shape([(s * 0.325, 0.150), (s * 0.70, 0.120), (s * 0.835, 0.30), (s * 0.835, 0.518), (s * 0.355, 0.560)], 0.03), -1.6, -0.3, "z", "black") ^ prism(shape([(-1.6, 0.0), (-1.6, 0.7), (-0.70, 0.7), (-0.705, 0.50), (-0.640, 0.36), (-0.470, 0.05), (-0.45, 0.0)], 0.04), -1.0, 1.0, "x", "black"))
        # Six slots over the shoulder, a small vent beside the head.
        for i in range(6): q = 0.055 + i * 0.077; c.recess(prism(shape([(q, 0.600), (q + 0.044, 0.600), (q + 0.052, 0.452), (q + 0.012, 0.452)], 0.012), s * 0.50, s * 1.0, "x", "black") if s > 0 else prism(shape([(q, 0.600), (q + 0.044, 0.600), (q + 0.052, 0.452), (q + 0.012, 0.452)], 0.012), -1.0, -0.50, "x", "black"), 0.032, "black")
        c.recess(prism(shape([(0.30, 0.700), (0.375, 0.690), (0.375, 0.712), (0.30, 0.722)], 0.008), min(0, s), max(0, s), "x", "black"), 0.014, "black")
    # --- Cockpit: a narrow hole, padded sides, the wheel low behind the rim.
    c.cut(prism(shape([(-0.085, -0.655), (0.085, -0.655), (0.185, -0.50), (0.212, -0.22), (0.205, 0.0), (0.15, 0.062), (-0.15, 0.062), (-0.205, 0.0), (-0.212, -0.22), (-0.185, -0.50)], 0.05), 0.12, 1.1, "y", "cabin"))
    pad = shape([(-0.222, -0.125), (-0.215, 0.07), (0.215, 0.07), (0.222, -0.125), (0.165, -0.105), (0.140, -0.045), (-0.140, -0.045), (-0.165, -0.105)], 0.018);     # The headrest and the foot of the arch are hollowed out for the helmet, two centimetres wider than it is.
    egg = lambda mat: ball((0, 0.7695, -0.0045), (0.153, 0.157, 0.182), mat, 48); c.add(prism(pad, 0.50, 0.735, "y", "seat", 0.016) - egg("seat")); c.cut(egg("seat") ^ prism(sg.box(-0.2, 0.735, 0.2, 1.0), -0.3, 0.3, "z", "seat"))
    c.add(steering(0.545, -0.40, 0, 0.35), 5); c.wheel = (0.0, 0.545, -0.40, 0.35); c.driver = (0.0, 0.125, -0.035); c.add(prism(shape([(-0.20, -0.30), (0.20, -0.30), (0.20, 0.06), (-0.20, 0.06)], 0.05), 0.115, 0.17, "y", "seat", 0.01))
    # --- Halo: a wide flat bar on a foot that grows out of the nose.
    p = [(0.288, 0.700, 0.150), (0.300, 0.768, 0.02), (0.302, 0.826, -0.16), (0.290, 0.872, -0.36), (0.250, 0.903, -0.53), (0.160, 0.918, -0.645), (0.0, 0.922, -0.690)]; full = p + [(-a, b, d) for a, b, d in p[-2::-1]]
    c.add(tube(full, 0.027, "acc_b", 14, 70, ry=0.018)); foot = resample([(0, 0.916, -0.690), (0, 0.845, -0.755), (0, 0.735, -0.845), (0, 0.600, -0.985)], 16); k = np.linspace(0, 1, 16)
    c.add(sweep([(-0.0065, -0.042), (0.0065, -0.042), (0.0060, 0.010), (0.0, 0.046), (-0.0060, 0.010)], foot, "acc_b", np.stack([1 + 7.5 * k ** 4, 1 + 0.9 * k ** 2], 1)))
    # --- Mirrors on stalks that rise and bend outwards.
    c.pair(tube([(0.262, 0.600, -0.77), (0.292, 0.668, -0.77), (0.326, 0.716, -0.765), (0.400, 0.728, -0.76)], 0.010, "acc_b", 10, 20, ry=0.022), 3); m = loft([[(0, 0, -0.027)], [(0, 0.100, -0.024)], [(0, 0.104, 0.022)], [(0, 0, 0.030)]], [0.018, 0.018], (-0.05, 0.035), "acc_b", ends=(0.035, 0.005), step=0.01, cap=4); c.pair(move(m, (0.452, 0.728, -0.76), (0, 0.10, 0)), 3); c.pair(rbox((0.449, 0.729, -0.7235), (0.176, 0.040, 0.004), 0.014, "mirror", (0, 0.10, 0)), 3)
    # --- Camera on the hoop.
    c.add(rbox((0, 1.022, 0.165), (0.026, 0.05, 0.07), 0.008, "black")); c.add(loft([[(0, 0, -0.030)], [(0, 0.052, -0.022)], [(0, 0.068, 0.012)], [(0, 0, 0.020)]], [0.012, 0.010], (-0.055, 0.055), "black", ends=(0.03, 0.02), step=0.01, cap=4).translate([0, 1.078, 0.165])); c.add(rbox((0, 1.104, 0.165), (0.022, 0.018, 0.03), 0.005, "yellow"))
    # --- Blade behind each front wheel, blade and hood in front of each rear wheel, the floor under it all.
    fb = shape([(-1.262, 0.538), (-0.785, 0.538), (-0.545, 0.050), (-1.240, 0.050)], 0.014); c.pair(prism(fb, 0.858, 0.874, "x", "paint", 0.004))
    rb = shape([(0.700, 0.545), (0.700, 0.522), (0.835, 0.516), (0.560, 0.050), (1.030, 0.050), (1.062, 0.20), (1.082, 0.38), (1.090, 0.600), (0.900, 0.553)], 0.008); c.pair(prism(rb, 0.862, 0.876, "x", "paint", 0.004))
    hood = fin([(0.875, 0.548, 0.700), (0.760, 0.550, 0.735), (0.640, 0.552, 0.770), (0.520, 0.548, 0.860), (0.395, 0.535, 0.960)], [(0.875, 0.602, 1.088), (0.760, 0.606, 1.092), (0.640, 0.600, 1.096), (0.520, 0.580, 1.100), (0.395, 0.552, 1.104)], "paint", 0.045, 0.02, 10, 22); c.pair(hood)
    fl = shape([(-0.26, -1.10), (0.26, -1.10), (0.62, -1.16), (0.872, -1.245), (0.880, -0.60), (0.880, 0.98), (0.862, 1.045), (0.60, 1.07), (0.505, 1.20), (0.485, 1.62), (-0.485, 1.62), (-0.505, 1.20), (-0.60, 1.07), (-0.862, 1.045), (-0.880, 0.98), (-0.880, -0.60), (-0.872, -1.245), (-0.62, -1.16)], 0.02); c.add(prism(fl, 0.040, 0.060, "y", "floor", 0.004)); c.add(prism(shape([(-0.15, -1.45), (0.15, -1.45), (0.22, -0.9), (0.22, 1.7), (-0.22, 1.7), (-0.22, -0.9)], 0.03), 0.022, 0.042, "y", "dark", 0.002))
    # Splitters in the intake, seen from the front.
    for x, a in ((0.44, 5), (0.58, 9), (0.71, 13)): c.pair(prism(shape([(-1.10, 0.055), (-0.60, 0.055), (-0.60, 0.20), (-0.98, 0.32)], 0.02), -0.003, 0.003, "x", "carbon", 0.001).rotate([0, -a, 0]).translate([x - 0.12 * a / 13, 0, 0]))
    # The bright line down the edge of the rear blade.
    c.pair(tube([(0.877, 0.533, 0.690), (0.877, 0.530, 0.843), (0.877, 0.500, 0.848), (0.877, 0.060, 0.588)], 0.0065, "strip", 8, 4, smooth=False))
    # --- Running lights on both edges of the nose.
    c.pair(tube([(0.222, 0.572, -1.80), (0.232, 0.588, -1.62), (0.2445, 0.600, -1.44)], 0.0125, "strip", 10, 12, ry=0.009))
    # --- Joins.
    for q in (-2.12, -1.02): c.recess(prism(strip([(-0.5, q + 0.02), (0, q - 0.02), (0.5, q + 0.02)], 0.004), 0.30, 0.9, "y", "gap"), 0.008, "gap")
    c.recess(prism(strip([(-0.93, -0.40), (-0.36, -0.86), (0.36, -0.86), (0.93, -0.40)], 0.004), 0.45, 0.9, "y", "gap"), 0.006, "gap"); c.recess(prism(strip([(0.90, 0.06), (0.40, 0.30), (0.30, 1.10)], 0.004), 0.45, 0.72, "y", "gap") + prism(strip([(-0.90, 0.06), (-0.40, 0.30), (-0.30, 1.10)], 0.004), 0.45, 0.72, "y", "gap"), 0.006, "gap")
    # --- Suspension, all four wheels driven.
    suspension(c, ZF, 0.75 + 0.035, rf, rf, (0.165, 0.250, 0.455, 0.17)); suspension(c, ZR, 0.732 + 0.035, rr, rr, (0.125, 0.225, 0.415, 0.24), True); c.pair(tube([(0.10, 0.345, ZF), (0.60, rf, ZF)], 0.024, "metal", 12, smooth=False)); c.pair(lathe([(0.10, 0), (0.10, 0.085), (0.21, 0.085), (0.225, 0.07), (0.225, 0)], "dark", 24, "x", (0, 0.345, ZF)))
    # --- Front wing. A swept floor plane, one flap, and an upper plane that bends down into the end plates.
    main = lambda a, b, n, m, mat: wing([(x, 0.088 + 0.012 * (abs(x) / 0.8) ** 3, -2.925 + 0.12 * min(abs(x), 0.24) + 0.80 * max(0.0, abs(x) - 0.24) + 0.05 * (abs(x) / 0.8) ** 4, 0.33 - 0.05 * abs(x), 0.035) for x in np.linspace(a, b, n)], mat, 0.075, 0.03, 18, True, m)
    c.add(main(-0.172, 0.172, 9, 15, "black"), 1); c.pair(main(0.170, 0.800, 13, 27, "acc_b"), 1)
    c.pair(wing([(x, y, z0, ch, a) for x, y, z0, ch, a in ((0.235, 0.150, -2.535, 0.20, 0.20), (0.36, 0.158, -2.500, 0.225, 0.30), (0.52, 0.166, -2.435, 0.225, 0.34), (0.715, 0.172, -2.345, 0.20, 0.34))], "acc_a", 0.085, 0.055, 16, True, 14), 1)
    for x in (0.300, 0.560): c.pair(prism(shape([(-2.66, 0.085), (-2.60, 0.085), (-2.44, 0.150), (-2.36, 0.185), (-2.40, 0.215), (-2.52, 0.185)], 0.012), x - 0.003, x + 0.003, "x", "black", 0.001).translate([0, 0, 0.10 * (x - 0.3) / 0.26]), 1)
    P = [(0.150, 0.330, -2.455), (0.300, 0.350, -2.440), (0.460, 0.382, -2.405), (0.610, 0.425, -2.365), (0.700, 0.432, -2.345), (0.738, 0.395, -2.362), (0.760, 0.270, -2.420), (0.790, 0.100, -2.500)]
    Q = [(0.180, 0.462, -2.085), (0.330, 0.500, -2.070), (0.490, 0.548, -2.055), (0.650, 0.590, -2.045), (0.775, 0.592, -2.040), (0.838, 0.535, -2.045), (0.862, 0.330, -2.055), (0.872, 0.085, -2.070)]
    hole = prism(shape([(-2.330, 0.330), (-2.120, 0.415), (-2.105, 0.150), (-2.385, 0.150)], 0.025), 0.70, 1.0, "x", "black"); f = fin(P, Q, "paint", 0.055, 0.0, 14, 60, side=1); c.add(f - hole, 1); c.add(flip(f - hole), 1); c.pair(fin(P, Q, "carbon", 0.030, 0.0, 12, 26, side=1, off=0.022, span=(0.60, 0.99), chord=(0.05, 0.96)), 1)
    c.pair(prism(shape([(0.775, -2.50), (0.875, -2.10), (0.875, -2.02), (0.72, -2.02), (0.70, -2.30)], 0.01), 0.074, 0.086, "y", "carbon", 0.002), 1); c.pair(blade([(0.095, 0.690, -2.330, -2.10), (0.25, 0.682, -2.290, -2.09), (0.42, 0.655, -2.240, -2.08), (0.50, 0.630, -2.200, -2.08)], "carbon", 0.007, 14, 7), 1)
    for x in (0.085, -0.085): c.add(prism(shape([(-2.92, 0.085), (-2.62, 0.095), (-2.55, 0.215), (-2.90, 0.205)], 0.015), x - 0.007, x + 0.007, "x", "black", 0.003), 1)
    # --- Gearbox, crash box and rain light, the rising floor.
    c.add(loft([rows([1.10, 1.6, 2.28], [0, 0, 0], [0.16, 0.19, 0.235]), rows([1.10, 1.6, 2.28], [0.17, 0.105, 0.062], [0.16, 0.19, 0.235]), rows([1.10, 1.6, 2.28], [0.16, 0.095, 0.060], [0.44, 0.42, 0.385]), rows([1.10, 1.6, 2.28], [0, 0, 0], [0.47, 0.44, 0.395])], [0.02, 0.03], (1.10, 2.28), "carbon", ends=(0.01, 0.008))); c.add(rbox((0, 0.312, 2.282), (0.098, 0.120, 0.012), 0.008, "black")); c.add(rbox((0, 0.312, 2.290), (0.078, 0.100, 0.008), 0.004, "rain")); ramp(c, 1.36, 2.26, 0.47, 0.34, 7, 0.05)
    # --- Rear wing: two elements like a gull's wings, on plates that sweep inwards on their way down.
    g = lambda u: 0.046 * abs(u) ** 1.7; wv = lambda u: 0.014 * np.cos(abs(u) * np.pi * 2)
    c.add(wing([(u * 0.548, 0.742 + g(u), 1.972 + wv(u), 0.335, 0.335) for u in np.linspace(-1, 1, 17)], "paint", 0.085, 0.075, 20, True, 41), 2); c.add(wing([(u * 0.548, 0.862 + g(u), 2.300 + wv(u) * 0.5, 0.205, 0.40) for u in np.linspace(-1, 1, 17)], "acc_b", 0.085, 0.07, 18, True, 41), 4)
    r = [(0.170, 0.425, 2.020, 2.130), (0.340, 0.428, 1.930, 2.215), (0.480, 0.435, 1.800, 2.275), (0.570, 0.452, 1.735, 2.310), (0.660, 0.492, 1.770, 2.350), (0.735, 0.528, 1.880, 2.360), (0.790, 0.541, 1.975, 2.370), (0.840, 0.546, 2.085, 2.365)]; c.pair(blade(r, "paint", 0.012, 34, 11), 2); c.pair(prism(shape([(2.10, 0.800), (2.26, 0.815), (2.44, 0.905), (2.50, 0.985), (2.36, 0.975), (2.24, 0.925)], 0.012), 0.500, 0.507, "x", "carbon", 0.002), 2)
    line = lambda lo, hi: [(x + 0.002, y, z1 - 0.002) for y, x, _, z1 in r if lo <= y <= hi]; c.pair(tube(line(0.60, 0.80), 0.0065, "tail", 8, 12), 2); c.pair(tube(line(0.16, 0.50), 0.0065, "tail", 8, 12), 2)
    c.add(wing([(u * 0.440, 0.500 + 0.02 * u * u, 1.985, 0.17, 0.20) for u in np.linspace(-1, 1, 7)], "carbon", 0.10, 0.07, 14, True, 15), 2); c.pair(prism(shape([(1.94, 0.36), (2.16, 0.355), (2.235, 0.772), (2.115, 0.745)], 0.012), 0.050, 0.060, "x", "carbon", 0.002), 2)
    return c
