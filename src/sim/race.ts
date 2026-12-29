/**
 * A session: practice, qualifying or a race. Owns the cars, the clock, the running order, the rules
 * and the Steward (who caused what, and what it costs). Runs the same on the client and the server.
 */
import { SAFETY, trimFor, type CarSpec } from "./cars.ts";
import { collide, wakes } from "./collide.ts";
import { driveAi, drivePit, newAi, pitting, type AiDriver, type AiView } from "./ai.ts";
import { makeLine, type Line } from "./line.ts";
import { clamp, hashString, len2, loopDiff, mod, qRotate, rng, v3 } from "./math.ts";
import { boxU, inLane, LANE_IN, LEAVING, newPit, orders, pathO, PIT_LIMIT, pitO, pitU, ROAD, SERVICE, stopTime, VOLT_CHARGE, wearFor, WET, type PitStatus } from "./pit.ts";
import { CALLED, capFor, drivePace, findGate, GREEN, HOME, inFile, LEADING, newPace, ownSpeed, rail, type Pace } from "./pace.ts";
import { findZones, lapEnergy, newSpecial, stepSpecial, type Special, type SpecialZones } from "./special.ts";
import { sample, type Track } from "./track.ts";
import type { Remark, Why } from "./licence.ts";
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
  /** Single player: people's cars take more, a rolled one is put back on its wheels, and nobody is thrown out for contact. */ gentle?: boolean;
  /** Racing in reality: a lost wheel stays lost until the pits. */ real?: boolean;
  /** Pit stops every driver has to make. */ stops?: number;
  /** A safety car stands by. */ safety?: boolean;
  /** Who stands where on the grid, from the front, if not in the order of the list. */ grid?: readonly number[]; /** Metres from one place on it to the next, if not the usual ones. */ gap?: number;
  /** Practice only: until this second all cars stay on their brakes. */ hold?: number; /** Nobody counts laps here, so there is nothing to say about one that doesn't count. */ lapless?: boolean;
}
/** What a missing stop costs, s. More than any stop takes. */
export const NO_STOP = 40;
/**
 * Back on track. `after`: seconds without moving until a car counts as stuck. `stand`: how long it stands where it was put back. `run`: metres further
 * back for every m/s over `slow` it still had. Otherwise not braking for a hairpin and asking to be put back would be as quick as driving round it.
 * `air`: seconds after that in which cars from behind pass through it.
 */
export const BACK = { after: 2, stand: 1, slow: 10, run: 0.6, air: 3 } as const;
/** Corner cuts. `pay`: seconds gained, added up over the race, that cost a penalty. `least`: less than this can't be told from good driving. `time`: how long a driver has to give it back. */
export const CUT = { pay: 0.3, least: 0.05, time: 5, push: 2 } as const;
/** The penalty for so many seconds gained: always more than it was worth, in whole seconds. */
export const cutCost = (gain: number): number => 1 + Math.ceil(gain);
/** Why a car may be put back on the road. */
export type Stranded = "stuck" | "off" | "wrong" | "wreck";
/** Somebody is off the road, or has just come back from there. */
export interface Cut {
  /** Race metres and time at which the car left the road. */ at: number; t: number; /** On the road again, and the same for the way back. */ on: boolean; back: number; backT: number;
  /** Seconds won on the way in, by not braking for the corner. */ early: number; /** What the time before was worth, if that was a moment ago. */ kept: number; /** Pushed off, so nothing is counted. */ free: boolean; /** Beyond the kerb as well. Otherwise it has to be worth a penalty by itself. */ wide: boolean; /** The driver knows. */ told: boolean;
  /** Who was in front, and by how many seconds. */ ahead: [car: number, gap: number][];
}
export type RaceEvent =
  | { t: number; type: "lights"; n: number } | { t: number; type: "go" }
  | { t: number; type: "lap"; car: number; time: number; lap: number; valid: boolean; best: boolean }
  | { t: number; type: "pass"; car: number; other: number; pos: number }
  | { t: number; type: "hit"; car: number; other: number; dv: number }
  | { t: number; type: "out"; car: number }
  /** Off the road. `lap`: outside a race, the lap is deleted. `gain`: back again with time gained, to be given back. `even`: that has been done. `small`: too little for a penalty, but it adds up. */
  | { t: number; type: "limits"; car: number; what: "lap" | "gain" | "even" | "small"; sec: number }
  | { t: number; type: "penalty"; car: number; sec: number; why: Fault }
  | { t: number; type: "warning"; car: number; why: Fault }
  | { t: number; type: "dq"; car: number; why: Fault }
  | { t: number; type: "finish"; car: number; pos: number }
  | { t: number; type: "fastest"; car: number; time: number }
  | { t: number; type: "special"; car: number }
  | { t: number; type: "pit"; car: number; what: "in" | "box" | "go" | "out"; /** Length of the work. */ sec: number; /** Tyres going on. */ tyre: number }
  /** The safety car goes out, starts for home, or is gone. `at`: where the accident is, or where the race starts again. */
  | { t: number; type: "safety"; what: "out" | "in" | "green"; at: number }
  /** The examiner of a licence test has seen something. */
  | { t: number; type: "exam"; what: Remark; n: number; why?: Why }
  | { t: number; type: "end" };
export type Fault = "contact" | "limits" | "wrong-way" | "ramming" | "jump" | "speeding" | "no-stop";

/** Per-car race bookkeeping. */
export interface Status {
  /** Metres since the start line of lap 1. */ prog: number; lastS: number;
  lap: number; lapStart: number; last: number; best: number; valid: boolean; bestAt: number;
  sectors: number[]; sector: number; bestSectors: number[];
  finished: number; out: boolean; dq: boolean; pos: number; startPos: number;
  offs: number; offT: number; wrongT: number; penalty: number;
  /** The Steward's ledger: rises with fault, fades with clean metres. */ blame: number; faults: number; clean: number;
  ghostUntil: number; stuckT: number; touchedT: number; top: number;
  /** When it last moved, and where and when it was last on the road. */ movedT: number; onAt: number; onT: number;
  /** When somebody else last pushed it, and to which side: 1 right, -1 left, 0 along the road. */ pushT: number; pushD: number;
  /** Off the road right now, or a moment ago. */ cut: Cut | null; /** Seconds gained out there and not paid for yet. */ owed: number; /** Speed against the ideal line on clean road, as an average. */ form: number;
  pit: PitStatus; /** Seconds in the lead, and places gained on the last lap. */ led: number; late: number;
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
  /** How far each car has come, for the drivers of the computer. */ private far: number[] | null = null;
  private lights = 0; private marks: Float64Array[] = []; private nMarks: number; private lightTimes: number[]; private readonly raceEnergy: number; /** Seconds the ideal line needs from the start line to each sample. */ private readonly clock: Float64Array;
  /** Whoever brings a person's car home after the flag. The race is run, so nobody steers any more. */ private readonly pilot: (AiDriver | null)[] = [];
  /** The safety car's state, and the car itself where the race has one. */ readonly pace: Pace = newPace(); readonly safety: Vehicle | null; /** What each car may drive while it is out, m/s. */ readonly caps: number[]; private mess = 0; private readonly dice: () => number; /** Metres the leader has done when the race starts again. */ private gateAt = 0; /** Whose car will not last, how far it gets, and what breaks. Never a person's. */ readonly fate: { car: number; at: number; engine: boolean } | null;
  readonly view: AiView; /** The lap each AI driver comes in on, per stop. */ readonly plan: number[][] = []; /** Seconds a stop costs against staying out, without repairs. */ readonly pitLoss: number;

  constructor(track: Track, cfg: RaceConfig, entrants: Entrant[], line?: Line) {
    this.track = track; this.cfg = cfg; this.entrants = entrants; this.spec = trimFor(cfg.car, cfg.mode);
    this.line = line ?? makeLine(track, this.spec, this.spec.aiGrip, cfg.wet ? 0.8 : 1);
    this.zones = findZones(track);
    this.clock = new Float64Array(track.n + 1); for (let i = 0; i < track.n; i++) this.clock[i + 1] = this.clock[i]! + track.ds / Math.max(3, this.line.v[i]!);
    this.nMarks = Math.max(8, Math.floor(track.length / MARK));
    const r = rng(cfg.seed);
    // Five lights, then a pause nobody can learn.
    this.lightTimes = [1.2, 2.1, 3.0, 3.9, 4.8, 4.8 + 0.7 + r() * 2.1];
    // A Volt battery holds a little less than a flat-out race costs: somewhere, everybody has to lift.
    this.raceEnergy = this.spec.special === "surge" && cfg.mode === "race" ? Math.max(20, lapEnergy(track, this.line, this.spec) * cfg.laps * 1.05) : 0;
    entrants.forEach((e, i) => {
      const c = createVehicle(this.spec);
      c.grip = cfg.wet ? 0.8 : 1; c.rain = cfg.wet; c.damageScale = cfg.damage; c.tough = cfg.gentle && !e.ai ? 1.8 : 1; c.spare = e.ai || cfg.mode !== "race" ? 0 : cfg.gentle ? 2 : 1; c.tyre = cfg.wet ? WET : 0; c.wearMul = wearFor(cfg.car, (cfg.laps * track.length) / 1000, this.stops);
      this.cars.push(c); this.ctl.push(noControls()); const own = newSpecial(this.spec.special); if (own.kind === "surge" && cfg.mode !== "race") own.count = 0; this.sp.push(own); this.assists.push({ ...FULL_ASSISTS });
      this.ai.push(e.ai ? newAi(cfg.seed ^ hashString(e.id), e.ai.skill, e.ai.nerve, e.ai.steady) : null);
      this.ghost.push(!!cfg.noContact); this.marks.push(new Float64Array(this.nMarks).fill(-1));
      this.st.push({
        prog: 0, lastS: 0, lap: 0, lapStart: 0, last: 0, best: Infinity, valid: true, bestAt: 0, sectors: [], sector: 0, bestSectors: [Infinity, Infinity, Infinity],
        finished: 0, out: false, dq: false, pos: this.place(i) + 1, startPos: this.place(i) + 1, offs: 0, offT: 0, wrongT: 0, penalty: 0, blame: 0, faults: 0, clean: 0, ghostUntil: 0, stuckT: 0, touchedT: -9, top: 0, movedT: 0, onAt: 0, onT: 0, pushT: -9, pushD: 0, cut: null, owed: 0, form: 0.97, pit: newPit(), led: 0, late: 0,
      });
      const h = rng(cfg.seed ^ hashString(`${e.id}/stops`)); this.plan.push(Array.from({ length: this.stops }, (_, q) => clamp(Math.ceil((cfg.laps * (q + 0.35 + 0.4 * h())) / this.stops), 1, cfg.laps - 1)));
    });
    this.order = entrants.map((_, i) => i).sort((a, b) => this.place(a) - this.place(b));
    this.safety = cfg.safety && cfg.mode === "race" && !cfg.noContact ? createVehicle(SAFETY) : null; this.caps = entrants.map(() => Infinity); this.dice = rng(cfg.seed ^ 0x5afec4); this.fate = this.doom();
    this.pitLoss = track.pit ? this.lossOf() : 0;
    this.view = { track, line: this.line, cars: this.cars, sp: this.sp, zones: this.zones, ghost: this.ghost, pit: this.st.map((s) => s.pit), time: 0, lapsLeft: cfg.laps, racing: false, laps: cfg.laps, wet: cfg.wet, back: (i) => this.time < this.st[i]!.ghostUntil };
    this.grid();
  }

  /** Share of the race car i still has ahead of it: what a battery on schedule shows. */
  left(i: number): number { return clamp(1 - this.st[i]!.prog / (this.cfg.laps * this.track.length), 0, 1); }
  /** Stops each driver owes: only where there is a pit lane and a race. */
  get stops(): number { return this.track.pit && this.cfg.mode === "race" ? Math.max(0, Math.min(this.cfg.stops ?? 0, this.cfg.laps - 1)) : 0; }
  private lossOf(): number {
    const t = this.track, P = t.pit!, L = this.line; let road = 0, lane = 0;
    for (let u = -80; u < P.len; u += t.ds) { const v = Math.max(8, sample(t, L.v, P.s0 + u)); road += t.ds / v; lane += t.ds / (u > P.a && u < P.c ? PIT_LIMIT : Math.min(v, u < P.a ? Math.sqrt(PIT_LIMIT ** 2 + 13 * (P.a - u)) : Math.sqrt(PIT_LIMIT ** 2 + 9 * (u - P.c)))); }
    return lane - road + 2 + stopTime(this.cfg.car, noDamage());
  }

  /** Where a car stands on the grid, counted from 0. */
  private place(i: number): number { return this.cfg.grid ? this.cfg.grid.indexOf(i) : i; }
  /** Grid slot of position p: [metres behind the line, lateral]. */
  slot(p: number): [number, number] {
    const gap = this.cfg.gap ?? (this.cfg.rolling ? 9.5 * 0.62 : 8.2), w = this.track.hw[0]!;
    return [8 + p * gap, (p % 2 === 0 ? -1 : 1) * Math.min(w * 0.45, 3.2)];
  }
  private grid(): void {
    this.entrants.forEach((_, i) => {
      if (this.cfg.mode !== "race") { this.enter(i, this.track.length - 320 - i * 0.01, 45); return; }
      const [back, d] = this.slot(this.place(i));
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

  /** The whole car is over the white line, on the kerb or beyond it. */
  private over(i: number): boolean { const c = this.cars[i]!, t = this.track, k = c.loc.i; return !t.bowl[k] && Math.abs(c.loc.d) - this.spec.hx > t.hw[k]!; }
  /** The whole car is beyond the kerb. As long as a part of it is on there, it is on the circuit. */
  outside(i: number): boolean { const c = this.cars[i]!, t = this.track, k = c.loc.i; return !t.bowl[k] && Math.abs(c.loc.d) - this.spec.hx > t.hw[k]! + Math.max(0.78, 0.85 * (c.loc.d > 0 ? t.wideR : t.wideL)[k]!); }
  /** Why car i may be put back on the road. Null: it has to drive on by itself. */
  stranded(i: number): Stranded | null {
    const c = this.cars[i]!, st = this.st[i]!; if (this.phase !== "run" || st.out || st.finished || st.pit.at === SERVICE || this.held(i) > 0 || (this.cfg.hold && this.time < this.cfg.hold)) return null;
    if (c.wreck || c.roof || c.dmg.susp.some((x) => x >= 1)) return "wreck";
    if (this.time - st.movedT > BACK.after) return "stuck";
    if (st.pit.at === ROAD && this.outside(i)) return "off";
    qRotate(c.q, 0, 0, -1, nose); return nose.x * c.loc.tx + nose.z * c.loc.tz < -0.2 ? "wrong" : null;
  }
  /** Seconds until a car that was put back may drive. */
  held(i: number): number { return Math.max(0, this.st[i]!.ghostUntil - BACK.air - this.time); }
  /** A driver asks to be put back. False: there is no reason to. */
  callRescue(i: number): boolean { if (!this.stranded(i)) return false; this.rescue(i); return true; }
  /**
   * Puts a stranded car back where it left the road, never further on, and before that place if it was fast. It stands there for a moment, so that this is no way to save time,
   * and never drives through the cars in front of it, so that it is no way to win places either.
   */
  rescue(i: number): void {
    const c = this.cars[i]!, st = this.st[i]!;
    if (st.out || st.finished || this.phase !== "run") return;
    const t = this.track, lane = st.pit.at !== ROAD && t.pit, away = !lane && this.outside(i), far = lane || this.cfg.mode !== "race" ? 0 : Math.max(0, c.speed - BACK.slow) * BACK.run, s = mod(c.loc.s + (away ? Math.min(0, st.onAt - st.prog) : 0) - far, t.length), dmg = c.dmg, wear = c.wear, temp = c.temp;
    place(c, t, s, lane ? lane.side * (t.hw[c.loc.i]! + pathO(lane, pitU(t, s))) : sample(t, this.line.d, s), 0);
    c.dmg = dmg; c.wear = wear; c.temp = temp;
    // Whoever plays alone gets lost wheels bolted back on, crooked. The way back to full speed still leads through the pits.
    if (this.cfg.gentle && !this.cfg.real && !this.ai[i]) dmg.susp.forEach((x, w) => { dmg.susp[w] = Math.min(x, 0.6); });
    // Outside a race there is nothing to lose but the lap: the reset comes with a sound car.
    if (this.cfg.mode !== "race" && !this.ai[i]) c.dmg = noDamage();
    st.ghostUntil = this.time + BACK.stand + BACK.air; st.valid = false; st.stuckT = 0; st.wrongT = 0; st.offT = 0;
    const a = this.ai[i]; if (a) { a.off = 0; a.want = 0; }
  }
  /** Practice only: puts a car somewhere else, as if it had just come out. */
  put(i: number, s: number, d: number, speed: number): void { const c = this.cars[i]!, st = this.st[i]!, L = this.track.length; place(c, this.track, s, d, speed); st.lastS = c.loc.s; st.prog = c.loc.s - L; Object.assign(st, { cut: null, movedT: this.time, onAt: st.prog, onT: this.time, lap: 0, valid: true, sectors: [], sector: 0, offT: 0, stuckT: 0, lapStart: this.time }); }
  /** Practice only: a new car on the spot. */
  repair(i: number): void { const c = this.cars[i]!; c.dmg = noDamage(); c.wear = [0, 0, 0, 0]; c.wreck = false; this.st[i]!.out = false; }

  /** Tells the crew (0 cancels). Only while the car is still on the road. */
  private book(i: number, want: number): void { const q = this.st[i]!.pit; if (q.at === ROAD && this.track.pit) q.want = orders(this.cfg.wet, this.cfg.car).includes(want) ? want : 0; }
  /** The AI's race: the planned stop, or an extra one when the car is too broken to be worth driving. */
  private strategy(i: number): void {
    const st = this.st[i]!, q = st.pit, c = this.cars[i]!, left = this.cfg.laps - st.lap; if (q.at !== ROAD || q.want || this.cfg.mode !== "race" || st.lap < 1 || left < 1) return;
    const slowly = this.pace.phase === CALLED || this.pace.phase === LEADING, due = q.stops < this.stops && (slowly || st.lap >= this.plan[i]![q.stops]!), D = c.dmg, slow = this.line.time * (0.1 * D.front + 0.05 * D.rear + 0.03 * (D.left + D.right) + (D.wingF ? 0.03 : 0) + (D.wingR ? 0.04 : 0) + 0.05 * D.susp.reduce((a, x) => a + x, 0));
    if (!due && slow * left < this.pitLoss + 12) return;
    // Soft tyres as long as they will last to the flag or the next stop.
    const until = q.stops + 1 < this.stops ? this.plan[i]![q.stops + 1]! - st.lap : left, used = Math.max(Math.max(...c.wear) / Math.max(1, st.lap - 0.5), (0.31 * (this.stops + 1)) / this.cfg.laps); q.want = this.cfg.wet ? WET + 1 : until * used < 0.28 && this.cfg.car !== "volt" ? 2 : 1;
  }
  /** One car's way through the pits, for one tick. */
  private pitStep(i: number): void {
    const t = this.track, P = t.pit!, c = this.cars[i]!, st = this.st[i]!, q = st.pit, u = pitU(t, c.loc.s), o = pitO(t, c.loc.i, c.loc.d), now = this.time, say = (what: "in" | "box" | "go" | "out") => { if (!this.remote) this.events.push({ t: now, type: "pit", car: i, what, sec: q.total, tyre: q.want - 1 }); };
    if (q.at === ROAD) {
      if (u < P.a || u > P.a + 30 || o < P.wall) return; q.at = LANE_IN; q.late = false; if (!q.want) { q.want = this.cfg.wet ? WET + 1 : 1; q.late = true; } say("in");
      if (c.speed > PIT_LIMIT + 1.2 && this.cfg.steward && this.cfg.mode === "race" && !st.finished && !this.remote) this.punish(i, 5, "speeding"); return;
    }
    if (q.at === LANE_IN) {
      if (Math.abs(u - boxU(P, i)) < 3.2 && Math.abs(o - P.box) < 1.9 && c.speed < 0.6 && !st.finished) { const r = rng(this.cfg.seed + i * 977 + q.stops * 31); q.total = stopTime(this.cfg.car, c.dmg) + Math.abs(u - boxU(P, i)) * 0.4 + (q.late ? 2 : 0) + (this.ai[i] ? r() * 1.2 - 0.4 : 0); q.t = q.total; q.at = SERVICE; say("box"); }
      else if (u > P.c || (u < P.w0 - 20) || o < P.wall - 1) { q.at = LEAVING; q.t = 9; q.want = 0; }
    } else if (q.at === SERVICE) {
      q.t -= DT; if (q.t > 0) return;
      c.tyre = q.want - 1; c.wear = [0, 0, 0, 0]; c.temp = [80, 80, 80, 80]; const e = c.dmg.engine; c.dmg = noDamage(); c.dmg.engine = e; c.wreck = false; if (this.cfg.car === "volt") this.sp[i]!.energy = Math.min(1, this.sp[i]!.energy + VOLT_CHARGE);
      q.stops++; say("go"); q.want = 0; q.at = LEAVING; q.t = 0;
    } else {
      q.t += DT; if (u < P.len - 12 && u > P.w0 - 30 && !(u > P.w1 && o < -1.2)) return;
      q.at = ROAD; q.t = 0; say("out"); const a = this.ai[i]; if (a) { a.off = c.loc.d - sample(t, this.line.d, c.loc.s); a.want = a.off; a.side = 0; }
    }
  }
  /** Is car i held to the speed limit? */
  limited(i: number): boolean { const t = this.track, q = this.st[i]!.pit; if (q.at === ROAD || !t.pit) return false; const u = pitU(t, this.cars[i]!.loc.s); return u > t.pit.a - 1 && u < t.pit.c; }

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

  /** Cars that are left out of a tick. Only a client that drives forward again after a rewind has any, see predict.ts. */ rest: Uint8Array | null = null;
  step(): void {
    const t = this.track, cfg = this.cfg, n = this.cars.length, rest = this.rest;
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
    const V = this.view; V.time = this.time; V.racing = running; if (this.tick % 4 === 0 && running && cfg.mode === "race" && n > 1 && !this.remote) { const p = (this.far ??= new Array<number>(n).fill(0)); for (let i = 0; i < n; i++) p[i] = this.st[i]!.prog; V.prog = p; } V.lapsLeft = cfg.laps - (this.st[this.order[0]!]?.lap ?? 0); if (this.raceEnergy > 0 && this.tick % 4 === 0) { V.left = this.st.map((_, i) => this.left(i)); V.lap = this.st.map((q) => q.lap); }
    if (this.tick % 8 === 0) wakes(this.cars);
    const think = this.tick % 4 === 0; if (this.safety && running) this.caution(); const slow = this.pace.phase !== GREEN;
    if (slow && think) for (let i = 0, first = this.leader(); i < n; i++) this.caps[i] = capFor(this.pace, i, first, t, this.line, this.cars, V.pit, this.gone);
    V.hold = slow ? this.caps : undefined;
    for (let i = 0; i < n; i++) {
      if (rest?.[i]) continue;
      const c = this.cars[i]!, st = this.st[i]!, a = this.ai[i], home = !a && st.finished > 0 && !st.out, p = home ? (this.pilot[i] ??= newAi(cfg.seed + i, 0.35, 0.2, 1)) : a;
      if (p && think) { if (a && t.pit) this.strategy(i); const out = pitting(i, V) ? drivePit(i, V, p.out) : driveAi(p, i, V, DT * 4); if (a) this.ctl[i] = out; }
      let u = home ? p!.out : this.ctl[i]!; const q = st.pit;
      if (t.pit && !a) { this.book(i, u.pit); if (this.assists[i]!.pit && running && !st.finished && pitting(i, V)) u = drivePit(i, V, { ...u }); }
      const still = !running || q.at === SERVICE || this.held(i) > 0 || !!(cfg.hold && this.time < cfg.hold); if (still || st.out) u = HOLD;
      else if (q.at !== ROAD && this.limited(i) && c.vx > PIT_LIMIT - 0.4) u = { ...u, throttle: 0, brake: Math.max(u.brake, c.vx > PIT_LIMIT + 0.5 ? 0.3 : 0) };
      else if (st.finished && p) { u.throttle = Math.min(u.throttle, 0.35); }
      else if (slow && q.at === ROAD && !st.finished) u = rein(u, c, this.caps[i]!);
      if (c.dmg.engine >= 1) u = { ...u, throttle: 0 };
      const before = st.lastS;
      c.impacts.length = 0;
      stepVehicle(c, t, u, home ? FULL_ASSISTS : this.assists[i]!);
      if (still || c.speed >= 2) st.movedT = this.time;
      if (!running) continue;
      const crossed = this.progress(i, before); if (q.at !== ROAD || !this.over(i)) { st.onAt = st.prog; st.onT = this.time; } if (t.pit && !st.out) this.pitStep(i);
      if (a && !st.finished && !st.out) this.fail(i);
      if (st.pos === 1 && !st.finished && !st.out) st.led += DT;
      if (!st.finished && !st.out) stepSpecial(this.sp[i]!, c, this.zones, u.boost, st.pos > 1 ? this.gap(i, 1) : Infinity, crossed, !slow && (cfg.mode === "race" ? st.lap > 1 && !cfg.wet : true), this.raceEnergy, DT);
      else { c.powerMul = 1; c.dragMul = 1; c.dfMul = 1; c.extraF = 0; c.suck = 0; }
      if (cfg.steward && !a) this.watch(i); else if (st.cut) /* Somebody else drives on. */ this.settle(i);
      this.health(i);
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (rest && (rest[i] || rest[j])) continue;
      if ((this.ghost[i] || this.ghost[j]) && !this.meets(i, j) && !this.meets(j, i)) continue;
      const dv = collide(this.cars[i]!, this.cars[j]!, i, j);
      if (dv > 0.8) this.contact(i, j, dv);
    }
    if (slow && (this.pace.phase === LEADING || (this.pace.phase === HOME && this.pace.t < 3))) for (let i = 0; i < n; i++) if (!this.ghost[i] && !this.st[i]!.out) collide(this.safety!, this.cars[i]!, -1, i);
    if (this.tick % 12 === 0 && running && !rest) this.rank();
    if (this.phase === "run" && !this.remote) this.finishCheck();
  }

  /** Car i was put back and drives again: air for whoever comes from behind, but it doesn't get through a slower car in front. */
  private meets(i: number, j: number): boolean {
    const a = this.cars[i]!, b = this.cars[j]!, now = this.time; if (!this.ghost[i] || /* It stays a ghost while cars overlap. */ now >= this.st[i]!.ghostUntil + 6 || now < this.st[j]!.ghostUntil || this.cfg.noContact || this.st[j]!.out || this.held(i) > 0) return false;
    return loopDiff(b.loc.s, a.loc.s, this.track.length) > (a.spec.hz + b.spec.hz) * 0.4 && a.v.x * a.loc.tx + a.v.z * a.loc.tz > b.v.x * b.loc.tx + b.v.z * b.loc.tz + 0.3 && !this.pitGhost(i) && !this.pitGhost(j);
  }

  /** In one race out of three somebody's machine gives up: an engine, or a wheel. */
  private doom(): Race["fate"] { const d = this.dice, AI = this.entrants.flatMap((e, i) => (e.ai ? [i] : [])), L = this.cfg.laps * this.track.length, a = d(), b = d(), c = d(), w = d(); return this.safety && AI.length > 5 && a < 0.35 && L > 9000 ? { car: AI[Math.floor(b * AI.length)]!, at: Math.max(2500, L * (0.15 + 0.5 * c)), engine: w < 0.45 } : null; }
  private fail(i: number): void {
    const F = this.fate; if (!F || F.car !== i || this.remote || this.st[i]!.prog < F.at || this.st[i]!.pit.at !== ROAD || this.pace.phase !== GREEN) return; const c = this.cars[i]!, D = c.dmg;
    if (F.engine) { D.engine = 1; if (c.vx < 11) { this.st[i]!.out = true; this.events.push({ t: this.time, type: "out", car: i }); this.incident(i); } } else if (c.vx > 30) D.susp[c.loc.d > 0 ? 1 : 0] = 1;
  }
  private readonly gone = (i: number): boolean => this.st[i]!.out || this.ghost[i]!;
  /** The first car of the race that is out on the road. */
  private leader(): number { for (const i of this.order) if (!this.st[i]!.finished && inFile(this.cars[i]!, this.st[i]!.pit, this.st[i]!.out)) return i; return -1; }
  /** Metres the leader still has to go. */
  private get togo(): number { return this.cfg.laps * this.track.length - (this.st[this.order[0]!]?.prog ?? 0); }
  /** Something happened that race control has to look at. */
  private incident(i: number): void {
    const p = this.pace, L = this.track.length * this.cfg.laps; if (!this.safety || this.remote || p.phase !== GREEN || p.due >= 0 || this.winnerAt || this.elapsed < 14 || this.time - p.since < 40 || p.calls >= (L > 45000 ? 3 : 2) || this.togo < Math.max(6000, this.track.length * 0.35)) return;
    if (this.dice() < 0.85) { p.due = 2.2; p.at = this.cars[i]!.loc.s; }
  }
  /** One tick of the safety car: out, in front, home. Everything about when is the server's to say. */
  private caution(): void {
    const p = this.pace, t = this.track, now = this.time, cfg = this.cfg; this.mess = Math.max(0, this.mess - DT * 0.35);
    if (p.phase === GREEN) {
      if (this.remote || p.due < 0 || (p.due -= DT) > 0) return; const i = this.leader(); p.due = -1; if (i < 0 || this.togo < 5000) return; const c = this.cars[i]!;
      p.phase = CALLED; p.t = 0; p.calls++; p.gate = -1; p.s = mod(c.loc.s + clamp(c.vx * (cfg.real ? 4.5 : 3.2), cfg.real ? 240 : 130, cfg.real ? 340 : 290), t.length); p.v = ownSpeed(t, this.line, p.s); this.events.push({ t: now, type: "safety", what: "out", at: p.at }); rail(this.safety!, t, this.line, p); return;
    }
    const i = this.leader(), ahead = i < 0 ? 0 : mod(p.s - this.cars[i]!.loc.s, t.length); drivePace(p, t, this.line, ahead > t.length * 0.6 ? 0 : ahead, DT); rail(this.safety!, t, this.line, p); if (this.remote) return;
    if (i < 0) { this.restart(); return; }
    if (p.phase === CALLED && (ahead < 65 || p.t > 15)) { p.phase = LEADING; p.t = 0; }
    else if (p.phase === LEADING && this.tick % 48 === 0 && p.t > 11 && (p.t > 36 || this.togo < 3600 || this.together())) { p.phase = HOME; p.t = 0; p.gate = findGate(t, this.cars[i]!.loc.s + 270); this.gateAt = this.st[i]!.prog + mod(p.gate - this.cars[i]!.loc.s, t.length); this.events.push({ t: now, type: "safety", what: "in", at: p.gate }); }
    else if (p.phase === HOME && (p.t > 45 || this.st[i]!.prog >= this.gateAt)) this.restart();
  }
  private restart(): void { const p = this.pace; p.phase = GREEN; p.t = 0; p.since = this.time; this.mess = 0; this.events.push({ t: this.time, type: "safety", what: "green", at: Math.max(0, p.gate) }); p.gate = -1; }
  /** Is the field a queue yet? Everybody with hands on a wheel, and seven in ten of all who are not half a lap away. */
  private together(): boolean {
    const L = this.track.length, back = this.cars.map((c, i) => ({ i, b: mod(this.pace.s - c.loc.s, L) })).filter((x) => x.b < L * 0.55 && !this.st[x.i]!.finished && inFile(this.cars[x.i]!, this.st[x.i]!.pit, this.st[x.i]!.out)).sort((a, b) => a.b - b.b); let last = 0, n = 0; for (const x of back) { if (x.b - last > 50) break; last = x.b; n++; }
    return n >= back.length * 0.7 && back.slice(n).every((x) => this.ai[x.i]);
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
      const cut = st.cut, g = this.cfg.mode !== "race" && cut && !cut.free ? this.gained(i) : 0, sly = g >= CUT.pay || (!!cut?.wide && g > CUT.least);
      if (st.lap > 0 || this.cfg.mode === "race") {
        if (st.lap > 0) {
          const time = now - st.lapStart, done = st.sectors.reduce((a, b) => a + b, 0);
          st.sectors[2] = time - done;
          st.last = time;
          if (sly) st.valid = false; const best = st.valid && time < st.best;
          if (best) { st.best = time; st.bestAt = now; st.bestSectors = st.sectors.slice(); }
          this.events.push({ t: now, type: "lap", car: i, time, lap: st.lap, valid: st.valid, best });
          if (best && time < this.fastest) { this.fastest = time; if (st.lap > 1 || this.cfg.mode !== "race") this.events.push({ t: now, type: "fastest", car: i, time }); }
        }
      }
      st.lap = lapNow; st.lapStart = st.lap === 1 && this.cfg.mode === "race" ? this.startAt : now;
      // Whoever cuts the last corner takes the speed into the next lap.
      st.valid = !sly; if (sly) this.events.push({ t: now, type: "limits", car: i, what: "lap", sec: 0 });
      st.sectors = []; st.sector = 0;
      if (this.cfg.mode === "race" && (st.lap > this.cfg.laps || this.winnerAt > 0)) {
        st.finished = now; if (!this.winnerAt) this.winnerAt = now;
        if (st.cut) this.settle(i); const owed = this.stops - st.pit.stops; if (owed > 0 && !this.remote) this.punish(i, NO_STOP * owed, "no-stop");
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
    for (const im of c.impacts) if (im.other < 0 && im.dv > 1.5) { st.touchedT = this.time; this.events.push({ t: this.time, type: "hit", car: i, other: im.other, dv: im.dv }); this.shaken(i, im.dv); }
    const kind = this.cfg.gentle && !this.ai[i];
    if (c.roof && kind && !c.wreck) { st.stuckT += DT; if (st.stuckT > 1.4 && !this.remote) this.rescue(i); } else if (!this.ai[i]) st.stuckT = 0;
    if ((c.wreck || (c.roof && !kind)) && this.cfg.mode === "race" && !st.finished) { st.out = true; this.events.push({ t: this.time, type: "out", car: i }); if (Math.abs(c.loc.d) < this.track.hw[c.loc.i]! + 14) this.incident(i); return; }
    if (this.ai[i] && !st.finished) {
      st.stuckT = c.speed < 3 && !this.held(i) && this.elapsed > 4 && (st.pit.at === ROAD || st.pit.at === LANE_IN) ? st.stuckT + DT : 0;
      const facing = c.v.x * c.loc.tx + c.v.z * c.loc.tz < -2;
      if (st.stuckT > 3 || (facing && (st.stuckT += DT * 2) > 3)) this.rescue(i);
    }
    this.ghost[i] = !!this.cfg.noContact || this.time < st.ghostUntil || this.pitGhost(i) || (this.ghost[i]! && this.overlapping(i));
  }
  /** Adds up what has just been hit: a pile-up calls the safety car even if everybody drives on. */
  private shaken(i: number, dv: number): void { if (dv > 5) { this.mess += Math.min(1.1, dv / 13); if (this.mess > 2.3) { this.mess = 0; this.incident(i); } } }
  /** Nobody can park in somebody's way: cars pass through each other in the lane. */
  private pitGhost(i: number): boolean { const t = this.track, P = t.pit, c = this.cars[i]!; if (!P) return false; if (inLane(t, c.loc.s, c.loc.i, c.loc.d)) return true; if (this.st[i]!.pit.at === ROAD) return false; const u = pitU(t, c.loc.s); return u > P.a - 30 && u < P.c + 60 && pitO(t, c.loc.i, c.loc.d) > 0; }
  private overlapping(i: number): boolean {
    const a = this.cars[i]!.p;
    return this.cars.some((o, j) => j !== i && !this.st[j]!.out && len2(o.p.x - a.x, o.p.z - a.z) < 6);
  }

  /** Rules that watch people, not the AI: track limits, wrong way, repeated contact. */
  private watch(i: number): void {
    const c = this.cars[i]!, st = this.st[i]!, t = this.track;
    if (st.finished || st.out) return;
    const along = c.v.x * c.loc.tx + c.v.z * c.loc.tz, slow = this.pace.phase !== GREEN || st.pit.at !== ROAD, race = this.cfg.mode === "race";
    const over = this.over(i) && /* On the way to the pits. */ !(t.pit && (st.pit.at !== ROAD || st.pit.want > 0) && c.loc.d * t.pit.side > 0 && pitU(t, c.loc.s) > -60);
    if (over && (!st.cut || st.cut.on)) this.leave(i); else if (!over && st.cut && !st.cut.on) this.rejoin(i);
    if (over && this.outside(i)) {
      st.offT += DT; if (st.cut) st.cut.wide = true;
      if (st.offT > 0.18 && st.offT - DT <= 0.18 && !st.cut?.free && c.speed > (this.spec.id === "kart" ? 7 : 18)) { st.valid = false; st.offs++; if (!race && !this.cfg.lapless) this.events.push({ t: this.time, type: "limits", car: i, what: "lap", sec: 0 }); }
    } else st.offT = 0;
    if (!st.cut && !slow && this.time - st.touchedT > 3 && this.elapsed > 15 && !this.held(i)) st.form += (clamp(along / Math.max(3, sample(t, this.line.v, c.loc.s)), 0.6, 1) - st.form) * (DT / 25);
    const cut = st.cut;
    if (cut?.on) {
      const past = this.time - cut.backT;
      if (!cut.told && past > 0.25) { const g = this.gained(i); if (g + (cut.wide ? st.owed : 0) >= CUT.pay) { cut.told = true; if (race) this.events.push({ t: this.time, type: "limits", car: i, what: "gain", sec: g }); else if (st.valid) { st.valid = false; if (!this.cfg.lapless) this.events.push({ t: this.time, type: "limits", car: i, what: "lap", sec: 0 }); } } }
      if (past > CUT.time || slow) this.settle(i);
    }
    st.wrongT = along < -6 ? st.wrongT + DT : Math.max(0, st.wrongT - DT * 2);
    if (st.wrongT > 4 && this.cfg.mode === "race") { st.wrongT = 0; st.blame += 30; this.judge(i, "wrong-way"); }
    st.clean += Math.max(0, along) * DT;
    st.blame = Math.max(0, st.blame - Math.max(0, along) * DT * 0.0035);
  }
  /** Seconds the ideal line needs from one point of the race to another. */
  private ideal(from: number, to: number): number { const { n, ds, length } = this.track, C = this.clock, at = (p: number): number => { const s = mod(p, length) / ds, k = Math.min(n - 1, Math.floor(s)); return Math.floor(p / length) * C[n]! + C[k]! + (C[k + 1]! - C[k]!) * (s - k); }; return at(to) - at(from); }
  /** The last wheel is off the road: note where, when, and who was in front. */
  private leave(i: number): void {
    const st = this.st[i]!, c = this.cars[i]!, free = st.onT - st.pushT < CUT.push && (!st.pushD || st.pushD === Math.sign(c.loc.d));
    // Out again before the last time was settled: what that was worth goes on the new account. Unless somebody else did it.
    if (st.cut && free) this.settle(i); const old = st.cut, kept = old ? this.gained(i) : 0;
    const back = mod(Math.floor(mod(st.onAt, this.track.length) / MARK) - 6, this.nMarks), t0 = this.marks[i]![back]!, from = st.onAt - mod(st.onAt - (back + 1) * MARK, this.track.length), early = !old && t0 > 0 && st.onT - t0 < 15 ? clamp(this.ideal(from, st.onAt) - (st.onT - t0), 0, 0.6) : 0;
    st.cut = { at: st.onAt, t: st.onT, on: false, back: 0, backT: 0, early, kept, free, wide: !!old?.wide, told: !!old?.told, ahead: this.cars.flatMap((o, j): [number, number][] => { const d = this.st[j]!.prog - st.prog, gap = d / Math.max(10, o.speed); return j !== i && /* Whoever was alongside is nobody to overtake. */ d > 5 && gap < 4 && this.fair(j) ? [[j, gap]] : []; }) };
  }
  /** A car on the road that drives its race: not spun, not in the pits, not in trouble. */
  private fair(j: number): boolean { const c = this.cars[j]!, s = this.st[j]!; return !s.out && !s.finished && s.pit.at === ROAD && this.time > s.ghostUntil && this.time - s.touchedT > 1.5 && !this.outside(j) && c.v.x * c.loc.tx + c.v.z * c.loc.tz > 0.45 * sample(this.track, this.line.v, c.loc.s); }
  private rejoin(i: number): void { const st = this.st[i]!, c = st.cut; if (!c) return; if (c.free) { st.cut = null; return; } c.on = true; c.back = st.prog; c.backT = this.time; c.ahead = c.ahead.filter(([j]) => this.st[j]!.prog < st.prog && this.fair(j)); }
  /** Seconds this way was quicker than the quickest one on the road, or than the cars it led past. */
  private gained(i: number): number {
    const st = this.st[i]!, c = st.cut!, on = c.on; let g = this.ideal(c.at, on ? c.back : st.prog) - ((on ? c.backT : this.time) - c.t);
    // On the road again the speed from outside still pays, and so did not braking on the way in. Neither counts for more than the way outside itself. Driving slower than usual gives time back.
    const way = on ? this.ideal(c.back, st.prog) : 0, took = on ? this.time - c.backT : 0; if (g > CUT.least) g += Math.min(g, c.early + Math.max(0, way - took)); g += c.kept + Math.min(0, way / clamp(st.form, 0.75, 1) - took);
    if (on) for (const [j, gap] of c.ahead) { const o = this.st[j]!, d = st.prog - o.prog; if (d > 0 && !o.out && o.pit.at === ROAD) g = Math.max(g, gap + d / Math.max(10, this.cars[j]!.speed)); }
    return g;
  }
  /** What the way round outside was worth, and what it costs. */
  private settle(i: number): void {
    const st = this.st[i]!, c = st.cut!, g = c.free ? 0 : this.gained(i); st.cut = null; if (this.cfg.mode !== "race") return;
    if (g > (c.wide ? CUT.least : CUT.pay)) { st.owed += g; if (st.owed >= CUT.pay) { this.punish(i, cutCost(st.owed), "limits"); st.owed = 0; } else this.events.push({ t: this.time, type: "limits", car: i, what: "small", sec: g }); } else if (c.told) this.events.push({ t: this.time, type: "limits", car: i, what: "even", sec: 0 });
  }
  private punish(i: number, sec: number, why: Fault): void { this.st[i]!.penalty += sec; this.events.push({ t: this.time, type: "penalty", car: i, sec, why }); }

  /** Who caused it? The car that drove into the other one: from behind, or by moving across. */
  private contact(i: number, j: number, dv: number): void {
    const a = this.cars[i]!, b = this.cars[j]!, now = this.time;
    const A = this.st[i]!, B = this.st[j]!;
    if (now - A.touchedT > 0.5 || now - B.touchedT > 0.5) this.events.push({ t: now, type: "hit", car: i, other: j, dv }); this.shaken(i, dv);
    const f = faultShare(a, b, this.track.length);
    if (this.cfg.steward && this.cfg.mode === "race") {
      for (const [k, s, share] of [[i, A, f], [j, B, 1 - f]] as const) {
        if (this.ai[k] || share < 0.62 || now - s.touchedT < 0.8) continue;
        // One crash is an accident, however hard. It takes several to be thrown out, and never one touch in a tight field.
        const ram = dv > 14 && share > 0.85, add = Math.min(this.cfg.gentle ? 26 : ram ? 70 : 45, dv * dv * (this.cfg.gentle ? 0.16 : 0.4) * share * (share > 0.85 ? 1.3 : 1));
        if (add < (this.cfg.gentle ? 5 : 4)) continue;
        s.blame += add; s.faults++;
        this.judge(k, ram ? "ramming" : "contact");
      }
    }
    // Who was pushed, and to which side. Whoever drove into the other one was not.
    const dd = b.loc.d - a.loc.d, side = Math.abs(dd) > (a.spec.hx + b.spec.hx) * 0.5 ? Math.sign(dd) : 0;
    if (f < 0.62) { A.pushT = now; A.pushD = -side; } if (1 - f < 0.62) { B.pushT = now; B.pushD = side; }
    A.touchedT = now; B.touchedT = now;
  }
  private judge(i: number, why: Fault): void {
    const s = this.st[i]!;
    if (this.cfg.gentle) { if (s.blame > 44) { this.punish(i, 5, why); s.blame *= 0.35; } else if (s.blame > 12) this.events.push({ t: this.time, type: "warning", car: i, why }); return; }
    if (s.blame > 100) { s.dq = true; s.out = true; this.events.push({ t: this.time, type: "dq", car: i, why }); }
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
        if (lost !== c && !S[lost]!.out) this.events.push({ t: this.time, type: "pass", car: c, other: lost, pos: p + 1 }); if (s.lap >= this.cfg.laps) s.late++;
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
const nose = v3();
const HOLD: Controls = { ...noControls(), brake: 1, hand: 1 };
/** Behind the safety car every car minds its own speed, whoever drives it: less gas near the limit, a little brake above it. */
const rein = (u: Controls, c: Vehicle, cap: number): Controls => { const over = c.vx - cap; return { ...u, boost: false, throttle: over > 0.4 ? 0 : Math.min(u.throttle, clamp(0.24 - over * 0.5, 0, 1)), brake: over > 0.7 ? Math.max(u.brake, clamp(over * 0.055, 0.06, 0.5)) : u.brake }; };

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
