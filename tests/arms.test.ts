import * as THREE from "three";
import { expect, test } from "vitest";
import { Arm, rolled, Torso, turned } from "../src/client/gfx/driver3d.ts";
import { BONE, type Body } from "../src/client/gfx/people.ts";

/** A body of joints only, sitting the way the real one does (tools/people/poses.py). */
function sitting(): Body {
  const J = [[0, 0.1, 0.02], [0, 0.22, 0.04], [0, 0.45, 0.06], [0, 0.66, 0.02], [0, 0.74, 0], [-0.03, 0.6, 0.02], [-0.19, 0.61, 0.04], [-0.25, 0.47, -0.17], [-0.19, 0.61, -0.38], [0.03, 0.6, 0.02], [0.19, 0.61, 0.04], [0.25, 0.47, -0.17], [0.19, 0.61, -0.38]], up = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11];
  const bones = J.map(() => new THREE.Bone()); J.forEach((p, i) => { const q = J[up[i]!] ?? [0, 0, 0]; bones[i]!.position.set(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!); if (i) bones[up[i]!]!.add(bones[i]!); }); return { bones, meta: { joints: J } } as unknown as Body;
}

test("the hands stay on the wheel of a kart, however far it turns and however far the driver leans", () => {
  const b = sitting(), torso = new Torso(b, 1), arms = [new Arm(b, BONE.armL), new Arm(b, BONE.armR)], P = { at: new THREE.Vector3(0, 0.56, -0.47), tilt: 0.3 }, tilt = 0.62, centre = new THREE.Vector3(0, 0.555, -0.455), axis = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt)); for (const a of arms) a.torso = torso; let t = 0, most = 0;
  for (const [ay, ax] of [[0, 0], [14, 0], [-14, 0], [0, -9], [9, 5]] as const) {
    for (let i = 0; i < 60; i++) torso.feel(ay, ax, (t += 1 / 60));
    for (let a = -1.62; a <= 1.62; a += 0.09) {
      torso.pose(a); arms.forEach((q, i) => q.turn(i, centre, axis, a, P, 0.023, tilt)); b.bones[0]!.updateMatrixWorld(true);
      arms.forEach((_, i) => { const wrist = new THREE.Vector3().setFromMatrixPosition(b.bones[i ? BONE.handR : BONE.handL]!.matrixWorld), hold = new THREE.Vector3(i ? 0.15 : -0.15, 0, 0).addScaledVector(new THREE.Vector3(0, axis.z, -axis.y), 0.012).applyAxisAngle(axis, a).add(centre); most = Math.max(most, Math.abs(wrist.distanceTo(hold) - 0.119)); });
    }
  }
  expect(most).toBeLessThan(0.012);
});

test("a hand over the top keeps its wrist on the driver's side, and small corrections show most in a kart", () => {
  expect(rolled(0, 0)).toBeCloseTo(0); expect(rolled(0, -1.5)).toBeGreaterThan(0.8); expect(rolled(1, 1.5)).toBeLessThan(-0.8); expect(Math.abs(rolled(1, -1.5))).toBeLessThan(0.2);
  const kart = { id: "kart" }, gt = { id: "gt" }; expect(turned(kart, 0.1)).toBeGreaterThan(1.8 * turned(gt, 0.1)); expect(turned(kart, -1)).toBeCloseTo(-1.62, 2); expect(turned(gt, 0.5)).toBeCloseTo(0.95); let was = -9; for (let s = -1; s <= 1; s += 0.05) { const x = turned(kart, s); expect(x).toBeGreaterThan(was); was = x; }
});
