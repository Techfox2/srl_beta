import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import type * as THREE from "three";
import { describe, expect, it } from "vitest";
import { MOODS } from "../src/client/gfx/env.ts";
import { buildGround } from "../src/client/gfx/ground.ts";
import { buildBridges, SLAB } from "../src/client/gfx/bridge.ts";
import { crossings, onBridge } from "../src/client/gfx/near.ts";
import { areaOf, lookOf, unpackPlace, type Place } from "../src/client/gfx/real.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { loopDiff, rng } from "../src/sim/math.ts";
import { REAL } from "../src/sim/real.data.ts";
import { at, locate, newLoc } from "../src/sim/track.ts";
import { BUILT_IN, OWN } from "../src/sim/tracks.data.ts";

const placeOf = (id: string): Place => { const raw = readFileSync(new URL(`../src/client/assets/places/${areaOf(id)}.bin`, import.meta.url)), n = raw.readUInt32LE(4); return unpackPlace(JSON.parse(raw.subarray(8, 8 + n).toString()), inflateRawSync(raw.subarray(8 + n))); };
const own = new Set(OWN.map((t) => t.id)), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
/** The land of a circuit as the game draws it, and everything that was put down for it. */
const lay = (id: string): { g: ReturnType<typeof buildGround>; made: THREE.BufferGeometry[] } => {
  const t = getTrack(id), p = own.has(id) ? null : placeOf(id), made: THREE.BufferGeometry[] = [], add = (x: THREE.BufferGeometry): unknown => { made.push(x); return { position: { set() {} } }; };
  return { g: buildGround(t, p, lookOf(id), { add, keep: (x: unknown) => x, uTime: { value: 0 }, put: () => {}, mood: MOODS.day, detail: 1, real: !!p, accent: "#ffffff", accent2: "#ffffff", rnd: rng(t.spec.nodes.length * 131 + Math.round(t.length)) } as never), made };
};

describe("the land beside the road", () => {
  // Where a lap runs along a slope above another piece of itself, a square of the land once carried the hill across the lower road: six metres high in Monaco.
  it.each([...OWN, ...REAL].map((t) => t.id))("%s: no hill reaches over a barrier", (id) => {
    const t = getTrack(id), { g, made } = lay(id), loc = newLoc(), step = Math.max(1, Math.round(1.5 / t.ds)), bad: string[] = [];
    for (let i = 0; i < t.n; i += step) for (let d = -t.wallL[i]!; d <= t.wallR[i]!; d += 1.5) {
      const x = t.px[i]! - t.tz[i]! * d, z = t.pz[i]! + t.tx[i]! * d; loc.i = i; locate(t, x, z, loc); if (Math.abs(loopDiff(loc.i, i, t.n)) > 5) continue;
      const up = g.drawn(x, z) - loc.h; if (up > -0.02) bad.push(`${Math.round(i * t.ds)} m, ${d.toFixed(0)} across: ${up.toFixed(2)} m`);
    }
    expect(bad).toEqual([]);
    // One square of 80 km has so coarse a depth that the sea came out in front of the road.
    for (const m of made) { m.computeBoundingBox(); const b = m.boundingBox!; if (b.max.x - b.min.x > 50000) expect(m.index!.count / 3).toBeGreaterThan(1000); }
  });
});

describe("a road over a road", () => {
  const twice = BUILT_IN.map((t) => t.id).filter((id) => crossings(getTrack(id)).length);
  it("happens at two circuits", () => expect(twice.sort()).toEqual(["monza10", "suzuka"]));
  it.each(twice)("%s: the cars below fit under it, all the way from wall to wall", (id) => {
    const t = getTrack(id), Q = { ...P }; let least = 99;
    for (const c of crossings(t)) for (let q = -c.n; q < c.n * 2; q++) { const i = (c.a + q + t.n) % t.n; for (let d = -t.wallL[i]!; d <= t.wallR[i]!; d += 1) { at(t, i * t.ds, d, P); for (let k = -60; k <= 60; k++) { const j = (c.low + k + t.n) % t.n, dx = P.x - t.px[j]!, dz = P.z - t.pz[j]!, e = dz * t.tx[j]! - dx * t.tz[j]!; if (Math.abs(dx * t.tx[j]! + dz * t.tz[j]!) > t.ds * 0.6 || e < -t.wallL[j]! || e > t.wallR[j]!) continue; least = Math.min(least, P.y - at(t, j * t.ds, e, Q).y); } } }
    expect(least - SLAB).toBeGreaterThan(3.5);
  });
  it.each(twice)("%s: the concrete stays below the tarmac it carries", (id) => {
    const t = getTrack(id), { g } = lay(id), loc = newLoc(), made: THREE.BufferGeometry[] = [];
    buildBridges(t, g.crossings, { add: (x: THREE.BufferGeometry) => made.push(x), keep: (x: unknown) => x, put: () => {} } as never);
    const spots = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5], [0.33, 0.33, 0.34]], c = g.crossings[0]!; let looked = 0, highest = -99, where = "";
    for (const m of made) {
      const p = m.getAttribute("position"), I = m.index!;
      for (let f = 0; f < I.count; f += 3) for (const w of spots) {
        const mix = (axis: 0 | 1 | 2): number => w.reduce((s, q, k) => s + p.getComponent(I.getX(f + k), axis) * q, 0), x = mix(0), y = mix(1), z = mix(2);
        loc.i = c.a + (c.n >> 1); locate(t, x, z, loc);
        if (!onBridge(t, g.crossings, loc.i) || loc.d < -t.wallL[loc.i]! || loc.d > t.wallR[loc.i]!) continue;
        looked++; if (y - loc.h > highest) { highest = y - loc.h; where = `${Math.round(loc.i * t.ds)} m, ${loc.d.toFixed(1)} across`; }
      }
    }
    expect(looked).toBeGreaterThan(100); expect(highest, where).toBeLessThan(-1);
  });
});
