/** The numbers people quote about a car. They are driven, not claimed: the same physics as in a race, a flat straight, full throttle. `npm run figures` measures them again, and a test keeps the table in step. */
import { trimFor } from "./cars.ts";
import type { Track } from "./track.ts";
import { createVehicle, DT, FULL_ASSISTS, noControls, place, stepVehicle } from "./vehicle.ts";

export interface Figures { /** The most the engine or the motors give, horsepower. */ hp: number; kg: number; /** km/h. */ top: number; /** Seconds from standstill. */ to100: number; to200: number; /** Metres from 200 km/h to a stop. */ stop: number }
/** Measured in the trim for qualifying, where a car shows all it has. */
const TABLE: Record<string, Figures> = {
  stock: { hp: 745, kg: 1540, top: 340, to100: 3, to200: 8.1, stop: 101 },
  cup: { hp: 495, kg: 1275, top: 301, to100: 3.2, to200: 9.3, stop: 92 },
  gt: { hp: 590, kg: 1310, top: 302, to100: 2.8, to200: 8.1, stop: 87 },
  "formula-oval": { hp: 935, kg: 790, top: 381, to100: 2.7, to200: 5, stop: 75 },
  formula: { hp: 935, kg: 790, top: 346, to100: 2.5, to200: 4.8, stop: 65 },
  volt: { hp: 820, kg: 1036, top: 336, to100: 1.7, to200: 4.4, stop: 78 },
  proto: { hp: 635, kg: 1060, top: 320, to100: 2.7, to200: 6.5, stop: 75 },
};
export const figures = (id: string): Figures => TABLE[id]!;

/** An endless flat road made from any circuit's data. */
const flatten = (t: Track): Track => ({ ...t, k: new Float64Array(t.n), bank: new Float64Array(t.n), grade: new Float64Array(t.n), px: Float64Array.from({ length: t.n }, (_, i) => i * t.ds), pz: new Float64Array(t.n), py: new Float64Array(t.n), tx: new Float64Array(t.n).fill(1), tz: new Float64Array(t.n), wallL: new Float64Array(t.n).fill(900), wallR: new Float64Array(t.n).fill(900), hw: new Float64Array(t.n).fill(800) });
export function measure(id: string, on: Track, mode: "race" | "quali" = "quali", boost = 1): Figures {
  const S = trimFor(id, mode), t = flatten(on), c = createVehicle(S), u = noControls(); c.powerMul = boost; place(c, t, 20, 0, 0); for (let i = 0; i < 480; i++) stepVehicle(c, t, u, FULL_ASSISTS);
  let to100 = 0, to200 = 0, top = 0, power = 0; u.throttle = 1; for (let i = 1; i < 90 / DT; i++) { if (c.p.x > t.length * 0.8) place(c, t, 20, 0, c.vx); stepVehicle(c, t, u, FULL_ASSISTS); if (!to100 && c.vx * 3.6 >= 100) to100 = i * DT; if (!to200 && c.vx * 3.6 >= 200) to200 = i * DT; top = Math.max(top, c.vx); power = Math.max(power, c.power / 0.93); }
  place(c, t, 20, 0, 200 / 3.6); const x = c.p.x; u.throttle = 0; u.brake = 1; for (let i = 0; i < 12 / DT && c.vx > 0.3; i++) stepVehicle(c, t, u, FULL_ASSISTS);
  const one = (v: number): number => Math.round(v * 10) / 10; return { hp: Math.round(power / 735.5 / 5) * 5, kg: S.mass, top: Math.round(top * 3.6), to100: one(to100), to200: one(to200), stop: Math.round(c.p.x - x) };
}
