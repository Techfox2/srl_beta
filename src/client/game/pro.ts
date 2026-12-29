/** After the call: seasons in real cars, the sponsors who pay for them, and what the money is for. */
import { gridOrder, pointsFor, qualiTimes, referenceLap, standings } from "../../sim/career.ts";
import { trackSpec } from "../../sim/catalog.ts";
import { rng } from "../../sim/math.ts";
import { beginSeason, buy, endSeason, GOALS, type Pro, proField, proRound, PLACES, type Report, resultOf, ROUNDS, seasonOver, SERIES, settle, sign, sponsor, SPONSORS, standing, TREATS, TRUST_MAX } from "../../sim/pro.ts";
import type { TimeOfDay } from "../../sim/track.ts";
import { audio, type Line } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { adCell, type Look } from "../gfx/looks.ts";
import { playerLook } from "../gfx/showroom.ts";
import { keep } from "../photos.ts";
import { persist, save } from "../store.ts";
import { clear, el, ordinal, signed, time } from "../ui/dom.ts";
import { ask, backButton, button, layer, toast, type Layer } from "../ui/kit.ts";
import { bedroom, clearLens, cover, nameOf, narrate, seconds, showroom, tween } from "./app.ts";
import { drop, send, tell, unread } from "./life.ts";
import { phone, waiting } from "./phone.ts";
import { told } from "./fame.ts";
import { mapSvg, shortOf as short, specFor, whereOf } from "./circuits.ts";
import { euro, gather } from "./cash.ts";
import { bestDevice, results, run } from "./play.ts";
import { outThere } from "./tilda.ts";

const P = (): Pro => save.career.pro, put = (p: Pro): void => { save.career.pro = p; persist(true); };
const once = (k: string): boolean => { if (save.career.seen.includes(k)) return false; save.career.seen.push(k); return true; };
const fans = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)} million` : `${n},000`);
const T = (id: string): string => trackSpec(id).name;
const SKY: Record<TimeOfDay, string> = { day: "Afternoon", dusk: "Evening", dawn: "Early morning", night: "Night", rain: "Rain" };

/** What the car wears: your paint or theirs, and the names in their places. */
export function proLook(car = ""): Look { const p = P(), l = playerLook(car), main = p.deals[0], cells = p.deals.map((d) => adCell(d ? sponsor(d.id).mark : undefined)) as [number, number, number]; if (p.wear && main) { const [a, b, c, pattern] = sponsor(main.id).paint; Object.assign(l, { a, b, c, pattern }); } return { ...l, ads: cells }; }
const field = () => { const p = P(); return proField(p.seed, p.season, { name: nameOf() === "driver" ? "You" : save.driver.name, num: save.driver.num }, save.settings.difficulty); };
const weekend = () => { const p = P(), r = proRound(p.series, p.round), F = field(), ref = referenceLap(r.track, r.car, r.wet), times = qualiTimes(F, ref, p.seed + p.season * 97 + p.round * 13); return { p, r, F, ref, times }; };
const mine = (p: Pro): number => standings(p.points.length ? p.points : field().map(() => 0)).find((x) => x.i === 0)!.pos;

type Go = "leave" | "quali" | "race" | "practice";
type Tab = "weekend" | "table" | "sponsors" | "money"; let tab: Tab = "weekend";
function stage(car?: string): ReturnType<typeof showroom> { const s = showroom(), p = P(); s.toMenu(); s.side = 1.55; s.zoom = 1.22; s.real(true, p.deals.flatMap((d) => (d ? [sponsor(d.id).name] : []))); s.wear = proLook(car ?? s.car); if (car) s.setCar(car); s.relook(); return s; }

/** The garage, until you leave it. */
export async function pro(): Promise<void> {
  save.career.done = true; gather(); if (once("pro")) { send("real"); tab = "weekend"; persist(true); }
  for (;;) {
    // Also when the page was closed between the last flag and the cup.
    if (seasonOver(P()) && !P().titles.some((t) => t.season === P().season)) { await finale(); continue; }
    if (!P().signed || seasonOver(P())) { if (!(await choose())) break; continue; }
    const r = proRound(P().series, P().round); stage(r.car); audio.score("title"); if (engine.swarm.on || engine.post.state.fade + engine.post.state.flash > 0.2) void clearLens(1.2); if (unread()) drop(undefined, true);
    const go = await garage(); if (go === "leave") break; if (go === "practice") await practice(); if (go === "quali") await quali(); if (go === "race") await race();
  }
  showroom().real(false); showroom().relook();
}

/** Which series this year? All six will have you. */
function choose(): Promise<boolean> {
  const p = P(); let pickd = p.series; const s = stage(SERIES[pickd]!.id); audio.score("title"); void clearLens(1);
  return ask<boolean>((done) => {
    const grid = el("div", { class: "series" }), line = el("p", { class: "dim" }), dates = el("ol", { class: "dates" });
    const paint = () => { const S = SERIES[pickd]!; [...grid.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === pickd))); line.textContent = S.line; clear(dates); S.dates.forEach(([t, sky, air], i) => dates.append(el("li", { value: String(i + 1) }, el("b", {}, T(t), el("small", {}, whereOf(t) ?? "")), el("span", {}, `${SKY[sky]}, ${air}°`)))); s.setCar(S.id); };
    SERIES.forEach((S, i) => { const won = p.titles.filter((t) => t.series === i && t.pos === 1).length, b = el("button", { type: "button", onclick: () => { pickd = i; paint(); } }, el("b", {}, S.name), el("small", {}, won ? `${S.short}. Champion${won > 1 ? `, ${won} times` : ""}` : S.short)); grid.append(b); }); paint();
    const l = layer("sheet left pro", el("header", {}, el("h1", {}, p.season ? `Season ${p.season + 1}` : "Any of them"), backButton(() => done(false))), el("p", { class: "dim" }, p.season ? "Six series, six weekends each. Trust and money come with you, points don't." : "Every series has a seat for you now. Real cars, six weekends, one stop where the lorry fits. Nobody resets the car, and nobody resets you."), el("div", { class: "scroll set-body" }, grid, line, dates), el("nav", { class: "row-nav" }, button("Sign for this one", () => { put(beginSeason(P(), pickd)); tab = P().deals.some(Boolean) ? "weekend" : "sponsors"; done(true); }, { class: "btn main", first: true }))); l.back = () => done(false); return l;
  });
}

const dots = (n: number): HTMLElement => el("span", { class: "trust", role: "img", "aria-label": `Trust ${n} of ${TRUST_MAX}` }, ...Array.from({ length: TRUST_MAX }, (_, i) => el("i", { class: i < n ? "on" : "" })));
const light = (h: string): boolean => { const n = Number.parseInt(h.slice(1), 16); return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 135; };
const chip = (id: string): HTMLElement => { const s = sponsor(id); return el("span", { class: `mark ${light(s.paint[0]) ? "ink" : ""}`, style: { "--a": s.paint[0], "--b": s.paint[1] } }, s.name); };
function garage(): Promise<Go> {
  return ask<Go>((done) => {
    const { p, r, F } = weekend(), S = SERIES[p.series]!, body = el("div", { class: "scroll set-body", tabindex: "-1" }), foot = el("nav", { class: "row-nav" }), tabs = el("div", { class: "tabs", role: "tablist" }), talk = button("Phone", () => void phone().then(badge), { class: "btn quiet talk" }), badge = () => { const n = waiting(); talk.classList.toggle("new", n > 0); talk.firstElementChild!.textContent = n ? `Phone (${n})` : "Phone"; }; badge(); let l!: Layer;
    const paint = (t: Tab): void => {
      tab = t; for (const b of tabs.children) b.setAttribute("aria-selected", String((b as HTMLElement).dataset.v === t)); clear(body); clear(foot); body.scrollTop = 0; const q = P();
      if (t === "weekend") {
        const deals = q.deals.flatMap((d) => (d ? [d] : []));
        body.append(el("div", { class: "wk" }, mapSvg(specFor(r.track)), el("div", {}, el("p", { class: "g-where" }, `Weekend ${q.round + 1} of ${ROUNDS}`), el("h2", {}, T(r.track)), el("p", {}, `${whereOf(r.track) ? `${whereOf(r.track)}. ` : ""}${SKY[r.time]}, ${r.air}°${r.wet ? ", standing water" : ""}. ${r.laps} laps${r.stops ? ", one pit stop" : ""}.`))),
          el("ol", { class: "cal" }, ...S.dates.map(([t2], i) => { const n = q.nights[i]; return el("li", { class: i === q.round ? "now" : n ? "done" : "", title: T(t2) }, el("b", {}, n ? (n.points || n.pos < 17 ? ordinal(n.pos) : "–") : String(i + 1)), el("small", {}, short(t2))); })),
          el("h3", {}, deals.length ? "What they want on Sunday" : "Nobody pays you yet"), ...(deals.length ? deals.map((d) => el("p", { class: "wish" }, chip(d.id), el("span", {}, GOALS[sponsor(d.id).want]))) : [el("p", { class: "dim" }, "The car has three empty places. Somebody would like to fill them."), el("div", { class: "row-nav" }, button("Find a sponsor", () => paint("sponsors")))]));
        foot.append(q.grid ? button("Race", () => done("race"), { class: "btn main", first: true, note: `You start ${ordinal(q.grid)}` }) : button("Qualify", () => done("quali"), { class: "btn main", first: true, note: "One session, no second go" }), q.grid ? "" : button("Practise", () => done("practice")));
      } else if (t === "table") {
        const rows = standings(q.points.length ? q.points : F.map(() => 0)); body.append(el("table", { class: "table" }, el("thead", {}, el("tr", {}, el("th", {}, ""), el("th", {}, S.name), el("th", { class: "num" }, "Points"))), el("tbody", {}, ...rows.map((x) => el("tr", { class: x.i === 0 ? "me" : "" }, el("td", {}, String(x.pos)), el("th", { scope: "row" }, F[x.i]!.name), el("td", { class: "num" }, String(x.points))))))); if (q.titles.length) body.append(el("h3", {}, "Seasons behind you"), ...q.titles.map((k) => el("p", { class: "wish" }, el("b", {}, k.pos === 1 ? "Champion" : ordinal(k.pos)), el("span", {}, `${SERIES[k.series]!.name}, season ${k.season}`))));
      } else if (t === "sponsors") {
        body.append(el("p", { class: "dim" }, `They pay for every race and double it when you do what they asked. ${fans(q.fame)} people follow you. The bigger names call when more do.`), ...PLACES.map((pl, i) => { const d = q.deals[i], s = d && sponsor(d.id); return el("button", { type: "button", class: `place ${s ? "" : "free"}`, "data-k": `p${i}`, onclick: () => void fill(i) }, el("small", {}, `${pl.name}, ${pl.where}`), s ? chip(d.id) : el("b", {}, "Free"), s ? el("span", {}, `${GOALS[s.want]}. ${euro(Math.round((s.pay * pl.k) / 10) * 10)} a race`) : el("span", {}, "Choose somebody"), d ? dots(d.trust) : null); }));
        const main = q.deals[0]; if (main) { const g = el("div", { class: "seg", role: "group", "aria-label": "Paint" }); for (const [v, n] of [[false, "My colours"], [true, `${sponsor(main.id).name} colours`]] as const) g.append(el("button", { type: "button", "aria-pressed": String(q.wear === v), onclick: () => { put({ ...P(), wear: v }); stage(); paint("sponsors"); } }, n)); body.append(el("div", { class: "row wide" }, el("span", {}, "Car and suit"), g)); }
      } else {
        body.append(el("p", { class: "purse" }, euro(q.money)), el("p", { class: "dim" }, "None of this makes the car faster."), ...TREATS.map((x) => { const got = q.bought.includes(x.id), b = button(got ? "Done" : euro(x.price), () => { const n = buy(P(), x.id); if (n === P()) return; put(n); audio.ui("ok"); drop(tell(x.from, x.says), true); paint("money"); badge(); }, { disabled: got || q.money < x.price }); return el("div", { class: `treat ${got ? "got" : ""}` }, el("div", {}, el("b", {}, x.name), el("small", {}, x.note)), b); }));
      }
      foot.hidden = !foot.childElementCount; requestAnimationFrame(() => { if (l?.root.contains(document.activeElement) && document.activeElement !== document.body) return; ((foot.querySelector("[data-first]") ?? body.querySelector("button:not(:disabled)") ?? foot.querySelector("button")) as HTMLElement | null)?.focus({ preventScroll: true }); });
    };
    /** Somebody for one place on the car. */
    const fill = async (i: number): Promise<void> => {
      const q = P(), pl = PLACES[i]!, now = q.deals[i]; const c = await ask<string | null | undefined>((end) => {
        const cards = SPONSORS.filter((s) => s.id !== now?.id).sort((a, b) => Number(standing(q, a.id) !== "open") - Number(standing(q, b.id) !== "open") || a.fame - b.fame).map((s) => { const st = standing(q, s.id), can = st === "open" || st === "signed", b = el("button", { type: "button", class: `offer ${st}`, onclick: () => end(s.id) }, el("span", { class: "o-head" }, chip(s.id), el("em", {}, st === "early" ? `Calls at ${fans(s.fame)} followers` : st === "gone" ? "Not before next season" : st === "signed" ? "Already on the car, would move here" : `${euro(Math.round((s.pay * pl.k) / 10) * 10)} a race`)), el("small", {}, s.what), st === "early" ? null : el("q", {}, st === "gone" ? s.bye : s.hello), el("b", {}, `${GOALS[s.want]}, and it's double.`)); b.disabled = !can; return b; });
        const k = layer("sheet left pro offers", el("header", {}, el("h1", {}, pl.name), backButton(() => end(undefined))), el("div", { class: "scroll set-body" }, ...cards), now ? el("nav", { class: "row-nav" }, button(`Take ${sponsor(now.id).name} off the car`, () => end(null), { class: "btn quiet" })) : null); k.back = () => end(undefined); return k;
      }); if (c === undefined) return; put(sign(P(), i, c)); stage(); if (c) { audio.three(0.1); toast(`${sponsor(c).name} is on the car.`); showroom().cheer(); } paint("sponsors"); body.querySelector<HTMLElement>(`[data-k="p${i}"]`)?.focus();
    };
    for (const [v, n] of [["weekend", "Weekend"], ["table", "Standings"], ["sponsors", "Sponsors"], ["money", "Money"]] as const) tabs.append(el("button", { type: "button", role: "tab", "data-v": v, onclick: () => paint(v) }, n));
    l = layer("sheet left pro", el("header", {}, el("div", {}, el("h1", {}, S.name), el("p", { class: "dim" }, `Season ${p.season}. ${p.raced && p.points.length ? `You are ${ordinal(mine(p))}.` : "Nobody has any points yet."}`)), el("nav", { class: "row-nav" }, talk, backButton(() => done("leave"), "Main menu"))), tabs, body, foot); l.back = () => done("leave"); l.nav = (n) => { const o: Tab[] = ["weekend", "table", "sponsors", "money"]; if (n !== "prev" && n !== "next") return false; paint(o[(o.indexOf(tab) + (n === "next" ? 1 : 3)) % 4]!); return true; }; paint(tab); return l;
  });
}

/** A car, a lorry and a cold morning; no beam. */
const drive = (what: string) => ({ real: [T(weekend().r.track), `${SERIES[P().series]!.name}. ${what}`] as [string, string], loading: T(weekend().r.track) });
const back = async (s: { dispose(): void }): Promise<void> => { audio.score("off"); await tween(0.7, (k) => { engine.post.state.fade = k; }); engine.frame = null; s.dispose(); };
async function practice(): Promise<void> { const { r, F } = weekend(); const R = await run({ ...drive("Friday practice"), track: r.track, car: r.car, mode: "practice", entrants: [F[0]!], players: [{ car: 0, device: bestDevice(), look: proLook(r.car) }], wet: r.wet, time: r.time }); for (const x of R.session.players) x.hud.show(false); await back(R.session); }

async function quali(): Promise<void> {
  const { p, r, F, ref, times } = weekend(), LEN = Math.max(150, Math.round(ref * 2.5)), q = rng(p.seed + p.round), first = F.map(() => ({ a: LEN * (0.12 + q() * 0.35), b: LEN * (0.6 + q() * 0.4), slow: 1.004 + q() * 0.012 }));
  // Everybody out there sets one careful time and then a better one.
  const at = (i: number, t: number) => (t > first[i]!.b ? times[i]! : t > first[i]!.a ? times[i]! * first[i]!.slow : Infinity);
  const board = (best: number, el2: number): HTMLElement => { const all = F.map((e, i) => ({ i, name: e.name, t: i ? at(i, el2) : best })).sort((a, b) => a.t - b.t || a.i - b.i), me = all.findIndex((x) => x.i === 0), lead = all[0]!.t, show = all.map((x, k) => [x, k] as const).filter(([, k]) => k < 3 || Math.abs(k - me) < 2); return el("ol", { class: "q-board" }, ...show.map(([x, k]) => el("li", { class: x.i ? "" : "me", value: String(k + 1) }, el("b", {}, x.i ? x.name.split(" ").at(-1)!.slice(0, 11) : "You"), el("span", {}, x.t === Infinity ? "no time" : k ? signed(x.t - lead, 3) : time(x.t))))); };
  const intro: Line[] = [once("r_hello") ? "r_hello" : "r_quali"]; if (intro[0] === "r_hello") intro.push("r_hello2", "r_quali"); if (r.wet) intro.length = 1;
  const R = await run({ ...drive("Qualifying"), track: r.track, car: r.car, mode: "quali", length: LEN, entrants: [F[0]!], players: [{ car: 0, device: bestDevice(), look: proLook(r.car) }], wet: r.wet, time: r.time, intro, board }); for (const x of R.session.players) x.hud.show(false);
  if (R.how === "quit" && R.best === Infinity) { await back(R.session); return; }
  const all = times.slice(); all[0] = R.best < Infinity ? R.best : 1e9; const pos = gridOrder(all).indexOf(0) + 1; put({ ...P(), grid: pos, qualiTime: R.best < Infinity ? R.best : 1e9 }); if (pos === 1) void narrate("r_pole");
  const top = gridOrder(all).slice(0, 5); const go = await ask<"race" | "garage">((done) => layer("results", el("header", {}, el("h1", {}, pos === 1 ? "Pole position" : `You start ${ordinal(pos)}`), el("p", { class: "dim" }, R.best < Infinity ? `${time(R.best)}${pos > 1 ? `, ${(R.best - Math.min(...times.slice(1))).toFixed(3)} behind ${F[top[0]!]!.name}` : ""}.` : "No time set, so you start at the back.")), el("ol", { class: "v-list" }, ...[...top, ...(pos > 5 ? [0] : [])].map((i) => el("li", { class: i ? "" : "me", value: String(i ? top.indexOf(i) + 1 : pos) }, el("b", {}, F[i]!.name), el("span", {}, all[i]! < 1e8 ? time(all[i]!) : "No time")))), el("nav", { class: "row-nav" }, button("On to the race", () => done("race"), { class: "btn main", first: true }), button("Back to the garage", () => done("garage"))))); await back(R.session); if (go === "race") await race();
}

async function race(): Promise<void> {
  const { p, r, F, times } = weekend(); times[0] = p.qualiTime || 1e9; const order = gridOrder(times), me = order.indexOf(0), none = times[0]! >= 1e8, intro: Line[] = none ? ["r_last"] : outThere(me + 1, save.heard); if (r.stops && once("r_stop")) intro.push("e_stop");
  const R = await run({ ...drive(`Race, ${r.laps} laps`), track: r.track, car: r.car, mode: "race", laps: r.laps, stops: r.stops, entrants: order.map((i) => F[i]!), players: [{ car: me, device: bestDevice(), look: proLook(r.car) }], wet: r.wet, time: r.time, intro, seed: p.seed + p.season * 101 + p.round * 13 }); if (R.how === "quit") { R.race.st[me]!.out = true; R.race.rank(); }
  await results(R, [me], { pts: (k) => pointsFor(k), next: "Continue", note: `${SERIES[p.series]!.name}, weekend ${p.round + 1} of ${ROUNDS}` });
  const fin = R.race.order.map((g) => order[g]!), out = new Set(R.race.st.flatMap((s, g) => (s.out ? [order[g]!] : []))), warned = R.race.events.filter((e) => e.type === "warning" && e.car === me).length, res = resultOf(R.race, me, me + 1, order, warned), S = settle(p, fin, out, res, R.best); put(S.pro); const c = save.career, cas = F.findIndex((f) => f.name.startsWith("Casimir")); c.totalNights++; keep(R.session.photograph(R.session.moments(me, order.map((i) => F[i]!.name))), c.totalNights); told({ pos: res.pos, out: res.out, best: R.best, bang: false, track: T(r.track) }, me + 1 - res.pos, cas > 0 ? fin.indexOf(cas) + 1 : 99); if (S.reports.some((q) => q.place === 0 && q.met) && once("r_goal")) void narrate("r_goal");
  await letters(S.reports, S.fame, res.pos, res.out); await back(R.session); reaction(res.pos, res.out);
  if (res.pos === 1 && !res.out && once("w_noticed")) { const room = await cover("", () => { const q = bedroom(); void q.go("pane", 0); return q; }); void clearLens(1.6); await seconds(1); await narrate("w_noticed"); await seconds(0.6); void room; }
}

/** What the people who pay have to say about it. */
function letters(reports: Report[], fame: number, pos: number, out: boolean): Promise<void> {
  const total = reports.reduce((a, q) => a + q.paid, 0); return ask<void>((done) => layer("results letters", el("header", {}, el("h1", {}, reports.length ? euro(total) : "Nobody paid for that one"), el("p", { class: "dim" }, `${fame ? `${fame},000` : "No"} new followers. ${out ? "People do slow down for a crash." : pos === 1 ? "They all want to have been there." : ""}`)), el("div", { class: "scroll", tabindex: "0" }, ...reports.map((q) => { const s = sponsor(q.id); return el("article", { class: `letter ${q.met ? "met" : ""} ${q.gone ? "bye" : ""}` }, el("header", {}, chip(q.id), el("b", {}, euro(q.paid))), el("p", {}, `“${q.gone ? s.bye : q.met ? s.good : s.bad}”`), el("footer", {}, el("small", {}, `${GOALS[s.want]}. ${q.met ? "Done." : "Not this time."}${q.gone ? " They have taken their name off the car." : ""}`), q.gone ? null : dots(q.trust))); }), reports.length ? null : el("p", { class: "dim" }, "There are three empty places on your car. The Sponsors page in the garage has people for them.")), el("nav", { class: "row-nav" }, button("Back to the garage", () => done(), { class: "btn main", first: true }))));
}
function reaction(pos: number, out: boolean): void { const n = P().raced; if (out && once("pr_out")) tell("mum", ["I saw it on the news", "Are you all right??", "Your father drove to the circuit. He's in the car park. He won't say why"]); else if (pos === 1 && once("pr_win")) tell("dad", ["I taped it", "I don't have a tape recorder. But I would have"]); else if (n === 1) tell("mika", ["i watched you on a REAL television", "with adverts in between. one of them was YOU", out ? "and then the wall. please don't do that again" : `${ordinal(pos)}!! in real life!! with weather!!`]); else if (n === 3) tell("wren", ["You brake the same way out here.", "I thought you should know somebody noticed who isn't it."]); }

async function finale(): Promise<void> {
  const E = endSeason(P()); put(E.pro); const p = P(), F = field(), rows = standings(p.points); audio.score(E.pos <= 3 ? "podium" : "quali"); stage(proRound(p.series, 0).car); void clearLens(1.2); if (E.pos === 1) showroom().cheer();
  await ask<void>((done) => layer("verdict", el("h1", {}, E.pos === 1 ? "Champion" : `${ordinal(E.pos)} in the championship`), el("ol", { class: "v-list" }, ...rows.slice(0, 5).concat(E.pos > 5 ? [rows[E.pos - 1]!] : []).map((x) => el("li", { class: `${x.i === 0 ? "me" : ""} ${x.pos <= 3 ? "up" : ""}`, value: String(x.pos) }, el("b", {}, F[x.i]!.name), el("span", {}, `${x.points} pts`)))), el("p", { class: "dim" }, E.pos === 1 ? `${SERIES[p.series]!.name}, season ${p.season}. It is engraved now, in metal.` : "There is a next season. In real life there usually is."), el("nav", { class: "row-nav" }, button("Next season", () => done(), { class: "btn main", first: true }))));
  if (E.pos === 1 && once("title")) tell("gran", ["CHAMPION. I TOLD THE BUTCHER", "HE SAID OF WHAT. I SAID OF ALL OF IT", "WEAR A VEST ON THE PODIUM NEXT TIME. GRAN"]);
}
