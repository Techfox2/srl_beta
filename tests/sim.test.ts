import { describe, expect, it } from "vitest";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { CARS } from "../src/sim/cars.ts";
import { driveAi, newAi } from "../src/sim/ai.ts";
import { len2, len3, len4, rng } from "../src/sim/math.ts";
import { faultShare, Race, type Entrant } from "../src/sim/race.ts";
import { rollingStart, trackProblems } from "../src/sim/track.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { createVehicle, DT, place } from "../src/sim/vehicle.ts";

const grid = (n: number, human = false): Entrant[] => Array.from({ length: n }, (_, i) => ({ id: `d${i}`, name: `D ${i}`, num: i + 2, look: i, ...(human && !i ? {} : { ai: { skill: 0.3 + (i % 5) * 0.12, nerve: 0.5, steady: 0.7 } }) }));
const race = (track: string, car: string, e: Entrant[], o: Partial<ConstructorParameters<typeof Race>[1]> = {}) => { const t = getTrack(track); return new Race(t, { car, laps: 2, seed: 11, mode: "race", damage: 1, wet: false, rolling: rollingStart(t), steward: true, ...o }, e, getLine(t, car, !!o.wet)); };
const run = (r: Race, sec: number) => { for (let i = 0; i < sec / DT; i++) r.step(); };

describe("circuits", () => { it.each(BUILT_IN.map((t) => [t.id, t] as const))("%s is raceable", (_, t) => { expect(trackProblems(t)).toEqual([]); expect(getTrack(t).length).toBeGreaterThan(700); }); });
describe("physics", () => {
  it("measures lengths to the same bit as Math.hypot does here", () => { const g = rng(5), v = () => (g() - 0.5) * 10 ** (g() * 9 - 4); for (let i = 0; i < 20000; i++) { const a = v(), b = v(), c = i % 9 ? v() : 0, d = v(); if (len2(a, b) !== Math.hypot(a, b) || len3(a, b, c) !== Math.hypot(a, b, c) || len4(a, b, c, d) !== Math.hypot(a, b, c, d)) throw new Error(`${a} ${b} ${c} ${d}`); } expect([len2(0, 0), len3(0, 0, 0), len4(0, 0, 0, 0), len2(3, -4)]).toEqual([0, 0, 0, 5]); });
  it("is deterministic: the same race twice gives the same cars", () => { const a = race("fernhallow-park", "gt", grid(8)), b = race("fernhallow-park", "gt", grid(8)); a.start(); b.start(); run(a, 25); run(b, 25); expect(a.cars.map((c) => [c.p.x, c.p.z, c.v.x, c.dmg.front])).toEqual(b.cars.map((c) => [c.p.x, c.p.z, c.v.x, c.dmg.front])); });
  it.each(Object.keys(CARS))("%s sits still on its springs, then launches and stops like a car of its class", (car) => { const r = race("larkmoor-superspeedway", car, [{ id: "a", name: "A", num: 1, look: 0 }], { mode: "practice", damage: 0, steward: false }), c = r.cars[0]!; place(c, r.track, 60, 0, 0); run(r, 2); expect(Math.abs(c.v.y)).toBeLessThan(0.3); let t = 0; while (c.speed < 27.8 && t < 12) { r.ctl[0]!.throttle = 1; r.step(); t += DT; } expect(t).toBeGreaterThan(1.4); expect(t).toBeLessThan(6.5); r.ctl[0]!.throttle = 0; r.ctl[0]!.brake = 1; const s0 = r.st[0]!.prog; let b = 0; while (c.vx > 0.5 && b < 9) { r.step(); b += DT; } expect(r.st[0]!.prog - s0).toBeGreaterThan(12); expect(r.st[0]!.prog - s0).toBeLessThan(60); });
  it("a wall hurts: fast head-on impacts wreck, slow ones do not", () => { const hit = (v: number) => { const c = race("port-vellamy", "gt", [{ id: "a", name: "A", num: 1, look: 0 }], { mode: "practice", steward: false }); const q = c.cars[0]!; place(q, c.track, 100, 0, v); const a = 1.2, { x, z } = q.v; q.v.x = x * Math.cos(a) - z * Math.sin(a); q.v.z = x * Math.sin(a) + z * Math.cos(a); run(c, 1.5); return q.dmg.front + q.dmg.left + q.dmg.right + q.dmg.rear; }; expect(hit(55)).toBeGreaterThan(hit(12) + 0.2); });
});
describe("the Steward", () => {
  it("blames the car behind for a shunt, and shares blame when the one ahead stops dead", () => { const t = getTrack("fernhallow-park"), a = createVehicle(CARS.gt!), b = createVehicle(CARS.gt!); place(a, t, 100, 0, 50); place(b, t, 104.6, 0, 42); expect(faultShare(a, b, t.length)).toBeGreaterThan(0.85); expect(faultShare(b, a, t.length)).toBeLessThan(0.15); place(b, t, 104.6, 0, 4); expect(faultShare(a, b, t.length)).toBeLessThan(0.7); });
  it("throws out a driver who keeps ramming, and never the victim", () => {
    const r = race("larkmoor-superspeedway", "gt", [...grid(2, true), { id: "v", name: "Victim", num: 9, look: 0 }], { laps: 9 }); r.start(); run(r, 9); for (let k = 0; k < 14 && !r.st[0]!.dq; k++) { const v = r.cars[2]!, s = v.loc.s; r.ghost[0] = false; r.cars[0]!.dmg = createVehicle(CARS.gt!).dmg; v.dmg = createVehicle(CARS.gt!).dmg; r.st[2]!.out = r.st[0]!.out = false; place(v, r.track, s + 40, 0, 40); place(r.cars[0]!, r.track, s + 33, 0, 56); run(r, 1.2); }
    expect(r.st[0]!.dq).toBe(true); expect(r.st[2]!.dq).toBe(false); expect(r.st[2]!.penalty).toBe(0);
  });
  it("lights go out at a time the seed decides", () => { const go = (seed: number) => { const r = race("fernhallow-park", "cup", grid(2), { seed }); r.start(); run(r, 9); return r.events.find((e) => e.type === "go")!.t; }; expect(go(1)).not.toBe(go(2)); expect(go(3)).toBe(go(3)); });
});
describe("after the flag", () => {
  it("the car goes home by itself, whatever the driver does with the wheel", () => {
    const r = race("proving-oval", "stock", grid(6, true), { laps: 1 }), bot = newAi(4, 0.7, 0.4, 1); r.start(); let n = 0; while (!r.st[0]!.finished && n++ < 240 * 120) { if (!(n % 4)) r.ctl[0] = { ...driveAi(bot, 0, r.view, DT * 4) }; r.step(); } expect(r.st[0]!.finished).toBeGreaterThan(0); const v = r.cars[0]!.speed;
    for (let i = 0; i < 240 * 8; i++) { Object.assign(r.ctl[0]!, { steer: 1, throttle: 1, brake: 0, boost: true }); r.step(); expect(Math.abs(r.cars[0]!.loc.d)).toBeLessThan(r.track.hw[r.cars[0]!.loc.i]! + 0.5); } expect(r.cars[0]!.speed).toBeLessThan(v);
  });
});
describe("a league night", () => {
  it("the bowl is no wall of death: cars that run side by side out of the corner come back from the outside", () => { const r = race("dustvale-bowl", "stock", grid(21), { laps: 6 }); r.start(); let n = 0, wall = 0; while (r.phase !== "done" && n++ < 240 * 200) { r.step(); for (const e of r.events) if (e.type === "hit" && e.other < 0 && e.dv > 4) wall++; r.events.length = 0; } expect(r.phase).toBe("done"); expect(wall).toBeLessThan(15); }, 60000);
  it("21 stock cars finish six laps without the field destroying itself", () => { const r = race("proving-oval", "stock", grid(21), { laps: 6 }); r.start(); let n = 0; while (r.phase !== "done" && n++ < 240 * 400) r.step(); expect(r.phase).toBe("done"); expect(r.st.filter((s) => s.out).length).toBeLessThan(5); expect(new Set(r.order).size).toBe(21); expect(r.events.filter((e) => e.type === "pass").length).toBeGreaterThan(5); }, 60000); });
void newAi;
