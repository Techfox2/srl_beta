/**
 * Online driving without waiting for the server. The client runs the same physics a little ahead of the
 * server, sends its inputs, and whenever the true state arrives, rewinds to it and drives forward again
 * with the inputs it remembers. Being wrong shows up only as a small, smoothed correction.
 * Rewinding costs as much as everything else together, and it comes twenty times a second. So only our own car and whoever drives close to it go back every time. The others take turns, and until then they simply drive on.
 * In a licence test the server waits for the one driver (`RaceStart.waits`). Then the clock on this side leads: nothing is skipped, hurried or put back, however long the line is silent.
 */
import { len2 } from "./math.ts";
import { applySnapshot, encodeInputs, GROUP, groupOf, quantize, readMargin, snapshotTick } from "./net.ts";
import type { Race } from "./race.ts";
import type { Controls, Vehicle } from "./vehicle.ts";

const RATE = 240, WANT = 14;
/** So long a car drives on without a word from the server, s. Alone on the road nobody can be somewhere else than expected. */
const BLIND = 1.2, ALONE = 5;
/** Whoever is closer than this can touch us before the next rewind, m. Everybody else is put right every so many snapshots. */ const CLOSE = 25, TURNS = 4;
export interface Hooks { /** Before the rewind. */ before?: () => void; /** After driving forward again. */ after?: () => void; /** One new tick, with everything it caused. */ tick?: () => void }
export class Predictor {
  readonly race: Race; readonly me: number; private hist = new Map<number, Controls>(); private snap: Uint8Array | null = null; private cur = 0; private offset = -Infinity; private lead = 30; private sent = -1; started = false; margin = WANT; corrections = 0; /** Largest correction of our own car in the last rewind, m. */ slip = 0; lost = 0; /** The server waits for our inputs. */ private readonly waits: boolean; private back = false; private readonly patience: number; /** Since when the driver has the menu open, s. */ private halted: number | null = null; /** Input groups in one message: two halve the messages, for a host that counts them. */ pace = 1;
  constructor(race: Race, me: number, waits = false) { this.race = race; this.me = me; this.waits = waits; this.patience = waits && race.cars.length === 1 ? ALONE : BLIND; this.rest = new Uint8Array(race.cars.length); race.remote = true; race.ai.fill(null); }
  /** A snapshot arrived. `now` in seconds, any steady clock. */
  receive(b: Uint8Array, now: number): void {
    const t = snapshotTick(b); if (this.snap && t <= snapshotTick(this.snap)) return; this.snap = b; if (this.halted !== null) return; this.lost = 0; const o = t - now * RATE; if (!this.started) { this.offset = o; } else this.offset = o > this.offset ? this.offset + (o - this.offset) * 0.3 : this.offset + (o - this.offset) * 0.02;
    const early = readMargin(b), m = early - (this.pace - 1) * GROUP; if (early > -20000) { this.margin = m; if (m < 2) this.lead += Math.min(12, 6 - m); else this.lead += (WANT - m) * 0.04; this.lead = Math.min(110, Math.max(8, this.lead)); }
  }
  /** The menu is open, and the race stands still on both sides (`RaceStart.alone`): no more frames until `resume`. */ pause(now: number): void { this.halted ??= now; }
  /** The clocks went on in the meantime, so what was slept through is taken off again. */ resume(now: number): void { if (this.halted === null) return; this.offset -= (now - this.halted) * RATE; this.halted = null; this.lost = 0; }
  /** There is a new line. Whatever the server did not get goes out again, as soon as it has said where it is. */ again(): void { this.back = true; }
  /** The line has been silent for so long that the car stands still until the server is back. */ get stuck(): boolean { return this.started && this.lost > this.patience; }
  /** How far the picture is past the last whole tick, s. */ get ahead(): number { return this.started ? Math.max(0, Math.min(1, this.cur - this.race.tick)) / RATE : 0; }
  private readonly rest: Uint8Array;
  /** Who stays out of this rewind, or null if all of them go back. */
  private resting(ticks: number): Uint8Array | null {
    const r = this.race, c = r.cars[this.me], R = this.rest; if (!c || ticks < 1 || ticks > 120) return null; let any = false;
    r.cars.forEach((o, i) => { const x = o.p.x - c.p.x, z = o.p.z - c.p.z, on = i !== this.me && (i + this.corrections) % TURNS !== 0 && x * x + z * z > CLOSE * CLOSE; R[i] = on ? 1 : 0; any ||= on; }); return any ? R : null;
  }
  private step(): void { const r = this.race, u = this.hist.get(groupOf(r.tick)); if (this.me >= 0 && u) r.ctl[this.me] = { ...u }; const n = r.events.length; r.step(); r.events.length = n; }
  /** Moves the race to the present. Returns inputs to send. */
  frame(now: number, dt: number, input: Controls, h: Hooks = {}): Uint8Array<ArrayBuffer> | null {
    const r = this.race; if (!this.snap && !this.started) return null; const want = now * RATE + this.offset + this.lead; if (!this.started) { this.started = true; applySnapshot(r, this.snap!); this.snap = null; this.cur = this.waits ? r.tick : Math.max(r.tick, want); this.sent = groupOf(r.tick) - 1; }
    this.lost += dt; if (this.stuck) return null; const err = this.waits ? 0 : want - this.cur; this.cur += dt * RATE; if (Math.abs(err) > 72) this.cur = want; else this.cur += Math.max(-0.12, Math.min(0.12, err * 0.02)) * dt * RATE;
    const goal = Math.floor(this.cur); if (this.snap) { const c: Vehicle | undefined = r.cars[Math.max(0, this.me)], x = c?.p.x ?? 0, z = c?.p.z ?? 0, was = r.tick; h.before?.(); const t = snapshotTick(this.snap); r.rest = this.resting(was - t); applySnapshot(r, this.snap, r.rest); this.snap = null; if (this.back) { this.back = false; this.sent = groupOf(t) - 1; } for (const g of this.hist.keys()) if (g < groupOf(t) - 1) this.hist.delete(g); while (r.tick < was) this.step(); r.rest = null; if (c) this.slip = r.tick === was ? len2(c.p.x - x, c.p.z - z) : 0; this.corrections++; h.after?.(); }
    if (goal - r.tick > 96) { this.jump(goal - 96); } while (r.tick < goal) { const g = groupOf(r.tick); if (!this.hist.has(g)) this.hist.set(g, quantize(input)); this.step(); h.tick?.(); }
    // Send groups the server cannot have yet.
    const newest = groupOf(r.tick - 1), first = this.waits ? this.sent + 1 : Math.max(this.sent + 1, newest - 60), /* One message carries 255 at most. */ last = Math.min(newest, first + 199), out: Controls[] = []; if (last - this.sent < this.pace) return null; for (let g = first; g <= last; g++) out.push(this.hist.get(g) ?? quantize(input)); if (!out.length || this.me < 0) return null; this.sent = last; return encodeInputs(first, out);
  }
  private jump(to: number): void { this.race.tick = to; this.race.time = to / RATE; }
}
