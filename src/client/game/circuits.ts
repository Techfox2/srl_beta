/** Every circuit in groups, for the menus: the league's own, race tracks, streets and speedways of the real world, and the player's. */
import { initiated } from "../slots.ts";
import { REAL_IDS } from "../../sim/real.data.ts";
import type { TimeOfDay, TrackSpec } from "../../sim/track.ts";
import { BUILT_IN } from "../../sim/tracks.data.ts";
import { save } from "../store.ts";
import { clear, el } from "../ui/dom.ts";

const WHERE: Record<string, string> = {
  francorchamps: "Belgium", monza: "Italy", suzuka: "Japan", silverstone: "England", zandvoort: "Netherlands", saopaulo: "Brazil", bathurst: "Australia", monterey: "California", spielberg: "Austria", imola: "Italy", nordschleife: "Germany",
  lemans: "France", nurburg: "Germany", hockenheim: "Germany", austin: "Texas", montreal: "Canada", melbourne: "Australia", mugello: "Italy", portimao: "Portugal", brandshatch: "England", kyalami: "South Africa", sebring: "Florida", watkins: "New York", elkhart: "Wisconsin", braselton: "Georgia", jeddah: "Saudi Arabia", abudhabi: "United Arab Emirates",
  baku: "Azerbaijan", lasvegas: "Nevada", longbeach: "California", nuremberg: "Germany", pau: "France",
  daytonaoval: "Florida", speedwayoval: "Indiana", daytona: "Florida", speedway: "Indiana", concord: "North Carolina", klettwitz: "Germany", loudon: "New Hampshire", monza10: "Italy",
};
/** The country or state a real circuit is in, unless its name says so. */
export const whereOf = (id: string): string | undefined => WHERE[id];
/** A name for narrow places. */
export const shortOf = (id: string): string => (id.startsWith("daytona") ? "Daytona" : id.startsWith("speedway") ? "Speedway" : specFor(id).name);
/** Speedways with a road section inside. */
const MIXED = new Set(["daytona", "speedway", "concord", "klettwitz", "loudon", "monza10"]);
type Group = "league" | "beyond" | "road" | "street" | "speedway" | "mine";
const GROUPS: readonly (readonly [Group, string, string])[] = [
  ["league", "League", "The league's own. They exist nowhere else."],
  ["beyond", "Beyond", "You won't find these on a map. Three of them aren't even on the Earth."],
  ["road", "Race tracks", "Real layouts and real hills, named after the place."],
  ["street", "Streets", "Real streets, with what stands beside them. The walls are close."],
  ["speedway", "Speedways", "Steep banks. Most of them send you through the infield in between."],
  ["mine", "Yours", "What you built, and what others gave you a code for."],
];
export const allTracks = (): TrackSpec[] => [...BUILT_IN, ...save.tracks];
export const specFor = (id: string): TrackSpec => allTracks().find((t) => t.id === id) ?? BUILT_IN[0]!;
const groupOf = (t: TrackSpec): Group => (save.tracks.some((x) => x.id === t.id) ? "mine" : t.theme.realm ? "beyond" : !REAL_IDS.has(t.id) ? "league" : t.kind === "oval" || MIXED.has(t.id) ? "speedway" : t.kind === "street" ? "street" : "road");
/** Once round, metres, straight from corner to corner: close enough for a label. */
const around = (t: TrackSpec): number => t.nodes.reduce((s, n, i) => { const m = t.nodes[(i + 1) % t.nodes.length]!; return s + Math.hypot(m.x - n.x, m.z - n.z); }, 0);
const KIND = { oval: "Oval", street: "Street", road: "Road", kart: "Kart" } as const;
/** What stands below the name: where it is, and how long. */
export const where = (t: TrackSpec): string => `${WHERE[t.id] ?? (save.tracks.some((x) => x.id === t.id) ? `By ${t.author || "you"}` : KIND[t.kind])}, ${(around(t) / 1000).toFixed(1)} km`;

/** A flat map of a circuit, for buttons and boards. */
export function mapSvg(t: TrackSpec): SVGSVGElement {
  // The long circuits have hundreds of corners; on a map the size of a stamp a tenth of a millimetre is enough.
  const all = t.nodes, xs = all.map((n) => n.x), zs = all.map((n) => n.z), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0) || 1, k = 88 / w, ox = 50 - ((Math.max(...xs) + x0) / 2 - x0) * k, oz = 50 - ((Math.max(...zs) + z0) / 2 - z0) * k;
  const P: [number, number][] = []; for (const n of all) { const p: [number, number] = [(n.x - x0) * k + ox, (n.z - z0) * k + oz], q = P.at(-1); if (all.length < 60 || !q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.7) P.push(p); }
  const n = P.length; let d = `M${P[0]![0].toFixed(1)},${P[0]![1].toFixed(1)}`; for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n]!, b = P[i]!, c = P[(i + 1) % n]!, e = P[(i + 2) % n]!; d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)},${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)},${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}`; }
  const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"); s.setAttribute("viewBox", "0 0 100 100"); s.setAttribute("aria-hidden", "true"); s.classList.add("map"); const p = document.createElementNS(ns, "path"); p.setAttribute("d", `${d}Z`); s.append(p); const g = document.createElementNS(ns, "circle"); g.setAttribute("cx", String(P[0]![0])); g.setAttribute("cy", String(P[0]![1])); g.setAttribute("r", "3.2"); s.append(g); return s;
}

/** The circuits as tabs of maps. `turn` goes to the next or the previous tab, for the shoulder buttons. */
export function circuits(now: string | null, go: (t: TrackSpec) => void, skip: readonly Group[] = []): { root: HTMLElement; turn(by: number): void } {
  const list = allTracks(), shown = GROUPS.filter(([g]) => !skip.includes(g) && (g !== "beyond" || initiated()) && list.some((t) => groupOf(t) === g)), tabs = el("div", { class: "tabs", role: "tablist" }), hint = el("p", { class: "dim" }), grid = el("div", { class: "tracks" }), map = el("small", { class: "dim" }, "Map data © OpenStreetMap contributors. More under Settings, Credits."); let at: Group = now ? groupOf(specFor(now)) : shown[0]![0], picked = now;
  const paint = (g: Group): void => {
    at = g; for (const b of tabs.children) b.setAttribute("aria-selected", String((b as HTMLElement).dataset.v === g)); hint.textContent = GROUPS.find((x) => x[0] === g)![2]; clear(grid);
    for (const t of list) { if (groupOf(t) !== g) continue; const b = el("button", { type: "button", "aria-pressed": String(t.id === picked) }, mapSvg(t), el("b", {}, t.name), el("small", {}, where(t))); b.addEventListener("click", () => { if (now !== null) { picked = t.id; for (const x of grid.children) x.setAttribute("aria-pressed", String(x === b)); } go(t); }); grid.append(b); }
    map.hidden = g === "league" || g === "beyond" || g === "mine";
  };
  const root = el("div", { class: "circuits" }, tabs, hint, grid, map);
  /** Turns the page. On a small screen the maps lie below the edge, and whoever turns the page wants to see them. */
  const open = (g: Group): void => { paint(g); const pane = root.closest(".scroll"), first = grid.firstElementChild; if (!pane || !first) return; const p = pane.getBoundingClientRect(); if (first.getBoundingClientRect().bottom > p.bottom) pane.scrollBy({ top: root.getBoundingClientRect().top - p.top, behavior: "smooth" }); };
  for (const [g, n] of shown) tabs.append(el("button", { type: "button", role: "tab", "data-v": g, onclick: () => open(g) }, n)); if (!shown.some(([g]) => g === at)) at = shown[0]![0]; paint(at);
  return { root, turn: (by) => { const i = shown.findIndex(([g]) => g === at); open(shown[(i + by + shown.length) % shown.length]![0]); } };
}

/** What the player asks for: the circuit's own light, another hour, or rain. */
export type Sky = "" | TimeOfDay;
export const SKIES: readonly (readonly [Sky, string])[] = [["", "Its own"], ["dawn", "Dawn"], ["day", "Day"], ["dusk", "Dusk"], ["night", "Night"], ["rain", "Rain"]];
/** Rain is a wet track as well; everything else is only light. */
export function under(sky: Sky, t: TrackSpec): { wet: boolean; time?: TimeOfDay } { const wet = (sky || t.theme.time) === "rain"; return sky && !wet ? { wet, time: sky } : { wet }; }
