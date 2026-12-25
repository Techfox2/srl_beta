"""SRL Zenith: what a child draws when somebody says "fast". One seat in the middle, a turbine behind it, rear wheels as high as a table. Three bodies on the same car:
a: a needle with a glass bubble, two fins and a nozzle. b: a shark, with teeth, gills and an engine that did not fit under anything. c: a ray, flat as a fish, wings from the front wheels to the back, and a tail."""
from parts import *
from cabin import seat, steering, harness
from dome import Dome
from openwheel import suspension

ZF, ZR, RF, RR, XF, XR = -1.68, 1.46, 0.345, 0.405, 0.86, 0.84


def driver(c, z, y, dash):
    """A seat, a wheel, a screen as wide as the bubble allows."""
    add = lambda m: c.add(m, 6); add(seat(0, y, z)); add(harness(0, y, z)); c.add(steering(y + 0.50, z - 0.47, 0, 0.30), 5); c.wheel = (0, y + 0.50, z - 0.47, 0.30); c.driver = (0, y, z)
    add(rbox((0, y + 0.52, dash), (0.50, 0.10, 0.10), 0.03, "cabin", (0.3, 0, 0))); add(rbox((0, y + 0.55, dash + 0.055), (0.34, 0.075, 0.006), 0.004, "screen", (0.3, 0, 0))); add(both(rbox((0.235, y + 0.36, z - 0.20), (0.05, 0.05, 0.60), 0.018, "cabin")))


def fan(c, x, y, z, r, blades=13, mat="titan", way=1):
    """Compressor blades behind an intake, and the hub in the middle."""
    for i in range(blades): c.add(rbox((0, r * 0.52, 0), (0.030, r * 0.92, 0.006), 0.002, mat, (0, 0.75 * way, 0)).rotate([0, 0, 360 * i / blades]).translate([x, y, z]))
    c.add(lathe([(z - 0.10, 0.0), (z - 0.085, r * 0.10), (z - 0.03, r * 0.22), (z + 0.03, r * 0.24), (z + 0.03, 0)], "acc_c", 28, "z", (x, y, 0)))


def nozzle(c, x, y, z0, z1, r0, r1, petals=18):
    """Where the turbine breathes out: petals of heat-blued metal and a ring that glows."""
    c.add(lathe([(z0, r0 - 0.02), (z0, r0), (z0 + 0.05, r0 * 1.01), (z1, r1), (z1, r1 - 0.010), (z0 + 0.05, r0 - 0.022)], "titan", 72, "z", (x, y, 0)))
    for i in range(petals): c.add(rbox((0, (r0 + r1) / 2 + 0.004, (z0 + z1) / 2 + 0.02), (0.007, 0.012, z1 - z0 - 0.05), 0.002, "dark", (np.arctan2(r0 - r1, z1 - z0), 0, 0)).rotate([0, 0, 360 * i / petals]).translate([x, y, 0]))
    c.add(lathe([(z0 + 0.02, 0), (z0 + 0.02, r0 - 0.024), (z0 + 0.03, r0 - 0.024), (z0 + 0.03, 0)], "well", 48, "z", (x, y, 0))); c.add(lathe([(z0 + 0.035, r0 * 0.52), (z0 + 0.035, r0 * 0.80), (z0 + 0.050, r0 * 0.80), (z0 + 0.050, r0 * 0.52)], "screen", 60, "z", (x, y, 0))); c.add(lathe([(z0 + 0.03, 0), (z0 + 0.03, r0 * 0.30), (z0 + 0.12, r0 * 0.16), (z0 + 0.19, 0.0)], "titan", 32, "z", (x, y, 0)))


def suckers(c, z=0.62, x=0.33, r=0.20, y=0.066):
    """The two fans in the floor that hold the car down. From behind and from the pit wall you see them turn."""
    for s in (1, -1): c.add(lathe([(y - 0.012, r - 0.012), (y - 0.012, r), (y + 0.05, r), (y + 0.05, r - 0.012)], "metal", 40, "y", (s * x, 0, z)))


def dart():
    c = Car(); c.closed = True; O = [0] * 12
    zs = [-2.56, -2.25, -1.68, -1.2, -0.75, -0.3, 0.2, 0.7, 1.1, 1.46, 1.9, 2.12]; row = lambda x, y: list(zip(zs, x, y)); yb = [0.150, 0.120, 0.095, 0.085, 0.078, 0.075, 0.075, 0.075, 0.085, 0.105, 0.17, 0.235]
    hull = c.skin(Skin([row(O, yb), row([0.05, 0.13, 0.225, 0.30, 0.36, 0.40, 0.42, 0.42, 0.38, 0.33, 0.27, 0.23], yb), row([0.09, 0.20, 0.315, 0.39, 0.455, 0.50, 0.525, 0.525, 0.47, 0.41, 0.35, 0.31], [0.195, 0.215, 0.255, 0.30, 0.345, 0.38, 0.41, 0.43, 0.45, 0.465, 0.49, 0.50]),
            row([0.05, 0.125, 0.205, 0.26, 0.315, 0.355, 0.375, 0.375, 0.345, 0.31, 0.275, 0.25], [0.240, 0.310, 0.415, 0.495, 0.560, 0.610, 0.650, 0.690, 0.715, 0.725, 0.720, 0.705]), row(O, [0.250, 0.335, 0.455, 0.545, 0.615, 0.665, 0.705, 0.745, 0.775, 0.785, 0.775, 0.755])], [0.02, 0.09, 0.09], (-2.56, 2.12), ends=(0.045, 0.02), ns=[6, 7, 7, 9]))
    # The bubble: nothing but glass from the nose to the turbine, on a thin frame.
    top = c.skin(Dome(-0.02, 0.60, 0.98, 1.05, 0.335, 0.455, (2.2, 2.1, 2.0), lambda z: 1 - 0.30 * ss(0.30, 1.0, z), lambda z: 0.08 * ss(0.25, 1.0, z)))
    c.cut(top(0.020, "cabin") ^ prism(sg.box(-0.80, 0.5, 0.66, 1.4), -1, 1, "x", "cabin")); c.cut(hull(0.030, "cabin") ^ prism(shape([(-0.72, 0.14), (0.58, 0.14), (0.62, 0.90), (-0.78, 0.90)], 0.05), -0.30, 0.30, "x", "cabin")); c.cut(top(0.020, "cabin") ^ prism(sg.box(-0.80, 0.45, 0.62, 0.75), -1, 1, "x", "cabin"))
    glaze(c, top, shape([(-1.2, 0.675), (-0.66, 0.690), (-0.40, 0.700), (-0.30, 1.2), (-1.2, 1.2)], 0.02), "x", 0, 0.9, 0.013); glaze(c, top, shape([(-0.352, 0.705), (0.44, 0.735), (0.32, 1.2), (-0.255, 1.2)], 0.03), "x", 0, 0.9, 0.013)
    c.recess(both(prism(strip([(-0.98, 0.615), (-0.5, 0.640), (0.4, 0.690), (0.9, 0.760)], 0.006), 0.05, 0.8, "x", "gap")), 0.008, "gap")
    # Intakes beside the shoulders and the ducts they feed.
    for s in (1, -1):
        zz = [-0.42, -0.30, 0.1, 0.6, 1.0]; r2 = lambda x, y: list(zip(zz, x, y)); f = (lambda q: q) if s > 0 else flip
        duct = Skin([r2([0] * 5, [0.16] * 5), r2([0.70, 0.72, 0.725, 0.67, 0.50], [0.16] * 5), r2([0.735, 0.765, 0.775, 0.715, 0.53], [0.34, 0.35, 0.36, 0.38, 0.42]), r2([0.66, 0.68, 0.69, 0.62, 0.44], [0.52, 0.54, 0.56, 0.59, 0.62]), r2([0] * 5, [0.54, 0.56, 0.58, 0.61, 0.64])], [0.05, 0.10, 0.10], (-0.42, 1.0), ends=(0.012, 0.06), ns=[5, 6, 6, 7])
        if s > 0: pod = c.skin(duct)
    mouth = shape([(0.50, 0.195), (0.705, 0.195), (0.735, 0.35), (0.655, 0.495), (0.50, 0.505)], 0.045); c.cut(both(prism(mouth, -0.6, -0.10, "z", "black"))); c.pair(prism(mouth.buffer(0.006).difference(mouth.buffer(-0.010)), -0.428, -0.385, "z", "acc_b", 0.003)); [fan(c, s * 0.605, 0.350, -0.16, 0.125, 11, "titan", s) for s in (1, -1)]
    # A blade of a front wing: it carries the slim covers of the front wheels.
    c.add(wing([(x, 0.150 + 0.045 * abs(x), -2.36 + 0.62 * abs(x) ** 1.35, 0.52 - 0.20 * abs(x), 0.06) for x in np.linspace(-1.0, 1.0, 15)], "carbon", 0.075, 0.05, 20), 1)
    # From the front the nose is a cross: two blades go up and forward, two hang down to the road.
    for s in (1, -1):
        c.add(wing([(s * x, 0.262 + 0.62 * (x - 0.05), -2.13 - 0.36 * (x - 0.05), 0.40 - 0.42 * (x - 0.05), 0.10) for x in np.linspace(0.05, 0.56, 7)], "acc_b", 0.055, 0.03, 18), 1)
        c.add(wing([(s * x, 0.235 - 0.30 * (x - 0.05), -2.34 - 0.30 * (x - 0.05), 0.34 - 0.40 * (x - 0.05), 0.04) for x in np.linspace(0.05, 0.50, 7)], "acc_c", 0.060, 0.03, 18), 1)
    c.recess(prism(sg.box(-1, -3, 1, -2.30), 0.0, 1.0, "y", "acc_c"), 0.003, "acc_c"); c.recess(both(prism(shape([(-2.02, 0.255), (-1.25, 0.330), (-0.50, 0.400), (0.55, 0.500), (0.98, 0.560), (0.98, 0.440), (0.10, 0.345), (-0.60, 0.270), (-1.60, 0.215)], 0.015), 0.10, 0.62, "x", "acc_b")), 0.004, "acc_b"); c.recess(prism(shape([(-0.045, -2.00), (0.045, -2.00), (0.13, -1.05), (-0.13, -1.05)], 0.01), 0.3, 1.0, "y", "acc_b"), 0.004, "acc_b")
    c.pair(prism(shape([(-1.86, 0.10), (-1.24, 0.10), (-1.20, 0.24), (-1.60, 0.31), (-1.88, 0.23)], 0.03), 1.030, 1.044, "x", "acc_c", 0.003), 1)
    fz = [-2.22, -2.02, -1.80, -1.56, -1.32, -1.06]; r3 = lambda x, y: list(zip(fz, x, y)); spat = lambda d, m: [move(q, (0.86, 0, 0)) for q in [loft([r3([0] * 6, [0.40, 0.42, 0.46, 0.46, 0.42, 0.40]), r3([0.05, 0.125, 0.170, 0.172, 0.135, 0.05], [0.40, 0.42, 0.46, 0.46, 0.42, 0.40]), r3([0.045, 0.120, 0.165, 0.168, 0.130, 0.045], [0.43, 0.56, 0.68, 0.70, 0.61, 0.48]), r3([0] * 6, [0.44, 0.61, 0.735, 0.750, 0.655, 0.50])], [0.02, 0.06], (-2.22, -1.06), m, ends=(0.05, 0.05), step=0.03, inset=d)]][0]
    lid = spat(0, "paint") - lathe([(0.6, 0), (1.2, 0), (1.2, 0.372), (0.6, 0.372)], "well", 64, "x", (0, RF + 0.012, ZF)); c.pair(lid); c.pair(rbox((0.60, 0.500, -1.66), (0.34, 0.016, 0.16), 0.006, "carbon", (0, 0, 0.10))); c.pair(rbox((1.0, 0.300, -1.42), (0.016, 0.30, 0.10), 0.005, "carbon", (0.4, 0, 0)))
    for s in (1, -1): c.add(ball((s * 0.862, 0.495, -2.135), (0.066, 0.030, 0.050), "strip", 18)); c.add(tube([(s * 0.10, 0.262, -2.44), (s * 0.165, 0.335, -2.10), (s * 0.225, 0.430, -1.62)], 0.0055, "strip", 6))
    suspension(c, ZF, XF, RF, RF, (0.27, 0.19, 0.38, 0.16))
    # Big wheels behind stand free, with a narrow mudguard each that grows into a fin.
    arc = [(ZR + 0.450 * np.cos(a), RR + 0.450 * np.sin(a)) for a in np.linspace(np.radians(172), np.radians(8), 26)]; c.pair(prism(strip(arc, 0.030), 0.655, 1.030, "x", "paint", 0.010)); c.pair(prism(strip(arc[4:-4], 0.034), 0.80, 0.86, "x", "acc_b", 0.002))
    fin = shape([(1.18, 0.835), (1.62, 0.845), (1.93, 0.80), (2.30, 0.98), (2.56, 1.300), (2.44, 1.325), (2.02, 1.235)], 0.025); c.pair(prism(fin, 0.850, 0.872, "x", "acc_a", 0.006), 2); c.pair(prism(shape([(2.10, 1.080), (2.38, 1.180), (2.50, 1.310), (2.44, 1.322), (2.06, 1.232)], 0.012), 0.846, 0.876, "x", "acc_c", 0.002), 2)
    c.add(wing([(x, 1.085 + 0.02 * abs(x), 2.06 + 0.06 * abs(x), 0.30, 0.16) for x in np.linspace(-0.86, 0.86, 11)], "carbon", 0.085, 0.07, 20), 2); c.add(wing([(x, 1.150 + 0.02 * abs(x), 2.32 + 0.06 * abs(x), 0.13, 0.55) for x in np.linspace(-0.85, 0.85, 9)], "acc_b", 0.08, 0.05, 16), 2)
    suspension(c, ZR, XR, RR, RR, (0.36, 0.22, 0.52, 0.18), True); c.pair(rbox((0.60, 0.775, 1.40), (0.30, 0.018, 0.10), 0.006, "carbon", (0, 0, -0.35)))
    # Tail: the turbine as wide as the driver, a keel, and lamps in the fins.
    c.recess(prism(sg.Point(0, 0.505).buffer(0.232), 1.9, 2.5, "z", "black"), 0.25, "black"); nozzle(c, 0, 0.505, 2.02, 2.46, 0.225, 0.165); c.pair(prism(strip([(2.34, 1.00), (2.545, 1.285)], 0.014), 0.848, 0.874, "x", "tail", 0.002), 2); c.add(rbox((0, 0.222, 2.10), (0.10, 0.045, 0.03), 0.010, "rain"))
    c.add(prism(shape([(1.02, 0.74), (1.95, 0.75), (2.20, 1.02), (2.06, 1.03), (1.50, 0.88)], 0.02), -0.008, 0.008, "x", "acc_b", 0.003))
    for z in (0.92, 1.02, 1.12, 1.22): c.recess(both(prism(strip([(z, 0.60), (z + 0.10, 0.70)], 0.030), 0.2, 0.6, "x", "black")), 0.030, "black")
    plan = shape([(-0.50, -1.10), (-0.98, -0.62), (-1.00, 0.84), (-0.58, 0.98), (-0.56, 2.02), (0.56, 2.02), (0.58, 0.98), (1.00, 0.84), (0.98, -0.62), (0.50, -1.10)], 0.05); c.add(prism(plan, 0.056, 0.080, "y", "carbon", 0.004)); c.pair(prism(shape([(-0.60, 0.07), (0.82, 0.07), (0.80, 0.145), (-0.50, 0.115)], 0.01), 0.982, 0.994, "x", "acc_c", 0.002)); c.pair(rbox((0.84, 0.115, 0.1), (0.26, 0.012, 1.2), 0.004, "carbon", (0, 0, -0.16)))
    suckers(c); ramp(c, 1.62, 2.16, 0.50, 0.26, 6)
    c.seam([(-0.20, -1.32), (0.20, -1.32)], "y", 0.3, 0.8); c.recess(both(prism(strip([(1.30, 0.1), (1.30, 0.9)], 0.0045), 0.1, 0.8, "x", "gap")), 0.010, "gap"); mirrors(c, 0.560, 0.780, -0.56, (0.350, 0.640, -0.50), "acc_b", (0.066, 0.034)); driver(c, 0.06, 0.130, -0.52); return c


def jaw():
    c = Car(); c.closed = True; O = [0] * 12
    def warp(p):
        p = flare(p, [(ZF, RF, 0.050, 0.40, 0.66), (ZR, RR, 0.055, 0.46, 0.76)]).copy(); w = ss(-1.95, -2.50, p[:, 2]); u = np.abs(p[:, 0]) / 0.86; p[:, 2] += w * (0.34 * u ** 2.2); v = ss(1.95, 2.32, p[:, 2]); p[:, 2] -= v * (0.16 * u ** 2.6 + 0.10 * ss(0.45, 0.15, p[:, 1])); return p
    zs = [-2.52, -2.25, -1.95, -1.62, -1.15, -0.6, 0.0, 0.55, 1.05, 1.46, 1.95, 2.32]; row = lambda x, y: list(zip(zs, x, y)); yb = [0.200, 0.120, 0.090, 0.080, 0.078, 0.078, 0.078, 0.078, 0.085, 0.10, 0.17, 0.27]
    hull = c.skin(Skin([row(O, yb), row([0.60, 0.76, 0.86, 0.90, 0.86, 0.83, 0.83, 0.86, 0.92, 0.95, 0.88, 0.74], yb), row([0.66, 0.85, 0.95, 0.985, 0.92, 0.88, 0.89, 0.93, 0.99, 1.005, 0.94, 0.80], [0.315, 0.335, 0.39, 0.45, 0.40, 0.36, 0.38, 0.44, 0.53, 0.59, 0.58, 0.555]),
            row([0.50, 0.70, 0.83, 0.88, 0.81, 0.74, 0.73, 0.78, 0.86, 0.885, 0.80, 0.64], [0.415, 0.520, 0.700, 0.828, 0.715, 0.615, 0.620, 0.735, 0.895, 0.968, 0.870, 0.745]), row([0.30, 0.42, 0.50, 0.52, 0.50, 0.50, 0.50, 0.50, 0.50, 0.50, 0.46, 0.38], [0.430, 0.520, 0.605, 0.665, 0.690, 0.700, 0.705, 0.735, 0.770, 0.785, 0.765, 0.710]), row(O, [0.438, 0.535, 0.625, 0.690, 0.725, 0.745, 0.755, 0.770, 0.785, 0.795, 0.780, 0.725])], [0.03, 0.12, 0.10, 0.16], (-2.52, 2.32), ends=(0.05, 0.03), warp=warp, ns=[8, 6, 6, 6, 8]))
    # A low, chopped cabin with slits to look out of.
    top = c.skin(Dome(0.02, 0.66, 0.92, 0.98, 0.545, 0.430, (2.5, 2.6, 2.1), lambda z: 1 - 0.28 * ss(0.20, 0.95, z), lambda z: 0.09 * ss(0.20, 0.95, z)))
    c.cut(top(0.028, "cabin") ^ prism(sg.box(-0.75, 0.5, 0.58, 1.4), -1, 1, "x", "cabin")); c.cut(hull(0.030, "cabin") ^ prism(shape([(-0.72, 0.13), (0.52, 0.13), (0.52, 0.95), (-0.76, 0.95)], 0.04), -0.44, 0.44, "x", "cabin"))
    glaze(c, top, shape([(-1.2, 0.795), (-0.44, 0.815), (-0.20, 1.015), (-1.2, 1.015)], 0.02), "x", 0, 0.9, 0.013); glaze(c, top, shape([(-0.360, 0.820), (0.44, 0.850), (0.26, 1.000), (-0.135, 1.012)], 0.025), "x", 0.2, 0.9, 0.013)
    wells(c, (ZF, RF + 0.012, 0.392, 0.60), (ZR, RR + 0.010, 0.458, 0.56))
    # The mouth: as wide as the nose, dark inside, with two rows of teeth.
    lips = shape([(-0.66, 0.255), (-0.40, 0.175), (0.40, 0.175), (0.66, 0.255), (0.60, 0.345), (0.32, 0.375), (-0.32, 0.375), (-0.60, 0.345)], 0.02); c.recess(prism(lips, -2.8, -1.7, "z", "black"), 0.26, "red"); c.add((hull(0.150, "mesh") - hull(0.154, "drop")) ^ hexmesh(lips, -2.2, 0.030, 0.004, "z", 1.2))
    up, lo = lambda x: float(np.interp(abs(x), [0, 0.32, 0.60], [0.377, 0.377, 0.350])), lambda x: float(np.interp(abs(x), [0, 0.40, 0.66], [0.173, 0.173, 0.250]))
    for i, x in enumerate(np.linspace(-0.555, 0.555, 17)):
        h = 0.058 + 0.016 * (i % 2); c.add((hull(0.004, "white") - hull(0.030, "white")) ^ prism(sg.Polygon([(x - 0.030, up(x) + 0.004), (x + 0.030, up(x) + 0.004), (x, up(x) - h)]), -2.8, -1.7, "z", "white"))
        if i % 16: x2 = x + 0.034; c.add((hull(0.006, "white") - hull(0.030, "white")) ^ prism(sg.Polygon([(x2 - 0.026, lo(x2) - 0.004), (x2 + 0.026, lo(x2) - 0.004), (x2, lo(x2) + h * 0.80)]), -2.8, -1.7, "z", "white"))
    # Colour in blocks that follow the metal: a blade up the bonnet, dark in the middle, and everything below the belt in the third colour.
    c.recess(prism(shape([(-0.10, -2.36), (0.10, -2.36), (0.34, -1.30), (0.46, -0.66), (0.24, -0.70), (0.0, -1.42), (-0.24, -0.70), (-0.46, -0.66), (-0.34, -1.30)], 0.02), 0.4, 1.2, "y", "acc_b"), 0.004, "acc_b"); c.recess(prism(shape([(-0.035, -2.05), (0.035, -2.05), (0.13, -1.40), (0.0, -1.62), (-0.13, -1.40)], 0.008), 0.4, 1.2, "y", "black"), 0.012, "black")
    c.recess(both(prism(shape([(-1.22, 0.05), (1.02, 0.05), (1.02, 0.300), (0.45, 0.225), (-0.60, 0.225), (-1.22, 0.175)], 0.01), 0.5, 1.3, "x", "acc_c")), 0.004, "acc_c"); c.recess(both(prism(shape([(-0.50, 0.66), (0.46, 0.705), (1.02, 0.86), (1.10, 0.80), (0.60, 0.640), (-0.42, 0.600)], 0.012), 0.45, 1.3, "x", "acc_b")), 0.004, "acc_b")
    # Eyes: narrow, under an angry brow.
    for s in (1, -1):
        f = (lambda q: q) if s > 0 else flip; eye = shape([(0.44, 0.452), (0.70, 0.500), (0.80, 0.600), (0.68, 0.585), (0.46, 0.492)], 0.010); t = lambda q, m: f(prism(q, -2.8, -1.60, "z", m)); c.recess(t(eye, "gloss"), 0.070, "gloss"); c.add((hull(0.0003, "lens") - hull(0.0028, "drop")) ^ t(eye.buffer(-0.0015), "drop")); c.add((hull(0.012, "head") - hull(0.040, "head")) ^ t(shape([(0.50, 0.474), (0.70, 0.516), (0.74, 0.556), (0.52, 0.494)], 0.004), "head")); c.add((hull(-0.016, "paint") - hull(0.012, "paint")) ^ t(shape([(0.40, 0.490), (0.68, 0.592), (0.84, 0.640), (0.66, 0.614), (0.40, 0.515)], 0.006), "paint"))
        # Nostrils on top of the snout.
        c.recess(prism(shape([(s * 0.12, -2.26), (s * 0.24, -2.22), (s * 0.25, -2.14), (s * 0.13, -2.17)], 0.015), 0.3, 1.0, "y", "black"), 0.050, "black")
    # Gills behind the front wheel and in front of the rear one.
    for k in range(5): z = -1.075 + 0.088 * k; c.recess(both(prism(strip([(z, 0.235), (z - 0.045, 0.40), (z - 0.015, 0.555 - 0.012 * k)], 0.036), 0.6, 1.2, "x", "black")), 0.070, "black"); c.add((hull(-0.010, "acc_a") - hull(0.030, "acc_a")) ^ both(prism(strip([(z + 0.026, 0.235), (z - 0.019, 0.40), (z + 0.011, 0.555 - 0.012 * k)], 0.012), 0.6, 1.2, "x", "acc_a")))
    q = shape([(0.42, 0.24), (0.86, 0.30), (0.90, 0.64), (0.56, 0.60)], 0.03); c.recess(both(prism(q, 0.6, 1.2, "x", "black")), 0.140, "black"); [c.add((hull(0.012, "acc_b") - hull(0.060, "acc_b")) ^ both(prism(strip([(z, 0.22), (z + 0.09, 0.68)], 0.018).intersection(q), 0.6, 1.2, "x", "acc_b"))) for z in (0.52, 0.62, 0.72)]
    # The dorsal fin stands behind the roof, and the engine on both sides of it: eight trumpets, a blower, rocker covers.
    c.add(prism(shape([(0.62, 0.90), (0.98, 0.88), (1.10, 1.02), (1.34, 1.340), (1.255, 1.352), (0.92, 1.18)], 0.035), -0.016, 0.016, "x", "paint", 0.012)); bay = shape([(-0.36, 0.98), (0.36, 0.98), (0.40, 1.92), (-0.40, 1.92)], 0.04); c.recess(prism(bay, 0.5, 1.3, "y", "black"), 0.16, "black")
    c.add(rbox((0, 0.735, 1.50), (0.24, 0.24, 0.66), 0.03, "metal")); [c.add(rbox((0, 0.862, z), (0.25, 0.012, 0.016), 0.004, "dark")) for z in np.arange(1.22, 1.80, 0.052)]
    for s in (1, -1):
        c.add(rbox((s * 0.245, 0.735, 1.50), (0.14, 0.085, 0.60), 0.025, "acc_b", (0, 0, -s * 0.5)))
        for k in range(4): z = 1.27 + k * 0.150; c.add(lathe([(0.82, 0.030), (0.93, 0.031), (0.97, 0.037), (0.995, 0.052), (0.992, 0.056), (0.965, 0.042), (0.93, 0.036), (0.82, 0.035)], "chrome", 26, "y", (0, 0, 0)).rotate([0, 0, -s * 15]).translate([s * 0.02 - s * 0.16, 0.02, z])); c.add(tube([(s * 0.30, 0.70, z), (s * 0.42, 0.70, z + 0.02), (s * 0.60, 0.675, z + 0.06)], 0.026, "titan", 10))
    # Side pipes along the sill, four of them, cut off at an angle.
    for k in range(4): c.pair(tube([(0.62, 0.44, -0.66 + k * 0.17), (0.86, 0.40, -0.64 + k * 0.17), (0.945, 0.27, -0.54 + k * 0.17), (0.955, 0.185, -0.36 + k * 0.17), (0.955, 0.165, -0.06 + k * 0.15)], 0.030, "chrome", 12))
    c.pair(tube([(0.955, 0.165, -0.42), (0.957, 0.165, 0.10), (0.965, 0.165, 0.86)], 0.052, "chrome", 18)); c.pair(lathe([(0.80, 0.0), (0.80, 0.042), (0.868, 0.042), (0.868, 0.0)], "well", 24, "z", (0.965, 0.165, 0)))
    # Tail fin with two points, a flat wing on each side of it, lamps like claws.
    c.add(prism(shape([(1.72, 0.74), (2.20, 0.74), (2.36, 0.92), (2.62, 1.290), (2.50, 1.300), (2.20, 1.10), (1.90, 0.88)], 0.03), -0.014, 0.014, "x", "acc_a", 0.010), 2); rearwing(c, 0.96, 1.085, 2.02, 0.34, 0.15, [(0.46, [(1.86, 0.78), (2.12, 0.78), (2.22, 1.080), (2.30, 1.100), (2.10, 1.090)])], [(1.94, 1.00), (2.24, 0.96), (2.50, 1.10), (2.46, 1.235), (2.20, 1.200), (2.00, 1.110)], camber=0.07, t=0.085, gurney=0.016, bow=-0.03)
    for s in (1, -1):
        for k in range(3): c.recess(prism(strip([(s * (0.40 + 0.11 * k), 0.655 - 0.01 * k), (s * (0.47 + 0.11 * k), 0.475)], 0.040), 1.8, 2.8, "z", "black"), 0.045, "black"); c.add((hull(0.008, "tail") - hull(0.030, "tail")) ^ prism(strip([(s * (0.405 + 0.11 * k), 0.645 - 0.01 * k), (s * (0.468 + 0.11 * k), 0.487)], 0.024), 1.8, 2.8, "z", "tail"))
    nozzle(c, 0, 0.520, 2.12, 2.42, 0.150, 0.115, 14); c.recess(prism(sg.Point(0, 0.520).buffer(0.158), 1.9, 2.8, "z", "black"), 0.20, "black"); c.add(rbox((0, 0.330, 2.215), (0.09, 0.045, 0.04), 0.010, "rain"))
    c.recess(prism(shape([(-0.66, 0.10), (0.66, 0.10), (0.60, 0.40), (-0.60, 0.40)], 0.03), 1.8, 2.8, "z", "black"), 0.24, "black"); diffuser(c, hull, 1.66, 2.26, 0.66, 0.26, 7, 0.40, 0.066, 0.05); floor(c, hull, 0.058, (-2.30, 1.68), ((ZF, 0.42), (ZR, 0.48)), hw=0.58, high=0.24); suckers(c)
    c.add(prism(shape([(-0.42, -2.62), (0.42, -2.62), (0.86, -2.32), (0.99, -1.98), (-0.99, -1.98), (-0.86, -2.32)], 0.05), 0.060, 0.080, "y", "carbon", 0.004), 1); c.pair(prism(shape([(-2.34, 0.08), (-1.99, 0.08), (-1.99, 0.27), (-2.22, 0.20)], 0.02), 0.968, 0.980, "x", "acc_c", 0.002), 1)
    dl = [(-0.52, 0.800), (-0.58, 0.55), (-0.50, 0.24), (0.34, 0.24), (0.44, 0.55), (0.40, 0.830)]; c.recess(both(prism(strip(dl, 0.0045), 0.5, 1.2, "x", "gap")), 0.012, "gap"); mirrors(c, 0.760, 0.900, -0.52, (0.590, 0.800, -0.46), "acc_b", (0.070, 0.036)); driver(c, 0.06, 0.130, -0.50); return c


def ray():
    c = Car(); c.closed = True; O = [0] * 13
    def warp(p):
        p = p.copy(); u = np.clip(np.abs(p[:, 0]) / 1.05, 0, 1); k = ss(-1.0, -0.2, p[:, 2]) * ss(1.95, 1.1, p[:, 2]); p[:, 1] += 0.030 * np.sin((p[:, 2] + 0.4) * 2.4) * ss(0.45, 1.0, u) * ss(0.14, 0.24, p[:, 1]); p[:, 1] += 0.16 * ss(0.86, 1.04, u) * k * ss(0.14, 0.24, p[:, 1]); return p
    zs = [-2.52, -2.32, -2.05, -1.68, -1.30, -0.85, -0.3, 0.3, 0.85, 1.46, 1.90, 2.15, 2.36]; row = lambda x, y: list(zip(zs, x, y)); yb = [0.215, 0.155, 0.115, 0.092, 0.082, 0.078, 0.078, 0.078, 0.085, 0.105, 0.17, 0.225, 0.29]
    W = [0.16, 0.44, 0.74, 0.985, 1.045, 0.985, 0.93, 0.95, 1.01, 1.050, 0.93, 0.62, 0.26]
    hull = c.skin(Skin([row(O, yb), row([w * 0.90 for w in W], [y + 0.004 for y in yb]), row(W, [0.262, 0.270, 0.290, 0.315, 0.310, 0.290, 0.285, 0.300, 0.330, 0.375, 0.415, 0.440, 0.450]), row([w * 0.66 for w in W], [0.300, 0.330, 0.390, 0.455, 0.470, 0.460, 0.455, 0.475, 0.520, 0.560, 0.550, 0.530, 0.505]), row([w * 0.34 for w in W], [0.312, 0.372, 0.455, 0.545, 0.600, 0.625, 0.640, 0.665, 0.690, 0.690, 0.640, 0.585, 0.530]), row(O, [0.318, 0.392, 0.488, 0.590, 0.655, 0.690, 0.710, 0.735, 0.750, 0.735, 0.670, 0.605, 0.540])], [0.03, 0.016, 0.16, 0.16], (-2.52, 2.36), ends=(0.05, 0.04), warp=warp, ns=[8, 5, 9, 9, 9]))
    # Its back rises over the wheels like water over a stone.
    for z, x, y, s3 in ((ZF, 0.850, 0.42, (0.250, 0.440, 0.62)), (ZR, 0.825, 0.48, (0.300, 0.545, 0.76))): [c.adds.append(ball((s * x, y, z), s3, "paint", 56) ^ prism(sg.box(-3, 0.10, 3, 2), -1.036, 1.036, "x", "paint")) for s in (1, -1)]
    wells(c, (ZF, RF + 0.012, 0.385, 0.62), (ZR, RR + 0.010, 0.448, 0.58))
    top = c.skin(Dome(-0.02, 0.60, 1.12, 1.50, 0.405, 0.440, (2.1, 2.1, 2.0), lambda z: 1 - 0.45 * ss(0.20, 1.45, z), lambda z: 0.13 * ss(0.20, 1.45, z)))
    c.cut(top(0.022, "cabin") ^ prism(sg.box(-0.86, 0.5, 0.60, 1.4), -1, 1, "x", "cabin")); c.cut(hull(0.030, "cabin") ^ prism(shape([(-0.72, 0.13), (0.56, 0.13), (0.56, 0.90), (-0.78, 0.90)], 0.05), -0.36, 0.36, "x", "cabin"))
    # One dark visor all the way round.
    glaze(c, top, shape([(-1.4, 0.735), (-0.34, 0.765), (-0.25, 1.2), (-1.4, 1.2)], 0.02), "x", 0, 0.9, 0.013); glaze(c, top, shape([(-0.300, 0.770), (0.52, 0.800), (0.84, 0.860), (0.40, 0.990), (-0.215, 1.022)], 0.035), "x", 0.12, 0.9, 0.013)
    # Light along the front edge from wing to wing, and two eyes on stalks of bodywork.
    c.add((hull(-0.0015, "strip") - hull(0.010, "strip")) ^ prism(sg.box(-1.0, 0.272, 1.0, 0.284), -2.8, -2.02, "z", "strip"))
    for s in (1, -1): c.adds.append(ball((s * 0.40, 0.475, -1.78), (0.085, 0.070, 0.17), "paint", 30)); c.add(ball((s * 0.408, 0.490, -1.900), (0.050, 0.038, 0.060), "head", 20)); c.add(lathe([(-0.004, 0.048), (-0.004, 0.056), (0.01, 0.058), (0.01, 0.046)], "chrome", 28, "z", (0, 0, 0)).rotate([-12, 0, 0]).translate([s * 0.408, 0.489, -1.905]))
    m = shape([(-0.34, 0.170), (0.34, 0.170), (0.40, 0.225), (0.28, 0.252), (-0.28, 0.252), (-0.40, 0.225)], 0.018); grille(c, hull, m, -2.8, -1.8, 0.16, 0.022)
    # The wings are split: air goes in on top behind the front wheel and comes out over the rear one.
    for s in (1, -1):
        q = shape([(s * 0.56, -0.98), (s * 0.90, -1.06), (s * 0.86, -0.40), (s * 0.60, -0.46)], 0.05); c.recess(prism(q, 0.2, 1.0, "y", "black"), 0.110, "black"); [c.add((hull(0.004, "acc_b") - hull(0.050, "acc_b")) ^ prism(shape([(s * 0.54, z), (s * 0.92, z - 0.06), (s * 0.92, z - 0.02), (s * 0.54, z + 0.04)]).intersection(q.buffer(0.002)), 0.2, 1.0, "y", "acc_b")) for z in (-0.92, -0.79, -0.66, -0.53)]
        q = shape([(s * 0.47, 0.28), (s * 0.66, 0.24), (s * 0.60, 0.84), (s * 0.44, 0.86)], 0.05); c.recess(prism(q, 0.3, 1.0, "y", "black"), 0.120, "black")
        # Flaps along the trailing edge.
        c.add(wing([(s * x, 0.560 - 0.10 * abs(x - 0.6), 1.98 - 0.42 * max(0, x - 0.55), 0.20, 0.30) for x in np.linspace(0.36, 1.00, 7)], "acc_b", 0.08, 0.05, 16), 2)
        c.recess(prism(strip([(s * 0.30, -2.00), (s * 0.44, -1.25), (s * 0.42, 0.20), (s * 0.30, 1.90)], 0.010), 0.3, 1.0, "y", "gap"), 0.010, "gap")
        for k in range(5): c.recess(prism(sg.Point(s * (0.80 + 0.028 * k), 0.10 + 0.15 * k).buffer(0.034 - 0.003 * k, quad_segs=8), 0.2, 0.9, "y", "acc_c"), 0.004, "acc_c")
    # The edges of the wings in one colour, the back in the other: that is how you tell rays apart.
    for s in (1, -1): c.recess(prism(shape([(s * 0.80, -1.02), (s * 1.10, -1.10), (s * 1.10, 0.98), (s * 0.84, 0.92), (s * 0.74, 0.20), (s * 0.73, -0.40)], 0.03), 0.25, 1.0, "y", "acc_b"), 0.004, "acc_b")
    c.recess(prism(shape([(-0.17, 0.95), (0.17, 0.95), (0.10, 2.30), (-0.10, 2.30)], 0.02), 0.3, 1.2, "y", "acc_b"), 0.004, "acc_b"); c.recess(prism(shape([(-0.16, -2.60), (0.16, -2.60), (0.30, -1.95), (0.16, -1.98), (0.0, -2.20), (-0.16, -1.98), (-0.30, -1.95)], 0.015), 0.2, 1.0, "y", "acc_c"), 0.004, "acc_c")
    # Spine, tail and a sting with a lamp at the end.
    c.add(prism(shape([(0.95, 0.80), (1.60, 0.73), (2.20, 0.58), (2.26, 0.68), (1.90, 0.90), (1.48, 0.97)], 0.03), -0.010, 0.010, "x", "acc_a", 0.006)); c.add(tube([(0, 0.52, 2.22), (0, 0.60, 2.46), (0, 0.78, 2.66), (0, 1.02, 2.78)], 0.022, "carbon", 12), 2); c.add(ball((0, 1.045, 2.787), (0.026, 0.050, 0.026), "tail", 18), 2)
    rear = shape([(-0.52, 0.440), (0.52, 0.440), (0.44, 0.500), (-0.44, 0.500)], 0.010); c.recess(prism(rear, 1.9, 2.8, "z", "black"), 0.05, "black"); c.add((hull(0.012, "tail") - hull(0.030, "tail")) ^ prism(strip([(-0.50, 0.468), (0.50, 0.468)], 0.018), 1.9, 2.8, "z", "tail"))
    for s in (1, -1): c.recess(prism(sg.Point(s * 0.27, 0.350).buffer(0.090), 1.9, 2.8, "z", "black"), 0.20, "black"); nozzle(c, s * 0.27, 0.350, 2.10, 2.36, 0.085, 0.066, 12)
    c.recess(prism(shape([(-0.80, 0.10), (0.80, 0.10), (0.62, 0.262), (-0.62, 0.262)], 0.03), 1.75, 2.8, "z", "black"), 0.22, "black"); diffuser(c, hull, 1.66, 2.16, 0.70, 0.23, 7, 0.27, 0.066, 0.04); floor(c, hull, 0.058, (-2.10, 1.68), ((ZF, 0.42), (ZR, 0.48)), hw=0.58, high=0.22); suckers(c)
    c.add(prism(shape([(-0.30, -2.56), (0.30, -2.56), (0.70, -2.24), (0.98, -1.95), (-0.98, -1.95), (-0.70, -2.24)], 0.06), 0.072, 0.090, "y", "carbon", 0.004), 1)
    c.recess(both(prism(strip([(-0.42, 0.72), (-0.46, 0.50), (0.40, 0.50), (0.48, 0.80)], 0.0045), 0.2, 0.75, "x", "gap")), 0.010, "gap"); mirrors(c, 0.620, 0.820, -0.52, (0.420, 0.690, -0.46), "acc_b", (0.066, 0.034)); driver(c, 0.06, 0.130, -0.52); return c


KIND = {"a": dart, "b": jaw, "c": ray}
def build(style="a"): return KIND[style]()


WHEELS = dict(f=dict(r=RF, w=0.32, rim=0.78, style="blade6", rimmat="dark", spokemat="acc_b", lipmat="acc_b", nutmat="nut", bandmat="red", dish=0.30), r=dict(r=RR, w=0.43, rim=0.74, style="blade6", rimmat="dark", spokemat="acc_b", lipmat="acc_b", nutmat="nut", bandmat="red", dish=0.55))
