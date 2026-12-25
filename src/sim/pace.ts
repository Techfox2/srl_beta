/**
 * The safety car. A wreck on the road calls it out: it takes the lead, everybody closes up behind it, nobody
 * overtakes, and once the field is together it drives off and the race starts again at a gate on a straight.
 * It runs on rails along the racing line, so nothing can happen to it, and it is the same on both ends of a wire.
 */
import type { Line } from "./line.ts";
import { clamp, len3, lerp, loopDiff, mod, qFromForwardUp, smooth, v3 } from "./math.ts";
import type { PitStatus } from "./pit.ts";
import { at, locate, sample, type Track } from "./track.ts";
import type { Vehicle } from "./vehicle.ts";

/** Racing, called out, leading the field, on its way home. */
export const GREEN = 0, CALLED = 1, LEADING = 2, HOME = 3;
export interface Pace {
  phase: number;
  /** Where on the lap it is, m, and how fast, m/s. */ s: number; v: number;
  /** Seconds in this phase. */ t: number;
  /** Where the race starts again, m along the lap; below zero while nobody knows. */ gate: number;
  /** How often it has been out. */ calls: number;
  /** The accident that calls it: seconds until race control has seen enough, and where. Below zero: nothing. */ due: number; at: number;
  /** Race time of the last restart. */ since: number;
}
export const newPace = (): Pace => ({ phase: GREEN, s: 0, v: 0, t: 0, gate: -1, calls: 0, due: -1, at: 0, since: -99 });

/** What everybody may drive while it is out, and what it drives itself: a share of a fast lap, smaller where the lap is fast. */
export const fieldSpeed = (t: Track, L: Line, s: number): number => { const v = sample(t, L.v, s); return clamp(v * lerp(0.94, 0.78, smooth(20, 60, v)), 14, 62); };
export const ownSpeed = (t: Track, L: Line, s: number): number => { const v = Math.min(sample(t, L.v, s), sample(t, L.v, s + 30)); return clamp(v * lerp(0.88, 0.6, smooth(20, 60, v)), 13, 46); };
/** Distance from centre to centre that a car keeps to the one in front of it. */
const room = (v: number, len: number): number => len + 3.5 + v * 0.26;

/** Is this car part of the queue: on the road, running and not standing about? */
export const inFile = (c: Vehicle, pit: PitStatus, gone: boolean): boolean => !gone && pit.at === 0 && c.vx > 7;
/** The most car i may drive right now: the field's speed, or whatever keeps it behind the car ahead. On the way to the gate the `first` one holds the others back. */
export function capFor(p: Pace, i: number, first: number, t: Track, L: Line, cars: readonly Vehicle[], pit: readonly PitStatus[], gone: (i: number) => boolean): number {
  const c = cars[i]!, s = c.loc.s, len = c.spec.hz * 2; const free = i === first && p.phase === HOME ? ownSpeed(t, L, s) : fieldSpeed(t, L, s); let cap = free, near = 170;
  for (let j = 0; j < cars.length; j++) { if (j === i || !inFile(cars[j]!, pit[j]!, gone(j))) continue; const g = loopDiff(cars[j]!.loc.s, s, t.length); if (g > 0 && g < near) { near = g; const v = Math.max(0, cars[j]!.vx); cap = Math.min(free, Math.max(4, v + (g - room(v, len)) * 0.5)); } }
  if (p.phase === CALLED || p.phase === LEADING) { const g = loopDiff(p.s, s, t.length); if (g > -4 && g < Math.min(near, 400)) cap = Math.min(cap, Math.max(4, p.v + (g - room(p.v, len) - 6) * 0.42)); }
  return cap;
}
/** Runs the car itself for one tick. `ahead` is how far it leads the first car of the race, m. */
export function drivePace(p: Pace, t: Track, L: Line, ahead: number, dt: number): void {
  p.t += dt; let want = ownSpeed(t, L, p.s); if (p.phase === HOME) want = sample(t, L.v, p.s) * 0.97; else if (ahead > 90) want *= clamp(1.25 - ahead / 360, 0.55, 1);
  p.v += clamp(want - p.v, -7.5 * dt, (p.phase === HOME ? 5.5 : 3.4) * dt); p.s = mod(p.s + p.v * dt, t.length);
}
/** The next place where the road runs straight for a while, or the straightest there is within reach; the start line if that is near. */
export function findGate(t: Track, from: number): number {
  if (mod(-from, t.length) < 600) return 0; const w = Math.round(150 / t.ds), step = Math.max(1, Math.round(10 / t.ds)), i0 = Math.ceil(mod(from, t.length) / t.ds); let best = 0, least = Infinity;
  for (let j = 0; j * t.ds < 900; j += step) { let k = 0; for (let q = 0; q < w; q++) k = Math.max(k, Math.abs(t.k[(i0 + j + q) % t.n]!)); if (k < 0.003) return mod((i0 + j) * t.ds, t.length); if (k < least) { least = k; best = j; } }
  return mod((i0 + best) * t.ds, t.length);
}
const A = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, N = v3(), F = v3();
/** Puts the car on its rail: place, heading and speed, all from how far it has come. */
export function rail(c: Vehicle, t: Track, L: Line, p: Pace): void {
  const s = p.s, slope = (sample(t, L.d, s + 5) - sample(t, L.d, s - 5)) / 10, S = c.spec; at(t, s, sample(t, L.d, s), A); c.loc.i = Math.floor(mod(s, t.length) / t.ds) % t.n; locate(t, A.x, A.z, c.loc); N.x = c.loc.nx; N.y = c.loc.ny; N.z = c.loc.nz;
  const fx = A.tx - A.tz * slope, fz = A.tz + A.tx * slope, dot = fx * N.x + fz * N.z; F.x = fx - N.x * dot; F.y = -N.y * dot; F.z = fz - N.z * dot; const l = 1 / len3(F.x, F.y, F.z); F.x *= l; F.y *= l; F.z *= l; qFromForwardUp(F, N, c.q);
  c.p.x = A.x + N.x * S.cg; c.p.y = A.y + N.y * S.cg; c.p.z = A.z + N.z * S.cg; c.v.x = F.x * p.v; c.v.y = F.y * p.v; c.v.z = F.z * p.v; c.w.x = c.w.y = c.w.z = 0; c.speed = c.vx = p.v; c.vy = 0; c.steer = clamp((-Math.atan((S.a + S.b) * sample(t, L.k, s)) * 1.25) / S.steerMax, -1, 1); c.wreck = c.roof = false;
}
