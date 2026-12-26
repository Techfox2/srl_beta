/** How hot the skin of a tyre gets from sliding, and what that looks like. A tyre that only works hard doesn't smoke. One that slides does, but not in the first moment: the rubber has to get hot first. */
import { clamp01 } from "../sim/math.ts";
import type { Vehicle } from "../sim/vehicle.ts";

/** Seconds until most of the heat is gone again. */ const COOL = 0.65;
export class Rubber {
  private readonly heat: Float32Array;
  constructor(cars: number) { this.heat = new Float32Array(cars * 4); }
  /** One wheel for one picture. Gives how much it smokes, 0 to 1. `dry`: it runs on dry tarmac. */
  step(i: number, w: number, c: Vehicle, dry: boolean, dt: number): number {
    const k = i * 4 + w, S = c.spec, r = w < 2 ? S.rf : S.rr, keep = Math.exp(-dt / COOL); if (!dry || c.load[w]! < 60) { this.heat[k]! *= keep * keep; return 0; }
    // Work done by sliding, in units of forty kilowatts. Up to the best slip and a little beyond, a tyre grips, and that heat goes into the whole of it.
    const slide = Math.hypot(c.om[w]! * r - c.speed * Math.cos(c.sa[w]!), c.speed * Math.sin(c.sa[w]!)), work = (c.load[w]! * slide * clamp01((c.slip[w]! - 1.25) / 1.5)) / 40000; this.heat[k] = Math.min(3, this.heat[k]! * keep + work * (1 - keep)); return clamp01((this.heat[k]! - 0.62) / 1.9);
  }
}
