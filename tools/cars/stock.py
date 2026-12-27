"""SRL Stock: a big coupe built over a tube frame. Broad shoulders, a flat board under the nose, the window net, side pipes, a tail with round corners and an upright blade on its lid."""
from coach import *
from cabin import cabin

ZF, ZR, R = -1.36, 1.43, 0.345
Z = [-2.42, -2.28, -2.05, -1.75, -1.36, -1.00, -0.65, 0.0, 0.65, 1.05, 1.43, 1.80, 2.15, 2.46]
LOW = [0.15, 0.13, 0.11, 0.10, 0.095, 0.095, 0.095, 0.095, 0.095, 0.10, 0.105, 0.13, 0.17, 0.215]


def pinch(p):
    """Doors a little further in than the wings, and just enough of a swelling over the wheels."""
    d = ss(-0.98, -0.60, p[:, 2]) * ss(1.02, 0.62, p[:, 2]) * ss(0.80, 0.64, p[:, 1]) * ss(0.14, 0.32, p[:, 1]); p[:, 0] -= np.sign(p[:, 0]) * d * 0.016; p = bulge(p, ZF, R, 0.012, 0.38, 0.52); return bulge(p, ZR, R, 0.012, 0.38, 0.56)


def body():
    f, t = side_view([(0.10, 0.10), (0.20, 0.03), (0.34, 0.0), (0.46, 0.0), (0.56, 0.045), (0.66, 0.12)]), side_view([(0.18, 0.08), (0.30, 0.035), (0.42, 0.0), (0.56, 0.0), (0.66, 0.022), (0.76, 0.050), (0.86, 0.040), (0.93, 0.008), (0.97, 0.0)])
    return hull(Z, [LOW, ([0.86, 0.89, 0.912, 0.924, 0.926, 0.922, 0.914, 0.910, 0.914, 0.924, 0.930, 0.926, 0.908, 0.880], LOW),
        ([0.900, 0.925, 0.944, 0.953, 0.956, 0.946, 0.932, 0.924, 0.932, 0.948, 0.958, 0.954, 0.937, 0.908], [0.36, 0.39, 0.42, 0.45, 0.47, 0.47, 0.46, 0.46, 0.47, 0.50, 0.53, 0.54, 0.54, 0.54]),
        ([0.862, 0.898, 0.920, 0.933, 0.938, 0.930, 0.915, 0.906, 0.912, 0.930, 0.941, 0.935, 0.912, 0.876], [0.555, 0.612, 0.680, 0.744, 0.790, 0.808, 0.818, 0.834, 0.855, 0.880, 0.900, 0.914, 0.920, 0.918]),
        ([0.73, 0.76, 0.78, 0.79, 0.795, 0.795, 0.790, 0.785, 0.790, 0.800, 0.808, 0.802, 0.780, 0.745], [0.600, 0.662, 0.732, 0.798, 0.845, 0.862, 0.870, 0.884, 0.902, 0.926, 0.945, 0.958, 0.963, 0.960]),
        ([0.50, 0.51, 0.52, 0.53, 0.54, 0.56, 0.60, 0.64, 0.66, 0.66, 0.66, 0.65, 0.62, 0.58], [0.612, 0.676, 0.743, 0.803, 0.850, 0.879, 0.901, 0.914, 0.920, 0.932, 0.946, 0.957, 0.963, 0.961]),
        [0.622, 0.688, 0.757, 0.817, 0.864, 0.893, 0.917, 0.926, 0.926, 0.934, 0.947, 0.958, 0.965, 0.964]],
        [0.045, 0.28, 0.095, 0.085, 0.14], [0, 0.004, 0.006, 0.004, 0.0, 0.006], lambda x, y: 0.185 * (x / 0.93) ** 3 + f(y), lambda x, y: 0.185 * (x / 0.93) ** 4 + t(y), pinch, ends=(0.055, 0.028))


def glass():
    return House([(-0.95, 0.805, 0.77), (-0.72, 0.778, 0.882), (-0.40, 0.728, 1.022), (-0.10, 0.678, 1.142), (0.18, 0.645, 1.200), (0.50, 0.638, 1.213), (0.80, 0.642, 1.192), (1.10, 0.652, 1.112), (1.40, 0.655, 1.002), (1.76, 0.64, 0.86)],
        [(-0.95, 0.812), (-0.81, 0.885), (-0.46, 1.074), (-0.12, 1.232), (0.08, 1.270), (0.38, 1.286), (0.66, 1.278), (0.92, 1.226), (1.20, 1.114), (1.50, 0.980), (1.76, 0.870)],
        [(-0.95, 0.855), (0.0, 0.865), (0.80, 0.862), (1.76, 0.80)], [(-0.95, 0.19), (-0.40, 0.145), (0.08, 0.05), (0.45, 0.0), (1.10, -0.05), (1.76, -0.10)], r=0.075)


def shell(c, b, g, top, ws=(-0.795, -0.16), rw=(0.87, 1.50), sun=1.125, doors=(-0.92, 1.42), quarter=True, sill=((-1, 0.872), (0.0, 0.896), (0.7, 0.912), (1.5, 0.950)), deck=(1.62, 0.72), stay=0.62):
    """Everything the bodies share between bonnet and boot: glass, net, shut lines, roof rails and flaps, pipes, sills, floor, mirrors, the inside."""
    c.cut(top(0.028, "cabin") ^ prism(sg.box(-0.86, 0.72, 1.38 if rw else 0.80, 1.4), -1, 1, "x", "cabin")); c.cut(b(0.035, "cabin") ^ prism(sg.box(-0.74, 0.16, 1.0, 1.2), -1, 1, "x", "cabin")); arch(c, b, ZF, 0.358, 0.398); swing(c, ZF, 0.80, R, 0.31, 20.0, 0.006); arch(c, b, ZR, 0.356, 0.386)
    w = g.front(*ws, 0.028, 0.045); pane(c, top, w, "z", -1.2, 0.3, 0.028); strip_on(c, top, w, sun, 1.4, a=-1.2, b=0.3)
    if rw: pane(c, top, g.above(*rw, 0.050, 0.07), "y", 0.85, 1.5, 0.026)
    q = g.side(*doors, sill, 0.030); d = shape(q.intersection(sg.box(-2, 0, 0.600, 2)), 0.028); pane(c, top, d, "x", 0.4, 1.0, 0.014)
    if quarter: k = shape(q.intersection(sg.box(0.655, 0, 2, 2)), 0.028); pane(c, top, k, "x", 0.4, 1.0, 0.014); c.add((top(-0.0005, "gloss") - top(0.003, "gloss")) ^ both(prism(shape([(0.76, 0.985), (0.98, 1.035), (0.98, 0.955)], 0.012), 0.4, 1.0, "x", "gloss")))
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
    pins(c, b, [(0.56, -2.03), (-0.56, -2.03), (0.66, -0.86), (-0.66, -0.86)], 0.016); c.recess(both(prism(shape([(-0.80, 0.560), (-0.665, 0.620), (-0.665, 0.500)], 0.012), 0.6, 1.2, "x", "black")), 0.040, "black")
    # Roof: two rails, the flaps that rise when the car turns round, an aerial, a camera.
    for s in (1, -1): c.add((top(-0.011, "black") - top(0.004, "black")) ^ prism(shape([(s * 0.500, 0.06), (s * 0.508, 0.06), (s * 0.512, 0.84), (s * 0.504, 0.84)]), 1.0, 1.5, "y", "black")); c.recess(prism(strip([(s * 0.08, 0.47), (s * 0.44, 0.47), (s * 0.44, 0.67), (s * 0.08, 0.67)], 0.004, True), 1.0, 1.5, "y", "gap"), 0.008, "gap")
    c.add(tube([(0, 1.27, 0.76), (0, 1.41, 0.81)], 0.0022, "black", 5, smooth=False)); c.add(rbox((-0.28, 1.292, 0.30), (0.055, 0.034, 0.10), 0.014, "black"))
    o = sg.Point(1.24, 0.800).buffer(0.050, quad_segs=12); c.recess(flip(prism(strip(list(o.exterior.coords), 0.004), 0.6, 1.2, "x", "gap")), 0.008, "gap"); c.add(flip((b(0.0002, "metal") - b(0.006, "metal")) ^ prism(o.buffer(-0.012).difference(o.buffer(-0.021)), 0.6, 1.2, "x", "metal")))
    # Side pipes, sills, floor, mirrors.
    for z in (0.62, 0.735): c.cut(both(lathe([(0.78, 0), (1.2, 0), (1.2, 0.050), (0.78, 0.050)], "black", 32, "x", (0, 0.168, z)))); c.pair(lathe([(0.76, 0.036), (0.925, 0.036), (0.932, 0.039), (0.925, 0.0425), (0.76, 0.0425)], "titan", 32, "x", (0, 0.168, z))); c.pair(lathe([(0.78, 0), (0.82, 0), (0.82, 0.037), (0.78, 0.037)], "well", 20, "x", (0, 0.168, z)))
    skirt(c, b, -0.93, 1.00, 0.058, 0.07, 0.016); belly(c, b, 0.064, -2.35, 1.80, ((ZF, 0.41), (ZR, 0.41)))
    mirrors(c, 0.885, 0.985, -0.44, (0.775, 0.885, -0.40), "acc_a", (0.092, 0.048)); cabin(c, x=-0.34, z=0.36, y=0.17, roof=1.245, dash=-0.40, belt=0.885, hw=0.72, hood_top=1.20, back=0.95, stay=stay)


def blade(c, b, x, y, z, h=0.135, lean=0.50, n=4):
    """The spoiler: an upright board across the whole lid, a little bent, on stays."""
    o = shape([(-x, 0), (x, 0), (x - 0.012, h), (-x + 0.012, h)], 0.014); m = prism(o, -0.0035, 0.0035, "z", "carbon", 0.0015).refine_to_length(0.06); k = lambda P: np.stack([P[:, 0], P[:, 1], P[:, 2] - 0.10 * (np.abs(P[:, 0]) / x) ** 3], 1); c.add(move(bent(m, k, "carbon"), (0, y, z), (lean, 0, 0)), 2)
    for q in np.linspace(-x * 0.78, x * 0.78, n): d = 0.10 * (abs(q) / x) ** 3; c.add(tube([(q, y + 0.002, z + 0.085 - d), (q, y + h * 0.72 * np.cos(lean), z + h * 0.72 * np.sin(lean) - d + 0.002)], 0.0048, "metal", 8, 2, False), 2)
    c.add(rbox((0, y + 0.003, z - 0.004), (x * 1.55, 0.012, 0.020), 0.003, "black"), 2)


def under(c, b, z=2.40, w=0.70, y=0.300, n=6):
    """Below the rear bumper: a black valance and the tunnel of the floor."""
    zone(c, b, prism(shape([(-1.2, 0), (1.2, 0), (1.2, 0.300), (0.80, 0.300), (0.70, 0.352), (-0.70, 0.352), (-0.80, 0.300), (-1.2, 0.300)], 0.02), 1.6, 2.9, "z", "carbon") ^ prism(sg.Polygon([(1.830, 0), (1.855, 0.4), (3, 0.4), (3, 0)]), -2, 2, "x", "carbon")); venturi(c, b, 1.80, z, w, y, n, over=0.030)


def build():
    c = Car(); c.closed = True; b = c.skin(body()); g = glass(); top = c.skin(g.skin); shell(c, b, g, top)
    # Nose: a slim grille between the lamps, a wide mouth below it with an upright on each side, the board.
    zone(c, b, prism(sg.Polygon([(-3, 0), (-1.75, 0), (-1.755, 0.155), (-3, 0.155)]), -2, 2, "x", "carbon"))
    m = shape([(-0.60, 0.175), (0.60, 0.175), (0.68, 0.270), (0.60, 0.392), (-0.60, 0.392), (-0.68, 0.270)], 0.035); mouth(c, b, m, -2.8, -1.8, 0.28, inset=0.050); u = shape([(-0.400, 0.462), (0.400, 0.462), (0.430, 0.500), (0.390, 0.535), (-0.390, 0.535), (-0.430, 0.500)], 0.014); mouth(c, b, u, -2.8, -1.8, 0.12, inset=0.022)
    for s in (1, -1):
        c.add((b(0.004, "gloss") - b(0.055, "gloss")) ^ prism(sg.Polygon([(s * 0.375, 0.17), (s * 0.395, 0.17), (s * 0.385, 0.40), (s * 0.365, 0.40)]).intersection(m.buffer(0.002)), -2.8, -1.8, "z", "gloss"))
        L = shape([(s * 0.500, 0.468), (s * 0.800, 0.500), (s * 0.885, 0.555), (s * 0.850, 0.602), (s * 0.740, 0.592), (s * 0.510, 0.532)], 0.014); lamp(c, b, L, -2.8, -1.7, 0.075); W = L.buffer(-0.009); inlay(c, b, strip([(s * 0.515, 0.482), (s * 0.800, 0.512), (s * 0.868, 0.558)], 0.0085).intersection(W), -2.8, -1.7, 0.012, 0.024, "strip")
        for x, y in ((0.580, 0.516), (0.660, 0.529), (0.740, 0.545)): projector(c, b, s * x, y, 0.0205, 0.026, 28)
    hook(c, 0.50, 0.425, -2.33)
    # Tail: a dark band let in under the lid, lamps of two bars under red glass, the bumper swelling out below.
    B = shape([(-0.885, 0.728), (0.885, 0.728), (0.880, 0.856), (-0.880, 0.856)], 0.022); zone(c, b, prism(B, 1.9, 2.9, "z", "gloss"), "gloss", 0.010)
    for s in (1, -1):
        L = shape([(s * 0.400, 0.740), (s * 0.868, 0.740), (s * 0.864, 0.844), (s * 0.430, 0.844)], 0.012); lamp(c, b, L, 1.9, 2.9, 0.055, "redglass"); inlay(c, b, L.buffer(-0.004), 1.9, 2.9, 0.036, 0.046, "optic")
        for y0 in (0.758, 0.806): inlay(c, b, shape([(s * 0.440, y0), (s * 0.850, y0), (s * 0.850, y0 + 0.022), (s * 0.446, y0 + 0.022)], 0.006), 1.9, 2.9, 0.010, 0.024, "tail")
    c.recess(prism(shape([(-0.27, 0.490), (0.27, 0.490), (0.25, 0.625), (-0.25, 0.625)], 0.018), 1.9, 2.9, "z", "paint"), 0.0045, "paint")
    for s in (1, -1): mouth(c, b, shape([(s * 0.700, 0.385), (s * 0.855, 0.385), (s * 0.850, 0.450), (s * 0.720, 0.450)], 0.015), 1.8, 2.9, 0.07, inset=0.020)
    under(c, b); blade(c, b, 0.780, 0.955, 2.365)
    ground(c, b, -1.76, 0.062, 0.013, 0.058, 0.965)
    for x in (0.28, 0.60): c.pair(tube([(x, 0.072, -2.43 + 0.185 * (x / 0.93) ** 3), (x, 0.170, -2.36 + 0.185 * (x / 0.93) ** 3)], 0.0045, "metal", 6, smooth=False), 1)
    return c


WHEELS = dict(f=dict(r=R, w=0.31, rim=0.668, spokes="fork10", rimmat="forged", nutmat="nut", bandmat="band", text="TARN", dish=0.26), r=dict(r=R, w=0.31, rim=0.668, spokes="fork10", rimmat="forged", nutmat="nut", bandmat="band", text="TARN", dish=0.26))
