/** The end of seat 21: wherever the tyre goes, the car leaves the road, turns over and comes to rest, and nobody has to help the picture. */
import { describe, expect, it } from "vitest";
import { Burst, crashed, fast } from "../src/client/game/burst.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Race } from "../src/sim/race.ts";
import { DT } from "../src/sim/vehicle.ts";

const t = getTrack("spielberg"), L = getLine(t, "formula"), who = [{ id: "a", name: "A", num: 1, look: 0, ai: { skill: 0.7, nerve: 0.2, steady: 1 } }, { id: "b", name: "B", num: 21, look: 0 }];
describe("the tyre that gives up", () => {
  for (const [s, side] of [/* Where it ends for whoever skips the race. */ [700, 1], [700, -1], [150, 1], [150, -1], [900, 1], [900, -1], [1700, 1], [1700, -1], [2600, 1], [3300, -1], [4100, 1], [4100, -1]] as const) it(`ends at ${s} m, thrown to the ${side > 0 ? "right" : "left"}, in a wreck that lies still`, () => {
    const r = new Race(t, { car: "formula", laps: 52, seed: 3, mode: "race", damage: 1, wet: false, rolling: false, steward: false } as never, who as never, L); r.start(); for (let i = 0; i < 12 / DT && r.phase !== "run"; i++) r.step();
    const v = Math.min(80, L.v[Math.floor(s / t.ds)]!); r.put(0, s + 5, -1, v); r.put(1, s, 1.5 * side, v); const b = new Burst(r, 1, side), c = r.cars[1]!; let high = 0, over = false;
    for (let i = 0; i < 14 / DT && b.still < 1; i++) { b.step(); r.step(); high = Math.max(high, c.p.y - c.loc.h); if (1 - 2 * (c.q.x ** 2 + c.q.z ** 2) < 0) over = true; }
    expect(Number.isFinite(c.p.x + c.p.y + c.p.z)).toBe(true); expect(over, "turns over").toBe(true); expect(b.still, "lies still").toBeGreaterThanOrEqual(1); expect(high, "leaves the ground, but not for the clouds").toBeGreaterThan(0.8); expect(high).toBeLessThan(9);
  });
});
it("the paper writes what was seen", () => {
  expect([190, 268, 285, 299.9, 304].map(fast)).toEqual(["about 190 km/h", "about 270 km/h", "almost 300 km/h", "almost 300 km/h", "more than 300 km/h"]);
  expect(crashed({ led: false, wall: true })).toMatch(/was about to take the lead .* hit the barrier/); expect(crashed({ led: true, wall: false })).toMatch(/had just taken the lead/); expect(crashed({ led: true, wall: false })).not.toMatch(/barrier/);
});
