"""python wide.py: the mountains on the horizon of every real place, 5 to 36 km away.

Writes src/client/assets/scenery/horizon.webp, a grey picture without loss: a block of 14 lines for each place, one line for each distance, 160 dots for the way round (from the north by
the east). And src/client/gfx/horizon.data.ts, which says where in the picture a place is and how high its darkest and brightest dot are. A dot of 0 is the sea."""
import json
import numpy as np
from PIL import Image
import terr
from conf import C, P
from lines import HERE, local
from overture import AREAS, bounds
AZ, R = 160, [5.2, 6, 7, 8, 9.2, 10.6, 12.2, 14, 16, 18.5, 21, 24, 29, 36]; rows, lines = [], []
for a in sorted(AREAS):
    S = json.load(open(f"{HERE}/out/spec/{a}.json")); to, back = local(S["lon"], S["lat"]); b = bounds(a); cx, cz = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2; H = np.zeros((len(R), AZ))
    for k, r in enumerate(R):
        r0 = (R[k - 1] + r) / 2 if k else r * .96; r1 = (R[k + 1] + r) / 2 if k + 1 < len(R) else r * 1.1; an, rr = np.meshgrid((np.arange(AZ * 4) - 1.5) / (AZ * 4) * 2 * np.pi, np.linspace(r0, r1, 9)[:-1] * 1000)
        # What counts of a ridge is its top: the highest of what lies behind each other, the mean of what lies side by side.
        h = terr.heights(*back(cx + np.sin(an) * rr, cz - np.cos(an) * rr), 10); H[k] = h.max(0).reshape(AZ, 4).mean(1)
    sea = H < P.get(a, {}).get("sea", 0.0) + 1.5; coast = P.get(a, {}).get("coast", 1); H = np.maximum(H, P.get(a, {}).get("sea", 0.0) - 2) if sea.any() else H; H -= S["y0"]; lo, hi = float(H.min()), float(H.max()); q = np.clip(np.round((H - lo) / max(1.0, hi - lo) * 254) + 1, 1, 255); q[sea & bool(coast)] = 0
    lines.append(f"  {a}: [{len(rows)}, {round(lo)}, {round(hi)}],"); rows.append(q.astype(np.uint8)); print(a, "from", round(lo), "to", round(hi), "m, sea", f"{sea.mean():.0%}", flush=True)
Image.fromarray(np.concatenate(rows), "L").convert("RGB").save(f"{HERE}/../../src/client/assets/scenery/horizon.webp", lossless=True, quality=100, method=6)
open(f"{HERE}/../../src/client/gfx/horizon.data.ts", "w").write("/** Made by tools/places/wide.py. Block in the picture, and the heights of its darkest and its brightest dot. */\nexport const RINGS: readonly number[] = " + json.dumps([round(r * 1000) for r in R]) + f", ROUND = {AZ};\nexport const HORIZONS: Readonly<Record<string, readonly [block: number, low: number, high: number]>> = {{\n" + "\n".join(lines) + "\n};\n")
