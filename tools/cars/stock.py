"""SRL Stock: a big coupe built over a tube frame, after the stock cars that race in America today (only the shape: no names, no badges). A tall cabin with a high windscreen, a crease along the flank, wide lamps on the corners of the nose,
the window net, side pipes, and a spoiler that grows out of the boot lid from corner to corner."""
from coach import *
from cabin import cabin

ZF, ZR, R = -1.36, 1.43, 0.345
Z = [-2.42, -2.28, -2.05, -1.75, -1.36, -1.00, -0.65, 0.0, 0.65, 1.05, 1.43, 1.80, 2.15, 2.46]
LOW = [0.15, 0.13, 0.11, 0.10, 0.095, 0.095, 0.095, 0.095, 0.095, 0.10, 0.105, 0.13, 0.17, 0.215]


def pinch(p):
    """Doors further in than the wings, and flat faces round the wheels that stand out from the flank."""
    d = ss(-1.00, -0.70, p[:, 2]) * ss(1.08, 0.74, p[:, 2]) * ss(0.86, 0.70, p[:, 1]) * ss(0.12, 0.24, p[:, 1]); p[:, 0] -= np.sign(p[:, 0]) * d * 0.022; p = bulge(p, ZF, R, 0.020, 0.40, 0.53); return bulge(p, ZR, R, 0.020, 0.40, 0.57)


def body():
    f, t = side_view([(0.10, 0.10), (0.20, 0.035), (0.34, 0.0), (0.45, 0.0), (0.54, 0.035), (0.62, 0.095), (0.68, 0.16)]), side_view([(0.18, 0.08), (0.30, 0.035), (0.42, 0.0), (0.56, 0.0), (0.64, 0.020), (0.72, 0.050), (0.84, 0.042), (0.92, 0.008), (0.97, 0.0)])
    # From below: floor, sill, the lower edge of the flank, the crease, the shoulder, the edge of wings and lid, the bonnet, the middle.
    return hull(Z, [LOW, ([0.86, 0.89, 0.915, 0.930, 0.935, 0.928, 0.918, 0.914, 0.920, 0.930, 0.938, 0.934, 0.915, 0.885], LOW),
        ([0.900, 0.927, 0.946, 0.955, 0.958, 0.952, 0.944, 0.940, 0.946, 0.954, 0.961, 0.957, 0.940, 0.910], [0.29, 0.29, 0.29, 0.30, 0.30, 0.28, 0.27, 0.27, 0.28, 0.30, 0.32, 0.34, 0.36, 0.38]),
        ([0.884, 0.912, 0.932, 0.944, 0.949, 0.941, 0.930, 0.925, 0.932, 0.944, 0.953, 0.949, 0.930, 0.900], [0.490, 0.530, 0.580, 0.630, 0.662, 0.668, 0.672, 0.684, 0.706, 0.730, 0.752, 0.768, 0.778, 0.780]),
        ([0.842, 0.880, 0.907, 0.925, 0.933, 0.925, 0.912, 0.904, 0.912, 0.928, 0.938, 0.932, 0.910, 0.872], [0.560, 0.622, 0.684, 0.736, 0.776, 0.790, 0.797, 0.812, 0.834, 0.862, 0.886, 0.904, 0.913, 0.912]),
        ([0.73, 0.765, 0.79, 0.805, 0.813, 0.810, 0.803, 0.797, 0.802, 0.814, 0.822, 0.815, 0.790, 0.750], [0.596, 0.662, 0.726, 0.776, 0.814, 0.828, 0.834, 0.846, 0.868, 0.895, 0.919, 0.937, 0.946, 0.944]),
        ([0.50, 0.51, 0.52, 0.53, 0.54, 0.56, 0.60, 0.64, 0.66, 0.66, 0.66, 0.65, 0.62, 0.58], [0.606, 0.674, 0.736, 0.784, 0.822, 0.843, 0.858, 0.874, 0.890, 0.908, 0.927, 0.943, 0.952, 0.951]),
        [0.614, 0.684, 0.748, 0.797, 0.835, 0.856, 0.872, 0.884, 0.896, 0.911, 0.929, 0.945, 0.955, 0.955]],
        [0.045, 0.10, 0.012, 0.050, 0.060, 0.14], [0, 0.004, -0.012, 0.004, 0.004, 0.0, 0.006], lambda x, y: 0.215 * (x / 0.93) ** 3.2 + f(y), lambda x, y: 0.185 * (x / 0.93) ** 4 + t(y), pinch, ends=(0.050, 0.028))


def glass():
    return House([(-1.00, 0.815, 0.74), (-0.76, 0.790, 0.856), (-0.43, 0.742, 1.022), (-0.12, 0.694, 1.172), (0.14, 0.658, 1.250), (0.46, 0.648, 1.270), (0.78, 0.652, 1.248), (1.08, 0.662, 1.160), (1.40, 0.668, 1.030), (1.78, 0.655, 0.86)],
        [(-1.00, 0.778), (-0.86, 0.853), (-0.48, 1.078), (-0.13, 1.277), (0.07, 1.328), (0.37, 1.346), (0.66, 1.337), (0.93, 1.279), (1.21, 1.152), (1.52, 0.990), (1.78, 0.870)],
        [(-1.00, 0.862), (0.0, 0.870), (0.80, 0.868), (1.78, 0.81)], [(-1.00, 0.20), (-0.42, 0.150), (0.08, 0.05), (0.45, 0.0), (1.10, -0.05), (1.78, -0.10)], r=0.065)


def shell(c, b, g, top, ws=(-0.845, -0.165), rw=(0.88, 1.52), sun=1.166, doors=(-0.98, 1.44), quarter=True, sill=((-1, 0.846), (0.0, 0.874), (0.7, 0.894), (1.5, 0.940)), deck=(1.64, 0.72), stay=0.62):
    """Everything the bodies share between bonnet and boot: glass, net, shut lines, roof rails and flaps, pipes, sills, floor, mirrors, the inside."""
    c.cut(top(0.028, "cabin") ^ prism(sg.box(-0.90, 0.72, 1.38 if rw else 0.80, 1.6), -1, 1, "x", "cabin")); c.cut(b(0.035, "cabin") ^ prism(sg.box(-0.74, 0.16, 1.0, 1.2), -1, 1, "x", "cabin")); arch(c, b, ZF, 0.358, 0.398); swing(c, ZF, 0.80, R, 0.31, 20.0, 0.006); arch(c, b, ZR, 0.356, 0.386)
    w = g.front(*ws, 0.028, 0.045); pane(c, top, w, "z", -1.2, 0.3, 0.028); strip_on(c, top, w, sun, 1.6, a=-1.2, b=0.3); up = lambda z: float(np.ravel(g.ridge(z))[0])
    if rw: pane(c, top, g.above(*rw, 0.050, 0.07), "y", 0.85, 1.6, 0.026)
    q = g.side(*doors, sill, 0.030); d = shape(q.intersection(sg.box(-2, 0, 0.600, 2)), 0.028); pane(c, top, d, "x", 0.4, 1.0, 0.014)
    if quarter: k = shape(q.intersection(sg.box(0.655, 0, 2, 2)), 0.028); pane(c, top, k, "x", 0.4, 1.0, 0.014); c.add((top(-0.0005, "gloss") - top(0.003, "gloss")) ^ both(prism(shape([(0.76, 1.000), (0.98, 1.060), (0.98, 0.965)], 0.012), 0.4, 1.0, "x", "gloss")))
    # The net in the driver's window.
    net = Manifold(); e = d.buffer(-0.016); x0, y0, x1, y1 = e.bounds
    for i in range(6): net += (top(0.018, "black") - top(0.0215, "black")) ^ prism(e.intersection(strip([(x0, y0 + 0.02 + i * (y1 - y0) / 6), (x1, y0 + 0.02 + i * (y1 - y0) / 6)], 0.018)), -1.0, -0.4, "x", "black")
    for i in range(7): net += (top(0.018, "black") - top(0.0215, "black")) ^ prism(e.intersection(strip([(x0 + (i + 0.6) * (x1 - x0) / 7, y0), (x0 + (i + 0.6) * (x1 - x0) / 7, y1)], 0.018)), -1.0, -0.4, "x", "black")
    c.add(net, 6)
    # Shut lines of doors, lid and boot.
    s0 = float(np.interp(-0.55, *np.array(sill).T)) - 0.02; c.recess(both(prism(strip([(-0.555, s0), (-0.585, 0.62), (-0.565, 0.23), (0.615, 0.23), (0.680, 0.45), (0.690, 0.70), (0.628, 0.900)], 0.0045), 0.6, 1.2, "x", "gap")), 0.012, "gap")
    c.seam([(-0.76, -0.78), (-0.765, -1.25), (-0.72, -1.95), (-0.58, -2.12), (0.58, -2.12), (0.72, -1.95), (0.765, -1.25), (0.76, -0.78)], "y", 0.55, 1.05); z, x = deck; c.seam([(-x, z), (-x, 2.25), (-x + 0.05, 2.30), (x - 0.05, 2.30), (x, 2.25), (x, z), (-x, z)], "y", 0.8, 1.15)
    c.recess(both(prism(strip([(-1.755, 0.10), (-1.79, 0.38), (-1.90, 0.66)], 0.0045), 0.55, 1.2, "x", "gap")), 0.012, "gap"); c.recess(both(prism(strip([(1.830, 0.13), (1.865, 0.42), (2.02, 0.66)] + ([(2.9, 0.668)] if rw else [(2.10, 0.70)]), 0.0045), -0.01, 1.2, "x", "gap")), 0.012, "gap")
    # Bonnet: two fields of louvres, pins; a duct in each wing for the brakes.
    for s in (1, -1): slats(c, b, shape([(s * 0.145, -1.60), (s * 0.400, -1.57), (s * 0.420, -1.12), (s * 0.145, -1.12)], 0.028), 7, y=(0.55, 1.1), depth=0.06, tilt=0.45)
    pins(c, b, [(0.56, -2.03), (-0.56, -2.03), (0.66, -0.86), (-0.66, -0.86)], 0.016); v = shape([(-0.915, 0.300), (-0.885, 0.560), (-0.845, 0.600), (-0.775, 0.585), (-0.812, 0.300)], 0.016); c.recess(both(prism(v, 0.6, 1.2, "x", "black")), 0.075, "black")
    for y in (0.335, 0.395, 0.455, 0.515, 0.565): c.add((b(0.006, "black") - b(0.050, "black")) ^ both(prism(strip([(-0.93, y + 0.022), (-0.76, y - 0.014)], 0.0065).intersection(v), 0.6, 1.2, "x", "black")))
    # Roof: two rails, the flaps that rise when the car turns round, an aerial, a camera.
    for s in (1, -1): c.add((top(-0.011, "black") - top(0.004, "black")) ^ prism(shape([(s * 0.500, 0.06), (s * 0.508, 0.06), (s * 0.512, 0.84), (s * 0.504, 0.84)]), 1.0, 1.6, "y", "black")); c.recess(prism(strip([(s * 0.08, 0.47), (s * 0.44, 0.47), (s * 0.44, 0.67), (s * 0.08, 0.67)], 0.004, True), 1.0, 1.6, "y", "gap"), 0.008, "gap")
    c.add(tube([(0, up(0.76) - 0.01, 0.76), (0, up(0.76) + 0.13, 0.81)], 0.0022, "black", 5, smooth=False)); c.add(rbox((-0.28, up(0.30) + 0.001, 0.30), (0.055, 0.034, 0.10), 0.014, "black"))
    o = sg.Point(1.24, 0.800).buffer(0.050, quad_segs=12); c.recess(flip(prism(strip(list(o.exterior.coords), 0.004), 0.6, 1.2, "x", "gap")), 0.008, "gap"); c.add(flip((b(0.0002, "metal") - b(0.006, "metal")) ^ prism(o.buffer(-0.012).difference(o.buffer(-0.021)), 0.6, 1.2, "x", "metal")))
    # Side pipes, sills, floor, mirrors.
    for z in (0.62, 0.735): c.cut(both(lathe([(0.78, 0), (1.2, 0), (1.2, 0.050), (0.78, 0.050)], "black", 32, "x", (0, 0.168, z)))); c.pair(lathe([(0.76, 0.036), (0.925, 0.036), (0.932, 0.039), (0.925, 0.0425), (0.76, 0.0425)], "titan", 32, "x", (0, 0.168, z))); c.pair(lathe([(0.78, 0), (0.82, 0), (0.82, 0.037), (0.78, 0.037)], "well", 20, "x", (0, 0.168, z)))
    skirt(c, b, -0.93, 1.00, 0.058, 0.07, 0.016); belly(c, b, 0.064, -2.35, 1.80, ((ZF, 0.41), (ZR, 0.41)))
    mirrors(c, 0.890, 0.968, -0.46, (0.780, 0.866, -0.42), "acc_a", (0.094, 0.050)); cabin(c, x=-0.34, z=0.36, y=0.17, roof=up(0.36) - 0.077, dash=-0.40, belt=0.842, hw=0.72, hood_top=1.20, back=0.95, stay=stay)


def blade(c, b, x, z, h=0.135, lean=0.62, sweep=0.10, ribs=(0.20, 0.55)):
    """The spoiler: one board that stands on the lid over its whole width, sunk into it like a real one is bolted to it. Towards the corners it runs down into the wings, and a cheek on each side ties its end to them. x: how far out it goes, z: where it stands."""
    skin = b(); back = lambda q: z - sweep * (np.abs(q) / x) ** 3; q = np.linspace(0, x, 40); lid = PchipInterpolator(q, [probe(skin, u, back(u), "y") for u in q]); top_ = lambda u: h * (1 - 0.62 * ss(x * 0.80, x, np.abs(u))) * (1 - 0.10 * (np.abs(u) / x) ** 2)
    e = np.linspace(-x, x, 81); o = sg.Polygon(np.concatenate([np.stack([e, np.full(81, -0.030)], 1), np.stack([e, top_(e)], 1)[::-1]])); m = prism(o, -0.004, 0.004, "z", "carbon", 0.0015).refine_to_length(0.030)
    stand = lambda P: np.stack([P[:, 0], lid(np.minimum(np.abs(P[:, 0]), x)) + P[:, 1] * np.cos(lean), back(P[:, 0]) + P[:, 1] * np.sin(lean) + P[:, 2]], 1); c.add(bent(m, stand, "carbon"), 2)
    # A flange along its foot, bolts in it, ribs behind it, and the cheeks.
    foot = sg.Polygon(np.concatenate([np.stack([e, back(e) - 0.042], 1), np.stack([e, back(e) + 0.004], 1)[::-1]])).buffer(-0.004).buffer(0.004); c.add((b(-0.0045, "carbon") - b(0.004, "carbon")) ^ prism(foot, 0.6, 1.3, "y", "carbon"), 2)
    for u in np.linspace(-x * 0.88, x * 0.88, 9): c.add((b(-0.0075, "metal") - b(0.0, "metal")) ^ prism(sg.Point(u, float(back(u)) - 0.025).buffer(0.0065, quad_segs=4), 0.6, 1.3, "y", "metal"), 2)
    def rib(u, t, far, mat="carbon"): y0, z0, k = float(lid(u)), float(back(u)), float(top_(u)); return prism(shape([(z0 - far, y0 - 0.020), (z0 + 0.010, y0 - 0.030), (z0 + k * 0.94 * np.sin(lean), y0 + k * 0.94 * np.cos(lean)), (z0 + k * 0.80 * np.sin(lean) - 0.010, y0 + k * 0.82 * np.cos(lean))], 0.004), u - t, u + t, "x", mat, 0.001)
    for u in ribs: c.pair(rib(u, 0.0025, 0.060), 2)
    c.pair(rib(x - 0.006, 0.0045, 0.150), 2)


def under(c, b, z=2.40, w=0.70, y=0.300, n=6):
    """Below the rear bumper: a black valance and the tunnel of the floor."""
    zone(c, b, prism(shape([(-1.2, 0), (1.2, 0), (1.2, 0.300), (0.80, 0.300), (0.70, 0.352), (-0.70, 0.352), (-0.80, 0.300), (-1.2, 0.300)], 0.02), 1.6, 2.9, "z", "carbon") ^ prism(sg.Polygon([(1.830, 0), (1.855, 0.4), (3, 0.4), (3, 0)]), -2, 2, "x", "carbon")); venturi(c, b, 1.80, z, w, y, n, over=0.030)


def build():
    c = Car(); c.closed = True; b = c.skin(body()); g = glass(); top = c.skin(g.skin); shell(c, b, g, top)
    # Nose: a slim grille between the lamps, a wide mouth below it with an upright on each side, the board.
    zone(c, b, prism(sg.Polygon([(-3, 0), (-1.75, 0), (-1.755, 0.155), (-3, 0.155)]), -2, 2, "x", "carbon"))
    m = shape([(-0.60, 0.160), (0.60, 0.160), (0.715, 0.235), (0.655, 0.392), (-0.655, 0.392), (-0.715, 0.235)], 0.035); mouth(c, b, m, -2.8, -1.8, 0.28, inset=0.050); u = shape([(-0.440, 0.470), (0.440, 0.470), (0.462, 0.505), (0.430, 0.548), (-0.430, 0.548), (-0.462, 0.505)], 0.014); mouth(c, b, u, -2.8, -1.8, 0.12, inset=0.022)
    for s in (1, -1):
        c.add((b(0.004, "gloss") - b(0.055, "gloss")) ^ prism(sg.Polygon([(s * 0.375, 0.15), (s * 0.395, 0.15), (s * 0.385, 0.40), (s * 0.365, 0.40)]).intersection(m.buffer(0.002)), -2.8, -1.8, "z", "gloss"))
        # Lamps as wide as a forearm: two square lights behind each other, a line of light over them that goes round the corner.
        L = shape([(s * 0.495, 0.478), (s * 0.780, 0.452), (s * 0.905, 0.478), (s * 0.915, 0.592), (s * 0.835, 0.622), (s * 0.515, 0.560)], 0.016); lamp(c, b, L, -2.8, -1.6, 0.085); W = L.buffer(-0.010); inlay(c, b, strip([(s * 0.505, 0.544), (s * 0.835, 0.606), (s * 0.900, 0.582), (s * 0.892, 0.480)], 0.0105).intersection(W), -2.8, -1.6, 0.012, 0.026, "strip")
        for x, y in ((0.600, 0.512), (0.710, 0.520), (0.815, 0.534)): projector(c, b, s * x, y, 0.0300, 0.030, 32)
    hook(c, 0.50, 0.425, -2.35)
    # Tail: a dark band let in under the lid, lamps of two bars under red glass, the bumper swelling out below.
    B = shape([(-0.890, 0.690), (0.890, 0.690), (0.884, 0.856), (-0.884, 0.856)], 0.024); zone(c, b, prism(B, 1.9, 2.9, "z", "gloss"), "gloss", 0.010)
    for s in (1, -1):
        for x0, x1 in ((0.350, 0.604), (0.624, 0.876)):
            L = shape([(s * x0, 0.702), (s * x1, 0.702), (s * x1, 0.844), (s * x0, 0.844)], 0.026); lamp(c, b, L, 1.9, 2.9, 0.055, "redglass"); inlay(c, b, L.buffer(-0.004), 1.9, 2.9, 0.036, 0.046, "optic"); W = L.buffer(-0.018); inlay(c, b, W.difference(W.buffer(-0.017)), 1.9, 2.9, 0.010, 0.024, "tail")
    c.recess(prism(shape([(-0.27, 0.490), (0.27, 0.490), (0.25, 0.625), (-0.25, 0.625)], 0.018), 1.9, 2.9, "z", "paint"), 0.0045, "paint")
    for s in (1, -1): mouth(c, b, shape([(s * 0.700, 0.385), (s * 0.855, 0.385), (s * 0.850, 0.450), (s * 0.720, 0.450)], 0.015), 1.8, 2.9, 0.07, inset=0.020)
    under(c, b); blade(c, b, 0.868, 2.345)
    ground(c, b, -1.76, 0.062, 0.013, 0.058, 0.965)
    for x in (0.28, 0.60): c.pair(tube([(x, 0.072, -2.43 + 0.185 * (x / 0.93) ** 3), (x, 0.170, -2.36 + 0.185 * (x / 0.93) ** 3)], 0.0045, "metal", 6, smooth=False), 1)
    return c


WHEELS = dict(f=dict(r=R, w=0.31, rim=0.668, spokes="fork10", rimmat="forged", nutmat="nut", bandmat="band", text="TARN", dish=0.26), r=dict(r=R, w=0.31, rim=0.668, spokes="fork10", rimmat="forged", nutmat="nut", bandmat="band", text="TARN", dish=0.26))
