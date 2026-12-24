/** Buttons that stay on things in a 3D picture. They have the focus, the names and the size that a finger or a controller needs. */
import { win } from "../device.ts";
import { engine } from "../engine.ts";
import { clear, el } from "./dom.ts";

export interface Pin { id: string; name: string; /** 0..1 across the window, null while it can't be seen. */ at: () => [number, number] | null; use: () => void; /** The dot is left out where the thing itself lights up. */ bare?: boolean; /** Somebody points at it, or stops doing so. */ over?: (on: boolean) => void; cls?: string }
export interface Pins { root: HTMLElement; set(l: readonly Pin[], focus?: string | boolean): void; stop(): void }
export function pins(): Pins {
  const root = el("div", { class: "pins" }), long = new WeakMap<Element, number>(); let list: readonly Pin[] = [];
  const follow = (): void => { if (!root.isConnected) return; list.forEach((q, i) => { const b = root.children[i] as HTMLElement, p = q.at(), ok = !!p && p[0] > 0.02 && p[0] < 0.98 && p[1] > 0.04 && p[1] < 0.97; b.hidden = !ok; if (ok) { b.style.left = `${p[0] * 100}%`; b.style.top = `${p[1] * 100}%`; if (!long.has(b)) long.set(b, (b.lastElementChild as HTMLElement).offsetWidth); /* A name goes to the other side of its dot before it leaves the screen. */ const x = p[0] * win.w, over = x + 40 + long.get(b)! - win.w; b.classList.toggle("flip", p[0] > 0.72 || (over > 0 && 40 + long.get(b)! - x < over)); } }); }; engine.each.add(follow);
  return {
    root, stop: () => { engine.each.delete(follow); },
    set(l, focus) { list = l; clear(root); for (const q of l) { const b = el("button", { type: "button", class: `pin ${q.bare ? "bare" : ""} ${q.cls ?? ""}`, onclick: q.use }, el("i"), el("span", {}, q.name)); b.dataset.id = q.id; if (q.over) { const on = (): void => q.over!(true), off = (): void => q.over!(false); b.addEventListener("pointerenter", on); b.addEventListener("focus", on); b.addEventListener("pointerleave", off); b.addEventListener("blur", off); } root.append(b); } follow(); if (focus) ((typeof focus === "string" ? root.querySelector<HTMLElement>(`[data-id="${focus}"]`) : null) ?? root.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true }); },
  };
}
