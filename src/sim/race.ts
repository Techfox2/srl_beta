/**
 * A session: practice, qualifying or a race. Owns the cars, the clock, the running order, the rules
 * and the Steward (who caused what, and what it costs). Runs the same on the client and the server.
 */
import { CARS, type CarSpec } from "./cars.ts";
import { collide, wakes } from "./collide.ts";
import { driveAi, newAi, type AiDriver, type AiView } from "./ai.ts";
import { makeLine, type Line } from "./line.ts";
import { clamp, hashString, loopDiff, mod, rng } from "./math.ts";
import { findZones, newSpecial, stepSpecial, type Special, type SpecialZones } from "./special.ts";
import { KERB_WIDTH, sample, type Track } from "./track.ts";
import { createVehicle, DT, FULL_ASSISTS, noControls, noDamage, place, stepVehicle, type Assists, type Controls, type Vehicle } from "./vehicle.ts";

export interface Entrant {
  id: string; name: string; num: number;
  /** Livery seed and colours (see liveries.ts). */ look: number;
  ai?: { skill: number; nerve: number; steady: number };
}
export interface RaceConfig {
  car: string; laps: number; seed: number;
  mode: "race" | "quali" | "practice";
  /** Quali and practice: session length, s. */ duration?: number;
  /** 0 off, 0.5 reduced, 1 full. */ damage: number;
  wet: boolean;
  /** Rolling start (ovals) or standing start with lights. */ rolling: boolean;
  /** Cars pass through each other. */ noContact?: boolean;
  /** Referee on: contact is judged and punished. */ steward: boolean;
}
export type RaceEvent =
  | { t: number; type: "lights"; n: number } | { t: number; type: "go" }
  | { t: number; type: "lap"; car: number; time: number; lap: number; valid: boolean; best: boolean }
  | { t: number; type: "pass"; car: number; other: number; pos: number }
  | { t: number; type: "hit"; car: number; other: number; dv: number }
  | { t: number; type: "out"; car: number }
  | { t: number; type: "limits"; car: number; n: number }
  | { t: number; type: "penalty"; car: number; sec: number; why: Fault }
  | { t: number; type: "warning"; car: number; why: Fault }
  | { t: number; type: "dq"; car: number; why: Fault }
  | { t: number; type: "finish"; car: number; pos: number }
  | { t: number; type: "fastest"; car: number; time: number }
  | { t: number; type: "special"; car: number }
  | { t: number; type: "end" };
export type Fault = "contact" | "limits" | "wrong-way" | "ramming" | "jump";

/** Per-car race bookkeeping. */
export interface Status {
  /** Metres since the start line of lap 1. */ prog: number; lastS: number;
  lap: number; lapStart: number; last: number; best: number; valid: boolean; bestAt: number;
  sectors: number[]; sector: number; bestSectors: number[];
  finished: number; out: boolean; dq: boolean; pos: number; startPos: number;
  offs: number; offT: number; wrongT: number; penalty: number;
  /** The Steward's ledger: rises with fault, fades with clean metres. */ blame: number; faults: number; clean: number;
  ghostUntil: number; stuckT: number; touchedT: number; top: number;
}

const MARK = 25;

export class Race {
  readonly track: Track; readonly cfg: RaceConfig; readonly spec: CarSpec; readonly line: Line; readonly zones: SpecialZones;
  readonly entrants: Entrant[];
  readonly cars: Vehicle[] = []; readonly ctl: Controls[] = []; readonly ai: (AiDriver | null)[] = []; readonly sp: Special[] = []; readonly st: Status[] = [];
  readonly assists: Assists[] = []; readonly ghost: boolean[] = [];
  readonly events: RaceEvent[] = [];
  phase: "grid" | "lights" | "run" | "done" = "grid";
  time = 0; tick = 0; startAt = 0; order: number[] = []; fastest = Infinity; winnerAt = 0;
  /** A client's copy of a race the server runs: no lights, no verdicts, no ending of its own. */ remote = false;
  private lights = 0; private marks: Float64Array[] = []; private nMarks: number; private lightTimes: number[]; private readonly raceEnergy: number;
  private readonly view: AiView;

  constructor(track: Track, cfg: RaceConfig, entrants: Entrant[], line?: Line) {
    this.track = track; this.cfg = cfg; this.entrants = entrants; this.spec = CARS[cfg.car]!;
    this.line = line ?? makeLine(track, this.spec, this.spec.aiGrip, cfg.wet ? 0.8 : 1);
    this.zones = findZones(track);
    this.nMarks = Math.max(8, Math.floor(track.length / MARK));
    const r = rng(cfg.seed);
    // Five lights, then a pause nobody can learn.
    this.lightTimes = [1.2, 2.1, 3.0, 3.9, 4.8, 4.8 + 0.7 + r() * 2.1];
    // A Volt battery holds about 88% of a flat-out race.
    this.raceEnergy = cfg.car === "volt" ? Math.max(40, this.line.time * cfg.laps * 0.62) : 0;
    entrants.forEach((e, i) => {
      const c = createVehicle(this.spec);
      c.grip = cfg.wet ? 0.8 : 1; c.damageScale = cfg.damage;
      this.cars.push(c); this.ctl.push(noControls()); this.sp.push(newSpecial(this.spec.special)); this.assists.push({ ...FULL_ASSISTS });
      this.ai.push(e.ai ? newAi(cfg.seed ^ hashString(e.id), e.ai.skill, e.ai.nerve, e.ai.steady) : null);
      this.ghost.push(!!cfg.noContact); this.marks.push(new Float64Array(this.nMarks).fill(-1));
      this.st.push({
        prog: 0, lastS: 0, lap: 0, lapStart: 0, last: 0, best: Infinity, valid: true, bestAt: 0, sectors: [], sector: 0, bestSectors: [Infinity, Infinity, Infinity],
        finished: 0, out: false, dq: false, pos: i + 1, startPos: i + 1, offs: 0, offT: 0, wrongT: 0, penalty: 0, blame: 0, faults: 0, clean: 0, ghostUntil: 0, stuckT: 0, touchedT: -9, top: 0,
      });
      this.order.push(i);
    });
    this.view = { track, line: this.line, cars: this.cars, sp: this.sp, zones: this.zones, ghost: this.ghost, time: 0, lapsLeft: cfg.laps, racing: false };
    this.grid();
  }

  /** Grid slot of position p: [metres behind the line, lateral]. */
  slot(p: number): [number, number] {
    const gap = this.cfg.rolling ? 9.5 : 8.2, w = this.track.hw[0]!;
    return [8 + p * gap * (this.cfg.rolling ? 0.62 : 1), (p % 2 === 0 ? -1 : 1) * Math.min(w * 0.45, 3.2)];
  }
  private grid(): void {
    this.entrants.forEach((_, i) => {
      if (this.cfg.mode !== "race") { this.enter(i, this.track.length - 320 - i * 0.01, 45); return; }
      const [back, d] = this.slot(i);
      this.enter(i, this.track.length - back, 0, d);
    });
    if (this.cfg.mode !== "race") { this.phase = "run"; this.startAt = 0; }
  }
  private enter(i: number, s: number, speed: number, d?: number): void {
    const lat = d ?? sample(this.track, this.line.d, s), c = this.cars[i]!;
    place(c, this.track, s, lat, Math.min(speed, sample(this.track, this.line.v, s) * 0.85));
    const st = this.st[i]!; st.lastS = c.loc.s; st.prog = -(this.track.length - mod(s, this.track.length));
    const a = this.ai[i]; if (a) { a.off = lat - sample(this.track, this.line.d, s); a.want = a.off; }
  }
  start(): void { if (this.phase === "grid") { this.phase = "lights"; this.startAt = this.time; } }
  get elapsed(): number { return this.time - this.startAt; }
  get lightsOn(): number { return this.phase === "lights" ? this.lights : 0; }

  /** Puts a stranded car back on the line, ghosted for a moment. */
  rescue(i: number): void {
    const c = this.cars[i]!, st = this.st[i]!;
    if (st.out || st.finished || this.phase !== "run") return;
    const s = c.loc.s, dmg = c.dmg, wear = c.wear, temp = c.temp;
    place(c, this.track, s, sample(this.track, this.line.d, s), Math.min(16, sample(this.track, this.line.v, s) * 0.5));
    c.dmg = dmg; c.wear = wear; c.temp = temp;
    st.ghostUntil = this.time + 3; st.valid = false; st.stuckT = 0;
    const a = this.ai[i]; if (a) { a.off = 0; a.want = 0; }
  }
  /** Practice only: a new car on the spot. */
  repair(i: number): void { const c = this.cars[i]!; c.dmg = noDamage(); c.wear = [0, 0, 0, 0]; c.wreck = false; this.st[i]!.out = false; }

  /** Seconds between car i and the car that is `n` places up (positive n) or down. */
  gap(i: number, n: number): number {
    const o = this.order[this.st[i]!.pos - 1 - n];
    if (o === undefined) return Infinity;
    const [front, back] = n > 0 ? [o, i] : [i, o];
    const m = Math.floor(this.cars[back]!.loc.s / MARK) % this.nMarks, t = this.marks[front]![m]!;
    const dist = this.st[front]!.prog - this.st[back]!.prog;
    if (t < 0 || dist > this.track.length * 0.98 || dist < MARK) return Math.max(0, dist) / Math.max(12, this.cars[back]!.speed);
    return Math.max(0, this.time - t);
  }

  step(): void {
    const t = this.track, cfg = this.cfg, n = this.cars.length;
    this.time += DT; this.tick++;
    const el = this.time - this.startAt;
    if (this.phase === "lights" && !this.remote) {
      const on = this.lightTimes.slice(0, 5).filter((x) => el >= x).length;
      if (on !== this.lights) { this.lights = on; this.events.push({ t: this.time, type: "lights", n: on }); }
      if (el >= this.lightTimes[5]!) {
        this.phase = "run"; this.startAt = this.time; this.lights = 0;
        for (const s of this.st) s.lapStart = this.time;
        this.events.push({ t: this.time, type: "go" });
      }
    }
    const running = this.phase === "run" || this.phase === "done";
    const V = this.view; V.time = this.time; V.racing = running; V.lapsLeft = cfg.laps - (this.st[this.order[0]!]?.lap ?? 0);
    if (this.tick % 8 === 0) wakes(this.cars);
    const think = this.tick % 4 === 0;
    for (let i = 0; i < n; i++) {
      const c = this.cars[i]!, st = this.st[i]!, a = this.ai[i];
      if (a && think) this.ctl[i] = driveAi(a, i, V, DT * 4);
      let u = this.ctl[i]!;
      if (!running || st.out) u = HOLD;
      else if (st.finished && a) { u.throttle = Math.min(u.throttle, 0.35); }
      if (c.dmg.engine >= 1) u = { ...u, throttle: 0 };
      const before = st.lastS;
      c.impacts.length = 0;
      stepVehicle(c, t, u, this.assists[i]!);
      if (!running) continue;
      const crossed = this.progress(i, before);
      if (!st.finished && !st.out) stepSpecial(this.sp[i]!, c, this.zones, u.boost, st.pos > 1 ? this.gap(i, 1) : Infinity, crossed, cfg.mode === "race" ? st.lap > 1 && !cfg.wet : true, this.raceEnergy, DT);
      else { c.powerMul = 1; c.dragMul = 1; c.dfMul = 1; c.extraF = 0; }
      if (cfg.steward && !a) this.watch(i);
      this.health(i);
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (this.ghost[i] || this.ghost[j]) continue;
      const dv = collide(this.cars[i]!, this.cars[j]!, i, j);
      if (dv > 0.8) this.contact(i, j, dv);
    }
    if (this.tick % 12 === 0 && running) this.rank();
    if (this.phase === "run" && !this.remote) this.finishCheck();
  }

  private progress(i: number, prev: number): boolean {
    const c = this.cars[i]!, st = this.st[i]!, t = this.track, s = c.loc.s;
    const ds = loopDiff(s, prev, t.length);
    st.lastS = s;
    const old = st.prog;
    st.prog += ds;
    st.top = Math.max(st.top, c.speed);
    if (ds > 0) this.marks[i]![Math.floor(s / MARK) % this.nMarks] = this.time;
    if (st.finished || st.out) return false;
    // Sectors: thirds of the lap.
    const now = this.time;
    if (st.lap > 0) {
      const sec = Math.min(2, Math.floor((mod(st.prog, t.length) / t.length) * 3));
      if (sec > st.sector && ds > 0) { const done = st.sectors.reduce((a, b) => a + b, 0); st.sectors[st.sector] = now - st.lapStart - done; st.sector = sec; }
    }
    const lapNow = Math.floor(st.prog / t.length) + 1;
    if (Math.floor(old / t.length) + 1 < lapNow && lapNow > st.lap) {
      if (st.lap > 0 || this.cfg.mode === "race") {
        if (st.lap > 0) {
          const time = now - st.lapStart, done = st.sectors.reduce((a, b) => a + b, 0);
          st.sectors[2] = time - done;
          st.last = time;
          const best = st.valid && time < st.best;
          if (best) { st.best = time; st.bestAt = now; st.bestSectors = st.sectors.slice(); }
          this.events.push({ t: now, type: "lap", car: i, time, lap: st.lap, valid: st.valid, best });
          if (best && time < this.fastest) { this.fastest = time; if (st.lap > 1 || this.cfg.mode !== "race") this.events.push({ t: now, type: "fastest", car: i, time }); }
        }
      }
      st.lap = lapNow; st.lapStart = st.lap === 1 && this.cfg.mode === "race" ? this.startAt : now; st.valid = true; st.sectors = []; st.sector = 0;
      if (this.cfg.mode === "race" && (st.lap > this.cfg.laps || this.winnerAt > 0)) {
        st.finished = now; if (!this.winnerAt) this.winnerAt = now;
        this.rank();
        this.events.push({ t: now, type: "finish", car: i, pos: st.pos });
      }
      return true;
    }
    return false;
  }

  private health(i: number): void {
    const c = this.cars[i]!, st = this.st[i]!;
    // The simulation lets go of a wreck: solid while it matters, then only light.
    if (st.out) { this.ghost[i] = this.ghost[i]! || this.time - st.touchedT > 1.2; return; }
    for (const im of c.impacts) if (im.other < 0 && im.dv > 1.5) { st.touchedT = this.time; this.events.push({ t: this.time, type: "hit", car: i, other: im.other, dv: im.dv }); }
    if (c.wreck && this.cfg.mode === "race" && !st.finished) { st.out = true; this.events.push({ t: this.time, type: "out", car: i }); return; }
    if (this.ai[i] && !st.finished) {
      st.stuckT = c.speed < 3 && this.elapsed > 4 ? st.stuckT + DT : 0;
      const facing = c.v.x * c.loc.tx + c.v.z * c.loc.tz < -2;
      if (st.stuckT > 3 || (facing && (st.stuckT += DT * 2) > 3)) this.rescue(i);
    }
    this.ghost[i] = !!this.cfg.noContact || this.time < st.ghostUntil || (this.ghost[i]! && this.overlapping(i));
  }
  private overlapping(i: number): boolean {
    const a = this.cars[i]!.p;
    return this.cars.some((o, j) => j !== i && !this.st[j]!.out && Math.hypot(o.p.x - a.x, o.p.z - a.z) < 6);
  }

  /** Rules that watch people, not the AI: track limits, wrong way, repeated contact. */
  private watch(i: number): void {
    const c = this.cars[i]!, st = this.st[i]!, t = this.track;
    if (st.finished || st.out) return;
    const hw = t.hw[c.loc.i]!, along = c.v.x * c.loc.tx + c.v.z * c.loc.tz;
    if (t.spec.kind !== "oval") {
      const off = Math.abs(c.loc.d) - this.spec.hx > hw + KERB_WIDTH * 0.6;
      if (off && c.speed > 18 && this.time - st.touchedT > 2) {
        st.offT += DT;
        if (st.offT > 0.18 && st.offT - DT <= 0.18) {
          st.valid = false;
          if (this.cfg.mode === "race") {
            st.offs++; this.events.push({ t: this.time, type: "limits", car: i, n: st.offs });
            if (st.offs % 4 === 0) this.punish(i, 3, "limits");
          } else this.events.push({ t: this.time, type: "limits", car: i, n: 0 });
        }
      } else if (!off) st.offT = 0;
    }
    st.wrongT = along < -6 ? st.wrongT + DT : Math.max(0, st.wrongT - DT * 2);
    if (st.wrongT > 4 && this.cfg.mode === "race") { st.wrongT = 0; st.blame += 30; this.judge(i, "wrong-way"); }
    st.clean += Math.max(0, along) * DT;
    st.blame = Math.max(0, st.blame - Math.max(0, along) * DT * 0.0035);
  }
  private punish(i: number, sec: number, why: Fault): void { this.st[i]!.penalty += sec; this.events.push({ t: this.time, type: "penalty", car: i, sec, why }); }

  /** Who caused it? The car that drove into the other one: from behind, or by moving across. */
  private contact(i: number, j: number, dv: number): void {
    const a = this.cars[i]!, b = this.cars[j]!, now = this.time;
    const A = this.st[i]!, B = this.st[j]!;
    if (now - A.touchedT > 0.5 || now - B.touchedT > 0.5) this.events.push({ t: now, type: "hit", car: i, other: j, dv });
    if (this.cfg.steward && this.cfg.mode === "race") {
      const f = faultShare(a, b, this.track.length);
      for (const [k, s, share] of [[i, A, f], [j, B, 1 - f]] as const) {
        if (this.ai[k] || share < 0.62 || now - s.touchedT < 0.8) continue;
        const add = dv * dv * 0.55 * share * (share > 0.85 ? 1.3 : 1);
        if (add < 3) continue;
        s.blame += add; s.faults++;
        this.judge(k, dv > 14 && share > 0.85 ? "ramming" : "contact");
      }
    }
    A.touchedT = now; B.touchedT = now;
  }
  private judge(i: number, why: Fault): void {
    const s = this.st[i]!;
    if (s.blame > 95) { s.dq = true; s.out = true; this.events.push({ t: this.time, type: "dq", car: i, why }); }
    else if (s.blame > 38) { this.punish(i, s.blame > 65 ? 10 : 5, why); s.blame *= 0.92; }
    else if (s.blame > 9) this.events.push({ t: this.time, type: "warning", car: i, why });
  }

  /** Total race time with penalties; only meaningful once finished. */
  total(i: number): number { const s = this.st[i]!; return s.finished - this.startAt + s.penalty; }
  rank(): void {
    const S = this.st, race = this.cfg.mode === "race";
    const before = this.order.slice();
    this.order.sort((x, y) => {
      const a = S[x]!, b = S[y]!;
      if (!race) return a.best - b.best || x - y;
      if (a.dq !== b.dq) return a.dq ? 1 : -1;
      if (!!a.finished !== !!b.finished) return a.finished ? -1 : 1;
      if (a.finished) {
        const la = Math.floor(a.prog / this.track.length), lb = Math.floor(b.prog / this.track.length);
        return Math.min(lb, this.cfg.laps) - Math.min(la, this.cfg.laps) || this.total(x) - this.total(y);
      }
      if (a.out !== b.out) return a.out ? 1 : -1;
      return b.prog - a.prog;
    });
    this.order.forEach((c, p) => {
      const s = S[c]!;
      if (race && this.elapsed > 6 && p + 1 < s.pos && !s.finished && before.indexOf(c) > p) {
        const lost = before[p]!;
        if (lost !== c && !S[lost]!.out) this.events.push({ t: this.time, type: "pass", car: c, other: lost, pos: p + 1 });
      }
      s.pos = p + 1;
    });
  }
  private finishCheck(): void {
    const c = this.cfg;
    if (c.mode === "race") {
      const all = this.st.every((s) => s.finished || s.out);
      const humans = this.st.every((s, i) => this.entrants[i]!.ai || s.finished || s.out);
      const anyHuman = this.entrants.some((e) => !e.ai);
      if (all || (this.winnerAt && this.time - this.winnerAt > (humans && anyHuman ? 25 : 90))) this.end();
    } else if (c.duration && this.elapsed >= c.duration && this.st.every((s, i) => this.ai[i] || s.lapStart <= this.startAt + c.duration! - 0.01 === false || !s.valid || this.elapsed > c.duration! + 200)) this.end();
  }
  end(): void { if (this.phase === "done") return; this.rank(); this.phase = "done"; this.events.push({ t: this.time, type: "end" }); }
}
const HOLD: Controls = { ...noControls(), brake: 1, hand: 1 };

/** Share of the blame (0..1) that belongs to car a for a touch with car b. */
export function faultShare(a: Vehicle, b: Vehicle, len: number): number {
  const gap = loopDiff(b.loc.s, a.loc.s, len);
  const al = a.v.x * a.loc.tx + a.v.z * a.loc.tz, bl = b.v.x * b.loc.tx + b.v.z * b.loc.tz;
  // Nose to tail: the car behind should have braked, unless the one ahead stopped dead or reversed.
  const tail = clamp((Math.abs(gap) - (a.spec.hz + b.spec.hz) * 0.55) / 1.6, 0, 1);
  const behindA = gap > 0 ? 1 : 0;
  let nose = behindA;
  if (gap > 0 ? bl < al * 0.3 : al < bl * 0.3) nose = 0.5;
  // Side by side: whoever moved across the other.
  const side = Math.sign(b.loc.d - a.loc.d) || 1;
  const am = (a.v.x * -a.loc.tz + a.v.z * a.loc.tx) * side, bm = -(b.v.x * -b.loc.tz + b.v.z * b.loc.tx) * side;
  const flank = clamp(0.5 + (am - bm) * 0.16, 0, 1);
  let f = flank + (nose - flank) * tail;
  if (al < -3) f = 1; if (bl < -3) f = 0;
  return f;
}
