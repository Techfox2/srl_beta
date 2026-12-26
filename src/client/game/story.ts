/** The career: the night it starts, the bedroom, qualifying, the league nights, and how it ends. */
import { KEY } from "../gfx/showroom.ts";
import { cutTime, gridOrder, addNight, KNOWN, LEAGUES, pointsFor, qualiTimes, referenceLap, STAGES, standings, THROUGH, verdict } from "../../sim/career.ts";
import { trackSpec } from "../../sim/catalog.ts";
import { worn } from "../audio/said.ts";
import { audio, type Line } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { keep, photos } from "../photos.ts";
import { other } from "../slots.ts";
import { awayFor, persist, save } from "../store.ts";
import { el, ordinal, time } from "../ui/dom.ts";
import { ask, button, layer, onNavOnce, type Layer } from "../ui/kit.ts";
import { bedroom, clearLens, cover, dissolve, leaveRooms, nameOf, narrate, seconds, showroom, tween } from "./app.ts";
import { driver } from "./driver.ts";
import { draw, scroll, ticket } from "./feed.ts";
import { afterRace, beforeRace, drop, stewardOn, unread, type Door } from "./life.ts";
import { gotIn } from "./phone.ts";
import { deliver, wages } from "./post.ts";
import { told } from "./fame.ts";
import { around, lieDown, lookAt } from "./around.ts";
import { openLicence } from "./licence.ts";
import { type Act, laptop, lastTab } from "./desk.ts";
import { boardAfter, company, outlook, rise } from "./league.ts";
import { watchLive } from "./live.ts";
import { print } from "./paper.ts";
import { bestDevice, highlights, results, run } from "./play.ts";
import { pro } from "./pro.ts";
import { theRoad } from "./road.ts";
import { built } from "../kit.ts";
import { board, delivery, newOnIt, parcels, sendWheel, wake } from "./rig.ts";
import { school } from "./school.ts";
import { throwCans } from "./chores.ts";
import { PRESETS, settings, usePreset } from "./settings.ts";
import { chapter, onTheGrid, wayOut } from "./tilda.ts";
import { C, evening, field, once, round, safe } from "./tonight.ts";


// --- The first night --------------------------------------------------------------------------------
/** `again`: watched once more from the menu, so the room does not get another parcel. */
export async function firstNight(skippable = false, again = false): Promise<void> {
  audio.score("off"); const room = await cover("", () => { const r = bedroom(); void r.go("bed", 0); return r; }); audio.score("room"); engine.post.state.fade = 1; void clearLens(2.5); if (save.stats.kart) await narrate({ who: "you", text: "Winter. Birch Lane closed in October. There is a car park there now.", sec: 3.8 }); await narrate({ who: "you", text: `${new Date().getHours() < 5 || new Date().getHours() > 21 ? "It's late" : "Another day in bed"}. You were going to do something with today.`, sec: 3.6 });
  room.phoneOn = 1; await room.go("phone", 1.5); await scroll(skippable); await draw(); room.phoneOn = 0; await ticket(); if (again) await dissolve(); else await tween(0.8, (k) => { engine.post.state.fade = k; }); C().begun = true; persist(true);
}

// --- The bedroom between nights ---------------------------------------------------------------------
/** The Steward's remark for this visit, if it has one. Everything it knows is in this browser's own save file. */
function greeting(): Line | { who: string; text: string } | null {
  const c = C(), h = new Date().getHours(), s = c.stage; const o = other(); if (once(`met`)) return !o ? null : o.driver.name.trim() === save.driver.name.trim() ? { who: "stw", text: `Again, ${nameOf()}? You remember how this went. So do I.` } : { who: "stw", text: `We have met. Your name was ${o.driver.name.trim()} then.` }; if (safe() && once(`safe${s}/${c.attempt}`)) return "e_settled"; const out = stewardOn(); if (out) return out; if (awayFor > 3 * 86400 && once(`away${save.stats.sessions}`)) return "w_away"; if (h < 5 && once(`late${new Date().toDateString()}`)) return "w_late"; if (s >= 1 && s <= 6 && once(`w_s${s}`)) return (["w_s2", "w_s2", "w_s3", "w_s4", "w_s5", "w_s6", "w_s7"] as const)[s]!; if (c.attempt > 1 && once(`again${s}/${c.attempt}`)) return "w_again";
  const T = save.stats, far = (x: typeof c): number => (x.done ? 99 : x.stage * 8 + x.league), own = [o && c.totalNights > 2 && `${o.driver.name.trim()} sits in this chair too, on other evenings. ${far(o.career) > far(c) ? `${o.driver.name.trim()} is further in than you are. I do not compare. I only count.` : "I let you both believe that you are the only one."}`, T.rescues > 12 && `You have asked me to put you back on the road ${T.rescues} times. I never mind.`, T.topSpeed > 85 && `${Math.round(T.topSpeed * 3.6)} kilometres an hour. Your hands were steady. I checked.`, T.seconds > 7200 && `${Math.floor(T.seconds / 3600)} hours in my cars. What did you do with them before?`, T.warnings > 5 && `${T.warnings} warnings. You are not careless, ${nameOf()}. You are impatient. It is different.`, h >= 5 && h < 9 && "You are up early. The others are still asleep.", bestDevice().startsWith("pad") && "You hold the controller very tightly. Did you know that?"].filter((x): x is string => typeof x === "string"); const line = own.find((x) => once(`own:${x.replace(/\d+/g, "#")}`)); return line ? { who: "stw", text: line } : null;
}
/** The career, from wherever it stands. Returns when the player leaves the room. */
export async function career(): Promise<void> {
  const c = C(); if (!c.begun) { if (!c.seen.includes("school") && !save.stats.races) { leaveRooms(); await school(); } if (!(await driver(true))) return; await helpLevel(); await firstNight(save.stats.races > 0); }
  if (c.done && c.stage === KNOWN - 1) await seventh(c.ended);
  let stay: ReturnType<typeof lastTab> | undefined, rode = false; /* You wake up where you fell asleep: in the rig after a race, at the desk after a stream. */ for (;;) {
    if (c.done && !c.ended) { await ending(); return; } if (c.mem.includes("fair") && !c.done && once("fairday")) await throwCans(); if (!built(c.kit)) { const first = !c.totalNights && !c.grid; await delivery(!first); if (first) { await board(bedroom()); await quali(true); rode = true; continue; } } audio.score("room"); const fresh = engine.swarm.on || engine.post.state.flash > 0.3 || engine.post.state.fade > 0.3 || engine.post.state.splash > 0.3; const room = await cover("", () => { const r = bedroom(); r.shelf(); if (!fresh || !rode || !r.rig) void r.go("sit", 0); return r; }); if (fresh && rode && room.rig) await wake(room); else if (fresh) void clearLens(1.6); rode = false; if (c.grid && !c.totalNights && !c.seen.includes("in")) await gotIn(room, nameOf(), c.grid); void room.go("desk", 3.2); buzz(); const g = greeting(); if (g) await narrate(g); else await seconds(1.1); if (c.mem.includes("found") && !c.kit.includes("cup") && c.totalNights > 3) { c.kit.push("cup"); persist(); room.rigged(); await room.go("rig", 2); await narrate({ who: "you", text: "There's a cup holder on the rig. It's made of wood, and it isn't level. So that's what the screwdriver was for.", sec: 5 }); void room.go("desk", 1.8); } if (c.parcels.length) { await parcels(room); void room.go("desk", 1.8); }
    let act: Act = await laptop(room, stay); stay = undefined; while (act === "settings" || act === "leave" || act === "idle" || act === "parcel" || act.startsWith("look:")) { if (act === "settings") await settings(); else if (act === "parcel") { await parcels(room); await room.go("desk", 1.8); } else if (act === "idle") { await room.go("desk", 0.9); await lieDown(room, true); await room.go("desk", 1.8); } else if (act === "leave") { const to = await around(room); if (to === "leave") { void room.go("sit", 1); return; } if (to === "practice") { act = "practice"; break; } } else await lookAt(room, act.slice(5)); act = await laptop(room, lastTab()); } if (act === "driver") { await driver(); continue; } if (act === "licence") { await openLicence(); continue; } if (act === "up") { await verdictOf(standings(c.points), "through"); continue; } if (act === "road") { await room.go("window", 2.2); await dissolve(); /* Something with doors and headlamps. You went to the window, and you wake up in the rig. Nobody explains that. */ await theRoad("gt"); rode = true; continue; } if (act === "watch") { await room.go("desk", 0.6); await dissolve(); await watchLive(); stay = "live"; continue; } if (room.view !== "ride") await room.go("desk", 0.8); const door = act === "race" ? await beforeRace(room) : null; await board(bedroom()); rode = true; if (act === "practice") await practice(); else if (act === "quali") await quali(false); else await night(door!);
  }
}
/** Somebody has written while you were away. */
const buzz = (): void => { if (unread()) drop(); };
/** Arno has seen you drive, and has an opinion. */
const helpLevel = (): Promise<void> => ask<void>((done) => { const best = save.stats.kart, tip: keyof typeof PRESETS = !best || best > 45 ? "first" : best > 41 ? "some" : "sim", item = (k: keyof typeof PRESETS, name: string, note: string) => button(name, () => { usePreset(k); done(); }, { class: "item", first: k === tip, note: best && k === tip ? `${note}. Arno would say this one` : note }); return layer("sheet left help", el("header", {}, el("h1", {}, "How much help do you want?"), best ? el("p", { class: "dim" }, `Your best lap in the kart was ${time(best, 1)}.`) : null), el("nav", { class: "list" }, item("first", best ? "Plenty, I'm new to this" : "I've never really raced", "Full driving help, a line to follow, kinder rivals"), item("some", best ? "Some" : "I've raced in games", "Some help, balanced rivals"), item("sim", best ? "Hardly any" : "I drive sims", "Little help, manual gears, quick rivals")), el("p", { class: "dim" }, "You can change every part of this later. A wheel is set up under Settings, Controls."), el("nav", { class: "row-nav" }, button("Controls and picture", () => void settings("Controls")))); });

/** She tells one piece of her own story a night. */
const talk = (): string => `talk${C().totalNights}`;
async function practice(): Promise<void> { const r = round(), R = await run({ track: r.track, car: r.car, mode: "practice", entrants: [field()[0]!], players: [{ car: 0, device: bestDevice() }], wet: !!r.wet, ...(r.time ? { time: r.time } : {}), intro: [], restart: false }); await home(R.session); }
async function quali(first: boolean): Promise<void> {
  const c = C(), S = STAGES[c.stage]!, r = round(), F = field(); let tries = 0;
  for (;;) {
    const ref = referenceLap(r.track, r.car, !!r.wet), target = Math.round(cutTime(F, ref) * 10) / 10, intro: Line[] = []; if (tries === 0) { if (first) intro.push("e_hello"); const got = newOnIt(); if (got) intro.push(got); if (once(`s_${S.id}`)) intro.push(`s_${S.id}` as Line); if (first) intro.push("e_quali"); else { const L = wayOut(evening(), save.heard, intro.length, !c.seen.includes(talk())); if (L.some((x) => x.startsWith("z_"))) once(talk()); intro.push(...L); } }
    const R = await run({ track: r.track, car: r.car, mode: "quali", entrants: [F[0]!], players: [{ car: 0, device: bestDevice() }], target, wet: !!r.wet, ...(r.time ? { time: r.time } : {}), intro, tutorial: first && tries === 0, loading: `${T(r.track)}. Qualifying` }); const inn = R.best < target; if (inn) { const times = qualiTimes(F, ref, c.seed + c.round * 7 + c.attempt); times[0] = R.best; c.grid = gridOrder(times).indexOf(0) + 1; c.qualiTime = R.best; persist(true); }
    const what = await ask<"home" | "again" | "clips">((done) => layer("results", el("header", {}, el("h1", {}, inn ? `${ordinal(c.grid)} on the grid` : R.best < Infinity ? "Not fast enough yet" : "No time set"), el("p", { class: "dim" }, inn ? `Your ${time(R.best)} beat the cut of ${time(target)}.` : `The cut is ${time(target)}. ${R.best < Infinity ? `Your best was ${time(R.best)}.` : "Finish a clean lap to set a time."}`)), el("nav", { class: "row-nav" }, inn ? button("Back to your room", () => done("home"), { class: "btn main", first: true }) : button("Go again", () => done("again"), { class: "btn main", first: true }), button("Watch highlights", () => done("clips")), inn ? button("Try for better", () => done("again")) : button("Back to your room", () => done("home"))))); for (const p of R.session.players) p.hud.show(false);
    if (what === "clips") { await highlights(R.session, 0, 3); await home(R.session); return; } if (what === "home") { await home(R.session); return; } tries++; engine.frame = null; R.session.dispose(); if (first && !inn) void 0;
  }
}
const T = (id: string): string => trackSpec(id).name;
/** The simulation lets go; you wake up in the room. */
async function home(s: { dispose(): void }): Promise<void> { audio.score("off"); await dissolve(); engine.frame = null; s.dispose(); }

async function night(door: Door): Promise<void> {
  const c = C(), S = STAGES[c.stage]!, r = round(), F = field(), ref = referenceLap(r.track, r.car, !!r.wet), times = qualiTimes(F, ref, c.seed + c.round * 7 + c.attempt); times[0] = c.qualiTime || 1e9; if (door.late) times[0] = 2e9; const order = gridOrder(times), grid = order.map((i) => F[i]!), me = order.indexOf(0), intro: Line[] = []; if (once("rule")) intro.push("w_first", "w_rule"); const sp = r.car === "formula" ? "override" : r.car === "formula-oval" ? "drs" : S.special; if (once(`sp_${sp}`)) intro.push(`e_${sp}` as Line); /* Everybody has understood it after a few nights. */ const stop = !!r.stops && worn("e_stop", save.heard) < 0.55; if (!door.intro.length) { if (once("grid")) intro.unshift("e_grid"); else { const z = !intro.length && c.totalNights && !c.seen.includes(talk()) ? chapter(evening(), save.heard) : null; if (z) once(talk()); intro.unshift(...(z ? [z] : []), ...onTheGrid(evening(), me + 1, save.heard, z || intro.length || stop ? 1 : 2)); } } if (stop) intro.push("e_stop"); intro.unshift(...door.intro); let bang = false, fresh = true, R: Awaited<ReturnType<typeof run>>;
  const title = c.last ? "The last chance" : `Night ${c.round + 1} of ${S.rounds.length}`;
  for (;;) {
    R = await run({ track: r.track, car: r.car, mode: "race", league: !c.last, laps: r.laps, stops: r.stops ?? 0, entrants: grid, players: [{ car: me, device: bestDevice() }], wet: !!r.wet, ...(r.time ? { time: r.time } : {}), intro: fresh ? intro : [], scenes: fresh ? door.scenes : [], restart: "Start the night again", leave: "Nothing is lost. The night stays open, and so does your place on the grid.", hit: (dv, radio) => { if (dv < 13) return; bang = true; if (once("shelf")) void (async () => { await seconds(4); await radio.wait(); radio.say("m_bang", 8); })(); }, seed: c.seed + c.round * 101 + c.attempt * 13, loading: `${S.name}. ${title}` });
    // Retiring leaves the night as it was: the race can be driven again from the room.
    if (R.how === "quit") { for (const p of R.session.players) p.hud.show(false); if (once("open")) await narrate("w_redo"); await home(R.session); return; }
    let again = R.how === "restart"; if (!again) { if (fresh && door.after) await narrate(door.after(R.race.order.indexOf(me) + 1)); const st = R.race.st[me]!, lost = st.out || st.dq; again = (await results(R, [me], { ...(c.last ? {} : { pts: (p: number) => pointsFor(p) }), next: lost ? "Take it as it is" : c.last ? "Go on" : "The league", ...(lost ? { again: "Drive the night again" } : {}), note: `${T(r.track)}. ${title}` })) === "again"; }
    if (!again) break; fresh = false; c.again++; engine.frame = null; R.session.dispose(); if (once("open")) await narrate("w_redo");
  }
  // Turn grid indices back into league indices before the points are counted.
  const fin = R.race.order.map((g) => order[g]!), out = new Set(R.race.st.flatMap((s, g) => (s.out ? [order[g]!] : []))), pos = fin.indexOf(0) + 1, best = Number.isFinite(R.best) ? R.best : 0, before = c.points.length ? standings(c.points) : []; c.totalNights++; c.grid = 0; c.qualiTime = 0;
  const cas = F.findIndex((f) => f.name.startsWith("Casimir")), what = { pos, out: out.has(0), best: R.best, bang, track: T(r.track) }; keep(R.session.photograph(R.session.moments(me, grid.map((g) => g.name))), c.totalNights); const how = what.out ? "out" : pos === 1 ? "win" : pos <= 3 ? "pod" : pos <= 12 ? "ok" : "bad", paper = (place: number, leader: string): void => { print({ n: c.totalNights, track: what.track, how, pos, of: F.length, winner: F[fin[0]!]!.name, second: F[fin[1]!]!.name, out: out.size, bang, pic: photos().find((p) => p.n === c.totalNights)?.id ?? "", place, leader }); c.purse += wages(c.last || out.has(0) ? 0 : pointsFor(pos), out.has(0)); deliver(how); }; if (!what.out && pos <= 3 && !c.mem.includes("podium")) c.mem.push("podium"); told(what, me + 1 - pos, cas > 0 ? fin.indexOf(cas) + 1 : 99);
  const next = c.stage === KNOWN - 1 ? undefined : STAGES[c.stage + 1]?.name, tellThem = (v: string): void => afterRace({ ...what, ...(v === "through" && next ? { up: next } : {}), through: v === "through", chance: v === "chance", held: v === "held" });
  if (c.last) { const v = verdict(c.stage, c.round, out.has(0) ? 99 : pos, true); tellThem(v); paper(0, ""); persist(true); await home(R.session); await verdictOf(fin.map((i, k) => ({ i, points: 0, pos: k + 1 })), v === "held" ? "held" : "through"); return; }
  c.points = addNight(c.points, fin, out); c.nights.push({ pos, points: out.has(0) ? 0 : pointsFor(pos), best, track: r.track, ...(out.has(0) ? { out: true } : {}) }); const table = standings(c.points, fin), lp = table.find((x) => x.i === 0)!.pos, v = verdict(c.stage, c.round, lp), left = S.rounds.length - c.round - 1; tellThem(v); paper(lp, F[table[0]!.i]!.name); if (v === "next") c.round++; persist(true);
  await boardAfter(F, before, table, { title: `League ${c.league}`, note: `After night ${S.rounds.length - left} of ${S.rounds.length}`, next: v === "next" ? "Back to your room" : "Go on", say: v === "next" ? (safe() ? "Nobody can catch you any more." : outlook(c)) : `You are ${ordinal(lp)} in the league.` }); await home(R.session);
  if (v === "next") return;
  if (lp === 1) c.cups.push(c.stage); await verdictOf(table, v);
}
/** The end of a season, or of the race after it. */
async function verdictOf(table: ReturnType<typeof standings>, v: "through" | "won" | "chance" | "held"): Promise<void> {
  const c = C(), S = STAGES[c.stage]!, F = field(), lp = table.find((x) => x.i === 0)!.pos, next = () => { c.league = 1 + ((c.seed + c.stage * 5 + c.attempt) % LEAGUES); c.round = 0; c.points = []; c.nights = []; c.last = false; c.again = 0; c.grid = 0; c.qualiTime = 0; persist(true); };
  /* Nobody is told that there is more. Not even on this page. */ const door = v === "through" && c.stage === KNOWN - 1; if (v === "through") { if (door || c.stage === STAGES.length - 1) v = "won"; else { await rise(c.stage, company(table, F), lp === 1 && !c.last ? "You won the league" : "You're through"); c.stage++; c.attempt = 1; next(); sendWheel(c.stage); persist(true); if (once("w_win")) await narrate("w_win"); return; } }
  const room = await cover("", () => { const q = bedroom(); void q.go("sit", 0); return q; }); void clearLens(1.4); void room.go("desk", 2.4); audio.score(v === "won" ? "podium" : v === "chance" ? "quali" : "loss");
  await ask<void>((done) => layer("verdict", el("h1", {}, v === "won" ? "Nobody left to beat" : v === "chance" ? "One race left" : c.last ? "Not this time" : `${ordinal(lp)} in the league`), el("ol", { class: "v-list" }, ...table.slice(0, 5).concat(lp > 5 ? [table[lp - 1]!] : []).map((x) => el("li", { class: `${x.i === 0 ? "me" : ""} ${x.pos <= THROUGH ? "up" : ""}`, value: String(x.pos) }, el("b", {}, F[x.i]!.name), el("span", {}, c.last ? "" : `${x.points} pts`)))), el("p", { class: "dim" }, v === "won" ? (c.stage < KNOWN ? "You came through six series and forty-eight leagues' worth of drivers." : "Seven series. This time I counted all of them.") : v === "chance" ? `You are ${ordinal(lp)}, and the first three have their seats. Everybody from fourth to tenth meets the others who just missed it, for one race. Three more seats, and the points don't count any more.` : `You stay in ${S.name} and start a new season: another league, twenty other drivers, the same car. What you have learned about it stays yours.`), el("nav", { class: "row-nav" }, button("Go on", () => done(), { class: "btn main", first: true }))));
  if (v === "chance") { c.last = true; c.grid = 0; c.qualiTime = 0; persist(true); await narrate("e_chance"); return; } if (v === "won") { if (door) { await seventh(false); return; } c.done = true; next(); if (c.ended && once("lastagain")) await narrate("w_last"); return; } await narrate("e_held"); c.attempt++; c.hold++; next();
}

/** The door in the wall: after the last race of the sixth series, or when somebody who left long ago sits down in the old room again. */
async function seventh(back: boolean): Promise<void> {
  const c = C(), room = await cover("", () => { const q = bedroom(); void q.go("sit", 0); return q; }); audio.score("off"); void clearLens(2); await seconds(2.2); void room.go("rig", 5); await narrate(back ? "w_sevenback" : "w_seven"); await seconds(1.1); await narrate("w_seven2"); await seconds(0.6); await dissolve(); await rise(KNOWN - 1, [], "There were always seven", null);
  Object.assign(c, { stage: KNOWN, attempt: 1, league: 1 + ((c.seed + KNOWN * 5) % LEAGUES), round: 0, points: [], nights: [], last: false, again: 0, grid: 0, qualiTime: 0, done: false }); if (!c.mem.includes("seven")) c.mem.push("seven"); sendWheel(KNOWN); persist(true);
}

// --- The call ---------------------------------------------------------------------------------------
async function ending(): Promise<void> {
  audio.score("room"); const room = await cover("", () => { const r = bedroom(); void r.go("pane", 0); return r; }); void clearLens(2); await narrate("w_last"); await seconds(1.4); await room.go("bed", 2.6); room.phoneOn = 1; let ring = true; void (async () => { while (ring) { for (let i = 0; i < 2; i++) { audio.ui("ok"); await seconds(0.18); } await seconds(1.6); } })();
  await ask<void>((done) => layer("phone-layer", el("div", { class: "phone call" }, el("p", {}, "Unknown number"), el("div", { class: "ring" }), button("Answer", () => done(), { class: "btn main", first: true })))); ring = false; audio.score("ending"); for (const id of ["p_1", "p_2", "p_3"] as const) await narrate(id);
  await ask<void>((done) => layer("dialog", el("h2", {}, "Will you drive for us?"), el("nav", { class: "row-nav" }, button("Yes", () => done(), { class: "btn main", first: true }), button("Yes, but I'm bringing Tilda", () => done())))); room.phoneOn = 0; await seconds(0.8); audio.knock(); await narrate("m_call"); await narrate("d_call"); await room.go("desk", 2.4); await narrate("w_end"); await dissolve(); C().ended = true; persist(true);
  const s = showroom(); s.setCar("formula"); s.restart(); void clearLens(2.5); await seconds(0.8); s.fire(); await seconds(KEY + 7); const T2 = save.stats; await ask<void>((done) => layer("credits", el("h1", {}, "Testing starts on Tuesday"), el("p", {}, `${nameOf()} left the Simulated Racing League after ${C().totalNights} nights, ${T2.wins} ${T2.wins === 1 ? "win" : "wins"} and ${(T2.metres / 1000).toFixed(0)} kilometres that never happened.`), el("p", { class: "dim" }, "Every series is open to you now, and a team would like to put your name on a real car."), el("nav", { class: "row-nav" }, button("Go to Tuesday", () => done(), { class: "btn main", first: true })))); void onNavOnce; await pro();
}
export type { Layer };
