/** What a finger on glass means. Plain numbers in and out, so tests can check it. */
import type { SpecialKind } from "../../sim/cars.ts";
import { clamp, clamp01 } from "../../sim/math.ts";

/** A pedal is full from its middle up and gets lighter towards its lower end. */
export const press = (y: number, top: number, bottom: number): number => 0.2 + 0.8 * clamp01((bottom - y) / ((bottom - top) * 0.5));
/** Thumb steering: where the thumb came down is straight ahead. Past full lock the middle follows, so turning back works at once. */
export function slide(f: { x: number; x0: number }, reach: number): number { const d = f.x - f.x0; if (Math.abs(d) > reach) f.x0 = f.x - Math.sign(d) * reach; const v = clamp(d / reach, -1, 1); return Math.sign(v) * Math.abs(v) ** 1.35; }
/**
 * The button of the special power. One tap is enough: what works for as long as a button is held stays on by itself, so that the thumb can go back to steering, until you tap again, brake, or nothing is left.
 * Holding it down works as with any button: it ends when the finger goes. Only that way the GT's engine can be pushed past its limit.
 */
export class Latch {
  on = false; private finger = false; private since = 0; private stop = false;
  down(now: number): void { this.stop = this.on; this.since = now; this.on = this.finger = true; }
  up(now: number, kind: SpecialKind): void { this.finger = false; if (this.stop || now - this.since > 320 || !(kind === "redline" || kind === "override" || kind === "hybrid" || kind === "vortex")) this.on = false; }
  /** Once a frame. The fans of the last series hold the car in corners, so they stay on under braking. */
  step(x: { kind: SpecialKind; ready: boolean; charge: number }, brake: number): void { if (this.on && !this.finger && (!x.ready || (brake > 0.08 && x.kind !== "vortex") || (x.kind === "redline" && x.charge > 0.95))) this.on = false; }
  clear(): void { this.on = this.finger = false; }
}
