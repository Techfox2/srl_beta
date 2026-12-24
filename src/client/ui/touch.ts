/** What two thumbs can reach while racing: steering on one side, pedals on the other, a few buttons along the top. */
import { win } from "../device.ts";
import { clamp } from "../../sim/math.ts";
import { ROAD, tyreName, type PitStatus } from "../../sim/pit.ts";
import type { Vehicle } from "../../sim/vehicle.ts";
import { finger } from "../input.ts";
import { save, type Action } from "../store.ts";
import { tilt } from "../tilt.ts";
import { el, text } from "./dom.ts";
import { press, slide } from "./thumb.ts";

interface Finger { k: "steer" | "pedal" | "key"; x: number; y: number; x0: number; y0: number; a?: Action; el?: HTMLElement }
const ICON = { pause: "M8 5v14M16 5v14", camera: "M4 8h4l1.6-2.5h4.8L16 8h4v11H4ZM12 10.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z", look: "M9 5 4 10l5 5M4.5 10H15a5 5 0 0 1 0 10h-3", rescue: "M12 20V9M6.5 14 12 8.5l5.5 5.5M5 4h14" };
function icon(d: string): SVGSVGElement { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s as SVGSVGElement; }

export class Touch {
  readonly root = el("div", { class: "touch" }); private fingers = new Map<number, Finger>(); private made = ""; private stuck = 0; private boosting = false;
  private pad = el("div", { class: "t-pad" }); private dot = el("i"); private arrows = [el("div", { class: "t-arrow l" }), el("div", { class: "t-arrow r" })]; private hint = el("p", { class: "t-hint" });
  private gas = el("div", { class: "t-ped g" }); private brake = el("div", { class: "t-ped b" }); private gasF = el("i"); private brakeF = el("i"); private pit: HTMLButtonElement; private rescue: HTMLButtonElement; private gears: HTMLElement; private special: HTMLElement;

  constructor(special: HTMLElement, pits: boolean) {
    this.special = special; special.dataset.a = "boost"; const key = (a: Action, name: string, ...kids: (Node | string)[]) => el("button", { type: "button", tabindex: "-1", "data-a": a, "aria-label": name }, ...kids) as HTMLButtonElement;
    this.pit = key("pit", "Pit stop", "Pit stop"); this.pit.className = "t-pit"; this.pit.hidden = !pits; this.rescue = key("rescue", "Back on track", icon(ICON.rescue), "Back on track"); this.rescue.className = "t-rescue"; this.rescue.hidden = true;
    this.pad.append(this.dot); this.gas.append(this.gasF, el("span", {}, "Gas")); this.brake.append(this.brakeF, el("span", {}, "Brake")); this.gears = el("div", { class: "t-gears" }, key("down", "Gear down", "−"), key("up", "Gear up", "+"));
    this.root.append(this.pad, ...this.arrows, this.brake, this.gas, this.hint, this.gears, special, this.rescue, el("div", { class: "t-tools" }, this.pit, key("camera", "Camera", icon(ICON.camera)), key("look", "Look back", icon(ICON.look)), key("pause", "Pause", icon(ICON.pause))));
    // Without this, Safari zooms, selects text, or swipes back out of the race from the edge.
    this.root.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false }); this.root.addEventListener("contextmenu", (e) => e.preventDefault());
    this.root.addEventListener("pointerdown", (e) => this.down(e)); this.root.addEventListener("pointermove", (e) => { const f = this.fingers.get(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; this.apply(); } });
    const up = (e: PointerEvent) => { const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId); if (f.a) { finger.on.delete(f.a); f.el?.classList.remove("on"); } this.apply(); }; this.root.addEventListener("pointerup", up); this.root.addEventListener("pointercancel", up); this.layout();
  }
  private layout(): void {
    const S = save.settings, tilted = S.touch === "tilt" && tilt.live, k = `${S.touch}${tilted}${S.autoGas}${S.lefty}${S.auto}`; if (k === this.made) return; this.made = k;
    this.root.className = `touch ${tilted ? "tilted" : S.touch === "arrows" ? "arrows" : "sliding"} ${S.autoGas ? "auto" : ""} ${S.lefty ? "lefty" : ""}`; this.gears.hidden = S.auto; text(this.hint, tilted ? "Turn the phone to steer" : S.touch === "arrows" ? "" : "Slide to steer"); this.free();
  }
  /** Lets go of everything. */
  free(): void { this.fingers.clear(); finger.on.clear(); finger.tap.clear(); for (const b of this.root.querySelectorAll(".on")) b.classList.remove("on"); this.apply(); }
  private down(e: PointerEvent): void {
    e.preventDefault(); const f: Finger = { k: "key", x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }, b = (e.target as HTMLElement).closest<HTMLElement>("[data-a]");
    if (b) { f.a = b.dataset.a as Action; f.el = b; finger.on.add(f.a); finger.tap.add(f.a); b.classList.add("on"); }
    else if (f.y < win.h * 0.26) return; else { const S = save.settings, right = f.x > win.w / 2; f.k = this.root.classList.contains("tilted") || right !== S.lefty ? "pedal" : "steer"; if (f.k === "steer") this.hint.classList.add("gone"); }
    this.fingers.set(e.pointerId, f); try { this.root.setPointerCapture(e.pointerId); } catch { /* a synthetic event has nothing to capture */ } this.apply();
  }
  private apply(): void {
    const S = save.settings, reach = clamp(win.w * 0.085, 58, 96) * S.reach, box = (q: HTMLElement) => q.getBoundingClientRect(); let steer = 0, gas = 0, brake = 0, boost = false, hold: Finger | null = null;
    for (const f of this.fingers.values()) {
      if (f.k === "steer") { hold = f; if (S.touch === "arrows") { const m = (box(this.arrows[0]!).right + box(this.arrows[1]!).left) / 2; steer = f.x < m ? -1 : 1; } else steer = slide(f, reach); }
      if (f.k !== "pedal") continue; const B = box(this.brake), G = box(this.gas), first = S.autoGas || f.x < (B.right + G.left) / 2;
      if (first) brake = Math.max(brake, press(f.y, B.top, B.bottom)); else { gas = Math.max(gas, press(f.y, G.top, G.bottom)); const s = box(this.special); if (f.y < s.bottom && f.y > s.top - 30 && f.x > s.left - 10 && f.x < s.right + 10) boost = true; }
    }
    // Keep the thumb on the gas and push up into the special to use it.
    if (boost !== this.boosting) { this.boosting = boost; if (boost) { finger.on.add("boost"); finger.tap.add("boost"); } else finger.on.delete("boost"); this.special.classList.toggle("on", boost); }
    finger.steer = steer; finger.brake = brake; finger.throttle = S.autoGas ? (brake > 0 ? 0 : 1) : gas;
    if (S.touch === "arrows") this.arrows.forEach((a, i) => a.classList.toggle("on", steer === (i ? 1 : -1)));
    else { this.pad.classList.toggle("on", !!hold); if (hold) { this.pad.style.left = `${hold.x0}px`; this.pad.style.top = `${hold.y0}px`; this.dot.style.transform = `translateX(${clamp(hold.x - hold.x0, -reach, reach)}px)`; this.pad.style.setProperty("--reach", `${reach}px`); } else { this.pad.style.left = this.pad.style.top = this.dot.style.transform = ""; } }
  }
  update(dt: number, v: Vehicle, on: { running: boolean; wrong: boolean; order: number; pit: PitStatus }): void {
    this.layout(); this.gasF.style.transform = `scaleY(${v.throttle.toFixed(2)})`; this.brakeF.style.transform = `scaleY(${v.brake.toFixed(2)})`;
    if (this.root.classList.contains("tilted")) { this.dot.style.transform = `translateX(${(tilt.steer(save.settings.reach) * 46).toFixed(1)}px)`; if (Math.abs(tilt.steer(1)) > 0.5) this.hint.classList.add("gone"); }
    // Stuck, facing the wrong way, or on the roof: then the way out is one tap, in the middle of the screen.
    const lost = on.running && on.pit.at === ROAD && (v.speed < 2 || on.wrong || v.onGround === 0); this.stuck = lost ? this.stuck + dt : v.speed > 9 || !on.running || on.pit.at !== ROAD ? 0 : this.stuck; this.rescue.hidden = this.stuck < 2.2;
    if (!this.pit.hidden) { text(this.pit, on.order ? tyreName(v.spec.id, on.order - 1) : on.pit.at === ROAD ? "Pit stop" : "In the pits"); this.pit.classList.toggle("set", on.order > 0); }
  }
}
