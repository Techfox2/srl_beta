import { describe, expect, it } from "vitest";
import { Rubber } from "../src/client/rubber.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Race } from "../src/sim/race.ts";
import type { Controls, Assists } from "../src/sim/vehicle.ts";

/** Seconds until the first smoke, and how many wheels smoke on average while it lasts. */
function drive(car: string, v: number, aids: Partial<Assists>, hand: (t: number, u: Controls) => void, sec = 3): { from: number; much: number } {
  const t = getTrack("monza"), r = new Race(t, { car, laps: 9, seed: 5, mode: "practice", damage: 0, wet: false, rolling: true, steward: false, stops: 0, safety: false } as ConstructorParameters<typeof Race>[1], [{ id: "a", name: "", num: 1, look: 0 }], getLine(t, car)); Object.assign(r.assists[0]!, { abs: 0, tc: 0, stability: 0, auto: true }, aids); r.start(); r.put(0, 60, 0, v); const R = new Rubber(1), dt = 1 / 60; let from = Infinity, much = 0;
  for (let k = 0; k < sec * 60; k++) { hand(k * dt, r.ctl[0]!); for (let q = 0; q < 4; q++) r.step(); for (let w = 0; w < 4; w++) { const h = R.step(0, w, r.cars[0]!, r.cars[0]!.surf[w]! < 2, dt); if (h > 0) { from = Math.min(from, k * dt); much += h; } } } return { from, much: much / (sec * 60) };
}
describe.each(["gt", "stock", "formula"])("tyre smoke, %s", (car) => {
  it("none from driving properly: a start with traction control, braking with ABS, a quick correction", () => { expect(drive(car, 0, { tc: 1 }, (_t, u) => { u.throttle = 1; }).from).toBe(Infinity); expect(drive(car, 55, { abs: 1 }, (_t, u) => { u.brake = 1; }).from).toBe(Infinity); expect(drive(car, 36, { abs: 1, tc: 1, stability: 0.6 }, (t, u) => { u.steer = t < 0.25 ? 0.6 : 0; u.throttle = 0.4; }).much).toBeLessThan(0.02); });
  it("comes when the rubber is hot, not in the first moment, and a spin still shows", () => { const s = drive(car, 40, {}, (t, u) => { u.steer = 1; u.throttle = 1; u.hand = t < 0.5 ? 1 : 0; }); expect(s.from).toBeGreaterThan(0.12); expect(s.from).toBeLessThan(1); /* The single-seater is on the grass before it can. */ expect(s.much).toBeGreaterThan(car === "formula" ? 0.005 : 0.3); });
});
it("a tyre that is on the grass cools down and doesn't smoke", () => { const R = new Rubber(1), t = getTrack("monza"), r = new Race(t, { car: "gt", laps: 1, seed: 1, mode: "practice", damage: 0, wet: false, rolling: true, steward: false } as ConstructorParameters<typeof Race>[1], [{ id: "a", name: "", num: 1, look: 0 }], getLine(t, "gt")), c = r.cars[0]!; c.speed = 40; c.om.fill(0); c.load.fill(5000); c.slip.fill(3); for (let i = 0; i < 60; i++) R.step(0, 0, c, true, 1 / 60); expect(R.step(0, 0, c, true, 1 / 60)).toBeGreaterThan(0.5); expect(R.step(0, 0, c, false, 1 / 60)).toBe(0); for (let i = 0; i < 40; i++) R.step(0, 0, c, false, 1 / 60); c.slip.fill(1); expect(R.step(0, 0, c, true, 1 / 60)).toBe(0); });
