/** What F3 or Tab puts on the screen: the car from above, what its tyres and brakes are doing, and the state of every part. */
import { clamp, clamp01 } from "../../sim/math.ts";
import { tyreName } from "../../sim/pit.ts";
import { condition, type Condition, type Vehicle } from "../../sim/vehicle.ts";
import { el, svg, text } from "./dom.ts";

/** Discs of carbon, which want to be hot. All the others are steel. */
const CARBON = new Set(["formula", "proto", "zenith", "shadow"]);
/** Air, °C. */
const AIR = 28;
/** How hot the brakes are. The cars don't feel it. It is worked out from what their brakes do, for the display and nothing else. Order FL FR RL RR, °C. */
export class Brakes {
  readonly t = [90, 90, 90, 90]; private at = NaN;
  /** `now` is the time of the race, so nothing cools behind the pause menu. */
  step(c: Vehicle, now: number): void {
    let dt = now - this.at; this.at = now; if (!(dt > 0) || dt > 2) return; const S = c.spec, v = Math.abs(c.vx), hard = CARBON.has(S.series), /* What the brakes take out of the car, W: the air does its share, and an electric car wins half of it back. */ power = c.brake > 0.03 ? S.mass * v * clamp(-c.ax - (0.6 * S.cdA * v * v) / S.mass, 0, 60) * (S.special === "surge" ? 0.5 : 0.92) : 0, /* J for every degree. */ holds = S.mass * (S.series === "zenith" ? 1.45 : hard ? 1.05 : 1.75);
    for (; dt > 0; dt -= 0.05) for (let i = 0; i < 4; i++) {
      const h = Math.min(dt, 0.05), share = (i < 2 ? S.bias : 1 - S.bias) / 2, T = this.t[i]!, /* A wheel that stands still heats its tyre instead. */ on = Math.min(power * share, c.brake * S.brake * share * Math.abs(c.om[i]!));
      this.t[i] = Math.max(AIR, T + h * (on / holds - (T - AIR) * (0.012 + 0.00075 * v) - 2e-11 * (T + 273) ** 4));
    }
  }
}

const RUBBER: [number, number, number, number][] = [[0, 92, 194, 176], [0.35, 252, 245, 81], [0.7, 255, 90, 77]];
/** The colour of a tyre says how far it is worn: fresh is green, then yellow, and red is due for the crew. */
export function wearColour(w: number): string { const i = w < RUBBER[1]![0] ? 0 : 1, a = RUBBER[i]!, b = RUBBER[i + 1]!, k = clamp01((w - a[0]) / (b[0] - a[0])), m = (n: 1 | 2 | 3) => Math.round(a[n] + (b[n] - a[n]) * k); return `rgb(${m(1)}, ${m(2)}, ${m(3)})`; }
type Tone = "cold" | "ok" | "warm" | "hot";
const tone = (x: number, cold: number, warm: number, hot: number): Tone => (x < cold ? "cold" : x < warm ? "ok" : x < hot ? "warm" : "hot");
export const tyreTone = (t: number): Tone => tone(t, 70, 112, 128), partTone = (d: number): Tone => tone(d, -1, 0.06, 0.4), brakeTone = (c: Vehicle, t: number): Tone => (CARBON.has(c.spec.series) ? tone(t, 250, 950, 1100) : tone(t, 150, 550, 680));
const STATE: Record<Condition, string> = { fine: "Nothing bent", scratched: "Scratched", bent: "Bent", bad: "Badly bent", wheel: "A wheel is off", dead: "Wrecked" }, WHEEL = ["Front left", "Front right", "Rear left", "Rear right"];

/** The car from above, piece by piece, 100 wide and 200 long. */
function drawing(open: boolean, wings: boolean, behind: boolean) {
  const p = (d: string, cls = "cd-b") => svg("path", { d, class: cls }), flip = (d: string) => svg("g", { transform: "translate(100 0) scale(-1 1)" }, p(d)), eng = behind ? 132 : 32;
  const part = open
    ? { front: p("M46 16h8l5 58H41Z"), left: p("M41 78 29 94v32l10 14h2Z"), right: flip("M41 78 29 94v32l10 14h2Z"), rear: p("M41 146h18l-4 34H45Z"), wingF: p("M17 6h66v11l-29-3h-8l-29 3Z"), wingR: p("M27 183h46v10H27Z"), engine: svg("rect", { x: 44, y: 120, width: 12, height: 20, rx: 2, class: "cd-b" }) }
    : { front: p("M50 10c17 0 24 8 24 26l-3 24H29l-3-24c0-18 7-26 24-26Z"), left: p("M26 44l5 22v68l-5 18c-4-30-4-78 0-108Z"), right: flip("M26 44l5 22v68l-5 18c-4-30-4-78 0-108Z"), rear: p("M31 140h38l5 16-2 26H28l-2-26Z"), wingF: p("M22 14C32 2 68 2 78 14l-3 5C66 8 34 8 25 19Z"), wingR: p("M20 186h60v8H20Z"), engine: svg("rect", { x: 41, y: eng, width: 18, height: 20, rx: 2, class: "cd-b" }) };
  if (!wings) { part.wingF.remove(); part.wingR.remove(); } const x = open ? [7, 79] : [12, 76], y = open ? [36, 136] : [33, 137], w = open ? 14 : 12, at = [0, 1, 2, 3].map((i) => [x[i % 2]!, y[i >> 1]!] as const);
  const arms = at.map(([a, b], i) => { const inner = i % 2 ? a : a + w, to = open ? (i % 2 ? 57 : 43) : i % 2 ? 66 : 34; return svg("path", { d: `M${inner} ${b + 9}L${to} ${b + 13}M${inner} ${b + 21}L${to} ${b + 17}`, class: "cd-a" }); }), tyres = at.map(([a, b]) => svg("rect", { x: a, y: b, width: w, height: 30, rx: 3, class: "cd-t" })), discs = at.map(([a, b], i) => svg("rect", { x: i % 2 ? a - 5 : a + w + 2, y: b + 8, width: 3, height: 14, rx: 1, class: "cd-d" }));
  const cabin = p(open ? "M44 84h12l3 22-4 10H45l-4-10Z" : "M33 70h34l-3 62H36Z", "cd-c"); return { part, arms, tyres, discs, root: svg("svg", { viewBox: "0 0 100 200", "aria-hidden": "true" }, ...arms, part.front, part.left, part.right, part.rear, cabin, part.engine, ...(wings ? [part.wingF, part.wingR] : []), ...discs, ...tyres) };
}
export class CarData {
  readonly root = el("section", { class: "h-data", "aria-label": "Car data" }); private pic; private wheels; private parts; private state = el("em"); private rubber = el("span");
  constructor(c: Vehicle) {
    const S = c.spec, wings = S.series !== "kart", electric = S.special === "surge" || S.series === "zenith", pic = (this.pic = drawing(S.openWheel, wings, S.a > S.b || S.openWheel)); this.root.classList.toggle("open", S.openWheel);
    const line = (name: string) => { const b = el("b"), p = el("p", {}, el("span", {}, name), b); return { p, b }; }; this.wheels = WHEEL.map((n) => { const wear = line("Wear"), tyre = line("Tyre"), brake = line("Brake"); return { wear, tyre, brake, root: el("div", { class: "cd-w", role: "group", "aria-label": n }, wear.p, tyre.p, brake.p) }; });
    const part = (name: string) => { const b = el("b"), i = el("i"), p = el("p", {}, el("span", {}, name), b, i); return { p, b, i }; }, P = (this.parts = { front: part("Front"), rear: part("Rear"), left: part("Left side"), right: part("Right side"), wingF: part(S.openWheel ? "Front wing" : "Splitter"), wingR: part("Rear wing"), engine: part(electric ? "Motors" : "Engine"), susp: part("Suspension") }); P.wingF.p.hidden = P.wingR.p.hidden = !wings;
    this.root.append(el("header", {}, el("h3", {}, "Car data"), this.rubber, this.state), el("div", { class: "cd-car" }, this.wheels[0]!.root, this.wheels[2]!.root, pic.root as unknown as HTMLElement, this.wheels[1]!.root, this.wheels[3]!.root), el("div", { class: "cd-parts" }, ...Object.values(P).map((x) => x.p)));
  }
  update(c: Vehicle, brakes: Brakes): void {
    const d = c.dmg, pic = this.pic, put = (e: HTMLElement | SVGElement, t: string) => { if (e.getAttribute("data-t") !== t) e.setAttribute("data-t", t); }, deg = (x: number) => `${Math.round(x)}°`; text(this.state, STATE[condition(c)]); text(this.rubber, `${tyreName(c.spec.id, c.tyre)} tyres`);
    this.wheels.forEach((w, i) => {
      const off = d.susp[i]! >= 1, worn = c.wear[i]!, col = off ? "#0b0c12" : wearColour(worn); text(w.wear.b, off ? "Off" : `${Math.round(worn * 100)} %`); if (w.wear.b.style.color !== col) w.wear.b.style.color = off ? "var(--red)" : col; if (pic.tyres[i]!.style.fill !== col) pic.tyres[i]!.style.fill = col;
      text(w.tyre.b, off ? "–" : deg(c.temp[i]!)); put(w.tyre.p, off ? "ok" : tyreTone(c.temp[i]!)); const t = brakes.t[i]!, b = brakeTone(c, t); text(w.brake.b, off ? "–" : deg(t)); put(w.brake.p, off ? "ok" : b); put(pic.discs[i]!, b); put(pic.arms[i]!, partTone(d.susp[i]!));
    });
    const show = (k: keyof typeof this.parts, x: number, gone = false) => { const q = this.parts[k], t = gone ? "hot" : partTone(x); text(q.b, gone ? "Lost" : `${Math.round((1 - clamp01(x)) * 100)} %`); put(q.p, t); const s = `scaleX(${gone ? 0 : (1 - clamp01(x)).toFixed(2)})`; if (q.i.style.transform !== s) q.i.style.transform = s; if (k !== "susp") put(pic.part[k], t); };
    show("front", d.front); show("rear", d.rear); show("left", d.left); show("right", d.right); show("engine", d.engine); show("susp", Math.max(...d.susp)); show("wingF", d.wingF ? 1 : 0, d.wingF); show("wingR", d.wingR ? 1 : 0, d.wingR);
  }
}
