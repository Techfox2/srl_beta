import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { getTrack } from "../src/sim/catalog.ts";
import { loopDiff, mod, rng } from "../src/sim/math.ts";
import { OWN } from "../src/sim/tracks.data.ts";
import { REAL } from "../src/sim/real.data.ts";
import { at, type Track } from "../src/sim/track.ts";
import { crossings, nearestTo, onBridge } from "../src/client/gfx/near.ts";
import { clearance, inStand, realWoods, standSpots, woods, type Tree } from "../src/client/gfx/place.ts";
import { areaOf, BALL, built, lookOf, unpackPlace, type Place } from "../src/client/gfx/real.ts";
import { occupied } from "../src/client/gfx/ground.ts";
import { bankAt, inField, occupiedBy, plan, type Venue } from "../src/client/gfx/venue.ts";

/** Every piece of road within reach of a spot: which sample, how far to the side, and how far away the barrier is right there, also between two samples. */
function roads(t: Track): (x: number, z: number, reach: number) => { i: number; side: number; wall: number }[] {
  const C = 40, cells = new Map<string, number[]>(); for (let i = 0; i < t.n; i++) { const k = `${Math.floor(t.px[i]! / C)},${Math.floor(t.pz[i]! / C)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(i); }
  return (x, z, reach) => { const out: { i: number; side: number; wall: number }[] = [], r = Math.ceil(reach / C), cx = Math.floor(x / C), cz = Math.floor(z / C); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (const i of cells.get(`${cx + a},${cz + b}`) ?? []) { const dx = x - t.px[i]!, dz = z - t.pz[i]!, along = (dx * t.tx[i]! + dz * t.tz[i]!) / t.ds; if (Math.abs(along) > 1) continue; const side = dz * t.tx[i]! - dx * t.tz[i]!, W = side > 0 ? t.wallR : t.wallL, a = W[i]!, b = W[(i + (along > 0 ? 1 : t.n - 1)) % t.n]!; out.push({ i, side, wall: a + (b - a) * Math.abs(along) }); } return out; };
}
/** How far the closest crown stays behind the barriers. */
function gap(t: Track, trees: Tree[]): number { const near = roads(t), widest = Math.max(...t.wallL, ...t.wallR); let worst = Infinity; for (const q of trees) for (const { side, wall } of near(q.x, q.z, widest + q.w)) worst = Math.min(worst, Math.abs(side) - wall - q.w / 2); return worst; }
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
    for (const b of p.buildings) { if (b.lift || b.style === BALL) continue; for (let k = 0; k < b.p.length; k += 2) for (const { i, side, wall } of near(b.p[k]!, b.p[k + 1]!, widest)) if (!roof(i) && !onBridge(t, cross, i)) worst = Math.min(worst, Math.abs(side) - wall); }
    expect(worst).toBeGreaterThan(-0.3);
  });
});

describe("what is built round a circuit", () => {
  const venue = (id: string): { t: Track; v: Venue; p: Place | null } => { const t = getTrack(id), real = REAL.some((q) => q.id === id), p = real ? file(id) : null, stands = real ? [] : standSpots(t, clearance(t)), house = occupied(p); return { t, p, v: plan(t, { free: clearance(t), skip: (x, z, r) => house(x, z, r) || inStand(stands, x, z, r), street: t.spec.kind === "street", covered: (i) => (p?.tunnels[id] ?? []).some(([a, b]) => i * t.ds > a - 2 && i * t.ds < b + 2), rnd: rng(3) }) }; };
  /** Metres a spot is behind the nearest barrier; negative is on the circuit. */
  const behind = (t: Track, x: number, z: number): number => { let k = Infinity; const w = Math.max(...t.wallL, ...t.wallR); for (let i = 0; i < t.n; i++) { const dx = x - t.px[i]!, dz = z - t.pz[i]!; if (dx * dx + dz * dz > (w + 60) ** 2 || Math.abs(dx * t.tx[i]! + dz * t.tz[i]!) > t.ds) continue; const d = dz * t.tx[i]! - dx * t.tz[i]!; k = Math.min(k, Math.abs(d) - (d > 0 ? t.wallR : t.wallL)[i]!); } return k; };
  it.each([...OWN, ...REAL].map((t) => [t.id] as const))("stands outside the barriers of %s", (id) => {
    const { t, v } = venue(id), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }; expect(v.posts.length).toBeGreaterThan(2);
    for (const [name, list, room] of [["posts", v.posts, 0.8], ["towers", v.towers, 1.4], ["screens", v.screens, 4], ["boards", v.boards, 1.5], ["press", v.press, 0.3], ["stalls", v.stalls, 2]] as const) for (const q of list) expect(behind(t, q.x, q.z), `${name} at ${Math.round(q.s)} m`).toBeGreaterThan(room);
    for (const f of [...v.camps, ...v.parks, ...(v.fair ? [v.fair] : []), ...(v.paddock ? [v.paddock] : [])]) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const c = Math.cos(f.yaw), s = Math.sin(f.yaw); expect(behind(t, f.x + a * f.w * c + b * f.d * s, f.z - a * f.w * s + b * f.d * c), `field at ${Math.round(f.s)} m`).toBeGreaterThan(3); }
    // A bank never reaches over another piece of the lap.
    for (const b of v.banks) for (let s = b.a; s < b.b; s += 24) { const i = Math.floor(mod(s, t.length) / t.ds) % t.n; for (const over of [6, 16, 30]) { at(t, s, b.side * ((b.side > 0 ? t.wallR : t.wallL)[i]! + over), P); expect(behind(t, P.x, P.z)).toBeGreaterThan(3); } }
  });
  it("gives every kind of circuit something to look at", () => {
    const park = venue("fernhallow-park").v, town = venue("port-vellamy").v, oval = venue("larkmoor-superspeedway").v, real = venue("silverstone").v;
    expect(park.banks.length).toBeGreaterThan(3); expect(park.fair).not.toBeNull(); expect(park.camps.length).toBeGreaterThan(2); expect(park.bridges.length).toBeGreaterThan(0); expect(real.banks.length).toBeGreaterThan(2); expect(real.camps.length).toBeGreaterThan(1);
    expect(town.banks).toEqual([]); expect(town.rails.length).toBeGreaterThan(10); expect(town.stalls.length).toBeGreaterThan(10); expect(town.strings.length).toBeGreaterThan(3); expect(oval.camps.length).toBeGreaterThan(2); expect(oval.parks.length).toBeGreaterThan(0);
  });
  it("keeps trees off banks and fields", () => {
    const { t, v } = venue("copperbeck-ridge"), busy = occupiedBy(t, v, nearestTo(t, 680)), b = v.banks[0]!, s = (b.a + b.b) / 2, P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, i = Math.floor(mod(s, t.length) / t.ds) % t.n; at(t, s, b.side * ((b.side > 0 ? t.wallR : t.wallL)[i]! + 12), P);
    expect(bankAt(v.banks, mod(s, t.length), b.side, t.length)).toBe(1); expect(busy(P.x, P.z, 1)).toBe(true); for (const f of v.camps) { expect(inField(v.camps, f.x, f.z, 0)).toBe(true); expect(busy(f.x, f.z, 2)).toBe(true); }
    for (const q of woods(t, "forest", rng(7), 0.3, [], (x, z) => !busy(x, z, 2))) expect(inField([...v.camps, ...v.parks], q.x, q.z, 0)).toBe(false);
  });
});
