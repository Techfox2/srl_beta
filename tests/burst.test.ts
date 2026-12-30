/** The end of seat 21: wherever the tyre goes, the car leaves the road, turns over and comes to rest, and nobody has to help the picture. */
import { describe, expect, it } from "vitest";
import { Burst, crashed, fast, Guard } from "../src/client/game/burst.ts";
import { newAi } from "../src/sim/ai.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Race } from "../src/sim/race.ts";
import { sample } from "../src/sim/track.ts";
import { condition, type Controls, DT, FULL_ASSISTS, noControls, type Vehicle } from "../src/sim/vehicle.ts";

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
describe("until the tyre goes", () => {
  const race = (): Race => { const r = new Race(t, { car: "formula", laps: 52, seed: 21, mode: "race", damage: 0.35, wet: false, rolling: false, steward: false, real: true } as never, who as never, L); r.start(); for (let i = 0; i < 12 / DT && r.phase !== "run"; i++) r.step(); r.put(0, 900, 0, 60); Object.assign(r.assists[1]!, FULL_ASSISTS); /* Long after the last touch: this is when a race lets a wreck fade at once. */ for (let i = 0; i < 25 / DT; i++) { r.put(1, 400, 0, 0); r.step(); } return r; };
  /** What a person can do to her, as places, speeds and hands. None of it may ever show a car that is out. */
  const ways: [string, (r: Race, c: Vehicle, u: Controls, T: number) => void][] = [
    ["full throttle into the barrier", (_, __, u) => Object.assign(u, { steer: 0.9, throttle: 1 })], ["and to the other side", (_, __, u) => Object.assign(u, { steer: -0.9, throttle: 1 })],
    ["on her roof", (_, c, __, T) => { if (T < DT) { Object.assign(c.q, { x: 0, y: 0, z: 1, w: 0 }); c.p.y += 0.6; c.v.x = c.v.z = 0; } }], ["with a dead engine", (_, c, __, T) => { if (T < DT) c.dmg.engine = 1; }], ["with two wheels gone", (_, c, __, T) => { if (T < DT) c.dmg.susp[0] = c.dmg.susp[1] = 1; }],
    ["out for the race", (r, _, __, T) => { if (T < DT) r.st[1]!.out = true; }], ["the wrong way round", (_, c, __, T) => { if (T < DT) { const q = { ...c.q }; Object.assign(c.q, { x: -q.z, y: q.w, z: q.x, w: -q.y }); c.v.x = c.v.z = 0; } }], ["in the pits", (r, _, __, T) => { if (T < DT) r.st[1]!.pit.at = 1; }], ["put back by the race itself", (r, _, __, T) => { if (T < DT) r.rescue(1); }],
  ];
  for (const [how, f] of ways) it(`puts her back within a second: ${how}`, () => {
    const r = race(), g = new Guard(r, 1), c = r.cars[1]!, st = r.st[1]!; r.put(1, 700, 0, 60); g.mend(); let T = 0; for (; T < 12 && !g.lost; T += DT) { f(r, c, r.ctl[1]!, T); r.step(); g.step(); expect(st.out, "never out").toBe(false); } expect(g.lost).toBe(true); /* It takes her a while to get to the barrier, and a moment along it. */ expect(T).toBeLessThan(ways.findIndex((x) => x[1] === f) < 2 ? 5 : 1.2);
    expect(r.events.some((e) => e.type === "out" && e.car === 1), "nobody is told that she is out").toBe(false);
    // And then the car is whole and does what the hands say, from the first moment.
    g.mend(); r.put(1, 700, 0, 60); r.ctl[1] = noControls(); expect([st.out, c.wreck, c.roof, r.held(1), condition(c)]).toEqual([false, false, false, 0, "fine"]); const run = (u: Partial<Controls>, sec: number): void => { Object.assign(r.ctl[1]!, noControls(), u); for (let i = 0; i < sec / DT; i++) { r.step(); g.step(); } };
    run({ throttle: 1 }, 1); const fast = c.speed; expect(fast, "goes").toBeGreaterThan(62); run({ brake: 1 }, 0.7); expect(c.speed, "stops").toBeLessThan(fast - 12); const d = c.loc.d; run({ steer: 0.12, throttle: 0.3 }, 0.6); expect(Math.abs(c.loc.d - d), "turns").toBeGreaterThan(0.3); expect(g.lost).toBe(false);
  });
  it("leaves her alone while nothing is wrong", () => { const r = race(), g = new Guard(r, 1); r.ai[1] = newAi(3, 0.8, 0.5, 1); r.put(1, 3330, sample(t, L.d, 3330), sample(t, L.v, 3330) * 0.93); g.mend(); for (let i = 0; i < 75 / DT; i++) { r.step(); g.step(); expect(g.lost, `at ${r.cars[1]!.loc.s.toFixed(0)} m`).toBe(false); } });
});
