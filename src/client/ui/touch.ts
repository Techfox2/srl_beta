/** What two thumbs can reach while racing: steering on one side, pedals and the special power on the other, and one button to stop it all. Everything else appears when it is needed. */
import { win } from "../device.ts";
import { clamp } from "../../sim/math.ts";
import { ROAD, tyreName, type PitStatus } from "../../sim/pit.ts";
import type { Vehicle } from "../../sim/vehicle.ts";
import { finger } from "../input.ts";
import { save, type Action } from "../store.ts";
import { tilt } from "../tilt.ts";
import { el, move, text } from "./dom.ts";
import { press, slide } from "./thumb.ts";

interface Finger { k: "steer" | "pedal" | "key" | "sky"; wait?: number; x: number; y: number; x0: number; y0: number; a?: Action; el?: HTMLElement }
const ICON = { pause: "M8 5v14M16 5v14", rescue: "M12 20V9M6.5 14 12 8.5l5.5 5.5M5 4h14" };
function icon(d: string): SVGSVGElement { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s as SVGSVGElement; }

export class Touch {
  readonly root = el("div", { class: "touch" }); private fingers = new Map<number, Finger>(); private made = ""; private stuck = 0; /** When the gas was let go, and how much of it there was. */ private let = { at: -1e9, gas: 0 }; private carry = 0; private board: () => void; private tapped = 0; private used = 0;
  private pad = el("div", { class: "t-pad" }); private dot = el("i"); private arrows = [el("div", { class: "t-arrow l" }), el("div", { class: "t-arrow r" })]; private hint = el("p", { class: "t-hint" });
  private gas = el("div", { class: "t-ped g" }); private brake = el("div", { class: "t-ped b" }); private gasF = el("i"); private brakeF = el("i"); private pit: HTMLButtonElement; private rescue: HTMLButtonElement; private gears: HTMLElement; private pits: boolean;

  constructor(special: HTMLElement, pits: boolean, board: () => void) {
    this.board = board; this.pits = pits; special.dataset.a = "boost"; const key = (a: Action, name: string, ...kids: (Node | string)[]) => el("button", { type: "button", tabindex: "-1", "data-a": a, "aria-label": name }, ...kids) as HTMLButtonElement;
    this.pit = key("pit", "Pit stop", "Pit stop"); this.pit.className = "t-pit"; this.pit.hidden = true; this.rescue = key("rescue", "Back on track", icon(ICON.rescue), "Back on track"); this.rescue.className = "t-rescue"; this.rescue.hidden = true;
    this.pad.append(this.dot); this.gas.append(this.gasF, el("span", {}, "Gas")); this.brake.append(this.brakeF, el("span", {}, "Brake")); this.gears = el("div", { class: "t-gears" }, key("down", "Gear down", "−"), key("up", "Gear up", "+"));
    this.root.append(this.pad, ...this.arrows, this.brake, this.gas, this.hint, this.gears, special, this.rescue, el("button", { type: "button", tabindex: "-1", class: "t-who", "aria-label": "Show everybody and the map" }), el("div", { class: "t-tools" }, this.pit, key("pause", "Pause", icon(ICON.pause))));
    // Without this, Safari zooms, selects text, or swipes back out of the race from the edge.
    this.root.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false }); this.root.addEventListener("contextmenu", (e) => e.preventDefault());
    this.root.addEventListener("pointerdown", (e) => this.down(e)); this.root.addEventListener("pointermove", (e) => { const f = this.fingers.get(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; this.apply(); } });
    const up = (e: PointerEvent) => { const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId); clearTimeout(f.wait); if (f.k === "pedal" && finger.throttle > 0) this.let = { at: performance.now(), gas: finger.throttle }; if (f.a === "boost") this.carry = 0; if (f.a) { finger.on.delete(f.a); f.el?.classList.remove("on"); } this.apply(); }; this.root.addEventListener("pointerup", up); this.root.addEventListener("pointercancel", up); this.layout();
  }
  /** A finger is on the special power. */ get special(): boolean { return finger.on.has("boost"); }
  private layout(): void {
    const S = save.settings, tilted = S.touch === "tilt" && tilt.live, k = `${S.touch}${tilted}${S.autoGas}${S.lefty}${S.auto}`; if (k === this.made) return; this.made = k;
    this.root.className = `touch ${tilted ? "tilted" : S.touch === "arrows" ? "arrows" : "sliding"} ${S.autoGas ? "auto" : ""} ${S.lefty ? "lefty" : ""} ${this.used >= 9 ? "known" : ""}`; this.gears.hidden = S.auto; text(this.hint, tilted ? "Turn the phone to steer" : S.touch === "arrows" ? "" : "Slide to steer"); this.free();
  }
  /** Lets go of everything. */
  free(): void { this.fingers.clear(); this.carry = 0; finger.on.clear(); finger.tap.clear(); for (const b of this.root.querySelectorAll(".on")) b.classList.remove("on"); this.apply(); }
  private down(e: PointerEvent): void {
    e.preventDefault(); const f: Finger = { k: "key", x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }, on = e.target as HTMLElement, b = on.closest<HTMLElement>("[data-a]"); if (on.closest(".t-who")) { this.board(); return; }
    if (b) { f.a = b.dataset.a as Action; f.el = b; /* The thumb hops from the gas to the button: the gas stays on for as long as it is up there. */ if (f.a === "boost") this.carry = performance.now() - this.let.at < 700 ? this.let.gas : 0; finger.on.add(f.a); finger.tap.add(f.a); b.classList.add("on"); }
    else if (f.y < win.h * 0.3) this.sky(e.pointerId, f); else { const S = save.settings, right = f.x > win.w / 2; f.k = this.root.classList.contains("tilted") || right !== S.lefty ? "pedal" : "steer"; if (f.k === "steer") this.hint.classList.add("gone"); }
    this.fingers.set(e.pointerId, f); try { this.root.setPointerCapture(e.pointerId); } catch { /* a synthetic event has nothing to capture */ } this.apply();
  }
  /** The sky belongs to nobody: hold it to look over your shoulder, tap it twice for another view. */
  private sky(id: number, f: Finger): void { f.k = "sky"; const now = performance.now(); if (now - this.tapped < 340) { this.tapped = 0; finger.tap.add("camera"); } else this.tapped = now; f.wait = window.setTimeout(() => { if (this.fingers.get(id) === f) { f.a = "look"; this.tapped = 0; finger.on.add("look"); } }, 230); }
  private apply(): void {
    const S = save.settings, reach = clamp(win.w * 0.085, 58, 96) * S.reach, box = (q: HTMLElement) => q.getBoundingClientRect(); let steer = 0, gas = 0, brake = 0, hold: Finger | null = null;
    for (const f of this.fingers.values()) {
      if (f.k === "steer") { hold = f; if (S.touch === "arrows") { const m = (box(this.arrows[0]!).right + box(this.arrows[1]!).left) / 2; steer = f.x < m ? -1 : 1; } else steer = slide(f, reach); }
      if (f.k !== "pedal") continue; const B = box(this.brake), G = box(this.gas), first = S.autoGas || f.x < (B.right + G.left) / 2;
      if (first) brake = Math.max(brake, press(f.y, B.top, B.bottom)); else gas = Math.max(gas, press(f.y, G.top, G.bottom));
    }
    // Only a finger that comes down on its button uses the special power. A thumb that slides there from full gas means full gas.
    if (!brake) gas = Math.max(gas, this.carry);
    finger.steer = steer; finger.brake = brake; finger.throttle = S.autoGas ? (brake > 0 ? 0 : 1) : gas;
    if (S.touch === "arrows") this.arrows.forEach((a, i) => a.classList.toggle("on", steer === (i ? 1 : -1)));
    else { this.pad.classList.toggle("on", !!hold); if (hold) { this.pad.style.left = `${hold.x0}px`; this.pad.style.top = `${hold.y0}px`; this.dot.style.transform = `translateX(${clamp(hold.x - hold.x0, -reach, reach)}px)`; this.pad.style.setProperty("--reach", `${reach}px`); } else { this.pad.style.left = this.pad.style.top = this.dot.style.transform = ""; } }
  }
  update(dt: number, v: Vehicle, on: { running: boolean; wrong: boolean; order: number; pit: PitStatus; /** There is a reason to think about the pits. */ need: boolean }): void {
    this.layout(); move(this.gasF, `scaleY(${v.throttle.toFixed(2)})`); move(this.brakeF, `scaleY(${v.brake.toFixed(2)})`); /* After a few corners nobody needs to read which pedal is which. */ if (this.used < 9 && v.speed > 8 && (this.used += dt) >= 9) this.root.classList.add("known");
    if (this.root.classList.contains("tilted")) { move(this.dot, `translateX(${(tilt.steer(save.settings.reach) * 46).toFixed(1)}px)`); if (Math.abs(tilt.steer(1)) > 0.5) this.hint.classList.add("gone"); }
    // Stuck, facing the wrong way, or on the roof: then the way out is one tap, in the middle of the screen.
    const lost = on.running && on.pit.at === ROAD && (v.speed < 2 || on.wrong || v.onGround === 0); this.stuck = lost ? this.stuck + dt : v.speed > 9 || !on.running || on.pit.at !== ROAD ? 0 : this.stuck; const out = this.stuck < 2.2, box = !this.pits || !on.need; if (this.rescue.hidden !== out) this.rescue.hidden = out; if (this.pit.hidden !== box) this.pit.hidden = box;
    if (!box) { text(this.pit, on.order ? tyreName(v.spec.id, on.order - 1) : on.pit.at === ROAD ? "Pit stop" : "In the pits"); this.pit.classList.toggle("set", on.order > 0); }
  }
}
