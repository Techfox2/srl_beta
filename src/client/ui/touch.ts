/** What two thumbs can reach while racing: steering on one side, pedals on the other. The special power and the look back belong to the thumb that is not on the gas. Pause and the camera are at the top, everything else appears when it is needed. */
import { win } from "../device.ts";
import { clamp } from "../../sim/math.ts";
import { ROAD, tyreName, type PitStatus } from "../../sim/pit.ts";
import type { Stranded } from "../../sim/race.ts";
import type { Special } from "../../sim/special.ts";
import type { Vehicle } from "../../sim/vehicle.ts";
import { finger } from "../input.ts";
import { save, type Action } from "../store.ts";
import { tilt } from "../tilt.ts";
import { el, move, text } from "./dom.ts";
import { Latch, press, slide } from "./thumb.ts";

interface Finger { k: "steer" | "pedal" | "key"; x: number; y: number; x0: number; y0: number; a?: Action; el?: HTMLElement }
const ICON = { pause: "M8 5v14M16 5v14", rescue: "M12 20V9M6.5 14 12 8.5l5.5 5.5M5 4h14", /* A mirror with what is behind you in it. */ look: "M12 4.2V7M3.6 7h16.8a1.7 1.7 0 0 1 1.7 1.9l-.7 5.6a1.9 1.9 0 0 1-1.9 1.7h-15a1.9 1.9 0 0 1-1.9-1.7l-.7-5.6A1.7 1.7 0 0 1 3.6 7ZM8.8 10.2 12 13l3.2-2.8", camera: "M3 7.5h11.5v9H3ZM14.5 11 21 7.5v9L14.5 13" };
function icon(d: string): SVGSVGElement { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s as SVGSVGElement; }

export class Touch {
  readonly root = el("div", { class: "touch" }); private fingers = new Map<number, Finger>(); private made = ""; private stuck = 0; private board: () => void; private data: () => void; private used = 0; private readonly latch = new Latch(); private power: Special;
  private pad = el("div", { class: "t-pad" }); private dot = el("i"); private arrows = [el("div", { class: "t-arrow l" }), el("div", { class: "t-arrow r" })]; private hint = el("p", { class: "t-hint" });
  private gas = el("div", { class: "t-ped g" }); private brake = el("div", { class: "t-ped b" }); private gasF = el("i"); private brakeF = el("i"); private pit: HTMLButtonElement; private rescue: HTMLButtonElement; private gears: HTMLElement; private pits: boolean;

  constructor(special: HTMLElement, power: Special, pits: boolean, board: () => void, data: () => void) {
    this.board = board; this.data = data; this.power = power; this.pits = pits; special.dataset.a = "boost"; const key = (a: Action, name: string, ...kids: (Node | string)[]) => el("button", { type: "button", tabindex: "-1", "data-a": a, "aria-label": name }, ...kids) as HTMLButtonElement;
    this.pit = key("pit", "Pit stop", "Pit stop"); this.pit.className = "t-pit"; this.pit.hidden = true; this.rescue = key("rescue", "Back on track", icon(ICON.rescue), "Back on track"); this.rescue.className = "t-rescue"; this.rescue.hidden = true;
    this.pad.append(this.dot); this.gas.append(this.gasF, el("span", {}, "Gas")); this.brake.append(this.brakeF, el("span", {}, "Brake")); this.gears = el("div", { class: "t-gears" }, key("down", "Gear down", "−"), key("up", "Gear up", "+"));
    this.root.append(this.pad, ...this.arrows, this.brake, this.gas, this.hint, this.gears, el("div", { class: "t-side" }, key("look", "Look back, for as long as you hold it", icon(ICON.look), el("span", {}, "Behind")), special), this.rescue, el("button", { type: "button", tabindex: "-1", class: "t-who", "aria-label": "Show everybody and the map" }), el("button", { type: "button", tabindex: "-1", class: "t-car", "aria-label": "Show tyres, brakes and damage" }), el("div", { class: "t-tools" }, this.pit, key("camera", "Next camera", icon(ICON.camera), el("span", {}, "Camera")), key("pause", "Pause", icon(ICON.pause))));
    // Without this, Safari zooms, selects text, or swipes back out of the race from the edge.
    this.root.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false }); this.root.addEventListener("contextmenu", (e) => e.preventDefault());
    this.root.addEventListener("pointerdown", (e) => this.down(e)); this.root.addEventListener("pointermove", (e) => { const f = this.fingers.get(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; this.apply(); } });
    const up = (e: PointerEvent) => { const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId); if (f.a === "boost") { this.latch.up(performance.now(), this.power.kind); this.hold(); } else if (f.a) { finger.on.delete(f.a); f.el?.classList.remove("on"); } this.apply(); }; this.root.addEventListener("pointerup", up); this.root.addEventListener("pointercancel", up); this.layout();
  }
  /** The special power is on, under a finger or by itself. */ get special(): boolean { return this.latch.on; }
  private hold(): void { if (this.latch.on) finger.on.add("boost"); else finger.on.delete("boost"); }
  private layout(): void {
    const S = save.settings, tilted = S.touch === "tilt" && tilt.live, k = `${S.touch}${tilted}${S.autoGas}${S.lefty}${S.auto}`; if (k === this.made) return; this.made = k;
    this.root.className = `touch ${tilted ? "tilted" : S.touch === "arrows" ? "arrows" : "sliding"} ${S.autoGas ? "auto" : ""} ${S.lefty ? "lefty" : ""} ${this.used >= 9 ? "known" : ""}`; this.gears.hidden = S.auto; text(this.hint, tilted ? "Turn the phone to steer" : S.touch === "arrows" ? "" : "Slide to steer"); this.free();
  }
  /** Lets go of everything. */
  free(): void { this.fingers.clear(); this.latch.clear(); finger.on.clear(); finger.tap.clear(); for (const b of this.root.querySelectorAll(".on")) b.classList.remove("on"); this.apply(); }
  private down(e: PointerEvent): void {
    e.preventDefault(); const f: Finger = { k: "key", x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }, on = e.target as HTMLElement, b = on.closest<HTMLElement>("[data-a]"); if (on.closest(".t-who")) { this.board(); return; } if (on.closest(".t-car")) { this.data(); return; }
    if (b) { f.a = b.dataset.a as Action; f.el = b; finger.tap.add(f.a); if (f.a === "boost") { this.latch.down(performance.now()); this.hold(); } else { finger.on.add(f.a); b.classList.add("on"); } }
    else { const S = save.settings, right = f.x > win.w / 2; f.k = this.root.classList.contains("tilted") || right !== S.lefty ? "pedal" : "steer"; if (f.k === "steer") this.hint.classList.add("gone"); }
    this.fingers.set(e.pointerId, f); try { this.root.setPointerCapture(e.pointerId); } catch { /* a synthetic event has nothing to capture */ } this.apply();
  }
  private apply(): void {
    const S = save.settings, reach = clamp(win.w * 0.085, 58, 96) * S.reach, box = (q: HTMLElement) => q.getBoundingClientRect(); let steer = 0, gas = 0, brake = 0, hold: Finger | null = null;
    for (const f of this.fingers.values()) {
      if (f.k === "steer") { hold = f; if (S.touch === "arrows") { const m = (box(this.arrows[0]!).right + box(this.arrows[1]!).left) / 2; steer = f.x < m ? -1 : 1; } else steer = slide(f, reach); }
      if (f.k !== "pedal") continue; const B = box(this.brake), G = box(this.gas), far = (q: DOMRect): number => Math.abs(f.x - (q.left + q.right) / 2);
      if (S.autoGas || far(B) < far(G)) brake = Math.max(brake, press(f.y, B.top, B.bottom)); else gas = Math.max(gas, press(f.y, G.top, G.bottom));
    }
    finger.steer = steer; finger.brake = brake; finger.throttle = S.autoGas ? (brake > 0 ? 0 : 1) : gas;
    if (S.touch === "arrows") this.arrows.forEach((a, i) => a.classList.toggle("on", steer === (i ? 1 : -1)));
    else { this.pad.classList.toggle("on", !!hold); if (hold) { this.pad.style.left = `${hold.x0}px`; this.pad.style.top = `${hold.y0}px`; this.dot.style.transform = `translateX(${clamp(hold.x - hold.x0, -reach, reach)}px)`; this.pad.style.setProperty("--reach", `${reach}px`); } else { this.pad.style.left = this.pad.style.top = ""; /* under a turned phone the dot moves by itself */ if (!this.root.classList.contains("tilted")) this.dot.style.transform = ""; } }
  }
  update(dt: number, v: Vehicle, on: { running: boolean; lost: Stranded | null; order: number; pit: PitStatus; /** There is a reason to think about the pits. */ need: boolean; /** The world stands still. Then no car answers, and the pedals show what the thumbs do. */ still?: boolean; /** Somebody else drives. */ theirs?: boolean }): void {
    this.layout(); this.latch.step(this.power, v.brake); this.hold(); move(this.gasF, `scaleY(${(on.still ? finger.throttle : v.throttle).toFixed(2)})`); move(this.brakeF, `scaleY(${(on.still ? finger.brake : v.brake).toFixed(2)})`); /* After a few corners nobody needs to read which pedal is which. */ if (this.used < 9 && !on.still && !on.theirs && v.speed > 8 && (this.used += dt) >= 9) this.root.classList.add("known");
    if (this.root.classList.contains("tilted")) { const x = tilt.steer(save.settings.reach); move(this.dot, `translateX(${(x * 46).toFixed(1)}px)`); /* Turning it further does nothing more. */ this.pad.classList.toggle("full", Math.abs(x) > 0.985); if (Math.abs(x) > 0.5) this.hint.classList.add("gone"); }
    // Stuck, off the road for a while, facing the wrong way, or wrecked: then the way out is one tap, in the middle of the screen.
    this.stuck = on.running && on.lost ? this.stuck + dt : 0; const out = this.stuck < (on.lost === "stuck" ? 0.01 : 1.6), box = !this.pits || !on.need; if (this.rescue.hidden !== out) this.rescue.hidden = out; if (this.pit.hidden !== box) this.pit.hidden = box;
    if (!box) { text(this.pit, on.order ? tyreName(v.spec.id, on.order - 1) : on.pit.at === ROAD ? "Pit stop" : "In the pits"); this.pit.classList.toggle("set", on.order > 0); }
  }
}
