/** What F3 or Tab puts on the screen: the car from above, what its tyres and brakes are doing, and the state of every part. */
import { clamp, clamp01 } from "../../sim/math.ts";
import { tyreName } from "../../sim/pit.ts";
import { condition, type Condition, type Vehicle } from "../../sim/vehicle.ts";
import { REGION } from "../gfx/regions.ts";
import type { Plan, Sketch } from "../gfx/plan.ts";
import { el, move, svg, text } from "./dom.ts";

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

/** What happened to a part, as light on the picture of it. */ const TINT: Partial<Record<Tone, readonly [number, number, number]>> = { warm: [252, 245, 81], hot: [255, 74, 58] };
type Part = "front" | "rear" | "left" | "right" | "wingF" | "wingR";
/**
 * Puts the picture of the car together: natural where nothing is bent, and yellow or red where something is. A thin light edge runs round it, so that a dark car stands out from the panel.
 * `px`: red, green, blue and the part of every dot (see gfx/plan.ts).
 */
export function painted(w: number, h: number, px: Uint8Array, tones: readonly (Tone | null)[], out: Uint8ClampedArray): void {
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const at = px[i + 3]!; if (!at) { const near = (x > 0 && px[i - 1]) || (x < w - 1 && px[i + 7]) || (y > 0 && px[i + 3 - w * 4]) || (y < h - 1 && px[i + 3 + w * 4]); out[i] = out[i + 1] = out[i + 2] = 214; out[i + 3] = near ? 150 : 0; continue; }
    const T = TINT[tones[at] ?? "ok"], r = px[i]!, g = px[i + 1]!, b = px[i + 2]!; if (T) { const l = 0.34 + 0.0034 * (r * 0.3 + g * 0.6 + b * 0.1), k = 0.78; out[i] = r + (T[0] * l - r) * k; out[i + 1] = g + (T[1] * l - g) * k; out[i + 2] = b + (T[2] * l - b) * k; } else { out[i] = r; out[i + 1] = g; out[i + 2] = b; } out[i + 3] = 255;
  }
}
/** The car from above. The picture is the real car; wheels, brakes, engine and driver are drawn over it where they really are, in centimetres. */
class Picture {
  readonly root = el("div", { class: "cd-pic" }); private cv = el("canvas"); private S: Sketch; private plan: Plan | null = null; private busy = false; private bent = -1; private at = -1; private tones: (Tone | null)[] = new Array<Tone | null>(8).fill(null); private fresh = false;
  readonly tyres: SVGElement[]; readonly discs: SVGElement[]; readonly arms: SVGElement[]; readonly engine: SVGElement; private wheels: SVGElement[]; private gone: Record<"wingF" | "wingR", SVGElement>; private hub: { x: number; z: number }[];
  constructor(c: Vehicle, S: Sketch) {
    this.S = S; const K = c.spec, open = K.openWheel, cm = (x: number): number => Math.round(x * 1000) / 10, kart = K.series === "kart"; this.root.classList.toggle("open", open); this.root.style.setProperty("--shape", String(S.w / S.l)); this.hub = [0, 1, 2, 3].map((i) => ({ x: cm((i % 2 ? 1 : -1) * (i < 2 ? K.tf : K.tr)), z: cm(i < 2 ? -K.a : K.b) }));
    const box = (x: number, z: number, w: number, l: number, cls: string, rx = 2) => svg("rect", { x: x - w / 2, y: z - l / 2, width: w, height: l, rx, class: cls }), size = (i: number): [number, number] => [cm(i < 2 ? K.wf : K.wr), cm(2 * (i < 2 ? K.rf : K.rr))];
    this.tyres = this.hub.map((_, i) => box(0, 0, ...size(i), "cd-t", 4)); this.wheels = this.hub.map((h, i) => { const [w, l] = size(i), side = i % 2 ? 1 : -1; return svg("g", { transform: `translate(${h.x} ${h.z})` }, svg("g", { class: "cd-wheel" }, this.tyres[i]!, box(-w * 0.34, 0, w * 0.32, l, "cd-dark", 4), box(w * 0.34, 0, w * 0.32, l, "cd-dark", 4), box(-side * w * 0.05, -l * 0.1, w * 0.18, l * 0.5, "cd-shine", 3))); });
    this.discs = this.hub.map((h, i) => { const [w, l] = size(i), side = i % 2 ? 1 : -1; return box(h.x - side * (w / 2 + 4.5), h.z, 4.5, l * 0.5, "cd-d", 1.5); });
    this.arms = this.hub.map((h, i) => { const [w, l] = size(i), side = i % 2 ? 1 : -1, from = h.x - side * (w / 2 + 2), to = side * cm(open ? 0.16 : 0.42); return svg("path", { d: `M${from} ${h.z - l * 0.18}L${to} ${h.z - l * 0.05}M${from} ${h.z + l * 0.18}L${to} ${h.z + l * 0.05}`, class: "cd-a" }); });
    /* Two rows of cylinders, or the coils of a motor. */ const behind = open || K.a > K.b, ez = kart ? cm(K.b * 0.5) : behind ? cm(K.b * 0.52) : cm(-K.a * 0.78), ex = kart ? cm(K.tr * 0.62) : 0, ew = kart ? 20 : open ? 26 : 40, el2 = kart ? 24 : open ? 52 : 56; this.engine = svg("g", { class: "cd-e", transform: `translate(${ex} ${ez})` }, box(0, 0, ew, el2, "", 4), ...(kart ? [0] : [-1, 0, 1]).flatMap((k) => [-1, 1].map((q) => svg("circle", { cx: (q * ew) / 4, cy: (k * el2) / 3.4, r: ew / 7 }))));
    const wing = (z: number, l: number) => svg("rect", { x: cm(S.x0) + 8, y: z, width: cm(S.w) - 16, height: l, rx: 4, class: "cd-gone" }); this.gone = { wingF: wing(cm(S.z0) + 4, 42), wingR: wing(cm(S.z0 + S.l) - 42, 38) };
    const sx = cm(S.seat.x), sz = cm(S.seat.z), head = open || kart ? [...(kart ? [svg("path", { d: `M${sx - 24} ${sz - 6}Q${sx} ${sz - 20} ${sx + 24} ${sz - 6}L${sx + 20} ${sz + 12}Q${sx} ${sz + 19} ${sx - 20} ${sz + 12}Z`, class: "cd-suit", style: `fill:${S.suit}` }), svg("path", { d: `M${sx - 22} ${sz - 4}Q${sx - 24} ${sz - 26} ${cm(S.wheel.x) - 12} ${cm(S.wheel.z) + 2}M${sx + 22} ${sz - 4}Q${sx + 24} ${sz - 26} ${cm(S.wheel.x) + 12} ${cm(S.wheel.z) + 2}`, class: "cd-arm", style: `stroke:${S.suit}` })] : []), svg("ellipse", { cx: sx, cy: sz - 4, rx: 11.5, ry: 14, class: "cd-helm", style: `fill:${S.helmet[0]}` }), svg("path", { d: `M${sx - 3} ${sz - 17.5}h6v27h-6Z`, style: `fill:${S.helmet[1]}` }), svg("path", { d: `M${sx - 8} ${sz - 13}Q${sx} ${sz - 21} ${sx + 8} ${sz - 13}`, class: "cd-visor" })] : [];
    const over = svg("svg", { viewBox: `${cm(S.x0)} ${cm(S.z0)} ${cm(S.w)} ${cm(S.l)}`, "aria-hidden": "true" }, this.gone.wingF, this.gone.wingR, ...head, this.engine, ...this.arms, ...this.discs, ...this.wheels); this.root.append(this.cv, over as unknown as HTMLElement);
  }
  tone(p: Part, t: Tone): void { const i = REGION[p]; if (this.tones[i] !== t) { this.tones[i] = t; this.fresh = true; } }
  /** Brings the picture up to date. After a hit the car is looked at again, because it has a dent now. */
  update(c: Vehicle): void {
    const d = c.dmg, bent = d.front + d.rear + d.left + d.right + (d.wingF ? 9 : 0) + (d.wingR ? 9 : 0); this.gone.wingF.classList.toggle("on", d.wingF); this.gone.wingR.classList.toggle("on", d.wingR);
    if (!this.busy && Math.abs(bent - this.bent) > 0.02 && performance.now() - this.at > 900) { this.busy = true; this.at = performance.now(); this.bent = bent; this.S.shoot().then((p) => { this.plan = p; this.fresh = true; if (this.cv.width !== p.w) { this.cv.width = p.w; this.cv.height = p.h; } this.root.classList.add("there"); }).catch((e) => console.warn("car data", e)).finally(() => { this.busy = false; }); }
    if (this.fresh && this.plan) { this.fresh = false; const { w, h, px } = this.plan, x = this.cv.getContext("2d")!, I = x.createImageData(w, h); painted(w, h, px, this.tones, I.data); x.putImageData(I, 0, 0); }
    const turn = Math.round(c.steer * c.spec.steerMax * 57.3); this.wheels.forEach((g, i) => { const k = d.susp[i]!, deg = (i < 2 ? turn : 0) + (k > 0.15 ? Math.round(k * 14) * (i % 2 ? 1 : -1) : 0), q = g.firstElementChild as SVGElement; move(q as unknown as HTMLElement, `rotate(${deg}deg)`); g.classList.toggle("off", k >= 1); });
  }
  dispose(): void { this.S.dispose(); }
}
export class CarData {
  readonly root = el("section", { class: "h-data", "aria-label": "Car data" }); private pic; private wheels; private parts; private state = el("em"); private rubber = el("span");
  constructor(c: Vehicle, sketch: Sketch) {
    const S = c.spec, wings = S.series !== "kart", electric = S.special === "surge" || S.series === "zenith", pic = (this.pic = new Picture(c, sketch)); this.root.classList.toggle("open", S.openWheel);
    const line = (name: string) => { const b = el("b"), p = el("p", {}, el("span", {}, name), b); return { p, b }; }; this.wheels = WHEEL.map((n) => { const wear = line("Wear"), tyre = line("Tyre"), brake = line("Brake"); return { wear, tyre, brake, root: el("div", { class: "cd-w", role: "group", "aria-label": n }, wear.p, tyre.p, brake.p) }; });
    const part = (name: string) => { const b = el("b"), i = el("i"), p = el("p", {}, el("span", {}, name), b, i); return { p, b, i }; }, P = (this.parts = { front: part("Front"), rear: part("Rear"), left: part("Left side"), right: part("Right side"), wingF: part(S.openWheel ? "Front wing" : "Splitter"), wingR: part("Rear wing"), engine: part(electric ? "Motors" : "Engine"), susp: part("Suspension") }); P.wingF.p.hidden = P.wingR.p.hidden = !wings;
    this.root.append(el("header", {}, el("h3", {}, "Car data"), this.rubber, this.state), el("div", { class: "cd-car" }, this.wheels[0]!.root, this.wheels[2]!.root, pic.root, this.wheels[1]!.root, this.wheels[3]!.root), el("div", { class: "cd-parts" }, ...Object.values(P).map((x) => x.p)));
  }
  update(c: Vehicle, brakes: Brakes): void {
    const d = c.dmg, pic = this.pic, put = (e: HTMLElement | SVGElement, t: string) => { if (e.getAttribute("data-t") !== t) e.setAttribute("data-t", t); }, deg = (x: number) => `${Math.round(x)}°`; text(this.state, STATE[condition(c)]); text(this.rubber, `${tyreName(c.spec.id, c.tyre)} tyres`);
    this.wheels.forEach((w, i) => {
      const off = d.susp[i]! >= 1, worn = c.wear[i]!, col = off ? "#0b0c12" : wearColour(worn); text(w.wear.b, off ? "Off" : `${Math.round(worn * 100)} %`); if (w.wear.b.style.color !== col) w.wear.b.style.color = off ? "var(--red)" : col; if (pic.tyres[i]!.style.fill !== col) pic.tyres[i]!.style.fill = col;
      text(w.tyre.b, off ? "–" : deg(c.temp[i]!)); put(w.tyre.p, off ? "ok" : tyreTone(c.temp[i]!)); const t = brakes.t[i]!, b = brakeTone(c, t); text(w.brake.b, off ? "–" : deg(t)); put(w.brake.p, off ? "ok" : b); put(pic.discs[i]!, b); put(pic.arms[i]!, partTone(d.susp[i]!));
    });
    const show = (k: keyof typeof this.parts, x: number, gone = false) => { const q = this.parts[k], t = gone ? "hot" : partTone(x); text(q.b, gone ? "Lost" : `${Math.round((1 - clamp01(x)) * 100)} %`); put(q.p, t); const s = `scaleX(${gone ? 0 : (1 - clamp01(x)).toFixed(2)})`; if (q.i.style.transform !== s) q.i.style.transform = s; if (k === "engine") put(pic.engine, t); else if (k !== "susp") pic.tone(k, t); };
    show("front", d.front); show("rear", d.rear); show("left", d.left); show("right", d.right); show("engine", d.engine); show("susp", Math.max(...d.susp)); show("wingF", d.wingF ? 1 : 0, d.wingF); show("wingR", d.wingR ? 1 : 0, d.wingR); pic.update(c);
  }
  dispose(): void { this.pic.dispose(); }
}
