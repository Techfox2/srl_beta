/** Small pieces of the kart track that the film before it needs too. */
import { el } from "./dom.ts";
import { layer, type Layer } from "./kit.ts";

type Kid = Node | string;
/** Somebody stands in front of you and waits for an answer. The question and the answers are on the left, the person stays in sight. */
export const panel = (kind: string, ...kids: Kid[]): Layer => layer(`k-choose ${kind}`, el("div", { class: "k-panel" }, ...kids));
/** What to press, side by side. */
export const keyBox = (...keys: Kid[]): HTMLElement => el("div", { class: "k-keys" }, ...keys);
/** The things to choose from, in a row, */
export const holds = (...kids: Kid[]): HTMLElement => el("div", { class: "k-hold" }, ...kids);
/** and one of them: a drawing, a name, and a few words below it. */
export function way(id: string, name: string, icon: string, f: () => void, words = ""): { b: HTMLButtonElement; small: HTMLElement } { const small = el("small", {}, words), b = el("button", { type: "button", class: "k-way", "data-id": id, onclick: f }, art(icon), el("b", {}, name), small) as HTMLButtonElement; return { b, small }; }
/** Line drawings for the things people hold. */
function art(k: string): SVGSVGElement {
  const D: Record<string, string> = { keys: "M6 26h52v26H6Z M12 32h6v6h-6Z M22 32h6v6h-6Z M32 32h6v6h-6Z M42 32h10v6H42Z M16 43h32", pad: "M20 20c6-3 18-3 24 0 9 1 14 16 14 24 0 6-7 7-11 2l-4-6H21l-4 6c-4 5-11 4-11-2 0-8 5-23 14-24Z M18 27v8 M14 31h8 M43 28h.1 M48 32h.1 M43 36h.1 M38 32h.1", wheel: "M32 8a24 24 0 1 0 .1 0Z M32 26a6 6 0 1 0 .1 0Z M8 32h18 M38 32h18 M32 38v18", touch: "M20 6h24v52H20Z M29 52h6 M27 34c0-6 5-6 5 0v8", slide: "M10 40h44 M16 34l-6 6 6 6 M48 34l6 6-6 6 M32 30a5 5 0 1 0 .1 0Z", tilt: "M14 22l34-8 6 26-34 8Z M8 52c6 4 12 5 18 4", arrows: "M8 20h20v24H8Z M36 20h20v24H36Z M21 26l-6 6 6 6 M43 26l6 6-6 6" };
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 64 64"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", D[k]!); s.append(p); return s as SVGSVGElement;
}
