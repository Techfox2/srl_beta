/** A licence test from the seat: the cones on the road, a strip that says what is asked and how it stands, and the Steward, who writes it down. The verdict is not made in here. */
import { CLEAN_LAPS, conesOf, CONTACTS, courseOf, LETTERS, MARKS, MOST, PER_CONE, type Kind, type Test } from "../../sim/licence.ts";
import { clamp01 } from "../../sim/math.ts";
import type { RaceEvent } from "../../sim/race.ts";
import type { Cone } from "../../sim/school.ts";
import { audio, type Line } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { Course } from "../gfx/course.ts";
import type { Session } from "../session.ts";
import { el, text } from "../ui/dom.ts";
import type { Radio } from "./play.ts";

export const TASK: Record<Kind, { name: string; say: Line; text: string }> = {
  control: { name: "Cones", say: "x_control", text: "Pass every cone on the side its arrow shows, drive through the gate, and stop in the box." },
  pace: { name: "Pace", say: "x_pace", text: "Two clean laps. If you leave the road, the lap doesn't count, and you have four to try." },
  traffic: { name: "Traffic", say: "x_traffic", text: "Nine others are on the road, and the slowest are nearest. Get past some of them and hit nobody." },
};
/** The marks as numbers people can read. */
export const inUnits = (T: Test, v: number): string => (T.kind === "traffic" ? `${v} ${v === 1 ? "place" : "places"}` : T.kind === "pace" && v >= 60 ? `${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, "0")}` : `${v.toFixed(1)} s`);
/** What is still within reach. `first`: the clean lap that has been driven, because the average of both counts. */
function within(T: Test, v: number, spoilt: boolean, first = 0): string {
  const M = T.marks; if (T.kind === "traffic") { const g = v >= M[2] && !spoilt ? 3 : v >= M[1] && !spoilt ? 2 : v >= M[0] ? 1 : 0; if (g === 3) return "Distinction, if it stays like this"; if (g && spoilt) return "Enough for a pass"; const n = M[g]! - Math.max(0, v); return `${n} more for ${["a pass", "merit", "distinction"][g]}`; }
  for (const g of spoilt ? [1] : [3, 2, 1]) if (v <= M[g - 1]!) return `${MARKS[g]} until ${inUnits(T, first ? M[g - 1]! * 2 - first : M[g - 1]!)}`; return "Too late for a pass";
}
/** A line with three marks on it, and how far along you are. Outside the car it begins later, so that the marks have room. */
export function scale(T: Test, live = false): { root: HTMLElement; /** `mark`: the one that was given, if it is not the one the number alone would earn. */ set(v: number | null, mark?: number): void } {
  const up = T.kind === "traffic", [low, , high] = T.marks, wide = low - high, top = up ? high : low + wide * 0.22, from = up || (live && T.kind === "control") ? 0 : high - wide * (live ? 1.4 : 0.55), at = (v: number) => clamp01((v - from) / (top - from)), bar = el("i"), root = el("div", { class: "x-scale" }, el("div", { class: "x-bar" }, bar));
  ([[3, T.marks[2]], [2, T.marks[1]], [1, T.marks[0]]] as const).forEach(([g, v]) => root.append(el("span", { class: `x-tick g${g}`, style: { left: `${at(v) * 100}%` } }, ...(live ? [] : [el("b", {}, MARKS[g]!), up ? `+${v}` : inUnits(T, v)]))));
  return { root, set: (v, mark) => { bar.style.transform = `scaleX(${v === null ? 0 : at(v).toFixed(4)})`; const g = mark !== undefined ? mark : v === null ? 0 : up ? (v >= T.marks[2] ? 3 : v >= T.marks[1] ? 2 : v >= T.marks[0] ? 1 : 0) : v <= T.marks[2] ? 3 : v <= T.marks[1] ? 2 : v <= T.marks[0] ? 1 : 0; bar.className = `g${g}`; } };
}
const LAST: Record<string, Line> = { box: "x_box", slow: "x_slow", few: "x_slow" };

export class Exam {
  readonly test: Test; private s: Session; private radio: Radio; private root: HTMLElement; private cones: Course | null = null; private count = el("em"); private note = el("span", { class: "x-say" }); private now = el("small", { class: "x-now" }); private pips: HTMLElement[] = []; private bar: ReturnType<typeof scale>; private from = -1; private first = 0; private errors = 0; private readonly all: readonly Cone[]; over = false;
  constructor(T: Test, s: Session, radio: Radio) {
    this.test = T; this.s = s; this.radio = radio; this.all = T.kind === "control" ? conesOf(courseOf(T)) : []; const K = TASK[T.kind]; this.bar = scale(T, true); this.bar.set(null); text(this.note, K.text);
    if (T.kind === "control") { this.cones = new Course(s.race.track, engine.q.shadows > 0, 1.45); this.cones.set(this.all, { box: courseOf(T).box }); this.cones.onHit = () => audio.tock(); s.scene.add(this.cones.root); s.guide = false; this.pips = this.all.map(() => el("i")); } else this.pips = Array.from({ length: T.kind === "pace" ? CLEAN_LAPS : CONTACTS }, () => el("i")); text(this.now, within(T, 0, false));
    this.root = el("div", { class: `x-strip x-${T.kind}` }, el("div", { class: "x-top" }, el("b", {}, K.name), this.count), this.note, this.bar.root, this.now, el("div", { class: "x-pips" }, el("small", {}, T.kind === "control" ? "Cones" : T.kind === "pace" ? "Clean laps" : "Contacts of your own making"), ...this.pips)); s.me.hud.root.classList.add("examined", `ex-${T.kind}`); s.me.hud.root.append(this.root);
  }
  /** What the examiner has written down, wherever they sit. */
  heard(e: Extract<RaceEvent, { type: "exam" }>): void {
    const hud = this.s.me.hud, say = (id: Line, rank: number, again: number) => this.radio.say(id, rank, again), pip = (i: number, how: string) => this.pips[i]?.classList.add(how);
    if (e.what === "go") this.from = e.t;
    else if (e.what === "cone" || e.what === "side") { this.errors++; pip(e.n, "bad"); hud.shout(e.what === "cone" ? `Cone. +${PER_CONE} s` : `Wrong side. +${PER_CONE} s`, "bad", 1.2); if (e.what === "cone") say("x_cone", 5, 7); }
    else if (e.what === "lap") { this.first = this.s.race.st[this.s.me.car]!.last; pip(e.n - 1, "good"); if (e.n < CLEAN_LAPS) hud.shout("Clean lap", "best", 1.5); }
    else if (e.what === "off") { hud.shout("This lap doesn't count", "bad", 1.5); say("x_off", 5, 12); }
    else if (e.what === "hit") { this.errors = e.n; pip(e.n - 1, "bad"); hud.shout("Contact", "bad", 1.4); if (e.n < CONTACTS) say("x_hit", 7, 0); }
    else if (e.what === "over") { this.over = true; hud.shout(MARKS[e.n]!, e.n ? "best" : "bad", 3); audio.three(e.n ? 0.16 : 0.05); say(e.n === 3 ? "x_dist" : e.n === 2 ? "x_merit" : e.n ? "x_pass" : (LAST[e.why ?? ""] ?? "x_fail"), 10, 0); }
  }
  update(dt: number): void {
    const r = this.s.race, i = this.s.me.car, st = r.st[i]!, T = this.test; if (this.cones) this.cones.step(dt, r.cars); if (this.over) return;
    if (T.kind === "traffic") { const n = Math.max(0, st.startPos - st.pos); text(this.count, r.phase === "run" ? `${st.pos} of ${r.entrants.length}` : ""); this.bar.set(r.phase === "run" ? n : null); text(this.now, within(T, n, this.errors > 0)); return; }
    const t = T.kind === "control" ? (this.from < 0 ? 0 : r.time - this.from + this.errors * PER_CONE) : st.lap > 0 ? r.time - st.lapStart : 0; const v = this.first ? (this.first + Math.max(0, t)) / 2 : Math.max(0, t); text(this.count, t > 0 ? inUnits(T, t) : ""); this.bar.set(t > 0 ? v : null); text(this.now, within(T, v, this.errors > 0, this.first));
    if (this.cones) { const x = r.cars[i]!.loc.s; this.all.forEach((q, k) => { if (x > q.s + 3 && x < q.s + 60) this.pips[k]?.classList.add("good"); }); }
  }
  dispose(): void { this.root.remove(); this.cones?.dispose(); }
}

/** What a race did to the licence, in a few words. */
export function newsOf(n: { letter: number; pen: number; change: number; clean: boolean; up: boolean; lost: boolean }): string {
  if (n.lost) return `${MOST} penalty points. Your licence is suspended`; if (n.up) return `A clean race. Your licence goes up to ${LETTERS[n.letter]}`; if (n.change > 0) return `${n.change} penalty point${n.change > 1 ? "s" : ""} for contact, ${n.pen} of ${MOST}`; return n.clean ? "A clean race" : "";
}
