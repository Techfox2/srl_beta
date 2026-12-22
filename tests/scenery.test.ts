import { describe, expect, it } from "vitest";
import { getTrack } from "../src/sim/catalog.ts";
import { rng } from "../src/sim/math.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { woods } from "../src/client/gfx/place.ts";

describe("scenery", () => {
  it.each(BUILT_IN.map((t) => [t.id] as const))("no tree hangs over the barriers of %s", (id) => {
    const t = getTrack(id); for (const setting of ["forest", "plain", "coast"]) { const trees = woods(t, setting, rng(7), 0.5); expect(trees.length).toBeGreaterThan(50);
      let worst = Infinity; for (const q of trees) for (let i = 0; i < t.n; i++) { const dx = q.x - t.px[i]!, dz = q.z - t.pz[i]!, along = dx * t.tx[i]! + dz * t.tz[i]!; if (Math.abs(along) > 3) continue; const side = -dx * t.tz[i]! + dz * t.tx[i]!; worst = Math.min(worst, Math.abs(side) - (side > 0 ? t.wallR[i]! : t.wallL[i]!) - q.w / 2); } expect(worst).toBeGreaterThan(0); }
  });
});
