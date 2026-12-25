"""SRL Zenith: as little as possible, as low as possible, as wide as the road allows. One seat under black glass, all wheels inside the body, two fans in the tail that hold it down. Three bodies on the same car:
a: an arrow. One edge runs from the tip of the nose over both wheels to the tail, and a fin stands on it. b: a hammer. A flat front from corner to corner, square shoulders, and a wing that grows out of the back.
c: a wave. No edge anywhere, a tail like a boat, and two rudders that lean outwards."""
from parts import *
from cabin import seat, steering, harness
from dome import Dome

ZF, ZR, RF, RR = -1.68, 1.46, 0.345, 0.405


def driver(c, z, y, dash):
    """A seat, a wheel, a screen as wide as the glass allows."""
    add = lambda m: c.add(m, 6); add(seat(0, y, z)); add(harness(0, y, z)); c.add(steering(y + 0.50, z - 0.47, 0, 0.30), 5); c.wheel = (0, y + 0.50, z - 0.47, 0.30); c.driver = (0, y, z)
    add(rbox((0, y + 0.52, dash), (0.50, 0.10, 0.10), 0.03, "cabin", (0.3, 0, 0))); add(rbox((0, y + 0.55, dash + 0.055), (0.34, 0.075, 0.006), 0.004, "screen", (0.3, 0, 0))); add(both(rbox((0.235, y + 0.36, z - 0.20), (0.05, 0.05, 0.60), 0.018, "cabin")))


def blower(c, x, y, z, r, way=1):
    """One of the two fans: a deep ring, fifteen narrow blades far inside, a small hub, and light in the gap round it. Everything behind the car knows that it is there."""
    at = (x, y, 0); c.cut(prism(sg.Point(x, y).buffer(r + 0.012, quad_segs=20), z - 0.30, 2.9, "z", "black"))
    c.add(lathe([(z - 0.20, r - 0.030), (z - 0.20, r + 0.012), (z + 0.015, r + 0.012), (z + 0.022, r + 0.002), (z + 0.008, r - 0.010)], "dark", 84, "z", at)); c.add(lathe([(z - 0.012, r - 0.034), (z - 0.012, r - 0.014), (z + 0.006, r - 0.014), (z + 0.006, r - 0.034)], "ring", 84, "z", at))
    for i in range(15): c.add(rbox((0, r * 0.54, 0), (r * 0.20, r * 0.74, 0.006), 0.002, "dark", (0, 0.85 * way, 0)).rotate([0, 0, 360 * i / 15]).translate([x, y, z - 0.13]), 7)
    c.add(lathe([(z - 0.19, 0), (z - 0.19, r * 0.18), (z - 0.12, r * 0.18), (z - 0.06, r * 0.10), (z - 0.04, 0)], "titan", 32, "z", at), 7)


def suckers(c, z=0.62, x=0.33, r=0.20, y=0.066):
    """Where they breathe in, below the floor."""
    for s in (1, -1): c.add(lathe([(y - 0.012, r - 0.012), (y - 0.012, r), (y + 0.05, r), (y + 0.05, r - 0.012)], "metal", 40, "y", (s * x, 0, z)))


def glasshouse(c, hull, top, belt, back=0.52, wide=0.33):
    """The canopy is one piece of black glass. belt: its lower edge from the side, (z, y) from front to back; behind the seat it goes on as a black shell."""
    c.cut(top(0.020, "cabin") ^ prism(sg.box(-0.82, 0.5, back + 0.10, 1.4), -1, 1, "x", "cabin")); c.cut(hull(0.030, "cabin") ^ prism(shape([(-0.72, 0.14), (back, 0.14), (back, 0.95), (-0.80, 0.95)], 0.05), -wide, wide, "x", "cabin"))
    pane = shape(list(belt) + [(belt[-1][0] - 0.10, 1.3), (belt[0][0], 1.3)], 0.03); c.cut((top(-0.004, "gloss") - top(0.0035, "gloss")) - both(prism(pane, 0, 1, "x", "gloss"))); q = both(prism(pane, 0, 0.9, "x", "frit"))
    # Only the canopy is cut: at the same height, further out, are the tops of the wings.
    c.cut(q ^ top(-0.003, "frit")); c.add((top(0.003, "glass") - top(0.006, "drop")) ^ both(prism(pane.buffer(-0.001), 0, 0.9, "x", "drop"))); c.add((top(0.002, "frit") - top(0.010, "frit")) ^ both(prism(pane.buffer(-0.0005).difference(pane.buffer(-0.012)), 0, 0.9, "x", "frit")))


def arches(c, hull, xf=0.665, xr=0.600):
    """Wheel housings. Open to the outside only: on top and towards the driver a skin always stays."""
    for z, y, q, x in ((ZF, RF + 0.012, 0.388, xf), (ZR, RR + 0.010, 0.452, xr)):
        t = lathe([(x, 0), (1.3, 0), (1.3, q), (x, q)], "well", 72, "x", (0, y, z)); c.cut(both(t ^ (hull(0.014, "well") + prism(sg.box(z - 0.6, -1, z + 0.6, 2), 0.90, 1.4, "x", "well"))))


def light(c, hull, poly, z0, z1, mat, deep=0.030):
    """A line of light flush with the skin, in a dark bed."""
    c.recess(prism(poly.buffer(0.008), z0, z1, "z", "gloss"), deep, "gloss"); c.add((hull(0.004, mat) - hull(deep - 0.001, mat)) ^ prism(poly, z0, z1, "z", mat))


def under(c, hull, z1=2.30, w=0.72, y1=0.28, top=0.32, fins=7):
    """Flat floor, diffuser, rain light."""
    c.recess(prism(shape([(-w - 0.02, 0.05), (w + 0.02, 0.05), (w - 0.02, top), (-w + 0.02, top)], 0.02), 1.75, 2.9, "z", "black"), 0.36, "black"); diffuser(c, hull, 1.70, z1, w, y1, fins, top, 0.064, 0.03)
    floor(c, hull, 0.056, (-2.35, 1.72), ((ZF, 0.42), (ZR, 0.48)), hw=0.58, high=0.22); suckers(c); c.add(rbox((0, 0.335, z1 + 0.02), (0.16, 0.040, 0.03), 0.008, "rain"))


def dart():
    c = Car(); c.closed = True; O = [0] * 13
    # The nose is an arrow from above, and the tail is cut off straight.
    def warp(p):
        p = p.copy(); u = np.clip(np.abs(p[:, 0]) / 0.97, 0, 1.1); w = ss(-1.96, -2.82, p[:, 2]); p[:, 2] += w * 0.50 * u ** 1.25; v = ss(2.0, 2.42, p[:, 2]); p[:, 2] -= v * 0.10 * ss(0.60, 0.30, p[:, 1]); return p
    zs = [-2.82, -2.48, -2.12, -1.70, -1.28, -0.85, -0.30, 0.30, 0.90, 1.46, 1.92, 2.22, 2.42]; row = lambda x, y: list(zip(zs, x, y)); yb = [0.165, 0.118, 0.092, 0.082, 0.078, 0.076, 0.076, 0.076, 0.080, 0.092, 0.150, 0.215, 0.265]
    hull = c.skin(Skin([row(O, yb), row([0.30, 0.76, 0.96, 1.000, 0.97, 0.91, 0.88, 0.90, 0.97, 1.030, 1.010, 0.97, 0.94], yb),
            row([0.33, 0.82, 1.02, 1.050, 1.020, 0.955, 0.930, 0.955, 1.030, 1.080, 1.060, 1.010, 0.98], [0.200, 0.245, 0.330, 0.400, 0.390, 0.385, 0.405, 0.440, 0.500, 0.560, 0.585, 0.590, 0.595]),
            row([0.29, 0.72, 0.89, 0.945, 0.915, 0.850, 0.825, 0.855, 0.930, 0.975, 0.955, 0.915, 0.89], [0.228, 0.395, 0.655, 0.812, 0.782, 0.706, 0.682, 0.735, 0.842, 0.922, 0.918, 0.892, 0.872]),
            row([0.16, 0.44, 0.60, 0.655, 0.640, 0.600, 0.580, 0.590, 0.600, 0.600, 0.580, 0.555, 0.54], [0.236, 0.380, 0.600, 0.765, 0.735, 0.650, 0.632, 0.678, 0.776, 0.880, 0.872, 0.832, 0.806]),
            row(O, [0.242, 0.372, 0.500, 0.600, 0.660, 0.690, 0.705, 0.725, 0.752, 0.776, 0.786, 0.784, 0.778])], [0.03, 0.05, 0.022, 0.16], (-2.82, 2.42), ends=(0.05, 0.015), warp=warp, ns=[8, 5, 7, 8, 8]))
    top = c.skin(Dome(-0.12, 0.56, 1.34, 2.05, 0.445, 0.465, (2.1, 2.2, 2.0), lambda z: 1 - 0.72 * ss(0.10, 1.85, z), lambda z: 0.20 * ss(0.25, 1.9, z) + 0.02 * ss(-0.2, -0.8, z))); arches(c, hull)
    glasshouse(c, hull, top, [(-1.60, 0.640), (-0.60, 0.700), (0.20, 0.735), (0.62, 0.785)])
    # Two colours, one cut: the flank below the edge is a dark hollow that takes air from behind the front wheel to the fans.
    q = shape([(-1.235, 0.13), (-1.215, 0.420), (-0.30, 0.520), (0.62, 0.665), (0.950, 0.640), (0.910, 0.130)], 0.05); c.recess(both(prism(q, 0.60, 1.3, "x", "black")), 0.110, "black"); c.add((hull(0.012, "carbon") - hull(0.125, "carbon")) ^ both(prism(strip([(-1.24, 0.215), (0.20, 0.290), (0.96, 0.425)], 0.022), 0.55, 1.3, "x", "carbon")))
    c.pair(prism(shape([(-0.98, 0.075), (0.92, 0.075), (0.92, 0.215), (0.20, 0.135), (-0.98, 0.118)], 0.01), 0.962, 0.976, "x", "acc_b", 0.003)); c.pair(prism(strip([(-0.96, 0.128), (0.20, 0.146), (0.91, 0.222)], 0.008), 0.966, 0.979, "x", "ring", 0.002))
    # One broad stripe from the tip to the fin, straight as the car goes.
    c.recess(prism(shape([(-0.055, -3.0), (0.055, -3.0), (0.215, -1.10), (0.215, 2.6), (-0.215, 2.6), (-0.215, -1.10)]), 0.2, 1.2, "y", "acc_b") - prism(sg.box(-0.95, 0, 1.9, 2), -0.5, 0.5, "x", "acc_b") ^ prism(sg.box(-3, 0.1, 3, 2), -1, 1, "x", "acc_b"), 0.003, "acc_b")
    # The mouth is a slot under the arrow; the lamps are two lines of light along its edges.
    c.recess(prism(shape([(-0.60, 0.120), (0.60, 0.120), (0.66, 0.205), (0.10, 0.180), (-0.10, 0.180), (-0.66, 0.205)], 0.012), -3.0, -1.95, "z", "black"), 0.20, "black")
    for s in (1, -1): light(c, hull, shape([(s * 0.26, 0.262), (s * 0.80, 0.390), (s * 0.945, 0.560), (s * 0.925, 0.572), (s * 0.785, 0.414), (s * 0.26, 0.284)], 0.004), -2.95, -1.95, "strip"); light(c, hull, shape([(s * 0.70, 0.300), (s * 0.92, 0.352), (s * 0.925, 0.376), (s * 0.70, 0.324)], 0.004), -2.95, -1.95, "head")
    # Air leaves the front wheels through one cut on top.
    c.recess(both(prism(shape([(0.655, -1.30), (0.850, -1.24), (0.840, -1.10), (0.660, -1.02)], 0.02), 0.4, 1.2, "y", "black")), 0.09, "black")
    # Tail: a black panel, two fans, one line of light across, and the fin.
    c.recess(prism(shape([(-0.86, 0.330), (0.86, 0.330), (0.875, 0.755), (-0.875, 0.755)], 0.03), 2.0, 2.9, "z", "black"), 0.055, "black"); light(c, hull, shape([(-0.875, 0.776), (0.875, 0.776), (0.875, 0.806), (-0.875, 0.806)], 0.004), 2.0, 2.9, "tail"); [blower(c, s * 0.42, 0.540, 2.37, 0.185, s) for s in (1, -1)]
    c.add(prism(shape([(0.42, 0.95), (1.25, 0.78), (2.34, 0.76), (2.60, 1.075), (2.46, 1.090), (1.50, 1.010), (0.74, 1.005)], 0.03), -0.011, 0.011, "x", "acc_a", 0.006), 2); c.add(prism(strip([(2.395, 0.83), (2.575, 1.055)], 0.013), -0.013, 0.013, "x", "tail", 0.002), 2)
    under(c, hull); c.add(prism(shape([(-0.12, -2.84), (0.12, -2.84), (0.70, -2.52), (1.03, -2.26), (1.04, -2.05), (-1.04, -2.05), (-1.03, -2.26), (-0.70, -2.52)], 0.03), 0.056, 0.074, "y", "carbon", 0.004), 1)
    c.recess(both(prism(strip([(-0.42, 0.72), (-0.50, 0.60)], 0.0045), 0.3, 0.95, "x", "gap")), 0.010, "gap"); c.seam([(-1.0, 1.02), (-0.24, 1.02), (0.24, 1.02), (1.0, 1.02)], "y", 0.4, 1.2); mirrors(c, 0.720, 0.870, -0.86, (0.760, 0.700, -0.84), "carbon", (0.072, 0.028)); driver(c, 0.06, 0.130, -0.52); return c


def hammer():
    c = Car(); c.closed = True; O = [0] * 14
    def warp(p):
        p = p.copy(); u = np.clip(np.abs(p[:, 0]) / 0.97, 0, 1.1); w = ss(-1.9, -2.48, p[:, 2]); p[:, 2] += w * (0.10 * u ** 3 + 0.16 * ss(0.20, 0.42, p[:, 1])); return p
    zs = [-2.48, -2.28, -2.02, -1.72, -1.32, -0.85, -0.30, 0.30, 0.90, 1.46, 1.92, 2.20, 2.40, 2.66]; row = lambda x, y: list(zip(zs, x, y)); yb = [0.130, 0.105, 0.090, 0.082, 0.078, 0.076, 0.076, 0.076, 0.080, 0.092, 0.150, 0.210, 0.260, 0.260]
    hull = c.skin(Skin([row(O, yb), row([0.92, 0.965, 0.995, 1.010, 0.985, 0.93, 0.92, 0.93, 0.990, 1.030, 1.020, 1.010, 1.000, 1.000], yb),
            row([0.95, 1.000, 1.035, 1.050, 1.030, 0.965, 0.950, 0.970, 1.040, 1.078, 1.070, 1.050, 1.040, 1.040], [0.180, 0.200, 0.250, 0.300, 0.300, 0.290, 0.300, 0.330, 0.400, 0.440, 0.470, 0.490, 0.500, 0.500]),
            row([0.935, 0.975, 1.000, 1.010, 0.990, 0.925, 0.910, 0.935, 1.000, 1.036, 1.030, 1.012, 1.002, 1.002], [0.305, 0.440, 0.670, 0.808, 0.796, 0.650, 0.615, 0.690, 0.875, 0.922, 0.918, 0.905, 0.895, 0.895]),
            row([0.66, 0.660, 0.655, 0.652, 0.650, 0.650, 0.650, 0.650, 0.640, 0.632, 0.636, 0.645, 0.650, 0.650], [0.318, 0.455, 0.685, 0.823, 0.811, 0.665, 0.630, 0.705, 0.890, 0.937, 0.933, 0.918, 0.908, 0.908]),
            row([0.52, 0.52, 0.53, 0.54, 0.54, 0.55, 0.56, 0.55, 0.53, 0.51, 0.51, 0.51, 0.51, 0.51], [0.316, 0.385, 0.455, 0.520, 0.565, 0.590, 0.600, 0.620, 0.650, 0.665, 0.660, 0.650, 0.640, 0.640]),
            row(O, [0.318, 0.392, 0.468, 0.540, 0.592, 0.625, 0.640, 0.660, 0.690, 0.705, 0.700, 0.688, 0.678, 0.678])], [0.03, 0.03, 0.035, 0.020, 0.030], (-2.48, 2.66), ends=(0.030, 0.015), warp=warp, ns=[8, 4, 6, 4, 5, 8]))
    top = c.skin(Dome(-0.06, 0.55, 1.18, 1.55, 0.490, 0.475, (2.5, 2.7, 2.1), lambda z: 1 - 0.46 * ss(0.20, 1.45, z), lambda z: 0.17 * ss(0.30, 1.45, z) + 0.02 * ss(-0.2, -0.8, z))); arches(c, hull)
    # The deck lies deeper than the shoulders, so the tail is not rounded off but cut: one flat face, dark, leaning forward at the bottom.
    c.cut(prism(shape([(2.300, -0.1), (2.300, 0.270), (2.415, 0.560), (2.415, 1.6), (3.0, 1.6), (3.0, -0.1)]), -2, 2, "x", "black"))
    glasshouse(c, hull, top, [(-1.50, 0.630), (-0.60, 0.680), (0.18, 0.705), (0.60, 0.745)], wide=0.35)
    # Two props run from the roof to the corners of the tail and carry the wing.
    for s in (1, -1): c.add(tube([(s * 0.330, 0.945, 0.36), (s * 0.470, 0.965, 0.95), (s * 0.660, 0.985, 1.60), (s * 0.850, 1.005, 2.10)], 0.030, "acc_b", 14, ry=0.052))
    st = [(x, 1.015 - 0.030 * abs(x / 1.025) ** 4, 1.99 - 0.0 * abs(x), 0.44, 0.17) for x in np.linspace(-1.025, 1.025, 15)]; c.add(wing(st, "paint", 0.100, 0.075, 24, True, 27), 2); c.add(rbox((0, 1.100, 2.424), (2.03, 0.034, 0.010), 0.003, "tail"), 2)
    c.pair(prism(shape([(1.52, 0.80), (2.36, 0.80), (2.50, 1.115), (2.36, 1.130), (1.96, 1.040)], 0.03), 1.005, 1.027, "x", "acc_a", 0.006), 2)
    # The front is a single line of light from corner to corner, with a mouth of the same width below.
    light(c, hull, shape([(-0.905, 0.268), (0.905, 0.268), (0.905, 0.288), (-0.905, 0.288)], 0.004), -2.9, -2.0, "strip"); [light(c, hull, shape([(s * 0.60, 0.226), (s * 0.90, 0.226), (s * 0.90, 0.250), (s * 0.60, 0.250)], 0.004), -2.9, -2.0, "head", 0.04) for s in (1, -1)]; c.recess(prism(shape([(-0.56, 0.120), (0.56, 0.120), (0.56, 0.245), (-0.56, 0.245)], 0.012), -2.9, -1.9, "z", "black"), 0.22, "black")
    # Tunnels between the shoulders and the cabin, open at both ends; everything between the wheels is dark.
    c.recess(both(prism(shape([(0.500, -2.10), (0.565, -2.10), (0.565, -1.10), (0.520, -1.10)], 0.02), 0.2, 1.2, "y", "black")), 0.05, "black")
    q = shape([(-1.235, 0.13), (-1.215, 0.560), (-0.86, 0.470), (0.50, 0.500), (0.955, 0.640), (0.945, 0.130)], 0.03); c.recess(both(prism(q, 0.60, 1.3, "x", "black")), 0.120, "black"); [c.add((hull(0.010, "acc_b") - hull(0.130, "acc_b")) ^ both(prism(strip([(z, 0.10), (z + 0.10, 0.66)], 0.020).intersection(q), 0.6, 1.3, "x", "acc_b"))) for z in (0.60, 0.71, 0.82)]
    c.pair(prism(shape([(-1.10, 0.075), (0.95, 0.075), (0.95, 0.150), (-1.10, 0.150)], 0.01), 0.965, 0.980, "x", "acc_b", 0.003)); c.pair(prism(strip([(-1.08, 0.158), (0.94, 0.158)], 0.008), 0.968, 0.982, "x", "ring", 0.002))
    # Two fields of colour: the shoulders in the first, everything between them in the second.
    c.recess(prism(sg.box(-0.515, -2.8, 0.515, 2.6), 0.28, 1.2, "y", "acc_b") - prism(sg.box(-1.05, 0, 1.25, 2), -0.47, 0.47, "x", "acc_b"), 0.003, "acc_b"); c.recess(both(prism(shape([(0.70, -2.04), (0.98, -2.00), (0.98, -1.90), (0.70, -1.94)], 0.01), 0.4, 1.2, "y", "acc_c")), 0.003, "acc_c"); c.recess(both(prism(shape([(0.70, -1.86), (0.98, -1.82), (0.98, -1.78), (0.70, -1.82)], 0.006), 0.4, 1.2, "y", "acc_c")), 0.003, "acc_c")
    c.cut(prism(shape([(-0.93, 0.345), (0.93, 0.345), (0.93, 0.770), (0.72, 0.770), (0.600, 0.560), (-0.600, 0.560), (-0.72, 0.770), (-0.93, 0.770)], 0.03), 2.325, 2.9, "z", "black")); [blower(c, s * 0.735, 0.560, 2.35, 0.165, s) for s in (1, -1)]
    under(c, hull); c.add(prism(shape([(-1.00, -2.54), (1.00, -2.54), (1.045, -2.46), (1.045, -2.06), (-1.045, -2.06), (-1.045, -2.46)], 0.03), 0.056, 0.076, "y", "carbon", 0.004), 1); c.pair(prism(shape([(-2.50, 0.070), (-2.08, 0.070), (-2.08, 0.200), (-2.46, 0.160)], 0.015), 1.036, 1.050, "x", "acc_b", 0.003), 1)
    c.recess(both(prism(strip([(-0.50, 0.68), (-0.56, 0.50)], 0.0045), 0.3, 0.98, "x", "gap")), 0.010, "gap"); c.seam([(-1.05, 1.02), (-0.24, 1.02), (0.24, 1.02), (1.05, 1.02)], "y", 0.4, 1.2); mirrors(c, 0.730, 0.850, -0.82, (0.780, 0.680, -0.80), "carbon", (0.072, 0.028)); driver(c, 0.06, 0.130, -0.52); return c


def wave():
    c = Car(); c.closed = True; O = [0] * 13
    def warp(p):
        p = p.copy(); u = np.clip(np.abs(p[:, 0]) / 0.97, 0, 1.1); w = ss(-1.96, -2.72, p[:, 2]); p[:, 2] += w * 0.40 * u ** 2.2; v = ss(1.5, 2.55, p[:, 2]); p[:, 2] -= v * (0.24 * u ** 2.0 + 0.10 * ss(0.55, 0.28, p[:, 1])); return p
    zs = [-2.72, -2.46, -2.12, -1.70, -1.26, -0.80, -0.25, 0.32, 0.90, 1.46, 1.96, 2.30, 2.55]; row = lambda x, y: list(zip(zs, x, y)); yb = [0.190, 0.130, 0.098, 0.084, 0.078, 0.076, 0.076, 0.076, 0.082, 0.098, 0.165, 0.240, 0.310]
    hull = c.skin(Skin([row(O, yb), row([0.52, 0.82, 0.96, 1.000, 0.97, 0.90, 0.87, 0.89, 0.97, 1.060, 1.00, 0.88, 0.74], yb),
            row([0.60, 0.91, 1.035, 1.058, 1.030, 0.965, 0.940, 0.965, 1.040, 1.085, 1.045, 0.930, 0.78], [0.245, 0.285, 0.360, 0.420, 0.400, 0.370, 0.380, 0.420, 0.450, 0.470, 0.510, 0.530, 0.520]),
            row([0.48, 0.76, 0.890, 0.930, 0.885, 0.815, 0.790, 0.825, 0.920, 0.985, 0.930, 0.800, 0.65], [0.300, 0.480, 0.745, 0.880, 0.810, 0.690, 0.665, 0.745, 0.895, 0.975, 0.915, 0.800, 0.700]),
            row([0.18, 0.38, 0.550, 0.620, 0.600, 0.550, 0.540, 0.545, 0.560, 0.565, 0.510, 0.420, 0.34], [0.300, 0.425, 0.640, 0.800, 0.745, 0.670, 0.655, 0.695, 0.800, 0.890, 0.830, 0.735, 0.660]),
            row(O, [0.298, 0.410, 0.520, 0.605, 0.655, 0.680, 0.690, 0.705, 0.735, 0.755, 0.745, 0.705, 0.650])], [0.05, 0.16, 0.13, 0.22], (-2.72, 2.55), ends=(0.075, 0.030), warp=warp, ns=[8, 7, 8, 8, 8]))
    top = c.skin(Dome(-0.24, 0.55, 1.46, 2.45, 0.455, 0.470, (2.05, 2.1, 2.0), lambda z: 1 - 0.62 * ss(0.05, 2.1, z), lambda z: 0.24 * ss(0.20, 2.1, z) + 0.02 * ss(-0.3, -1.0, z))); arches(c, hull)
    glasshouse(c, hull, top, [(-1.80, 0.600), (-0.62, 0.690), (0.20, 0.720), (0.70, 0.760)])
    # Dark below, colour above, and one line of the second colour between them that swells from the nose to the tail.
    q = shape([(-1.24, 0.05), (-1.18, 0.400), (-0.70, 0.330), (0.00, 0.320), (0.60, 0.400), (0.96, 0.640), (0.960, 0.050)], 0.06); c.recess(both(prism(q, 0.60, 1.3, "x", "black")), 0.100, "black")
    c.recess(both(prism(shape([(-1.20, 0.425), (-0.70, 0.352), (0.00, 0.342), (0.58, 0.420), (0.93, 0.665), (0.80, 0.665), (0.46, 0.500), (0.00, 0.412), (-0.70, 0.398)], 0.004), 0.60, 1.3, "x", "acc_b")), 0.003, "acc_b")
    c.recess(prism(shape([(-0.045, -3.0), (0.045, -3.0), (0.27, -1.40), (-0.27, -1.40)], 0.0), 0.2, 1.2, "y", "acc_b"), 0.003, "acc_b"); c.recess(prism(shape([(-0.13, 1.60), (0.13, 1.60), (0.24, 2.8), (-0.24, 2.8)], 0.0), 0.5, 1.2, "y", "acc_b"), 0.003, "acc_b")
    c.pair(prism(strip([(-1.02, 0.088), (0.90, 0.088)], 0.008), 0.955, 0.984, "x", "ring", 0.002))
    # Scoops on the shoulders feed the fans.
    c.recess(both(prism(shape([(0.560, 0.42), (0.735, 0.46), (0.760, 0.92), (0.580, 0.96)], 0.06), 0.4, 1.2, "y", "black")), 0.060, "black")
    for s in (1, -1): light(c, hull, shape([(s * 0.56, 0.330), (s * 0.90, 0.420), (s * 0.975, 0.560), (s * 0.950, 0.570), (s * 0.880, 0.442), (s * 0.56, 0.354)], 0.006), -2.95, -1.95, "strip"); light(c, hull, shape([(s * 0.70, 0.395), (s * 0.860, 0.438), (s * 0.895, 0.505), (s * 0.72, 0.440)], 0.012), -2.95, -1.95, "head", 0.05)
    c.recess(prism(shape([(-0.62, 0.128), (0.62, 0.128), (0.74, 0.225), (0.0, 0.200), (-0.74, 0.225)], 0.025), -3.0, -1.95, "z", "black"), 0.20, "black")
    c.recess(prism(shape([(-0.60, 0.350), (0.60, 0.350), (0.66, 0.560), (0.40, 0.630), (-0.40, 0.630), (-0.66, 0.560)], 0.07), 2.0, 2.9, "z", "black"), 0.060, "black"); [blower(c, s * 0.315, 0.490, 2.42, 0.128, s) for s in (1, -1)]
    light(c, hull, strip([(-0.70, 0.575), (-0.42, 0.655), (0.42, 0.655), (0.70, 0.575)], 0.026), 2.0, 2.9, "tail")
    # Rudders: they stand on the haunches and lean outwards.
    for s in (1, -1): f = prism(shape([(1.30, 0.0), (2.24, 0.0), (2.50, 0.290), (2.34, 0.305)], 0.045), -0.010, 0.010, "x", "acc_a", 0.006).rotate([0, 0, -s * 17]).translate([s * 0.840, 0.850, 0]); c.add(f, 2); c.add(prism(strip([(2.300, 0.09), (2.475, 0.275)], 0.012), -0.012, 0.012, "x", "tail", 0.002).rotate([0, 0, -s * 17]).translate([s * 0.840, 0.850, 0]), 2)
    under(c, hull, 2.34, 0.60, 0.30, 0.34); c.add(prism(shape([(-0.50, -2.74), (0.50, -2.74), (0.88, -2.52), (1.045, -2.25), (1.045, -2.06), (-1.045, -2.06), (-1.045, -2.25), (-0.88, -2.52)], 0.06), 0.060, 0.078, "y", "carbon", 0.004), 1)
    c.recess(both(prism(strip([(-0.46, 0.70), (-0.52, 0.56)], 0.0045), 0.3, 0.95, "x", "gap")), 0.010, "gap"); mirrors(c, 0.710, 0.870, -0.86, (0.740, 0.700, -0.84), "carbon", (0.072, 0.028)); driver(c, 0.06, 0.130, -0.52); return c


KIND = {"a": dart, "b": hammer, "c": wave}
def build(style="a"): return KIND[style]()


WHEELS = dict(f=dict(r=RF, w=0.32, rim=0.80, style="shut9", rimmat="dark", spokemat="dark", lipmat="acc_b", nutmat="nut", dish=0.30), r=dict(r=RR, w=0.43, rim=0.77, style="shut9", rimmat="dark", spokemat="dark", lipmat="acc_b", nutmat="nut", dish=0.55))
