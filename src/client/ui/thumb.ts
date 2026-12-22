/** What a finger on glass means. Plain numbers in and out, so tests can check it. */
import { clamp, clamp01 } from "../../sim/math.ts";

/** A pedal is full from its middle up and gets lighter towards its lower end. */
export const press = (y: number, top: number, bottom: number): number => 0.2 + 0.8 * clamp01((bottom - y) / ((bottom - top) * 0.5));
/** Thumb steering: where the thumb came down is straight ahead. Past full lock the middle follows, so turning back works at once. */
export function slide(f: { x: number; x0: number }, reach: number): number { const d = f.x - f.x0; if (Math.abs(d) > reach) f.x0 = f.x - Math.sign(d) * reach; const v = clamp(d / reach, -1, 1); return Math.sign(v) * Math.abs(v) ** 1.35; }
