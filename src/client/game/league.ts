/** The league as the player sees it: what it is, how the season stands, what a night has changed, and the way up. */
import { news } from "../slots.ts";
import { win } from "../device.ts";
import { CARS } from "../../sim/cars.ts";
import { CHANCE, circuitOf, GRID, KNOWN, LEAGUES, RIVALS, STAGES, THROUGH, toGo, type Row } from "../../sim/career.ts";
import { trackSpec } from "../../sim/catalog.ts";
import { gains } from "../../sim/figures.ts";
import type { Entrant } from "../../sim/race.ts";
import { audio, line, type Line } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { loadCar } from "../gfx/carfile.ts";
import { type Career, save } from "../store.ts";
import { clear, el, ordinal, text } from "../ui/dom.ts";
import { SPECIAL } from "../ui/hud.ts";
import { ask, button, layer } from "../ui/kit.ts";
import { clearLens, cover, dev, narrate, seconds, showroom, tween } from "./app.ts";
import { mapSvg } from "./circuits.ts";

const NUM = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** A number in words, as far as a season needs it. */
export const words = (n: number): string => NUM[n] ?? String(n);
/** What people call a circuit when they are in a hurry. */
const brief = (id: string, stage: number): string => { const full = trackSpec(id).name, short = full.replace(/ (Superspeedway|Speedway|Oval|Bowl|Park|Ridge|Docks|Ring|Basin)$/, ""); /* Two of them in one season: then the whole name. */ return STAGES[stage]!.rounds.some((r) => r.track !== id && trackSpec(r.track).name === short) ? full : short; };
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? "" : "s"}`;
/** Where a place in the league leads. */
const zone = (pos: number): "up" | "chance" | "stay" => (pos <= THROUGH ? "up" : pos <= CHANCE ? "chance" : "stay");
export const ZONES = { up: "Go up", chance: "Last chance", stay: "Stay" } as const;

/** The nights of the season as tiles: where, how far, and how it went. */
export function season(c: Career): HTMLElement {
  return el("ol", { class: "season" }, ...STAGES[c.stage]!.rounds.map((r, i) => { const n = c.nights[i], where = circuitOf(c.stage, i, n), t = trackSpec(where), now = !c.last && i === c.round; return el("li", { class: n ? "done" : now ? "now" : "" }, mapSvg(t), el("b", {}, brief(where, c.stage)), el("small", {}, n ? `${ordinal(n.pos)}, ${n.points} pts` : `${r.laps} laps${r.wet ? ", wet" : ""}`)); }), c.last ? el("li", { class: "now last" }, el("b", {}, "Last chance"), el("small", {}, "Three seats")) : null);
}
/** The league table with what each place is worth. `end`: there is no other series after this one. */
export function zoneTable(rows: Row[], F: readonly Entrant[], name: string, end = false): HTMLElement {
  const body: HTMLElement[] = []; let z = ""; for (const x of rows) { const now = zone(x.pos); if (now !== z) { z = now; body.push(el("tr", { class: `zone ${now}` }, el("td", { colspan: "3" }, { up: end ? "Find out what it was all for" : "Go up to the next series", chance: "One last race for three more seats", stay: "Start a new season" }[now]))); } body.push(el("tr", { class: `${x.i === 0 ? "me" : ""} ${now}` }, el("td", {}, String(x.pos)), el("th", { scope: "row" }, F[x.i]!.name), el("td", { class: "num" }, String(x.points)))); }
  return el("table", { class: "table zones" }, el("thead", {}, el("tr", {}, el("th", {}, ""), el("th", {}, name), el("th", { class: "num" }, "Points"))), el("tbody", {}, ...body));
}
/** The season in one sentence. */
export function outlook(c: Career): string {
  const S = STAGES[c.stage]!, left = S.rounds.length - c.round; if (c.last) return "The season is over. Tonight's race has three more seats, and only tonight counts."; if (!c.points.length) return `${words(left)} nights, and the best three of ${GRID} ${c.stage === KNOWN ? "find out what it was all for" : "go up"}.`;
  const t = toGo(c.points), more = `${plural(left, "night")} left.`; return t.ahead ? (t.by ? `You are ${plural(t.by, "point")} ahead of fourth place. ${more}` : `You are level with fourth place. ${more}`) : t.by ? `Third place is ${plural(t.by, "point")} away. ${more}` : `You are level with third place. ${more}`;
}

// --- How it works ------------------------------------------------------------------------------------
const NS = "http://www.w3.org/2000/svg";
const shape = (tag: string, at: Record<string, string | number>, ...kids: (SVGElement | string)[]): SVGElement => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); e.append(...kids); return e; };
const STEPS: readonly (readonly [string, Line])[] = [["Your league", "w_l1"], ["The nights", "w_l2"], ["The best three", "w_l3"], ["The last chance", "w_l4"], ["Everybody else", "w_l5"]];
/** Eight leagues of twenty-one lights, and the next series above them. Each step moves the lights the way the league moves its drivers. */
export function howItWorks(stage: number, league: number): { root: HTMLElement; step(n: number): void; /** Goes through it with the Steward's voice. Ends early when `stop` is called. */ tell(): Promise<void>; stop(): void } {
  const S = STAGES[stage]!, up = stage === KNOWN - 1 ? undefined : STAGES[stage + 1], nights = S.rounds.length, X = (l: number): number => 72 + l * 122, LOW = 268, HIGH = 26, at = (k: number): [number, number] => [(k % 3) * 17 - 17, Math.floor(k / 3) * 15];
  const g = shape("svg", { viewBox: "0 -20 1000 440", role: "img", "aria-label": "Eight leagues, and the next series above them" }), dots: SVGElement[][] = [], mine = league - 1; let timers: number[] = [], over = false, now = 0;
  for (let l = 0; l < LEAGUES; l++) for (const [y, cls] of [[LOW, l === mine ? "bd mine" : "bd"], [HIGH, "bd top"]] as const) g.append(shape("rect", { class: cls, x: X(l) - 32, y: y - 14, width: 64, height: 118 }));
  g.append(shape("text", { class: "nm", x: 40, y: LOW + 134 }, S.name), shape("text", { class: "nm top", x: 40, y: HIGH + 128 }, up ? up.name : "Nothing sits above this one"), shape("text", { class: "nm you", x: X(mine), y: LOW - 24, "text-anchor": "middle" }, "You"));
  const strip = shape("g", { class: "strip" }, shape("rect", { x: X(mine) > 500 ? X(mine) - 330 : X(mine) + 60, y: 190, width: 270, height: 40 }), shape("text", { x: X(mine) > 500 ? X(mine) - 318 : X(mine) + 72, y: 215 }, "One last race")); g.append(strip);
  const lamps = Array.from({ length: nights }, (_, i) => shape("rect", { class: "nt", x: X(mine) - nights * 8 + i * 16, y: LOW + 110, width: 11, height: 11 })); g.append(...lamps);
  for (let l = 0; l < LEAGUES; l++) for (let k = 0; k < GRID; k++) { const [x, y] = at(k); g.append(shape("circle", { cx: X(l) + x, cy: HIGH + y, r: 5, class: "d top" })); }
  for (let l = 0; l < LEAGUES; l++) { const row: SVGElement[] = []; for (let k = 0; k < GRID; k++) { const [x, y] = at(k), b = shape("circle", { cx: X(l) + x, cy: LOW + y, r: 5, class: `d ${l === mine ? "in" : ""}` }); g.append(b); row.push(b); } dots.push(row); }
  const you = shape("circle", { cx: X(mine), cy: LOW, r: 7, class: "d you" }); g.append(you); const D = dots[mine]!, spare = 13; D[spare]!.classList.add("gone");
  /** The place the player's light has reached. Whoever was there drops into the hole it leaves. */
  const rank = (from: number, to: number) => { for (let k = 0; k < GRID; k++) { const slot = k > to && k <= spare ? k : k, q = k < spare && k >= to ? k + 1 : slot, [x0, y0] = at(k), [x, y] = at(q); if (k !== spare) D[k]!.style.transform = `translate(${x - x0}px, ${y - y0}px)`; } const [x, y] = at(to); you.style.transform = `translate(${x}px, ${y}px)`; void from; };
  const cap = el("p", { class: "how-say", "aria-live": "polite" }), tabs = el("ol", { class: "how-steps" }, ...STEPS.map(([n], i) => el("li", {}, el("button", { type: "button", onclick: () => { stop(); step(i + 1); } }, el("i", {}, String(i + 1)), n))));
  const root = el("div", { class: "how" }, el("div", { class: "how-pic" }, g), cap, tabs), later = (ms: number, f: () => void) => { timers.push(window.setTimeout(f, ms)); };
  function step(n: number): void {
    now = n; for (const t of timers) clearTimeout(t); timers = []; root.dataset.step = String(n); [...tabs.children].forEach((x, i) => x.classList.toggle("on", i === n - 1)); text(cap, n ? line(STEPS[n - 1]![1]).text : ""); if (!up && n === 3) text(cap, "This is the last series. Come through it, and there is nobody left to beat.");
    const last = 2, climb = Array.from({ length: nights }, (_, i) => Math.round(spare + ((last - spare) * (i + 1)) / nights)); if (n < 2) { rank(spare, spare); for (const x of lamps) x.classList.remove("on"); } if (n === 2) { rank(spare, spare); for (const x of lamps) x.classList.remove("on"); climb.forEach((to, i) => later(500 + i * 620, () => { lamps[i]!.classList.add("on"); rank(spare, to); audio.ui("type"); })); } if (n > 2) { rank(spare, last); for (const x of lamps) x.classList.add("on"); }
    const rise = (e: SVGElement, l: number, k: number, on: boolean, from: [number, number]) => { const [x0, y0] = from, [x, y] = at(18 + k); e.classList.toggle("up", on); if (on) e.style.transform = `translate(${x - x0}px, ${HIGH - LOW + y - y0}px)`; void l; };
    dots.forEach((row, l) => { if (l === mine) { [0, 1].forEach((k) => { if (n >= 3 && up) rise(row[k]!, l, k, true, at(k)); else row[k]!.classList.remove("up"); }); return; } for (let k = 0; k < 3; k++) { if (n >= 3 && up) rise(row[k]!, l, k, true, at(k)); else { row[k]!.classList.remove("up"); row[k]!.style.transform = ""; } } });
    if (n >= 3 && up) { const [x, y] = at(20); you.style.transform = `translate(${x}px, ${HIGH - LOW + y}px)`; }
    // Fourth to tenth: they are at 3..9 on the board once the player's light has gone past them.
    const sx = X(mine) > 500 ? X(mine) - 190 : X(mine) + 200; for (let k = 0; k < GRID; k++) { if (k === spare) continue; const pos = k < spare && k >= last ? k + 1 : k, e = D[k]!; if (pos < 3) continue; const c4 = pos >= 3 && pos <= 9; e.classList.toggle("last", n === 4 && c4); e.classList.toggle("rest", n === 5 && !c4); if (n === 4 && c4) { const [x0] = at(k), y0 = at(k)[1]; e.style.transform = `translate(${sx - X(mine) + (pos - 3) * 16 - x0}px, ${210 - LOW - y0}px)`; if (pos < 6) later(1500 + (pos - 3) * 160, () => { e.style.transform = `translate(${sx - X(mine) + (pos - 3) * 16 - x0}px, ${150 - LOW - y0}px)`; e.classList.add("up"); }); else e.classList.remove("up"); } else if (n !== 3) e.classList.remove("up"); }
  }
  let skip: (() => void) | null = null; const stop = (): void => { over = true; skip?.(); };
  const tell = async (): Promise<void> => { over = false; for (let i = 1; i <= STEPS.length && !over; i++) { step(i); const sec = await audio.speak(STEPS[i - 1]![1]); if (over) break; await Promise.race([seconds(Math.max(i === 2 ? 0.9 + nights * 0.62 : 2.4, sec + 0.7)), new Promise<void>((r) => { skip = r; })]); } skip = null; if (over) audio.hush(); };
  step(0); void now; return { root, step, tell, stop };
}

// --- After a night -----------------------------------------------------------------------------------
/** The table before the race, the points of the night, and everybody moving to where they are now. */
export function boardAfter(F: readonly Entrant[], before: readonly Row[], after: readonly Row[], o: { title: string; note: string; next: string; say: string }): Promise<void> {
  return ask<void>((done) => {
    const RH = 1.62, small = win.h < 640, rows = small ? Math.min(GRID, Math.max(7, Math.floor((win.h - 150) / 20))) : GRID, was = new Map(before.map((r) => [r.i, r])), start = before.length ? before : after.map((_, k) => ({ i: k, points: 0, pos: k + 1 }));
    const inner = el("ol", { class: "lb-in" }), li = new Map<number, { root: HTMLElement; pos: HTMLElement; pts: HTMLElement; gain: HTMLElement; move: HTMLElement }>(), y = (pos: number): string => `translateY(${((pos - 1) * RH).toFixed(2)}em)`;
    for (const [z, a, b] of [["up", 1, THROUGH], ["chance", THROUGH + 1, CHANCE], ["stay", CHANCE + 1, GRID]] as const) inner.append(el("i", { class: `lb-zone ${z}`, style: { top: `${(a - 1) * RH}em`, height: `${(b - a + 1) * RH - 0.12}em` } }, el("span", {}, ZONES[z])));
    for (const r of start) { const pos = el("span", { class: "lb-p" }, before.length ? String(r.pos) : ""), pts = el("span", { class: "lb-n" }, String(r.points)), gain = el("span", { class: "lb-g" }), move = el("span", { class: "lb-m" }), root = el("li", { class: r.i ? "" : "me" }, pos, el("b", {}, F[r.i]!.name), move, gain, pts); root.style.transform = y(r.pos); li.set(r.i, { root, pos, pts, gain, move }); inner.append(root); }
    const look = (pos: number) => { inner.style.transform = rows < GRID ? `translateY(${(-RH * Math.max(0, Math.min(GRID - rows, pos - 1 - Math.floor(rows / 2)))).toFixed(2)}em)` : ""; }; look(start.find((r) => r.i === 0)?.pos ?? GRID); const say = el("p", { class: "lb-say" }, ""), box = el("div", { class: "lb", style: { height: `${rows * RH}em` } }, inner);
    const l = layer("results board", el("header", {}, el("h1", {}, o.title), el("p", { class: "dim" }, o.note)), box, say, el("nav", { class: "row-nav" }, button(o.next, () => done(), { class: "btn main", first: true }))); if (!small) box.style.fontSize = `${Math.min(17, (win.h * 0.62) / GRID / RH).toFixed(2)}px`;
    void (async () => {
      const on = () => l.root.isConnected && !l.root.classList.contains("gone"), got = (i: number) => (after.find((r) => r.i === i)?.points ?? 0) - (was.get(i)?.points ?? 0), order = after.slice().sort((a, b) => got(b.i) - got(a.i)); await seconds(0.8); if (!on()) return;
      for (const r of order) { const g = got(r.i); if (g <= 0) break; const q = li.get(r.i)!; text(q.gain, `+${g}`); q.gain.classList.add("on"); audio.ui("type"); await seconds(0.055); if (!on()) return; }
      await seconds(0.45); if (!on()) return; await tween(0.7, (k) => { for (const r of after) text(li.get(r.i)!.pts, String(Math.round((was.get(r.i)?.points ?? 0) + got(r.i) * k))); }); if (!on()) return; audio.ui("swoop"); const mine = after.find((r) => r.i === 0)!, old = was.get(0); look(mine.pos);
      for (const r of after) { const q = li.get(r.i)!, d = (was.get(r.i)?.pos ?? r.pos) - r.pos; q.root.style.transform = y(r.pos); text(q.pos, String(r.pos)); q.gain.classList.remove("on"); if (d) { text(q.move, `${d > 0 ? "▲" : "▼"} ${Math.abs(d)}`); q.move.classList.add(d > 0 ? "plus" : "minus"); } } await seconds(1); if (!on()) return; text(say, o.say); if (mine.pos <= THROUGH && (!old || old.pos > THROUGH)) audio.three(0.18);
    })(); return l;
  });
}

// --- The way up --------------------------------------------------------------------------------------
const bar = (k: string, a: number, b: number, unit: string, most: number, dp = 0, low = false): HTMLElement => { const f = (v: number) => (low ? (0.94 * Math.min(a, b)) / v : v / most), i = el("i", { style: { "--a": f(a).toFixed(3), "--b": f(b).toFixed(3) } }); return el("div", { class: "rs" }, el("dt", {}, k), el("dd", {}, el("s", {}, a.toFixed(dp)), ` ${b.toFixed(dp)} ${unit}`), i); };
/** Not everything gets better every time. */
const BUT: Record<string, string> = { cup: "It has less power than the Stock car. You'll miss it for one straight.", volt: "Heavier than the Formula, and slower over a lap. Out of a corner nothing comes close.", zenith: "Nobody has written a rulebook for it. That's your problem now." };
/** Three names, the old car goes, the new one comes. `with2` are the others who made it. */
export async function rise(from: number, with2: string[], head: string, says: Line | null = "e_through"): Promise<void> {
  const A = STAGES[from]!, B = STAGES[from + 1]!, old = A.rounds.at(-1)!.car, car = B.rounds.at(-1)!.car; /* It takes shape in a moment, so it had better be here by then. */ void loadCar(car).catch(() => undefined); const s = await cover("", () => { const q = showroom(); q.toMenu(); q.setCar(old); q.present(); return q; }); s.side = 1.3; s.zoom = 1.08; engine.post.state.fade = 1; audio.score("off"); void clearLens(1.6); let skip = false; const wait = (sec: number) => new Promise<void>((r) => { const t0 = performance.now(), look = () => (skip || performance.now() - t0 > (sec * 1000) / dev.speed ? r() : setTimeout(look, 40)); look(); });
  const list = el("ol", { class: "ri-three" }), one = layer("rise", el("p", { class: "ri-where" }, `${A.name}, the last night`), el("h1", {}, head), list), jump = button("Skip", () => { skip = true; }, { class: "btn skip" }); one.back = () => { skip = true; }; one.root.append(jump); await wait(0.9); const three = [save.driver.name || "You", ...with2.slice(0, 2)]; three.forEach((n, i) => { list.append(el("li", { class: i ? "" : "me", style: { "--i": String(i) } }, n)); }); audio.three(0.2); if (says) void narrate(says); await wait(says ? 5.2 : 2.6); audio.hush(); one.close(); for (const x of document.querySelectorAll("#ui > .sub")) x.remove();
  // The old car goes back into the light it was made of.
  s.side = 0; s.zoom = 1; await seconds(skip ? 0.1 : 0.7); const st = engine.post.state, calm = save.settings.calm; audio.ui("beam"); s.swap(car); void (async () => { if (calm) return; await seconds(0.7); await tween(0.5, (k) => { st.flash = k * 0.5; st.glitch = k * 0.35; }); await tween(0.9, (k) => { st.flash = 0.5 * (1 - k); st.glitch = 0.35 * (1 - k); }); })(); await seconds(skip ? 0.6 : 1.7); audio.ignite(car); await seconds(skip ? 0.2 : 1.6); audio.score("podium"); s.side = 1.55; s.zoom = 1.18;
  const x = SPECIAL[CARS[car]!.special]!, tiles = el("ol", { class: "season" }, ...B.rounds.map((r) => { const t = trackSpec(r.track); return el("li", {}, mapSvg(t), el("b", {}, brief(r.track, from + 1)), el("small", {}, `${r.laps} laps${r.wet ? ", wet" : ""}`)); }));
  await ask<void>((done) => layer("rise up", el("p", { class: "ri-where" }, "Your next series"), el("h1", { class: "ri-name" }, B.name), el("p", { class: "ri-line" }, B.line), el("dl", { class: "ri-stats" }, ...gains(from).map((g) => bar(...g))), BUT[B.id] ? el("p", { class: "ri-but" }, BUT[B.id]!) : "", el("p", { class: "ri-trick" }, el("b", {}, x.name), ` ${x.how}`), news(from + 1) ? el("p", { class: "ri-open" }, "You can drive it outside the league now too: in races of your own, in time attack and in lobbies.") : "", el("h3", {}, `${words(B.rounds.length)} nights`), tiles, el("nav", { class: "row-nav" }, button("Back to your room", () => done(), { class: "btn main", first: true }))));
}
/** Who else comes along: the two rivals who climb with the player first, then whoever else was in the three. */
export const company = (rows: readonly Row[], F: readonly Entrant[]): string[] => rows.filter((r) => r.i && r.pos <= THROUGH).map((r) => F[r.i]!.name).sort((a, b) => Number(RIVALS.some((q) => q.name === b)) - Number(RIVALS.some((q) => q.name === a)));
export { clear };
