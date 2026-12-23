/** The front of the game: title, main menu, quick race and split screen. */
import { phone } from "../device.ts";
import { fieldSkill, leagueField, STAGES } from "../../sim/career.ts";
import { getTrack } from "../../sim/catalog.ts";
import { TIERS } from "../../sim/net.ts";
import { ROUNDS, seasonOver, SERIES } from "../../sim/pro.ts";
import { PLACEMENTS } from "../../sim/rating.ts";
import { clamp } from "../../sim/math.ts";
import type { Entrant } from "../../sim/race.ts";
import type { TrackSpec } from "../../sim/track.ts";
import { BUILT_IN } from "../../sim/tracks.data.ts";
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { devices, onNav, pads, isWheel, type Device } from "../input.ts";
import { awayFor, persist, save } from "../store.ts";
import { clear, el, time } from "../ui/dom.ts";
import { ask, backButton, button, layer, pick, slider } from "../ui/kit.ts";
import { accountBox, pressStart } from "../ui/title.ts";
import { clearLens, nameOf, showroom } from "./app.ts";
import { driver } from "./driver.ts";
import { bestDevice, results, run, type RunOptions } from "./play.ts";
import { pro } from "./pro.ts";
import { settings } from "./settings.ts";
import { career, firstNight, restartCareer } from "./story.ts";
import { confirm } from "./settings.ts";

export const allTracks = (): TrackSpec[] => [...BUILT_IN, ...save.tracks];
/** A flat map of a circuit, for buttons and boards. */
export function mapSvg(t: TrackSpec): SVGSVGElement { const xs = t.nodes.map((n) => n.x), zs = t.nodes.map((n) => n.z), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0) || 1, k = 88 / w, ox = 50 - ((Math.max(...xs) + x0) / 2 - x0) * k, oz = 50 - ((Math.max(...zs) + z0) / 2 - z0) * k, P = t.nodes.map((n) => [(n.x - x0) * k + ox, (n.z - z0) * k + oz] as const), n = P.length; let d = `M${P[0]![0].toFixed(1)},${P[0]![1].toFixed(1)}`; for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n]!, b = P[i]!, c = P[(i + 1) % n]!, e = P[(i + 2) % n]!; d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)},${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)},${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}`; } const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"); s.setAttribute("viewBox", "0 0 100 100"); s.setAttribute("aria-hidden", "true"); s.classList.add("map"); const p = document.createElementNS(ns, "path"); p.setAttribute("d", `${d}Z`); s.append(p); const g = document.createElementNS(ns, "circle"); g.setAttribute("cx", String(P[0]![0])); g.setAttribute("cy", String(P[0]![1])); g.setAttribute("r", "3.2"); s.append(g); return s; }
export const CLASSES: [string, string][] = [["stock", "Stock"], ["cup", "Cup"], ["gt", "GT"], ["formula-oval", "Formula oval"], ["formula", "Formula"], ["volt", "Volt"], ["proto", "Prototype"]];
/** Series the player has reached; the career's end opens everything. */
export const unlocked = (car: string): boolean => { const i = STAGES.findIndex((s) => s.rounds.some((r) => r.car === car)); return save.career.done || i <= (save.career.begun ? save.career.stage : 0); };

/** Your best rank, as the server last told it. */
const rankLine = (): string => { const all = Object.entries(save.ranks), best = all.filter(([, r]) => r.placed).sort((a, b) => b[1].rating - a[1].rating)[0], n = (c: string) => CLASSES.find((x) => x[0] === c)?.[1] ?? c; if (best) return `${n(best[0])}: ${TIERS[best[1].tier]}, ${best[1].rating}`; const some = all.sort((a, b) => b[1].races - a[1].races)[0]; return some ? `${n(some[0])}: placement race ${Math.min(PLACEMENTS, some[1].races + 1)} of ${PLACEMENTS}` : `${PLACEMENTS} placement races to your first rank`; };
const proLine = (): string => { const p = save.career.pro; return p.signed && !seasonOver(p) ? `${SERIES[p.series]!.name}, weekend ${p.round + 1} of ${ROUNDS}` : "Real cars, real sponsors, six weekends"; };
type Go = "pro" | "ranked" | "career" | "quick" | "practice" | "split" | "online" | "builder" | "settings" | "driver" | "again" | "story";
export async function title(): Promise<void> { const s = showroom(); s.restart(); audio.score("title"); await pressStart(() => { s.toLogo(); s.toMenu(); }, awayFor ? `You came back${save.driver.name ? `, ${nameOf()}` : ""}.` : "I have kept a place for you."); void audio.speak(awayFor ? "w_back" : "w_new"); }
export async function mainMenu(): Promise<void> {
  let sub = "";
  for (;;) {
    const s = showroom(); s.toMenu(); s.side = 1; s.setCar(STAGES[Math.min(5, save.career.stage)]!.rounds[Math.min(save.career.round, 2)]!.car); s.relook(); if (engine.post.state.fade + engine.post.state.flash + engine.post.state.splash > 0.2) void clearLens(1); audio.score("title");
    const go = await ask<Go>((done) => {
      const list = el("nav", { class: "list big" }), head = el("h1", { class: "crumb" }), c = save.career, st = STAGES[c.stage]!; const item = (n: string, f: () => void, note = "", first = false) => list.append(button(n, f, { class: "item", note, first }));
      const paint = (m: string) => { sub = m; clear(list); head.textContent = m === "single" ? "Single player" : m === "multi" ? "Multiplayer" : ""; if (m === "single") { if (c.ended) item("Professional season", () => done("pro"), proLine(), true); item(c.ended ? "Your old room" : c.begun ? "Continue career" : "Start career", () => done("career"), c.ended ? "The league still runs at night" : c.begun ? `${st.name}, league ${c.league}, night ${c.round + 1}` : "One night, one advert, one seat", !c.ended); item("Quick race", () => done("quick"), "Any circuit, any car"); item("Practice", () => done("practice"), "Empty track, no clock"); if (c.begun) { item("Replay the first night", () => done("story")); item("Start a new career", () => done("again")); } item("Back", () => paint("")); } else if (m === "multi") { item("Online", () => done("online"), "Private lobbies, public races, events", true); if (!phone || pads().length > 1) item("Split screen", () => done("split"), "Two drivers, one sofa"); item("Back", () => paint("")); } else { item("Single player", () => paint("single"), c.ended ? proLine() : c.begun ? `${st.name}, night ${c.round + 1}` : "", true); item("Ranked", () => done("ranked"), rankLine()); item("Multiplayer", () => paint("multi"), "Private lobbies, public races, split screen"); item("Track builder", () => done("builder")); item("Settings", () => done("settings")); } l.back = m ? () => paint("") : null; requestAnimationFrame(() => (list.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true })); };
      const l = layer("menu", el("div", { class: "menu-left" }, el("div", { class: "mini-logo" }, "SRL"), head, list), accountBox(() => done("driver"))); paint(sub); return l;
    });
    if (go === "career") { if (save.career.ended) save.career.done = true; await career(); } if (go === "pro") await pro(); if (go === "quick") await quick("race"); if (go === "practice") await quick("practice"); if (go === "split") await split(); if (go === "settings") await settings(); if (go === "driver") await driver(); if (go === "story") await firstNight(true); if (go === "again" && (await confirm("Start again from the first night? Your current career is lost.", "Start again"))) { restartCareer(); await career(); }
    if (go === "builder") await (await import("./builder.ts")).builder(); if (go === "online" || go === "ranked") await (await import("./online.ts")).online(go === "ranked" ? "ranked" : "hub");
  }
}

interface Choice { track: string; car: string; laps: number; rivals: number; wet: boolean; stops: number }
let last: Choice = { track: "fernhallow-park", car: "gt", laps: 3, rivals: 11, wet: false, stops: 0 };
/** Picks a circuit and a car. Shared by quick race, split screen and private lobbies. */
export function choose(kind: "race" | "practice" | "split" | "lobby", start = last): Promise<Choice | null> {
  const s = showroom(); s.toMenu(); s.side = 1.55; s.zoom = 1.22; s.setCar(start.car);
  return ask<Choice | null>((done) => {
    const c: Choice = { ...start }, grid = el("div", { class: "tracks" }); if (!allTracks().some((t) => t.id === c.track)) c.track = "fernhallow-park"; for (const t of allTracks()) { const b = el("button", { type: "button", "aria-pressed": String(t.id === c.track) }, mapSvg(t), el("b", {}, t.name), el("small", {}, t.kind === "oval" ? "Oval" : t.kind === "street" ? "Street" : t.author === "SRL" ? "Road" : `By ${t.author || "you"}`)); b.addEventListener("click", () => { c.track = t.id; for (const x of grid.children) x.setAttribute("aria-pressed", String(x === b)); lanes(); }); grid.append(b); }
    // Circuits without room for a pit lane say so instead of offering a stop nobody could make.
    const stops = el("div"), lanes = () => { clear(stops); if (kind === "practice") return; const t = getTrack(specFor(c.track)); if (!t.pit) { stops.append(el("p", { class: "dim" }, `No pit lane here. ${t.noPit}`)); return; } stops.append(pick("Pit stops to make", Math.min(c.stops, 3), [[0, "None"], [1, "One"], [2, "Two"], [3, "Three"]], (v) => { c.stops = v; }, "With stops, the tyres are made to wear out during the race.")); }; lanes();
    const fin = (ok: boolean) => { s.side = 1; s.zoom = 1; if (ok) last = { ...c }; done(ok ? c : null); }; const cars = CLASSES.map(([id, n]) => [id, n] as const);
    const l = layer("sheet left choose", el("header", {}, el("h1", {}, kind === "practice" ? "Practice" : kind === "split" ? "Split screen" : kind === "lobby" ? "Race settings" : "Quick race"), backButton(() => fin(false))), el("div", { class: "scroll set-body" }, pick("Car", c.car, cars, (v) => { c.car = v; s.setCar(v); }), el("h3", {}, "Circuit"), grid, kind === "practice" ? null : slider("Laps", c.laps, 1, 30, 1, String, (v) => { c.laps = v; }), kind === "race" || kind === "split" ? slider("Rivals", Math.min(c.rivals, 20), kind === "split" ? 0 : 1, 20, 1, String, (v) => { c.rivals = v; }) : null, pick("Track", c.wet ? 1 : 0, [[0, "Dry"], [1, "Wet"]], (v) => { c.wet = !!v; }), stops), el("nav", { class: "row-nav" }, button(kind === "lobby" ? "Use these" : "Drive", () => fin(true), { class: "btn main", first: true }))); l.back = () => fin(false); return l;
  });
}
export const specFor = (id: string): TrackSpec => allTracks().find((t) => t.id === id) ?? BUILT_IN[0]!;
/** Rivals for a one-off race: two league rivals and a mixed field, at the difficulty in settings. */
export function rivals(n: number, people: { name: string; num: number }[], car: string): Entrant[] { const D = save.settings.difficulty, i = Math.max(0, STAGES.findIndex((s) => s.rounds.some((r) => r.car === car))), F = leagueField(Math.floor(Math.random() * 1e9), i, 1, 1, people[0]!, 0.5).slice(1); const shift = clamp(0.12 + D * 0.85, 0, 1) - fieldSkill(i, 0.5); const pool = F.sort(() => Math.random() - 0.5).slice(0, n).map((e) => ({ ...e, ai: { ...e.ai!, skill: clamp(e.ai!.skill + shift, 0.03, 1) } })); return [...pool, ...people.map((p, k) => ({ id: `p${k}`, name: p.name, num: p.num, look: 0 }))]; }
async function quick(mode: "race" | "practice"): Promise<void> {
  const c = await choose(mode); if (!c) return; const t = specFor(c.track);
  for (;;) { const F = mode === "race" ? rivals(c.rivals, [{ name: nameOf() === "driver" ? "You" : nameOf(), num: save.driver.num }], c.car) : [{ id: "me", name: "You", num: save.driver.num, look: 0 }]; const o: RunOptions = { track: t, car: c.car, mode, laps: c.laps, stops: c.stops, entrants: F, players: [{ car: F.length - 1, device: bestDevice() }], wet: c.wet, restart: true, arrive: 2.6 }; const R = await run(o); let again = R.how === "restart"; if (mode === "race" && R.how === "done") again = (await results(R, [F.length - 1], { again: true })) === "again"; else for (const p of R.session.players) p.hud.show(false); engine.frame = null; R.session.dispose(); if (!again) return; }
}

/** Two on one screen: each picks a device by pressing something on it. */
async function split(): Promise<void> {
  const who = await ask<Device[] | null>((done) => {
    const got: (Device | null)[] = [null, null], box = [0, 1].map((i) => el("div", { class: "seat" }, el("b", {}, `Driver ${i + 1}`), el("span", {}, "Press something"))), start = button("Choose the race", () => done(got as Device[]), { class: "btn main" }); start.disabled = true; let timer = 0;
    const take = (d: Device) => { if (got.includes(d) || (d === "keysL" && got.includes("keys")) ) return; const i = got.indexOf(null); if (i < 0) return; got[i] = d; audio.three(0.1); paint(); }, NAME = (d: Device) => (d === "keysL" ? "W A S D, left Shift" : d === "keysR" ? "Arrow keys, right Shift" : (devices().find((x) => x.id === d)?.name ?? d)), paint = () => { got.forEach((d, i) => { box[i]!.classList.toggle("on", !!d); box[i]!.lastElementChild!.textContent = d ? NAME(d) : "Press something"; }); start.disabled = got.includes(null); if (!start.disabled) start.focus(); };
    const key = (e: KeyboardEvent) => { if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) take("keysL"); else if (e.code.startsWith("Arrow") && got.includes(null)) take("keysR"); }; addEventListener("keydown", key); timer = window.setInterval(() => { for (const g of pads()) { if (g.buttons.some((b) => b.pressed)) take(isWheel(g) && g.mapping !== "standard" ? "wheel" : `pad${g.index}`); } }, 60); const end = (v: Device[] | null) => { removeEventListener("keydown", key); clearInterval(timer); fin(v); }, fin = done; done = end as typeof done;
    const l = layer("dialog seats", el("h2", {}, "Who sits where?"), el("div", { class: "seat-row" }, ...box), el("p", { class: "dim" }, "W for one half of the keyboard, an arrow key for the other, or any button on a controller."), el("nav", { class: "row-nav" }, start, button("Clear", () => { got.fill(null); paint(); }), backButton(() => end(null)))); l.back = () => end(null); l.nav = () => got.includes(null); return l;
  });
  void onNav; if (!who) return; const c = await choose("split"); if (!c) return; const t = specFor(c.track), D = save.driver; const n1 = D.name || "Driver 1";
  for (;;) { const F = rivals(c.rivals, [{ name: n1, num: D.num }, { name: "Driver 2", num: D.num === 72 ? 73 : 72 }], c.car), a = F.length - 2, look2 = { a: "#e9e6df", b: "#d35faa", c: "#fcf551", pattern: 4, num: F[a + 1]!.num, helmet: "#d35faa", helmet2: "#fcf551", finish: 0 }; const R = await run({ track: t, car: c.car, mode: "race", laps: c.laps, stops: c.stops, entrants: F, players: [{ car: a, device: who[0]! }, { car: a + 1, device: who[1]!, look: look2 }], wet: c.wet, restart: true, arrive: 2.6 }); let again = R.how === "restart"; if (R.how === "done") again = (await results(R, [a, a + 1], { again: true })) === "again"; engine.frame = null; R.session.dispose(); if (!again) return; }
}
void time; void persist;
