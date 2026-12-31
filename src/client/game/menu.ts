/** The front of the game: title, main menu, a race of your own, time attack and split screen. */
import { phone, small, touchy } from "../device.ts";
import { fieldSkill, leagueField, nerveOf, STAGES } from "../../sim/career.ts";
import { getTrack } from "../../sim/catalog.ts";
import { BUILT_IN } from "../../sim/tracks.data.ts";
import { specOf } from "../../sim/cars.ts";
import { letterOf } from "../../sim/licence.ts";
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
import { still, turn } from "../ui/sweep.ts";
import { accountBox, anyPress, pressStart } from "../ui/title.ts";
import { clearLens, nameOf, seconds, showroom } from "./app.ts";
import { bodyRow } from "./bodies.ts";
import { allTracks, circuits, mapSvg, SKIES, specFor, under, where, type Sky } from "./circuits.ts";
import { driver } from "./driver.ts";
import { arrive } from "./keeping.ts";
import { foxBox, labs } from "./labs.ts";
import { levelRow } from "./level.ts";
import { known, openLicence } from "./licence.ts";
import { bestDevice, results, run, type RunOptions } from "./play.ts";
import { pro } from "./pro.ts";
import { school } from "./school.ts";
import { settings } from "./settings.ts";
import { sheet } from "./sheet.ts";
import { career, firstNight } from "./story.ts";
import { opening } from "./opening.ts";
import { identity } from "./identity.ts";
import { record } from "../laps.ts";
import { attack } from "./attack.ts";
import { offerForce } from "./wheelforce.ts";
import { initiated, lockedBy, openOr, reached } from "../slots.ts";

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
/** Where the career stands, or what waits if there is none. */
const careerLine = (): string => { const c = save.career, st = STAGES[c.stage]!; return c.ended ? proLine() : c.begun ? `${st.name}, league ${c.league}, ${c.last ? "one race left" : `night ${c.round + 1}`}` : "One night, one advert, one seat"; };
const carLine = (): string => { const all = openCars(), mine = all.filter(([id]) => reached(id)).length; return mine === all.length ? "Any circuit, any car" : `Any circuit, ${mine} of ${all.length} cars. The career opens more`; };
/** Ranked begins with the racing licence, so as long as that is missing, it is what the menu speaks of. */
const rankedLine = (): string => { const l = known(); return !l ? "Racing licence first, then six tiers" : l.held ? "Your racing licence is suspended" : !letterOf(l) ? "Three tests make your racing licence valid" : rankLine(); };
/** What there is to do in the career. Going on comes first, and what else there is depends on how far the story has come. */
const around = (): { id: "career" | "room" | "before" | "kart" | "story"; name: string; note: string }[] => { const c = save.career, m: ReturnType<typeof around> = [{ id: "career", name: c.ended ? "Professional season" : c.begun ? "Continue" : "Start", note: careerLine() }]; if (c.ended) m.push({ id: "room", name: "Your old room", note: c.stage < 6 ? "Something in there is lit" : "The league still runs at night" }); if (c.begun || c.seen.includes("opening")) m.push({ id: "before", name: "Before all that", note: "A Sunday in October, and the last race of seat 21" }); if (c.begun || c.seen.includes("school")) m.push({ id: "kart", name: "Karting", note: save.stats.kart ? `Lessons, and your best lap of ${time(save.stats.kart, 1)}` : "Lessons for every part of driving" }); if (c.begun) m.push({ id: "story", name: "The first night", note: "Once more, from the advert on" }); return m; };
/** Two people need two things to hold on to, and a phone offers only one. */
const sofa = (): boolean => !phone || pads().length > 1;

/** The main menu, page by page: its name, and the page that Back leads to. */
type Page = "" | "play" | "career" | "multi" | "online";
const PAGES: Record<Page, readonly [name: string, up: Page | null]> = { "": ["", null], play: ["Play", ""], career: ["Career", "play"], multi: ["Multiplayer", ""], online: ["Online", "multi"] };
type Go = "fresh" | "career" | "room" | "before" | "kart" | "story" | "attack" | "race" | "private" | "public" | "ranked" | "split" | "builder" | "settings" | "you" | "labs";
/** What somebody saves online may still move in while one of these is open. */
const NEAR: readonly Go[] = ["fresh", "private", "public", "ranked"];
/** Three cars in the dark, one press, three engines. The music waits for the name on the floor. A second press skips to the menu. */
export async function title(): Promise<void> {
  const s = showroom(); s.restart(); audio.score("off"); await pressStart(awayFor ? `You came back${save.driver.name ? `, ${nameOf()}` : ""}.` : "I have kept a place for you."); s.fire(); let over = false; const until = (sec: number) => new Promise<void>((r) => { const look = () => (over || s.t >= sec ? r() : setTimeout(look, 60)); look(); });
  void until(5.35).then(() => { if (!over) audio.score("title"); }); await anyPress(layer("title", el("p", { class: "whisper skip-line" }, touchy ? "Tap to skip" : "Press again to skip")), undefined, until(8.2)); over = true; s.toLogo(); s.toMenu(); audio.score("title"); void audio.speak(awayFor ? "w_back" : "w_new");
}
export async function mainMenu(): Promise<void> {
  let sub: Page = ""; /** What was chosen last on each page. Whoever comes back finds it under the thumb. */ const was: Partial<Record<Page, string>> = {};
  for (;;) {
    /* What another device has saved online moves in here, where nothing is running. If the answer takes long, the menu is there first and changes then. */ cloud.home = true; let fresh = (): void => undefined; const late = !cloud.checked || cloud.state === "behind", came = !signedIn() ? null : late || Date.now() - cloud.checked > 60e3 ? arrive().then((x) => { if (x) fresh(); }) : push(); if (came && late) await Promise.race([came, seconds(1.5)]);
    const s = showroom(); s.toMenu(); s.side = 1; s.setCar(STAGES[save.career.stage]!.rounds[Math.min(save.career.round, 2)]!.car); s.relook(); if (engine.swarm.on || engine.post.state.fade + engine.post.state.flash + engine.post.state.splash > 0.2) void clearLens(1); audio.score("title");
    const go = await ask<Go>((done) => {
      fresh = () => { still(); done("fresh"); };
      const list = el("nav", { class: "list big" }), head = el("h1", { class: "crumb" }), item = (n: string, f: () => void, note = ""): void => { list.append(button(n, () => { was[sub] = n; f(); }, { class: "item", note })); };
      const pages: Record<Page, () => void> = {
        "": () => { item("Play", () => paint("play"), save.career.begun ? careerLine() : "Career, time attack, race"); item("Multiplayer", () => paint("multi"), sofa() ? "Online, ranked, split screen" : "Online and ranked"); item("Track builder", () => done("builder")); item("Settings", () => done("settings")); },
        play: () => { item("Career", () => (around().length > 1 ? paint("career") : done("career")), careerLine()); item("Time attack", () => done("attack"), "An empty track, and your best lap to beat"); item("Race", () => done("race"), carLine()); },
        career: () => { for (const x of around()) item(x.name, () => done(x.id), x.note); },
        multi: () => { item("Online", () => paint("online"), "With friends, or against whoever is there"); item("Ranked", () => done("ranked"), rankedLine()); if (sofa()) item("Split screen", () => done("split"), "Two drivers, one sofa"); },
        online: () => { item("Private", () => done("private"), "Your own lobby, or a friend's with its code"); item("Public", () => done("public"), "Races anybody can join"); },
      };
      const paint = (p: Page): void => {
        const back = PAGES[sub][1] === p; sub = p; const [name, up] = PAGES[p]; turn(list, back, () => { clear(list); head.textContent = name; pages[p](); if (up !== null) list.append(button("Back", () => paint(up), { class: "item" })); }); l.back = up === null ? null : () => paint(up);
        list.style.setProperty("--n", String(list.children.length)); const at = ([...list.children] as HTMLElement[]).find((b) => b.firstElementChild?.textContent === was[p]) ?? (list.firstElementChild as HTMLElement); requestAnimationFrame(() => at.focus({ preventScroll: true }));
      };
      const l = layer("menu", el("div", { class: "menu-left" }, el("div", { class: "mini-logo" }, "SRL"), head, list), accountBox(() => done("you")), foxBox(() => done("labs"))); paint(sub === "career" && around().length < 2 ? "play" : sub);
      /* Whoever set up a wheel long ago hears once that it could pull. */ requestAnimationFrame(() => requestAnimationFrame(() => { if (l.root.isConnected) void offerForce(); }));
      /* Once the menu can be seen, however long that took. */ requestAnimationFrame(() => requestAnimationFrame(() => { if (tellAids()) toast("Your Sim driver aids have new values. With the old ones the car would now spin. See Settings, Driving.", 9000); })); return l;
    });
    /* Somebody has played on in another window. From here it would be the old state that goes on. */ if (elsewhere()) { location.reload(); return; }
    fresh = () => undefined; if (!NEAR.includes(go)) cloud.home = false;
    if (go === "career") await onward(); if (go === "room") { save.career.done = true; await career(); } if (go === "before") await opening(true); if (go === "kart") await school(true); if (go === "story") await firstNight(true, true); if (go === "attack") { const c = await choose("attack"); if (c) await attack(c, races().find(([id]) => id === c.car)![1]); } if (go === "race") await race(); if (go === "split") await split(); if (go === "settings") await settings(); if (go === "you") await you(); if (go === "labs") await labs([[BUILT_IN.filter((t) => !t.theme.realm || initiated()).length, "circuits"], [races().length, "cars"], [STAGES.length - (initiated() ? 0 : 1), "series"]]);
    if (go === "builder") await (await import("./builder.ts")).builder(); if (go === "private" || go === "public" || go === "ranked") await (await import("./online.ts")).online(go);
  }
}
/** On with the career, wherever it stands. */
const onward = (): Promise<void> => (save.career.ended ? pro() : career());
/** Everything that is you, behind your face in the corner: licence, profile, career and settings. */
async function you(): Promise<void> {
  for (;;) {
    const to = await identity(careerLine()); /* Whoever signs in on the way to the licence gets their career here, and nothing else is open then that could still hold the old one. */ cloud.home = to === "licence"; if (!to) return;
    if (to === "licence") await openLicence(); else if (to === "driver") await driver(); else if (to === "settings") await settings(); else { await onward(); return; } cloud.home = false;
  }
}

interface Choice { track: string; car: string; laps: number; rivals: number; sky: Sky; stops: number; safety: boolean }
let last: Choice = { track: "fernhallow-park", car: "gt", laps: 3, rivals: 11, sky: "", stops: 0, safety: true };
/** Picks a circuit and a car. Shared by race, time attack, split screen and private lobbies. */
export function choose(kind: "race" | "attack" | "split" | "lobby", start = last): Promise<Choice | null> {
  /* A lobby may already have a car that its new host has not reached. That one stays allowed. */ const given = kind === "lobby" && start !== last ? start.car : "", shut = (id: string): string | null => (id === given ? null : lockedBy(id)); start = { ...start, car: given || openOr(start.car) }; const s = showroom(); s.toMenu(); s.side = 1.55; s.zoom = 1.22; s.setCar(start.car);
  return ask<Choice | null>((done) => {
    /* Time attack is about one lap: the best you have here. */ const mark = kind === "attack" ? el("p", { class: "ch-mark", role: "status" }) : null, tellMark = (): void => { if (!mark) return; const r = record(save.stats, c.track, c.car, under(c.sky, specFor(c.track)).wet).best; clear(mark); mark.append(...(r ? ["Your best lap here ", el("b", {}, time(r))] : ["No lap of yours here yet. The first one is the one to beat."])); };
    const c: Choice = { ...start }; /* Split screen may have left none, and a race of your own needs one. */ if (kind === "race") c.rivals = Math.max(1, c.rivals); if (!allTracks().some((t) => t.id === c.track)) c.track = "fernhallow-park"; const head = el("h3", {}), title = () => { head.textContent = `Circuit: ${specFor(c.track).name}`; tellMark(); }, list = circuits(c.track, (t) => { c.track = t.id; title(); lanes(); chosen(); }); title(); let chosen = (): void => undefined;
    // Circuits without room for a pit lane say so instead of offering a stop nobody could make.
    const stops = el("div"), lanes = () => { clear(stops); if (kind === "attack") return; const t = getTrack(specFor(c.track)); if (!t.pit) { stops.append(el("p", { class: "dim" }, `No pit lane here. ${t.noPit}`)); return; } stops.append(pick("Pit stops to make", Math.min(c.stops, 3), [[0, "None"], [1, "One"], [2, "Two"], [3, "Three"]], (v) => { c.stops = v; }, "With stops, the tyres are made to wear out during the race.")); }; lanes();
    const paper = sheet(), fin = (ok: boolean) => { if (ok && shut(c.car)) return; s.side = 1; s.zoom = 1; if (ok) last = { ...c }; done(ok ? c : null); }; const cars = races().map(([id, n]) => [id, n] as const);
    const trick = el("p", { class: "trick", role: "status" }), skin = bodyRow(() => s.relook()), tell = () => { const [n, how] = trickOf(c.car); tellMark(); skin.show(c.car); clear(trick); const by = shut(c.car); if (by) trick.append(el("span", { class: "shut" }, `Locked. Reach ${by} in the career to drive it.`)); trick.append(el("b", {}, n), ` ${how}`); paper.show(c.car, cars.find(([id]) => id === c.car)![1]); }; tell();
    const name = kind === "attack" ? "Time attack" : kind === "split" ? "Split screen" : kind === "lobby" ? "Race settings" : "Race", laps = kind === "attack" ? null : slider("Laps", c.laps, 1, 30, 1, String, (v) => { c.laps = v; }), rivals = kind === "race" || kind === "split" ? slider("Rivals", Math.min(c.rivals, 20), kind === "split" ? 0 : 1, 20, 1, String, (v) => { c.rivals = v; }) : null, level = kind === "race" || kind === "split" ? levelRow("How fast they are", save.settings.difficulty, (d) => { save.settings.difficulty = d; persist(); }) : null, sky = pick("Light and weather", c.sky, SKIES, (v) => { c.sky = v; tellMark(); }, "Rain takes grip away. The rest is only for the eyes."), safety = kind === "attack" ? null : pick("Safety car", c.safety ? 1 : 0, [[1, "After crashes"], [0, "Never"]], (v) => { c.safety = !!v; }, "It closes the field up while a wreck is cleared away."), drive = button(kind === "lobby" ? "Use these" : "Drive", () => fin(true), { class: "btn main", first: true }), wheels = pick("Car", c.car, cars, (v) => { c.car = v; s.setCar(v); tell(); drive.disabled = !!shut(v); chosen(); }); /* All of them can be looked at. */ [...wheels.querySelectorAll("button")].forEach((b, i) => { const by = shut(cars[i]![0]); if (by) { b.classList.add("locked"); b.setAttribute("aria-label", `${cars[i]![1]}, locked until ${by}`); } });
    if (small()) {
      // On a phone: what you have chosen on one page, and a page of its own for each thing there is to choose.
      type At = "" | "car" | "track" | "more"; const title2 = el("h1", {}, name), carB = el("b"), carS = el("small"), way = el("i"), wayB = el("b"), wayS = el("small"), card = (k: string, to: At, ...kids: HTMLElement[]) => el("button", { type: "button", class: "ch-card", onclick: () => show(to) }, el("span", {}, k), ...kids), pages: Record<At, HTMLElement> = { "": el("div", { class: "scroll set-body" }, el("div", { class: "ch-two" }, card("Car", "car", carB, carS), card("Circuit", "track", way, wayB, wayS)), mark, laps, rivals, level), car: el("div", { class: "scroll set-body" }, wheels, skin.root, trick, paper.root), track: el("div", { class: "scroll set-body" }, list.root), more: el("div", { class: "scroll set-body" }, sky, stops, safety) };
      let at: At = ""; const rest = kind === "attack" ? "Weather" : "Weather, stops", more = button(rest, () => show("more"), { class: "btn" }), ready = button("Done", () => show(""), { class: "btn main" }), show = (to: At): void => { at = to; for (const [k, e] of Object.entries(pages)) e.hidden = k !== to; title2.textContent = { "": name, car: "Car", track: "Circuit", more: rest }[to]; for (const b of [drive, more]) b.hidden = !!to; ready.hidden = !to || to === "track"; l.root.classList.toggle("whole", to === "track"); };
      chosen = () => { const t = specFor(c.track); carB.textContent = cars.find(([id]) => id === c.car)![1]; const by = shut(c.car); carS.textContent = by ? `Locked until ${by}` : trickOf(c.car)[0]; clear(way); way.append(mapSvg(t)); wayB.textContent = t.name; wayS.textContent = where(t); if (at === "track") show(""); };
      const l = layer("sheet left choose", el("header", {}, title2, backButton(() => l.back!())), ...Object.values(pages), el("nav", { class: "row-nav" }, drive, more, ready)); show(""); chosen(); l.back = () => { if (at) show(""); else fin(false); }; l.nav = (n) => { if ((n !== "prev" && n !== "next") || at !== "track") return false; list.turn(n === "next" ? 1 : -1); return true; }; return l;
    }
    const l = layer("sheet left choose", el("header", {}, el("h1", {}, name), backButton(() => fin(false))), el("div", { class: "scroll set-body" }, wheels, skin.root, trick, head, list.root, laps, rivals, level, sky, stops, safety), mark, el("nav", { class: "row-nav" }, drive), paper.root); l.back = () => fin(false); l.nav = (n) => { if (n !== "prev" && n !== "next") return false; list.turn(n === "next" ? 1 : -1); return true; }; return l;
  });
}
/** Rivals for a one-off race: two league rivals and a mixed field, at the difficulty in settings. */
export function rivals(n: number, people: { name: string; num: number }[], car: string): Entrant[] { const D = save.settings.difficulty, i = Math.max(0, STAGES.findIndex((s) => s.rounds.some((r) => r.car === car))), F = leagueField(Math.floor(Math.random() * 1e9), i, 1, 1, people[0]!, 0.5).slice(1); const shift = clamp(0.12 + D * 0.85, 0, 1) - fieldSkill(i, 0.5); const pool = F.sort(() => Math.random() - 0.5).slice(0, n).map((e) => ({ ...e, ai: { ...e.ai!, skill: clamp(e.ai!.skill + shift, 0.03, 1), nerve: clamp(e.ai!.nerve + nerveOf(D), 0.03, 1) } })); return [...pool, ...people.map((p, k) => ({ id: `p${k}`, name: p.name, num: p.num, look: 0 }))]; }
async function race(): Promise<void> {
  const c = await choose("race"); if (!c) return; const t = specFor(c.track);
  for (;;) { const F = rivals(c.rivals, [{ name: nameOf() === "driver" ? "You" : nameOf(), num: save.driver.num }], c.car), me = F.length - 1; const o: RunOptions = { track: t, car: c.car, mode: "race", laps: c.laps, stops: c.stops, calm: !c.safety, entrants: F, players: [{ car: me, device: bestDevice() }], ...under(c.sky, t), restart: true, arrive: 3.8 }; const R = await run(o); let again = R.how === "restart"; if (R.how === "done") again = (await results(R, [me], { again: true })) === "again"; else for (const p of R.session.players) p.hud.show(false); engine.frame = null; R.session.dispose(); if (!again) return; }
}

/** Two on one screen: each picks a device by pressing something on it. */
async function split(): Promise<void> {
  const who = await ask<Device[] | null>((done) => {
    const got: (Device | null)[] = [null, null], box = [0, 1].map((i) => el("div", { class: "seat" }, el("b", {}, `Driver ${i + 1}`), el("span", {}, "Press something"))), start = button("Choose the race", () => done(got as Device[]), { class: "btn main" }); start.disabled = true; let timer = 0;
    const take = (d: Device) => { if (got.includes(d) || (d === "keysL" && got.includes("keys")) ) return; const i = got.indexOf(null); if (i < 0) return; got[i] = d; audio.three(0.1); paint(); }, NAME = (d: Device) => (d === "keysL" ? "W A S D, left Shift" : d === "keysR" ? "Arrow keys, right Shift" : (devices().find((x) => x.id === d)?.name ?? d)), paint = () => { got.forEach((d, i) => { box[i]!.classList.toggle("on", !!d); box[i]!.lastElementChild!.textContent = d ? NAME(d) : "Press something"; }); start.disabled = got.includes(null); if (!start.disabled) start.focus(); };
    const key = (e: KeyboardEvent) => { if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) take("keysL"); else if (e.code.startsWith("Arrow") && got.includes(null)) take("keysR"); }; addEventListener("keydown", key); timer = window.setInterval(() => { for (const g of pads()) { if (g.buttons.some((b) => b.pressed)) take(isWheel(g) && g.mapping !== "standard" ? "wheel" : `pad${g.index}`); } }, 60); const end = (v: Device[] | null) => { removeEventListener("keydown", key); clearInterval(timer); fin(v); }, fin = done; done = end as typeof done;
    const l = layer("dialog seats", el("h2", {}, "Who sits where?"), el("div", { class: "seat-row" }, ...box), el("p", { class: "dim" }, "W for one half of the keyboard, an arrow key for the other, or any button on a controller."), el("nav", { class: "row-nav" }, start, button("Clear", () => { got.fill(null); paint(); }), backButton(() => end(null)))); l.back = () => end(null); /* A controller without a seat takes one with any button. Every other way back stays open. */ l.nav = (n) => got.includes(null) && !(n === "back" && !pads().some((g) => g.buttons.some((b) => b.pressed) && !got.includes(`pad${g.index}`) && !(isWheel(g) && got.includes("wheel")))); return l;
  });
  if (!who) return; const c = await choose("split"); if (!c) return; const t = specFor(c.track), D = save.driver; const n1 = D.name || "Driver 1";
  for (;;) { const F = rivals(c.rivals, [{ name: n1, num: D.num }, { name: "Driver 2", num: D.num === 72 ? 73 : 72 }], c.car), a = F.length - 2, look2 = { a: "#e9e6df", b: "#d35faa", c: "#fcf551", pattern: 4, num: F[a + 1]!.num, helmet: "#d35faa", helmet2: "#fcf551", finish: 0 }; const R = await run({ track: t, car: c.car, mode: "race", laps: c.laps, stops: c.stops, calm: !c.safety, entrants: F, players: [{ car: a, device: who[0]! }, { car: a + 1, device: who[1]!, look: look2 }], ...under(c.sky, t), restart: true, arrive: 3.8 }); let again = R.how === "restart"; if (R.how === "done") again = (await results(R, [a, a + 1], { again: true })) === "again"; engine.frame = null; R.session.dispose(); if (!again) return; }
}
