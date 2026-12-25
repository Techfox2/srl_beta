"""The guest: a folded-paper wedge from the eighties that somebody widened with boxes until it filled the lane. Engine behind the seats under slats, a jaw that scrapes the road, a wing with barn doors at its ends."""
from parts import *
from cabin import cabin

ZF, ZR, RF, RR = -1.42, 1.24, 0.335, 0.36


def build():
    c = Car(); c.closed = True; O = [0] * 11
    def warp(p):
        p = p.copy(); w = ss(-1.80, -2.34, p[:, 2]); u = np.abs(p[:, 0]) / 0.92; p[:, 2] += w * (0.16 * u ** 2.4 + 0.10 * ss(0.34, 0.16, p[:, 1])); v = ss(1.95, 2.28, p[:, 2]); p[:, 2] -= v * (0.05 * u ** 4 + 0.16 * ss(0.62, 0.24, p[:, 1]))
        # The flank is pressed in below the crease between the wheels and carries the air to the intake.
        d = ss(-0.90, -0.10, p[:, 2]) * ss(0.70, 0.45, p[:, 2]) * ss(0.60, 0.50, p[:, 1]) * ss(0.12, 0.26, p[:, 1]); p[:, 0] -= np.sign(p[:, 0]) * d * 0.060 * ss(0.5, 0.8, np.abs(p[:, 0])); return p
    zs = [-2.34, -2.1, -1.75, -1.42, -0.95, -0.4, 0.3, 0.8, 1.24, 1.8, 2.28]; row = lambda x, y: list(zip(zs, x, y)); yb = [0.17, 0.12, 0.10, 0.095, 0.095, 0.095, 0.095, 0.095, 0.10, 0.15, 0.28]
    keys = [row(O, yb), row([0.82, 0.87, 0.90, 0.905, 0.905, 0.90, 0.90, 0.905, 0.91, 0.90, 0.88], yb),
            row([0.865, 0.905, 0.930, 0.935, 0.935, 0.93, 0.93, 0.935, 0.94, 0.935, 0.915], [0.335, 0.375, 0.425, 0.468, 0.520, 0.560, 0.598, 0.625, 0.645, 0.662, 0.668]),
            row([0.800, 0.835, 0.855, 0.860, 0.862, 0.862, 0.865, 0.870, 0.872, 0.865, 0.845], [0.408, 0.474, 0.560, 0.632, 0.712, 0.772, 0.824, 0.860, 0.880, 0.892, 0.888]),
            row([0.62, 0.64, 0.65, 0.66, 0.67, 0.68, 0.69, 0.70, 0.70, 0.69, 0.68], [0.428, 0.496, 0.584, 0.656, 0.736, 0.794, 0.844, 0.878, 0.898, 0.910, 0.906]), row(O, [0.436, 0.504, 0.592, 0.664, 0.744, 0.800, 0.850, 0.884, 0.904, 0.916, 0.912])]
    hull = c.skin(Skin(keys, [0.03, 0.030, 0.022, 0.05], (-2.34, 2.28), crown=[0, 0, 0.002, 0.002, 0.002], ends=(0.022, 0.014), warp=warp, ns=[8, 6, 5, 4, 9]))
    # Flat roof, flat glass, thin pillars.
    def roof(p): p = p.copy(); t = ss(0.96, 1.135, p[:, 1]); q = p[:, 2] - 0.16; p[:, 1] += t * (0.012 * (1 - (p[:, 0] / 0.56) ** 2) - np.where(q > 0, 0.030 * (q / 0.5) ** 2, 0.022 * (q / 0.35) ** 2)); return p
    top = c.skin(Skin([[(0.70, 0, -1.10), (0.84, 0, -0.80), (1.135, 0, -0.10)], [(0.70, 0.80, -1.00), (0.84, 0.765, -0.70), (1.135, 0.560, -0.03)], [(0.70, 0.83, 0.30), (0.84, 0.795, 0.30), (1.135, 0.585, 0.30)], [(0.70, 0.80, 1.90), (0.92, 0.700, 1.36), (1.135, 0.520, 0.56)], [(0.70, 0, 2.10), (0.92, 0, 1.56), (1.135, 0, 0.62)]],
                      [0.050, 0.5, 0.060], (0.70, 1.135), axis="y", crown=[0.010, 0, 0.002, 0.010], ends=(0.01, 0.030), warp=roof, step=0.016, ns=[12, 9, 12, 10], cap=12))
    # The boxes over the wheels: flat walls, a chamfer, square ends that stand open behind.
    def box(z0, z1, zz, yt, xo, xi): r = lambda x, y: list(zip(zz, x, y)); n = len(zz); return Skin([r([0] * n, [0.115] * n), r([x - 0.012 for x in xo], [0.115] * n), r(xo, [0.30] * n), r(xo, [y - 0.060 for y in yt]), r([x - 0.075 for x in xo], yt), r(xi, [y - 0.004 for y in yt]), r([x - 0.06 for x in xi], [0.33] * n), r([0] * n, [0.33] * n)], [0.012, 0.02, 0.014, 0.014, 0.02, 0.01], (z0, z1), ends=(0.012, 0.010), ns=[6, 3, 3, 3, 4, 3, 4], step=0.02)
    fz = [-2.20, -1.90, -1.62, -1.42, -1.16, -0.92]; front = c.skin(box(-2.20, -0.92, fz, [0.500, 0.628, 0.738, 0.782, 0.792, 0.792], [0.935, 0.995, 1.018, 1.020, 1.020, 1.020], [0.74, 0.735, 0.73, 0.73, 0.735, 0.74]))
    rz = [0.46, 0.72, 0.98, 1.24, 1.60, 1.95, 2.20]; rear = c.skin(box(0.46, 2.20, rz, [0.800, 0.880, 0.930, 0.950, 0.955, 0.950, 0.938], [0.955, 1.015, 1.030, 1.032, 1.030, 1.022, 1.004], [0.76, 0.755, 0.75, 0.75, 0.75, 0.755, 0.76]))
    wells(c, (ZF, RF + 0.012, 0.380, 0.785), (ZR, RR + 0.010, 0.418, 0.785))
    # Further in the wheel housings stay under the skin: the wall of a box towards the bonnet has no hole in it.
    for z, y, r in ((ZF, RF + 0.012, 0.380), (ZR, RR + 0.010, 0.418)): c.cut(both(lathe([(0.56, 0), (0.80, 0), (0.80, r), (0.56, r)], "well", 72, "x", (0, y, z))) ^ hull(0.022, "well"))
    c.cut(top(0.026, "cabin") ^ prism(sg.box(-1.15, 0.68, 0.66, 1.4), -1, 1, "x", "cabin")); c.cut(hull(0.035, "cabin") ^ prism(sg.box(-0.98, 0.108, 0.46, 1.2), -0.66, 0.66, "x", "cabin"))
    # Rivets along the edges of the boxes.
    for z in np.arange(-2.02, -0.95, 0.105): y = float(np.interp(z, fz, [0.500, 0.628, 0.738, 0.782, 0.792, 0.792])); c.pair(ball((float(np.interp(z, fz, [0.935, 0.995, 1.018, 1.020, 1.020, 1.020])) - 0.036, y - 0.030, z), (0.0065, 0.0065, 0.0065), "metal", 8))
    for z in np.arange(0.56, 2.16, 0.115): y = float(np.interp(z, rz, [0.800, 0.880, 0.930, 0.950, 0.955, 0.950, 0.938])); c.pair(ball((float(np.interp(z, rz, [0.955, 1.015, 1.030, 1.032, 1.030, 1.022, 1.004])) - 0.036, y - 0.030, z), (0.0065, 0.0065, 0.0065), "metal", 8))
    ws = shape([(-0.700, 0.800), (0.700, 0.800), (0.512, 1.108), (-0.512, 1.108)], 0.028); glaze(c, top, ws, "z", -1.4, 0.10); banner(c, top, ws, 1.040)
    sw = shape([(-0.62, 0.838), (-0.075, 1.092), (0.33, 1.092), (0.40, 0.866)], 0.020); glaze(c, top, sw, "x", 0.4, 1.0, 0.014)
    # Behind the side window no glass but slats, body-coloured, leaning like everything else.
    qw = shape([(0.455, 0.872), (0.395, 1.080), (0.560, 1.066), (1.02, 0.952), (0.98, 0.905)], 0.012); c.recess(both(prism(qw, 0.4, 1.0, "x", "black")), 0.035, "black"); [c.add((top(-0.004, "acc_b") - top(0.026, "acc_b")) ^ both(prism(strip([(z, 0.85), (z - 0.13, 1.11)], 0.022).intersection(qw.buffer(0.002)), 0.4, 1.0, "x", "acc_b"))) for z in np.arange(0.52, 1.10, 0.068)]
    # Over the engine: black slats from pillar to pillar, all the way down to the tail.
    eng = shape([(-0.50, 0.72), (0.50, 0.72), (0.60, 1.42), (-0.60, 1.42)], 0.03); c.recess(prism(eng, 0.8, 1.4, "y", "black"), 0.055, "black"); [c.add((top(-0.012, "black") - top(0.030, "black")) ^ prism(sg.box(-0.62, z, 0.62, z + 0.066).intersection(eng.buffer(0.006)), 0.8, 1.4, "y", "black")) for z in np.arange(0.735, 1.40, 0.118)]
    v = shape([(-0.46, 1.60), (0.46, 1.60), (0.46, 2.12), (-0.46, 2.12)], 0.02); c.recess(prism(v, 0.7, 1.2, "y", "black"), 0.060, "black"); c.add((hull(0.010, "mesh") - hull(0.014, "drop")) ^ hexmesh_y(v.buffer(0.01)))
    # Doors, lids, the seams of the boxes.
    dl = [(-0.66, 0.745), (-0.70, 0.52), (-0.66, 0.20), (0.24, 0.20), (0.36, 0.48), (0.40, 0.70), (0.42, 0.845)]; c.recess(both(prism(strip(dl, 0.0045), 0.6, 1.2, "x", "gap")), 0.012, "gap"); c.seam([(-0.66, -1.06), (-0.64, -2.02), (0.64, -2.02), (0.66, -1.06)], "y", 0.3, 1.0); c.seam([(-0.62, 1.50), (-0.62, 2.20), (0.62, 2.20), (0.62, 1.50)], "y", 0.7, 1.2)
    c.add(both(rbox((0.905, 0.672, 0.18), (0.016, 0.016, 0.13), 0.004, "gloss")))
    # Headlamps that fold away, shut for the race, with a yellow pair in the jaw instead.
    for s in (1, -1): c.seam([(s * 0.30, -1.98), (s * 0.60, -1.94), (s * 0.60, -1.66), (s * 0.30, -1.70)], "y", 0.3, 1.0, close=True)
    # Two deep outlets in the lid with blades, and louvres over the front wheels.
    for s in (1, -1):
        q = shape([(s * 0.10, -1.56), (s * 0.50, -1.56), (s * 0.54, -1.20), (s * 0.10, -1.20)], 0.015); c.recess(prism(q, 0.4, 1.1, "y", "black"), 0.085, "black"); [c.add((hull(-0.003, "carbon") - hull(0.045, "carbon")) ^ prism(shape([(s * 0.09, z), (s * 0.55, z), (s * 0.55, z + 0.030), (s * 0.09, z + 0.030)]).intersection(q), 0.4, 1.1, "y", "carbon")) for z in (-1.50, -1.41, -1.32)]
    louvres(c, front, 0.780, 0.925, -1.66, -1.18, 7, 0.05, 0.005, "black", (0.4, 1.0))
    # The boxes stand open behind the front wheel; behind the door an intake as high as the crease.
    q = shape([(-0.935, 0.17), (-0.935, 0.70), (-0.70, 0.62), (-0.62, 0.17)], 0.012); c.recess(both(prism(q, 0.6, 1.2, "x", "black")), 0.075, "black"); [c.add((hull(0.008, "acc_b") - hull(0.055, "acc_b")) ^ both(prism(strip([(z, 0.16), (z - 0.05, 0.72)], 0.020).intersection(q), 0.6, 1.2, "x", "acc_b"))) for z in (-0.865, -0.805, -0.745, -0.685)]
    back = prism(shape([(0.905, 0.20), (1.006, 0.20), (1.006, 0.700), (0.905, 0.735)], 0.010), -1.03, -0.88, "z", "black"); c.cut(both(back)); [c.pair(rbox((0.955, y, -0.955), (0.100, 0.010, 0.060), 0.002, "carbon", (0.45, 0, 0))) for y in np.arange(0.27, 0.70, 0.080)]
    face = prism(shape([(0.845, 0.36), (0.990, 0.36), (0.980, 0.735), (0.845, 0.735)], 0.012), 0.42, 0.72, "z", "black"); c.cut(both(face)); [c.pair(rbox((0.918, y, 0.56), (0.140, 0.010, 0.080), 0.002, "acc_b", (-0.35, 0, 0))) for y in (0.46, 0.55, 0.64)]
    # The jaw: one wide mouth, two round ducts, fog lamps, and a lip far out in front.
    jaw = prism(shape([(-0.90, 0.075), (0.90, 0.075), (0.93, 0.29), (0.86, 0.335), (-0.86, 0.335), (-0.93, 0.29)], 0.012), -2.36, -2.02, "z", "black", 0.012); m = shape([(-0.46, 0.115), (0.46, 0.115), (0.44, 0.275), (-0.44, 0.275)], 0.015); jaw -= prism(m, -2.5, -2.20, "z", "black"); c.add(jaw, 1); c.add(hexmesh_z(m.buffer(0.004), -2.30), 1)
    for s in (1, -1): c.add(lathe([(-2.372, 0.0), (-2.372, 0.050), (-2.355, 0.058), (-2.30, 0.058), (-2.30, 0)], "chrome", 26, "z", (s * 0.735, 0.215, 0)), 1); c.add(ball((s * 0.735, 0.215, -2.368), (0.046, 0.046, 0.014), "amber", 20), 1); c.add(lathe([(-2.366, 0.030), (-2.366, 0.044), (-2.30, 0.044), (-2.30, 0.030)], "carbon", 26, "z", (s * 0.575, 0.200, 0)), 1); c.add(lathe([(-2.350, 0), (-2.350, 0.031), (-2.345, 0.031), (-2.345, 0)], "well", 20, "z", (s * 0.575, 0.200, 0)), 1)
    c.add(prism(shape([(-0.80, -2.56), (0.80, -2.56), (0.985, -2.42), (1.030, -1.80), (-1.030, -1.80), (-0.985, -2.42)], 0.03), 0.056, 0.076, "y", "carbon", 0.003), 1); c.pair(prism(shape([(-2.40, 0.076), (-1.82, 0.076), (-1.82, 0.235), (-2.20, 0.215)], 0.02), 1.010, 1.020, "x", "carbon", 0.002), 1); [c.pair(tube([(x, 0.076, -2.50), (x, 0.24, -2.345)], 0.0045, "metal", 6, smooth=False), 1) for x in (0.30, 0.66)]
    c.pair(prism(shape([(0.86, -2.24), (1.00, -2.14), (1.030, -1.86), (0.95, -1.86)], 0.01), -0.003, 0.003, "y", "carbon", 0.001).rotate([-14, 0, 6]).translate([-0.004, 0.900, 0.0]), 1)
    # Skirts, and two short pipes in front of the rear wheel would be too easy: this one breathes out in the middle of the tail, through four.
    c.pair(prism(shape([(-0.98, 0.056), (0.80, 0.056), (0.80, 0.150), (0.62, 0.185), (-0.92, 0.185), (-0.98, 0.150)], 0.012), 0.880, 1.005, "x", "carbon", 0.006)); c.pair(prism(shape([(-0.98, 0.150), (0.78, 0.150), (0.78, 0.166), (-0.98, 0.166)], 0.002), 0.990, 1.0085, "x", "acc_c", 0.001))
    pan = shape([(-0.80, 0.700), (0.80, 0.700), (0.80, 0.838), (-0.80, 0.838)], 0.012); c.recess(prism(pan, 1.9, 2.8, "z", "black"), 0.055, "black")
    for s in (1, -1): b = shape([(s * 0.44, 0.716), (s * 0.785, 0.716), (s * 0.785, 0.822), (s * 0.44, 0.822)], 0.010); c.add((hull(0.026, "tail") - hull(0.050, "tail")) ^ prism(b, 1.9, 2.8, "z", "tail"))
    for y in np.arange(0.722, 0.835, 0.0275): c.add((hull(0.002, "black") - hull(0.030, "black")) ^ prism(sg.box(-0.80, y - 0.0052, 0.80, y + 0.0052).intersection(pan), 1.9, 2.8, "z", "black"))
    grille(c, hull, shape([(-0.62, 0.44), (0.62, 0.44), (0.66, 0.655), (-0.66, 0.655)], 0.012), 1.8, 2.8, 0.16, 0.030, 0.012)
    for x in (0.070, 0.170): c.pair(lathe([(1.90, 0.040), (2.30, 0.040), (2.34, 0.045), (2.34, 0.051), (2.30, 0.047), (1.90, 0.047)], "titan", 28, "z", (x, 0.545, 0))); c.pair(lathe([(2.12, 0), (2.12, 0.041), (2.13, 0.041), (2.13, 0)], "well", 20, "z", (x, 0.545, 0)))
    c.recess(prism(shape([(-0.84, 0.10), (0.84, 0.10), (0.80, 0.41), (-0.80, 0.41)], 0.03), 1.8, 2.8, "z", "black"), 0.30, "black"); diffuser(c, hull, 1.62, 2.26, 0.835, 0.245, 8, 0.41, 0.060, 0.06); floor(c, hull, 0.060, (-2.10, 1.64), ((ZF, 0.42), (ZR, 0.44)), high=0.22); c.add(rbox((0, 0.33, 2.20), (0.05, 0.12, 0.03), 0.008, "rain")); c.add(rbox((0, 0.33, 2.08), (0.014, 0.10, 0.24), 0.004, "carbon"))
    # Mudguards of the rear boxes: the back stands open too, with a tow hook where nobody finds it.
    c.cut(both(prism(shape([(0.905, 0.30), (0.985, 0.30), (0.975, 0.62), (0.905, 0.62)], 0.010), 2.02, 2.4, "z", "black"))); c.add(tube([(0.52, 0.375, 2.18), (0.52, 0.375, 2.30), (0.545, 0.375, 2.325), (0.57, 0.375, 2.30), (0.57, 0.375, 2.18)], 0.0075, "red", 8))
    # The wing: a plank on two uprights, between two boards with the size of a door.
    rearwing(c, 0.985, 1.170, 2.08, 0.36, 0.13, [(0.40, [(1.86, 0.90), (2.12, 0.90), (2.24, 1.150), (2.36, 1.196), (2.12, 1.168)])], [(1.96, 0.900), (2.20, 0.860), (2.52, 1.02), (2.56, 1.350), (2.30, 1.365), (2.02, 1.245)], camber=0.06, t=0.085, gurney=0.022, bow=0.0)
    c.add(tube([(0.20, 1.128, 0.10), (0.20, 1.30, 0.16)], 0.0022, "black", 5, smooth=False)); c.add(tube([(-0.02, 0.785, -0.94), (0.10, 0.855, -0.76), (0.30, 0.935, -0.57)], 0.006, "black", 6))
    mirrors(c, 0.905, 0.925, -0.64, (0.775, 0.830, -0.60), "acc_b", (0.078, 0.045))
    cabin(c, x=-0.33, z=0.04, y=0.092, roof=1.135, dash=-0.74, belt=0.700, hw=0.66, hood_top=1.16, back=1.1)
    return c


def hexmesh_y(poly): return hexmesh(poly, 0.9, 0.026, 0.0035, "y", 0.4)
def hexmesh_z(poly, z): return hexmesh(poly, z, 0.026, 0.0035, "z", 0.006)


WHEELS = dict(f=dict(r=RF, w=0.31, rim=0.66, style="t12", rimmat="rimgold", nutmat="nut", bandmat="red", text="TARN", dish=0.62), r=dict(r=RR, w=0.38, rim=0.62, style="t12", rimmat="rimgold", nutmat="nut", bandmat="red", text="TARN", dish=0.78))
