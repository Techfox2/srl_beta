/** What kind of machine this is, as far as a page can tell. */
import { app, shell } from "./shell.ts";

const mq = (q: string): boolean => typeof matchMedia !== "undefined" && matchMedia(q).matches, W = typeof window !== "undefined";
/** Fingers are the main way to point. A laptop with a touchscreen says no. */
export const touchy = W && navigator.maxTouchPoints > 0 && mq("(pointer: coarse)");
const short = W ? Math.min(screen.width, screen.height) : 1080;
export const phone = touchy && short < 600, tablet = touchy && !phone;
/** Opened from the home screen, or the app itself: without the browser around it. */
export const installed = (): boolean => app || mq("(display-mode: standalone)") || mq("(display-mode: fullscreen)") || (W && (navigator as { standalone?: boolean }).standalone === true);
export const apple = W && /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 0;
/** The size of the page. Asking the browser for it makes it lay out everything that has changed first, so it is asked once and after that only when the size changes. */
export const win = { w: W ? innerWidth : 1, h: W ? innerHeight : 1 };
if (W) addEventListener("resize", () => { win.w = innerWidth; win.h = innerHeight; });
export const upright = (): boolean => win.h > win.w;
/** A screen the size of a hand, or a window squeezed to that. Those get a layout of their own, see ui/phone.css. */
export const small = (): boolean => Math.min(win.w, win.h) < 520;
const shape = (): void => { const c = document.documentElement.classList; c.toggle("small", small()); c.toggle("upright", upright()); /* The smallest phones, sideways. */ c.toggle("tiny", touchy && !upright() && win.w <= 620); };
if (W) { shape(); addEventListener("resize", shape); }
/* On its home screen an iPhone may give the page more room later on, and not say so. The box that everything stands in knows. */
if (W && apple && installed()) { const box = document.getElementById("ui"); if (box) new ResizeObserver(() => { if (innerWidth !== win.w || innerHeight !== win.h) dispatchEvent(new Event("resize")); }).observe(box); }

let left = false, held: { release(): Promise<void> } | null = null, /** Somebody wants the screen to stay on. */ lit = false;
if (W) document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) left = true; });
/** Android hides its bars for a page that asks after a tap. iPhones don't, there the home screen does it. Someone who leaves full screen is not dragged back. */
export function fill(): void { if (touchy && !document.fullscreenElement && !left && !installed()) document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => undefined); }
/** Where a page may, it turns the picture for a race. Elsewhere the player turns the phone. */
export function sideways(on: boolean): void { if (!touchy) return; if (app) { shell.wide(on); return; } const o = screen.orientation as (ScreenOrientation & { lock?(o: string): Promise<void> }) | undefined; try { if (on) o?.lock?.("landscape")?.catch(() => undefined); else o?.unlock?.(); } catch { /* not here */ } }
/** Keeps the screen on while there is something to watch: tilting a phone does not count as touching it. */
export async function awake(on: boolean): Promise<void> {
  lit = on;
  if (app) { shell.awake(on); return; }
  try { if (!on) { const h = held; held = null; await h?.release(); } else if (!held && W && !document.hidden) held = await (navigator as unknown as { wakeLock?: { request(k: string): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen") ?? null; if (!lit && held) { const h = held; held = null; await h.release(); } } catch { held = null; }
}
/* The browser lets go of it whenever the page is out of sight, and an online race goes on in the meantime. */
if (W && !app) document.addEventListener("visibilitychange", () => { if (document.hidden || !lit) return; held = null; void awake(true); });
