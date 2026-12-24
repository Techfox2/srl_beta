"""The second body of the stock car: a pickup. Tall bonnet, short cab, and a load bed under a hard cover that has never carried anything."""
from parts import *
from cabin import cabin
from stock import WHEELS, ZF, ZR, R
BODY = True


def pipes(c):
    """Two pipes in front of the rear wheel, on both sides."""
    for i in range(2):
        z = 0.60 + i * 0.115; c.cut(lathe([(0.80, 0), (1.2, 0), (1.2, 0.049), (0.80, 0.049)], "black", 28, "x", (0, 0.175, z))); c.cut(lathe([(-1.2, 0), (-0.80, 0), (-0.80, 0.049), (-1.2, 0.049)], "black", 28, "x", (0, 0.175, z)))
        c.pair(lathe([(0.78, 0.036), (0.972, 0.036), (0.972, 0.042), (0.78, 0.042)], "titan", 28, "x", (0, 0.175, z))); c.pair(lathe([(0.80, 0), (0.84, 0), (0.84, 0.037), (0.80, 0.037)], "well", 20, "x", (0, 0.175, z)))


def net(c, top, sw):
    """The net in the window on the driver's side."""
    n = Manifold(); x0, y0, x1, y1 = sw.bounds
    for y in np.arange(y0 + 0.03, y1, 0.047): n += (top(0.02, "black") - top(0.0235, "black")) ^ prism(sw.buffer(-0.01).intersection(strip([(x0, y), (x1, y)], 0.017)), -1.0, -0.4, "x", "black")
    for x in np.arange(x0 + 0.20, x1, 0.14): n += (top(0.02, "black") - top(0.0235, "black")) ^ prism(sw.buffer(-0.01).intersection(strip([(x, y0), (x, y1)], 0.017)), -1.0, -0.4, "x", "black")
    c.add(n, 6)


def wing_mirrors(c, x, y, z, foot):
    m = loft([[(0, 0, -0.045), (0.09, 0, -0.045)], [(0, 0.085, -0.045)], [(0, 0.085, 0.045)], [(0, 0, 0.055)]], [0.03, 0.03], (-0.055, 0.05), "acc_a", ends=(0.05, 0.006), step=0.01, cap=4)
    c.pair(move(m, (x, y, z), (0, 0.10, 0)), 3); c.pair(rbox((x, y + 0.003, z + 0.049), (0.15, 0.072, 0.004), 0.02, "mirror"), 3); c.pair(tube([foot, (x - 0.035, y - 0.04, z + 0.01)], 0.012, "black", 8, smooth=False, ry=0.02), 3)


def splitter(c):
    c.add(prism(shape([(-0.52, -2.50), (0.52, -2.50), (0.80, -2.42), (0.935, -2.22), (0.95, -1.90), (0.95, -1.80), (-0.95, -1.80), (-0.95, -1.90), (-0.935, -2.22), (-0.80, -2.42)], 0.05), 0.066, 0.082, "y", "carbon", 0.003), 1)
    for x in (0.30, 0.62): c.pair(tube([(x, 0.08, -2.47), (x, 0.17, -2.36)], 0.0045, "metal", 6, smooth=False), 1)
    c.pair(prism(shape([(-0.93, 0.062), (1.00, 0.062), (1.00, 0.13), (-0.93, 0.13)], 0.01), 0.925, 0.952, "x", "carbon", 0.004))


def build():
    c = Car(); c.closed = True; O = [0] * 10
    def warp(p):
        p = p.copy(); w = ss(-1.80, -2.42, p[:, 2]); u = np.abs(p[:, 0]) / 0.95; p[:, 2] += w * (0.12 * u ** 3.0 + 0.05 * ss(0.45, 0.80, p[:, 1])); v = ss(2.1, 2.46, p[:, 2]); p[:, 2] -= v * (0.035 * u ** 4 + 0.05 * ss(0.50, 0.25, p[:, 1]))
        b = ss(-0.66, -1.0, p[:, 2]) * ss(-2.36, -1.8, p[:, 2]) * ss(0.6, 0.75, p[:, 1]); p[:, 1] += b * 0.034 * (1 - ss(0.33, 0.41, np.abs(p[:, 0]))); d = ss(-0.95, -0.55, p[:, 2]) * ss(1.0, 0.6, p[:, 2]) * ss(0.84, 0.66, p[:, 1]) * ss(0.18, 0.32, p[:, 1]); p[:, 0] -= np.sign(p[:, 0]) * d * 0.020
        return flare(p, [(ZF, R, 0.036, 0.43, 0.53), (ZR, R, 0.036, 0.43, 0.54)])
    zs = [-2.42, -2.2, -1.36, -0.75, 0.0, 0.72, 0.98, 1.43, 2.0, 2.46]; row = lambda x, y: list(zip(zs, x, y)); yb = [0.15, 0.12] + [0.10] * 6 + [0.13, 0.20]
    keys = [row(O, yb), row([0.87, 0.91, 0.935, 0.93, 0.93, 0.93, 0.93, 0.935, 0.92, 0.89], yb), row([0.925, 0.96, 0.968, 0.955, 0.952, 0.955, 0.960, 0.970, 0.960, 0.935], [0.38, 0.40, 0.42, 0.43, 0.43, 0.43, 0.44, 0.46, 0.48, 0.49]),
            row([0.895, 0.935, 0.950, 0.945, 0.942, 0.945, 0.952, 0.955, 0.948, 0.925], [0.735, 0.785, 0.850, 0.875, 0.885, 0.895, 0.955, 0.975, 0.980, 0.975]), row([0.80, 0.83, 0.845, 0.85, 0.85, 0.855, 0.875, 0.878, 0.872, 0.855], [0.775, 0.825, 0.890, 0.915, 0.922, 0.930, 0.995, 1.015, 1.020, 1.015]),
            row(O, [0.800, 0.850, 0.912, 0.938, 0.940, 0.945, 1.005, 1.025, 1.030, 1.025])]
    hull = c.skin(Skin(keys, [0.035, 0.13, 0.040, 0.040], (-2.42, 2.46), crown=[0, 0, 0.004, 0, 0.004], ends=(0.040, 0.025), warp=warp, ns=[8, 6, 6, 3, 12]))
    def roof(p): p = p.copy(); t = ss(1.05, 1.28, p[:, 1]); p[:, 1] += t * (0.026 * (1 - (p[:, 0] / 0.62) ** 2) - 0.035 * ((p[:, 2] - 0.34) / 0.45) ** 2); return p
    top = c.skin(Skin([[(0.80, 0, -0.98), (0.92, 0, -0.78), (1.285, 0, -0.10)], [(0.80, 0.80, -0.80), (0.92, 0.770, -0.60), (1.285, 0.600, 0.0)], [(0.80, 0.83, 0.30), (0.92, 0.81, 0.30), (1.285, 0.620, 0.32)], [(0.80, 0.81, 0.88), (0.94, 0.785, 0.86), (1.285, 0.595, 0.72)], [(0.80, 0, 0.93), (0.94, 0, 0.91), (1.285, 0, 0.77)]],
                      [0.10, 0.6, 0.09], (0.80, 1.285), axis="y", crown=[0.03, 0, 0, 0.012], ends=(0.01, 0.050), warp=roof, step=0.018, ns=[12, 8, 10, 10], cap=12))
    for z in (ZF, ZR): c.cut(both(lathe([(0.56, 0), (1.3, 0), (1.3, 0.402), (0.56, 0.402)], "well", 72, "x", (0, 0.352, z))))
    c.cut(top(0.028, "cabin") ^ prism(sg.box(-0.9, 0.72, 0.84, 1.4), -1, 1, "x", "cabin")); c.cut(hull(0.035, "cabin") ^ prism(sg.box(-0.72, 0.16, 0.80, 1.2), -1, 1, "x", "cabin"))
    ws = shape([(-0.665, 0.932), (0.665, 0.932), (0.540, 1.252), (-0.540, 1.252)], 0.045); sw = shape([(-0.50, 0.938), (-0.050, 1.245), (0.565, 1.245), (0.635, 0.942)], 0.028); glaze(c, top, ws, "z", -1.2, 0.25); glaze(c, top, shape([(-0.64, 1.035), (0.64, 1.035), (0.53, 1.235), (-0.53, 1.235)], 0.04), "z", 0.55, 1.2); glaze(c, top, sw, "x", 0.4, 1.0); banner(c, top, ws, 1.170)
    l = [(-0.525, 0.905), (-0.555, 0.60), (-0.54, 0.24), (0.61, 0.24), (0.700, 0.60), (0.690, 0.920)]; c.seam(l, "x", 0.6, 1.2); c.cut(flip(prism(strip(l, 0.0045), 0.6, 1.2, "x", "gap")) - c.inner(0.012, "gap"))
    c.recess(both(prism(strip([(0.935, 0.12), (0.935, 1.05)], 0.012), 0.6, 1.2, "x", "gap")), 0.030, "gap"); c.seam([(-0.80, -0.78), (-0.80, -1.2), (-0.77, -2.10), (-0.66, -2.24), (0.66, -2.24), (0.77, -2.10), (0.80, -1.2), (0.80, -0.78)], "y", 0.6, 1.05)
    c.recess(both(prism(strip([(-1.88, 0.13), (-1.94, 0.80)], 0.0045), 0.6, 1.2, "x", "gap")), 0.012, "gap"); c.recess(both(prism(strip([(1.92, 0.14), (1.92, 0.94)], 0.0045), 0.6, 1.2, "x", "gap")), 0.012, "gap")
    # The bed: a hard cover in ribs, a rail on either side, hinges at the front.
    bed = shape([(-0.785, 1.00), (0.785, 1.00), (0.785, 2.33), (-0.785, 2.33)], 0.035); c.recess(prism(bed, 0.8, 1.3, "y", "black"), 0.040, "black")
    for k in range(10): z = 1.035 + k * 0.128; c.add((hull(0.012, "carbon") - hull(0.045, "carbon")) ^ prism(shape([(-0.77, z), (0.77, z), (0.77, z + 0.110), (-0.77, z + 0.110)], 0.008).intersection(bed), 0.8, 1.3, "y", "carbon"))
    for s in (1, -1): c.add(tube([(s * 0.845, 1.000, 1.04), (s * 0.845, 1.058, 1.10), (s * 0.845, 1.062, 1.60), (s * 0.845, 1.058, 2.16), (s * 0.845, 1.000, 2.22)], 0.0125, "acc_b", 10)); [c.add(rbox((s * 0.845, 1.036, z), (0.022, 0.05, 0.030), 0.004, "black")) for z in (1.40, 1.80)]
    # Nose: one tall frame from lamp to lamp, bars across it, a name plate that says nothing; a bumper like a shelf.
    g = shape([(-0.52, 0.445), (0.52, 0.445), (0.585, 0.600), (0.535, 0.745), (-0.535, 0.745), (-0.585, 0.600)], 0.030); c.recess(prism(g, -2.8, -2.0, "z", "black"), 0.13, "black"); c.add((hull(0.045, "mesh") - hull(0.049, "drop")) ^ hexmesh(g.buffer(0.01), -2.3, 0.025, 0.003, "z", 1.0)); c.add((hull(-0.006, "acc_b") - hull(0.030, "acc_b")) ^ prism(g.buffer(0.010).difference(g.buffer(-0.016)), -2.8, -2.0, "z", "acc_b"))
    c.add((hull(0.000, "acc_b") - hull(0.045, "acc_b")) ^ prism(shape([(-0.575, 0.585), (0.575, 0.585), (0.575, 0.618), (-0.575, 0.618)], 0.004), -2.8, -2.0, "z", "acc_b")); c.add((hull(-0.010, "black") - hull(0.040, "black")) ^ prism(shape([(-0.13, 0.560), (0.13, 0.560), (0.15, 0.602), (0.13, 0.644), (-0.13, 0.644), (-0.15, 0.602)], 0.01), -2.8, -2.0, "z", "black"))
    low = shape([(-0.60, 0.185), (0.60, 0.185), (0.64, 0.275), (0.56, 0.360), (-0.56, 0.360), (-0.64, 0.275)], 0.025); grille(c, hull, low, -2.8, -1.9, 0.28, 0.025, 0.014)
    for s in (1, -1):
        f = (lambda q: q) if s > 0 else flip; t = lambda q, m: f(prism(q, -2.8, -1.8, "z", m)); lamp = shape([(0.615, 0.470), (0.870, 0.480), (0.900, 0.600), (0.870, 0.735), (0.580, 0.745), (0.635, 0.600)], 0.012); c.recess(t(lamp, "gloss"), 0.060, "gloss"); c.add((hull(0.0002, "lens") - hull(0.0027, "drop")) ^ t(lamp.buffer(-0.0015), "drop"))
        c.add((hull(0.020, "strip") - hull(0.034, "strip")) ^ t(strip([(0.845, 0.500), (0.870, 0.600), (0.845, 0.715), (0.650, 0.722)], 0.011).intersection(lamp.buffer(-0.004)), "strip"))
        for y in (0.535, 0.605, 0.675): c.add((hull(0.022, "chrome") - hull(0.050, "chrome")) ^ t(shape([(0.672, y - 0.024), (0.800, y - 0.022), (0.806, y + 0.024), (0.668, y + 0.026)], 0.008), "chrome")); c.add((hull(0.017, "head") - hull(0.030, "head")) ^ t(shape([(0.695, y - 0.012), (0.780, y - 0.011), (0.782, y + 0.013), (0.693, y + 0.014)], 0.005), "head"))
        c.add(tube([(s * 0.48, 0.405, -2.26), (s * 0.48, 0.405, -2.385), (s * 0.48, 0.380, -2.40), (s * 0.48, 0.358, -2.385), (s * 0.48, 0.358, -2.26)], 0.0085, "red", 8))
        v = shape([(s * 0.12, -1.60), (s * 0.30, -1.56), (s * 0.30, -1.20), (s * 0.12, -1.24)], 0.02); c.recess(prism(v, 0.6, 1.2, "y", "black"), 0.05, "black"); [c.add((hull(0.0, "acc_a") - hull(0.03, "acc_a")) ^ prism(sg.Polygon([(s * 0.118, z), (s * 0.302, z + 0.02), (s * 0.302, z + 0.042), (s * 0.118, z + 0.022)]).intersection(v.buffer(0.002)), 0.6, 1.2, "y", "acc_a")) for z in np.arange(-1.59, -1.26, 0.062)]
        for x, z in ((0.62, -2.12), (0.72, -0.95)): c.add((hull(-0.004, "metal") - hull(0.004, "metal")) ^ prism(sg.Point(s * x, z).buffer(0.017, quad_segs=5), 0.6, 1.1, "y", "metal"))
        # Tail: a tall lamp in each corner.
        b = shape([(s * 0.775, 0.620), (s * 0.900, 0.620), (s * 0.895, 0.930), (s * 0.780, 0.930)], 0.018); c.recess(prism(b, 2.0, 2.8, "z", "gloss"), 0.040, "gloss"); c.add((hull(0.004, "tail") - hull(0.036, "tail")) ^ prism(b.buffer(-0.010).difference(b.buffer(-0.032)), 2.0, 2.8, "z", "tail")); c.add((hull(0.010, "redlens") - hull(0.036, "redlens")) ^ prism(b.buffer(-0.038), 2.0, 2.8, "z", "redlens"))
    # The tailgate, and what is pressed into it.
    c.recess(prism(strip([(-0.755, 0.985), (-0.755, 0.575), (0.755, 0.575), (0.755, 0.985)], 0.006), 2.0, 2.8, "z", "gap"), 0.014, "gap"); gl, wid = glyphs("NO TOWING", 0.105)
    from shapely.affinity import translate, scale as scaled
    for p, _ in gl: q = scaled(translate(p, -wid / 2, 0.735), -1, 1, origin=(0, 0)); c.add((hull(-0.004, "acc_c") - hull(0.006, "acc_c")) ^ prism(scaled(q, -1, 1, origin=(0, 0)).simplify(0.0006), 2.2, 2.8, "z", "acc_c"))
    dl = shape([(-0.84, 0.10), (0.84, 0.10), (0.80, 0.335), (-0.80, 0.335)], 0.05); c.recess(prism(dl, 2.1, 2.8, "z", "black"), 0.24, "black"); diffuser(c, hull, 1.86, 2.44, 0.835, 0.17, 7, 0.335, 0.075, 0.01); floor(c, hull, 0.066, (-2.45, 1.88), ((ZF, 0.42), (ZR, 0.42)), high=0.24); c.add((hull(-0.012, "black") - hull(0.030, "black")) ^ prism(shape([(-0.86, 0.395), (0.86, 0.395), (0.86, 0.510), (-0.86, 0.510)], 0.02), 2.1, 2.8, "z", "black"))
    # Spoiler on the edge of the tailgate.
    sp = shape([(-0.86, 0), (0.86, 0), (0.835, 0.150), (-0.835, 0.150)], 0.012); c.add(move(prism(sp, -0.004, 0.004, "z", "carbon", 0.0015), (0, 1.018, 2.395), (0.40, 0, 0)), 2); [c.add(tube([(x, 1.015, 2.30), (x, 1.108, 2.425)], 0.005, "metal", 6, smooth=False), 2) for x in (-0.64, -0.21, 0.21, 0.64)]
    splitter(c); pipes(c); net(c, top, sw); c.add(tube([(0, 1.30, 0.60), (0, 1.44, 0.645)], 0.0022, "black", 5, smooth=False)); [c.recess(prism(strip([(x - 0.19, 0.36), (x + 0.19, 0.36), (x + 0.19, 0.54), (x - 0.19, 0.54)], 0.004, True), 1.1, 1.4, "y", "gap"), 0.008, "gap") for x in (0.27, -0.27)]
    fc = sg.Point(1.62, 0.84).buffer(0.052); c.cut(flip(prism(strip(list(fc.exterior.coords), 0.004), 0.7, 1.2, "x", "gap")) - c.inner(0.008, "gap")); c.add(flip((hull(0.001, "metal") - hull(0.008, "metal")) ^ prism(fc.buffer(-0.012).difference(fc.buffer(-0.022)), 0.7, 1.2, "x", "metal")))
    wing_mirrors(c, 0.905, 1.030, -0.40, (0.785, 0.910, -0.375)); cabin(c, x=-0.34, z=0.36, y=0.17, roof=1.275, dash=-0.40, belt=0.90, hw=0.72, hood_top=1.20, back=0.40)
    return c
