/**
 * Every way to hold a steering wheel: keyboard, gamepad, wheel with pedals (also when they are separate USB devices), and fingers on glass.
 * A slot is one local player. Menus are driven by the same devices through `onNav`.
 */
import { approach, clamp, clamp01 } from "../sim/math.ts";
import { assistedRack, type Controls, type Vehicle } from "../sim/vehicle.ts";
import { awake, sideways, touchy } from "./device.ts";
import { tilt } from "./tilt.ts";
import { KEYS_L, KEYS_R, save, type Action, type Keys, type Rig, type Source } from "./store.ts";

export type Device = "keys" | "keysL" | "keysR" | "wheel" | "touch" | `pad${number}`;
export type Nav = "up" | "down" | "left" | "right" | "ok" | "back" | "menu" | "alt" | "prev" | "next";
const WHEEL = /wheel|g25|g27|g29|g920|g923|pro racing|driving force|t150|t248|t300|t500|tmx|t-gt|ts-pc|ts-xw|thrustmaster|fanatec|csl|clubsport|podium|moza|simagic|simucube|cammus|asetek|pedal|heusinkveld/i;
/** Standard gamepad buttons. */
const PAD: Partial<Record<Action, number[]>> = { hand: [1], boost: [0], up: [5, 2], down: [4], look: [11], camera: [3], rescue: [8], pause: [9], pit: [12] };

const down = new Set<string>(); const hits = new Set<string>();
let listening: ((code: string) => void) | null = null;
export let lastDevice: "keys" | "pad" | "wheel" | "touch" = touchy ? "touch" : "keys";
/** Where the thumbs are, written by ui/touch.ts. `tap` holds presses shorter than a frame until somebody has seen them. */
export const finger = { steer: 0, throttle: 0, brake: 0, on: new Set<Action>(), tap: new Set<Action>() };
const navs = new Set<(n: Nav, from: "keys" | "pad") => void>();
export const onNav = (f: (n: Nav, from: "keys" | "pad") => void): (() => void) => { navs.add(f); return () => navs.delete(f); };
const nav = (n: Nav, from: "keys" | "pad"): void => { for (const f of [...navs]) f(n, from); };
/** Next key pressed goes to the callback instead of the game (rebinding). */
export const captureKey = (f: ((code: string) => void) | null): void => { listening = f; };
const typing = (): boolean => { const e = document.activeElement; return !!e && (e.tagName === "INPUT" && !["range", "checkbox", "color"].includes((e as HTMLInputElement).type) || e.tagName === "TEXTAREA"); };
/** True while a race is running: keys then belong to the car, not to the page. */
export const mode = { on: false, get driving(): boolean { return this.on; }, set driving(v: boolean) { if (v === this.on) return; this.on = v; document.body.classList.toggle("driving", v); void awake(v); if (v) sideways(true); } };

window.addEventListener("keydown", (e) => {
  if (listening) { e.preventDefault(); const f = listening; listening = null; f(e.code); return; }
  if (typing()) { if (e.code === "Escape") (document.activeElement as HTMLElement).blur(); else if (e.code === "Enter") { e.preventDefault(); nav("ok", "keys"); } return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!down.has(e.code)) hits.add(e.code); down.add(e.code); lastDevice = "keys";
  if (mode.driving && ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab", "Slash", "Backspace"].includes(e.code)) e.preventDefault();
  const n = ({ ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "ok", Escape: "back", Backspace: "back" } as Record<string, Nav>)[e.code];
  if (n && !mode.driving) { if (n !== "ok" || document.activeElement === document.body || !document.activeElement) { if (["up", "down"].includes(n)) e.preventDefault(); nav(n, "keys"); } }
  else if (mode.driving && e.code === "Escape") nav("menu", "keys");
});
window.addEventListener("keyup", (e) => down.delete(e.code));
window.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") lastDevice = "touch"; }, true);
window.addEventListener("blur", () => down.clear());
/** The back gesture of a phone means "back" in a menu and "pause" in a race. One spare entry in the history catches it. */
if (touchy) { let armed = false; const arm = () => { if (armed) return; try { history.pushState({ srl: 1 }, ""); armed = true; } catch { /* some frames don't allow it */ } }; addEventListener("click", arm, true); addEventListener("popstate", () => { if (!armed) return; armed = false; nav(mode.driving ? "menu" : "back", "keys"); }); }

export const pads = (): Gamepad[] => { try { return [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g && g.connected); } catch { return []; } };
export const isWheel = (g: Gamepad): boolean => WHEEL.test(g.id) || (g.mapping !== "standard" && g.axes.length > 0 && g.buttons.length < 60 && !/xbox|dualshock|dualsense|wireless controller|joy-con|8bitdo|stadia|pro controller|gamepad/i.test(g.id));
export const devKey = (g: Gamepad): string => g.id;
export function readSource(s: Source | null): number {
  if (!s) return 0; const g = pads().find((p) => p.id === s.dev); if (!g) return 0;
  const v = s.kind === "button" ? (g.buttons[s.index]?.value ?? 0) : (g.axes[s.index] ?? 0), span = s.to - s.from;
  return Math.abs(span) < 0.05 ? 0 : clamp01((v - s.from) / span);
}
/** Finds the control that has moved furthest from a snapshot: the calibration wizard's ear. */
export type Snapshot = Map<string, { axes: number[]; buttons: number[] }>;
/** A stick of any ordinary controller, for looking around in menus. */
export const padAxis = (i: number): number => { for (const g of pads()) { const v = g.mapping === "standard" ? (g.axes[i] ?? 0) : 0; if (Math.abs(v) > 0.16) return v; } return 0; };
export const snapshot = (): Snapshot => new Map(pads().map((g) => [g.id, { axes: [...g.axes], buttons: g.buttons.map((b) => b.value) }]));
export function moved(a: Snapshot, least = 0.35): Source | null {
  let best: Source | null = null, bd = least;
  for (const g of pads()) { const s = a.get(g.id); if (!s) continue; g.axes.forEach((v, i) => { const d = Math.abs(v - (s.axes[i] ?? 0)); if (d > bd && Math.abs(v) <= 1.01) { bd = d; best = { dev: g.id, kind: "axis", index: i, from: s.axes[i] ?? 0, to: v }; } }); g.buttons.forEach((b, i) => { const d = Math.abs(b.value - (s.buttons[i] ?? 0)); if (d > bd + 0.05) { bd = d; best = { dev: g.id, kind: "button", index: i, from: 0, to: 1 }; } }); }
  return best;
}
export const rigReady = (r: Rig = save.settings.rig): boolean => !!r.steerL && !!r.steerR && !!r.throttle && pads().some((g) => g.id === r.steerL!.dev);
/** The devices a player can pick right now. */
export function devices(): { id: Device; name: string }[] {
  const out: { id: Device; name: string }[] = [{ id: "keys", name: "Keyboard" }];
  if (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0) { const t = { id: "touch" as const, name: "Touchscreen" }; if (touchy) out.unshift(t); else out.push(t); }
  if (rigReady()) out.push({ id: "wheel", name: "Wheel and pedals" });
  for (const g of pads()) if (!isWheel(g) || g.mapping === "standard") out.push({ id: `pad${g.index}`, name: g.id.replace(/\s*\(.*$/, "").slice(0, 28) || "Controller" });
  return out;
}
/** What the player is most likely holding. */
export const bestDevice = (): Device => { const d = devices(), w = d.find((x) => x.id === "wheel"); if (w) return "wheel"; if (lastDevice === "pad") return d.find((x) => x.id.startsWith("pad"))?.id ?? (touchy ? "touch" : "keys"); return lastDevice === "touch" ? "touch" : "keys"; };

export class Slot {
  device: Device; private steer = 0; private thr = 0; private brk = 0; private prev = new Set<Action>(); private now = new Set<Action>(); rumbleAt = 0; /** What the crew has been told: 0 nothing, otherwise tyre + 1. */ order = 0;
  constructor(device: Device) { this.device = device; }
  private keys(): Keys { return this.device === "keysL" ? KEYS_L : this.device === "keysR" ? KEYS_R : save.settings.keys; }
  private pad(): Gamepad | undefined { return this.device.startsWith("pad") ? pads().find((g) => g.index === Number(this.device.slice(3))) : undefined; }
  get connected(): boolean { return this.device.startsWith("keys") || this.device === "touch" || (this.device === "wheel" ? rigReady() : !!this.pad()); }
  private raw(a: Action): number {
    if (this.device.startsWith("keys")) return this.keys()[a].some((k) => down.has(k)) ? 1 : 0;
    if (this.device === "wheel") return readSource(save.settings.rig[a]);
    if (this.device === "touch") { const S = save.settings, x = S.touch === "tilt" && tilt.live ? tilt.steer(S.reach) : finger.steer; return a === "steerL" ? clamp01(-x) : a === "steerR" ? clamp01(x) : a === "throttle" ? finger.throttle : a === "brake" ? finger.brake : finger.on.has(a) || finger.tap.has(a) ? 1 : 0; }
    const g = this.pad(); if (!g) return 0;
    if (a === "throttle") return g.buttons[7]?.value ?? 0; if (a === "brake") return g.buttons[6]?.value ?? 0;
    if (a === "steerL" || a === "steerR") { const dz = save.settings.deadzone, x = g.axes[0] ?? 0, m = clamp01((Math.abs(x) - dz) / (1 - dz)) ** save.settings.curve, v = Math.sign(x) * m + ((g.buttons[15]?.value ?? 0) - (g.buttons[14]?.value ?? 0)); return clamp01(a === "steerL" ? -v : v); }
    return (PAD[a] ?? []).some((i) => g.buttons[i]?.pressed) ? 1 : 0;
  }
  /** Edge-triggered: true once per press. */
  pressed(a: Action): boolean { return this.now.has(a) && !this.prev.has(a); }
  held(a: Action): boolean { return this.now.has(a); }
  /** Call once per frame. Turns device state into car controls. */
  read(v: Vehicle, dt: number, out: Controls): void {
    this.prev = this.now; this.now = new Set(); for (const a of ["hand", "boost", "up", "down", "look", "camera", "rescue", "pause", "pit"] as const) if (this.raw(a) > 0.5) this.now.add(a); if (this.device === "touch") finger.tap.clear();
    const S = save.settings, arrows = this.device === "touch" && S.touch === "arrows", dir = this.raw("steerR") - this.raw("steerL"), t = this.raw("throttle"), b = this.raw("brake");
    if (this.device === "wheel") { out.steer = clamp(dir * (S.wheelRange / 540) ** -1 * 1, -1, 1); this.thr = t; this.brk = b; }
    else if (this.device.startsWith("keys") || arrows) {
      // A key is all or nothing: ease in, snap back. Slower at speed, so a tap is a nudge.
      const quick = 5.2 - 2.4 * clamp01(v.speed / 75), same = dir === 0 || Math.sign(dir) === Math.sign(this.steer) || this.steer === 0; this.steer = approach(this.steer, dir, dt * (dir === 0 ? 7 : same ? quick : 11));
      this.thr = approach(this.thr, t, dt * (t > this.thr ? 7 : 14)); this.brk = approach(this.brk, b, dt * (b > this.brk ? 6 : 16)); out.steer = assistedRack(v, this.steer, Math.max(0.6, S.help));
    } else if (this.device === "touch") {
      // A thumb lands on the pedal all at once. The foot it stands for would take a moment.
      this.steer += (dir - this.steer) * Math.min(1, dt * 18); this.thr = approach(this.thr, t, dt * (t > this.thr ? 8 : 14)); this.brk = approach(this.brk, b, dt * (b > this.brk ? 7 : 16)); out.steer = assistedRack(v, this.steer, Math.max(0.4, S.help));
    } else { this.steer += (dir - this.steer) * Math.min(1, dt * 16); this.thr = t; this.brk = b; out.steer = assistedRack(v, this.steer, S.help); }
    out.throttle = this.thr; out.brake = this.brk; out.hand = this.raw("hand"); out.boost = this.now.has("boost"); out.up = this.now.has("up"); out.down = this.now.has("down"); out.pit = this.order;
    if (this.device.startsWith("pad") && (t > 0.3 || Math.abs(dir) > 0.3)) lastDevice = "pad";
  }
  /** Feel: the pad's two motors, or the wheel's force feedback. */
  feel(v: Vehicle, dt: number, hit: number): void {
    const S = save.settings;
    if (this.device === "wheel") { ffb.push(clamp(v.ffb * S.ffb * 0.8 + (v.surf.some((x) => x === 1) ? Math.sin(performance.now() * 0.09) * 0.16 * S.ffb : 0) + (hit > 2 ? (Math.random() - 0.5) * S.ffb : 0), -1, 1)); return; }
    if (this.device === "touch") { this.rumbleAt -= dt; if (this.rumbleAt > 0 || S.rumble <= 0 || !navigator.vibrate) return; const sp = clamp01(v.speed / 30), ms = hit > 2 ? Math.min(90, 14 + hit * 7) : sp > 0.2 && v.surf.some((x) => x === 1) ? 9 : sp > 0.2 && v.surf.some((x) => x === 2 || x === 3) ? 12 : 0; if (ms) { navigator.vibrate(Math.round(ms * S.rumble)); this.rumbleAt = 0.07 + ms / 1000; } return; }
    this.rumbleAt -= dt; if (this.rumbleAt > 0 || S.rumble <= 0) return; const g = this.pad(), m = g?.vibrationActuator; if (!m) return; this.rumbleAt = 0.045;
    const slip = Math.max(...v.slip), kerb = v.surf.some((x) => x === 1) ? 0.45 : 0, off = v.surf.some((x) => x === 2 || x === 3) ? 0.4 : 0, sp = clamp01(v.speed / 30);
    const strong = clamp01(hit * 0.09 + off * sp), weak = clamp01(kerb * sp + clamp01((slip - 1) * 0.5) * 0.5 * sp + (v.rpm > v.spec.redline * 0.97 ? 0.12 : 0));
    if (strong + weak > 0.02) m.playEffect?.("dual-rumble", { duration: 70, strongMagnitude: strong * S.rumble, weakMagnitude: weak * S.rumble })?.catch?.(() => undefined);
  }
  reset(): void { this.steer = this.thr = this.brk = 0; finger.tap.clear(); }
}

// --- Pads in menus ---------------------------------------------------------------------------------
const held = new Map<string, number>();
export function pollMenus(now: number): void {
  for (const g of pads()) {
    if (g.mapping !== "standard") continue; const x = g.axes[0] ?? 0, y = g.axes[1] ?? 0, b = (i: number) => g.buttons[i]?.pressed ?? false;
    const st: [Nav, boolean][] = [["up", b(12) || y < -0.6], ["down", b(13) || y > 0.6], ["left", b(14) || x < -0.6], ["right", b(15) || x > 0.6], ["ok", b(0)], ["back", b(1)], ["menu", b(9)], ["alt", b(3)], ["prev", b(4)], ["next", b(5)]];
    for (const [n, on] of st) { const k = `${g.index}${n}`, t = held.get(k); if (!on) { held.delete(k); continue; } const rep = ["up", "down", "left", "right"].includes(n); if (t === undefined) { held.set(k, now + 380); lastDevice = "pad"; if (!mode.driving || n === "menu") nav(n, "pad"); } else if (rep && now > t && !mode.driving) { held.set(k, now + 110); nav(n, "pad"); } }
  }
  hits.clear();
}

// --- Force feedback for Logitech wheels over WebHID -------------------------------------------------
// Commands follow the open documentation of the Linux lg4ff driver. Experimental: it needs a real wheel to tune.
interface Hid { opened: boolean; productName: string; open(): Promise<void>; sendReport(id: number, data: Uint8Array): Promise<void> }
class ForceFeedback {
  private dev: Hid | null = null; private last = 999; private busy = false; status = "off";
  get supported(): boolean { return "hid" in navigator; }
  async connect(): Promise<string> {
    const hid = (navigator as unknown as { hid?: { requestDevice(o: unknown): Promise<Hid[]> } }).hid; if (!hid) return (this.status = "This browser cannot send force feedback. Chrome and Edge can.");
    try { const d = (await hid.requestDevice({ filters: [{ vendorId: 0x046d }] }))[0]; if (!d) return (this.status = "No wheel chosen."); if (!d.opened) await d.open(); this.dev = d; await this.send([0xf5, 0, 0, 0, 0, 0, 0]); const r = save.settings.wheelRange; await this.send([0xf8, 0x81, r & 255, r >> 8, 0, 0, 0]); return (this.status = `${d.productName} connected.`); }
    catch (e) { this.dev = null; return (this.status = `The wheel refused: ${(e as Error).message}`); }
  }
  private async send(b: number[]): Promise<void> { await this.dev?.sendReport(0, new Uint8Array(b)); }
  push(f: number): void { if (!this.dev || this.busy) return; const x = Math.round(clamp(128 - f * 127, 0, 255)); if (Math.abs(x - this.last) < 2) return; this.last = x; this.busy = true; this.send([0x11, 0x08, x, 0x80, 0, 0, 0]).catch(() => { this.dev = null; this.status = "Lost the wheel."; }).finally(() => { this.busy = false; }); }
  rest(): void { this.push(0); }
}
export const ffb = new ForceFeedback();
const NAMES: Record<string, string> = { Space: "Space", ShiftLeft: "Left Shift", ShiftRight: "Right Shift", ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Escape: "Esc", Enter: "Enter", Period: ".", Comma: ",", Slash: "/", Backspace: "Backspace", ControlLeft: "Left Ctrl" };
export const keyName = (c: string): string => NAMES[c] ?? c.replace(/^Key|^Digit/, "");
const PADNAME: Partial<Record<Action, string>> = { hand: "B", boost: "A", up: "RB", down: "LB", camera: "Y", rescue: "View", pause: "Menu", throttle: "RT", brake: "LT", steerL: "Left stick", steerR: "Left stick", look: "R3", pit: "D-pad ↑" };
/** The label to show for an action on the device in hand. */
export const labelFor = (a: Action, d: Device): string => (d.startsWith("pad") ? (PADNAME[a] ?? "?") : d === "wheel" ? "wheel button" : d === "touch" ? (a === "pit" ? "The button" : "Tap") : keyName((d === "keysL" ? KEYS_L : d === "keysR" ? KEYS_R : save.settings.keys)[a][0] ?? "?"));
