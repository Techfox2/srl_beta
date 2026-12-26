import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { floorUnder, newPose, poseFrom } from "../src/client/gfx/fleet.ts";
import { Guide } from "../src/client/gfx/guide.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Race } from "../src/sim/race.ts";
import { locate, newLoc } from "../src/sim/track.ts";

const alone = (track: string, car: string): Race => { const t = getTrack(track); return new Race(t, { car, laps: 9, seed: 3, mode: "race", damage: 0, wet: false, rolling: true, steward: true, stops: 0, safety: false } as ConstructorParameters<typeof Race>[1], [{ id: "a", name: "", num: 1, look: 0, ai: { skill: 1, nerve: 1, steady: 1 } }], getLine(t, car)); };
/** Metres to the next place where the brakes are needed, by the line's own curve. */
const straight = (r: Race): { s: number; long: number } => { const L = r.line, n = L.n; let best = 0, at = 0, run = 0; for (let k = 0; k < 2 * n; k++) { if (L.m[k % n]! > 125) { run++; if (run > best) { best = run; at = k - run; } } else run = 0; } return { s: (((at + 1) * L.ds) % r.track.length + r.track.length) % r.track.length, long: best * L.ds }; };
const redAt = (r: Race, s: number, kmh: number): { near: number; any: number } => { r.put(0, s, 0, kmh / 3.6); const G = new Guide(r.track, r.line); G.update(r.cars[0]!, true, 1 / 60); const a = G.mesh.geometry.getAttribute("aI").array as Float32Array; let near = 0, any = 0; for (let i = 0; i < a.length / 6; i++) { any = Math.max(any, a[i * 6 + 1]!); if (i < 30) near = Math.max(near, a[i * 6 + 1]!); } G.dispose(); return { near, any }; };

describe("above 400 km/h", () => {
  it.each(["seven-isles", "glass-deep", "monza"])("%s: the line asks for the brakes where they are needed and not because the car is fast", (id) => {
    const r = alone(id, "zenith"), { s, long } = straight(r); expect(long).toBeGreaterThan(400); for (const v of [390, 405, 430]) expect(redAt(r, s + 20, v).near, `${v} km/h`).toBeLessThan(0.1); let seen = false; for (let x = 20; x < long + 200 && !seen; x += 20) seen = redAt(r, s + x, 430).any > 0.7; expect(seen).toBe(true);
  });
  it("a car in a tow is no reason to brake either", () => { const r = alone("larkmoor-superspeedway", "proto"), top = Math.max(...r.line.v); const s = r.line.v.indexOf(top) * r.line.ds; expect(redAt(r, s - 60, top * 3.6 + 25).near).toBeLessThan(0.1); });
  it("shadows lie on the road, however far the air presses the car down", () => {
    const r = alone("seven-isles", "zenith"), c = r.cars[0]!, S = c.spec, o = newPose(), L = newLoc(), P = new THREE.Vector3(); r.start(); const off: number[] = []; let sunk = 0;
    for (let k = 0; k < 240 * 45; k++) { r.step(); if (c.vx > 60 && c.vx < 120) { const w = c.speed; c.v.x += (c.v.x / w) * 0.05; c.v.z += (c.v.z / w) * 0.05; } if (k % 12 || c.vx < 105 || c.onGround < 4) continue; poseFrom(c, o, 0); floorUnder(S, o); sunk = Math.max(sunk, c.loc.h + S.cg - c.p.y);
      for (const x of [-S.hx, S.hx]) for (const z of [-S.hz, S.hz]) { P.set(x, o.floor.h + o.floor.z * z + o.floor.x * x, z).applyQuaternion(o.q).add(o.p); L.i = c.loc.i; locate(r.track, P.x, P.z, L); off.push(P.y - L.h); } }
    off.sort((a, b) => a - b); expect(off.length).toBeGreaterThan(400); expect(sunk).toBeGreaterThan(0.04); expect(off[Math.floor(off.length * 0.02)]).toBeGreaterThan(-0.02); expect(off[Math.floor(off.length * 0.98)]).toBeLessThan(0.03);
  });
});
