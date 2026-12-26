/** Turns what a person does with keys, sticks and thumbs into rack and pedal positions. No browser code, so tools and tests can drive with it too. */
import { approach, clamp, clamp01 } from "../sim/math.ts";
import { assistedRack, type Vehicle } from "../sim/vehicle.ts";

export type Grip = "keys" | "stick" | "thumb" | "tilt";
/** Degrees from lock to lock in the cars. */
export const LOCK = 540;
/** A real wheel turns the car's own wheel by the same angle, and the rack ends where the car's does. One that turns less than that uses all it has. `range`: how far it turns from lock to lock, in degrees. */
export const wheelRack = (dir: number, range: number): number => clamp(dir * Math.max(1, range / LOCK), -1, 1);
/** A small push on a key or a stick asks for the same share of the grip in every car. Where the air presses a car down with several times its weight, that share throws it across the road, so there the middle is calmer. */
export function calmed(v: Vehicle, dir: number, help: number): number { const S = v.spec; if (!S.calm || help <= 0) return dir; const most = S.muF * (1 + (0.6 * (S.clF + S.clR) * v.speed * v.speed) / (S.mass * 9.81)), near = 1 - (1 - Math.min(1, S.calm / most)) * Math.min(1, help); return dir * (near + (1 - near) * dir * dir); }
export class Hands {
  steer = 0; thr = 0; brk = 0;
  /** `dir` -1..1 left to right, pedals 0..1, `help` the driver's setting, below 0 for none at all. Returns the rack position. */
  move(v: Vehicle, kind: Grip, dir: number, t: number, b: number, help: number, dt: number): number {
    if (kind === "keys") {
      // The first press bites at once, holding it brings the rest, letting go straightens. The faster the car, the more of the lock comes from holding, so a tap on a straight stays a nudge.
      // A kart turns on its heel, so there a tap gives less and holding takes longer.
      const q = clamp01(v.speed / 75), kart = v.spec.id === "kart", bite = (1 - 0.62 * q) * (kart ? 0.42 : 1), on = Math.sign(dir) === Math.sign(this.steer) || this.steer === 0; this.steer = approach(this.steer, dir, dt * (dir === 0 ? 14 : !on ? 22 : Math.abs(this.steer) < bite ? 16 : (9 - 5.4 * q) * (kart ? 0.24 : 1)));
      this.thr = approach(this.thr, t, dt * (t > this.thr ? 7 : 14)); this.brk = approach(this.brk, b, dt * (b > this.brk ? 6 : 16)); return assistedRack(v, calmed(v, this.steer, help), Math.max(0, help));
    }
    if (kind === "thumb" || kind === "tilt") {
      // A thumb lands on the pedal all at once. The foot it stands for would take a moment. A turned phone is slow by itself, so nothing is added to it.
      this.steer += (dir - this.steer) * Math.min(1, dt * (kind === "tilt" ? 32 : 18)); this.thr = approach(this.thr, t, dt * (t > this.thr ? 8 : 14)); this.brk = approach(this.brk, b, dt * (b > this.brk ? 7 : 16)); return assistedRack(v, calmed(v, this.steer, help), Math.max(0, help));
    }
    this.steer += (dir - this.steer) * Math.min(1, dt * 24); this.thr = t; this.brk = b; return assistedRack(v, calmed(v, this.steer, help), help);
  }
  rest(): void { this.steer = this.thr = this.brk = 0; }
}
