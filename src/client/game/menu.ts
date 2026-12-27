/** The front of the game: title, main menu, quick race and split screen. */
import { phone, small, touchy } from "../device.ts";
import { fieldSkill, leagueField, STAGES } from "../../sim/career.ts";
import { getTrack } from "../../sim/catalog.ts";
import { specOf } from "../../sim/cars.ts";
import { TIERS } from "../../sim/net.ts";
import { ROUNDS, seasonOver, SERIES } from "../../sim/pro.ts";
import { PLACEMENTS } from "../../sim/rating.ts";
import { clamp } from "../../sim/math.ts";
import type { Entrant } from "../../sim/race.ts";
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { devices, pads, isWheel, type Device } from "../input.ts";
import { cloud, push, signedIn } from "../cloud.ts";
import { awayFor, elsewhere, persist, save, tellAids } from "../store.ts";
import { clear, el, time } from "../ui/dom.ts";
import { SPECIAL } from "../ui/hud.ts";
import { ask, backButton, button, layer, pick, slider, toast } from "../ui/kit.ts";
import { accountBox, anyPress, pressStart } from "../ui/title.ts";
import { clearLens, nameOf, seconds, showroom } from "./app.ts";
import { bodyRow } from "./bodies.ts";
import { allTracks, circuits, mapSvg, SKIES, specFor, under, where, type Sky } from "./circuits.ts";
import { driver } from "./driver.ts";
import { arrive } from "./keeping.ts";
import { levelRow } from "./level.ts";
import { licenceBox, licenceLine, openLicence } from "./licence.ts";
import { bestDevice, results, run, type RunOptions } from "./play.ts";
import { pro } from "./pro.ts";
import { school } from "./school.ts";
import { settings } from "./settings.ts";
import { sheet } from "./sheet.ts";
import { career, firstNight } from "./story.ts";
import { careers, type More } from "./careers.ts";
import { called, initiated, lockedBy, openOr, reached, started, wake } from "../slots.ts";

export const CLASSES: [string, string][] = [["stock", "Stock"], ["cup", "Cup"], ["gt", "GT"], ["formula-oval", "Formula oval"], ["formula", "Formula"], ["volt", "Volt"], ["proto", "Prototype"], ["zenith", "Zenith"]];
/** Those that somebody here has heard of. */
export const openCars = (): [string, string][] => CLASSES.filter(([c]) => c !== "zenith" || initiated());
/** Cars outside the classes: what they are called, and what somebody should know before getting in. Open to everybody, in races that count for nothing. */
export const GUEST: Record<string, readonly [name: string, about: string]> = { shadow: ["Shadow", "A wedge from the eighties, widened until it filled the lane. Twelve cylinders, no trick, and it slides before it bites."] };
const races = (): [string, string][] => [...openCars(), ...Object.entries(GUEST).map(([id, [n]]): [string, string] => [id, n])], trickOf = (car: string): [string, string] => { const x = SPECIAL[specOf(car)!.special]!; return GUEST[car] ? ["Guest car", GUEST[car][1]] : [x.name, x.how]; };
/** Series somebody here has reached; the end of a career opens everything. */
export const unlocked = reached;

/** Your best rank, as the server last told it. */
const rankLine = (): string => { const all = Object.entries(save.ranks), best = all.filter(([, r]) => r.placed).sort((a, b) => b[1].rating - a[1].rating)[0], n = (c: string) => CLASSES.find((x) => x[0] === c)?.[1] ?? c; if (best) return `${n(best[0])}: ${TIERS[best[1].tier]}, ${best[1].rating}`; const some = all.sort((a, b) => b[1].races - a[1].races)[0]; return some ? `${n(some[0])}: placement race ${Math.min(PLACEMENTS, some[1].races + 1)} of ${PLACEMENTS}` : `${PLACEMENTS} placement races to your first rank`; };
const proLine = (): string => { const p = save.career.pro; return p.signed && !seasonOver(p) ? `${SERIES[p.series]!.name}, weekend ${p.round + 1} of ${ROUNDS}` : "Real cars, real sponsors, six weekends"; };
/** Who else drives here. */
const house = (): string => { const n = save.parked.length, a = n ? called(save.parked[0]!.driver) : ""; return !n ? "Start another one beside this one" : n === 1 ? `${called(save.driver)} and ${a}` : `${called(save.driver)}, ${a} and ${n === 2 ? called(save.parked[1]!.driver) : `${n - 1} more`}`; };
/** What else belongs to a career. On a phone it stands below the list of them. */
const around = (): More[] => { const c = save.career; return [...(c.ended ? [{ id: "pro", name: "Professional season", note: proLine() }, { id: "career", name: "Your old room", note: roomLine() }] : []), ...(c.begun ? [{ id: "story", name: "Replay the first night", note: "" }] : [])] as More[]; };
const roomLine = (): string => (save.career.stage < 6 ? "Something in there is lit" : "The league still runs at night"), kartLine = (): string => (save.stats.kart ? `Lessons, and your best lap of ${time(save.stats.kart, 1)}` : "Lessons for every part of driving"), carLine = (): string => { const all = openCars(), mine = all.filter(([id]) => reached(id)).length; return mine === all.length ? "Any circuit, any car" : `Any circuit, ${mine} of ${all.length} cars. The career opens more`; };
type Go = "fresh" | "pro" | "licence" | "ranked" | "career" | "quick" | "practice" | "split" | "online" | "builder" | "settings" | "driver" | "careers" | "story" | "kart";
/** Three cars in the dark, one press, three engines. The music waits for the name on the floor. A second press skips to the menu. */
export async function title(): Promise<void> {
  const s = showroom(); s.restart(); audio.score("off"); await pressStart(awayFor ? `You came back${save.driver.name ? `, ${nameOf()}` : ""}.` : "I have kept a place for you."); s.fire(); let over = false; const until = (sec: number) => new Promise<void>((r) => { const look = () => (over || s.t >= sec ? r() : setTimeout(look, 60)); look(); });
  void until(5.35).then(() => { if (!over) audio.score("title"); }); await anyPress(layer("title", el("p", { class: "whisper skip-line" }, touchy ? "Tap to skip" : "Press again to skip")), undefined, until(8.2)); over = true; s.toLogo(); s.toMenu(); audio.score("title"); void audio.speak(awayFor ? "w_back" : "w_new");
}
export async function mainMenu(): Promise<void> {
  let sub = "";
  for (;;) {
    /* What another device has saved online moves in here, where nothing is running. If the answer takes long, the menu is there first and changes then. */ cloud.home = true; let fresh = (): void => undefined; const late = !cloud.checked || cloud.state === "behind", came = !signedIn() ? null : late || Date.now() - cloud.checked > 60e3 ? arrive().then((x) => { if (x) fresh(); }) : push(); if (came && late) await Promise.race([came, seconds(1.5)]);
    const s = showroom(); s.toMenu(); s.side = 1; s.setCar(STAGES[save.career.stage]!.rounds[Math.min(save.career.round, 2)]!.car); s.relook(); if (engine.swarm.on || engine.post.state.fade + engine.post.state.flash + engine.post.state.splash > 0.2) void clearLens(1); audio.score("title");
    let go = await ask<Go>((done) => {
      fresh = () => done("fresh");
      const list = el("nav", { class: "list big" }), head = el("h1", { class: "crumb" }), c = save.career, st = STAGES[c.stage]!; const item = (n: string, f: () => void, note = "", first = false) => list.append(button(n, f, { class: "item", note, first }));
      /* A small screen gets fewer entries at a time: the licence hangs below the driver, Ranked is with the other people, and everything about careers is behind one of them. */ const lite = small(), kart = c.begun || c.seen.includes("school"), card = lite ? licenceBox(() => done("licence")) : null, extra = lite ? el("nav", { class: "menu-also" }, button("Track builder", () => done("builder")), button("Settings", () => done("settings"))) : null;
      const few = (m: string): void => {
        if (m === "single") { const any = started(save) || save.parked.length > 0; item("Career", () => done(any ? "careers" : "career"), c.ended ? proLine() : c.begun ? `${st.name}, league ${c.league}, night ${c.round + 1}` : any ? house() : "One night, one advert, one seat", true); item("Race", () => done("quick"), carLine()); item("Practice", () => (kart ? paint("practice") : done("practice")), kart ? "An empty track, or karting" : "Empty track, no clock"); item("Back", () => paint("")); }
        else if (m === "practice") { item("Free practice", () => done("practice"), "Empty track, no clock", true); item("Karting", () => done("kart"), kartLine()); item("Back", () => paint("single")); }
        else if (m === "multi") { item("Online", () => done("online"), "Private lobbies, public races, events", true); item("Ranked", () => done("ranked"), rankLine()); if (!phone || pads().length > 1) item("Split screen", () => done("split"), "Two drivers, one sofa"); item("Back", () => paint("")); }
        else { item("Single player", () => paint("single"), c.ended ? proLine() : c.begun ? `${st.name}, night ${c.round + 1}` : "Career, race, practice", true); item("Multiplayer", () => paint("multi"), "Online, ranked"); }
        card!.hidden = extra!.hidden = !!m;
      };
      const paint = (m: string) => { sub = m; clear(list); head.textContent = m === "single" ? "Single player" : m === "multi" ? "Multiplayer" : m === "practice" ? "Practice" : ""; if (lite) few(m); else if (m === "single") { if (c.ended) item("Professional season", () => done("pro"), proLine(), true); item(c.ended ? "Your old room" : c.begun ? "Continue career" : "Start career", () => done("career"), c.ended ? roomLine() : c.begun ? `${st.name}, league ${c.league}, night ${c.round + 1}` : "One night, one advert, one seat", !c.ended); if (started(save) || save.parked.length) item("Careers", () => done("careers"), house()); item("Quick race", () => done("quick"), carLine()); item("Practice", () => done("practice"), "Empty track, no clock"); if (c.begun || c.seen.includes("school")) item("Karting", () => done("kart"), kartLine()); if (c.begun) item("Replay the first night", () => done("story")); item("Back", () => paint("")); } else if (m === "multi") { item("Online", () => done("online"), "Private lobbies, public races, events", true); if (!phone || pads().length > 1) item("Split screen", () => done("split"), "Two drivers, one sofa"); item("Back", () => paint("")); } else { item("Single player", () => paint("single"), c.ended ? proLine() : c.begun ? `${st.name}, night ${c.round + 1}` : "", true); item("Racing licence", () => done("licence"), licenceLine()); item("Ranked", () => done("ranked"), rankLine()); item("Multiplayer", () => paint("multi"), "Private lobbies, public races, split screen"); item("Track builder", () => done("builder")); item("Settings", () => done("settings")); } list.style.setProperty("--n", String(list.children.length)); l.back = m ? () => paint(m === "practice" ? "single" : "") : null; requestAnimationFrame(() => (list.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true })); };
      const l = layer("menu", el("div", { class: "menu-left" }, el("div", { class: "mini-logo" }, "SRL"), head, list, extra), lite ? el("div", { class: "menu-corner" }, accountBox(() => done("driver")), card) : accountBox(() => done("driver"))); paint(!lite && sub === "practice" ? "single" : sub);
      /* Once the menu can be seen, however long that took. */ requestAnimationFrame(() => requestAnimationFrame(() => { if (tellAids()) toast("Your Sim driver aids have new values. With the old ones the car would now spin. See Settings, Driving.", 9000); })); return l;
    });
    /* Somebody has played on in another window. From here it would be the old state that goes on. */ if (elsewhere()) { location.reload(); return; }
    fresh = () => undefined; if (go !== "licence" && go !== "online" && go !== "ranked" && go !== "fresh") cloud.home = false;
    if (go === "careers") { const to = await careers(small() ? around() : []); if (to === "go") { if (save.career.ended) await pro(); else await career(); /* Somebody new who never sat down leaves no trace. */ if (!started(save) && save.parked.length) wake(0); } else if (to !== "back") go = to; }
    if (go === "career") { if (save.career.ended) save.career.done = true; await career(); } if (go === "pro") await pro(); if (go === "kart") await school(true); if (go === "quick") await quick("race"); if (go === "practice") await quick("practice"); if (go === "split") await split(); if (go === "settings") await settings(); if (go === "driver") await driver(); if (go === "story") await firstNight(true, true);
    if (go === "builder") await (await import("./builder.ts")).builder(); if (go === "licence") await openLicence(); if (go === "online" || go === "ranked") await (await import("./online.ts")).online(go === "ranked" ? "ranked" : "hub");
  }
}

interface Choice { track: string; car: string; laps: number; rivals: number; sky: Sky; stops: number; safety: boolean }
let last: Choice = { track: "fernhallow-park", car: "gt", laps: 3, rivals: 11, sky: "", stops: 0, safety: true };
/** Picks a circuit and a car. Shared by quick race, split screen and private lobbies. */
export function choose(kind: "race" | "practice" | "split" | "lobby", start = last): Promise<Choice | null> {
  /* A lobby may already have a car that its new host has not reached. That one stays allowed. */ const given = kind === "lobby" && start !== last ? start.car : "", shut = (id: string): string | null => (id === given ? null : lockedBy(id)); start = { ...start, car: given || openOr(start.car) }; const s = showroom(); s.toMenu(); s.side = 1.55; s.zoom = 1.22; s.setCar(start.car);
  return ask<Choice | null>((done) => {
    const c: Choice = { ...start }; if (!allTracks().some((t) => t.id === c.track)) c.track = "fernhallow-park"; const head = el("h3", {}), title = () => { head.textContent = `Circuit: ${specFor(c.track).name}`; }, list = circuits(c.track, (t) => { c.track = t.id; title(); lanes(); chosen(); }); title(); let chosen = (): void => undefined;
    // Circuits without room for a pit lane say so instead of offering a stop nobody could make.
    const stops = el("div"), lanes = () => { clear(stops); if (kind === "practice") return; const t = getTrack(specFor(c.track)); if (!t.pit) { stops.append(el("p", { class: "dim" }, `No pit lane here. ${t.noPit}`)); return; } stops.append(pick("Pit stops to make", Math.min(c.stops, 3), [[0, "None"], [1, "One"], [2, "Two"], [3, "Three"]], (v) => { c.stops = v; }, "With stops, the tyres are made to wear out during the race.")); }; lanes();
    const paper = sheet(), fin = (ok: boolean) => { if (ok && shut(c.car)) return; s.side = 1; s.zoom = 1; if (ok) last = { ...c }; done(ok ? c : null); }; const cars = races().map(([id, n]) => [id, n] as const);
    const trick = el("p", { class: "trick", role: "status" }), skin = bodyRow(() => s.relook()), tell = () => { const [n, how] = trickOf(c.car); skin.show(c.car); clear(trick); const by = shut(c.car); if (by) trick.append(el("span", { class: "shut" }, `Locked. Reach ${by} in the career to drive it.`)); trick.append(el("b", {}, n), ` ${how}`); paper.show(c.car, cars.find(([id]) => id === c.car)![1]); }; tell();
    const name = kind === "practice" ? "Practice" : kind === "split" ? "Split screen" : kind === "lobby" ? "Race settings" : small() ? "Race" : "Quick race", laps = kind === "practice" ? null : slider("Laps", c.laps, 1, 30, 1, String, (v) => { c.laps = v; }), rivals = kind === "race" || kind === "split" ? slider("Rivals", Math.min(c.rivals, 20), kind === "split" ? 0 : 1, 20, 1, String, (v) => { c.rivals = v; }) : null, level = kind === "race" || kind === "split" ? levelRow("How fast they are", save.settings.difficulty, (d) => { save.settings.difficulty = d; persist(); }) : null, sky = pick("Light and weather", c.sky, SKIES, (v) => { c.sky = v; }, "Rain takes grip away. The rest is only for the eyes."), safety = kind === "practice" ? null : pick("Safety car", c.safety ? 1 : 0, [[1, "After crashes"], [0, "Never"]], (v) => { c.safety = !!v; }, "It closes the field up while a wreck is cleared away."), drive = button(kind === "lobby" ? "Use these" : "Drive", () => fin(true), { class: "btn main", first: true }), wheels = pick("Car", c.car, cars, (v) => { c.car = v; s.setCar(v); tell(); drive.disabled = !!shut(v); chosen(); }); /* All of them can be looked at. */ [...wheels.querySelectorAll("button")].forEach((b, i) => { const by = shut(cars[i]![0]); if (by) { b.classList.add("locked"); b.setAttribute("aria-label", `${cars[i]![1]}, locked until ${by}`); } });
    if (small()) {
      // On a phone: what you have chosen on one page, and a page of its own for each thing there is to choose.
      type At = "" | "car" | "track" | "more"; const title2 = el("h1", {}, name), carB = el("b"), carS = el("small"), way = el("i"), wayB = el("b"), wayS = el("small"), card = (k: string, to: At, ...kids: HTMLElement[]) => el("button", { type: "button", class: "ch-card", onclick: () => show(to) }, el("span", {}, k), ...kids), pages: Record<At, HTMLElement> = { "": el("div", { class: "scroll set-body" }, el("div", { class: "ch-two" }, card("Car", "car", carB, carS), card("Circuit", "track", way, wayB, wayS)), laps, rivals, level), car: el("div", { class: "scroll set-body" }, wheels, skin.root, trick, paper.root), track: el("div", { class: "scroll set-body" }, list.root), more: el("div", { class: "scroll set-body" }, sky, stops, safety) };
      let at: At = ""; const more = button("Weather, stops", () => show("more"), { class: "btn" }), ready = button("Done", () => show(""), { class: "btn main" }), show = (to: At): void => { at = to; for (const [k, e] of Object.entries(pages)) e.hidden = k !== to; title2.textContent = { "": name, car: "Car", track: "Circuit", more: "Weather, stops" }[to]; for (const b of [drive, more]) b.hidden = !!to; ready.hidden = !to || to === "track"; l.root.classList.toggle("whole", to === "track"); };
      chosen = () => { const t = specFor(c.track); carB.textContent = cars.find(([id]) => id === c.car)![1]; const by = shut(c.car); carS.textContent = by ? `Locked until ${by}` : trickOf(c.car)[0]; clear(way); way.append(mapSvg(t)); wayB.textContent = t.name; wayS.textContent = where(t); if (at === "track") show(""); };
      const l = layer("sheet left choose", el("header", {}, title2, backButton(() => l.back!())), ...Object.values(pages), el("nav", { class: "row-nav" }, drive, more, ready)); show(""); chosen(); l.back = () => { if (at) show(""); else fin(false); }; l.nav = (n) => { if ((n !== "prev" && n !== "next") || at !== "track") return false; list.turn(n === "next" ? 1 : -1); return true; }; return l;
    }
    const l = layer("sheet left choose", el("header", {}, el("h1", {}, name), backButton(() => fin(false))), el("div", { class: "scroll set-body" }, wheels, skin.root, trick, head, list.root, laps, rivals, level, sky, stops, safety), el("nav", { class: "row-nav" }, drive), paper.root); l.back = () => fin(false); l.nav = (n) => { if (n !== "prev" && n !== "next") return false; list.turn(n === "next" ? 1 : -1); return true; }; return l;
  });
}
/** Rivals for a one-off race: two league rivals and a mixed field, at the difficulty in settings. */
export function rivals(n: number, people: { name: string; num: number }[], car: string): Entrant[] { const D = save.settings.difficulty, i = Math.max(0, STAGES.findIndex((s) => s.rounds.some((r) => r.car === car))), F = leagueField(Math.floor(Math.random() * 1e9), i, 1, 1, people[0]!, 0.5).slice(1); const shift = clamp(0.12 + D * 0.85, 0, 1) - fieldSkill(i, 0.5); const pool = F.sort(() => Math.random() - 0.5).slice(0, n).map((e) => ({ ...e, ai: { ...e.ai!, skill: clamp(e.ai!.skill + shift, 0.03, 1) } })); return [...pool, ...people.map((p, k) => ({ id: `p${k}`, name: p.name, num: p.num, look: 0 }))]; }
async function quick(mode: "race" | "practice"): Promise<void> {
  const c = await choose(mode); if (!c) return; const t = specFor(c.track);
  for (;;) { const F = mode === "race" ? rivals(c.rivals, [{ name: nameOf() === "driver" ? "You" : nameOf(), num: save.driver.num }], c.car) : [{ id: "me", name: "You", num: save.driver.num, look: 0 }]; const o: RunOptions = { track: t, car: c.car, mode, laps: c.laps, stops: c.stops, calm: !c.safety, entrants: F, players: [{ car: F.length - 1, device: bestDevice() }], ...under(c.sky, t), restart: true, arrive: 3.8 }; const R = await run(o); let again = R.how === "restart"; if (mode === "race" && R.how === "done") again = (await results(R, [F.length - 1], { again: true })) === "again"; else for (const p of R.session.players) p.hud.show(false); engine.frame = null; R.session.dispose(); if (!again) return; }
}

/** Two on one screen: each picks a device by pressing something on it. */
async function split(): Promise<void> {
  const who = await ask<Device[] | null>((done) => {
    const got: (Device | null)[] = [null, null], box = [0, 1].map((i) => el("div", { class: "seat" }, el("b", {}, `Driver ${i + 1}`), el("span", {}, "Press something"))), start = button("Choose the race", () => done(got as Device[]), { class: "btn main" }); start.disabled = true; let timer = 0;
    const take = (d: Device) => { if (got.includes(d) || (d === "keysL" && got.includes("keys")) ) return; const i = got.indexOf(null); if (i < 0) return; got[i] = d; audio.three(0.1); paint(); }, NAME = (d: Device) => (d === "keysL" ? "W A S D, left Shift" : d === "keysR" ? "Arrow keys, right Shift" : (devices().find((x) => x.id === d)?.name ?? d)), paint = () => { got.forEach((d, i) => { box[i]!.classList.toggle("on", !!d); box[i]!.lastElementChild!.textContent = d ? NAME(d) : "Press something"; }); start.disabled = got.includes(null); if (!start.disabled) start.focus(); };
    const key = (e: KeyboardEvent) => { if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) take("keysL"); else if (e.code.startsWith("Arrow") && got.includes(null)) take("keysR"); }; addEventListener("keydown", key); timer = window.setInterval(() => { for (const g of pads()) { if (g.buttons.some((b) => b.pressed)) take(isWheel(g) && g.mapping !== "standard" ? "wheel" : `pad${g.index}`); } }, 60); const end = (v: Device[] | null) => { removeEventListener("keydown", key); clearInterval(timer); fin(v); }, fin = done; done = end as typeof done;
    const l = layer("dialog seats", el("h2", {}, "Who sits where?"), el("div", { class: "seat-row" }, ...box), el("p", { class: "dim" }, "W for one half of the keyboard, an arrow key for the other, or any button on a controller."), el("nav", { class: "row-nav" }, start, button("Clear", () => { got.fill(null); paint(); }), backButton(() => end(null)))); l.back = () => end(null); l.nav = () => got.includes(null); return l;
  });
  if (!who) return; const c = await choose("split"); if (!c) return; const t = specFor(c.track), D = save.driver; const n1 = D.name || "Driver 1";
  for (;;) { const F = rivals(c.rivals, [{ name: n1, num: D.num }, { name: "Driver 2", num: D.num === 72 ? 73 : 72 }], c.car), a = F.length - 2, look2 = { a: "#e9e6df", b: "#d35faa", c: "#fcf551", pattern: 4, num: F[a + 1]!.num, helmet: "#d35faa", helmet2: "#fcf551", finish: 0 }; const R = await run({ track: t, car: c.car, mode: "race", laps: c.laps, stops: c.stops, calm: !c.safety, entrants: F, players: [{ car: a, device: who[0]! }, { car: a + 1, device: who[1]!, look: look2 }], ...under(c.sky, t), restart: true, arrive: 3.8 }); let again = R.how === "restart"; if (R.how === "done") again = (await results(R, [a, a + 1], { again: true })) === "again"; engine.frame = null; R.session.dispose(); if (!again) return; }
}
