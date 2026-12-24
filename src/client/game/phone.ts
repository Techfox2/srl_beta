/** Your phone. A home screen with things on it that work: messages, the feed, calls, photos, a calendar, a list, five lights, music, the weather. */
import { trackSpec } from "../../sim/catalog.ts";
import { nightOf } from "../../sim/career.ts";
import { audio } from "../audio/audio.ts";
import { small, upright } from "../device.ts";
import { engine } from "../engine.ts";
import type { Room } from "../gfx/room.ts";
import { photo } from "../photos.ts";
import { save } from "../store.ts";
import { clear, el, ordinal } from "../ui/dom.ts";
import { ask, layer, type Layer } from "../ui/kit.ts";
import { APPS } from "./apps.ts";
import { at, battery, icon } from "./feed.ts";
import { messages, send, unread, type Who } from "./life.ts";
import { feedApp } from "./social.ts";

/** What an app gets to work with: one screen at a time, with a way back. */
export interface Ui {
  show(o: { head: (Node | null)[]; body: (Node | null)[]; back?: () => void; cls?: string }): void;
  home(): void; /** Puts the phone away. */ close(): void;
  /** Call it to get a question: is this screen still open? */ alive(): () => boolean;
}
export type AppId = "messages" | "feed" | "calls" | "photos" | "dates" | "notes" | "lights" | "music" | "weather" | "look";
const C = () => save.career;
/** Everything on the phone that waits for you. */
export const waiting = (): number => unread() + (C().social.news > 0 ? 1 : 0);

let used = 0, seen = 0;
/** The battery empties while you look at it, and is charged between the nights. Red means empty. */
export const charge = (): number => Math.max(4, 58 + ((C().seed + C().totalNights * 37) % 41) - Math.floor(used / 75));
/** What lies behind the icons. */
export const WALLS: Record<string, string> = { stripes: "linear-gradient(rgba(10,12,20,.86), rgba(10,12,20,.82) 4%, rgba(10,12,20,.34) 11%, rgba(10,12,20,.72) 40%, rgba(10,12,20,.55)), linear-gradient(-64deg, transparent 0 34%, #d35faa 34% 41%, transparent 41% 44%, #75e8f1 44% 51%, transparent 51% 54%, #fcf551 54% 61%, transparent 61%), #0c0e16", dusk: "linear-gradient(#24346e, #7a4d86 45%, #f09a6a 78%, #241a2c 78.4%)", rain: "linear-gradient(#0c1420, #26394a 60%, #101820)", night: "radial-gradient(circle at 72% 22%, #dfe8ff 0 3.2%, #2c3a66 3.6%, #0a0e1e 34%)" };
const backdrop = (): string => { const w = C().wall, p = w.startsWith("p:") ? photo(w.slice(2)) : undefined; return p ? `linear-gradient(rgba(6,8,14,.7), rgba(6,8,14,.42) 11%, rgba(6,8,14,.55)), center / cover url("${p.src}")` : WALLS[w] ?? WALLS.stripes!; };

/** Opens the phone: the home screen, one conversation, or an app. */
export function phone(open: Who | AppId | null = null): Promise<void> {
  for (const d of document.querySelectorAll(".drop.out-here")) d.remove(); seen = performance.now();
  /* Held upright, a phone shows nothing but the phone. Elsewhere it lies over half of the room. */ engine.veil = small() && upright() ? 10 : 2;
  return ask<void>((done) => {
    const wrap = el("div", { class: "phone chat" }); let live = 0, back: () => void = done, l!: Layer; const only = open !== null && !(open in APPS) && open !== "messages" && open !== "feed", off = (): void => { used += (performance.now() - seen) / 1000; seen = performance.now(); done(); };
    const bar = (): HTMLElement => { const now = performance.now(); used += (now - seen) / 1000; seen = now; return el("div", { class: "p-status" }, el("b", {}, at(0)), battery(charge())); };
    const ui: Ui = {
      show(o) {
        live++; back = o.back ?? (only ? off : home); wrap.className = `phone chat ${o.cls ?? ""}`; wrap.style.background = ""; clear(wrap); wrap.append(bar(), el("header", { class: "c-top" }, el("button", { type: "button", class: "c-back back", "aria-label": o.back ? "Back" : only ? "Put the phone away" : "Home screen", onclick: () => back() }, icon("back")), ...o.head.filter((x): x is Node => !!x)), el("div", { class: "p-body" }, ...o.body.filter((x): x is Node => !!x)), el("button", { type: "button", class: "p-home", "aria-label": only ? "Put the phone away" : "Home screen", tabindex: "-1", onclick: () => (only ? off() : home()) }));
        const f = wrap.querySelector<HTMLElement>("[data-first]") ?? wrap.querySelector<HTMLElement>(".p-body button, .p-body [tabindex='0']") ?? wrap.querySelector<HTMLElement>(".c-back"); f?.focus({ preventScroll: true });
      },
      home, close: off, alive() { const mine = live; return () => live === mine && wrap.isConnected; },
    };
    let from: string = "messages";
    function home(): void {
      live++; back = off; const c = C(), r = nightOf(c.stage, c.round, c.last, c.attempt), T = trackSpec(r.track), d = new Date(), badge = (id: string): number => (id === "messages" ? unread() : id === "feed" ? c.social.news : 0);
      const app = (id: AppId, name: string, svg: Parameters<typeof icon>[0], tint: string, go: () => void): HTMLElement => { const n = badge(id), b = el("button", { type: "button", class: "app", onclick: () => { from = id; audio.ui("ok"); go(); } }, el("span", { class: "tile", style: { background: tint } }, icon(svg), n ? el("em", {}, String(n)) : null), el("small", {}, name)); if (id === from) b.dataset.first = ""; return b; };
      const run = (id: Exclude<AppId, "messages" | "feed">) => () => APPS[id].open(ui); wrap.className = "phone chat home-on"; clear(wrap); wrap.style.background = backdrop();
      wrap.append(bar(), el("div", { class: "h-top" }, el("strong", {}, at(0)), el("p", {}, d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }))),
        el("div", { class: "p-body" }, c.ended ? null : el("button", { type: "button", class: "widget", onclick: () => { from = "dates"; APPS.dates.open(ui); } }, el("small", {}, c.last ? "The last chance" : `Tonight, race ${c.round + 1}`), el("b", {}, T.name), el("span", {}, `${r.laps} laps${r.wet ? ", wet" : ""}${c.grid ? `. You start ${ordinal(c.grid)}` : ""}`)),
          el("div", { class: "apps" }, app("calls", "Calls", "call", "linear-gradient(#49c96a,#1f8f45)", run("calls")), app("photos", "Photos", "shots", "linear-gradient(140deg,#f7b733,#e2558a 55%,#5a6bff)", run("photos")), app("dates", "Calendar", "dates", "linear-gradient(#ff6a5a,#c2352b)", run("dates")), app("notes", "List", "list", "linear-gradient(#f6d365,#d19a1a)", run("notes")), app("lights", "Five Lights", "bulbs", "linear-gradient(#2b2d36,#0d0e13)", run("lights")), app("weather", "Weather", "cloud", "linear-gradient(#5ab0f0,#2563b8)", run("weather")), app("look", "Settings", "gear", "linear-gradient(#8d929e,#565b67)", run("look")))),
        el("div", { class: "dock" }, app("messages", "Messages", "talk", "linear-gradient(#56b7ff,#2166e0)", () => messages(ui)), app("feed", "Feed", "heart", "linear-gradient(140deg,#d35faa,#6a4be0)", () => feedApp(ui)), app("music", "Music", "song", "linear-gradient(#fc6a8a,#b0246a)", run("music"))), el("button", { type: "button", class: "p-home back", "aria-label": "Put the phone away", onclick: off }));
      wrap.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
    }
    l = layer("phone-layer", wrap); l.back = () => back();
    if (open === null) home(); else if (open === "messages") messages(ui); else if (open === "feed") feedApp(ui); else if (open in APPS) APPS[open as keyof typeof APPS].open(ui); else messages(ui, open as Who, off); return l;
  }).finally(() => { engine.veil = 1; });
}
/** The first evening: you have just got in, and one person has noticed. */
export async function gotIn(room: Room, name: string, place: number): Promise<void> { C().seen.push("in"); send("in", name, ordinal(Math.min(place, 21))); room.phoneOn = 1; audio.ui("type"); await room.go("phone", 1.6); await phone("mika"); room.phoneOn = 0; }
