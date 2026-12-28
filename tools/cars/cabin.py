"""What you see through the glass: dash, wheel, seat, belts, roll cage."""
from parts import *


def steering(y, z, x=0.0, tilt=0.35, square=True, mat="black"):
    """A racing wheel facing +z, its top leaning away from the driver, with grips, a screen and buttons."""
    o = shape([(-0.135, -0.045), (-0.125, 0.075), (0.125, 0.075), (0.135, -0.045), (0.085, -0.085), (-0.085, -0.085)], 0.035); i = shape([(-0.098, -0.03), (-0.092, 0.045), (-0.055, 0.045), (-0.055, -0.055), (-0.075, -0.055)], 0.015); i2 = sg.Polygon([(-a, b) for a, b in i.exterior.coords])
    w = prism(o.difference(i).difference(i2), -0.012, 0.012, "z", mat, 0.005) + rbox((0, 0.012, 0.014), (0.085, 0.05, 0.008), 0.004, "screen")
    for a, b, m in ((-0.066, 0.06, "red"), (0.066, 0.06, "yellow"), (-0.04, -0.045, "white"), (0.04, -0.045, "acc_c"), (0, -0.05, "metal"), (0.066, 0.03, "white"), (-0.066, 0.03, "white")): w += lathe([(0, 0), (0.02, 0), (0.02, 0.0075), (0, 0.0075)], m, 12, "z", (a, b, 0))
    w += lathe([(-0.30, 0), (-0.005, 0), (-0.005, 0.02), (-0.30, 0.02)], "metal", 12, "z")
    return move(w, (x, y, z), (-tilt, 0, 0))


def seat(x, y, z, back=0.32, h=0.74):
    """A deep carbon bucket. y is the floor, z the hip point."""
    side = shape([(-0.30, 0.02), (-0.26, 0.20), (0.02, 0.24), (0.10, 0.42), (0.17, h), (0.32, h), (0.24, 0.10), (0.12, 0.0)], 0.05); out = both(prism(side, 0.215, 0.24, "x", "seat", 0.008))
    out += prism(shape([(-0.30, 0.02), (-0.28, 0.07), (0.05, 0.07), (0.13, 0.15), (0.26, h + 0.10), (0.32, h + 0.10), (0.20, 0.06), (0.10, 0.0)], 0.03), -0.22, 0.22, "x", "seat", 0.01)
    out += both(prism(shape([(0.10, h - 0.08), (0.12, h + 0.14), (0.31, h + 0.12), (0.29, h - 0.08)], 0.04), 0.155, 0.185, "x", "seat", 0.008)); return move(out, (x, y, z))


def harness(x, y, z):
    """Six straps over the chest, sized for the seated driver."""
    f = lambda s: sweep([(-0.024, -0.002), (0.024, -0.002), (0.024, 0.002), (-0.024, 0.002)], resample([(s * 0.10, 0.60, 0.225), (s * 0.095, 0.575, 0.09), (s * 0.085, 0.42, -0.015), (s * 0.03, 0.27, -0.06)], 14), "belt")
    return move(f(1) + f(-1), (x, y, z))


def cabin(c, x, z, y, roof, dash, belt, hw, hood_top, back, central=False, stay=0.62):
    """x, z: where the driver sits. y: floor height. dash: z of the dash top. hw: half width at the belt."""
    add = lambda m: c.add(m, 6); add(seat(x, y, z)); y > 0.10 and add(both(rbox((0.17, y - 0.012, z - 0.06), (0.03, 0.06, 0.34), 0.004, "metal")).translate([x, 0, 0])); c.add(steering(y + 0.56, z - 0.47, x, 0.30), 5); c.wheel = (x, y + 0.56, z - 0.47, 0.30)
    d = shape([(dash - 0.42, belt - 0.02), (dash, belt - 0.01), (dash + 0.03, belt - 0.05), (dash + 0.02, belt - 0.16), (dash - 0.15, belt - 0.30), (dash - 0.42, belt - 0.30)], 0.02); add(prism(d, -hw + 0.03, hw - 0.03, "x", "cabin", 0.01))
    add(rbox((x, belt + 0.005, dash - 0.02), (0.20, 0.10, 0.02), 0.01, "gloss", (0.25, 0, 0))); add(rbox((x, belt + 0.005, dash - 0.008), (0.17, 0.075, 0.004), 0.004, "screen", (0.25, 0, 0)))
    add(rbox((x + 0.33 * (1 if x < 0 else -1), belt - 0.07, dash + 0.035), (0.20, 0.13, 0.02), 0.01, "gloss", (0.1, 0, 0)))
    for i in range(5):
        for j in range(2): add(lathe([(0, 0), (0.016, 0), (0.016, 0.007), (0, 0.007)], ("red", "yellow", "white", "acc_c", "metal")[(i + j) % 5], 10, "z", (x + 0.33 * (1 if x < 0 else -1) - 0.075 + i * 0.037, belt - 0.05 - j * 0.04, dash + 0.042)))
    # Cage: main hoop, front legs along the pillars, roof cross, door bars, back stays.
    r = 0.019; hz = z + 0.36; t = lambda *p, q=r: add(tube(p, q, "cage", 8, smooth=False, seg=len(p)))
    ry = roof - 0.045; rw = hw * 0.76
    add(tube([(-hw + 0.03, y, hz), (-hw + 0.03, belt, hz), (-rw, ry - 0.03, hz), (-rw + 0.09, ry, hz), (rw - 0.09, ry, hz), (rw, ry - 0.03, hz), (hw - 0.03, belt, hz), (hw - 0.03, y, hz)], r, "cage", 8, 8, smooth=False))
    for s in (1, -1):
        t((s * (hw - 0.05), y, dash - 0.02), (s * (hw - 0.05), belt - 0.02, dash - 0.08), (s * (rw - 0.02), ry - 0.02, dash + 0.40), (s * (rw - 0.02), ry - 0.02, hz))
        t((s * (rw - 0.1), ry, hz), (s * (rw - 0.05), belt - 0.05, hz + stay))
        for a in (0.18, 0.33, 0.48): t((s * (hw - 0.03), y + a, dash), (s * (hw - 0.01), y + a, z), (s * (hw - 0.03), y + a, hz), q=0.016)
    t((-rw + 0.02, ry - 0.02, dash + 0.42), (rw - 0.02, ry - 0.02, dash + 0.42)); t((-hw + 0.05, y + 0.1, hz), (rw - 0.08, ry - 0.01, hz)); t((-hw + 0.03, belt - 0.12, hz), (hw - 0.03, belt - 0.12, hz))
    c.driver = (x, y, z)
    add(harness(x, y, z))
