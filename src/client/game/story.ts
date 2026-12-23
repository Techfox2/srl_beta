/** The career: the night it starts, the bedroom, qualifying, the league nights, and how it ends. */
import { KEY } from "../gfx/showroom.ts";
import { cutTime, GRID, gridOrder, addNight, chanceField, LEAGUES, leagueField, nightOf, otherLeagues, pointsFor, qualiTimes, referenceLap, settled, STAGES, standings, THROUGH, verdict } from "../../sim/career.ts";
import { trackSpec } from "../../sim/catalog.ts";
import { audio, type Line } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import type { Room } from "../gfx/room.ts";
import { keep } from "../photos.ts";
import { awayFor, newCareer, persist, save } from "../store.ts";
import { clear, el, ordinal, time } from "../ui/dom.ts";
import { ask, button, layer, onNavOnce, typeOut, type Layer } from "../ui/kit.ts";
import { bedroom, clearLens, cover, dissolve, leaveRooms, nameOf, narrate, seconds, showroom, tween } from "./app.ts";
import { driver } from "./driver.ts";
import { draw, scroll, ticket } from "./feed.ts";
import { afterRace, beforeRace, drop, stewardOn, unread, type Door } from "./life.ts";
import { gotIn, phone, waiting } from "./phone.ts";
import { told } from "./fame.ts";
import { boardAfter, company, howItWorks, outlook, rise, season, words, zoneTable } from "./league.ts";
import { bestDevice, highlights, results, run } from "./play.ts";
import { pro } from "./pro.ts";
import { school } from "./school.ts";
import { PRESETS, settings, usePreset } from "./settings.ts";

const C = () => save.career;
/** True the first time only. */
const once = (k: string): boolean => { if (C().seen.includes(k)) return false; C().seen.push(k); persist(); return true; };
const league = () => { const c = C(); return leagueField(c.seed, c.stage, c.league, c.attempt, save.driver, save.settings.difficulty); };
/** Who races tonight: the league, or everybody who still wants one of the last seats. */
const field = () => { const c = C(); return c.last ? chanceField(c.seed, c.stage, c.league, c.attempt, save.driver, save.settings.difficulty, c.points) : league(); };
const round = () => nightOf(C().stage, C().round, C().last, C().attempt);
/** Nobody can catch the player any more, and there are nights left. */
const safe = (): boolean => { const c = C(); return !c.last && settled(c.points, STAGES[c.stage]!.rounds.length - c.round); };

// --- The first night --------------------------------------------------------------------------------
export async function firstNight(skippable = false): Promise<void> {
  audio.score("off"); const room = await cover("", () => { const r = bedroom(); void r.go("bed", 0); return r; }); audio.score("room"); engine.post.state.fade = 1; void clearLens(2.5); if (save.stats.kart) await narrate({ who: "you", text: "Winter. Birch Lane closed in October. There is a car park there now.", sec: 3.8 }); await narrate({ who: "you", text: `${new Date().getHours() < 5 || new Date().getHours() > 21 ? "It's late" : "Another day in bed"}. You were going to do something with today.`, sec: 3.6 });
  room.phoneOn = 1; await room.go("phone", 1.5); await scroll(skippable); await draw(); room.phoneOn = 0; await ticket(); await dissolve(); C().begun = true; persist(true);
}

// --- The bedroom between nights ---------------------------------------------------------------------
/** The Steward's remark for this visit, if it has one. Everything it knows is in this browser's own save file. */
function greeting(): Line | { who: string; text: string } | null {
  const c = C(), h = new Date().getHours(), s = c.stage; if (once(`met`)) return null; if (safe() && once(`safe${s}/${c.attempt}`)) return "e_settled"; const out = stewardOn(); if (out) return out; if (awayFor > 3 * 86400 && once(`away${save.stats.sessions}`)) return "w_away"; if (h < 5 && once(`late${new Date().toDateString()}`)) return "w_late"; if (s >= 1 && s <= 5 && once(`w_s${s}`)) return (["w_s2", "w_s2", "w_s3", "w_s4", "w_s5", "w_s6"] as const)[s]!; if (c.attempt > 1 && once(`again${s}/${c.attempt}`)) return "w_again";
  const T = save.stats, own = [T.rescues > 12 && `You have asked me to put you back on the road ${T.rescues} times. I never mind.`, T.topSpeed > 85 && `${Math.round(T.topSpeed * 3.6)} kilometres an hour. Your hands were steady. I checked.`, T.seconds > 7200 && `${Math.floor(T.seconds / 3600)} hours in my cars. What did you do with them before?`, T.warnings > 5 && `${T.warnings} warnings. You are not careless, ${nameOf()}. You are impatient. It is different.`, h >= 5 && h < 9 && "You are up early. The others are still asleep.", bestDevice().startsWith("pad") && "You hold the controller very tightly. Did you know that?"].filter((x): x is string => typeof x === "string"); const line = own.find((x) => once(`own:${x.replace(/\d+/g, "#")}`)); return line ? { who: "stw", text: line } : null;
}
type Act = "quali" | "race" | "practice" | "leave" | "settings" | "driver" | "clips" | "up";
/** The app on the laptop. Laid over the 3D screen, so it sits on the glass. */
export async function laptop(room: Room): Promise<Act> {
  room.draw((x) => { x.fillStyle = "#0b0c12"; x.fillRect(0, 0, 1280, 800); ["#fcf551", "#75e8f1", "#d35faa"].forEach((q, i) => { x.strokeStyle = q; x.lineWidth = 26; x.beginPath(); x.moveTo(-20, 160 + i * 40); x.bezierCurveTo(500, 170 + i * 40, 600, 470 + i * 40, 1320, 480 + i * 40); x.stroke(); }); x.fillStyle = "#f3f0ea"; x.font = 'italic 900 260px "Archivo Variable"'; x.fillText("SRL", 380, 460); });
  await room.dive(); let track!: () => void;
  const act = await ask<Act>((done) => {
    const c = C(), S = STAGES[c.stage]!, r = round(), F = league(), T = trackSpec(r.track), glass = el("div", { class: "glass" }), table = standings(c.points.length ? c.points : F.map(() => 0)), started = c.points.length > 0, mine = table.find((x) => x.i === 0)!; let tab: "tonight" | "league" | "how" | "ladder" = once("how") ? "how" : "tonight", tour = tab === "how"; const how = howItWorks(c.stage, c.league), talk = button("Phone", () => void phone().then(badge), { class: "g-small talk" }), badge = () => { const n = waiting(); talk.classList.toggle("new", n > 0); talk.firstElementChild!.textContent = n ? `Phone (${n})` : "Phone"; }; badge(); const main = el("div", { class: "g-main" });
    const paint = () => {
      if (tab !== "how") how.stop(); clear(main); main.classList.toggle("bare", tab === "how"); for (const b of nav.querySelectorAll("button[data-t]")) b.setAttribute("aria-selected", String((b as HTMLElement).dataset.t === tab));
      if (tab === "tonight") main.append(el("div", { class: "g-hero" }, el("p", { class: "g-where" }, c.last ? `League ${c.league} of ${LEAGUES}, after the season` : `League ${c.league} of ${LEAGUES}, night ${c.round + 1} of ${S.rounds.length}`), el("h1", {}, c.last ? "Last chance" : S.name), el("p", { class: "g-line" }, outlook(c)), season(c), el("dl", {}, el("div", {}, el("dt", {}, "Circuit"), el("dd", {}, T.name)), el("div", {}, el("dt", {}, "Race"), el("dd", {}, `${r.laps} laps${r.wet ? ", wet" : ""}${r.stops ? ", one pit stop" : ""}`)), el("div", {}, el("dt", {}, c.grid ? "You start" : "On the grid"), el("dd", {}, c.grid ? ordinal(c.grid) : `${GRID} of 300`)), started ? el("div", {}, el("dt", {}, "In the league"), el("dd", {}, `${ordinal(mine.pos)}, ${mine.points} pts`)) : null)), el("nav", { class: "g-go" }, c.grid ? button("Race", () => done("race"), { class: "btn main", first: true }) : button("Qualify", () => done("quali"), { class: "btn main", first: true, note: "5 minutes, one time to beat" }), button("Practise here", () => done("practice"), { class: "btn" }), c.grid ? button("Qualify again", () => done("quali"), { class: "btn" }) : null, safe() ? button("Go up now", () => done("up"), { class: "btn", note: "Skip the nights that are left" }) : null));
      if (tab === "league") { main.append(el("div", { class: "g-cols" }, el("div", { class: "scroll", tabindex: "0" }, zoneTable(table, F, `League ${c.league}`)), el("div", { class: "g-side" }, el("h3", {}, started ? `You are ${ordinal(mine.pos)}` : `${words(S.rounds.length)} nights`), el("p", { class: "dim" }, outlook(c)), season(c), button("How the league works", () => { tab = "how"; tour = true; paint(); }, { class: "btn" }), ...(started ? [el("h3", {}, "In the other leagues"), ...otherLeagues(c.seed, c.stage, c.league, c.attempt).map((o) => el("p", { class: "g-other" }, el("b", {}, `League ${o.league}`), " ", o.names.join(", ")))] : [])))); requestAnimationFrame(() => main.querySelector(".me")?.scrollIntoView({ block: "center" })); }
      if (tab === "how") { const out = button(tour ? "Got it" : "Tonight's race", () => { tab = "tonight"; paint(); main.querySelector<HTMLElement>("[data-first]")?.focus(); }, { class: "btn main", first: true }); main.append(how.root, el("nav", { class: "g-go" }, out, button("Again, from the start", () => void how.tell(), { class: "btn" }))); if (tour) { tour = false; void how.tell(); } else how.step(1); requestAnimationFrame(() => out.focus({ preventScroll: true })); }
      if (tab === "ladder") main.append(el("ol", { class: "ladder" }, ...STAGES.map((q, i) => el("li", { class: i < c.stage || c.done ? "done" : i === c.stage ? "now" : "" }, el("span", { class: "dots", "aria-hidden": "true" }, ...Array.from({ length: LEAGUES }, (_, k) => el("i", { class: i === c.stage && k + 1 === c.league ? "on" : "" }))), el("b", {}, i > c.stage + 1 ? "Not shown to you yet" : q.name), el("small", {}, i > c.stage + 1 ? "" : i < c.stage ? "Through" : `${LEAGUES} leagues, ${THROUGH} drivers from each go up`)))));
    };
    const tabBtn = (t: typeof tab, n: string) => el("button", { type: "button", role: "tab", "data-t": t, onclick: () => { tab = t; paint(); } }, n), nav = el("nav", { class: "g-nav" }, el("span", { class: "mini-logo" }, "SRL"), tabBtn("tonight", "Tonight"), tabBtn("league", "League"), tabBtn("how", "How it works"), tabBtn("ladder", "The ladder"), el("span", { class: "grow" }), talk, button("Driver", () => done("driver"), { class: "g-small" }), button("Settings", () => done("settings"), { class: "g-small" }), button("Close laptop", () => done("leave"), { class: "g-small back" })); glass.append(nav, main); paint(); const l = layer("glass-layer", glass); l.back = () => done("leave"); l.nav = (n) => { const o = ["tonight", "league", "how", "ladder"] as const; if (n !== "prev" && n !== "next") return false; tab = o[(o.indexOf(tab) + (n === "next" ? 1 : 3)) % 4]!; paint(); return true; };
    track = () => { const q = room.rect(); Object.assign(glass.style, { left: `${q.x - 1.5}px`, top: `${q.y - 1.5}px`, width: `${q.w + 3}px`, height: `${q.h + 3}px` }); }; engine.each.add(track); return l;
  });
  engine.each.delete(track); audio.hush(); return act;
}

/** The career, from wherever it stands. Returns when the player leaves the room. */
export async function career(): Promise<void> {
  const c = C(); if (!c.begun) { if (!c.seen.includes("school") && !save.stats.races) { leaveRooms(); await school(); } if (!(await driver(true))) return; await helpLevel(); await firstNight(save.stats.races > 0); await quali(true); }
  for (;;) {
    if (c.done && !c.ended) { await ending(); return; } audio.score("room"); const fresh = engine.post.state.flash > 0.3 || engine.post.state.fade > 0.3 || engine.post.state.splash > 0.3; const room = await cover("", () => { const r = bedroom(); r.shelf(); void r.go("sit", 0); return r; }); if (fresh) void clearLens(1.6); if (c.grid && !c.totalNights && !c.seen.includes("in")) await gotIn(room, nameOf(), c.grid); void room.go("desk", 3.2); buzz(); const g = greeting(); if (g) await narrate(g); else await seconds(1.1);
    let act = await laptop(room); while (act === "settings") { await settings(); act = await laptop(room); } if (act === "leave") { void room.go("sit", 1); return; } if (act === "driver") { await driver(); continue; } if (act === "up") { await verdictOf(standings(c.points), "through"); continue; } await room.go("desk", 0.8); const door = act === "race" ? await beforeRace(room) : null; await dissolve(); if (act === "practice") await practice(); else if (act === "quali") await quali(false); else await night(door!);
  }
}
/** Somebody has written while you were away. */
const buzz = (): void => { if (unread()) drop(); };
/** Arno has seen you drive, and has an opinion. */
const helpLevel = (): Promise<void> => ask<void>((done) => { const best = save.stats.kart, tip: keyof typeof PRESETS = !best || best > 45 ? "first" : best > 41 ? "some" : "sim", item = (k: keyof typeof PRESETS, name: string, note: string) => button(name, () => { usePreset(k); done(); }, { class: "item", first: k === tip, note: best && k === tip ? `${note}. Arno would say this one` : note }); return layer("sheet left help", el("header", {}, el("h1", {}, "How much help do you want?"), best ? el("p", { class: "dim" }, `Your best lap in the kart was ${time(best, 1)}.`) : null), el("nav", { class: "list" }, item("first", best ? "Plenty, I'm new to this" : "I've never really raced", "Full driving help, a line to follow, kinder rivals"), item("some", best ? "Some" : "I've raced in games", "Some help, balanced rivals"), item("sim", best ? "Hardly any" : "I drive sims", "Little help, manual gears, quick rivals")), el("p", { class: "dim" }, "You can change every part of this later. A wheel is set up under Settings, Controls."), el("nav", { class: "row-nav" }, button("Controls and picture", () => void settings("Controls")))); });

async function practice(): Promise<void> { const r = round(), R = await run({ track: r.track, car: r.car, mode: "practice", entrants: [field()[0]!], players: [{ car: 0, device: bestDevice() }], wet: !!r.wet, intro: [], restart: false }); await home(R.session); }
async function quali(first: boolean): Promise<void> {
  const c = C(), S = STAGES[c.stage]!, r = round(), F = field(); let tries = 0;
  for (;;) {
    const ref = referenceLap(r.track, r.car, !!r.wet), target = Math.round(cutTime(F, ref) * 10) / 10, intro: Line[] = []; if (tries === 0) { if (first) intro.push("e_hello"); if (once(`s_${S.id}`)) intro.push(`s_${S.id}` as Line); intro.push(first ? "e_quali" : "e_quali2"); if (first) intro.shift(), intro.unshift("e_hello"); }
    const R = await run({ track: r.track, car: r.car, mode: "quali", entrants: [F[0]!], players: [{ car: 0, device: bestDevice() }], target, wet: !!r.wet, intro, tutorial: first && tries === 0, loading: `${T(r.track)}. Qualifying` }); const inn = R.best < target; if (inn) { const times = qualiTimes(F, ref, c.seed + c.round * 7 + c.attempt); times[0] = R.best; c.grid = gridOrder(times).indexOf(0) + 1; c.qualiTime = R.best; persist(true); }
    const what = await ask<"home" | "again" | "clips">((done) => layer("results", el("header", {}, el("h1", {}, inn ? `${ordinal(c.grid)} on the grid` : R.best < Infinity ? "Not fast enough yet" : "No time set"), el("p", { class: "dim" }, inn ? `Your ${time(R.best)} beat the cut of ${time(target)}.` : `The cut is ${time(target)}. ${R.best < Infinity ? `Your best was ${time(R.best)}.` : "Finish a clean lap to set a time."}`)), el("nav", { class: "row-nav" }, inn ? button("Back to your room", () => done("home"), { class: "btn main", first: true }) : button("Go again", () => done("again"), { class: "btn main", first: true }), button("Watch highlights", () => done("clips")), inn ? button("Try for better", () => done("again")) : button("Back to your room", () => done("home"))))); for (const p of R.session.players) p.hud.show(false);
    if (what === "clips") { await highlights(R.session, 0, 3); await home(R.session); return; } if (what === "home") { await home(R.session); return; } tries++; engine.frame = null; R.session.dispose(); if (first && !inn) void 0;
  }
}
const T = (id: string): string => trackSpec(id).name;
/** The simulation lets go; you wake up in the room. */
async function home(s: { dispose(): void }): Promise<void> { audio.score("off"); await dissolve(); engine.frame = null; s.dispose(); }

async function night(door: Door): Promise<void> {
  const c = C(), S = STAGES[c.stage]!, r = round(), F = field(), ref = referenceLap(r.track, r.car, !!r.wet), times = qualiTimes(F, ref, c.seed + c.round * 7 + c.attempt); times[0] = c.qualiTime || 1e9; if (door.late) times[0] = 2e9; const order = gridOrder(times), grid = order.map((i) => F[i]!), me = order.indexOf(0), intro: Line[] = []; if (once("rule")) intro.push("w_first", "w_rule"); if (!door.intro.length) intro.push(once("grid") ? "e_grid" : "e_grid2"); const sp = r.car === "formula" ? "override" : r.car === "formula-oval" ? "drs" : S.special; if (once(`sp_${sp}`)) intro.push(`e_${sp}` as Line); if (r.stops) intro.push("e_stop"); if (r.wet) intro.length = Math.min(intro.length, 3); intro.unshift(...door.intro); let bang = false, fresh = true, R: Awaited<ReturnType<typeof run>>;
  const title = c.last ? "The last chance" : `Night ${c.round + 1} of ${S.rounds.length}`;
  for (;;) {
    R = await run({ track: r.track, car: r.car, mode: "race", laps: r.laps, stops: r.stops ?? 0, entrants: grid, players: [{ car: me, device: bestDevice() }], wet: !!r.wet, intro: fresh ? intro : [], scenes: fresh ? door.scenes : [], restart: "Start the night again", leave: "Nothing is lost. The night stays open, and so does your place on the grid.", hit: (dv, radio) => { if (dv < 13) return; bang = true; if (once("shelf")) void (async () => { await seconds(4); await radio.wait(); radio.say("m_bang", 8); })(); }, seed: c.seed + c.round * 101 + c.attempt * 13, loading: `${S.name}. ${title}` });
    // Retiring leaves the night as it was: the race can be driven again from the room.
    if (R.how === "quit") { for (const p of R.session.players) p.hud.show(false); if (once("open")) await narrate("w_redo"); await home(R.session); return; }
    let again = R.how === "restart"; if (!again) { if (fresh && door.after) await narrate(door.after(R.race.order.indexOf(me) + 1)); const st = R.race.st[me]!, lost = st.out || st.dq; again = (await results(R, [me], { ...(c.last ? {} : { pts: (p: number) => pointsFor(p) }), next: lost ? "Take it as it is" : c.last ? "Go on" : "The league", ...(lost ? { again: "Drive the night again" } : {}), note: `${T(r.track)}. ${title}` })) === "again"; }
    if (!again) break; fresh = false; c.again++; engine.frame = null; R.session.dispose(); if (once("open")) await narrate("w_redo");
  }
  // Turn grid indices back into league indices before the points are counted.
  const fin = R.race.order.map((g) => order[g]!), out = new Set(R.race.st.flatMap((s, g) => (s.out ? [order[g]!] : []))), pos = fin.indexOf(0) + 1, best = Number.isFinite(R.best) ? R.best : 0, before = c.points.length ? standings(c.points) : []; c.totalNights++; c.grid = 0; c.qualiTime = 0;
  const cas = F.findIndex((f) => f.name.startsWith("Casimir")), what = { pos, out: out.has(0), best: R.best, bang, track: T(r.track) }; keep(R.session.photograph(R.session.moments(me, grid.map((g) => g.name))), c.totalNights); if (!what.out && pos <= 3 && !c.mem.includes("podium")) c.mem.push("podium"); told(what, me + 1 - pos, cas > 0 ? fin.indexOf(cas) + 1 : 99);
  const next = STAGES[c.stage + 1]?.name, tellThem = (v: string): void => afterRace({ ...what, ...(v === "through" && next ? { up: next } : {}), chance: v === "chance", held: v === "held" });
  if (c.last) { const v = verdict(c.stage, c.round, out.has(0) ? 99 : pos, true); tellThem(v); persist(true); await home(R.session); await verdictOf(fin.map((i, k) => ({ i, points: 0, pos: k + 1 })), v === "held" ? "held" : "through"); return; }
  c.points = addNight(c.points, fin, out); c.nights.push({ pos, points: out.has(0) ? 0 : pointsFor(pos), best }); const table = standings(c.points, fin), lp = table.find((x) => x.i === 0)!.pos, v = verdict(c.stage, c.round, lp), left = S.rounds.length - c.round - 1; tellThem(v); if (v === "next") c.round++; persist(true);
  await boardAfter(F, before, table, { title: `League ${c.league}`, note: `After night ${S.rounds.length - left} of ${S.rounds.length}`, next: v === "next" ? "Back to your room" : "Go on", say: v === "next" ? (safe() ? "Nobody can catch you any more." : outlook(c)) : `You are ${ordinal(lp)} in the league.` }); await home(R.session);
  if (v === "next") return;
  if (lp === 1) c.cups.push(c.stage); await verdictOf(table, v);
}
/** The end of a season, or of the race after it. */
async function verdictOf(table: ReturnType<typeof standings>, v: "through" | "won" | "chance" | "held"): Promise<void> {
  const c = C(), S = STAGES[c.stage]!, F = field(), lp = table.find((x) => x.i === 0)!.pos, next = () => { c.league = 1 + ((c.seed + c.stage * 5 + c.attempt) % LEAGUES); c.round = 0; c.points = []; c.nights = []; c.last = false; c.again = 0; c.grid = 0; c.qualiTime = 0; persist(true); };
  if (v === "through") { if (c.stage === STAGES.length - 1) v = "won"; else { await rise(c.stage, company(table, F), lp === 1 && !c.last ? "You won the league" : "You're through"); c.stage++; c.attempt = 1; next(); if (once("w_win")) await narrate("w_win"); return; } }
  const room = await cover("", () => { const q = bedroom(); void q.go("sit", 0); return q; }); void clearLens(1.4); void room.go("desk", 2.4); audio.score(v === "won" ? "podium" : v === "chance" ? "quali" : "loss");
  await ask<void>((done) => layer("verdict", el("h1", {}, v === "won" ? "Nobody left to beat" : v === "chance" ? "One race left" : c.last ? "Not this time" : `${ordinal(lp)} in the league`), el("ol", { class: "v-list" }, ...table.slice(0, 5).concat(lp > 5 ? [table[lp - 1]!] : []).map((x) => el("li", { class: `${x.i === 0 ? "me" : ""} ${x.pos <= THROUGH ? "up" : ""}`, value: String(x.pos) }, el("b", {}, F[x.i]!.name), el("span", {}, c.last ? "" : `${x.points} pts`)))), el("p", { class: "dim" }, v === "won" ? "You came through six series and forty-eight leagues' worth of drivers." : v === "chance" ? `You are ${ordinal(lp)}, and the first three have their seats. Everybody from fourth to tenth meets the others who just missed it, for one race. Three more seats, and the points don't count any more.` : `You stay in ${S.name} and start a new season: another league, twenty other drivers, the same car. What you have learned about it stays yours.`), el("nav", { class: "row-nav" }, button("Go on", () => done(), { class: "btn main", first: true }))));
  if (v === "chance") { c.last = true; c.grid = 0; c.qualiTime = 0; persist(true); await narrate("e_chance"); return; } if (v === "won") { c.done = true; next(); return; } await narrate("e_held"); c.attempt++; c.hold++; next();
}

// --- The call ---------------------------------------------------------------------------------------
async function ending(): Promise<void> {
  audio.score("room"); const room = await cover("", () => { const r = bedroom(); void r.go("window", 0); return r; }); void clearLens(2); await narrate("w_last"); await seconds(1.4); await room.go("bed", 2.6); room.phoneOn = 1; let ring = true; void (async () => { while (ring) { for (let i = 0; i < 2; i++) { audio.ui("ok"); await seconds(0.18); } await seconds(1.6); } })();
  await ask<void>((done) => layer("phone-layer", el("div", { class: "phone call" }, el("p", {}, "Unknown number"), el("div", { class: "ring" }), button("Answer", () => done(), { class: "btn main", first: true })))); ring = false; audio.score("ending"); for (const id of ["p_1", "p_2", "p_3"] as const) await narrate(id);
  await ask<void>((done) => layer("dialog", el("h2", {}, "Will you drive for us?"), el("nav", { class: "row-nav" }, button("Yes", () => done(), { class: "btn main", first: true }), button("Yes, but I'm bringing Tilda", () => done())))); room.phoneOn = 0; await seconds(0.8); audio.knock(); await narrate("m_call"); await narrate("d_call"); await room.go("desk", 2.4); await narrate("w_end"); await dissolve(); C().ended = true; persist(true);
  const s = showroom(); s.setCar("formula"); s.restart(); void clearLens(2.5); await seconds(0.8); s.fire(); await seconds(KEY + 7); const T2 = save.stats; await ask<void>((done) => layer("credits", el("h1", {}, "Testing starts on Tuesday"), el("p", {}, `${nameOf()} left the Simulated Racing League after ${C().totalNights} nights, ${T2.wins} ${T2.wins === 1 ? "win" : "wins"} and ${(T2.metres / 1000).toFixed(0)} kilometres that never happened.`), el("p", { class: "dim" }, "Every series is open to you now, and a team would like to put your name on a real car."), el("nav", { class: "row-nav" }, button("Go to Tuesday", () => done(), { class: "btn main", first: true })))); void onNavOnce; await pro();
}
export const restartCareer = (): void => { save.career = newCareer(); persist(true); };
export type { Layer };
