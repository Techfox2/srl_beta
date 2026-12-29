/** One race on the server: takes inputs, runs the physics in real time, tells everyone what is true, and judges it at the end. */
import { randomUUID } from "node:crypto";
import { newAi } from "../src/sim/ai.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { pointsFor } from "../src/sim/career.ts";
import { COUNTS, Examiner, raceOf, testOf } from "../src/sim/licence.ts";
import { decodeInputs, encodeSnapshot, GROUP, groupOf, SNAP, stampMargin, START_DELAY, type LobbyState, type Paint, type RaceStart, type ResultRow, type ServerMsg } from "../src/sim/net.ts";
import { Race, type Entrant, type RaceEvent } from "../src/sim/race.ts";
import { DT, noControls, type Assists, type Controls } from "../src/sim/vehicle.ts";
import { rollingStart, type TimeOfDay, type TrackSpec } from "../src/sim/track.ts";

export interface Seat { id: string; name: string; num: number; paint: Paint; assists: Assists; send: (m: ServerMsg | Uint8Array) => void; alive: () => boolean }
export interface RoomSetup { kind: LobbyState["kind"]; track: TrackSpec | string; car: string; laps: number; wet: boolean; time?: TimeOfDay; damage: number; contact: boolean; stops: number; safetyCar: boolean; seats: Seat[]; bots: Entrant[]; watchers: Seat[]; round: number; rounds: number; /** A licence test, for the one who sits in the first seat. */ exam?: string; done: (r: Outcome) => void }
export interface Outcome { id: string; rows: ResultRow[]; drives: Map<string, { metres: number; warnings: number; penalties: number; dq: boolean; ramming: boolean; quit: boolean; out: boolean; seconds: number }>; /** at-fault contacts: offender -> victim -> hits */ blame: Map<string, Map<string, number>>; exam?: Examiner }
/** A licence test waits for its driver: at most so long without any input, and so far behind the clock altogether, s. AHEAD: so many groups of inputs may come at once after a silence. */
const SILENCE = 30, BEHIND = 60, AHEAD = 900;
/** Whoever is alone in a race may open the menu, and the world stands still. So long at most, s: the server carries only so many cars. */
const REST = 900;
export class Room {
  readonly id = randomUUID(); readonly race: Race; readonly s: RoomSetup; private seats: (Seat | null)[]; private inputs: Map<number, Controls>[] = []; private margin: number[] = []; private loaded = new Set<string>(); private readonly wish = new Map<number, number>(); private born = performance.now(); private epoch = 0; private evAt = 0; private readonly racers: RaceStart["racers"]; private warn: number[]; private pen: number[]; private ram = new Set<number>(); private left = new Set<string>(); /** Those who left on purpose. */ private done = new Set<string>(); private blame: Outcome["blame"] = new Map(); private lag = 0; over = false; private heard: number[] = []; private still: number[] = []; private asleep = new Set<number>(); private readonly pub: Pick<RaceStart, "type" | "id" | "kind" | "track" | "car" | "laps" | "wet" | "damage" | "contact" | "stops" | "safetyCar" | "round" | "rounds" | "exam" | "alone">; stepMs = 0; /** Watches a licence test. */ private readonly examiner: Examiner | null; private endAt = 0; /** The time of the last heartbeat, of the last inputs and of the last state that was sent, ms. */ private now = 0; private heardAt = 0; private sentAt = -1e9; /** Since when the driver of a licence test has no line at all. */ private away: number | null = null; /** On the new line the driver has not yet begun again where this race stands. What they send until then would leave a hole. */ private hole = false; /** Since when the driver has the menu open. */ private halt: number | null = null;
  constructor(s: RoomSetup) {
    this.s = s; const t = getTrack(s.track), T = s.exam ? testOf(s.exam) : undefined, E = T ? raceOf(T, s.seats[0]!, START_DELAY) : null, entrants: Entrant[] = E ? E.entrants : [...s.seats.map((q) => ({ id: q.id, name: q.name, num: q.num, look: 0 })), ...s.bots]; this.seats = entrants.map((_, i) => s.seats[i] ?? null);
    this.race = new Race(t, E ? E.cfg : { car: s.car, laps: s.laps, seed: Math.floor(Math.random() * 2 ** 31), mode: "race", damage: s.damage, wet: s.wet, rolling: rollingStart(t), steward: true, noContact: !s.contact, stops: s.stops, safety: s.safetyCar }, entrants, getLine(t, s.car, s.wet, E?.cfg.mode)); this.examiner = T ? new Examiner(T, this.race, 0) : null; this.warn = entrants.map(() => 0); this.pen = entrants.map(() => 0); this.margin = entrants.map(() => 0); this.inputs = entrants.map(() => new Map()); this.heard = entrants.map(() => 0); this.still = entrants.map(() => 0);
    s.seats.forEach((q, i) => Object.assign(this.race.assists[i]!, q.assists)); this.racers = entrants.map((e, i) => { const q = this.seats[i]; return { id: e.id, name: e.name, num: e.num, paint: q?.paint ?? null, look: e.look, ai: !q, assists: { ...this.race.assists[i]! } }; }); this.pub = { type: "race", id: this.id, kind: s.kind, track: s.track, car: s.car, laps: s.laps, wet: s.wet, ...(s.time ? { time: s.time } : {}), damage: s.damage, contact: s.contact, stops: s.stops, safetyCar: s.safetyCar, round: s.round, rounds: s.rounds, ...(s.exam ? { exam: s.exam, waits: true } : {}), ...(s.seats.length === 1 && !s.watchers.length ? { alone: true } : {}) };
    for (const [i, q] of s.seats.entries()) q.send(this.brief(i)); for (const w of s.watchers) w.send(this.brief(-1));
  }
  private brief(you: number): RaceStart { return { ...this.pub, racers: this.racers, you }; }
  /** Seconds this race has lost because the machine could not keep up. */ get behind(): number { return this.lag * DT; }
  /** Does this car wait for somebody? Not for whoever got out of it on purpose. */
  has(id: string): boolean { return !this.done.has(id) && this.s.seats.some((q) => q.id === id); }
  /** A driver whose connection dropped gets the car back. */
  resume(q: Seat): void { const i = this.s.seats.findIndex((x) => x.id === q.id); if (i < 0) return; this.seats[i] = q; this.s.seats[i] = q; this.left.delete(q.id); if (!this.race.st[i]!.finished) this.race.ai[i] = null; this.inputs[i]!.clear(); this.away = null; this.sentAt = -1e9; q.send(this.brief(i)); if (!this.examiner) return; /* They have driven on in the meantime and send all of it again, from the state that goes out next. What was said while nobody listened is said again too. */ q.send({ type: "events", from: 0, list: this.race.events.slice(0, this.evAt) }); this.hole = true; this.heardAt = this.now; }
  /** Gone: a calm autopilot takes over so nobody runs into a parked car. `forGood`: on purpose, not because a line broke. A licence test has nobody to run into, so it waits (`waits`), and so does a race that stands still. */
  drop(id: string, forGood = false): void { if ((this.examiner || this.resting) && !forGood) { this.away = this.now; return; } this.wake(); if (forGood) this.done.add(id); const i = this.s.seats.findIndex((x) => x.id === id); this.s.watchers = this.s.watchers.filter((w) => w.id !== id); if (i < 0 || this.over) return; this.left.add(id); /* Nobody passes a test from outside the car. */ this.examiner?.leave(); this.race.ai[i] = newAi(i + 1, 0.3, 0.1, 1); }
  ready(id: string): void { this.loaded.add(id); }
  /** The menu is open, and the race stands still for it. */ get resting(): boolean { return this.halt !== null; }
  /** The driver has opened the menu, or closed it. Only whoever is alone and still racing can stop the world. Steering ends it, too. */
  pause(id: string, on: boolean): void { const st = this.race.st[0]!; if (!on) this.wake(); else if (this.pub.alone && !this.resting && this.s.seats[0]!.id === id && !this.left.has(id) && !st.finished && !st.out) this.halt = this.now; }
  /** Goes on as if no time had passed. */
  private wake(): void { if (this.halt === null) return; const d = this.now - this.halt; this.halt = null; if (this.epoch) this.epoch += d; this.born += d; this.heardAt = this.now; }
  input(id: string, b: Uint8Array): void {
    const i = this.s.seats.findIndex((x) => x.id === id), m = decodeInputs(b); if (i < 0 || !m) return; const now = groupOf(this.race.tick); if (this.hole && m.first > now) return; this.hole = false; this.wake(); const map = this.inputs[i]!, most = this.examiner ? AHEAD : 90; this.heard[i] = this.race.time; this.heardAt = this.now; if (this.asleep.delete(i) && !this.race.st[i]!.finished) this.race.ai[i] = null; this.margin[i] = (m.first + m.list.length) * GROUP - this.race.tick; m.list.forEach((u, k) => { const g = m.first + k; if (g >= now && g < now + most && !map.has(g)) map.set(g, u); });
  }
  /** Asked for by a client, decided by the race: only a stranded car is put back, and it costs time. Whoever drives sees the car a little ahead of this one, so the wish is kept for a moment. */
  rescue(id: string): void { const i = this.s.seats.findIndex((x) => x.id === id); if (i >= 0) this.wish.set(i, this.race.time + 0.6); }
  private wishes(): void { for (const [i, until] of this.wish) if (this.race.ai[i] || this.race.callRescue(i) || this.race.time > until) this.wish.delete(i); }
  private all(m: ServerMsg | Uint8Array): void { for (const q of this.s.seats) if (!this.left.has(q.id)) q.send(m); for (const w of this.s.watchers) w.send(m); }

  /**
   * Whether this race waits for its driver. In a licence test there is nobody else to be fair to, so the server steps only as far as it has inputs, and catches up when they come. A line that is silent for a moment
   * costs nothing then. It is still the server that drives. Whoever says nothing for too long, or falls too far behind the clock, has left.
   */
  private waits(late: number): boolean { if (!this.examiner || this.left.size || this.examiner.why === "gone") return false; if (this.now - this.heardAt < SILENCE * 1000 && late * DT < BEHIND) return true; this.examiner.leave(); return false; }
  /** Called about 60 times a second. */
  tick(now: number): void {
    if (this.over) return; const r = this.race; this.now = now;
    if (this.halt !== null) { /* The driver hears that somebody is there. */ if (now - this.sentAt > 250) this.snapshot(); if (now - this.halt < REST * 1000) return; this.wake(); if (this.examiner) this.examiner.leave(); else if (this.away !== null) this.drop(this.s.seats[0]!.id); }
    if (!this.epoch && this.away !== null && now - this.away > SILENCE * 1000) { this.examiner?.leave(); this.epoch = now; } if (!this.epoch) { const here = this.s.seats.filter((q) => !this.left.has(q.id)); if (here.every((q) => this.loaded.has(q.id)) || now - this.born > 45000 || !here.length) this.epoch = this.heardAt = now; else return; }
    const due = Math.floor((now - this.epoch) / 1000 / DT) - this.lag; let n = due - r.tick; const waits = this.waits(n); if (n > 60) { if (!waits) this.lag += n - 60; n = 60; } const t0 = performance.now();
    for (let k = 0; k < n; k++) {
      if (waits && r.tick % GROUP === 0 && !this.inputs[0]!.size) break;
      if (r.phase === "grid" && r.time > START_DELAY) r.start(); const g = groupOf(r.tick); if (r.tick % GROUP === 0) this.s.seats.forEach((_, i) => { if (r.ai[i]) return; const map = this.inputs[i]!, u = map.get(g); if (u) { r.ctl[i] = { ...u }; map.delete(g); } else if (r.phase === "grid") r.ctl[i] = noControls(); else if (r.time - this.heard[i]! > 0.6) r.ctl[i] = { ...noControls(), steer: r.ctl[i]!.steer * 0.9 }; });
      if (this.wish.size && r.tick % GROUP === 0) this.wishes(); const ev = r.events.length; r.step(); this.examiner?.step(); if (this.examiner?.over) { this.endAt ||= r.time + 1.6; if (r.time > this.endAt) r.end(); } if (r.events.length > ev) this.note(r.events.slice(ev)); if (r.tick % SNAP === 0) this.snapshot(); if (r.tick % 240 === 0) this.awake(); if ((r.phase as string) === "done") break;
    }
    /* The driver hears that somebody is there, also before the first input. */ if (waits && now - this.sentAt > 250) this.snapshot();
    if (n > 0) this.stepMs += ((performance.now() - t0) / n - this.stepMs) * 0.05; if (r.events.length > this.evAt) { this.all({ type: "events", list: r.events.slice(this.evAt) }); this.evAt = r.events.length; }
    const people = this.s.seats.filter((q, i) => !this.left.has(q.id) && !r.st[i]!.out && !r.st[i]!.finished).length; if (r.phase === "done" || (!people && r.phase === "run" && this.s.seats.every((q) => this.left.has(q.id)))) this.finish();
  }
  /** Once a second: a silent line gets an autopilot; a car that never moves is taken off the road so nobody waits for it. */
  private awake(): void {
    const r = this.race; if (r.phase !== "run") return; if (this.examiner) return; this.s.seats.forEach((q, i) => { const st = r.st[i]!; if (st.finished || st.out || this.left.has(q.id)) return; if (!r.ai[i] && r.time - this.heard[i]! > 12) { this.asleep.add(i); r.ai[i] = newAi(i + 1, 0.3, 0.1, 1); } this.still[i] = r.cars[i]!.speed < 1.5 ? this.still[i]! + 1 : 0; if (this.still[i]! >= 30) { st.out = true; r.events.push({ t: r.time, type: "out", car: i }); } });
  }
  private snapshot(): void { this.sentAt = this.now; const b = encodeSnapshot(this.race); this.s.seats.forEach((q, i) => { if (this.left.has(q.id)) return; const c = b.slice(); stampMargin(c, this.margin[i]!); if (!this.resting) this.margin[i]! -= SNAP; q.send(c); }); for (const w of this.s.watchers) { const c = b.slice(); stampMargin(c, -30000); w.send(c); } }
  private note(list: RaceEvent[]): void {
    for (const e of list) { if (e.type === "warning" && COUNTS.has(e.why)) this.warn[e.car]!++; if (e.type === "penalty" && COUNTS.has(e.why)) this.pen[e.car]!++; if ((e.type === "warning" || e.type === "penalty" || e.type === "dq") && e.why === "ramming") this.ram.add(e.car); if (e.type === "finish") { if (this.s.seats[e.car] && !this.race.ai[e.car]) this.race.ai[e.car] = newAi(e.car + 1, 0.4, 0.1, 1); }
      if (e.type === "warning" || e.type === "penalty" || e.type === "dq") { const hit = list.findLast((x) => x.type === "hit" && x.other >= 0 && (x.car === e.car || x.other === e.car)) as Extract<RaceEvent, { type: "hit" }> | undefined; if (hit) { const a = this.race.entrants[e.car]!.id, b = this.race.entrants[hit.car === e.car ? hit.other : hit.car]!.id, m = this.blame.get(a) ?? new Map<string, number>(); m.set(b, (m.get(b) ?? 0) + 1); this.blame.set(a, m); } } }
  }
  private finish(): void {
    this.over = true; const r = this.race; if (r.phase !== "done") r.end(); this.s.seats.forEach((q, i) => { if (this.left.has(q.id) && !r.st[i]!.finished) r.st[i]!.out = true; }); r.rank(); this.snapshot(); this.all({ type: "events", list: r.events.slice(this.evAt) }); this.evAt = r.events.length;
    const rows: ResultRow[] = r.order.map((c, k) => { const s = r.st[c]!; return { car: c, id: r.entrants[c]!.id, name: r.entrants[c]!.name, pos: k + 1, total: s.finished ? r.total(c) : 0, ...(s.finished && s.lap <= r.cfg.laps ? { down: r.cfg.laps + 1 - s.lap } : {}), best: s.best < Infinity ? s.best : 0, out: s.out, dq: s.dq, penalty: s.penalty, points: s.out ? 0 : pointsFor(k + 1), faults: this.warn[c]! + this.pen[c]! }; });
    const drives: Outcome["drives"] = new Map(this.s.seats.map((q, i) => [q.id, { metres: Math.max(0, r.st[i]!.prog), warnings: this.warn[i]!, penalties: this.pen[i]!, dq: r.st[i]!.dq, ramming: this.ram.has(i), quit: (this.left.has(q.id) || this.asleep.has(i) || this.still[i]! >= 30) && !r.st[i]!.finished, out: r.st[i]!.out, seconds: r.elapsed }])); this.s.done({ id: this.id, rows, drives, blame: this.blame, ...(this.examiner ? { exam: this.examiner } : {}) });
  }
}
