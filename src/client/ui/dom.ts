/** Small helpers for building the interface without a framework. */
type Child = Node | string | null | undefined | false;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; if (k === "class") e.className = String(v); else if (k === "style" && typeof v === "object") { for (const [a, b] of Object.entries(v as Record<string, string>)) e.style.setProperty(a, b); } else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v as EventListener); else if (k in e && typeof v !== "string") (e as unknown as Record<string, unknown>)[k] = v; else e.setAttribute(k, String(v)); }
  for (const c of kids) if (c) e.append(c); return e;
}
export const clear = (e: Element): void => { while (e.firstChild) e.firstChild.remove(); };
/** Writes text only when it changed: the HUD runs every frame. */
export const text = (e: HTMLElement, s: string): void => { if (e.textContent !== s) e.textContent = s; };
/** The same for classes, and for what moves: asking the page is slower than remembering. */
export const cls = (e: HTMLElement, s: string): void => { if (e.className !== s) e.className = s; };
const moved = new WeakMap<HTMLElement, string>();
export const move = (e: HTMLElement, s: string): void => { if (moved.get(e) !== s) { moved.set(e, s); e.style.transform = s; } };
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const time = (s: number, dp = 3): string => { if (!Number.isFinite(s) || s <= 0) return "–:––.–––".slice(0, 5 + dp); s = dp ? Number(s.toFixed(dp)) : Math.ceil(s); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(dp).padStart(dp ? 3 + dp : 2, "0")}`; };
export const signed = (s: number, dp = 3): string => (s < 0 ? "−" : "+") + Math.abs(s).toFixed(dp);
export const ordinal = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
/** A piece of a drawing. */
export const svg = (tag: string, at: Record<string, string | number>, ...kids: SVGElement[]): SVGElement => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); e.append(...kids); return e; };
