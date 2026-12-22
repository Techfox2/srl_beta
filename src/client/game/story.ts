/** The career: the night it starts, the bedroom, qualifying, the league nights, and how it ends. */
import { cutTime, GRID, gridOrder, addNight, LEAGUES, leagueField, otherLeagues, pointsFor, qualiTimes, referenceLap, STAGES, standings, THROUGH, verdict } from "../../sim/career.ts";
import { trackSpec } from "../../sim/catalog.ts";
import { audio, type Line } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import type { Room } from "../gfx/room.ts";
import { awayFor, newCareer, persist, save } from "../store.ts";
import { clear, el, ordinal, time } from "../ui/dom.ts";
import { ask, button, layer, onNavOnce, typeOut, type Layer } from "../ui/kit.ts";
import { bedroom, clearLens, cover, dissolve, nameOf, narrate, seconds, showroom, tween } from "./app.ts";
import { driver, portrait } from "./driver.ts";
import { bestDevice, highlights, results, run } from "./play.ts";
import { PRESETS, settings, usePreset } from "./settings.ts";

const C = () => save.career;
/** True the first time only. */
const once = (k: string): boolean => { if (C().seen.includes(k)) return false; C().seen.push(k); persist(); return true; };
const field = () => { const c = C(); return leagueField(c.seed, c.stage, c.league, c.attempt, save.driver, save.settings.difficulty); };
const round = () => STAGES[C().stage]!.rounds[C().round]!;

// --- The first night --------------------------------------------------------------------------------
const FEED: [string, string, string, string][] = [
  ["marlowe.k", "nobody warns you that being 18 is mostly email", "#40249a", "YOU HAVE 1 NEW DEADLINE"], ["sleepfacts", "The light from this phone is the reason you are still awake. Part 4 of 9", "#10285a", "PUT IT DOWN"], ["old.classmate", "keys to the new place!!! so grateful for this chapter", "#0f4a43", "WE GOT THE HOUSE"], ["quizdrop", "14 questions and I'll tell you which chair you are", "#c8541a", "WHICH CHAIR ARE YOU?"], ["pigeon.vs.greg", "he's back. he brought a friend", "#2b2d36", "GREG 0 : 6 PIGEON"], ["futureplanner", "Applications close tomorrow. You know the ones", "#8c1410", "HAVE YOU DECIDED YET?"], ["soup.rater", "rating every soup until something happens in my life. day 211", "#7e1d6d", "4.1 / 10"], ["yourphone", "You have been scrolling for 2 hours and 14 minutes.", "#17171c", "KEEP GOING?"],
];
export async function firstNight(skippable = false): Promise<void> {
  audio.score("off"); const room = await cover("", () => { const r = bedroom(); void r.go("bed", 0); return r; }); audio.score("room"); engine.post.state.fade = 1; void clearLens(2.5); await narrate({ who: "you", text: `${new Date().getHours() < 5 || new Date().getHours() > 21 ? "It's late" : "Another day in bed"}. You were going to do something with today.`, sec: 3.6 });
  room.phoneOn = 1; await room.go("phone", 1.5); await scroll(room, skippable); room.phoneOn = 0;
  // The lottery.
  const n = el("div", { class: "count" }, "4 000 000"), l = layer("lottery", el("p", {}, "Entries"), n); audio.score("beam"); void narrate("w_lottery"); await seconds(1.4); let k = 4e6; await tween(5.2, (u) => { k = Math.max(1, Math.round(4e6 * (1 - u) ** 5)); n.textContent = String(k).replace(/\B(?=(\d{3})+(?!\d))/g, " "); }); n.textContent = nameOf(); n.classList.add("won"); audio.three(0.22); await seconds(2.2); l.close();
  await app(); await narrate({ who: "stw", text: "You did not type that name. I know.", sec: 3.6 }); await dissolve(); C().begun = true; persist(true);
}
function scroll(room: Room, skippable: boolean): Promise<void> {
  void room; return ask<void>((done, me) => {
    const list = el("div", { class: "feed" }), ad = el("div", { class: "post ad" }, el("div", { class: "still", style: { "--c": "#0b0c12" } }, el("div", { class: "mini-logo" }, "SRL"), el("strong", {}, "21 seats. One simulation. No experience required.")), el("p", {}, el("b", {}, "Simulated Racing League"), " Sponsored"), button("Enter the draw", () => { audio.hush(); done(); }, { class: "btn main" }));
    for (const [w, t, c, s] of FEED) list.append(el("div", { class: "post" }, el("div", { class: "still", style: { "--c": c } }, el("strong", {}, s)), el("p", {}, el("b", {}, w), " ", t))); list.append(ad); const wrap = el("div", { class: "phone" }, list), tip = el("p", { class: "phone-tip" }, "Keep scrolling"); let i = 0, lock = 0, touch = 0, shown = false;
    const go = (d: number) => { const now = performance.now(); if (now < lock) return; lock = now + 330; i = Math.max(0, Math.min(FEED.length, i + d)); audio.ui("move"); const p = list.children[i] as HTMLElement; list.style.transform = `translateY(${-p.offsetTop}px)`; tip.hidden = i >= FEED.length; if (i >= FEED.length && !shown) { shown = true; void audio.speak("a_ad"); setTimeout(() => ad.querySelector("button")!.focus(), 400); } };
    wrap.addEventListener("wheel", (e) => { e.preventDefault(); go(Math.sign(e.deltaY)); }, { passive: false }); wrap.addEventListener("pointerdown", (e) => { touch = e.clientY; }); wrap.addEventListener("pointerup", (e) => { const d = touch - e.clientY; if (Math.abs(d) > 24) go(Math.sign(d)); else if (!(e.target as HTMLElement).closest("button")) go(1); });
    const l = layer("phone-layer", wrap, tip, skippable ? button("Skip the story", () => { i = FEED.length - 1; lock = 0; go(1); }, { class: "btn quiet back corner" }) : null); l.nav = (n) => { if (n === "down" || n === "right") { go(1); return true; } if (n === "up" || n === "left") { go(-1); return true; } if (n === "ok" && i < FEED.length) { go(1); return true; } return false; }; void me; return l;
  });
}
/** The league's app. It already knows. */
function app(): Promise<void> {
  return ask<void>((done) => {
    const bar = el("i"), state = el("p", {}, "Downloading"), name = el("div", { class: "typed" }), form = el("div", { class: "reg" }, el("label", {}, "Name"), name), go = button("Take the seat", () => done(), { class: "btn main" }); form.hidden = true; go.hidden = true;
    const l = layer("phone-layer", el("div", { class: "phone app" }, el("div", { class: "mini-logo" }, "SRL"), state, el("div", { class: "track" }, bar), form, go)); void (async () => { await tween(2.4, (k) => { bar.style.transform = `scaleX(${k ** 0.6})`; }); state.textContent = "Registration"; bar.parentElement!.hidden = true; form.hidden = false; await seconds(0.7); await typeOut(name, nameOf(), 7); await seconds(0.5); form.append(portrait(el("canvas", { width: 300, height: 300 })), el("p", { class: "mono" }, `Car ${save.driver.num}`)); await seconds(0.6); go.hidden = false; go.focus(); })(); return l;
  });
}

// --- The bedroom between nights ---------------------------------------------------------------------
/** The Steward's remark for this visit, if it has one. Everything it knows is in this browser's own save file. */
function greeting(): Line | { who: string; text: string } | null {
  const c = C(), h = new Date().getHours(), s = c.stage; if (once(`met`)) return null; if (awayFor > 3 * 86400 && once(`away${save.stats.sessions}`)) return "w_away"; if (h < 5 && once(`late${new Date().toDateString()}`)) return "w_late"; if (s >= 1 && s <= 5 && once(`w_s${s}`)) return (["w_s2", "w_s2", "w_s3", "w_s4", "w_s5", "w_s6"] as const)[s]!; if (c.attempt > 1 && once(`again${s}/${c.attempt}`)) return "w_again";
  const T = save.stats, own = [T.rescues > 12 && `You have asked me to put you back on the road ${T.rescues} times. I never mind.`, T.topSpeed > 85 && `${Math.round(T.topSpeed * 3.6)} kilometres an hour. Your hands were steady. I checked.`, T.seconds > 7200 && `${Math.floor(T.seconds / 3600)} hours in my cars. What did you do with them before?`, T.warnings > 5 && `${T.warnings} warnings. You are not careless, ${nameOf()}. You are impatient. It is different.`, h >= 5 && h < 9 && "You are up early. The others are still asleep.", bestDevice().startsWith("pad") && "You hold the controller very tightly. Did you know that?"].filter((x): x is string => typeof x === "string"); const line = own.find((x) => once(`own:${x.replace(/\d+/g, "#")}`)); return line ? { who: "stw", text: line } : null;
}
type Act = "quali" | "race" | "practice" | "leave" | "settings" | "driver" | "clips";
/** The app on the laptop. Laid over the 3D screen, so it sits on the glass. */
async function laptop(room: Room): Promise<Act> {
  room.draw((x) => { x.fillStyle = "#0b0c12"; x.fillRect(0, 0, 1280, 800); ["#fcf551", "#75e8f1", "#d35faa"].forEach((q, i) => { x.strokeStyle = q; x.lineWidth = 26; x.beginPath(); x.moveTo(-20, 160 + i * 40); x.bezierCurveTo(500, 170 + i * 40, 600, 470 + i * 40, 1320, 480 + i * 40); x.stroke(); }); x.fillStyle = "#f3f0ea"; x.font = 'italic 900 260px "Archivo Variable"'; x.fillText("SRL", 380, 460); });
  await room.dive(); let track!: () => void;
  const act = await ask<Act>((done) => {
    const c = C(), S = STAGES[c.stage]!, r = round(), F = field(), T = trackSpec(r.track), glass = el("div", { class: "glass" }), table = standings(c.points.length ? c.points : F.map(() => 0)), started = c.points.length > 0, mine = table.find((x) => x.i === 0)!; let tab: "tonight" | "league" | "ladder" = "tonight"; const main = el("div", { class: "g-main" });
    const paint = () => {
      clear(main); for (const b of nav.querySelectorAll("button[data-t]")) b.setAttribute("aria-selected", String((b as HTMLElement).dataset.t === tab));
      if (tab === "tonight") main.append(el("div", { class: "g-hero" }, el("p", { class: "g-where" }, `League ${c.league} of ${LEAGUES}, night ${c.round + 1} of ${S.rounds.length}`), el("h1", {}, S.name), el("p", { class: "g-line" }, S.line), el("dl", {}, el("div", {}, el("dt", {}, "Circuit"), el("dd", {}, T.name)), el("div", {}, el("dt", {}, "Race"), el("dd", {}, `${r.laps} laps${r.wet ? ", wet" : ""}`)), el("div", {}, el("dt", {}, c.grid ? "You start" : "On the grid"), el("dd", {}, c.grid ? ordinal(c.grid) : `${GRID} of 300`)), started ? el("div", {}, el("dt", {}, "In the league"), el("dd", {}, `${ordinal(mine.pos)}, ${mine.points} pts`)) : null)), el("nav", { class: "g-go" }, c.grid ? button("Race", () => done("race"), { class: "btn main", first: true }) : button("Qualify", () => done("quali"), { class: "btn main", first: true, note: "5 minutes, one time to beat" }), button("Practise here", () => done("practice"), { class: "btn" }), c.grid ? button("Qualify again", () => done("quali"), { class: "btn" }) : null));
      if (tab === "league") main.append(el("div", { class: "g-cols" }, el("div", { class: "scroll", tabindex: "0" }, el("table", { class: "table" }, el("thead", {}, el("tr", {}, el("th", {}, ""), el("th", {}, `League ${c.league}`), el("th", { class: "num" }, "Points"))), el("tbody", {}, ...table.map((x) => el("tr", { class: `${x.i === 0 ? "me" : ""} ${x.pos === THROUGH ? "cut" : ""}` }, el("td", {}, String(x.pos)), el("th", { scope: "row" }, F[x.i]!.name), el("td", { class: "num" }, String(x.points))))))), el("div", { class: "g-side" }, el("h3", {}, "Top three go through"), el("p", { class: "dim" }, "Points are added over all nights. Everyone else starts the series again in a new league."), ...(started ? otherLeagues(c.seed, c.stage, c.league, c.attempt).map((o) => el("p", { class: "g-other" }, el("b", {}, `League ${o.league}`), " ", o.names.join(", "))) : []))));
      if (tab === "ladder") main.append(el("ol", { class: "ladder" }, ...STAGES.map((q, i) => el("li", { class: i < c.stage || c.done ? "done" : i === c.stage ? "now" : "" }, el("span", { class: "dots", "aria-hidden": "true" }, ...Array.from({ length: LEAGUES }, (_, k) => el("i", { class: i === c.stage && k + 1 === c.league ? "on" : "" }))), el("b", {}, i > c.stage + 1 ? "Not shown to you yet" : q.name), el("small", {}, i > c.stage + 1 ? "" : i < c.stage ? "Through" : `${LEAGUES} leagues, ${THROUGH} drivers from each go up`)))));
    };
    const tabBtn = (t: typeof tab, n: string) => el("button", { type: "button", role: "tab", "data-t": t, onclick: () => { tab = t; paint(); } }, n), nav = el("nav", { class: "g-nav" }, el("span", { class: "mini-logo" }, "SRL"), tabBtn("tonight", "Tonight"), tabBtn("league", "League"), tabBtn("ladder", "The ladder"), el("span", { class: "grow" }), button("Driver", () => done("driver"), { class: "g-small" }), button("Settings", () => done("settings"), { class: "g-small" }), button("Close laptop", () => done("leave"), { class: "g-small back" })); glass.append(nav, main); paint(); const l = layer("glass-layer", glass); l.back = () => done("leave"); l.nav = (n) => { const o = ["tonight", "league", "ladder"] as const; if (n !== "prev" && n !== "next") return false; tab = o[(o.indexOf(tab) + (n === "next" ? 1 : 2)) % 3]!; paint(); return true; };
    track = () => { const q = room.rect(); Object.assign(glass.style, { left: `${q.x - 1.5}px`, top: `${q.y - 1.5}px`, width: `${q.w + 3}px`, height: `${q.h + 3}px` }); }; engine.each.add(track); return l;
  });
  engine.each.delete(track); return act;
}

/** The career, from wherever it stands. Returns when the player leaves the room. */
export async function career(): Promise<void> {
  const c = C(); if (!c.begun) { if (!(await driver(true))) return; await helpLevel(); await firstNight(save.stats.races > 0); await quali(true); }
  for (;;) {
    if (c.done && !c.ended) { await ending(); return; } audio.score("room"); const fresh = engine.post.state.flash > 0.3 || engine.post.state.fade > 0.3 || engine.post.state.splash > 0.3; const room = await cover("", () => { const r = bedroom(); r.shelf(); void r.go("sit", 0); return r; }); if (fresh) void clearLens(1.6); void room.go("desk", 3.2); const g = greeting(); if (g) await narrate(g); else await seconds(1.1);
    let act = await laptop(room); while (act === "settings") { await settings(); act = await laptop(room); } if (act === "leave") { void room.go("sit", 1); return; } if (act === "driver") { await driver(); continue; } await room.go("desk", 0.8); await dissolve(); if (act === "practice") await practice(); else if (act === "quali") await quali(false); else await night();
  }
}
const helpLevel = (): Promise<void> => ask<void>((done) => { const pickIt = (k: keyof typeof PRESETS) => () => { usePreset(k); done(); }; return layer("sheet left help", el("header", {}, el("h1", {}, "How much have you raced?")), el("nav", { class: "list" }, button("Never, really", pickIt("first"), { class: "item", first: true, note: "Full driving help, a line to follow, kinder rivals" }), button("I've raced in games", pickIt("some"), { class: "item", note: "Some help, balanced rivals" }), button("I drive sims", pickIt("sim"), { class: "item", note: "Little help, manual gears, quick rivals" })), el("p", { class: "dim" }, "You can change every part of this later. A wheel is set up under Settings, Controls."), el("nav", { class: "row-nav" }, button("Controls and picture", () => void settings("Controls")))); });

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

async function night(): Promise<void> {
  const c = C(), S = STAGES[c.stage]!, r = round(), F = field(), ref = referenceLap(r.track, r.car, !!r.wet), times = qualiTimes(F, ref, c.seed + c.round * 7 + c.attempt); times[0] = c.qualiTime || 1e9; const order = gridOrder(times), grid = order.map((i) => F[i]!), me = order.indexOf(0), intro: Line[] = []; if (once("rule")) intro.push("w_first", "w_rule"); intro.push(once("grid") ? "e_grid" : "e_grid2"); const sp = r.car === "formula" ? "override" : r.car === "formula-oval" ? "drs" : S.special; if (once(`sp_${sp}`)) intro.push(`e_${sp}` as Line); if (r.wet) intro.length = Math.min(intro.length, 3);
  const R = await run({ track: r.track, car: r.car, mode: "race", laps: r.laps, entrants: grid, players: [{ car: me, device: bestDevice() }], wet: !!r.wet, intro, seed: c.seed + c.round * 101 + c.attempt * 13, loading: `${S.name}. Night ${c.round + 1}` });
  if (R.how === "quit") { const st = R.race.st[me]!; st.out = true; R.race.rank(); } await results(R, [me], { pts: (p) => pointsFor(p), next: "Back to your room", note: `${T(r.track)}, night ${c.round + 1} of ${S.rounds.length}` });
  // Turn grid indices back into league indices before the points are counted.
  const fin = R.race.order.map((g) => order[g]!), out = new Set(R.race.st.flatMap((s, g) => (s.out ? [order[g]!] : []))), pos = fin.indexOf(0) + 1; c.points = addNight(c.points, fin, out); c.nights.push({ pos, points: out.has(0) ? 0 : pointsFor(pos), best: R.best }); c.totalNights++; c.grid = 0; c.qualiTime = 0; const table = standings(c.points, fin), lp = table.find((x) => x.i === 0)!.pos, v = verdict(c.stage, c.round, lp); persist(true); await home(R.session);
  if (v === "next") { c.round++; persist(true); return; }
  // End of the league.
  const room = await cover("", () => { const q = bedroom(); void q.go("sit", 0); return q; }); void clearLens(1.4); void room.go("desk", 2.4); audio.score(v === "held" ? "loss" : "podium");
  await ask<void>((done) => layer("verdict", el("h1", {}, v === "held" ? `${ordinal(lp)} in the league` : v === "won" ? "Nobody left to beat" : `${ordinal(lp)}. You're through`), el("ol", { class: "v-list" }, ...table.slice(0, 5).concat(lp > 5 ? [table[lp - 1]!] : []).map((x) => el("li", { class: `${x.i === 0 ? "me" : ""} ${x.pos <= THROUGH ? "up" : ""}`, value: String(x.pos) }, el("b", {}, F[x.i]!.name), el("span", {}, `${x.points} pts`)))), el("p", { class: "dim" }, v === "held" ? "The top three go up. You stay in the series, in a new league, with new rivals and the same car." : v === "won" ? "You came through six series and forty-eight leagues' worth of drivers." : `Next: ${STAGES[c.stage + 1]!.name}. ${STAGES[c.stage + 1]!.line}`), el("nav", { class: "row-nav" }, button("Go on", () => done(), { class: "btn main", first: true }))));
  if (v === "held") { await narrate("e_held"); c.attempt++; c.league = (c.league % LEAGUES) + 1; c.hold++; } else if (v === "through") { await narrate("e_through"); if (once("w_win")) await narrate("w_win"); c.stage++; c.league = 1 + ((c.seed + c.stage * 5) % LEAGUES); c.attempt = 1; } else c.done = true; c.round = 0; c.points = []; c.nights = []; persist(true);
}

// --- The call ---------------------------------------------------------------------------------------
async function ending(): Promise<void> {
  audio.score("room"); const room = await cover("", () => { const r = bedroom(); void r.go("window", 0); return r; }); void clearLens(2); await narrate("w_last"); await seconds(1.4); await room.go("bed", 2.6); room.phoneOn = 1; let ring = true; void (async () => { while (ring) { for (let i = 0; i < 2; i++) { audio.ui("ok"); await seconds(0.18); } await seconds(1.6); } })();
  await ask<void>((done) => layer("phone-layer", el("div", { class: "phone call" }, el("p", {}, "Unknown number"), el("div", { class: "ring" }), button("Answer", () => done(), { class: "btn main", first: true })))); ring = false; audio.score("ending"); for (const id of ["p_1", "p_2", "p_3"] as const) await narrate(id);
  await ask<void>((done) => layer("dialog", el("h2", {}, "Will you drive for us?"), el("nav", { class: "row-nav" }, button("Yes", () => done(), { class: "btn main", first: true }), button("Yes, but I'm bringing Tilda", () => done())))); room.phoneOn = 0; await room.go("desk", 2.4); await narrate("w_end"); await dissolve(); C().ended = true; persist(true);
  const s = showroom(); s.setCar("formula"); s.restart(); void clearLens(2.5); await seconds(7); const T2 = save.stats; await ask<void>((done) => layer("credits", el("h1", {}, "Testing starts on Tuesday"), el("p", {}, `${nameOf()} left the Simulated Racing League after ${C().totalNights} nights, ${T2.wins} ${T2.wins === 1 ? "win" : "wins"} and ${(T2.metres / 1000).toFixed(0)} kilometres that never happened.`), el("p", { class: "dim" }, "Every series is open to you in Quick race and online. The league will find someone else to watch."), el("nav", { class: "row-nav" }, button("Continue", () => done(), { class: "btn main", first: true })))); void onNavOnce;
}
export const restartCareer = (): void => { save.career = newCareer(); persist(true); };
export type { Layer };
