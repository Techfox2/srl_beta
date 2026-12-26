/**
 * The SRL Racing Licence. Three tests for every class of car, races that end without a scratch, and points against you for contact
 * you caused. Only rules in here: the server keeps to them for accounts, the game itself for whoever plays alone.
 */
import { newAi, driveAi, type AiDriver } from "./ai.ts";
import { leagueField, referenceLap, STAGES } from "./career.ts";
import { specOf } from "./cars.ts";
import { getTrack } from "./catalog.ts";
import { clamp, clamp01, hashString, lerp } from "./math.ts";
import type { Entrant, Fault, Race, RaceConfig, RaceEvent } from "./race.ts";
import type { Drive } from "./rating.ts";
import { askew, type Cone, towards } from "./school.ts";
import { rollingStart, sample, type TimeOfDay } from "./track.ts";
import { DT, type Controls, type Vehicle } from "./vehicle.ts";

export type Kind = "control" | "pace" | "traffic";
/** What the examiner writes down while you drive. n: which cone, how many laps, how many contacts, which mark. */
export type Remark = "go" | "cone" | "side" | "lap" | "off" | "hit" | "over";
/** Why it was not enough. */
export type Why = "" | "cones" | "off" | "box" | "slow" | "few" | "hit" | "out" | "gone";
export interface Test {
  id: string; /** Which class it belongs to: the series of the career. */ cls: string; kind: Kind; car: string; track: string; wet: boolean; time?: TimeOfDay; laps: number; /** Others on the road. */ others: number;
  /** What a pass, a merit and a distinction ask for: seconds, seconds a lap, or places gained. */ marks: readonly [number, number, number];
}
export const MARKS = ["Not passed", "Pass", "Merit", "Distinction"] as const;
/** Every cone that is touched or passed on the wrong side costs this much, s, and the third one ends the test. */
export const PER_CONE = 2, CONES = 3;
/** Clean laps the clock wants to see, and how many laps there are to drive them. */
export const CLEAN_LAPS = 2, TRIES = 4;
/** So many contacts of your own making end the test in traffic. */
export const CONTACTS = 2;

/** Each class: where you go round the cones, where the clock runs, and where the others are. The numbers are the marks. */
interface Plan { cones: [string, TimeOfDay?]; gap: number; secs: [number, number, number]; pace: [string, TimeOfDay | "wet" | undefined]; /** How much slower than a league driver the clock allows a lap to be. */ slack: [number, number, number]; road: [string, number, TimeOfDay?]; car?: string }
const PLAN: Record<string, Plan> = {
  stock: { cones: ["fernhallow-park", "dusk"], gap: 28, secs: [36, 26, 20], pace: ["fernhallow-park", "dusk"], slack: [0.14, 0.085, 0.035], road: ["proving-oval", 6] },
  cup: { cones: ["copperbeck-ridge", "day"], gap: 26, secs: [35, 25, 19.5], pace: ["port-vellamy", undefined], slack: [0.125, 0.075, 0.03], road: ["fernhallow-park", 2, "day"] },
  gt: { cones: ["port-vellamy", "dusk"], gap: 26, secs: [34.5, 24.5, 19], pace: ["copperbeck-ridge", "day"], slack: [0.11, 0.065, 0.025], road: ["fernhallow-park", 2, "dusk"] },
  formula: { cones: ["nordlys-ring", undefined], gap: 28, secs: [35, 25, 19], pace: ["fernhallow-park", "night"], slack: [0.1, 0.06, 0.02], road: ["brinecliff-speedway", 7, "day"], car: "formula-oval" },
  volt: { cones: ["port-vellamy", "night"], gap: 26, secs: [34, 24, 18.5], pace: ["fernhallow-park", "dusk"], slack: [0.095, 0.055, 0.015], road: ["copperbeck-ridge", 2, "night"] },
  proto: { cones: ["fernhallow-park", "dawn"], gap: 28, secs: [35, 25, 19], pace: ["halden-docks", "wet"], slack: [0.095, 0.055, 0.015], road: ["fernhallow-park", 3, "night"] },
  zenith: { cones: ["seven-isles", undefined], gap: 33, secs: [36, 26, 20], pace: ["ljosfjord", undefined], slack: [0.095, 0.055, 0.015], road: ["cinder-rim", 2] },
};
/** The others in traffic: how quick the last and the first of them are, and the metres between them. Every one is a little quicker than the one behind, so there is always somebody to catch. */
const SLOW = -1, QUICK = 0.2, APART = 38;
export const CLASSES: readonly string[] = STAGES.map((s) => s.id);
/** Formula cars on ovals are formula cars. */
export const classOf = (car: string): string => (car === "formula-oval" ? "formula" : car);
const lazy = <T>(f: () => T): (() => T) => { let v: T | undefined; return () => (v ??= f()); }, tenth = (x: number): number => Math.round(x * 10) / 10;
const ALL = lazy(() => CLASSES.flatMap((cls): Test[] => {
  const P = PLAN[cls]!, wet = P.pace[1] === "wet", ref = referenceLap(P.pace[0], cls, wet), light = (t: TimeOfDay | "wet" | undefined) => (t && t !== "wet" ? { time: t } : {});
  return [
    { id: `${cls}/control`, cls, kind: "control", car: cls, track: P.cones[0], wet: false, ...light(P.cones[1]), laps: 99, others: 0, marks: P.secs },
    { id: `${cls}/pace`, cls, kind: "pace", car: cls, track: P.pace[0], wet, ...light(P.pace[1]), laps: 99, others: 0, marks: P.slack.map((k) => tenth(ref * (1 + k))) as [number, number, number] },
    { id: `${cls}/traffic`, cls, kind: "traffic", car: P.car ?? cls, track: P.road[0], wet: false, ...light(P.road[2]), laps: P.road[1], others: 9, marks: [3, 5, 7] },
  ];
}));
export const tests = (): readonly Test[] => ALL();
export const testOf = (id: string): Test | undefined => ALL().find((t) => t.id === id);
export const testsFor = (cls: string): Test[] => ALL().filter((t) => t.cls === cls);

// --- The course of cones ------------------------------------------------------------------------------
export interface Course { /** Where the car stands, metres past the line. */ start: number; cones: Cone[]; /** Two cones to drive between: metres past the line, sideways, and from the middle to each of them. */ gate: { s: number; d: number; w: number }; /** Stop in here: from and to. */ box: [number, number] }
export function courseOf(T: Test): Course {
  const S = specOf(T.car)!, gap = PLAN[T.cls]!.gap, first = 56, last = first + gap * 4, gate = { s: last + 46, d: 2.5, w: S.hx + 0.8 }, a = gate.s + 96;
  return { start: 8, cones: [0, 1, 2, 3, 4].map((i) => ({ s: first + i * gap, d: 0, side: i % 2 ? -1 : 1 })), gate, box: [a, a + S.hz * 2 + 2.6] };
}
/** All cones that can be knocked over, the two of the gate at the end. */
export const conesOf = (K: Course): Cone[] => [...K.cones, { s: K.gate.s, d: K.gate.d - K.gate.w, side: 0 }, { s: K.gate.s, d: K.gate.d + K.gate.w, side: 0 }];
/** Metres past the line, also just before it. */
const past = (s: number, len: number): number => (s > len / 2 ? s - len : s);

/** Everything a race needs for this test. The driver is the first in the list and, where there are others, the last on the grid. */
export function raceOf(T: Test, me: { id: string; name: string; num: number }, hold = 0): { cfg: RaceConfig; entrants: Entrant[] } {
  const alone = T.kind !== "traffic", stage = CLASSES.indexOf(T.cls), n = T.others, F = leagueField(hashString(T.id), stage, 1, 1, me, 0.5);
  const them = F.slice(3, 3 + n).map((e, i): Entrant => ({ ...e, id: `x${i}`, ai: { skill: lerp(QUICK, SLOW, i / Math.max(1, n - 1)), nerve: 0.15, steady: 1 } }));
  return { entrants: [{ ...me, look: 0 }, ...them], cfg: { car: T.car, laps: T.laps, seed: hashString(T.id), mode: alone ? "practice" : "race", damage: alone ? 0 : 0.4, wet: T.wet, rolling: !alone && rollingStart(getTrack(T.track)), steward: true, gentle: true, ...(T.kind === "control" ? { lapless: true } : {}), ...(alone ? { hold } : { gap: APART, grid: [...them.map((_, i) => i + 1), 0] }) } };
}

// --- The examiner -------------------------------------------------------------------------------------
/** Sits beside the driver and writes. Runs wherever the race is decided: on the server for a licence that counts, in the game for one that stays at home. */
export class Examiner {
  readonly test: Test; readonly race: Race; readonly me: number; readonly course: Course | null; private readonly cones: Cone[];
  over = false; /** 0 not passed, then pass, merit, distinction. */ grade = 0; why: Why = "";
  /** Seconds, with what the cones cost. */ clock = 0; errors = 0; /** Cones: 0 ahead, 1 done, -1 touched, -2 passed on the wrong side. */ state: number[]; laps: number[] = []; contacts = 0; begun = false; /** The result in the unit of the marks. */ value = 0;
  private seen: number; private slow = 0;
  constructor(test: Test, race: Race, me = 0) {
    this.test = test; this.race = race; this.me = me; this.course = test.kind === "control" ? courseOf(test) : null; this.cones = this.course ? conesOf(this.course) : []; this.state = this.cones.map(() => 0); const L = race.track.length;
    if (this.course) race.put(me, this.course.start, 0, 0); else if (test.kind === "pace") race.put(me, L - 260, sample(race.track, race.line.d, L - 260), 0); this.seen = race.events.length;
  }
  private say(what: Remark, n = 0): void { this.race.events.push({ t: this.race.time, type: "exam", what, n, ...(what === "over" ? { why: this.why } : {}) }); }
  private end(grade: number, why: Why = ""): void { if (this.over) return; this.over = true; this.grade = grade; this.why = grade ? "" : why; this.say("over", grade); }
  /** The driver has gone, or somebody else holds the wheel: it does not count. */
  leave(): void { this.end(0, "gone"); }
  /** The car has begun to move, and was allowed to. */
  private off(c: Vehicle): boolean { return this.race.time > (this.race.cfg.hold ?? 0) && c.vx > 0.5; }
  private judge(v: number, clean = true): void { this.value = v; const M = this.test.marks, up = this.test.kind === "traffic", ok = (i: number) => (up ? v >= M[i]! : v <= M[i]!); this.end(clean && ok(2) ? 3 : clean && ok(1) ? 2 : ok(0) ? 1 : 0, up ? "few" : "slow"); }

  /** After every step of the race. */
  step(): void {
    if (this.over) return; const r = this.race, c = r.cars[this.me]!, list = r.events.slice(this.seen).filter((e) => "car" in e && e.car === this.me);
    if (r.time > (r.cfg.hold ?? 0) && c.speed < 0.5) { this.slow += DT; if (this.slow > 40 && r.phase === "run") this.end(0, "gone"); } else this.slow = 0;
    if (this.test.kind === "control") this.control(c); else if (this.test.kind === "pace") this.pace(list); else this.traffic(list); this.seen = r.events.length;
  }
  private control(c: Vehicle): void {
    const K = this.course!, S = c.spec, x = past(c.loc.s, this.race.track.length), front = x + S.hz - S.boxZ, rear = x - S.hz - S.boxZ, h = askew(c), ch = Math.cos(h), sh = Math.sin(h); if (!this.begun) { if (!this.off(c)) return; this.begun = true; this.say("go"); } this.clock += DT;
    this.cones.forEach((q, i) => {
      if (this.state[i]) return; const ds = q.s - x, dd = q.d - c.loc.d, along = ds * ch + dd * sh, side = dd * ch - ds * sh; if (Math.abs(side) < S.hx + 0.13 && along < S.hz - S.boxZ + 0.13 && along > -S.hz - S.boxZ - 0.13) { this.slip(i, -1); return; }
      if (ds < -S.hz - 0.4) { const ok = q.side ? -dd * q.side > 0 : Math.abs(c.loc.d - K.gate.d) < K.gate.w; if (ok) this.state[i] = 1; else if (q.side) this.slip(i, -2); else { this.state[i === this.cones.length - 1 ? i - 1 : i + 1] ||= 1; this.slip(i, -2); } }
    });
    if (this.over) return; if (Math.abs(c.loc.d) - S.hx > this.race.track.hw[c.loc.i]! + 0.8) { this.end(0, "off"); return; } if (this.clock > this.test.marks[0] + 12) { this.end(0, "slow"); return; }
    // The first moment the car stands with all of itself between the lines. Short of them there is still time to roll up.
    const [a, b] = K.box; if (front > b + 5 || (front > b + 0.05 && c.speed < 0.5)) this.end(0, "box"); else if (rear > a - 0.05 && c.speed < 0.5) this.judge(this.clock, this.errors === 0);
  }
  private slip(i: number, how: -1 | -2): void { this.state[i] = how; this.errors++; this.clock += PER_CONE; this.say(how === -1 ? "cone" : "side", i); if (this.errors >= CONES) this.end(0, "cones"); }
  private pace(list: RaceEvent[]): void {
    const st = this.race.st[this.me]!; if (!this.begun && this.off(this.race.cars[this.me]!)) { this.begun = true; this.say("go"); }
    for (const e of list) { if (e.type === "limits") this.say("off", st.lap); if (e.type !== "lap") continue; if (e.valid) { this.laps.push(e.time); this.say("lap", this.laps.length); } if (this.laps.length >= CLEAN_LAPS) { this.judge(this.laps.reduce((x, y) => x + y, 0) / this.laps.length); return; } if (e.lap >= TRIES) { this.end(0, "off"); return; } }
    this.clock = st.lap > 0 ? this.race.time - st.lapStart : 0; if (this.clock > this.test.marks[0] * 1.6) this.end(0, "slow");
  }
  private traffic(list: RaceEvent[]): void {
    const st = this.race.st[this.me]!; if (st.faults > this.contacts) { this.contacts = st.faults; this.say("hit", this.contacts); if (this.contacts >= CONTACTS) { this.end(0, "hit"); return; } } if (st.out) { this.end(0, "out"); return; }
    for (const e of list) if (e.type === "finish") this.judge(st.startPos - st.pos, this.contacts === 0);
  }
}

// --- How it is meant to be driven ----------------------------------------------------------------------
/** Where the car should be on the course of cones, metres to the right. */
function lane(K: Course, hx: number, s: number): number { const at: [number, number][] = [[K.start + 12, 0], ...K.cones.map((q): [number, number] => [q.s, q.d + q.side * (hx + 0.72)]), [K.gate.s, K.gate.d], [K.box[0] - 30, 0], [1e9, 0]]; const i = at.findIndex(([q]) => q > s); if (i <= 0) return 0; const [s0, d0] = at[i - 1]!, [s1, d1] = at[i]!; return lerp(d0, d1, 0.5 - 0.5 * Math.cos(Math.PI * clamp01((s - s0) / (s1 - s0)))); }
/** Somebody who has done this before. Writes stick and pedals into `u`; on the road the league's own drivers do it. `v`: how fast round the cones, m/s. */
export function show(x: Examiner, u: Controls, v = 17.5, ai: AiDriver = newAi(5, 0.75, 0.4, 1)): void {
  const r = x.race, c = r.cars[x.me]!, K = x.course; if (!K) { Object.assign(u, driveAi(ai, x.me, { ...r.view, time: r.time, racing: r.phase === "run" }, DT * 4)); return; }
  const s = past(c.loc.s, r.track.length), S = c.spec, ahead = 4.5 + c.vx * 0.32, end = K.cones.at(-1)!.s, left = K.box[1] - 1 - (s + S.hz - S.boxZ), stop = (c.vx * c.vx) / (2 * 7.2); u.boost = false; u.hand = 0; u.steer = clamp(towards(r.track, c, lane(K, S.hx, s + ahead), ahead) * 1.1, -1, 1);
  const top = s < end ? v : s < K.gate.s ? v * 1.35 : 60; u.throttle = left > stop + 3 && c.vx < top ? 1 : 0; u.brake = left < stop ? 0.85 : c.vx > top + 1 ? 0.5 : 0; if (c.vx < 1.2 && left > 1.2) { u.throttle = 0.35; u.brake = 0; } if (left <= 0.8) { u.throttle = 0; u.brake = 1; }
}

// --- What is on the card ------------------------------------------------------------------------------
export interface Licence { /** The best mark in each test: 1 pass, 2 merit, 3 distinction. */ tests: Record<string, number>; /** Races finished without contact of your own making. */ clean: number; /** Penalty points. */ pen: number; /** Taken away until the traffic test is passed again. */ held: boolean }
export const newLicence = (): Licence => ({ tests: {}, clean: 0, pen: 0, held: false });
/** At twelve points the licence is gone. Whoever earns it back starts with six. */
export const MOST = 12, BACK = 6;
/** The licence covers a class once all three tests are passed. */
export const covers = (l: Licence, car: string): boolean => testsFor(classOf(car)).every((t) => (l.tests[t.id] ?? 0) > 0);
export const LETTERS = ["", "D", "C", "B", "A", "S"] as const;
/** What each letter asks for. The last one also wants merit in every test of so many classes: the seventh isn't on the form. */
export const STEPS: readonly { classes: number; clean: number; merit: boolean }[] = [{ classes: 0, clean: 0, merit: false }, { classes: 1, clean: 0, merit: false }, { classes: 1, clean: 5, merit: false }, { classes: 2, clean: 12, merit: false }, { classes: 4, clean: 25, merit: false }, { classes: 6, clean: 40, merit: true }];
const held = (l: Licence): number => CLASSES.filter((c) => covers(l, c)).length, merits = (l: Licence): number => ALL().filter((t) => (l.tests[t.id] ?? 0) > 1).length;
/** 0 for none, 1 to 5 for D to S. */
export function letterOf(l: Licence): number { let k = 0; while (k < 5) { const s = STEPS[k + 1]!; if (held(l) < s.classes || l.clean < s.clean || (s.merit && merits(l) < s.classes * 3)) break; k++; } return k; }
/** What the next letter still wants: classes, clean races, tests with merit. Null at the top. */
export function wanted(l: Licence): { letter: number; classes: number; clean: number; merits: number } | null { const k = letterOf(l) + 1, s = STEPS[k]; return s ? { letter: k, classes: Math.max(0, s.classes - held(l)), clean: Math.max(0, s.clean - l.clean), merits: s.merit ? Math.max(0, s.classes * 3 - merits(l)) : 0 } : null; }
/** The highest rank a letter carries: Club with a D, one tier more with every letter. */
export const topTier = (letter: number): number => clamp(letter, 0, 5);

/** Faults that are written on the licence. A line crossed or a lane too fast is paid for in seconds and nothing else. */
export const COUNTS: ReadonlySet<Fault> = new Set<Fault>(["contact", "ramming", "wrong-way"]);
/** Penalty points for one race. */
export const costOf = (d: Drive): number => (d.dq || d.ramming ? 6 : Math.min(6, d.warnings + d.penalties * 3)) + (d.quit && d.ranked ? 2 : 0);
/** A clean race: driven to the flag, long enough to mean something, and nobody hit. */
export const isClean = (d: Drive): boolean => !d.quit && !d.out && !d.dq && !d.ramming && !d.warnings && !d.penalties && d.metres >= 4000;
/** What came of a race or a test: the new licence, and what there is to say about it. */
export interface News { licence: Licence; /** Penalty points added or taken off. */ change: number; clean: boolean; /** One letter up. */ up: boolean; /** Lost it just now. */ lost: boolean; /** Has it back. */ back: boolean; /** The class that is new on it. */ cls: string }
export function afterRace(l: Licence, d: Drive): News {
  const clean = isClean(d) && !l.held, pen = clamp(l.pen + costOf(d) - (clean ? 1 : 0), 0, MOST), n: Licence = { ...l, clean: l.clean + (clean ? 1 : 0), pen, held: l.held || pen >= MOST };
  return { licence: n, change: pen - l.pen, clean, up: !n.held && letterOf(n) > letterOf(l), lost: n.held && !l.held, back: false, cls: "" };
}
export function afterTest(l: Licence, T: Test, grade: number): News {
  const back = l.held && T.kind === "traffic" && grade > 0, n: Licence = { ...l, tests: grade ? { ...l.tests, [T.id]: Math.max(grade, l.tests[T.id] ?? 0) } : l.tests, ...(back ? { held: false, pen: Math.min(l.pen, BACK) } : {}) };
  return { licence: n, change: n.pen - l.pen, clean: false, up: letterOf(n) > letterOf(l), lost: false, back, cls: !covers(l, T.cls) && covers(n, T.cls) ? T.cls : "" };
}
/** More points, for something that only came to light later. */
export function fine(l: Licence, points: number): Licence { const pen = Math.min(MOST, l.pen + points); return { ...l, pen, held: l.held || pen >= MOST }; }
/** How a test ended, and what it did to the licence. */
export interface Verdict { id: string; grade: number; why: Why; /** In the unit of the marks. */ value: number; errors: number; contacts: number; laps: number[]; news: News }
export const verdictOf = (x: Examiner, l: Licence): Verdict => ({ id: x.test.id, grade: x.grade, why: x.why, value: x.value, errors: x.errors, contacts: x.contacts, laps: x.laps, news: afterTest(l, x.test, x.grade) });
/** Takes from somebody else's save only what can be true. */
export function cleanLicence(x: unknown): Licence {
  const q = (typeof x === "object" && x !== null ? x : {}) as Partial<Licence>, n = (v: unknown, top: number): number => (typeof v === "number" && v > 0 ? Math.min(top, Math.floor(v)) : 0), given = (typeof q.tests === "object" && q.tests !== null ? q.tests : {}) as Record<string, unknown>, own: Record<string, number> = {};
  for (const t of ALL()) if (Object.hasOwn(given, t.id)) { const g = n(given[t.id], 3); if (g) own[t.id] = g; } const pen = n(q.pen, MOST); return { tests: own, clean: n(q.clean, 1e6), pen, held: q.held === true && pen >= BACK };
}
