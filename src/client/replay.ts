/** Remembers a session as poses, and picks the moments worth watching again. */
import * as THREE from "three";
import type { Race, RaceEvent } from "../sim/race.ts";
import { newPose, type Pose } from "./gfx/fleet.ts";

const W = 13, RATE = 24; /** Pictures in one piece of memory. Thousands of small pieces would be a lot to go through whenever the browser tidies up. */ const PIECE = RATE * 60;
export interface Clip { from: number; to: number; car: number; title: string; score: number }
export interface Hit { t: number; car: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; dv: number }

export class Recorder {
  readonly n: number; private pieces: Float32Array[] = []; readonly times: number[] = []; private next = 0; readonly hits: Hit[] = []; readonly events: RaceEvent[] = [];
  constructor(cars: number) { this.n = cars; }
  get length(): number { return this.times.length ? this.times[this.times.length - 1]! - this.times[0]! : 0; }
  add(race: Race): void {
    if (race.time < this.next) return; this.next = race.time + 1 / RATE; if (this.times.length > RATE * 60 * 40) return;
    const k = this.times.length, q = k % PIECE; if (!q) this.pieces.push(new Float32Array(PIECE * this.n * W)); const f = this.pieces[(k - q) / PIECE]!, at = q * this.n * W; race.cars.forEach((c, i) => { f.set([c.p.x, c.p.y, c.p.z, c.q.x, c.q.y, c.q.z, c.q.w, c.steer, c.om[0]!, c.om[2]!, c.brake, c.speed, c.loc.s], at + i * W); }); this.times.push(race.time);
  }
  private frame(f: number, car: number): Float32Array { const o = ((f % PIECE) * this.n + car) * W; return this.pieces[Math.floor(f / PIECE)]!.subarray(o, o + W); }
  private find(t: number): [number, number] { let a = 0, b = this.times.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.times[m]! <= t) a = m; else b = m; } const u = (t - this.times[a]!) / Math.max(1e-6, this.times[b]! - this.times[a]!); return [a, Math.max(0, Math.min(1, u))]; }
  /** Fills a pose; returns [speed, distance along the lap]. */
  pose(t: number, i: number, o: Pose, dt: number): [number, number] {
    if (!this.times.length) return [0, 0]; const [a, u] = this.find(t), b = Math.min(a + 1, this.times.length - 1), A = this.frame(a, i), B = this.frame(b, i), k = 0;
    o.p.set(A[k]! + (B[k]! - A[k]!) * u, A[k + 1]! + (B[k + 1]! - A[k + 1]!) * u, A[k + 2]! + (B[k + 2]! - A[k + 2]!) * u); o.q.set(A[k + 3]!, A[k + 4]!, A[k + 5]!, A[k + 6]!).slerp(Q.set(B[k + 3]!, B[k + 4]!, B[k + 5]!, B[k + 6]!), u);
    o.steer = A[k + 7]! + (B[k + 7]! - A[k + 7]!) * u; for (let w = 0; w < 4; w++) { o.om[w] = A[k + (w < 2 ? 8 : 9)]!; o.spin[w] = (o.spin[w]! + o.om[w]! * dt) % 6.28318; } o.brake = A[k + 10]!; { /* Speed and yaw say what pulled at the driver. */ const h = Math.max(1e-3, this.times[b]! - this.times[a]!), still = a === b ? 0 : 1; o.ax = (still * (B[k + 11]! - A[k + 11]!)) / h; o.ay = (-still * 2 * (A[k + 6]! * B[k + 4]! - A[k + 4]! * B[k + 6]! + A[k + 3]! * B[k + 5]! - A[k + 5]! * B[k + 3]!) * A[k + 11]!) / h; } return [A[k + 11]!, A[k + 12]!];
  }
  /** The best moments, in order. me = the player's car. */
  highlights(me: number, names: string[], max = 5): Clip[] {
    const c: Clip[] = [], end = this.times[this.times.length - 1] ?? 0, start = this.times[0] ?? 0, add = (t: number, car: number, title: string, score: number, a = 3.2, b = 3) => c.push({ from: Math.max(start, t - a), to: Math.min(end, t + b), car, title, score });
    const nm = (i: number) => (i === me ? "you" : (names[i] ?? "").split(" ").at(-1)!); const go = this.events.find((e) => e.type === "go"); if (go) add(go.t + 1.5, me, "Lights out", 5, 2.2, 5);
    for (const e of this.events) {
      if (e.type === "pass") { if (e.car === me) add(e.t, me, `P${e.pos}. Past ${nm(e.other)}`, 6 + (e.pos <= 3 ? 3 : 0)); else if (e.pos <= 2) add(e.t, e.car, `${nm(e.car)} takes P${e.pos}`, 3); }
      else if (e.type === "hit" && e.dv > 4) add(e.t, e.car, e.car === me || e.other === me ? "Contact" : `${nm(e.car)} hits ${e.other < 0 ? "the wall" : nm(e.other)}`, 2 + e.dv * 0.45 + (e.car === me ? 2 : 0), 2, 3.4);
      else if (e.type === "lap" && e.car === me && e.best && e.lap > 1) add(e.t, me, "Your best lap", 5, 6, 1); else if (e.type === "finish" && (e.car === me || e.pos === 1)) add(e.t, e.car, e.car === me ? `Across the line, P${e.pos}` : `${nm(e.car)} wins`, e.car === me ? 9 : 4, 4, 3);
    }
    c.sort((a, b) => b.score - a.score); const out: Clip[] = []; for (const x of c) { if (out.length >= max) break; if (out.some((y) => x.from < y.to && y.from < x.to)) continue; if (x.to - x.from > 1.5) out.push(x); } return out.sort((a, b) => a.from - b.from);
  }
}
const Q = new THREE.Quaternion();
export const poses = (n: number): Pose[] => Array.from({ length: n }, newPose);
