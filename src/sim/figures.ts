/** The numbers people quote about a car. They are driven, not claimed: the same physics as in a race, a flat straight, full throttle. `npm run figures` measures them again, and a test keeps the table in step. */
import { CARS, trimFor } from "./cars.ts";
import { referenceLap, STAGES } from "./career.ts";
import { HYBRID, pull } from "./special.ts";
import type { Track } from "./track.ts";
import { createVehicle, DT, FULL_ASSISTS, noControls, place, stepVehicle } from "./vehicle.ts";

export interface Figures { /** The most the engine or the motors give, horsepower. */ hp: number; kg: number; /** km/h. */ top: number; /** Seconds from standstill. */ to100: number; to200: number; /** Metres from 200 km/h to a stop. */ stop: number }
/** Measured in the trim for qualifying, where a car shows all it has. The prototype: with both its engines. */
const TABLE: Record<string, Figures> = {
  stock: { hp: 745, kg: 1540, top: 340, to100: 3.1, to200: 8.3, stop: 104 },
  cup: { hp: 495, kg: 1275, top: 301, to100: 3.2, to200: 9.4, stop: 97 },
  gt: { hp: 590, kg: 1310, top: 302, to100: 2.9, to200: 8.3, stop: 92 },
  "formula-oval": { hp: 935, kg: 790, top: 381, to100: 2.7, to200: 5.1, stop: 79 },
  formula: { hp: 935, kg: 790, top: 346, to100: 2.6, to200: 4.9, stop: 68 },
  volt: { hp: 820, kg: 1036, top: 336, to100: 1.8, to200: 4.4, stop: 81 },
  proto: { hp: 1160, kg: 925, top: 368, to100: 1.9, to200: 3.8, stop: 58 },
  zenith: { hp: 1555, kg: 900, top: 416, to100: 1.5, to200: 2.7, stop: 56 },
  shadow: { hp: 660, kg: 1160, top: 305, to100: 2.8, to200: 7.7, stop: 101 },
};
export const figures = (id: string): Figures => TABLE[id]!;
/** One line of the page that shows the next series. `low`: less is better. `most`: a full bar. */
export type Gain = [name: string, before: number, now: number, unit: string, most: number, dp: number, low: boolean];
/** The circuit every series drives on: the fairest way to compare two cars. */
const lapOf = (stage: number): number => referenceLap("fernhallow-park", STAGES[stage]!.rounds.at(-1)!.car);
/** What the next car does better than the one before it, the things people ask about first in front, four at the most. What it does worse belongs in a sentence, not in a chart. */
export function gains(from: number): Gain[] {
  const old = STAGES[from]!.rounds.at(-1)!.car, car = STAGES[from + 1]!.rounds.at(-1)!.car, a = figures(old), b = figures(car), wheels = (id: string): number => (CARS[id]!.driveF > 0 || CARS[id]!.special === "hybrid" ? 4 : 2);
  const all: Gain[] = [["Lap of Fernhallow", lapOf(from), lapOf(from + 1), "s", 90, 1, true], ["Power", a.hp, b.hp, "hp", 1600, 0, false], ["Weight", a.kg, b.kg, "kg", 1600, 0, true], ["Top speed", a.top, b.top, "km/h", 430, 0, false], ["0 to 100 km/h", a.to100, b.to100, "s", 4, 1, true], ["0 to 200 km/h", a.to200, b.to200, "s", 11, 1, true], ["Driven wheels", wheels(old), wheels(car), "", 4, 0, false], ["From 200 to a stop", a.stop, b.stop, "m", 130, 0, true]];
  return all.filter(([, x, y, , , dp, low]) => (low ? y < x : y > x) && x.toFixed(dp) !== y.toFixed(dp)).slice(0, 4);
}

/** An endless flat road made from any circuit's data. */
const flatten = (t: Track): Track => ({ ...t, k: new Float64Array(t.n), bank: new Float64Array(t.n), grade: new Float64Array(t.n), px: Float64Array.from({ length: t.n }, (_, i) => i * t.ds), pz: new Float64Array(t.n), py: new Float64Array(t.n), tx: new Float64Array(t.n).fill(1), tz: new Float64Array(t.n), wallL: new Float64Array(t.n).fill(900), wallR: new Float64Array(t.n).fill(900), hw: new Float64Array(t.n).fill(800) });
export function measure(id: string, on: Track, mode: "race" | "quali" = "quali", boost = 1): Figures {
  const S = trimFor(id, mode), t = flatten(on), c = createVehicle(S), u = noControls(); c.powerMul = boost; place(c, t, 20, 0, 0); for (let i = 0; i < 480; i++) stepVehicle(c, t, u, FULL_ASSISTS);
  const both = S.special === "hybrid"; let to100 = 0, to200 = 0, top = 0, power = 0; u.throttle = 1; for (let i = 1; i < 90 / DT; i++) { c.extraF = both && c.vx > HYBRID.from ? pull(c.vx) : 0; if (c.p.x > t.length * 0.8) place(c, t, 20, 0, c.vx); stepVehicle(c, t, u, FULL_ASSISTS); if (!to100 && c.vx * 3.6 >= 100) to100 = i * DT; if (!to200 && c.vx * 3.6 >= 200) to200 = i * DT; top = Math.max(top, c.vx); power = Math.max(power, (c.power + c.extraF * c.vx) / 0.93); }
  c.extraF = 0;  place(c, t, 20, 0, 200 / 3.6); const x = c.p.x; u.throttle = 0; u.brake = 1; for (let i = 0; i < 12 / DT && c.vx > 0.3; i++) stepVehicle(c, t, u, FULL_ASSISTS);
  const one = (v: number): number => Math.round(v * 10) / 10; return { hp: Math.round(power / 735.5 / 5) * 5, kg: S.mass, top: Math.round(top * 3.6), to100: one(to100), to200: one(to200), stop: Math.round(c.p.x - x) };
}
