import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { getTrack } from "../src/sim/catalog.ts";
import { loopDiff, rng } from "../src/sim/math.ts";
import { OWN } from "../src/sim/tracks.data.ts";
import { REAL } from "../src/sim/real.data.ts";
import type { Track } from "../src/sim/track.ts";
import { crossings, nearestTo, onBridge } from "../src/client/gfx/near.ts";
import { clearance, inStand, realWoods, standSpots, woods, type Tree } from "../src/client/gfx/place.ts";
import { areaOf, BALL, built, lookOf, unpackPlace, type Place } from "../src/client/gfx/real.ts";

/** Every piece of road within reach of a spot: which sample, how far to the side, and how far along. */
function roads(t: Track): (x: number, z: number, reach: number) => { i: number; side: number }[] {
  const C = 40, cells = new Map<string, number[]>(); for (let i = 0; i < t.n; i++) { const k = `${Math.floor(t.px[i]! / C)},${Math.floor(t.pz[i]! / C)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(i); }
  return (x, z, reach) => { const out: { i: number; side: number }[] = [], r = Math.ceil(reach / C), cx = Math.floor(x / C), cz = Math.floor(z / C); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (const i of cells.get(`${cx + a},${cz + b}`) ?? []) { const dx = x - t.px[i]!, dz = z - t.pz[i]!; if (Math.abs(dx * t.tx[i]! + dz * t.tz[i]!) <= t.ds) out.push({ i, side: dz * t.tx[i]! - dx * t.tz[i]! }); } return out; };
}
/** How far the closest crown stays behind the barriers. */
function gap(t: Track, trees: Tree[]): number { const near = roads(t), widest = Math.max(...t.wallL, ...t.wallR); let worst = Infinity; for (const q of trees) for (const { i, side } of near(q.x, q.z, widest + q.w)) worst = Math.min(worst, Math.abs(side) - (side > 0 ? t.wallR : t.wallL)[i]! - q.w / 2); return worst; }
const file = (id: string): Place => { const raw = readFileSync(new URL(`../src/client/assets/places/${areaOf(id)}.bin`, import.meta.url)), n = raw.readUInt32LE(4); return unpackPlace(JSON.parse(raw.subarray(8, 8 + n).toString()), inflateRawSync(raw.subarray(8 + n))); };

describe("scenery of the league's circuits", () => {
  it.each(OWN.map((t) => [t.id] as const))("no tree hangs over the barriers of %s or stands in a grandstand", (id) => {
    const t = getTrack(id), stands = standSpots(t, clearance(t)); expect(stands.length).toBeGreaterThan(3);
    for (const setting of ["forest", "plain", "coast"]) { const trees = woods(t, setting, rng(7), 0.5, stands); expect(trees.length).toBeGreaterThan(50); expect(gap(t, trees)).toBeGreaterThan(0); expect(trees.filter((q) => inStand(stands, q.x, q.z, q.w / 2 - 0.5))).toEqual([]); }
  });
});
describe("scenery of the real circuits", () => {
  it.each(REAL.map((t) => [t.id] as const))("trees and houses stay behind the barriers of %s", (id) => {
    const t = getTrack(id), p = file(id), near = roads(t), house = built(p), cross = crossings(t), trees = realWoods(t, p, lookOf(id), rng(7), 0.5, clearance(t), (x, z, r) => house(x, z, r), nearestTo(t, 680)); expect(trees.length).toBeGreaterThan(40); expect(gap(t, trees)).toBeGreaterThan(0);
    // A house may stand over a tunnel, and under a bridge there is only road.
    const roof = (i: number): boolean => (p.tunnels[id] ?? []).some(([a, b]) => loopDiff(i * t.ds, a, t.length) > -30 && loopDiff(i * t.ds, b, t.length) < 30); const widest = Math.max(...t.wallL, ...t.wallR); let worst = Infinity;
    for (const b of p.buildings) { if (b.lift || b.style === BALL) continue; for (let k = 0; k < b.p.length; k += 2) for (const { i, side } of near(b.p[k]!, b.p[k + 1]!, widest)) if (!roof(i) && !onBridge(t, cross, i)) worst = Math.min(worst, Math.abs(side) - (side > 0 ? t.wallR : t.wallL)[i]!); }
    expect(worst).toBeGreaterThan(-0.3);
  });
});
