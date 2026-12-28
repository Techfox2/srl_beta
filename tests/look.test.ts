import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Rig, type Ride } from "../src/client/gfx/camera.ts";
import { gaze } from "../src/client/pads.ts";
import { CARS } from "../src/sim/cars.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { at, locate, newLoc, type Track } from "../src/sim/track.ts";

const S = CARS.stock!, eye = new THREE.Vector3(-0.36, 1.1, -0.1), hood = new THREE.Vector3(0, 1, -1), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, DT = 1 / 60;
/** A car that stands on the road at s, d and points along it, but whose speedometer says 50 m/s. */
function ride(t: Track, s: number, d: number): Ride {
  at(t, s, d, P); const loc = locate(t, P.x, P.z, newLoc(Math.floor(s / t.ds) % t.n)), ahead = new THREE.Vector3(P.tx, 0, P.tz).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), ahead);
  return { p: new THREE.Vector3(P.x, loc.h + S.cg, P.z), q, v: ahead.clone().multiplyScalar(50), ax: 0, ay: 0, speed: 50, rough: 0, floor: (b) => { at(t, (s - b + t.length) % t.length, d, P); return P.y; }, road: { t, loc } };
}
/** Pushes the stick for so many seconds and says where the camera is, seen from the car: right, up, ahead, and where it looks. */
function hold(g: Rig, r: Ride, x: number, y: number, sec = 1.5) {
  Object.assign(g.look, { x, y }); for (let i = 0; i < sec / DT; i++) g.update(r, eye, hood, S, DT); const back = r.q.clone().invert(), p = g.cam.position.clone().sub(r.p).applyQuaternion(back), l = new THREE.Vector3(0, 0, -1).applyQuaternion(g.cam.quaternion).applyQuaternion(back); return { right: p.x, up: p.y, ahead: -p.z, away: Math.hypot(p.x, p.z), to: { right: l.x, up: l.y, ahead: -l.z } };
}
const rig = (mode: Rig["mode"]): Rig => { const g = new Rig(16 / 9); g.mode = mode; g.shake = 0; return g; };
const wide = getTrack("proving-oval");

describe("looking around with the other stick", () => {
  it("has a round dead centre and is full before the rim", () => {
    expect(gaze(0, 0)).toEqual([0, 0]); expect(gaze(0.13, -0.13)).toEqual([0, 0]); expect(gaze(1, 0)).toEqual([1, 0]); expect(gaze(0, 0.92)).toEqual([0, 1]); const [x, y] = gaze(-0.7, 0.7); expect(Math.hypot(x, y)).toBeCloseTo(1, 5); expect(x).toBeCloseTo(-y, 5); const [h] = gaze(0.55, 0); expect(h).toBeCloseTo(0.5, 5);
  });
  it.each(["chase", "close"] as const)("goes round the car and springs back: %s", (mode) => {
    const g = rig(mode), r = ride(wide, 40, 0), rest = hold(g, r, 0, 0); expect(rest.ahead).toBeLessThan(-4); expect(Math.abs(rest.right)).toBeLessThan(0.1);
    const right = hold(g, r, 1, 0); expect(right.right).toBeLessThan(-3); expect(right.to.right).toBeGreaterThan(0.9); expect(right.away).toBeCloseTo(rest.away, 0);
    const back = hold(g, r, 0, 1); expect(back.ahead).toBeGreaterThan(3.5); expect(back.to.ahead).toBeLessThan(-0.9); const left = hold(g, r, -1, 0); expect(left.right).toBeGreaterThan(3); expect(left.to.right).toBeLessThan(-0.9);
    const again = hold(g, r, 0, 0, 1); expect(again.right).toBeCloseTo(rest.right, 3); expect(again.ahead).toBeCloseTo(rest.ahead, 3); expect(again.up).toBeCloseTo(rest.up, 3);
  });
  it.each(["hood", "cockpit"] as const)("turns the head and leaves it where it is, no further than a neck goes: %s", (mode) => {
    const g = rig(mode), r = ride(wide, 40, 0), rest = hold(g, r, 0, 0), right = hold(g, r, 1, 0); expect(right.right).toBeCloseTo(rest.right, 6); expect(right.ahead).toBeCloseTo(rest.ahead, 6); expect(right.to.right).toBeGreaterThan(0.95); expect(hold(g, r, -1, 0).to.right).toBeLessThan(-0.95); expect(hold(g, r, 0, 1).to.ahead).toBeGreaterThan(-0.4); expect(hold(g, r, 0, 0, 1).to).toEqual(rest.to);
  });
  it("does not jump when the stick wanders across straight behind", () => {
    const g = rig("chase"), r = ride(wide, 40, 0); hold(g, r, 0.2, 0.5); let last = g.cam.position.clone(), most = 0; for (let i = 0; i < 240; i++) { Object.assign(g.look, { x: 0.2 * Math.cos(i / 12), y: 0.5 }); g.update(r, eye, hood, S, DT); most = Math.max(most, g.cam.position.distanceTo(last)); last = g.cam.position.clone(); } expect(most).toBeLessThan(0.6);
  });
  it("the button for looking back still wins, and leaves nothing behind", () => { const g = rig("chase"), r = ride(wide, 40, 0), rest = hold(g, r, 0, 0); hold(g, r, 1, 0); g.back = true; hold(g, r, 1, 0, 0.5); g.back = false; const after = hold(g, r, 0, 0, 0.5); expect(after.right).toBeCloseTo(rest.right, 3); expect(after.ahead).toBeCloseTo(rest.ahead, 3); });
  it("stays above the ground and on this side of the barriers, on every circuit", () => {
    const L = newLoc(), bad: string[] = []; for (const spec of BUILT_IN) {
      const t = getTrack(spec.id); for (let k = 0; k < 24; k++) for (const side of [-0.6, 0.6]) { const s = ((k + 0.5) / 24) * t.length, i = Math.floor(s / t.ds) % t.n, r = ride(t, s, side * t.hw[i]!), g = rig("chase"); for (const [x, y] of [[1, 0], [-1, 0], [0.7, 0.7], [0, 1]] as const) { hold(g, r, x, y, 0.8); const c = g.cam.position; L.i = i; locate(t, c.x, c.z, L); const w = (L.d > 0 ? t.wallR : t.wallL)[L.i]!; if (Math.abs(L.d) > w || c.y < L.h + 0.3) bad.push(`${spec.id} at ${Math.round(s)} m, ${side < 0 ? "left" : "right"}, stick ${x} ${y}: ${(Math.abs(L.d) - w).toFixed(1)} m beyond, ${(c.y - L.h).toFixed(1)} m up`); } }
    } expect(bad).toEqual([]);
  });
});
