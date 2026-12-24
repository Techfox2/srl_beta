/** What is on screen right now, and how one place turns into the next. */
import { audio, line, pick, type Line } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { Kitchen, type Meal } from "../gfx/kitchen.ts";
import { dull } from "../gfx/lean.ts";
import { Room } from "../gfx/room.ts";
import { Showroom } from "../gfx/showroom.ts";
import { sideways, win } from "../device.ts";
import { mode } from "../input.ts";
import { save } from "../store.ts";
import { el } from "../ui/dom.ts";
import { ui } from "../ui/kit.ts";

/** Some other place, for a few minutes. */
interface Set { readonly scene?: import("three").Scene; frame(dt: number): void; dispose(): void; mouse: { set(x: number, y: number): unknown } }
let show: Showroom | null = null, room: Room | null = null, stove: Set | null = null;
/** Development switches: a bot at the wheel, and time running faster. */
export const dev = { bot: false, speed: 1, /** Where the karting begins. */ lesson: 0 };
export const seconds = (s: number): Promise<void> => new Promise((r) => setTimeout(r, (s * 1000) / dev.speed));
export function tween(sec: number, f: (k: number) => void): Promise<void> { return new Promise((res) => { let t = 0; const step = (dt: number) => { t += dt * dev.speed; const k = Math.min(1, t / sec); f(k); if (k >= 1) { engine.each.delete(step); res(); } }; engine.each.add(step); }); }
export function showroom(): Showroom { cold(); if (room) { room.dispose(); room = null; } mode.driving = false; sideways(false); if (!show) { engine.post.cut(); show = new Showroom(); } const s = show; engine.frame = (dt) => s.frame(dt); return s; }
/** Down the hall, for two minutes. */
export const kitchen = (m: Meal): Kitchen => stage(() => new Kitchen(m));
export function stage<T extends Set>(make: () => T): T { leaveRooms(); engine.post.cut(); const k = make(); if (k.scene) dull(k.scene, 0.4); stove = k; addEventListener("pointermove", look); engine.frame = (dt) => k.frame(dt); return k; }
const cold = (): void => { stove?.dispose(); stove = null; };
export function bedroom(): Room { cold(); if (show) { show.dispose(); show = null; } mode.driving = false; sideways(false); if (!room) { engine.post.cut(); room = new Room(); addEventListener("pointermove", look); } const r = room; engine.frame = (dt) => r.frame(dt); return r; }
const look = (e: PointerEvent): void => { (room ?? stove)?.mouse.set((e.clientX / win.w) * 2 - 1, (e.clientY / win.h) * 2 - 1); };
export function leaveRooms(): void { show?.dispose(); show = null; room?.dispose(); room = null; cold(); removeEventListener("pointermove", look); }

/** The world comes apart into colour. */
export async function dissolve(): Promise<void> { audio.ui("beam"); const s = engine.post.state, calm = save.settings.calm; await tween(calm ? 1.4 : 2.3, (k) => { s.splash = calm ? 0 : k ** 1.6; s.glitch = calm ? 0 : Math.max(0, k - 0.5) * 0.9; s.flash = calm ? 0 : Math.max(0, k - 0.8) * 5 * 0.85; s.fade = calm ? k : 0; }); }
export function clearLens(sec = 0.9): Promise<void> { const s = engine.post.state, a = { splash: s.splash, flash: s.flash, fade: s.fade, glitch: s.glitch }; return tween(sec, (k) => { s.splash = a.splash * (1 - k); s.flash = a.flash * (1 - k); s.fade = a.fade * (1 - k); s.glitch = a.glitch * (1 - k); }); }
/** Covers the screen with three moving stripes while something heavy is built. */
export async function cover<T>(what: string, build: () => T | Promise<T>): Promise<T> {
  const c = el("div", { class: "cover", role: "status" }, el("div", { class: "cover-bars" }, el("i"), el("i"), el("i")), el("p", {}, what)); ui().append(c); await new Promise((r) => setTimeout(r, 60)); c.classList.add("in"); await new Promise((r) => setTimeout(r, 430));
  try { const v = await build(); /* The view out of the window belongs to the room. Nobody waits for it for long. */ if (room) await Promise.race([room.ready, new Promise((r) => setTimeout(r, 4000))]); engine.post.cut(); return v; } finally { await new Promise((r) => setTimeout(r, 80)); c.classList.add("out"); setTimeout(() => c.remove(), 600); }
}
/** A spoken line outside the car, with its caption. Any press moves on. */
let sub: HTMLElement | null = null;
export const WHO: Record<string, string> = { eng: "Tilda, race engineer", stw: "The Steward", ad: "Sponsored", call: "Ida Halden", rc: "Race control", mum: "Mum", dad: "Dad", gran: "Gran", mika: "Mika", arno: "Arno", you: "You" };
export function narrate(id: Line | { who: string; text: string; sec?: number }, prefix = ""): Promise<void> {
  if (typeof id === "string") id = pick(id);
  const l = typeof id === "string" ? line(id) : id; sub?.remove(); const s = (sub = el("div", { class: `sub ${l.who}`, "aria-live": "polite" }, el("b", {}, WHO[l.who] ?? l.who), el("span", {}, prefix + l.text))); if (l.who !== "stw" && !save.settings.captions) s.classList.add("quiet"); ui().append(s); requestAnimationFrame(() => s.classList.add("on"));
  return new Promise((res) => {
    let over = false; const end = () => { if (over) return; over = true; removeEventListener("keydown", key); s.removeEventListener("click", end); audio.hush(); s.classList.remove("on"); setTimeout(() => s.remove(), 300); if (sub === s) sub = null; res(); }; const key = (e: KeyboardEvent) => { if (["Enter", "Space"].includes(e.code)) end(); }; s.addEventListener("click", end); setTimeout(() => addEventListener("keydown", key), 350);
    const go = typeof id === "string" ? audio.speak(id) : Promise.resolve(id.sec ?? 1.2 + l.text.length * 0.055); void go.then((sec) => seconds(sec + 0.55).then(end));
  });
}
export const nameOf = (): string => save.driver.name.trim() || "driver";
