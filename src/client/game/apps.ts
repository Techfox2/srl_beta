/** The smaller things on the phone. Each is one or two screens and knows how far your story has come. */
import { circuitOf, nightOf, STAGES } from "../../sim/career.ts";
import { proRound, ROUNDS, SERIES } from "../../sim/pro.ts";
import { trackSpec } from "../../sim/catalog.ts";
import type { TimeOfDay } from "../../sim/track.ts";
import { audio, type Line } from "../audio/audio.ts";
import type { Tune } from "../audio/music.ts";
import linesJson from "../audio/lines.json";
import { discard, type Photo, photos } from "../photos.ts";
import { persist, save } from "../store.ts";
import { clear, el, ordinal, text } from "../ui/dom.ts";
import { button } from "../ui/kit.ts";
import { seconds } from "./app.ts";
import { face, icon } from "./feed.ts";
import { PEOPLE, tell, type Who } from "./life.ts";
import { charge, type Ui, WALLS } from "./phone.ts";
import { followers } from "./fame.ts";
import { compose } from "./social.ts";

const C = () => save.career, knows = (k: string): boolean => C().mem.includes(k), seen = (k: string): boolean => C().seen.includes(k);
const T = (id: string): string => trackSpec(id).name;
/** The best anybody you know has done at the five lights, in seconds. */
export const MIKA = 0.214;

// --- Calls -------------------------------------------------------------------------------------------------
/** What people say when you ring them, in this order. After that they are busy. */
const CALLS: Partial<Record<Who, { lines: Line[]; busy: string; later: string }>> = {
  mika: { lines: ["c_mika1", "c_mika2", "c_mika3"] as Line[], busy: "It rings eleven times. Mika never picks up on the eleventh.", later: "you CALLED again?? i was in the shower. with music. sorry" }, mum: { lines: ["c_mum1", "c_mum2", "c_mum3"] as Line[], busy: "You can hear it ringing downstairs.", later: "Missed your call darling. I was downstairs. You could also come downstairs" },
  dad: { lines: ["c_dad1", "c_dad2", "c_dad3", "c_dad4"] as Line[], busy: "It rings in the cutlery drawer. That's where he keeps it.", later: "It was in the drawer. Was it important" }, gran: { lines: ["c_gran1", "c_gran2", "c_gran3"] as Line[], busy: "Engaged. She's on the phone to somebody about you.", later: "I SAW YOU RANG. I WAS ON THE TELEPHONE. GRAN" },
  tilda: { lines: ["c_tilda1"] as Line[], busy: "Straight to her voicemail: \"If this is about tyres, text me.\"", later: "Was that you? If it's about tyres, yes. If it's about sleep, also yes" }, arno: { lines: ["c_arno1"] as Line[], busy: "Birch Lane Karting. The number you have called is in a shed.", later: "The phone is in the shed. I'm not in the shed." },
};
const said = (id: Line): string => (linesJson as unknown as Record<string, [string, string]>)[id]?.[1] ?? "";
function calls(ui: Ui): void {
  const who = (Object.keys(CALLS) as Who[]).filter((w) => w !== "tilda" || C().totalNights > 3).filter((w) => w !== "arno" || save.stats.kart > 0 || C().totalNights > 4);
  ui.show({ head: [el("b", {}, "Calls")], cls: "calls", body: [el("div", { class: "threads" }, ...who.map((w, i) => { const p = PEOPLE[w], q = face({ who: p.name, ...(p.av ? { av: p.av } : {}) }); if (!p.av) q.style.background = p.tint; const b = el("button", { type: "button", class: "thread", onclick: () => void ring(w) }, q, el("span", {}, el("b", {}, p.name), el("small", {}, CALLS[w]!.lines.some((l) => !seen(l)) ? "Would pick up" : "Rang not long ago")), icon("call")); if (!i) b.dataset.first = ""; return b; }))] });
  async function ring(w: Who): Promise<void> {
    const q = CALLS[w]!, p = PEOPLE[w], line = q.lines.find((l) => !seen(l)), state = el("p", { class: "c-state", "aria-live": "polite" }, "Ringing"), words = el("p", { class: "c-words" }), pic = face({ who: p.name, ...(p.av ? { av: p.av } : {}) }); if (!p.av) pic.style.background = p.tint; let over = false; const end = (): void => { over = true; audio.hush(); calls(ui); };
    ui.show({ head: [], back: end, cls: "calling", body: [el("div", { class: "c-who" }, pic, el("b", {}, p.name), state), words, button("Hang up", end, { class: "hang", first: true })] }); const on = ui.alive(), n = line ? 2 + Math.floor(Math.random() * 2) : 3; for (let i = 0; i < n; i++) { audio.ringing(); await seconds(1.7); if (!on() || over) return; }
    if (!line) { text(state, "No answer"); text(words, q.busy); if (!seen(`missed:${w}`)) { C().seen.push(`missed:${w}`); tell(w, [q.later]); } return; } C().seen.push(line); persist(true); text(state, "Connected"); audio.ui("ok"); await seconds(0.3); if (!on() || over) return; text(words, said(line)); const sec = await audio.speak(line, true); await seconds(sec + 0.7); if (on() && !over) { text(state, "Call ended"); await seconds(1.1); if (on() && !over) end(); }
  }
}

// --- Photos ------------------------------------------------------------------------------------------------
function album(ui: Ui): void {
  const l = photos(); ui.show({ head: [el("b", {}, "Photos")], cls: "album", body: [l.length ? el("div", { class: "picks wide-3" }, ...l.map((p, i) => { const b = el("button", { type: "button", onclick: () => one(p) }, el("img", { src: p.src, alt: p.title, draggable: "false" })); if (!i) b.dataset.first = ""; return b; })) : el("p", { class: "none" }, "Nothing yet. After every race the best moments end up here.")] });
  function one(p: Photo): void { const L = C().social.last; ui.show({ head: [el("div", {}, el("b", {}, p.title), el("small", {}, `Race ${p.n}`))], back: () => album(ui), cls: "album one-pic", body: [el("img", { class: "whole-pic", src: p.src, alt: p.title }), el("nav", { class: "pic-acts" }, L ? button("Post it", () => compose(ui, p.id), { class: "pill", first: true }) : null, button("Wallpaper", () => { C().wall = `p:${p.id}`; persist(true); audio.ui("ok"); ui.home(); }, { class: "pill dark", first: !L }), button("Delete", () => { if (C().wall === `p:${p.id}`) C().wall = "stripes"; discard(p.id); audio.ui("back"); album(ui); }, { class: "pill dark" }))] }); }
}

// --- Calendar ----------------------------------------------------------------------------------------------
const row = (day: string, what: string, sub: string, cls = ""): HTMLElement => el("li", { class: cls }, el("i", {}, day), el("span", {}, el("b", {}, what), el("small", {}, sub)));
function dates(ui: Ui): void {
  const c = C(), S = STAGES[c.stage]!, body: HTMLElement[] = [];
  if (!c.ended) body.push(el("h4", {}, c.last ? `${S.name}, one race left` : `${S.name}, this season`), el("ol", { class: "agenda" }, ...(c.last ? [row("!", T(nightOf(c.stage, c.round, true, c.attempt).track), "Three seats for whoever is quick enough", "now")] : S.rounds.map((r, i) => { const n = c.nights[i]; return row(String(i + 1), T(circuitOf(c.stage, i, n)), n ? `${n.out ? "Out" : ordinal(n.pos)}, ${n.points} ${n.points === 1 ? "point" : "points"}` : i === c.round ? `Tonight, ${r.laps} laps${r.wet ? ", wet" : ""}` : `${r.laps} laps${r.wet ? ", wet" : ""}`, n ? "past" : i === c.round ? "now" : ""); }))));
  else { const p = c.pro, s = SERIES[p.series]!; body.push(el("h4", {}, `${s.name}, season ${Math.max(1, p.season)}`), el("ol", { class: "agenda" }, ...s.dates.slice(0, ROUNDS).map(([t], i) => { const n = p.nights[i]; return row(String(i + 1), T(t), n ? `${ordinal(n.pos)}, ${n.points} ${n.points === 1 ? "point" : "points"}` : i === p.round ? "Next" : proRound(p.series, i).wet ? "Bring a coat" : "Later", n ? "past" : i === p.round ? "now" : ""); }))); }
  const other: HTMLElement[] = [row("Thu", "Bins", "Every week. Dad reminds you on Wednesday")]; other.unshift(row("23:59", "Application, Futurepath", seen("truth") ? "Closed. They rang" : knows("lied") ? "Sent, officially" : c.totalNights ? "Closed" : "Closes tonight", c.totalNights ? "past" : "")); if (seen("bday")) other.push(row("Sun", "Gran is 80", seen("cake") ? (knows("cake") ? "You were there. There was an uncle" : "They kept you a piece") : knows("cake") ? "You said you'd come. Vest" : "You said you had a race", seen("cake") ? "past" : "")); if (seen("fair")) other.push(row("Sat", "Winter fair, main hall", seen("wheel") ? (knows("fair") ? "You went" : "They went without you") : knows("fair") ? "In writing" : "Mika isn't asking three times", seen("wheel") ? "past" : "")); if (knows("wheel") && !c.pro.bought.includes("wheel")) other.push(row("?", "Buy a big wheel", "You said that. There's a screenshot"));
  ui.show({ head: [el("b", {}, "Calendar")], cls: "cal-app", body: [el("div", { class: "scroll", tabindex: "0", "data-first": "" }, ...body, el("h4", {}, "Everything else"), el("ol", { class: "agenda" }, ...other))] });
}

// --- The list: what people want from you, and what you want ---------------------------------------------------
function todo(): [done: boolean, what: string, sub: string][] {
  const c = C(), f = c.mem.find((x) => x.startsWith("food:"))?.slice(5), l: [boolean, string, string][] = [];
  if (seen("app")) l.push([seen("truth") && !knows("lied"), "Send the application", knows("lied") ? "I said I did" : seen("truth") ? "Settled. I have a job" : "Twice printed, still under the plate"]); if (seen("door:chicken")) l.push([f === "warm" || f === "late", "Eat the chicken", f === "warm" ? "Two minutes. Perfect" : f === "late" ? "And run back up the stairs" : f === "cold" ? "It was cold in the middle. Two minutes, not one" : f === "hot" ? "It was steam. Two minutes, not all of them" : "Second shelf, with a note"]);
  if (seen("door:screw")) l.push([knows("found"), "Dad's screwdriver", knows("found") ? "Yellow handle. It was in the drawer the whole time" : "Yellow handle. He'll ask again"]); if (seen("door:cables")) l.push([knows("plugged"), "Plug the internet back in", knows("plugged") ? "Five cables. The toaster is on the right one now" : "Dad pulled out all five"]); if (seen("door:bins")) l.push([knows("sorted"), "Take the bins out", knows("sorted") ? "Everything where it belongs. The cat has seen it" : "Thursday. It's always Thursday"]); if (c.mail.some((m) => m.id === "road")) l.push([knows("road"), "Take the road", knows("road") ? "It ends where I live" : "In my mail. No sender"]); if (seen("bday")) l.push([knows("cake") && seen("cake"), "Be at Gran's on Sunday", knows("cake") ? "Wear a vest" : "Win it, then come after"]); if (seen("power")) l.push([c.pro.bought.includes("power"), "Pay the electricity bill", knows("owe") ? "She wrote it down. With the date" : "It's the computer"]); if (seen("fair")) l.push([knows("fair") && seen("wheel"), "Go to the fair with Mika", knows("fair") ? "In writing" : "There's always next year. There isn't"]);
  if (c.social.apex > 2) l.push([c.social.apex > 4, "Turn in later at right-handers", "apex.police says so. apex.police is right"]); if (c.social.apex > 4) l.push([seen("apex"), "Find out who apex.police is", seen("apex") ? "Fourteen. With a brother" : "Has a brother who is nine"]); if (c.social.bins > 1) l.push([knows("bins"), "Find out who bins.thursday is", knows("bins") ? "I have a theory. He has a tea towel" : "Knows a lot about chicken"]);
  l.push([c.lights > 0 && c.lights < MIKA, "Beat Mika at Five Lights", `${MIKA.toFixed(3)} to beat${c.lights ? `. My best is ${c.lights.toFixed(3)}` : ""}`], [followers() >= 100, "A hundred followers", followers() >= 100 ? "Most of them not related to me" : "Relatives count, for now"], [save.stats.wins > 0, "Win a race", save.stats.wins ? `${save.stats.wins} so far` : "One would do"]); if (c.stage < STAGES.length - 1 || !c.done) l.push([c.done, "Find out what's behind the last league", c.done ? "Tuesday" : "They don't say"]); return l;
}
function list(ui: Ui): void { const l = todo(); ui.show({ head: [el("b", {}, "List")], cls: "notes", body: [el("div", { class: "scroll", tabindex: "0", "data-first": "" }, el("ul", { class: "todo" }, ...[...l.filter((x) => !x[0]), ...l.filter((x) => x[0])].map(([d, w, s]) => el("li", { class: d ? "done" : "" }, el("i", { "aria-hidden": "true" }), el("span", {}, el("b", {}, w), el("small", {}, s))))))] }); }

// --- Five lights ---------------------------------------------------------------------------------------------
function lights(ui: Ui): void {
  const bulbs = Array.from({ length: 5 }, () => el("i")), big = el("button", { type: "button", class: "pad5", "data-first": "" }, el("b", {}, "Start"), el("small", {}, "Tap when they go out")), table = el("ol", { class: "ranks" }), say = (a: string, b = "") => { text(big.children[0] as HTMLElement, a); text(big.children[1] as HTMLElement, b); };
  const others: [string, number][] = [["Wren", 0.198], ["Mika", MIKA], ["Tilda", 0.241], ["Jonah's dog", 0.305], ["Dad", 0.874]], ranks = (): void => { const l = [...others, ...(C().lights ? [["You", C().lights] as [string, number]] : [])].sort((a, b) => a[1] - b[1]); clear(table); table.append(...l.map(([n, t]) => el("li", { class: n === "You" ? "me" : "" }, el("b", {}, n), el("span", {}, t.toFixed(3))))); }; ranks();
  let state: "idle" | "on" | "out" = "idle", at0 = 0, round = 0; const show = (n: number): void => bulbs.forEach((b, i) => b.classList.toggle("lit5", i < n)); ui.show({ head: [el("b", {}, "Five Lights")], cls: "five", body: [el("div", { class: "row5" }, ...bulbs), big, table] }); const on = ui.alive();
  const go = async (): Promise<void> => { const mine = ++round; state = "on"; say("Wait", ""); for (let i = 1; i <= 5; i++) { show(i); audio.ui("type"); await new Promise((r) => setTimeout(r, 720)); if (!on() || round !== mine) return; } await new Promise((r) => setTimeout(r, 300 + Math.random() * 2300)); if (!on() || round !== mine) return; requestAnimationFrame(() => { show(0); state = "out"; at0 = performance.now(); say("Now"); }); setTimeout(() => { if (round === mine && state === "out") { round++; state = "idle"; say("Asleep?", "Tap to try again"); } }, 2500); };
  const hit = (t: number): void => {
    if (state === "idle") { void go(); return; } if (state === "on") { round++; state = "idle"; show(0); audio.ui("back"); say("Too early", "That's a penalty. Tap to try again"); return; } round++; state = "idle"; const s = Math.max(0.05, (t - at0) / 1000), best = C().lights, first = !best || s < best; audio.ui("ok"); if (first && s > 0.09) { C().lights = s; persist(true); ranks(); } say(s.toFixed(3), s < 0.09 ? "Nobody is that fast. That was luck" : first && s < MIKA ? "Faster than Mika" : first ? "Your best" : `Your best is ${best.toFixed(3)}`);
    if (first && s < MIKA && s > 0.09 && !seen("five")) { C().seen.push("five"); tell("mika", ["excuse me", `${s.toFixed(3)}????`, "that was MY one thing"]); }
  };
  big.addEventListener("pointerdown", (e) => { e.preventDefault(); hit(performance.now()); }); big.addEventListener("click", (e) => { if ((e as PointerEvent).detail === 0) hit(performance.now()); });
}

// --- Music -----------------------------------------------------------------------------------------------------
/** After so many nights in the league. The pieces take turns there, so by then this one has been on. */ const nights = (n: number) => (): boolean => C().totalNights >= n;
const SONGS: { s: Tune; name: string; line: string; open: () => boolean }[] = [
  { s: "room", name: "Ceiling", line: "For lying down and not sleeping", open: () => true }, { s: "nine", name: "Nine Degrees", line: "For after that, with the window open", open: () => true }, { s: "title", name: "Three Stripes", line: "The one from the advert", open: () => true },
  { s: "dry", name: "Dry Line", line: "Good for menus and for washing up", open: () => true }, { s: "paddock", name: "Paddock Pass", line: "You haven't got one. This is what it sounds like", open: () => true }, { s: "parc", name: "Parc Fermé", line: "Nobody touches anything", open: () => true },
  { s: "beam", name: "The Draw", line: "Four million people, one seat", open: () => true }, { s: "quali", name: "Five Minutes", line: "One clean lap would do", open: () => true }, { s: "limits", name: "Track Limits", line: "It was inside. Nearly", open: nights(1) },
  { s: "race", name: "Twenty-One", line: "Different in every series", open: () => C().totalNights > 0 }, { s: "slip", name: "Slipstream", line: "Somebody else does the work", open: nights(2) }, { s: "brake", name: "Late Braking", line: "A hundred metres. Fifty. Well", open: nights(3) }, { s: "blue", name: "Blue Flags", line: "For everybody who has been lapped", open: nights(4) },
  { s: "stint", name: "Night Stint", line: "The part nobody films", open: nights(5) }, { s: "rain", name: "Rain Light", line: "One red lamp and a lot of faith", open: () => C().stage > 1 || C().nights.some((n) => n.track === "halden-docks") }, { s: "last", name: "Last Lap", line: "You know when", open: nights(1) },
  { s: "podium", name: "On the Bed", line: "Because there's no podium in here", open: () => knows("podium") }, { s: "floor", name: "Sticky Floor", line: "Somebody opened a bottle of something", open: () => knows("podium") && C().totalNights > 3 }, { s: "loss", name: "Not Tonight", line: "It passes", open: () => C().hold > 0 || knows("lostone") }, { s: "fair", name: "The Wheel Is Stuck", line: "Three beats, slightly flat", open: () => C().things.includes("gerald") }, { s: "ending", name: "Tuesday", line: "What comes after", open: () => C().ended },
]; let playing: Tune | null = null;
function music(ui: Ui): void {
  const l = el("ol", { class: "songs" }), now = el("div", { class: "playing" }); const paint = (): void => {
    const f = [...l.children].findIndex((x) => x.contains(document.activeElement)); clear(l); l.append(...SONGS.map((x, i) => { const ok = x.open(), on = playing === x.s, b = el("button", { type: "button", class: `song ${on ? "on" : ""}`, onclick: () => { if (!ok) { audio.ui("bad"); return; } if (on) { playing = null; audio.score("room"); } else { playing = x.s; audio.tune(x.s, STAGES[C().stage]!.rounds[0]!.car); } paint(); } }, el("i", {}, ok ? (on ? el("span", { class: "bars" }, el("s"), el("s"), el("s")) : String(i + 1)) : "–"), el("span", {}, el("b", {}, ok ? x.name : "Not heard yet"), el("small", {}, ok ? x.line : "It will come")), ok ? icon(on ? "stop" : "play") : null); if (!i) b.dataset.first = ""; return el("li", {}, b); }));
    const s = SONGS.find((x) => x.s === playing); clear(now); now.append(el("div", { class: `record ${s ? "spins" : ""}` }), el("div", {}, el("b", {}, s ? s.name : "Nothing playing"), el("small", {}, s ? "It goes on when you put the phone away" : "Pick something"))); if (f >= 0) (l.children[f]?.querySelector("button") as HTMLElement | null)?.focus({ preventScroll: true });
  }; paint(); ui.show({ head: [el("b", {}, "Music")], cls: "music", body: [now, el("div", { class: "scroll" }, l)] });
}

// --- Weather ---------------------------------------------------------------------------------------------------
const SKY: Record<TimeOfDay, [string, number, string]> = { day: ["Sunny", 24, "sun"], dusk: ["Clear evening", 18, "dusk"], dawn: ["Early sun", 11, "sun"], night: ["Clear night", 13, "moon"], rain: ["Rain", 12, "rain"] };
function weather(ui: Ui): void {
  const c = C(), S = STAGES[c.stage]!, list2: [string, string, number, string][] = c.ended ? SERIES[c.pro.series]!.dates.slice(c.pro.round, ROUNDS).map(([t, sky, air]) => [T(t), SKY[sky][0], air, SKY[sky][2]]) : (c.last ? [nightOf(c.stage, c.round, true, c.attempt)] : S.rounds.slice(c.round)).map((r) => { const k = r.wet ? "rain" : (r.time ?? trackSpec(r.track).theme.time); return [T(r.track), SKY[k][0], SKY[k][1], SKY[k][2]]; }), [t0, w0, a0, k0] = list2[0] ?? ["Here", "Rain", 9, "rain"];
  ui.show({ head: [el("b", {}, "Weather")], cls: `weather sky-${k0}`, body: [el("div", { class: "w-now" }, el("p", {}, t0), el("strong", {}, `${a0}°`), el("p", {}, w0)), el("ol", { class: "w-list", tabindex: "0", "data-first": "" }, el("li", {}, el("i", { class: "wi rain" }), el("b", {}, "Here"), el("span", {}, "Rain. Since Tuesday"), el("em", {}, "9°")), ...list2.slice(1).map(([t, w, a, k]) => el("li", {}, el("i", { class: `wi ${k}` }), el("b", {}, t), el("span", {}, w), el("em", {}, `${a}°`)))), el("p", { class: "w-foot" }, c.ended ? "Real weather. It doesn't care about you." : "In the simulation the weather is decided at eight. By whom isn't stated.")] });
}

// --- Settings ----------------------------------------------------------------------------------------------------
function look(ui: Ui): void {
  const s = C().social, sel = C().wall, tiles = el("div", { class: "walls" }, ...Object.entries(WALLS).map(([k, bg], i) => { const b = el("button", { type: "button", "aria-pressed": String(sel === k), "aria-label": `Wallpaper: ${k}`, style: { background: bg }, onclick: () => { C().wall = k; persist(); audio.ui("ok"); look(ui); } }); if (!i) b.dataset.first = ""; return b; }));
  ui.show({ head: [el("b", {}, "Settings")], cls: "look", body: [el("div", { class: "scroll" }, el("h4", {}, "Wallpaper"), tiles, el("p", { class: "tiny" }, "Your own photos can go there too. Open one and choose Wallpaper."), el("h4", {}, "Blocked"), ...(s.blocked.length ? s.blocked.map((w) => el("div", { class: "unblock" }, el("span", {}, w), button("Unblock", () => { s.blocked = s.blocked.filter((x) => x !== w); persist(); look(ui); }, { class: "pill dark" }))) : [el("p", { class: "tiny" }, "Nobody. That's nice.")]), el("h4", {}, "Battery"), el("p", { class: "tiny" }, `${charge()} %. It charges while you sleep, so not often.`), el("h4", {}, "This phone"), el("p", { class: "tiny" }, "Belonged to your uncle. There's still a photo of a boat on it somewhere."))] });
}

export const APPS = { calls: { open: calls }, photos: { open: album }, dates: { open: dates }, notes: { open: list }, lights: { open: lights }, music: { open: music }, weather: { open: weather }, look: { open: look } } as const;
/** Somebody else has put on music: the player forgets its own. */
export const hushPlayer = (): void => { playing = null; };
/** One of your songs is on. */
export const listening = (): boolean => playing !== null;
