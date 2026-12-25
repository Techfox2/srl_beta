import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { type Ride, Rig } from "../src/client/gfx/camera.ts";
import { Change } from "../src/client/audio/synth.ts";
import { CARS } from "../src/sim/cars.ts";

/** Two seconds of the same thing, seen from the seat. Angles in degrees, places in centimetres. */
const seat = (feel: Partial<Rig["feel"]>, r: Partial<Ride>, shake = 0.7): { pitch: number; roll: number; x: number; y: number; z: number; fov: number; most: number } => {
  const rig = new Rig(16 / 9), S = CARS.gt!, eye = new THREE.Vector3(-0.35, 1.1, 0.2), ride: Ride = { p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(0, 0, -50), ax: 0, ay: 0, speed: 50, rough: 0, ...r }; rig.mode = "cockpit"; rig.shake = shake; Object.assign(rig.feel, feel); const e = new THREE.Euler(); let most = 0, sum = { pitch: 0, roll: 0, x: 0, y: 0, z: 0, n: 0 };
  for (let i = 0; i < 240; i++) { rig.update(ride, eye, eye, S, 1 / 60); if (i < 120) continue; e.setFromQuaternion(rig.cam.quaternion, "YXZ"); const c = rig.cam.position, d = [c.x - eye.x, c.y - eye.y + S.cg, c.z - eye.z] as const; sum = { pitch: sum.pitch + e.x, roll: sum.roll + e.z, x: sum.x + d[0], y: sum.y + d[1], z: sum.z + d[2], n: sum.n + 1 }; most = Math.max(most, Math.hypot(...d)); }
  const deg = 180 / Math.PI; return { pitch: (sum.pitch / sum.n) * deg, roll: (sum.roll / sum.n) * deg, x: (sum.x / sum.n) * 100, y: (sum.y / sum.n) * 100, z: (sum.z / sum.n) * 100, fov: rig.cam.fov, most: most * 100 };
};
describe("what the rig does to the view from the seat", () => {
  it("leans the way the car leans, only more, and never far", () => { for (const ay of [-22, -9, 9, 22]) { const a = seat({}, { ay }), b = seat({ lean: 1 }, { ay }); expect(Math.sign(b.roll)).toBe(Math.sign(a.roll)); expect(Math.abs(b.roll)).toBeGreaterThan(Math.abs(a.roll) * 1.8); expect(Math.abs(b.roll)).toBeLessThan(5); expect(b.x).toBeCloseTo(a.x, 1); } });
  it("belts stop the head and tighten the view, but only under braking", () => { const brake = { ax: -20 }, a = seat({}, brake), b = seat({ belts: 1 }, brake); expect(Math.abs(b.z)).toBeLessThan(Math.abs(a.z) * 0.8); expect(b.fov).toBeLessThan(a.fov - 0.8); const c = seat({}, { ax: 6 }), d = seat({ belts: 1 }, { ax: 6 }); expect(d.fov).toBeCloseTo(c.fov, 3); expect(d.z).toBeCloseTo(c.z, 3); });
  it("nothing moves further than a hand's width", () => { const all = { lean: 1, belts: 1, shaker: 1 }; for (const r of [{ ax: -30, ay: 25, rough: 1 }, { ax: 14, ay: -25, rough: 0.5 }, { v: new THREE.Vector3(0, 12, -50) }]) expect(seat(all, r, 1).most).toBeLessThan(9); });
  it("is gone when the camera is not allowed to shake", () => { const r = { ax: -20, ay: 15, rough: 1 }, a = seat({}, r, 0), b = seat({ lean: 1, belts: 1, shaker: 1 }, r, 0); expect(b.roll).toBeCloseTo(a.roll, 4); expect(b.pitch).toBeCloseTo(a.pitch, 4); expect(b.fov).toBeCloseTo(a.fov, 3); });
});
it("the gear lever clicks once for every change, also on the way down", () => { const lever = new Change(1); let clicks = 0; for (const g of [1, 2, 3, 3, 3, 2, 2, 2, 2, 1, 1, 2]) if (lever.to(g)) clicks++; expect(clicks).toBe(5); });
