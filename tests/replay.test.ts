/** The recording lies in large pieces of memory. Whoever watches must not notice where one ends. */
import { expect, it } from "vitest";
import * as THREE from "three";
import { newPose } from "../src/client/gfx/fleet.ts";
import { Recorder } from "../src/client/replay.ts";
import type { Race } from "../src/sim/race.ts";

it("finds every moment again, also across the end of a piece", () => {
  const r = new Recorder(3), car = (i: number, t: number) => ({ p: { x: t * 10 + i * 1000, y: i, z: -t }, q: new THREE.Quaternion(), steer: 0, om: [1, 1, 1, 1], brake: 0, speed: 50 + i, loc: { s: t } });
  for (let k = 0; k < 24 * 150; k++) { const t = k / 24 + 1e-6; r.add({ time: t, cars: [0, 1, 2].map((i) => car(i, t)) } as unknown as Race); }
  expect(r.length).toBeGreaterThan(140); const o = newPose(); for (const t of [0.5, 59.9, 59.98, 60.02, 119.97, 140]) for (const i of [0, 2]) { expect(r.pose(t, i, o, 0.01)[0]).toBeCloseTo(50 + i, 3); expect(o.p.x).toBeCloseTo(t * 10 + i * 1000, 1); }
});
