/**
 * What is taught at the kart track: where each lesson begins, what counts as done, and what went wrong if it wasn't.
 * Only watching and judging. The words, the cones and the pictures belong to the client, see client/game/school.ts.
 */
import { type CarSpec, KART } from "./cars.ts";
import type { Line } from "./line.ts";
import { clamp, clamp01, loopDiff, mod } from "./math.ts";
import { sample, type Track } from "./track.ts";
import type { Assists, Controls, Vehicle } from "./vehicle.ts";

export type Task = "go" | "stop" | "steer" | "under" | "calm" | "limits" | "slide" | "line" | "laps";
/** part: half of it is done. The rest say why it has to be driven again. */
export type Word = "done" | "part" | "far" | "cone" | "tidy" | "wide" | "again" | "spun" | "dry" | "missed";
/** side: which side to pass it on, 1 right, -1 left, 0 it only marks a spot. */
export interface Cone { s: number; d: number; side: -1 | 0 | 1 }
export interface Lesson {
  id: Task; /** Where the kart is put: metres round the lap, metres to the right, metres per second. */ s: number; d: number; v: number;
  cones: Cone[]; /** A wet stretch, from and to. */ puddle?: [number, number]; /** The steering does what the hands say, without the game's help. */ raw?: boolean; /** Nothing keeps the tail in line. */ loose?: boolean;
}
/** Front wheels in here, please: from and to, metres round the lap. */
export const BOX = [97, 104] as const;
const pair = (s: number, w = 3): Cone[] => [{ s, d: -w, side: 0 }, { s, d: w, side: 0 }], KMH = 1 / 3.6;
export const LESSONS: readonly Lesson[] = [
  { id: "go", s: 2, d: 0, v: 0, cones: [] },
  { id: "stop", s: 6, d: 0, v: 0, cones: [...pair(BOX[0]), ...pair(BOX[1]), { s: 78, d: -4.1, side: 0 }] },
  { id: "steer", s: 2, d: 0, v: 0, cones: [34, 49, 64, 79, 94].map((s, i) => ({ s, d: 0, side: i % 2 ? -1 : 1 })) },
  { id: "under", s: 84, d: -2.4, v: 32 * KMH, cones: [{ s: 137, d: -4.1, side: 0 }], raw: true, loose: true },
  { id: "calm", s: 84, d: -2.4, v: 32 * KMH, cones: [{ s: 118, d: -4.1, side: 0 }, { s: 137, d: -4.1, side: 0 }] },
  { id: "limits", s: 474, d: 0, v: 0, cones: [] },
  { id: "slide", s: 584, d: -1.5, v: 34 * KMH, cones: [...pair(603, 5.2)], puddle: [604, 648], loose: true },
  { id: "line", s: 636, d: 0, v: 40 * KMH, cones: [] },
  { id: "laps", s: 636, d: 0, v: 40 * KMH, cones: [] },
];
/** What helps a beginner: enough to come back from the grass, not enough to hide what the kart does. */
export const aids = (L: Lesson): Assists => (L.loose ? { abs: 0, tc: 0, stability: 0, auto: true, pit: true } : { abs: 0.8, tc: 0.85, stability: 0.4, auto: true, pit: true });
export const LAPS = 3;
/** Turn in, touch, let it run: where the three cones of the last lesson stand, metres round the lap. */
export const GATES = [688, 726, 10] as const;
/** The same kart on a wet corner: the driven end gives up first. */
const WET: CarSpec = { ...KART, muF: KART.muF * 0.8, muR: KART.muR * 0.55 };
/** After this many tries a lesson counts as understood. */
export const PATIENCE = 3;

export class Pupil {
  readonly track: Track; readonly line: Line; /** Which lesson. */ at = 0; tries = 0; /** How far along, 0..1. */ part = 0; /** Halfway marks passed. */ stage = 0; over = false;
  /** How far over their limit the tyres are (1 is the limit), wheels on the grass, degrees the tail is out. */ front = 0; rear = 0; off = 0; slide = 0;
  /** Cones: 0 ahead, 1 passed on the right side, -1 hit, -2 passed on the wrong one. */ state: number[] = [];
  private run = 0; private last = 0; private hold = 0; private bad = 0; private since = 0; private top = 0;
  constructor(track: Track, line: Line) { this.track = track; this.line = line; }
  get lesson(): Lesson { return LESSONS[this.at]!; }
  /** Sideways position of a gate of the last lesson: on the fastest line. */
  gate(i: number): number { return sample(this.track, this.line.d, GATES[i]!); }
  /** Starts a lesson, again or for the first time. What was already shown stays shown. */
  begin(at: number, again = false): void { const keep = again && this.lesson.id === "limits" ? this.stage : 0; if (!again) this.tries = 0; this.at = at; this.part = this.run = this.hold = this.bad = this.since = this.top = 0; this.front = this.rear = this.slide = this.off = 0; this.stage = keep; this.over = false; this.last = this.lesson.s; this.state = this.lesson.id === "line" ? GATES.map(() => 0) : this.lesson.cones.map(() => 0); }
  /** Metres from the start of the lesson to a point of the lap. */
  private to(s: number): number { return mod(s - this.lesson.s, this.track.length); }
  private end(w: Word): Word { this.over = true; if (w === "done") this.part = 1; else if (++this.tries >= PATIENCE) return "done"; return w; }

  /** Once per physics step, after it. */
  step(c: Vehicle, dt: number): Word | null {
    const L = this.lesson, S = KART, s = c.loc.s, v = c.vx, k = Math.min(1, dt * 14); this.run += loopDiff(s, this.last, this.track.length); this.last = s; this.since += dt; this.top = Math.max(this.top, v);
    const slip = (a: number, b: number): number => Math.max(c.load[a]! > 40 ? Math.abs(c.sa[a]!) : 0, c.load[b]! > 40 ? Math.abs(c.sa[b]!) : 0) / S.peakA; this.front += (slip(0, 1) - this.front) * k; this.rear += (slip(2, 3) - this.rear) * k;
    this.off = c.surf.filter((x) => x === 2 || x === 3).length; this.slide = v > 3 ? (Math.atan2(c.vy, v) * 180) / Math.PI : 0;
    if (L.puddle) { const a = this.to(L.puddle[0]), b = this.to(L.puddle[1]); c.spec = this.run > a && this.run < b && !this.over ? WET : S; }
    if (this.over) return null; const R = this.run;
    switch (L.id) {
      case "go": this.part = clamp01(v / 11.2); return v > 11.2 && R > 25 ? this.end("done") : null;
      case "stop": {
        const a = this.to(BOX[0]), b = this.to(BOX[1]), nose = R + S.a; this.part = clamp01(R / a); if (nose > b + 13) return this.end("far"); if (Math.abs(v) > 0.35 || this.top < 7) { this.hold = 0; return null; }
        this.hold += dt; if (this.hold < 0.3) return null; return nose > b + 0.7 ? this.end("far") : nose > a - 0.4 ? this.end("done") : null;
      }
      case "steer": {
        L.cones.forEach((q, i) => { if (this.state[i]) return; const ahead = this.to(q.s) - R, side = c.loc.d - q.d; if (Math.abs(ahead) < S.hz + 0.15 && Math.abs(side) < S.hx + 0.1) { this.state[i] = -1; this.bad++; } else if (ahead < -S.hz) { this.state[i] = side * q.side > 0 ? 1 : -2; if (this.state[i] < 0) this.bad++; } });
        const seen = this.state.filter((x) => x).length, end = this.to(214); this.part = clamp01((seen / L.cones.length) * 0.7 + 0.3 * clamp01((R - this.to(100)) / (end - this.to(100)))); if (seen === L.cones.length && this.bad > 1) return this.end(this.state.includes(-1) ? "cone" : "missed"); return R > end ? this.end("done") : null;
      }
      case "under": {
        if (this.stage) { this.hold += dt; return this.hold > 1.3 ? this.end("done") : null; }
        if (this.front > 1.35 && Math.abs(c.steer) > 0.4 && v > 7) { this.hold += dt; this.part = clamp01(this.hold / 0.45); if (this.hold > 0.45) { this.stage = 1; this.hold = 0; return "part"; } } return R > this.to(196) ? this.end("tidy") : null;
      }
      case "calm": {
        const end = this.to(212); this.part = clamp01(R / end); if (this.off > 1) this.hold += dt; if (this.hold > 0.25) return this.end("wide"); return R > end ? this.end("done") : null;
      }
      case "limits": {
        const n = this.off, want = this.stage === 0 ? n > 0 : this.stage === 1 ? n > 3 : n === 0; this.hold = want ? this.hold + dt : 0; this.part = (this.stage + clamp01(this.hold / 0.4)) / 3; if (this.hold > (this.stage === 2 ? 0.7 : 0.3)) { this.hold = 0; if (++this.stage > 2) return this.end("done"); return "part"; } return R > this.to(606) ? this.end("again") : null;
      }
      case "slide": {
        const b = Math.abs(this.slide), turned = facing(c); if (turned > 95 || b > 65) return this.end("spun");
        if (!this.stage) { if (b > 7.5 && v > 5 && R > this.to(602)) { this.stage = 1; this.part = 0.5; this.hold = 0; return "part"; } return R > this.to(660) ? this.end("dry") : null; }
        this.hold = b < 4 && turned < 45 ? this.hold + dt : 0; this.part = 0.5 + 0.5 * clamp01(this.hold / 0.4); return this.hold > 0.4 ? this.end("done") : null;
      }
      case "line": {
        GATES.forEach((g, i) => { if (!this.state[i] && R > this.to(g)) this.state[i] = Math.abs(c.loc.d - this.gate(i)) < 1.6 ? 1 : -2; }); this.part = clamp01(R / this.to(40)); return R > this.to(40) ? this.end(this.state.filter((x) => x === 1).length > 1 ? "done" : "missed") : null;
      }
      default: return null; // the laps are counted by the race itself
    }
  }
}
/** Radians between where the car points and where the road goes, to the right. */
export function askew(c: Vehicle): number { const q = c.q, fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)); return Math.atan2(fz * c.loc.tx - fx * c.loc.tz, fx * c.loc.tx + fz * c.loc.tz); }
/** The same in degrees, whichever way. */
export const facing = (c: Vehicle): number => (Math.abs(askew(c)) * 180) / Math.PI;
/** Turns towards a sideways position some metres ahead. */
export function towards(t: Track, c: Vehicle, d: number, ahead = 7): number { return clamp(((d - c.loc.d) / ahead - askew(c) - sample(t, t.k, c.loc.s + ahead) * ahead * 0.62) * 1.7, -1, 1); }

/** The teacher's own hands: drives a lesson the way it is meant. Writes stick and pedals into `u`; the steering still goes through the game's help like anybody's. */
export function teach(p: Pupil, c: Vehicle, u: Controls): void {
  const t = p.track, L = p.line, id = p.lesson.id, s = c.loc.s, pace = (v: number): void => { u.throttle = c.vx < v ? 1 : 0; u.brake = c.vx > v + 1.5 ? 0.6 : 0; }; u.throttle = u.brake = u.steer = 0;
  if (id === "go") { u.throttle = 1; u.steer = towards(t, c, 0); }
  else if (id === "stop") { u.steer = towards(t, c, 0); const left = BOX[0] + 2.4 - s, stop = (c.vx * c.vx) / (2 * 6.4); u.throttle = left > stop + 2 && c.vx < 17 ? 1 : 0; u.brake = left < stop ? 0.8 : 0; if (c.vx < 1 && left > 1) { u.throttle = 0.4; u.brake = 0; } }
  else if (id === "steer" && p.state.includes(0)) { u.steer = towards(t, c, p.lesson.cones[p.state.indexOf(0)]!.side * 1.9, 9); pace(9); }
  else if (id === "under") { u.throttle = 1; u.steer = s > 134 && s < 240 ? 1 : towards(t, c, -2.4); }
  else if (id === "limits") { const w = t.hw[c.loc.i]!; u.steer = towards(t, c, p.stage === 0 ? w + 1.3 : p.stage === 1 ? w + 2.9 : 0, 8); pace(8); }
  else if (id === "slide") { u.steer = towards(t, c, 1); u.throttle = p.stage ? 0 : 1; }
  else {
    // The fastest line with something in hand, and brakes in time for what comes.
    let v = id === "steer" ? 11 : 16; for (let q = 0; q < 40; q += 4) v = Math.min(v, Math.sqrt((sample(t, L.v, s + q) * 0.84) ** 2 + 2 * 4 * q)); u.steer = towards(t, c, sample(t, L.d, s + 7)); pace(v);
  }
}
