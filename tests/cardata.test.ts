import { describe, expect, it } from "vitest";
import { REGION } from "../src/client/gfx/regions.ts";
import { Brakes, brakeTone, painted, partTone, tyreTone, wearColour } from "../src/client/ui/cardata.ts";
import { defaults, KEYS1, KEYS_L, KEYS_R, whole, type Save } from "../src/client/store.ts";
import { CARS } from "../src/sim/cars.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Race } from "../src/sim/race.ts";
import { rollingStart } from "../src/sim/track.ts";
import { createVehicle, type Vehicle } from "../src/sim/vehicle.ts";

/** A minute and a half with a good driver on a road circuit, and how hot the front brakes got. */
function lap(car: string): { low: number; high: number; rear: number; red: number } {
  const t = getTrack("monza"), r = new Race(t, { car, laps: 9, seed: 1, mode: "race", damage: 0, wet: false, rolling: rollingStart(t), steward: false }, [{ id: "a", name: "A", num: 1, look: 0, ai: { skill: 0.9, nerve: 0.5, steady: 0.9 } }], getLine(t, car, false)), b = new Brakes(), c = r.cars[0]!; r.start(); let low = Infinity, high = 0, rear = 0, red = 0;
  for (let i = 0; i < 240 * 100; i++) { r.step(); if (i % 16) continue; b.step(c, r.time); if (r.time < 25) continue; low = Math.min(low, b.t[0]!); high = Math.max(high, b.t[0]!); rear = Math.max(rear, b.t[2]!); if (brakeTone(c, b.t[0]!) === "hot") red++; } return { low, high, rear, red };
}
const standing = (car = "gt"): Vehicle => { const c = createVehicle(CARS[car]!); return c; };

describe("the temperature of the brakes", () => {
  it("rises where a car brakes and falls on the straight, in every car", { timeout: 60000 }, () => {
    for (const car of Object.keys(CARS)) { if (car === "formula-oval") continue; const { low, high, rear, red } = lap(car), carbon = ["formula", "proto", "zenith", "shadow"].includes(car); expect(high, car).toBeGreaterThan(low * 1.6); expect(high, car).toBeLessThan(carbon ? 1100 : 680); expect(high, car).toBeGreaterThan(carbon ? 550 : car === "volt" ? 200 : 330); /* The fronts do more of the work. */ expect(rear, car).toBeLessThanOrEqual(high); /* A driver who does nothing wrong never sees red. */ expect(red, car).toBe(0); }
  });
  it("stands still while the race does", () => { const b = new Brakes(), c = standing(); Object.assign(c, { vx: 60, brake: 1, ax: -20, om: [150, 150, 150, 150] }); b.step(c, 1); b.step(c, 1.5); const was = [...b.t]; expect(was[0]).toBeGreaterThan(120); for (let i = 0; i < 100; i++) b.step(c, 1.5); expect(b.t).toEqual(was); });
  it("doesn't care about a time that jumps", () => { const b = new Brakes(), c = standing(); Object.assign(c, { vx: 60, brake: 1, ax: -20, om: [150, 150, 150, 150] }); b.step(c, 10); const was = [...b.t]; b.step(c, 9); b.step(c, 400); expect(b.t).toEqual(was); b.step(c, 400.5); expect(b.t[0]).toBeGreaterThan(was[0]!); });
  it("a wheel that stands still heats its tyre and not its brake", () => { const run = (om: number) => { const b = new Brakes(), c = standing(); Object.assign(c, { vx: 60, brake: 1, ax: -20, om: [om, 150, 150, 150] }); for (let t = 0; t < 1; t += 0.05) b.step(c, t); return b.t; }; expect(run(0)[0]).toBeLessThan(run(150)[0]! - 60); expect(run(0)[1]).toBeCloseTo(run(150)[1]!, 5); });
  it("cools down to the air and no further", () => { const b = new Brakes(), c = standing(); for (let t = 0; t < 4000; t += 1) b.step(c, t); for (const x of b.t) { expect(x).toBeGreaterThanOrEqual(28); expect(x).toBeLessThan(40); } });
});
describe("the colours", () => {
  it("a tyre goes from green over yellow to red as it wears", () => {
    const rgb = (w: number) => wearColour(w).match(/\d+/g)!.map(Number) as [number, number, number], [r0, g0] = rgb(0), [r1, g1] = rgb(0.35), [r2, g2] = rgb(0.8); expect(g0).toBeGreaterThan(r0 + 60); expect(r1).toBeGreaterThan(230); expect(g1).toBeGreaterThan(220); expect(r2).toBeGreaterThan(230); expect(g2).toBeLessThan(110); expect(wearColour(1)).toBe(wearColour(0.7));
    for (let w = 0.02; w <= 1; w += 0.02) { const [r, g] = rgb(w), [a, b] = rgb(w - 0.02); /* Never back towards green. */ expect(r - g).toBeGreaterThanOrEqual(a - b - 1); }
  });
  it("says cold, good, warm and too hot", () => { expect([40, 92, 120, 140].map(tyreTone)).toEqual(["cold", "ok", "warm", "hot"]); expect([0, 0.1, 0.6].map(partTone)).toEqual(["ok", "warm", "hot"]); /* 700 is nothing to carbon and far too much for steel. */ expect(brakeTone(standing("formula"), 700)).toBe("ok"); expect(brakeTone(standing("cup"), 700)).toBe("hot"); });
});
describe("the key for it", () => {
  const load = (keys: Record<string, string[]>) => whole({ settings: { ...defaults(), keys } } as unknown as Partial<Save>, { settings: defaults() } as Save).settings.keys;
  it("has a place on every keyboard that nothing else uses", () => { for (const k of [KEYS1, KEYS_L, KEYS_R]) { const all = Object.values(k).flat(); expect(new Set(all).size).toBe(all.length); expect(k.data.length).toBeGreaterThan(0); } const two = [KEYS_L, KEYS_R].flatMap((k) => [...k.data, ...k.pit, ...k.boost]); expect(new Set(two).size).toBe(two.length); });
  it("comes to a save from before, but never takes a key that is in use", () => { const { data, ...old } = structuredClone(KEYS1); expect(data).toEqual(["Tab", "F3"]); expect(load(old).data).toEqual(["Tab", "F3"]); expect(load({ ...old, look: ["Tab"] }).data).toEqual(["F3"]); expect(load({ ...old, look: ["Tab"] }).look).toEqual(["Tab"]); expect(load({ ...old, data: ["KeyT"] }).data).toEqual(["KeyT"]); });
});
describe("the picture of the car", () => {
  /* Four dots in a row: nothing, the nose, the tail, nothing. */ const px = new Uint8Array([0, 0, 0, 0, 90, 90, 90, REGION.front, 90, 90, 90, REGION.rear, 0, 0, 0, 0]), look = (front: "ok" | "warm" | "hot" | null) => { const t = new Array<"ok" | "warm" | "hot" | null>(8).fill(null), out = new Uint8ClampedArray(16); t[REGION.front] = front; painted(4, 1, px, t, out); return out; };
  it("leaves a part alone as long as nothing is wrong with it", () => { expect([...look("ok").slice(4, 12)]).toEqual([90, 90, 90, 255, 90, 90, 90, 255]); });
  it("colours the part that is hurt and no other", () => { const w = look("warm"), h = look("hot"); expect(w[4]).toBeGreaterThan(w[6]! + 60); expect(w[5]).toBeGreaterThan(w[6]! + 60); expect(h[4]).toBeGreaterThan(h[5]! + 60); expect([...h.slice(8, 12)]).toEqual([90, 90, 90, 255]); });
  it("draws a thin edge round the car", () => { const o = look(null); expect(o[3]).toBeGreaterThan(0); expect(o[15]).toBeGreaterThan(0); });
});
