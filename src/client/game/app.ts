/** What is on screen right now, and how one place turns into the next. */
import * as THREE from "three";
import { audio, line, pick, type Line } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { Kitchen, type Meal } from "../gfx/kitchen.ts";
import { arrived, forget, introduce } from "../gfx/late.ts";
import { dull } from "../gfx/lean.ts";
import { Room } from "../gfx/room.ts";
import { Showroom } from "../gfx/showroom.ts";
import { sideways, win } from "../device.ts";
import { mode } from "../input.ts";
import { persist, save } from "../store.ts";
import { el } from "../ui/dom.ts";
import { ask, button, layer, ui } from "../ui/kit.ts";
import { speech, type Speech } from "../gfx/speech.ts";
import "../ui/cover.css";

/** Some other place, for a few minutes. */
interface Set { readonly scene?: import("three").Scene; readonly cam?: import("three").Camera; frame(dt: number): void; dispose(): void; mouse: { set(x: number, y: number): unknown } }
let show: Showroom | null = null, room: Room | null = null, stove: Set | null = null;
/** Development switches: a bot at the wheel, and time running faster. */
export const dev = { bot: false, speed: 1, /** Where the karting begins. */ lesson: 0 };
export const seconds = (s: number): Promise<void> => new Promise((r) => setTimeout(r, (s * 1000) / dev.speed));
/** The same on the road: behind the pause menu no time passes. */
export async function within(s: { paused: boolean; disposed: boolean }, sec: number): Promise<void> { while ((sec > 0 || s.paused) && !s.disposed) { await seconds(0.1); if (!s.paused) sec -= 0.1; } }
export function tween(sec: number, f: (k: number) => void): Promise<void> { return new Promise((res) => { let t = 0; const step = (dt: number) => { t += dt * dev.speed; const k = Math.min(1, t / sec); f(k); if (k >= 1) { engine.each.delete(step); res(); } }; engine.each.add(step); }); }
export function showroom(): Showroom { cold(); if (room) { room.dispose(); room = null; forget(); } mode.driving = false; sideways(false); if (!show) { engine.post.cut(); show = new Showroom(); } const s = show; engine.frame = (dt) => s.frame(dt); return s; }
/** Down the hall, for two minutes. */
export const kitchen = (m: Meal): Kitchen => stage(() => new Kitchen(m));
export function stage<T extends Set>(make: () => T): T { leaveRooms(); engine.post.cut(); const k = make(); if (k.scene) dull(k.scene, 0.4); stove = k; addEventListener("pointermove", look); engine.frame = (dt) => k.frame(dt); return k; }
const cold = (): void => { stove?.dispose(); stove = null; };
export function bedroom(): Room { cold(); if (show) { show.dispose(); show = null; } mode.driving = false; sideways(false); if (!room) { engine.post.cut(); forget(); room = new Room(); addEventListener("pointermove", look); } const r = room; engine.frame = (dt) => r.frame(dt); return r; }
const look = (e: PointerEvent): void => { (room ?? stove)?.mouse.set((e.clientX / win.w) * 2 - 1, (e.clientY / win.h) * 2 - 1); };
export function leaveRooms(): void { show?.dispose(); show = null; room?.dispose(); room = null; cold(); forget(); removeEventListener("pointermove", look); }

/** Particles run together until nothing else can be seen. Whatever comes next begins behind them. */
export async function dissolve(sec = 2.2): Promise<void> { audio.ui("beam"); const s = engine.post.state, w = engine.swarm, calm = save.settings.calm; if (!calm && !w.on) { w.form = 0.002; w.gone = 0; } await tween(calm ? Math.min(sec, 1.4) : sec, (k) => { if (calm) s.fade = k; else w.form = Math.max(w.form, k); }); }
export function clearLens(sec = 0.9): Promise<void> { const s = engine.post.state, a = { splash: s.splash, flash: s.flash, fade: s.fade, glitch: s.glitch }, w = engine.swarm, dots = w.on; if (dots) w.form = 1; return tween(sec, (k) => { if (dots) { w.gone = k; if (k >= 1) w.form = w.gone = 0; } s.splash = a.splash * (1 - k); s.flash = a.flash * (1 - k); s.fade = a.fade * (1 - k); s.glitch = a.glitch * (1 - k); }); }
/** Between two places somebody still has to draw the particles. Finds out whether anybody does, and if not, it is dark behind them. */
function somewhere(): void { const n = engine.post.drawn; engine.frame?.(0.001, performance.now()); if (engine.post.drawn > n) return; const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(); engine.frame = (dt) => engine.post.render(s, c, engine.time, dt); }
/** The picture of this moment, for the browser to move by itself while the game is busy. */
function still(): HTMLCanvasElement { const E = engine.renderer.domElement, c = document.createElement("canvas"), k = Math.min(1, 1100 / Math.max(E.width, E.height)); c.width = Math.max(2, Math.round(E.width * k)); c.height = Math.max(2, Math.round(E.height * k)); engine.frame?.(0.001, performance.now()); c.getContext("2d")!.drawImage(E, 0, 0, c.width, c.height); c.className = "still"; return c; }
/** The longest anybody waits for something that comes late, in seconds. A file that is missing or a slow line shuts nobody out. */
const MOST = 9;
/** Behind the curtain: everything that belongs to the place has to be there, and the graphics driver has to know all of it. Until then nothing is drawn, nobody would see it, and all of it is there sooner. */
async function settled(): Promise<void> {
  const place = room ?? stove, draw = engine.frame, end = new Promise<void>((r) => setTimeout(r, MOST * 1000)); if (place) engine.frame = null;
  try { await Promise.race([arrived(), end]); if (place?.scene && place.cam && draw) await introduce(engine.renderer, place.scene, place.cam, () => draw(0.001, performance.now()), end); } catch (e) { console.warn("settled", e); } finally { if (place && !engine.frame) engine.frame = draw; }
}
/** Covers the screen while something heavy is built: with three moving stripes, or, on the way onto a track (`swarm`) and wherever the particles have already closed, with them. */
export async function cover<T>(what: string, build: () => T | Promise<T>, swarm = false): Promise<T> {
  const w = engine.swarm, dots = !save.settings.calm && (swarm || w.form >= 0.99); if (dots) somewhere(); if (dots && (w.form < 1 || w.gone)) await dissolve(1); const kids: HTMLElement[] = [el("div", { class: "cover-bars" }, el("i"), el("i"), el("i"))]; if (dots) kids.splice(0, 1, still());
  const c = el("div", { class: `cover${dots ? " dots" : ""}`, role: "status" }, ...kids, el("p", {}, what)); ui().append(c); await new Promise((r) => setTimeout(r, 60)); c.classList.add("in"); await new Promise((r) => setTimeout(r, dots ? 260 : 430));
  try { const v = await build(); await settled(); engine.post.cut(); return v; } catch (e) { if (dots) void clearLens(0.6); throw e; } finally { await new Promise((r) => setTimeout(r, 80)); c.classList.add("out"); setTimeout(() => c.remove(), 600); /* On a track the arrival clears the view. Anywhere else, if nobody has begun to by now, it happens by itself. */ if (dots && !swarm) setTimeout(() => { if (w.form >= 0.99 && !w.gone) void clearLens(1.2); }, 300); }
}
/** What has to be downloaded before a place can be built. Where the line is gone, in a tunnel for example, it says so and tries again, instead of leaving somebody in front of an empty stage. */
export async function fetched(get: () => Promise<unknown>): Promise<void> {
  for (;;) try { await get(); return; } catch (e) {
    console.warn("download", e); if (await ask<boolean>((done) => layer("dialog lost", el("h2", {}, "The line is gone"), el("p", { class: "dim" }, "Something this race needs could not be downloaded. Check your connection."), el("nav", { class: "row-nav" }, button("Try again", () => done(true), { class: "btn main", first: true }), button("Main menu", () => done(false)))))) continue;
    /* The way back to the menu that works from anywhere. Everything is kept. */ persist(true); location.reload(); await new Promise(() => undefined);
  }
}
/** A spoken line outside the car, with its caption. Any press moves on. */
let sub: HTMLElement | null = null;
export const WHO: Record<string, string> = { eng: "Tilda, race engineer", stw: "The Steward", ad: "Sponsored", call: "Ida Halden", rc: "Race control", mum: "Mum", dad: "Dad", gran: "Gran", mika: "Mika", arno: "Arno", you: "You", gus: "Gus, on the pit wall", com: "Commentator", doc: "Doctor" };
/** Somebody on screen whose mouth moves while a line is spoken. */
export interface Mouth { says(s: Speech | null): void }
/** Ends the line that is being spoken, as if somebody had pressed on it. */
export let cutShort = (): void => undefined;
export function narrate(id: Line | { who: string; text: string; sec?: number }, prefix = "", mouth: Mouth | null = null): Promise<void> {
  if (typeof id === "string") id = pick(id);
  const l = typeof id === "string" ? line(id) : id; sub?.remove(); const s = (sub = el("div", { class: `sub ${l.who}`, "aria-live": "polite" }, el("b", {}, WHO[l.who] ?? l.who), el("span", {}, prefix + l.text))); if (l.who !== "stw" && !save.settings.captions) s.classList.add("quiet"); ui().append(s); requestAnimationFrame(() => s.classList.add("on"));
  return new Promise((res) => {
    let over = false; const end = () => { if (over) return; over = true; mouth?.says(null); removeEventListener("keydown", key); s.removeEventListener("click", end); audio.hush(); s.classList.remove("on"); setTimeout(() => s.remove(), 300); if (sub === s) sub = null; res(); }; const key = (e: KeyboardEvent) => { if (["Enter", "Space"].includes(e.code)) end(); }; s.addEventListener("click", end); setTimeout(() => { if (!over) addEventListener("keydown", key); }, 350);
    const go = typeof id === "string" ? audio.speak(id) : Promise.resolve(id.sec ?? 1.2 + l.text.length * 0.055); cutShort = end; void go.then((sec) => { if (!over) mouth?.says(speech(l.text, sec)); return seconds(sec + 0.55).then(end); });
  });
}
export const nameOf = (): string => save.driver.name.trim() || "driver";
