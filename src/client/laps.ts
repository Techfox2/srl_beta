/** Your best lap on a circuit, place by place, and what is still left in it. No drawing, so that the tests can drive. */
import { newAi } from "../sim/ai.ts";
import { getLine } from "../sim/catalog.ts";
import { clamp, mod } from "../sim/math.ts";
import { Race } from "../sim/race.ts";
import type { Track } from "../sim/track.ts";

export const SPOTS = 120, /** Laps kept for one driver; the one that has not been beaten for longest goes first. */ MOST = 48;
/** t: the time. v: km/h at each place. p: one letter for each place, gas as 0-9 or brakes as a-j. */
export interface Lap { t: number; v: number[]; p: string }
export const lapKey = (track: string, car: string, wet = false): string => `${track}/${car}${wet ? "/wet" : ""}`;
export const braking = (l: Lap, i: number): boolean => l.p.charCodeAt(i) > 96;

/** Listens while somebody drives, one lap at a time. */
export class LapLog {
  private v = new Float64Array(SPOTS); private g = new Float64Array(SPOTS); private n = new Uint16Array(SPOTS); private readonly len: number;
  constructor(length: number) { this.len = length; }
  add(s: number, speed: number, gas: number, brake: number): void { const i = Math.min(SPOTS - 1, Math.floor((mod(s, this.len) / this.len) * SPOTS)); this.v[i]! += speed * 3.6; this.g[i]! += brake > 0.05 ? -brake : gas; this.n[i]!++; }
  /** The lap that has just ended, or null if too much of it is missing. The next one starts with this. */
  end(time: number): Lap | null {
    const v: number[] = [], p: string[] = []; let gaps = 0, was = NaN, pedal = "0"; const first = this.n.findIndex((k) => k > 0);
    for (let i = 0; i < SPOTS; i++) { const k = this.n[i]!; if (k) { was = Math.round(this.v[i]! / k); const g = this.g[i]! / k; pedal = g < -0.03 ? String.fromCharCode(97 + Math.round(clamp(-g, 0, 1) * 9)) : String(Math.round(clamp(g, 0, 1) * 9)); } else gaps++; v.push(k || i > first ? was : Math.round(this.v[Math.max(0, first)]! / Math.max(1, this.n[Math.max(0, first)]!))); p.push(pedal); }
    this.v.fill(0); this.g.fill(0); this.n.fill(0); return gaps > SPOTS * 0.08 || !(time > 5) ? null : { t: time, v, p: p.join("") };
  }
}
/** Writes a lap down if it is your best there. */
export function book(all: Record<string, Lap>, key: string, l: Lap): boolean { const old = all[key]; if (old && old.t <= l.t) return false; delete all[key]; all[key] = l; const k = Object.keys(all); if (k.length > MOST) delete all[k[0]!]; return true; }

/** What a driver's statistics know about laps. */
interface Book { bests: Record<string, number>; laps: Record<string, Lap> }
/** The best lap on a circuit in a car, 0 if there is none, and how it went if that is still known. Rain has a list of its own. */
export function record({ bests, laps }: Book, track: string, car: string, wet = false): { best: number; lap?: Lap } {
  const lap = laps[lapKey(track, car, wet)], old = bests[`${track}/${car}`]; /* The older list knows no rain. A time that stands there and here as a wet one was driven in the rain. */ const best = Math.min(lap?.t ?? Infinity, old && !wet && old !== laps[lapKey(track, car, true)]?.t ? old : Infinity);
  return { best: best < Infinity ? best : 0, ...(lap ? { lap } : {}) };
}
/** A circuit that was rebuilt is another one. What somebody drove on the old one counts for nothing there. */
export function forget(b: Book, track: string): void { for (const list of [b.bests, b.laps]) for (const k of Object.keys(list)) if (k.startsWith(`${track}/`)) delete list[k]; }
/** When a lap came past each place, s, with one entry for every so many metres: what the display compares you with. */
export function passing(l: Lap, length: number, every: number): Float32Array {
  const n = l.v.length, per = length / n, at = [0]; for (const v of l.v) at.push(at.at(-1)! + per / Math.max(8, v)); const k = l.t / at[n]!;
  return Float32Array.from({ length: Math.ceil(length / every) + 2 }, (_, i) => { const x = Math.min(n, (i * every) / per), j = Math.min(n - 1, Math.floor(x)); return (at[j]! + (at[j + 1]! - at[j]!) * (x - j)) * k; });
}

/** Somebody who makes no mistakes drives the same car, to have something to compare with. Works in slices, so that the picture keeps moving. */
export class Example {
  best: Lap | null = null; /** 0..1 */ done = 0; private readonly race: Race; private readonly log: LapLog; private at = 0; private laps = 0;
  constructor(t: Track, car: string, wet = false) { this.race = new Race(t, { car, laps: 9, seed: 1, mode: "practice", damage: 0, wet, rolling: false, steward: false }, [{ id: "ref", name: "", num: 0, look: 0 }], getLine(t, car, wet, "practice")); this.race.ai[0] = newAi(1, 0.5, 0.5, 1); this.log = new LapLog(t.length); }
  /** True once the lap is there. */
  step(n: number): boolean {
    const r = this.race, c = r.cars[0]!; for (; n > 0 && this.laps < 3; n--) { r.step(); this.log.add(c.loc.s, c.speed, c.throttle, c.brake); while (this.at < r.events.length) { const e = r.events[this.at++]!; if (e.type !== "lap") continue; const l = this.log.end(e.time); this.laps++; if (l && (!this.best || l.t < this.best.t)) this.best = l; } if (r.elapsed > 2400) this.laps = 3; }
    this.done = clamp((r.st[0]!.prog + r.track.length * 0.1) / (r.track.length * 3), 0, 1); return this.laps >= 3;
  }
}

export type Fault = "early" | "slow" | "late" | "hot" | "bits" | "good";
/** One bend: where, how much you lose there, and what the biggest part of it is. `by` belongs to the fault: metres, or km/h. */
export interface Bend { n: number; from: number; to: number; apex: number; loss: number; fault: Fault; by: number; /** Slowest you get there, and slowest it can be. */ mine: number; best: number }
/** Sets your lap against the other one. `lost` are the seconds left at each place. The road is shorter on the inside, so each lap is stretched to the time it really took. */
export function compare(lap: Lap, ref: Lap, length: number): { lost: number[]; total: number; bends: Bend[] } {
  const per = length / SPOTS, spent = (l: Lap): number[] => { const s = l.v.map((v) => 1 / Math.max(8, v)), k = l.t / s.reduce((a, b) => a + b, 0); return s.map((x) => x * k); }, a0 = spent(lap), b0 = spent(ref), lost = a0.map((x, i) => x - b0[i]!), at = (i: number): number => ref.v[mod(i, SPOTS)]!, me = (i: number): number => lap.v[mod(i, SPOTS)]!;
  // A bend is a place where the good lap is slow; it reaches from the fastest place before it to the fastest place after it.
  const top = Math.max(...ref.v), low: number[] = []; for (let i = 0; i < SPOTS; i++) { let ok = true, up = 0, down = 0; for (let k = 1; k <= 3; k++) if (at(i + k) < at(i) || at(i - k) <= at(i)) ok = false; if (!ok) continue; for (let k = 1; k < SPOTS / 2 && at(i + k) >= at(i); k++) up = Math.max(up, at(i + k) - at(i)); for (let k = 1; k < SPOTS / 2 && at(i - k) >= at(i); k++) down = Math.max(down, at(i - k) - at(i)); if (Math.min(up, down) > top * 0.035) low.push(i); }
  const bends = low.map((a, k): Bend => {
    const alone = low.length < 2, back = alone ? SPOTS / 2 : mod(a - low[mod(k - 1, low.length)]!, SPOTS), on = alone ? SPOTS / 2 : mod(low[(k + 1) % low.length]! - a, SPOTS); let from = 0, to = 0; for (let i = 1; i < back; i++) if (at(a - i) > at(a - from)) from = i; for (let i = 1; i < on; i++) if (at(a + i) > at(a + to)) to = i;
    let loss = 0, before = 0, after = 0, mine = Infinity; for (let i = -from; i <= to; i++) { const d = lost[mod(a + i, SPOTS)]!; loss += d; if (i < 0) before += d; if (i > 0) after += d; mine = Math.min(mine, me(a + i)); }
    // Where the speed first falls clearly below the top: there somebody has gone to the brakes.
    const lift = (v: (i: number) => number): number => { let m = 0; for (let i = -Math.min(from + 4, back - 1); i <= 0; i++) { m = Math.max(m, v(a + i)); const now = v(a + i), was = v(a + i - 1), low = m * 0.96; if (now < low && i > -from - 3) return i - (low - now) / Math.max(1, was - now); } return 0; }, early = (lift(at) - lift(me)) * per, slow = at(a) - mine;
    const fault: Fault = loss < -0.015 ? "good" : loss < 0.035 ? "bits" : early > 7 && before > after * 0.6 ? "early" : slow < -5 && after > 0 ? "hot" : slow > 6 ? "slow" : after > before ? "late" : "bits"; return { n: k + 1, from: mod(a - from, SPOTS), to: mod(a + to, SPOTS), apex: a, loss, fault, by: fault === "early" ? Math.max(5, Math.round(early / 5) * 5) : Math.round(Math.abs(slow)), mine: Math.round(mine), best: at(a) };
  });
  return { lost, total: lap.t - ref.t, bends };
}
