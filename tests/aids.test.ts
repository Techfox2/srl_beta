/** The driving aids: each one does what its name says, and whoever can drive without them is quicker. */
import { describe, expect, it } from "vitest";
import { calmed, Hands, wheelRack } from "../src/client/hands.ts";
import { CARS, GUESTS } from "../src/sim/cars.ts";
import { createVehicle, DT, noControls, place, stepVehicle } from "../src/sim/vehicle.ts";
import { ALL, carPark, kick, lap, launch, NONE, stop, wild } from "../tools/aids.ts";
import { keyboardLap } from "../tools/feel.ts";

const park = carPark(), cars = Object.keys({ ...CARS, ...GUESTS });
describe.each(cars)("the aids of the %s", (id) => {
  it("ABS: no wheel locks, a boot on the pedal without it is the worst way to stop, a good foot the best", () => { const abs = stop(id, ALL, false, park), boot = stop(id, NONE, false, park), good = stop(id, NONE, true, park); expect(abs.locked).toBe(0); expect(boot.locked).toBeGreaterThan(0.2); expect(boot.m).toBeGreaterThan(abs.m * 1.02); expect(good.m).toBeLessThan(abs.m * 1.005); });
  it("traction control: away from the line at least as well as with a boot on the gas", () => { expect(launch(id, ALL, false, park)).toBeLessThan(launch(id, { ...ALL, tc: 0 }, false, park) * 1.002); });
  it("stability: nobody spins with it, whatever they do with wheel and pedals", () => { expect(wild(id, ALL, 80, park)).toBe(0); });
});
describe("without any help", () => {
  it.each(["gt", "formula", "proto", "stock", "shadow"])("too much gas in a slow bend brings the tail of the %s round, and quick hands can still catch it", (id) => { expect(kick(id, ALL, 70, 9, park)).toBeLessThan(5); expect(kick(id, NONE, 70, 9, park)).toBeGreaterThan(25); expect(kick(id, NONE, 70, 0.2, park)).toBeLessThan(20); });
  it.each(["cup", "gt", "shadow"])("somebody who only knows full gas and full brakes spins the %s, and does not with it", (id) => { const drive = (aids: object) => keyboardLap(id, "fernhallow-park", 0.92, 0.16, 2, aids); expect(drive({}).spins).toBe(0); expect(drive({ abs: 0, tc: 0, stability: 0 }).spins).toBeGreaterThan(0); }, 30000);
  it.each([["gt", "copperbeck-ridge"], ["cup", "fernhallow-park"]])("a good driver in a %s is quicker round %s than with all of it", (id, track) => { const on = lap(id, track, ALL, false), off = lap(id, track, NONE, true); expect(off.best).toBeLessThan(on.best * 0.996); expect(off.best).toBeGreaterThan(on.best * 0.96); }, 60000);
  it("changing gear by hand is quicker", () => { const wait = (auto: boolean) => { const c = createVehicle(CARS.gt!), u = noControls(); place(c, park, 1000, 0, 0); u.throttle = 1; for (let i = 0; i < 9 / DT && c.gear < 2; i++) { u.up = !auto && c.rpm > 7500; stepVehicle(c, park, u, { ...ALL, auto }); } return c.shift; }; expect(wait(false)).toBeLessThan(wait(true) * 0.7); });
});
describe("steering", () => {
  it("is calmer round the middle in the car that corners three times as hard, and as strong as ever at the end", () => { const at = (id: string, v: number, dir: number, help = 1) => { const c = createVehicle(CARS[id]!); place(c, park, 1000, 0, v); return calmed(c, dir, help); }; expect(at("zenith", 95, 0.3)).toBeLessThan(0.15); expect(at("zenith", 95, -1)).toBeCloseTo(-1, 6); expect(at("zenith", 95, 0.3, 0)).toBe(0.3); expect(at("zenith", 20, 0.3)).toBeGreaterThan(0.27); expect(at("gt", 95, 0.3)).toBe(0.3); let last = -1.01; for (let d = -1; d <= 1; d += 0.05) { const x = at("zenith", 110, d); expect(x).toBeGreaterThan(last); last = x; } });
  it("help goes all the way down to none, for keys as well", () => { const c = createVehicle(CARS.gt!); place(c, park, 1000, 0, 50); const full = (help: number) => { const h = new Hands(); let r = 0; for (let i = 0; i < 90; i++) r = h.move(c, "keys", 1, 0, 0, help, 1 / 60); return r; }; expect(full(0)).toBe(1); expect(full(0.5)).toBeLessThan(0.75); expect(full(1)).toBeLessThan(0.3); expect(full(1)).toBeGreaterThan(0.1); });
  it("a wheel turns the car's own wheel by the same angle, however far it goes", () => {
    /* `deg`: how far the hands have turned it. */ const rack = (range: number, deg: number) => wheelRack(deg / (range / 2), range); for (const range of [540, 900, 1080]) { expect(rack(range, 90)).toBeCloseTo(1 / 3, 5); expect(rack(range, 270)).toBeCloseTo(1, 5); expect(rack(range, -270)).toBeCloseTo(-1, 5); expect(rack(range, range / 2)).toBe(1); }
    expect(rack(270, 135)).toBe(1); expect(rack(270, 67.5)).toBeCloseTo(0.5, 5);
  });
});
