"""The third body of the stock car: a fastback with wide hips, a bonnet as long as a jetty with a scoop on it, and four round lamps in one dark mouth."""
from parts import *
from cabin import cabin
from stock import WHEELS, ZF, ZR, R
from stock_b import net, pipes, splitter, wing_mirrors
BODY = True


def build():
    c = Car(); c.closed = True; O = [0] * 10
    def warp(p):
        p = p.copy(); w = ss(-1.85, -2.42, p[:, 2]); u = np.abs(p[:, 0]) / 0.95; p[:, 2] += w * (0.09 * u ** 3.0 - 0.055 * ss(0.36, 0.62, p[:, 1])); v = ss(2.0, 2.46, p[:, 2]); p[:, 2] -= v * (0.06 * u ** 3 - 0.02 * ss(0.6, 0.9, p[:, 1]) + 0.06 * ss(0.50, 0.25, p[:, 1]))
        # Bonnet: a long dome that narrows towards the nose. The flank swings in at the door and out again over the hips.
        b = ss(-0.62, -1.0, p[:, 2]) * ss(-2.40, -1.7, p[:, 2]) * ss(0.55, 0.7, p[:, 1]); half = 0.30 + 0.10 * ss(-2.3, -0.8, p[:, 2]); p[:, 1] += b * 0.030 * (1 - ss(half, half + 0.07, np.abs(p[:, 0])))
        d = ss(-0.80, 0.05, p[:, 2]) * ss(0.95, 0.35, p[:, 2]) * ss(0.94, 0.66, p[:, 1]) * ss(0.14, 0.34, p[:, 1]); p[:, 0] -= np.sign(p[:, 0]) * d * 0.052
        return flare(p, [(ZF, R, 0.032, 0.43, 0.54), (ZR, R, 0.040, 0.43, 0.58)])
    zs = [-2.42, -2.2, -1.36, -0.75, 0.0, 0.6, 1.0, 1.43, 2.0, 2.46]; row = lambda x, y: list(zip(zs, x, y)); yb = [0.15, 0.12] + [0.10] * 6 + [0.13, 0.20]
    keys = [row(O, yb), row([0.86, 0.90, 0.935, 0.93, 0.92, 0.925, 0.935, 0.94, 0.92, 0.87], yb), row([0.905, 0.945, 0.970, 0.955, 0.945, 0.955, 0.975, 0.985, 0.965, 0.915], [0.36, 0.38, 0.41, 0.42, 0.42, 0.43, 0.46, 0.50, 0.53, 0.55]),
            row([0.875, 0.915, 0.945, 0.935, 0.920, 0.930, 0.955, 0.968, 0.945, 0.895], [0.640, 0.685, 0.765, 0.800, 0.815, 0.835, 0.885, 0.925, 0.925, 0.895]), row([0.78, 0.81, 0.835, 0.835, 0.83, 0.835, 0.855, 0.865, 0.845, 0.80], [0.680, 0.725, 0.805, 0.842, 0.858, 0.880, 0.930, 0.968, 0.968, 0.935]),
            row(O, [0.700, 0.748, 0.830, 0.872, 0.890, 0.900, 0.925, 0.950, 0.960, 0.940])]
    hull = c.skin(Skin(keys, [0.035, 0.16, 0.050, 0.055], (-2.42, 2.46), crown=[0, 0, 0.005, 0, 0.005], ends=(0.040, 0.030), warp=warp, ns=[8, 7, 7, 4, 12]))
    def roof(p): p = p.copy(); t = ss(0.98, 1.215, p[:, 1]); q = p[:, 2] - 0.16; p[:, 1] += t * (0.028 * (1 - (p[:, 0] / 0.60) ** 2) - np.where(q > 0, 0.050 * (q / 0.55) ** 2, 0.035 * (q / 0.35) ** 2)); return p
    top = c.skin(Skin([[(0.76, 0, -0.98), (0.875, 0, -0.76), (1.215, 0, -0.08)], [(0.76, 0.79, -0.78), (0.875, 0.755, -0.56), (1.215, 0.565, 0.02)], [(0.76, 0.82, 0.30), (0.875, 0.79, 0.30), (1.215, 0.580, 0.28)], [(0.76, 0.76, 2.05), (0.945, 0.700, 1.72), (1.215, 0.520, 0.58)], [(0.76, 0, 2.38), (0.945, 0, 2.02), (1.215, 0, 0.66)]],
                      [0.10, 0.7, 0.13], (0.76, 1.215), axis="y", crown=[0.035, 0, 0.004, 0.030], ends=(0.01, 0.055), warp=roof, step=0.016, ns=[12, 9, 12, 10], cap=12))
    for z in (ZF, ZR): c.cut(both(lathe([(0.56, 0), (1.3, 0), (1.3, 0.402), (0.56, 0.402)], "well", 72, "x", (0, 0.352, z))))
    c.cut(top(0.028, "cabin") ^ prism(sg.box(-0.9, 0.72, 1.45, 1.4), -1, 1, "x", "cabin")); c.cut(hull(0.035, "cabin") ^ prism(sg.box(-0.72, 0.16, 0.98, 1.2), -1, 1, "x", "cabin"))
    ws = shape([(-0.655, 0.890), (0.655, 0.890), (0.505, 1.188), (-0.505, 1.188)], 0.045); sw = shape([(-0.48, 0.892), (-0.055, 1.178), (0.46, 1.178), (0.60, 0.915)], 0.028); glaze(c, top, ws, "z", -1.2, 0.2); glaze(c, top, sw, "x", 0.4, 1.0); banner(c, top, ws, 1.110)
    # The rear window lies almost flat, between two buttresses, under slats.
    rw = shape([(-0.52, 0.76), (0.52, 0.76), (0.60, 1.62), (-0.60, 1.62)], 0.05); c.recess(prism(rw, 0.8, 1.4, "y", "black"), 0.035, "black"); [c.add((top(-0.012, "black") - top(0.022, "black")) ^ prism(sg.box(-0.62, z, 0.62, z + 0.066).intersection(rw.buffer(0.006)), 0.8, 1.4, "y", "black")) for z in np.arange(0.79, 1.60, 0.135)]
    qw = shape([(0.66, 0.945), (0.575, 1.135), (0.680, 1.120), (1.02, 0.985)], 0.015); c.recess(both(prism(qw, 0.4, 1.0, "x", "black")), 0.030, "black"); [c.add((top(-0.003, "acc_a") - top(0.024, "acc_a")) ^ both(prism(strip([(z, 0.93), (z - 0.10, 1.15)], 0.020).intersection(qw.buffer(0.002)), 0.4, 1.0, "x", "acc_a"))) for z in np.arange(0.70, 1.05, 0.062)]
    l = [(-0.505, 0.865), (-0.535, 0.60), (-0.52, 0.24), (0.61, 0.24), (0.665, 0.60), (0.635, 0.890)]; c.seam(l, "x", 0.6, 1.2); c.cut(flip(prism(strip(l, 0.0045), 0.6, 1.2, "x", "gap")) - c.inner(0.012, "gap")); c.seam([(-0.79, -0.76), (-0.79, -1.2), (-0.74, -2.05), (-0.66, -2.26), (0.66, -2.26), (0.74, -2.05), (0.79, -1.2), (0.79, -0.76)], "y", 0.55, 1.0); c.seam([(-0.70, 1.98), (-0.72, 2.32), (0.72, 2.32), (0.70, 1.98), (-0.70, 1.98)], "y", 0.8, 1.1)
    for z0, z1, y0, y1 in ((-1.86, -1.94, 0.13, 0.68), (1.90, 2.02, 0.14, 0.90)): c.recess(both(prism(strip([(z0, y0), (z0, (y0 + y1) / 2), (z1, y1)], 0.0045), 0.6, 1.2, "x", "gap")), 0.012, "gap")
    # Nose: one dark mouth from side to side, the lamps in its corners; an apron underneath.
    g = shape([(-0.845, 0.452), (0.845, 0.452), (0.830, 0.625), (0.40, 0.632), (0.0, 0.612), (-0.40, 0.632), (-0.830, 0.625)], 0.022); c.recess(prism(g, -2.8, -2.0, "z", "black"), 0.095, "black"); c.add((hull(0.055, "mesh") - hull(0.059, "drop")) ^ hexmesh(shape([(-0.50, 0.45), (0.50, 0.45), (0.50, 0.64), (-0.50, 0.64)]), -2.3, 0.021, 0.0026, "z", 1.0)); c.add((hull(-0.004, "chrome") - hull(0.022, "chrome")) ^ prism(g.buffer(0.006).difference(g.buffer(-0.008)), -2.8, -2.0, "z", "chrome")); c.add((hull(0.010, "acc_b") - hull(0.05, "acc_b")) ^ prism(shape([(-0.030, 0.46), (0.030, 0.46), (0.022, 0.61), (-0.022, 0.61)], 0.004), -2.8, -2.0, "z", "acc_b"))
    grille(c, hull, shape([(-0.62, 0.185), (0.62, 0.185), (0.66, 0.280), (0.58, 0.362), (-0.58, 0.362), (-0.66, 0.280)], 0.028), -2.8, -1.9, 0.28, 0.024, 0.014)
    for s in (1, -1):
        f = (lambda q: q) if s > 0 else flip; t = lambda q, m: f(prism(q, -2.8, -1.9, "z", m))
        for x in (0.580, 0.735): o = sg.Point(x, 0.540); c.add((hull(0.010, "chrome") - hull(0.085, "chrome")) ^ t(o.buffer(0.066, quad_segs=12).difference(o.buffer(0.057, quad_segs=12)), "chrome")); c.add((hull(0.036, "strip") - hull(0.085, "strip")) ^ t(o.buffer(0.057, quad_segs=12).difference(o.buffer(0.047, quad_segs=12)), "strip")); c.add((hull(0.030, "head") - hull(0.085, "head")) ^ t(o.buffer(0.026, quad_segs=10), "head")); c.add((hull(0.050, "chrome") - hull(0.085, "chrome")) ^ t(o.buffer(0.047, quad_segs=12).difference(o.buffer(0.026, quad_segs=10)), "chrome"))
        for x, z in ((0.60, -2.12), (0.70, -0.95)): c.add((hull(-0.004, "metal") - hull(0.004, "metal")) ^ prism(sg.Point(s * x, z).buffer(0.017, quad_segs=5), 0.55, 1.1, "y", "metal"))
        # Gills behind the front wheel; three upright lamps on either side of the tail.
        for i in range(3): z = -0.80 + i * 0.075; c.recess(f(prism(shape([(z, 0.50), (z + 0.034, 0.50), (z + 0.010, 0.70), (z - 0.024, 0.70)], 0.006), 0.6, 1.2, "x", "black")), 0.045, "black")
        for i in range(3): x = s * (0.440 + i * 0.150); b = shape([(x - 0.056, 0.690), (x + 0.056, 0.690), (x + 0.056, 0.842), (x - 0.056, 0.842)], 0.012); c.recess(prism(b, 2.0, 2.8, "z", "gloss"), 0.034, "gloss"); c.add((hull(0.006, "tail") - hull(0.032, "tail")) ^ prism(shape([(x - 0.044, 0.700), (x + 0.044, 0.700), (x + 0.044, 0.832), (x - 0.044, 0.832)], 0.008), 2.0, 2.8, "z", "tail"))
    c.add((hull(-0.004, "metal") - hull(0.006, "metal")) ^ prism(sg.Point(0, 0.765).buffer(0.062, quad_segs=14), 2.2, 2.8, "z", "metal")); c.add((hull(-0.0045, "black") - hull(0.006, "black")) ^ prism(sg.Point(0, 0.765).buffer(0.048, quad_segs=14), 2.2, 2.8, "z", "black"))
    # The scoop breathes over the bonnet.
    sc = loft([[(-1.62, 0, 0.78), (-1.02, 0, 0.82)], [(-1.62, 0.225, 0.78), (-1.02, 0.200, 0.82)], [(-1.62, 0.200, 0.940), (-1.02, 0.150, 0.905)], [(-1.62, 0, 0.952), (-1.02, 0, 0.912)]], [0.02, 0.035], (-1.62, -1.02), "black", ends=(0.008, 0.07)); c.add(sc - prism(shape([(-0.178, 0.868), (0.178, 0.868), (0.166, 0.930), (-0.166, 0.930)], 0.015), -1.9, -1.42, "z", "black")); c.add(rbox((0, 0.899, -1.60), (0.006, 0.060, 0.10), 0.002, "metal"))
    dl = shape([(-0.82, 0.10), (0.82, 0.10), (0.78, 0.335), (-0.78, 0.335)], 0.05); c.recess(prism(dl, 2.1, 2.8, "z", "black"), 0.24, "black"); diffuser(c, hull, 1.86, 2.44, 0.815, 0.17, 7, 0.335, 0.075, 0.01); floor(c, hull, 0.066, (-2.45, 1.88), ((ZF, 0.42), (ZR, 0.42)), high=0.24)
    # Spoiler: a wedge that grows out of the tail, and a blade on it.
    c.add(prism(shape([(2.10, 0.945), (2.44, 0.925), (2.485, 1.055), (2.455, 1.060)], 0.006), -0.80, 0.80, "x", "acc_b", 0.004), 2); sp = shape([(-0.79, 0), (0.79, 0), (0.77, 0.085), (-0.77, 0.085)], 0.012); c.add(move(prism(sp, -0.004, 0.004, "z", "carbon", 0.0015), (0, 1.045, 2.462), (0.32, 0, 0)), 2)
    splitter(c); pipes(c); net(c, top, sw); c.add(tube([(0, 1.235, 0.50), (0, 1.37, 0.545)], 0.0022, "black", 5, smooth=False))
    fc = sg.Point(1.30, 0.855).buffer(0.050); c.cut(flip(prism(strip(list(fc.exterior.coords), 0.004), 0.7, 1.2, "x", "gap")) - c.inner(0.008, "gap")); c.add(flip((hull(0.001, "metal") - hull(0.008, "metal")) ^ prism(fc.buffer(-0.012).difference(fc.buffer(-0.022)), 0.7, 1.2, "x", "metal")))
    wing_mirrors(c, 0.890, 0.985, -0.40, (0.765, 0.865, -0.375)); cabin(c, x=-0.34, z=0.36, y=0.17, roof=1.215, dash=-0.40, belt=0.875, hw=0.70, hood_top=1.20, back=0.95)
    return c
