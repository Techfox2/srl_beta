"""The safety car: the GT as you could buy it, with a bar of lamps on the roof and its trade written on the back of it."""
from coach import *
import gt


def build():
    c = gt.build(road=True); b = c.skins[0]
    # A lip instead of a splitter, a ducktail instead of a wing, four pipes at the back.
    ground(c, b, -1.78, 0.086, 0.013, 0.028, 0.975); skirt(c, b, -0.93, 0.86, 0.080, 0.060, 0.010)
    c.add(prism(shape([(2.02, 0.900), (2.20, 0.918), (2.345, 0.988), (2.362, 0.980), (2.318, 0.895), (2.08, 0.860)], 0.006), -0.74, 0.74, "x", "acc_a", 0.012))
    for x in (0.40, 0.520): pipes(c, [(x, 0.300), (-x, 0.300)], 0.041, 2.05, 2.330, mat="chrome")
    # The bar: a slim black wing on two feet, amber lamps to both sides, SC in white for whoever comes from behind.
    for x in (0.34, -0.34): c.add(rbox((x, 1.245, 0.55), (0.06, 0.05, 0.12), 0.008, "black"))
    c.add(rbox((0, 1.292, 0.55), (1.02, 0.062, 0.170), 0.022, "gloss"), 1)
    for s in (1, -1):
        for k in range(4):
            x = s * (0.165 + k * 0.095)
            c.add(rbox((x, 1.293, 0.464), (0.080, 0.036, 0.012), 0.004, "beacon"), 1); c.add(rbox((x, 1.293, 0.636), (0.080, 0.036, 0.012), 0.004, "beacon"), 1)
        c.add(rbox((s * 0.508, 1.293, 0.55), (0.012, 0.036, 0.11), 0.004, "beacon"), 1)
    gl, w = glyphs("SC", 0.044)
    for q, _ in gl: c.add(prism(q.simplify(0.0005), 0.633, 0.639, "z", "strip").translate([-w / 2, 1.293 - 0.022, 0]), 1)
    # Two more amber lamps behind the grille.
    for s in (1, -1): inlay(c, b, shape([(s * 0.20, 0.305), (s * 0.34, 0.305), (s * 0.34, 0.333), (s * 0.20, 0.333)], 0.004), -2.8, -1.8, 0.030, 0.045, "beacon")
    return c


WHEELS = dict(f=dict(r=gt.RF, w=0.29, rim=0.74, spokes="star5", rimmat="silver", nutmat="dark", dish=0.18), r=dict(r=gt.RR, w=0.32, rim=0.73, spokes="star5", rimmat="silver", nutmat="dark", dish=0.34))
