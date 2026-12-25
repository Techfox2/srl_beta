import { describe, expect, it } from "vitest";
import { doing, look, OFF, ON, planStop } from "../src/client/gfx/stop.ts";
import { CARS } from "../src/sim/cars.ts";
import { fixTime, stopTime } from "../src/sim/pit.ts";
import { noDamage, type Damage } from "../src/sim/vehicle.ts";

const hurt = (d: Partial<Damage>): Damage => ({ ...noDamage(), ...d }), plan = (car: string, d: Partial<Damage>) => { const D = hurt(d), total = stopTime(car, D); return { total, steps: planStop(CARS[car]!, D, total) }; };
describe("a pit stop, part by part", () => {
  it("changes only the tyres when nothing is broken", () => { for (const car of Object.keys(CARS)) { const { total, steps } = plan(car, {}); expect(steps).toEqual([]); expect(doing(steps, 0.4, total, "Soft")).toBe("Old tyres off"); expect(doing(steps, total - 0.6, total, "Soft")).toBe("Soft tyres on"); } });
  it("has one step for everything the rules charge time for, and none for anything else", () => {
    expect(plan("gt", { front: 0.4 }).steps.map((s) => s.name)).toEqual(["Nose"]); expect(plan("gt", { wingR: true, left: 0.2 }).steps.map((s) => s.name)).toEqual(["Left side", "Rear wing"]);
    const all = plan("formula", { front: 0.3, rear: 0.3, left: 0.3, right: 0.3, wingF: true, wingR: true, susp: [1, 0.4, 0, 0.02] }); expect(all.steps.map((s) => s.name)).toEqual(["Nose", "Front wing", "Front left suspension", "Front right suspension", "Left side", "Right side", "Rear wing", "Tail"]); expect(fixTime(hurt({ susp: [0, 0, 0, 0.02] }))).toBe(0);
  });
  it("keeps them one after the other, between the old wheels and the new ones, and gives the bigger job more time", () => { for (const car of Object.keys(CARS)) { const { total, steps } = plan(car, { front: 0.5, right: 0.1, wingF: true, susp: [0, 1, 0, 0] }); let t = OFF; for (const s of steps) { expect(s.from).toBeCloseTo(t); expect(s.to).toBeGreaterThan(s.from); t = s.to; } expect(t).toBeCloseTo(total - ON); const of = (n: string) => { const s = steps.find((x) => x.name === n)!; return s.to - s.from; }; expect(of("Front right suspension")).toBeGreaterThan(of("Nose")); expect(of("Nose")).toBeGreaterThan(of("Right side")); } });
  it("lets the old part go before the new one comes, and what fell off long ago doesn't have to go", () => {
    const { steps } = plan("gt", { front: 0.6, wingR: true }), nose = steps[0]!, wing = steps[1]!, at = (s: typeof nose, k: number) => look(s, s.from + (s.to - s.from) * k); expect(at(nose, 0).there).toBe(2); expect(at(nose, 0).fresh).toBe(false); expect(at(nose, 0.43).there).toBeLessThan(0.05); expect(at(nose, 1).there).toBe(2); expect(at(nose, 1).away).toBe(0);
    let was = 2, up = false; for (let k = 0; k <= 1; k += 0.01) { const q = at(nose, k).there; if (q > was + 1e-9) up = true; else if (up) expect(q).toBeGreaterThanOrEqual(was - 1e-9); was = q; } expect(wing.part).toBe(2); expect(at(wing, 0).there).toBe(0); expect(at(wing, 0.2).away).toBeGreaterThan(0.5);
  });
  it("sends the crew to the right place", () => { const S = CARS.gt!, { steps } = plan("gt", { front: 0.4, rear: 0.4, left: 0.4, susp: [0, 0, 0, 0.5] }), of = (n: string) => steps.find((s) => s.name === n)!; expect(of("Nose").at[2]).toBeLessThan(-S.hz + 0.6); expect(of("Tail").at[2]).toBeGreaterThan(S.hz - 0.6); expect(of("Left side").at[0]).toBeLessThan(0); const w = of("Rear right suspension"); expect(w.at[0]).toBeGreaterThan(0); expect(w.at[2]).toBe(S.b); expect(w.wheel).toBe(3); });
});
