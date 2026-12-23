"""The safety car: the GT as you could buy it, with a bar of lamps on the roof and its trade written on the back of it."""
from parts import *
import gt


def build():
    c = gt.build(road=True)
    # A lip instead of a splitter, a ducktail instead of a wing, four pipes at the back.
    c.add(prism(shape([(-0.52, -2.435), (0.52, -2.435), (0.86, -2.30), (0.965, -2.10), (0.97, -1.82), (-0.97, -1.82), (-0.965, -2.10), (-0.86, -2.30)], 0.05), 0.092, 0.108, "y", "carbon", 0.004), 1)
    c.pair(prism(shape([(-0.90, 0.088), (0.86, 0.088), (0.86, 0.150), (-0.90, 0.150)], 0.01), 0.925, 0.975, "x", "black", 0.004))
    c.add(prism(shape([(2.06, 0.905), (2.24, 0.925), (2.385, 1.004), (2.398, 0.996), (2.33, 0.90), (2.10, 0.86)], 0.006), -0.77, 0.77, "x", "acc_a", 0.012))
    for x in (0.40, 0.525): c.pair(lathe([(2.05, 0.034), (2.335, 0.034), (2.335, 0.042), (2.05, 0.042)], "chrome", 32, "z", (x, 0.262, 0)))
    # The bar: a slim black wing on two feet, amber lamps to both sides, SC in white for whoever comes from behind.
    for x in (0.34, -0.34): c.add(rbox((x, 1.232, 0.42), (0.06, 0.05, 0.12), 0.008, "black"))
    c.add(rbox((0, 1.280, 0.42), (1.02, 0.062, 0.170), 0.022, "gloss"), 1)
    for s in (1, -1):
        for k in range(4):
            x = s * (0.165 + k * 0.095)
            c.add(rbox((x, 1.281, 0.334), (0.080, 0.036, 0.012), 0.004, "beacon"), 1); c.add(rbox((x, 1.281, 0.506), (0.080, 0.036, 0.012), 0.004, "beacon"), 1)
        c.add(rbox((s * 0.508, 1.281, 0.42), (0.012, 0.036, 0.11), 0.004, "beacon"), 1)
    gl, w = glyphs("SC", 0.044)
    for q, _ in gl: c.add(prism(q.simplify(0.0005), 0.503, 0.509, "z", "strip").translate([-w / 2, 1.281 - 0.022, 0]), 1)
    # Two more amber lamps behind the grille.
    c.pair(rbox((0.30, 0.40, -2.265), (0.10, 0.026, 0.02), 0.006, "beacon"), 1)
    return c


WHEELS = dict(f=dict(r=gt.RF, w=0.29, rim=0.74, style="y10", rimmat="rimlight", nutmat="dark"), r=dict(r=gt.RR, w=0.32, rim=0.73, style="y10", rimmat="rimlight", nutmat="dark"))
