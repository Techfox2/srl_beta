"""The guest: a wedge from the eighties that somebody widened with riveted boxes until it filled the lane. Engine behind the seats under slats, a jaw that scrapes the road, a wing with barn doors at its ends.
The sheet metal is folded, but it is metal: every fold has a radius, and the boxes swell out of the doors and run in again towards the tail."""
from coach import *
from cabin import cabin

ZF, ZR, RF, RR = -1.42, 1.24, 0.335, 0.36
Z = [-2.34, -2.18, -1.95, -1.70, -1.42, -1.05, -0.60, 0.0, 0.50, 0.90, 1.24, 1.65, 2.00, 2.28]
FZ, FY, FX = [-2.22, -2.02, -1.78, -1.55, -1.32, -1.08, -0.90], [0.478, 0.585, 0.695, 0.768, 0.798, 0.800, 0.792], [0.905, 0.960, 1.004, 1.022, 1.026, 1.018, 1.000]
RZ, RY, RX = [0.34, 0.56, 0.82, 1.08, 1.34, 1.64, 1.94, 2.20], [0.775, 0.842, 0.905, 0.944, 0.958, 0.958, 0.948, 0.930], [0.925, 0.978, 1.018, 1.034, 1.036, 1.028, 1.004, 0.965]


def body():
    f, t = side_view([(0.10, 0.09), (0.20, 0.05), (0.32, 0.0), (0.46, 0.02)]), side_view([(0.28, 0.13), (0.42, 0.055), (0.64, 0.015), (0.86, 0.0), (0.93, 0.02)])
    def more(p): d = ss(-0.95, -0.15, p[:, 2]) * ss(0.75, 0.40, p[:, 2]) * ss(0.62, 0.50, p[:, 1]) * ss(0.12, 0.28, p[:, 1]); p[:, 0] -= np.sign(p[:, 0]) * d * 0.062 * ss(0.5, 0.8, np.abs(p[:, 0])); return p
    low = [0.17, 0.135, 0.11, 0.10, 0.095, 0.095, 0.095, 0.095, 0.095, 0.095, 0.10, 0.13, 0.19, 0.26]
    return hull(Z, [low, ([0.82, 0.86, 0.885, 0.90, 0.905, 0.905, 0.90, 0.90, 0.90, 0.905, 0.91, 0.905, 0.895, 0.875], low), ([0.868, 0.898, 0.918, 0.930, 0.935, 0.935, 0.930, 0.928, 0.930, 0.935, 0.940, 0.938, 0.928, 0.908], [0.335, 0.365, 0.398, 0.432, 0.468, 0.512, 0.552, 0.588, 0.610, 0.628, 0.642, 0.656, 0.664, 0.668]),
        ([0.805, 0.830, 0.847, 0.856, 0.860, 0.862, 0.862, 0.864, 0.867, 0.870, 0.872, 0.868, 0.858, 0.840], [0.405, 0.448, 0.508, 0.570, 0.632, 0.698, 0.756, 0.808, 0.840, 0.864, 0.880, 0.890, 0.893, 0.890]), ([0.62, 0.635, 0.645, 0.655, 0.662, 0.670, 0.678, 0.688, 0.695, 0.698, 0.700, 0.695, 0.688, 0.680], [0.426, 0.470, 0.530, 0.593, 0.655, 0.720, 0.778, 0.828, 0.858, 0.881, 0.897, 0.907, 0.911, 0.908]),
        [0.434, 0.478, 0.538, 0.601, 0.663, 0.728, 0.785, 0.834, 0.864, 0.887, 0.903, 0.913, 0.917, 0.914]], [0.035, 0.034, 0.030, 0.10], [0, 0.003, 0.003, 0.002, 0.004], lambda x, y: 0.155 * (x / 0.92) ** 2.6 + f(y), lambda x, y: 0.10 * (x / 0.92) ** 3.4 + t(y), more, ends=(0.030, 0.022), nf=6)


def glass():
    return House([(-1.20, 0.800, 0.700), (-1.00, 0.770, 0.800), (-0.66, 0.708, 0.935), (-0.32, 0.645, 1.045), (-0.06, 0.602, 1.092), (0.20, 0.594, 1.098), (0.48, 0.590, 1.080), (0.82, 0.600, 1.018), (1.18, 0.618, 0.945), (1.52, 0.63, 0.87)],
        [(-1.20, 0.735), (-1.07, 0.795), (-0.70, 0.955), (-0.34, 1.090), (-0.14, 1.124), (0.10, 1.136), (0.36, 1.128), (0.62, 1.094), (0.95, 1.030), (1.28, 0.958), (1.52, 0.90)], [(-1.20, 0.845), (0.0, 0.850), (0.70, 0.835), (1.52, 0.78)], [(-1.20, 0.13), (-0.60, 0.10), (-0.10, 0.03), (0.30, 0.0), (1.52, -0.02)], low=0.66, r=0.048, bow=0.004, dome=0.008, s=0.045)


def box(zz, yt, xo, xi, low=0.112):
    n = len(zz); low = [low] * n if np.isscalar(low) else low; x, y = np.array(xo), np.array(yt); r = lambda a, b: lines(zz, a, b, s=0.09); return Skin([r([0] * n, low), r(x - 0.030, low), r(x, [0.33] * n), r(x - 0.012, y - 0.085), r(x - 0.092, y), r([xi] * n, y - 0.012), r([xi - 0.05] * n, [0.33] * n), r([0] * n, [0.33] * n)], [0.03, 0.12, 0.045, 0.040, 0.02, 0.01], (zz[0], zz[-1]), crown=[0, 0, 0.002, 0, 0, 0, 0], ends=(0.045, 0.030), ns=[4, 5, 5, 3, 4, 3, 3], nf=7, step=0.02)


def build():
    c = Car(); c.closed = True; b = c.skin(body()); g = glass(); top = c.skin(g.skin); front, rear = c.skin(box(FZ, FY, FX, 0.655)), c.skin(box(RZ, RY, RX, 0.612, [0.112] * 5 + [0.135, 0.185, 0.235]))
    swing(c, ZF, 0.865, RF, 0.31, 20.0, 0.008)
    for z, y, r, x in ((ZF, RF + 0.012, 0.382, 0.690), (ZR, RR + 0.010, 0.402, 0.632)): c.cut(both(lathe([(x, 0), (1.4, 0), (1.4, r), (x, r)], "well", 96, "x", (0, y, z)))); c.cut(both(lathe([(0.56, 0), (0.80, 0), (0.80, r), (0.56, r)], "well", 84, "x", (0, y, z))) ^ b(0.022, "well"))
    c.cut(top(0.026, "cabin") ^ prism(sg.box(-1.15, 0.68, 0.66, 1.4), -1, 1, "x", "cabin")); c.cut(b(0.035, "cabin") ^ prism(sg.box(-0.98, 0.108, 0.46, 1.2), -0.66, 0.66, "x", "cabin"))
    # Rivets along the edges of the boxes.
    for zz, yy, xx, a, e in ((FZ, FY, FX, -2.06, -0.95), (RZ, RY, RX, 0.52, 2.14)):
        X, Y = flow(list(zip(zz, xx)), 0.09), flow(list(zip(zz, yy)), 0.09)
        for z in np.arange(a, e, 0.105): x, y = float(np.ravel(X(z))[0]), float(np.ravel(Y(z))[0]); c.pair(ball((x - 0.047, y - 0.034, z), (0.006, 0.006, 0.006), "metal", 8))
    # Flat glass in thin frames; behind the side window no glass but slats.
    ws = g.above(-1.045, -0.185, 0.026, 0.05); pane(c, top, ws, "y", 0.70, 1.4, 0.026); strip_on(c, top, ws, -0.375, 0.2, "y", 0.70, 1.4)
    q = g.side(-1.02, 1.02, [(-1.1, 0.780), (-0.5, 0.812), (0.0, 0.848), (0.5, 0.880), (1.1, 0.920)], 0.026); pane(c, top, shape(q.intersection(sg.box(-2, 0, 0.365, 2)), 0.02), "x", 0.4, 1.0, 0.014)
    qw = shape(q.intersection(sg.box(0.425, 0, 2, 2)), 0.014); c.recess(both(prism(qw, 0.4, 1.0, "x", "black")), 0.038, "black"); [c.add((top(-0.003, "acc_b") - top(0.028, "acc_b")) ^ both(prism(strip([(z, 0.84), (z - 0.13, 1.11)], 0.022).intersection(qw.buffer(0.002)), 0.4, 1.0, "x", "acc_b"))) for z in np.arange(0.52, 1.14, 0.070) if strip([(z, 0.84), (z - 0.13, 1.11)], 0.022).intersection(qw.buffer(0.002)).area > 2e-4]
    # Over the engine: black slats from pillar to pillar, all the way down to the tail.
    slats(c, top, shape([(-0.470, 0.545), (0.470, 0.545), (0.505, 1.30), (-0.505, 1.30)], 0.03), 7, y=(0.8, 1.4), depth=0.060, tilt=0.34, mat="black", t=0.007); mouth(c, b, shape([(-0.46, 1.62), (0.46, 1.62), (0.46, 2.08), (-0.46, 2.08)], 0.03), 0.7, 1.2, 0.060, "y", inset=0.012)
    # Doors, lids, headlamps that fold away and stay shut for the race.
    c.recess(both(prism(strip([(-0.78, 0.745), (-0.80, 0.52), (-0.74, 0.20), (0.22, 0.20), (0.34, 0.48), (0.38, 0.70), (0.395, 0.850)], 0.0045), 0.6, 0.97, "x", "gap")), 0.012, "gap"); c.seam([(-0.585, -1.10), (-0.575, -2.07), (0.575, -2.07), (0.585, -1.10)], "y", 0.3, 1.0); c.seam([(-0.62, 1.50), (-0.62, 2.16), (0.62, 2.16), (0.62, 1.50)], "y", 0.7, 1.2); c.add(both(rbox((0.905, 0.672, 0.12), (0.016, 0.016, 0.13), 0.004, "gloss")))
    for s in (1, -1):
        c.seam([(s * 0.30, -2.00), (s * 0.55, -1.965), (s * 0.55, -1.685), (s * 0.30, -1.72)], "y", 0.3, 1.0, close=True); slats(c, b, shape([(s * 0.10, -1.58), (s * 0.50, -1.58), (s * 0.54, -1.20), (s * 0.10, -1.20)], 0.022), 5, y=(0.4, 1.1), depth=0.085, tilt=0.5); slats(c, front, shape([(s * 0.785, -1.68), (s * 0.915, -1.68), (s * 0.915, -1.18), (s * 0.785, -1.18)], 0.018), 8, y=(0.4, 1.0), depth=0.045, mat="black")
    # Behind the front wheel the box stands open; ahead of the rear wheel the other one breathes in.
    c.cut(both(prism(shape([(0.905, 0.19), (1.000, 0.19), (0.995, 0.690), (0.905, 0.735)], 0.018), -1.025, -0.85, "z", "black"))); [c.pair(rbox((0.950, y, -0.955), (0.088, 0.008, 0.060), 0.002, "carbon", (0.45, 0, 0))) for y in np.arange(0.27, 0.70, 0.080)]
    c.cut(both(prism(shape([(0.850, 0.34), (1.000, 0.34), (0.985, 0.760), (0.850, 0.760)], 0.022), 0.20, 0.76, "z", "black"))); [c.pair(rbox((0.918, y, 0.58), (0.130, 0.009, 0.080), 0.002, "acc_b", (-0.35, 0, 0))) for y in (0.44, 0.54, 0.64)]
    q = shape([(-0.93, 0.20), (-0.92, 0.66), (-0.72, 0.58), (-0.64, 0.20)], 0.020); c.recess(both(prism(q, 0.6, 0.985, "x", "black")), 0.070, "black"); [c.add((b(0.006, "acc_b") - b(0.055, "acc_b")) ^ both(prism(strip([(z, 0.16), (z - 0.05, 0.72)], 0.018).intersection(q), 0.6, 0.985, "x", "acc_b"))) for z in (-0.86, -0.80, -0.74, -0.68)]
    # The jaw: black, with one wide mouth, a brake duct and a yellow lamp under glass on each side, and a lip far out in front.
    t = lambda q, m: prism(q, -2.8, -1.85, "z", m); zone(c, b, t(shape([(-1.2, 0), (1.2, 0), (1.2, 0.345), (-1.2, 0.345)]), "black"), "black", 0.004); zone(c, front, t(shape([(-1.2, 0), (1.2, 0), (1.2, 0.345), (-1.2, 0.345)]), "black"), "black", 0.004)
    mouth(c, b, shape([(-0.44, 0.165), (0.44, 0.165), (0.47, 0.225), (0.43, 0.305), (-0.43, 0.305), (-0.47, 0.225)], 0.022), -2.8, -1.8, 0.24, inset=0.030)
    for s in (1, -1): L = shape([(s * 0.655, 0.185), (s * 0.825, 0.195), (s * 0.830, 0.305), (s * 0.655, 0.305)], 0.024); lamp(c, b, L, -2.8, -1.8, 0.070, "amberglass"); projector(c, b, s * 0.742, 0.247, 0.036, 0.024, 32, 0.5); mouth(c, b, shape([(s * 0.510, 0.185), (s * 0.610, 0.185), (s * 0.610, 0.305), (s * 0.510, 0.305)], 0.022), -2.8, -1.8, 0.16)
    ground(c, b, -1.80, 0.056, 0.016, 0.120, 1.0); [c.pair(tube([(x, 0.072, -2.415 + 0.15 * x ** 2.6), (x, 0.215, -2.300 + 0.15 * x ** 2.6)], 0.0045, "metal", 6, smooth=False), 1) for x in (0.28, 0.60)]; canard(c, front, 0.430, -2.13, -1.80, 0.055, 0.075, x0=0.76)
    # Tail: a dark band with slats over the lamps, honeycomb below, four pipes in the middle of it.
    u = lambda q, m: prism(q, 1.7, 2.9, "z", m); B = shape([(-0.800, 0.700), (0.800, 0.700), (0.800, 0.840), (-0.800, 0.840)], 0.018); zone(c, b, u(B, "gloss"), "gloss", 0.030)
    for s in (1, -1): L = shape([(s * 0.430, 0.712), (s * 0.788, 0.712), (s * 0.788, 0.828), (s * 0.430, 0.828)], 0.012); inlay(c, b, L, 1.7, 2.9, 0.0235, 0.0262, "drop"); c.add((b(0.0235, "redglass") - b(0.0262, "drop")) ^ u(L, "drop")); inlay(c, b, L.buffer(-0.004), 1.7, 2.9, 0.044, 0.050, "optic"); c.recess(u(L.buffer(-0.002), "gloss"), 0.055, "gloss"); inlay(c, b, shape([(s * 0.450, 0.745), (s * 0.770, 0.745), (s * 0.770, 0.795), (s * 0.450, 0.795)], 0.012), 1.7, 2.9, 0.030, 0.042, "tail")
    for y in np.arange(0.727, 0.835, 0.0285): c.add((b(0.002, "black") - b(0.022, "black")) ^ u(sg.box(-0.80, y - 0.0045, 0.80, y + 0.0045).intersection(B), "black"))
    mouth(c, b, shape([(-0.62, 0.460), (0.62, 0.460), (0.66, 0.655), (-0.66, 0.655)], 0.024), 1.7, 2.9, 0.16, inset=0.040); pipes(c, [(s * x, 0.555) for s in (1, -1) for x in (0.070, 0.172)], 0.046, 1.95, 2.315)
    zone(c, b, u(shape([(-1.2, 0), (1.2, 0), (1.2, 0.410), (-1.2, 0.410)]), "carbon")); c.cut(both(prism(shape([(0.905, 0.30), (0.960, 0.30), (0.945, 0.64), (0.905, 0.64)], 0.012), 2.02, 2.5, "z", "black"))); venturi(c, b, 1.58, 2.22, 0.70, 0.375, 7, over=0.055, tyre=(RR, ZR, RR + 0.03, 0.62)); belly(c, b, 0.060, -2.15, 1.60, ((ZF, 0.42), (ZR, 0.44))); c.add(rbox((0, 0.415, 2.225), (0.115, 0.042, 0.05), 0.008, "black")); c.add(rbox((0, 0.415, 2.250), (0.100, 0.030, 0.012), 0.006, "rain")); hook(c, 0.52, 0.430, 2.24, back=-0.06)
    # Sills as deep as a hand, with a line in the third colour.
    c.pair(prism(shape([(-0.92, 0.056), (0.74, 0.056), (0.74, 0.150), (0.58, 0.182), (-0.86, 0.182), (-0.92, 0.150)], 0.02), 0.870, 0.985, "x", "carbon", 0.010)); c.pair(prism(shape([(-0.88, 0.150), (0.70, 0.150), (0.70, 0.164), (-0.88, 0.164)], 0.004), 0.975, 0.9875, "x", "acc_c", 0.001))
    # The wing: a plank on two uprights, between two boards with the size of a door.
    main_wing(c, 0.985, 1.165, 2.02, 0.37, 0.130, camber=0.06, t=0.09, end=[(1.92, 0.905), (2.16, 0.870), (2.44, 1.00), (2.50, 1.070), (2.51, 1.330), (2.28, 1.350), (1.97, 1.240)], gurney=0.020); c.pair(prism(shape([(1.80, 0.89), (2.06, 0.89), (2.17, 1.140), (2.30, 1.190), (2.06, 1.165)], 0.018), 0.394, 0.407, "x", "carbon", 0.003), 2)
    c.add(tube([(0.20, 1.125, 0.10), (0.20, 1.29, 0.16)], 0.0022, "black", 5, smooth=False)); w = lambda x, z: (x, probe(top(), x, z, "y") + 0.006, z); c.add(tube([w(-0.02, -1.00), w(0.10, -0.78), w(0.28, -0.52)], 0.006, "black", 6)); mirrors(c, 0.905, 0.925, -0.66, (0.775, 0.830, -0.62), "acc_b", (0.080, 0.045))
    cabin(c, x=-0.33, z=0.04, y=0.092, roof=1.080, dash=-0.74, belt=0.700, hw=0.66, hood_top=1.16, back=1.1)
    return c


WHEELS = dict(f=dict(r=RF, w=0.31, rim=0.66, spokes="twin12", rimmat="rimgold", lipmat="silver", nutmat="nut", bandmat="red", text="TARN", dish=0.55), r=dict(r=RR, w=0.38, rim=0.62, spokes="twin12", rimmat="rimgold", lipmat="silver", nutmat="nut", bandmat="red", text="TARN", dish=0.80))
