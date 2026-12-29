/** Screens: layers, focus that follows any device, and the few controls the menus are made of. */
import { audio } from "../audio/audio.ts";
import { onNav, type Nav } from "../input.ts";
import { touchy } from "../device.ts";
import { save } from "../store.ts";
import { tilt } from "../tilt.ts";
import { clear, el } from "./dom.ts";
import { enter, heading, leave, tab } from "./sweep.ts";

export interface Layer { root: HTMLElement; close(): void; back: (() => void) | null; nav: ((n: Nav) => boolean) | null }
const stack: Layer[] = [];
/** What stands in the corner of every pause menu, whoever opens it. `game/labs.ts` puts the fox there. */
export const corner: { pause: (() => HTMLElement) | null } = { pause: null };
const ui = (): HTMLElement => document.getElementById("ui")!;
export const top = (): Layer | undefined => stack[stack.length - 1];
export function layer(cls: string, ...kids: (Node | string | null | undefined | false)[]): Layer {
  const root = el("section", { class: `layer ${cls}` }, ...kids, cls === "pause" && corner.pause?.()), prev = document.activeElement as HTMLElement | null; ui().append(root); const l: Layer = { root, back: null, nav: null, close() { /* What was opened from here goes along, or a settings page would stay behind when the race under it ends. It is asked to go back first, so that whoever waits for its answer gets one. */ while (stack.includes(l) && top() !== l) { const x = top()!; x.back?.(); if (top() === x) x.close(); } const i = stack.indexOf(l); if (i >= 0) { stack.splice(i, 1); leave(root, top()?.root); } root.classList.add("gone"); root.inert = true; setTimeout(() => root.remove(), 260); if (prev?.isConnected) prev.focus({ preventScroll: true }); } };
  const under = top()?.root; stack.push(l); requestAnimationFrame(() => { if (!root.classList.contains("gone")) enter(root, under); root.classList.add("in"); if (!root.contains(document.activeElement)) (focusables(root).find((x) => x.dataset.first !== undefined) ?? focusables(root)[0])?.focus({ preventScroll: true }); }); return l;
}
const focusables = (r: HTMLElement): HTMLElement[] => [...r.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex='0']")].filter((e) => !(e as HTMLButtonElement).disabled && e.offsetParent !== null);
function move(r: HTMLElement, n: "up" | "down" | "left" | "right"): boolean {
  const all = focusables(r), cur = document.activeElement as HTMLElement | null; if (!all.length) return false; if (!cur || !r.contains(cur)) { all[0]!.focus(); return true; }
  if (cur instanceof HTMLInputElement && cur.type === "range" && (n === "left" || n === "right")) { cur.valueAsNumber += (n === "left" ? -1 : 1) * (Number(cur.step) || 1) * Math.max(1, Math.round((Number(cur.max) - Number(cur.min)) / (Number(cur.step) || 1) / 20)); cur.dispatchEvent(new Event("input", { bubbles: true })); return true; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best: HTMLElement | null = null, bd = Infinity;
  for (const e of all) { if (e === cur) continue; const b = e.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay, horiz = n === "left" || n === "right", main = n === "left" ? a.left - b.right : n === "right" ? b.left - a.right : n === "up" ? a.top - b.bottom : b.top - a.bottom; if (main < -Math.min(horiz ? Math.min(a.width, b.width) : Math.min(a.height, b.height), 24) * 0.5 - 2 || (horiz ? Math.sign(dx) !== (n === "left" ? -1 : 1) : Math.sign(dy) !== (n === "up" ? -1 : 1))) continue; const over = horiz ? Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom)) : Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right)); const d = Math.max(0, main) + over * 3 + Math.abs(horiz ? dy : b.left - a.left) * 0.12; if (d < bd) { bd = d; best = e; } }
  if (!best) return false; best.focus(); best.scrollIntoView({ block: "nearest", behavior: "smooth" }); return true;
}
/** Browsers light up what has the focus only while they think of a keyboard. After a click they stop, and somebody with a controller would be choosing in the dark. So the game marks it by itself. */
let byHand = touchy; const light = (e: Element | null, on = true): void => { if (e instanceof HTMLElement && e !== document.body) e.classList.toggle("chosen", on); };
document.addEventListener("focusin", (e) => { if (!byHand) light(e.target as Element); }); document.addEventListener("focusout", (e) => light(e.target as Element, false)); addEventListener("pointerdown", () => { byHand = true; light(document.activeElement, false); }, true); addEventListener("keydown", () => { if (byHand) { byHand = false; light(document.activeElement); } }, true);
/** Text fields picked with a controller need letters on the screen; ui/pad.ts brings them. */
type Field = HTMLInputElement | HTMLTextAreaElement; let padType: ((f: Field) => void) | null = null; export const onPadType = (f: (i: Field) => void): void => { padType = f; };
const typed = (e: Element | null): e is Field => (e instanceof HTMLInputElement && ["text", "password", "number", "search"].includes(e.type)) || /* A box for words ends somewhere. One for a code to paste doesn't, and nobody wants to type that. */ (e instanceof HTMLTextAreaElement && e.maxLength > 0);
onNav((n, from) => {
  if (byHand) { byHand = false; light(document.activeElement); } const l = top(); if (!l) return; if (l.nav?.(n)) return; if (n === "back") { if (l.back) { audio.ui("back"); heading(true); l.back(); } return; }
  if (n === "ok") { const e = document.activeElement as HTMLElement | null; if (from === "pad" && e && l.root.contains(e)) { if (typed(e) && padType) padType(e); else e.click(); } else if (e?.tagName === "INPUT") move(l.root, "down"); return; } if (n === "up" || n === "down" || n === "left" || n === "right") { if (move(l.root, n)) audio.ui("move"); }
});
document.addEventListener("click", (e) => { audio.unlock(); if (save.settings.touch === "tilt" && !tilt.live) void tilt.start(); const b = (e.target as HTMLElement).closest?.<HTMLElement>("button, a"); if (b && !(b as HTMLButtonElement).disabled) { const back = b.classList.contains("back"); audio.ui(back ? "back" : "ok"); heading(back); if (b.getAttribute("role") === "tab") tab(b); } }, true); document.addEventListener("keydown", () => audio.unlock(), true);

export interface ButtonOptions { class?: string; note?: string; first?: boolean; disabled?: boolean; key?: string }
export const button = (label: string, go: () => void, o: ButtonOptions = {}): HTMLButtonElement => { const b = el("button", { type: "button", class: o.class ?? "btn", onclick: go }, el("span", {}, label), o.note ? el("small", {}, o.note) : null); if (o.first) b.dataset.first = ""; if (o.disabled) b.disabled = true; return b; };
export const backButton = (go: () => void, label = "Back"): HTMLButtonElement => button(label, go, { class: "btn quiet back" });
/** Shows a layer and resolves when one of its buttons calls done(). */
export function ask<T>(build: (done: (v: T) => void, l: () => Layer) => Layer): Promise<T> { return new Promise((res) => { let l: Layer | null = null, over = false; l = build((v) => { if (over) return; over = true; l?.close(); res(v); }, () => l!); }); }

export function slider(label: string, value: number, min: number, max: number, step: number, fmt: (v: number) => string, set: (v: number) => void, hint = ""): HTMLElement { const out = el("output", {}, fmt(value)), i = el("input", { type: "range", min: String(min), max: String(max), step: String(step) }); i.value = String(value); const paint = () => i.style.setProperty("--f", `${((i.valueAsNumber - min) / (max - min)) * 100}%`); paint(); i.addEventListener("input", () => { out.textContent = fmt(i.valueAsNumber); paint(); set(i.valueAsNumber); }); return el("label", { class: "row" }, el("span", {}, label, hint ? el("small", {}, hint) : null), i, out); }
export function toggle(label: string, value: boolean, set: (v: boolean) => void, hint = ""): HTMLElement { const b = el("button", { type: "button", role: "switch", class: "switch", "aria-checked": String(value) }, el("i")); b.addEventListener("click", () => { value = !value; b.setAttribute("aria-checked", String(value)); set(value); }); return el("div", { class: "row" }, el("span", {}, label, hint ? el("small", {}, hint) : null), b); }
export function pick<T extends string | number>(label: string, value: T, opts: readonly (readonly [T, string])[], set: (v: T) => void, hint = ""): HTMLElement { const g = el("div", { class: "seg", role: "group", "aria-label": label }); for (const [v, t] of opts) { const b = el("button", { type: "button", "aria-pressed": String(v === value) }, t); b.addEventListener("click", () => { for (const x of g.children) x.setAttribute("aria-pressed", "false"); b.setAttribute("aria-pressed", "true"); set(v); }); g.append(b); } return el("div", { class: "row wide" }, el("span", {}, label, hint ? el("small", {}, hint) : null), g); }
export function swatches(label: string, value: string, set: (v: string) => void, opts: readonly string[], any = true): HTMLElement { const g = el("div", { class: "swatches", role: "group", "aria-label": label }); const paint = () => { for (const x of g.querySelectorAll("button")) x.setAttribute("aria-pressed", String((x as HTMLElement).dataset.v === value)); }; for (const c of opts) { const b = el("button", { type: "button", "data-v": c, "aria-label": c, style: { "--c": c } }); b.addEventListener("click", () => { value = c; paint(); set(c); }); g.append(b); } const free = el("input", { type: "color", "aria-label": `${label}, any colour` }); free.value = value; free.addEventListener("input", () => { value = free.value; paint(); set(value); }); if (any) g.append(free); paint(); return el("div", { class: "row wide" }, el("span", {}, label), g); }
/** Types text out one letter at a time; a click or key finishes the line. */
export function typeOut(e: HTMLElement, s: string, cps = 38, sound = true): Promise<void> { return new Promise((res) => { let i = 0, t = 0; const fin = () => { clearInterval(t); e.textContent = s; res(); }; t = window.setInterval(() => { if (!e.isConnected) { fin(); return; } i++; e.textContent = s.slice(0, i); if (sound && i % 2) audio.ui("type"); if (i >= s.length) fin(); }, 1000 / cps); }); }
/** One note at a time, the newest wins. They all sit in the same place. */
export const toast = (s: string, ms = 2600): void => { for (const old of ui().querySelectorAll(":scope > .toast")) old.remove(); const t = el("div", { class: "toast", role: "status" }, s); ui().append(t); setTimeout(() => t.classList.add("gone"), ms); setTimeout(() => t.remove(), ms + 400); };
/** Copies a text field. Without https there is no clipboard for pages, but the old way still works. */
export function copy(a: HTMLTextAreaElement): void { a.select(); const old = () => toast(document.execCommand("copy") ? "Copied." : "This browser blocks copying. Select the text and copy it yourself.", 4200); if (navigator.clipboard) navigator.clipboard.writeText(a.value).then(() => toast("Copied."), old); else old(); }
export function download(name: string, body: string, type: string): void { const a = el("a", { href: URL.createObjectURL(new Blob([body], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
export { clear, el, ui };
export const onNavOnce = (f: (n: Nav) => void): void => { const off = onNav((n) => { off(); f(n); }); };
