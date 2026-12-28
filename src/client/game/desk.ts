/** The laptop on your desk: tonight's race, your laps as data, the paper, the post, somebody else's race, and a site full of other people's things. */
import { KNOWN, GRID, LEAGUES, otherLeagues, STAGES, standings, THROUGH } from "../../sim/career.ts";
import { trackSpec } from "../../sim/catalog.ts";
import { audio } from "../audio/audio.ts";
import { small } from "../device.ts";
import { engine } from "../engine.ts";
import type { Room } from "../gfx/room.ts";
import { lapKey } from "../laps.ts";
import { photo, photos } from "../photos.ts";
import { type Letter, persist, save } from "../store.ts";
import { clear, el, ordinal, text } from "../ui/dom.ts";
import { series } from "../slots.ts";
import { ask, button, layer, top } from "../ui/kit.ts";
import { seconds } from "./app.ts";
import { BORED, idle, touch } from "./around.ts";
import { built, type Extra, EXTRAS, shelf } from "../kit.ts";
import { ATTIC, GIFTS } from "./attic.ts";
import { cash, euro, spend } from "./cash.ts";
import { dataPage, type Page } from "./data.ts";
import { at, face, icon } from "./feed.ts";
import { licenceLine } from "./licence.ts";
import { howItWorks, outlook, season, words, zoneTable } from "./league.ts";
import { nowOn } from "./live.ts";
import { phone, waiting } from "./phone.ts";
import { buy, deliver, fill, FORM, MAIL, owns, POPS, reply, type Sheet, TALK, type Task, unopened } from "./post.ts";
import { C, field, once, round, safe } from "./tonight.ts";

export type Act = "quali" | "race" | "practice" | "leave" | "settings" | "driver" | "up" | "watch" | "idle" | "road" | "parcel" | "licence" | `look:${string}`;
type Tab = "tonight" | "league" | "how" | "ladder" | "data" | "news" | "mail" | "live" | "attic" | "more";
const SRL: Tab[] = ["tonight", "league", "how", "ladder"], ALL: Tab[] = [...SRL, "data", "news", "mail", "live", "attic"], /** On a phone three pages stand in the bar, and all others behind "More". */ HAND: Tab[] = ["tonight", "league", "mail", "more"];
const NAME: Partial<Record<Tab, string>> = { how: "How it works", ladder: "The ladder", data: "Data", news: "The Apex", mail: "Mail", live: "Live", attic: "Attic" };

const POST = import.meta.glob("../assets/circuits/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
/** A photograph of tonight's place, with tonight's cars on it if there is one. */
export const postcard = (track: string, car: string): string => { const k = Object.keys(POST), f = k.find((x) => x.endsWith(`/${track}-${car}.webp`)) ?? k.find((x) => x.includes(`/${track}-`)); return f ? POST[f]! : ""; };
const THINGS = import.meta.glob("../assets/things/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const thingPic = (id: string): string => THINGS[`../assets/things/${id}.webp`] ?? "";

let last: Tab = "tonight";
/** Laid over the 3D screen, so it sits on the glass. */
export async function laptop(room: Room, open?: Tab): Promise<Act> {
  room.draw((x) => { x.fillStyle = "#0b0c12"; x.fillRect(0, 0, 1280, 800); ["#fcf551", "#75e8f1", "#d35faa"].forEach((q, i) => { x.strokeStyle = q; x.lineWidth = 26; x.beginPath(); x.moveTo(-20, 160 + i * 40); x.bezierCurveTo(500, 170 + i * 40, 600, 470 + i * 40, 1320, 480 + i * 40); x.stroke(); }); x.fillStyle = "#f3f0ea"; x.font = 'italic 900 260px "Archivo Variable"'; x.fillText("SRL", 380, 460); });
  if (!C().mail.length) deliver(); await room.dive(); touch(); let track!: () => void, page: Page | null = null;
  const act = await ask<Act>((done) => {
    const c = C(), S = STAGES[c.stage]!, r = round(), F = field(), T = trackSpec(r.track), glass = el("div", { class: "glass" }), table = standings(c.points.length ? c.points : F.map(() => 0)), started = c.points.length > 0, mine = table.find((x) => x.i === 0)!; let tab: Tab = open ?? (once("how") ? "how" : "tonight"), tour = tab === "how", letter: Letter | null = null, issue = 0; const hand = small();
    const how = howItWorks(c.stage, c.league), talk = button("Phone", () => void phone().then(badges), { class: "g-small talk" }), main = el("div", { class: "g-main" }), clock = el("span", { class: "g-clock" }, at(0)), tabs = el("div", { class: "g-tabs", role: "tablist" }), first = (): void => { (main.querySelector<HTMLElement>("[data-first]") ?? main.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true }); };
    const unread = (): boolean => !!c.paper[0] && c.paper[0].n > (c.seen.filter((x) => x.startsWith("read:")).map((x) => Number(x.slice(5))).at(-1) ?? -1);
    const badges = (): void => { const n = waiting(), m = unopened(); talk.classList.toggle("new", n > 0); talk.firstElementChild!.textContent = n ? `Phone (${n})` : "Phone"; for (const b of bar.querySelectorAll<HTMLElement>("button")) { const k = b.dataset.p === "mail" ? m : b.dataset.p === "phone" ? n : b.dataset.p === "news" || b.dataset.p === "more" ? Number(unread()) : 0, e = b.querySelector("em")!; e.hidden = !k; text(e, String(k)); } };
    const go = (t: Tab, focus = false): void => { tab = t; last = t; letter = null; paint(); if (focus) first(); };
    const paint = (): void => {
      page?.stop(); page = null; if (tab !== "how") how.stop(); clear(main); main.className = `g-main ${tab === "how" ? "bare" : ""} on-${tab}`; main.style.removeProperty("--pic"); main.scrollTop = 0; clear(tabs); glass.classList.toggle("deep", hand && !HAND.includes(tab)); if (hand) tabs.append(el("button", { type: "button", class: "g-up", onclick: () => go("more", true) }, icon("back"), NAME[tab] ?? "")); else if (SRL.includes(tab)) tabs.append(...([["tonight", "Tonight"], ["league", "League"], ["how", "How it works"], ["ladder", "The ladder"]] as const).map(([t, n]) => el("button", { type: "button", role: "tab", "data-t": t, "aria-selected": String(t === tab), onclick: () => go(t) }, n)), el("button", { type: "button", onclick: () => done("licence") }, "Licence")); else tabs.append(el("b", { class: "g-title" }, NAME[tab] ?? ""));
      for (const b of bar.querySelectorAll<HTMLElement>("button")) b.setAttribute("aria-current", String(b.dataset.p === tab || (hand ? b.dataset.p === "more" && !HAND.includes(tab) : b.dataset.p === "tonight" && SRL.includes(tab)))); PAGES[tab](); badges();
    };
    const PAGES: Record<Tab, () => void> = {
      tonight() {
        const pic = postcard(r.track, r.car); if (pic) main.style.setProperty("--pic", `url("${pic}")`);
        /* On a phone the place is the headline, the rest fits into a line each, and the buttons stay where the thumb is. */
        const hero = hand ? el("div", { class: "g-hero n-hero" }, el("p", { class: "g-where" }, c.last ? `League ${c.league}, last chance` : `${S.name}. League ${c.league}, night ${c.round + 1} of ${S.rounds.length}`), el("h1", { style: { "--long": String(Math.max(...T.name.split(" ").map((x) => x.length))) } }, T.name), el("p", { class: "n-facts" }, el("b", {}, `${r.laps} laps`), r.wet ? el("b", {}, "Wet") : null, r.stops ? el("b", {}, "One pit stop") : null, el("b", { class: "n-start" }, c.grid ? `You start ${ordinal(c.grid)}` : `${GRID} of 300 race`)), el("p", { class: "g-line" }, outlook(c)), season(c)) : el("div", { class: "g-hero" }, el("p", { class: "g-where" }, c.last ? `League ${c.league} of ${LEAGUES}, after the season` : `League ${c.league} of ${LEAGUES}, night ${c.round + 1} of ${S.rounds.length}`), el("h1", {}, c.last ? "Last chance" : S.name), el("p", { class: "g-line" }, outlook(c)), season(c), el("dl", {}, el("div", {}, el("dt", {}, "Circuit"), el("dd", {}, T.name)), el("div", {}, el("dt", {}, "Race"), el("dd", {}, `${r.laps} laps${r.wet ? ", wet" : ""}${r.stops ? ", one pit stop" : ""}`)), el("div", {}, el("dt", {}, c.grid ? "You start" : "On the grid"), el("dd", {}, c.grid ? ordinal(c.grid) : `${GRID} of 300`)), started ? el("div", {}, el("dt", {}, "In the league"), el("dd", {}, `${ordinal(mine.pos)}, ${mine.points} pts`)) : null));
        main.append(hero,
          el("nav", { class: "g-go" }, c.grid ? button("Race", () => done("race"), { class: "btn main", first: true }) : button("Qualify", () => done("quali"), { class: "btn main", first: true, note: "5 minutes, one time to beat" }), button("Practise here", () => done("practice"), { class: "btn" }), c.grid ? button("Qualify again", () => done("quali"), { class: "btn" }) : null, safe() ? button("Go up now", () => done("up"), { class: "btn", note: "Skip the nights that are left" }) : null));
      },
      league() { main.append(el("div", { class: "g-cols" }, el("div", { class: "scroll", tabindex: "0" }, zoneTable(table, F, `League ${c.league}`, c.stage === KNOWN)), el("div", { class: "g-side" }, el("h3", {}, started ? `You are ${ordinal(mine.pos)}` : `${words(S.rounds.length)} nights`), el("p", { class: "dim" }, outlook(c)), season(c), button("How the league works", () => { tour = true; go("how"); }, { class: "btn" }), ...(started ? [el("h3", {}, "In the other leagues"), ...otherLeagues(c.seed, c.stage, c.league, c.attempt).map((o) => el("p", { class: "g-other" }, el("b", {}, `League ${o.league}`), " ", o.names.join(", ")))] : [])))); requestAnimationFrame(() => main.querySelector(".me")?.scrollIntoView({ block: "center" })); },
      how() { const out = button(tour ? "Got it" : "Tonight's race", () => go("tonight", true), { class: "btn main", first: true }); main.append(how.root, el("nav", { class: "g-go" }, out, button("Again, from the start", () => void how.tell(), { class: "btn" }))); if (tour) { tour = false; void how.tell(); } else how.step(1); requestAnimationFrame(() => out.focus({ preventScroll: true })); },
      ladder() { main.append(el("ol", { class: "ladder" }, ...series().map((q, i) => el("li", { class: i < c.stage || c.done ? "done" : i === c.stage ? "now" : "" }, el("span", { class: "dots", "aria-hidden": "true" }, ...Array.from({ length: LEAGUES }, (_, k) => el("i", { class: i === c.stage && k + 1 === c.league ? "on" : "" }))), el("b", {}, i > c.stage + 1 ? "Not shown to you yet" : q.name), el("small", {}, i > c.stage + 1 ? "" : i < c.stage ? "Through" : `${LEAGUES} leagues, ${THROUGH} drivers from each go up`))))); },
      more() {
        const n = nowOn(), tile = (label: string, note: string, i: Parameters<typeof icon>[0], f: () => void, mark = false): HTMLElement => el("button", { type: "button", class: mark ? "new" : "", onclick: f }, icon(i), el("b", {}, label), el("small", {}, note));
        main.append(el("div", { class: "n-more" }, tile("Data", "Where your laps lose time", "chart", () => go("data", true)), tile("The Apex", c.paper[0]?.h ?? "Nothing printed yet", "paper", () => go("news", true), unread()), tile("Live", `League ${n.league} is racing now`, "tv", () => go("live", true)), tile("Attic", `${euro(cash())} to spend`, "tag", () => go("attic", true)), tile("The ladder", "What comes after this", "ladder", () => go("ladder", true)), tile("Licence", licenceLine(), "card", () => done("licence")), tile("Driver", save.driver.name || "Helmet, suit and car", "helmet", () => done("driver")), tile("Settings", "Help, touch, sound", "gear", () => done("settings")), tile("Close laptop", "Back to your room", "off", () => done("leave"))));
      },
      data() { page = dataPage(main, lapKey(r.track, r.car, !!r.wet), () => done("practice")); },
      news() { news(main, issue, (i) => { issue = i; paint(); first(); }); if (c.paper[0]) { c.seen = c.seen.filter((x) => !x.startsWith("read:")); c.seen.push(`read:${c.paper[0].n}`); persist(); } },
      mail() { mail(main, letter, (l, focus) => { letter = l; if (l && !l.read) { l.read = true; persist(); } clear(main); PAGES.mail(); badges(); if (focus) first(); }, task); },
      live() { const n = nowOn(), pic = postcard(n.track, n.car); if (pic) main.style.setProperty("--pic", `url("${pic}")`); main.append(el("div", { class: "g-hero" }, el("p", { class: "g-where on-air" }, `On now, league ${n.league} of ${LEAGUES}`), el("h1", {}, trackSpec(n.track).name), el("p", { class: "g-line" }, `${n.F.length} drivers, ${n.laps} laps${n.wet ? ", wet" : ""}. None of them is you, so you can sit back.`), el("ol", { class: "on-names" }, ...n.F.slice(0, 5).map((f) => el("li", {}, el("i", {}, String(f.num)), f.name)))), el("nav", { class: "g-go" }, button("Watch the race", () => done("watch"), { class: "btn main", first: true }))); },
      attic() { attic(main, (id) => done(id === "parcel" ? id : `look:${id}`), () => { const s = main.scrollTop, f = [...main.querySelectorAll("button")].indexOf(document.activeElement as HTMLButtonElement); clear(main); PAGES.attic(); main.scrollTop = s; main.querySelectorAll("button")[f]?.focus({ preventScroll: true }); }); },
    };
    /** Things a letter can lead to. */
    const task = async (t: Task, l: Letter): Promise<void> => { if (t === "things") go("attic", true); else if (t === "data") go("data", true); else if (t === "live") go("live", true); else if (t === "road") done("road"); else if (t === "licence") done("licence"); else if (t === "prize") { const sec = await formulaCar(glass); if (!glass.isConnected) return; c.mem.push("prize", `prize:${sec.toFixed(1)}`); l.said = [0]; persist(true); go("mail", true); } else { const s = t === "form" ? FORM : TALK; sheet(main, s, () => { clear(main); PAGES.mail(); first(); }, (a) => { fill(l, a, t === "form" ? "applied" : "talked"); clear(main); PAGES.mail(); first(); }); } };
    const prog = (t: Tab, n: string, i: Parameters<typeof icon>[0]): HTMLElement => { const b = el("button", { type: "button", onclick: () => ((t as string) === "phone" ? void phone().then(badges) : go(t)) }, icon(i), el("span", {}, n), el("em", { hidden: "" })); b.dataset.p = t; return b; }, bar = hand ? el("nav", { class: "g-bar", "aria-label": "Pages" }, prog("tonight", "Tonight", "flag"), prog("league", "League", "list"), prog("phone" as Tab, "Phone", "talk"), prog("mail", "Mail", "mail"), prog("more", "More", "grid")) : el("nav", { class: "g-bar", "aria-label": "Programs" }, prog("tonight", "SRL", "flag"), prog("data", "Data", "chart"), prog("news", "The Apex", "paper"), prog("mail", "Mail", "mail"), prog("live", "Live", "tv"), prog("attic", "Attic", "tag"), el("span", { class: "grow" }), clock);
    const nav = hand ? el("nav", { class: "g-nav" }, tabs) : el("nav", { class: "g-nav" }, el("span", { class: "mini-logo" }, "SRL"), tabs, el("span", { class: "grow" }), talk, button("Driver", () => done("driver"), { class: "g-small" }), button("Settings", () => done("settings"), { class: "g-small" }), button("Close laptop", () => done("leave"), { class: "g-small back" })); glass.append(nav, main, bar); paint(); const l = layer("glass-layer", glass); requestAnimationFrame(first);
    l.back = () => { if (glass.querySelector(".pops")) return; if (tab === "mail" && letter) { letter = null; clear(main); PAGES.mail(); first(); } else if (hand && tab !== "tonight") go(HAND.includes(tab) ? "tonight" : "more", true); else done("leave"); }; l.nav = (n) => { if ((n === "left" || n === "right") && page?.step(n === "left" ? -1 : 1)) return true; if (n !== "prev" && n !== "next") return false; const P = hand ? HAND : ALL, here = Math.max(0, P.indexOf(tab)); go(P[(here + (n === "next" ? 1 : P.length - 1)) % P.length]!, true); return true; };
    track = () => { const q = room.rect(); Object.assign(glass.style, { left: `${q.x - 1.5}px`, top: `${q.y - 1.5}px`, width: `${q.w + 3}px`, height: `${q.h + 3}px` }); }; engine.each.add(track); const tick = setInterval(() => { if (!glass.isConnected) { clearInterval(tick); return; } text(clock, at(0)); if (idle() > BORED && top() === l) done("idle"); }, 1000); return l;
  });
  (page as Page | null)?.stop(); engine.each.delete(track); audio.hush(); return act;
}
/** The program that was open when you left the desk. */
export const lastTab = (): Tab => last;

// --- The Apex ----------------------------------------------------------------------------------------------
function news(main: HTMLElement, issue: number, turn: (i: number) => void): void {
  const l = C().paper, nights = [...new Set(l.map((x) => x.n))], n = nights[issue]; if (n === undefined) { main.append(el("div", { class: "paper" }, el("header", {}, el("strong", {}, "The Apex"), el("span", {}, "Issue 0. Price: nothing")), el("article", { class: "lead" }, el("h2", {}, "Something is about to happen"), el("p", {}, "We don't know what yet. We have bought the ink. Come back after your first race.")))); return; }
  const [lead, ...rest] = l.filter((x) => x.n === n), p = lead!.pic ? photo(lead!.pic) : undefined; const piece = (x: (typeof l)[number]): HTMLElement => el("article", {}, el("h3", {}, x.h), el("p", {}, x.t));
  main.append(el("div", { class: "paper", tabindex: "0", "data-first": "" }, el("header", {}, el("strong", {}, "The Apex"), el("span", {}, `Night ${n}. Price: nothing`)), el("div", { class: `sheet-in ${p ? "with" : ""}` }, el("article", { class: "lead" }, p ? el("img", { src: p.src, alt: p.title }) : null, el("h2", {}, lead!.h), el("p", {}, lead!.t)), el("div", { class: "rest" }, ...rest.map(piece)))), nights.length > 1 ? el("nav", { class: "issues" }, ...nights.map((k, i) => { const b = button(`Night ${k}`, () => turn(i), { class: "g-small" }); if (i === issue) b.setAttribute("aria-current", "true"); return b; })) : "");
}

// --- The post ----------------------------------------------------------------------------------------------
function mail(main: HTMLElement, now: Letter | null, open: (l: Letter | null, focus: boolean) => void, task: (t: Task, l: Letter) => void): void {
  const box = C().mail.filter((l) => MAIL[l.id]), pane = el("div", { class: "m-read" }), list = el("ol", { class: "m-list" }, ...box.map((l, i) => { const m = MAIL[l.id]!(l.a), b = el("button", { type: "button", class: l.read ? "" : "new", "aria-current": String(l === now), onclick: () => open(l, true) }, el("b", {}, m.from), el("span", {}, m.sub), el("small", {}, l.n ? `Night ${l.n}` : "The first day")); if (!now && !i) b.dataset.first = ""; return el("li", {}, b); })); main.append(el("div", { class: `m-box ${now ? "open" : ""}` }, list, pane));
  if (!now) { pane.append(el("p", { class: "dim" }, box.length ? "Nothing opened." : "Nobody has written.")); return; }
  const m = MAIL[now.id]!(now.a), said = now.said, back = button("All letters", () => open(null, true), { class: "g-small m-back back" }); const face0 = face({ who: m.from.replace(/^[^A-Za-z]+/, "") || "?" }); face0.style.background = `hsl(${[...m.from].reduce((a, x) => a + x.charCodeAt(0) * 7, 0) % 360} 34% 34%)`;
  pane.append(back, el("header", {}, face0, el("div", {}, el("b", {}, m.from), el("small", {}, m.addr))), el("h2", {}, m.sub), ...m.text.map((t) => el("p", {}, t)), m.sign ? el("p", { class: "m-sign" }, m.sign) : "");
  if (m.pick && said) { const p = m.pick[said[0]!]!; pane.append(el("div", { class: "m-said" }, el("p", {}, el("b", {}, "You"), p.say), el("p", {}, el("b", {}, m.from.split(",")[0]!), p.then))); }
  else if (m.pick) pane.append(el("nav", { class: "m-pick" }, ...m.pick.map((p, i) => button(p.say, () => { if (reply(now, i)) { audio.ui("type"); open(now, true); } }, { class: "btn", first: !i }))));
  if (m.go) { const [label, to] = m.go, over = (said && (to === "form" || to === "talk" || to === "prize")) || (to === "road" && C().mem.includes("road")); if (over && to === "road") pane.append(el("p", { class: "dim" }, "You took it. It ends where you live.")); else if (over && to !== "prize") { const s = to === "form" ? FORM : TALK; pane.append(el("div", { class: "m-said" }, ...s.qs.map(([q, a], i) => el("p", {}, el("b", {}, q), a[said![i] ?? 0]!)), el("p", { class: "dim" }, s.done))); } else if (over) pane.append(el("p", { class: "dim" }, "You closed all of them. The formula car has gone to somebody else.")); else pane.append(el("nav", { class: "m-pick" }, button(label, () => task(to, now), { class: "btn main", first: true }))); }
}
/** Three questions, one answer each. */
function sheet(main: HTMLElement, s: Sheet, back: () => void, send: (a: number[]) => void): void {
  const a: number[] = s.qs.map(() => -1), out = button(s.send, () => send(a), { class: "btn main", disabled: true }); clear(main);
  main.append(el("div", { class: "form", tabindex: "-1" }, el("header", {}, el("h2", {}, s.title), el("p", {}, s.note)), ...s.qs.map(([q, l], i) => el("fieldset", {}, el("legend", {}, `${i + 1}. ${q}`), ...l.map((t, j) => { const b = el("button", { type: "button", role: "radio", "aria-checked": "false", onclick: () => { a[i] = j; for (const x of b.parentElement!.querySelectorAll("button")) x.setAttribute("aria-checked", String(x === b)); out.disabled = a.includes(-1); audio.ui("type"); } }, el("i"), t); if (!i && !j) b.dataset.first = ""; return b; }))), el("nav", { class: "row-nav" }, out, button("Later", back, { class: "btn quiet back" })))); main.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
}
/** You have clicked on the formula car. Returns how long it took to get rid of it. */
async function formulaCar(glass: HTMLElement): Promise<number> {
  const root = el("div", { class: "pops", role: "alertdialog", "aria-label": "A lot of windows" }), t0 = performance.now(); glass.append(root); let open = 0, sent = 0; const R = (a: number, b: number): number => a + Math.random() * (b - a);
  return new Promise((res) => {
    const spawn = (i: number): void => {
      if (!glass.isConnected) return; const [h, t] = POPS[i]!, last = i === POPS.length - 1; open++; audio.ui(i % 3 ? "type" : "bad"); let runs = i % 4 === 2 ? 2 : 0;
      const x = el("button", { type: "button", "aria-label": `Close: ${h}` }, "×"), w = el("div", { class: `adw k${i % 5}`, style: { left: `${R(3, 58)}%`, top: `${R(4, 56)}%` } }, el("header", {}, el("b", {}, h), x), el("p", {}, t), last ? el("nav", {}, button("Yes", () => shut(), { class: "btn" }), button("Also yes", () => shut(), { class: "btn" })) : null);
      // Some of them don't want to go.
      x.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && runs-- > 0) { w.style.left = `${R(3, 58)}%`; w.style.top = `${R(4, 56)}%`; } }); const shut = (): void => { w.remove(); open--; audio.ui("ok"); if (!open && sent >= POPS.length - 1) { if (sent === POPS.length - 1) { sent++; spawn(POPS.length - 1); return; } root.remove(); res((performance.now() - t0) / 1000); return; } (root.lastElementChild?.querySelector("button") as HTMLElement | null)?.focus({ preventScroll: true }); }; x.addEventListener("click", shut); root.append(w); x.focus({ preventScroll: true });
    };
    void (async () => { for (let i = 0; i < POPS.length - 1; i++) { sent++; spawn(i); await seconds(Math.max(0.16, 0.6 - i * 0.07)); } })();
  });
}

// --- Attic -------------------------------------------------------------------------------------------------
function attic(main: HTMLElement, look: (id: string) => void, again: () => void): void {
  const c = C(), mine = [...ATTIC, ...GIFTS].filter((a) => owns(a.id)), left = ATTIC.filter((a) => !owns(a.id)); let f = true; const first = (): boolean => { const x = f; f = false; return x; };
  // Gus' shelf comes first: there is always something on it that you can't have yet.
  const gus = (x: Extra): HTMLElement => { const how = shelf(x, c.stage, c.kit, c.parcels), able = how === "now" && cash() >= x.price, pic = thingPic(x.id); return el("li", { class: `gus ${how === "yours" ? "have" : able || how === "coming" ? "" : "short"}` }, pic ? el("img", { src: pic, alt: "", draggable: "false" }) : el("i", {}), el("div", {}, el("b", {}, x.name), el("p", {}, x.words), el("p", { class: "a-feel" }, x.feel), el("small", {}, x.by)), how === "yours" ? el("span", { class: "a-on" }, "On the rig") : how === "coming" ? button("It's at the door", () => look("parcel"), { class: "btn main", first: first() }) : how === "later" ? el("span", { class: "a-on" }, `From the ${STAGES[x.from]!.short} league on`) : button(able ? `Take it, ${euro(x.price)}` : `${euro(x.price)}, not yet`, () => { if (!able || !spend(x.price)) { audio.ui("bad"); return; } c.parcels.push(x.id); persist(true); audio.ding(2); again(); }, { class: `btn ${able ? "main" : ""}`, first: able && first() })); };
  const card = (a: (typeof ATTIC)[number], have: boolean): HTMLElement => { const need = a.id === "frame" && !photos().length, pic = thingPic(a.id), able = cash() >= a.price && !need; return el("li", { class: have ? "have" : able ? "" : "short" }, pic ? el("img", { src: pic, alt: "", draggable: "false" }) : el("i", {}), el("div", {}, el("b", {}, a.name), el("p", {}, a.words), el("small", {}, a.by)), have ? button("Look at it", () => look(a.id), { class: "btn", first: first() }) : button(need ? "Drive a race first" : able ? `Take it, ${euro(a.price)}` : `${euro(a.price)}, not yet`, () => { if (buy(a.id, a.price)) { audio.ding(2); again(); } else audio.ui("bad"); }, { class: `btn ${able ? "main" : ""}`, first: able && first() })); };
  main.append(el("header", { class: "a-top" }, el("div", {}, el("h2", {}, "Attic"), el("p", { class: "dim" }, "Things other people don't need any more. None of them makes a car faster.")), el("p", { class: "a-purse" }, el("b", {}, euro(cash())), " to spend")), built(c.kit) ? el("h3", {}, "For the rig") : "", built(c.kit) ? el("ol", { class: "a-list" }, ...EXTRAS.map(gus)) : "", built(c.kit) ? el("h3", {}, "For the room") : "", left.length ? el("ol", { class: "a-list" }, ...left.map((a) => card(a, false))) : el("p", { class: "dim" }, "You've bought the whole attic. The people upstairs would like their ladder back."), mine.length ? el("h3", {}, "In your room") : "", mine.length ? el("ol", { class: "a-list" }, ...mine.map((a) => card(a, true))) : "");
}
