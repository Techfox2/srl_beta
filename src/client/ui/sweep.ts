/**
 * From one page of the menus to the next. The stripes that stand beside the chosen line race across the screen and take the old page
 * along, and the new one comes in behind them, line by line. Back runs the other way. With "Calm the light" on, pages only fade.
 */
import { save } from "../store.ts";
import { el } from "./dom.ts";

/** Whole pages. Questions, the phone, the room and whatever lies over a race stay as they are. */
const PAGE = /(^| )(menu|sheet|results|builder|k-choose)( |$)/, OUT = 230, /* The new lines let the old ones pass first. */ WAIT = 150;
let way = 1, bars: HTMLElement | null = null, ran = -1e9, left = -1e9, hush = -1e9;
const calm = (): boolean => save.settings.calm || !("animate" in Element.prototype), now = (): number => performance.now();
/** Every press says which way it goes: deeper into the menus, or back. */
export const heading = (back: boolean): void => { way = back ? -1 : 1; };
/** The next page is the one that is there already, only newer. */
export const still = (): void => { hush = now() + 1000; };

/** What moves on a page, from top to bottom. */
function lines(root: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = []; for (const e of [...root.children] as HTMLElement[]) { if (e.matches(".menu-left")) out.push(...lines(e)); else if (e.matches(".scroll, .list")) out.push(...([...e.children] as HTMLElement[])); else if (!e.matches(".mini-logo")) out.push(e); } return out.slice(0, 26);
}
/** Only the beginning is given, so a line goes to wherever it belongs, also the chosen one, which stands further right. */
const come = (all: HTMLElement[], wait: number): void => all.forEach((e, i) => e.animate([{ transform: `translateX(${-3 * way}em)`, opacity: 0, offset: 0 }], { duration: 290, delay: wait + Math.min(i, 12) * 22, easing: "cubic-bezier(0.16, 0.84, 0.3, 1)", fill: "backwards" }));
const go = (all: HTMLElement[]): void => all.forEach((e, i) => e.animate([{}, { transform: `translateX(${4 * way}em)`, opacity: 0 }], { duration: OUT - 60, delay: Math.min(i, 6) * 8, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)", fill: "forwards" }));
function sweep(): void {
  if (now() - ran < 300) return; ran = now(); if (!bars) document.getElementById("ui")!.after((bars = el("div", { class: "sweep", "aria-hidden": "true" }, el("i")))); const i = bars.firstElementChild as HTMLElement, at = (x: number) => ({ transform: `translateX(${x}vw) scaleX(${way}) skewX(-14deg)`, visibility: "visible" }); for (const a of i.getAnimations()) a.cancel(); i.animate(way > 0 ? [at(-96), at(124)] : [at(124), at(-96)], { duration: 560, easing: "cubic-bezier(0.45, 0.1, 0.4, 1)" });
}
/** A layer has opened. Call it once its lines are there and before it is drawn. */
export function enter(root: HTMLElement, under?: HTMLElement): void { if (calm() || now() < hush || !PAGE.test(root.className)) return; const next = now() - left < 1500 || (!!under && over(under)); if (next) sweep(); come(lines(root), next ? WAIT : 0); }
/** A layer closes. If it lay on another page, that one comes back. */
export function leave(root: HTMLElement, under?: HTMLElement): void { if (!PAGE.test(root.className)) return; left = now(); if (calm() || now() < hush) return; go(lines(root)); if (under && over(under)) { sweep(); come(lines(under), WAIT); } }
const over = (e: HTMLElement): boolean => PAGE.test(e.className) || e.classList.contains("pause");
/** The same page with other lines on it: the old ones leave, and what `change` puts in the list comes in. */
export function turn(list: HTMLElement, back: boolean, change: () => void): void {
  if (calm() || !list.children.length || !list.offsetParent) { change(); return; } heading(back); const g = list.cloneNode(true) as HTMLElement; g.inert = true; g.setAttribute("aria-hidden", "true"); Object.assign(g.style, { position: "absolute", left: `${list.offsetLeft}px`, top: `${list.offsetTop}px`, width: `${list.offsetWidth}px`, margin: "0" }); change(); list.after(g); g.scrollTop = 0; sweep(); go([...g.children] as HTMLElement[]); setTimeout(() => g.remove(), OUT); come([...list.children] as HTMLElement[], WAIT);
}
/** Another tab: what stands below the tabs slides in from the side it lies on. */
export function tab(b: HTMLElement): void {
  const row = b.parentElement!, all = [...row.children], was = all.findIndex((x) => x.getAttribute("aria-selected") === "true"), to = all.indexOf(b); if (calm() || !row.matches(".tabs") || was < 0 || was === to) return;
  requestAnimationFrame(() => { if (!row.isConnected) return; way = to < was ? 1 : -1; const kin = [...row.parentElement!.children] as HTMLElement[]; come(kin.slice(kin.indexOf(row) + 1).filter((e) => !e.matches("nav, .seg")).flatMap((e) => (e.matches(".scroll") ? ([...e.children] as HTMLElement[]) : [e])).slice(0, 26), 0); });
}
