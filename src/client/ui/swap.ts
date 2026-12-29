/**
 * Who overtakes changes places on the board before your eyes. The rows belong to the places and only what is written in them changes, so every car's new row starts from where its old one was and glides home. The one who has
 * gained goes over the other and lights up, the one who has lost goes underneath. Nothing of it stays behind: without the animation everything is where it belongs.
 */
import { save } from "../store.ts";
export interface Row { li: HTMLElement; /** Who is in it, or -1. */ car: number }
/** How the rows change: from which offset each car comes, and whether it has gained or lost a place. Rows that only follow the others down or up have done neither. */
export interface Glide { row: number; dx: number; dy: number; way: -1 | 0 | 1 }
export interface Spot { x: number; y: number; place: number }
/** `now`: where each car stands after the change, by row. A car that comes from outside the picture has no spot before. `h`: the height of a row. */
export function glides(was: ReadonlyMap<number, Spot>, now: readonly (Spot & { car: number; row: number })[], h: number): Glide[] {
  const out: Glide[] = []; for (const n of now) { const o = was.get(n.car), way = o ? Math.sign(o.place - n.place) : 0, /* From outside it comes in from the nearer end. */ dy = o ? o.y - n.y : n.row ? h : -h, dx = o ? o.x - n.x : 0; if (!o || Math.abs(dy) > 0.5 || Math.abs(dx) > 0.5) out.push({ row: n.row, dx, dy, way: way as -1 | 0 | 1 }); } return out;
}
const running = new WeakMap<HTMLElement, Animation[]>(), GAIN = "46, 230, 160", LOSS = "255, 90, 77";
const spots = (rows: readonly Row[]): (Spot & { car: number; row: number })[] => rows.flatMap((r, i) => { if (r.car < 0 || r.li.hidden) return []; const b = r.li.getBoundingClientRect(); return b.height ? [{ car: r.car, row: i, x: b.left, y: b.top, place: i }] : []; });
/** `write` puts the new names into the rows. Call this only when somebody has changed places: it asks the page where everything is. */
export function trade(rows: readonly Row[], write: () => void): void {
  const before = spots(rows), was = new Map(before.map((s) => [s.car, s])); for (const r of rows) for (const a of running.get(r.li) ?? []) a.cancel(); write(); const li0 = rows.find((r) => !r.li.hidden)?.li; if (!li0?.animate || !before.length) return;
  const calm = save.settings.calm; for (const g of glides(was, spots(rows), li0.offsetHeight)) {
    const li = rows[g.row]!.li, up = g.way > 0, tint = up ? GAIN : LOSS, L: Animation[] = [], ms = Math.min(1000, 620 + Math.abs(g.dy) * 2);
    if (!calm) L.push(li.animate([{ transform: `translate(${g.dx}px, ${g.dy}px)` }, ...(up ? [{ transform: `translate(${g.dx * 0.5 + li0.offsetWidth * 0.07}px, ${g.dy * 0.5}px) scale(1.06)`, offset: 0.45 }] : []), { transform: "none" }], { duration: ms, easing: "cubic-bezier(0.3, 0, 0.15, 1)" }));
    /* Over or under the others while it moves. */ L.push(li.animate([{ zIndex: up ? 3 : g.way < 0 ? 1 : 2, position: "relative" }, { zIndex: up ? 3 : g.way < 0 ? 1 : 2, position: "relative" }], { duration: ms }));
    if (g.way) L.push(li.animate([{ boxShadow: `inset 0 0 0 9em rgba(${tint}, ${up ? 0.94 : 0.4}), 0 0.2em 0.9em rgba(${tint}, ${up ? 0.35 : 0})` }, { boxShadow: `inset 0 0 0 9em rgba(${tint}, ${up ? 0.7 : 0.28}), 0 0.2em 0.9em rgba(${tint}, 0)`, offset: 0.5 }, { boxShadow: `inset 0 0 0 9em rgba(${tint}, 0), 0 0 0 rgba(${tint}, 0)` }], { duration: calm ? 900 : ms + 700, easing: "ease-out" }));
    running.set(li, L);
  }
}
