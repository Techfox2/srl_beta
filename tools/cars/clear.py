"""python clear.py <car> ...: is there air between the tyres and everything else? Straight ahead and with the front wheels turned as far as they go. Prints how many cubic centimetres of the car lie inside a tyre, and what they belong to. Brake ducts may stand inside the rim."""
import sys, json, importlib, os
import numpy as np
from kit import *
from kit import REG

LOCK = np.radians(20)  # as far as they stand turned in the menu, and more than any of them turns above walking pace


def tyre(r, w, x, y, z, turn, rim=0.66): h, i = w / 2, r * rim; return lathe([(-h, i), (-h, r - 0.035), (-h * 0.86, r), (h * 0.86, r), (h, r - 0.035), (h, i)], "rubber", 48).rotate([0, np.degrees(turn), 0]).translate([x, y, z])


def clash(name):
    here = os.path.dirname(os.path.abspath(__file__)); S = json.load(open(os.path.join(here, "specs.json"))); s = S.get(name.replace("_", "-")) or S[name.split("_")[0]]; m = importlib.import_module(name); c = m.build(); W = m.WHEELS; body = c.body(); out = []
    for axle, z, t, r, turns in (("front", -s["a"], s["tf"], s["rf"], (0, LOCK, -LOCK)), ("rear", s["b"], s["tr"], s["rr"], (0,))):
        for a in turns:
            w = tyre(r, W[axle[0]]["w"], t, r, z, a, W[axle[0]]["rim"])
            for label, solid_ in [("body", body)] + [(sorted({REG[int(i)][0] for i in np.asarray(p.to_mesh().run_original_id)})[0], p) for p, _ in c.parts]:
                q = (w ^ solid_).volume() * 1e6
                if q > 0.5 and not (label == "arm" or label == "metal"): out.append((axle, round(float(np.degrees(a))), label, round(q, 1)))
    return out


if __name__ == "__main__":
    for n in sys.argv[1:]: f = clash(n); print(n, "is clear" if not f else f)
