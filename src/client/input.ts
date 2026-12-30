/**
 * Every way to hold a steering wheel: keyboard, gamepad, wheel with pedals (also when they are separate USB devices), and fingers on glass.
 * A slot is one local player. Menus are driven by the same devices through `onNav`.
 */
import { app, shell } from "./shell.ts";
import { clamp, clamp01 } from "../sim/math.ts";
import type { Controls, Vehicle } from "../sim/vehicle.ts";
import { awake, sideways, touchy } from "./device.ts";
import { Hands, wheelRack } from "./hands.ts";
import { atHome, buttonName, gaze, isWheel, padName, PB, stateOf, stick, trigger, type PadState } from "./pads.ts";
import { tilt } from "./tilt.ts";
import { KEYS_L, KEYS_R, save, type Action, type Keys, type Rig, type Source } from "./store.ts";

export type Device = "keys" | "keysL" | "keysR" | "wheel" | "touch" | `pad${number}`;
export type Nav = "up" | "down" | "left" | "right" | "ok" | "back" | "menu" | "alt" | "prev" | "next";
/** What a controller's buttons do until the driver changes it. */
export const PAD1: Partial<Record<Action, number[]>> = { throttle: [PB.rt], brake: [PB.lt], boost: [PB.south], hand: [PB.east], up: [PB.rb, PB.west], down: [PB.lb], look: [PB.r3, PB.down], camera: [PB.north], rescue: [PB.view], pause: [PB.menu], pit: [PB.up], data: [PB.l3] };
const padKeys = (a: Action): number[] => save.settings.pad[a] ?? PAD1[a] ?? [];

const down = new Set<string>();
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

/** Ctrl and Alt belong to the browser, unless the driver has put something on one of them. Then the race gets it, and whatever is pressed together with it. */
const mine = (e: KeyboardEvent): boolean => mode.driving && !e.metaKey && Object.values(save.settings.keys).some((l) => l.some((k) => (e.ctrlKey && k.startsWith("Control")) || (e.altKey && k.startsWith("Alt"))));
window.addEventListener("keydown", (e) => {
  if (listening) { e.preventDefault(); const f = listening; listening = null; f(e.code); return; }
  if (typing()) { const f = document.activeElement as HTMLTextAreaElement; if (e.code === "Escape") f.blur(); else if (e.code === "Enter" && !(f.tagName === "TEXTAREA" && f.maxLength > 0 /* a box for words, and those may take several lines */)) { e.preventDefault(); nav("ok", "keys"); } return; }
  if (e.metaKey || e.ctrlKey || e.altKey) { if (!mine(e)) return; e.preventDefault(); }
  down.add(e.code); lastDevice = "keys";
  if (mode.driving && ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab", "F3", "Slash", "Backspace"].includes(e.code)) e.preventDefault();
  const n = ({ ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "ok", Escape: "back", Backspace: "back" } as Record<string, Nav>)[e.code];
  if (n && !mode.driving) { if (n !== "ok" || document.activeElement === document.body || !document.activeElement) { if (["up", "down"].includes(n)) e.preventDefault(); nav(n, "keys"); } }
  else if (mode.driving && e.code === "Escape") nav("menu", "keys");
});
/** A Mac says nothing about keys that are let go while Cmd is held. */
window.addEventListener("keyup", (e) => { if (e.key === "Meta") down.clear(); else down.delete(e.code); });
window.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") lastDevice = "touch"; }, true);
window.addEventListener("blur", () => down.clear());
/** The back gesture of a phone means "back" in a menu and "pause" in a race. One spare entry in the history catches it. */
if (touchy) { let armed = false; const arm = () => { if (armed) return; try { history.pushState({ srl: 1 }, ""); armed = true; } catch { /* some frames don't allow it */ } }; addEventListener("click", arm, true); addEventListener("popstate", () => { if (!armed) return; armed = false; nav(mode.driving ? "menu" : "back", "keys"); }); }

/** Set when the page around the game keeps controllers to itself. */
export const padsBlocked = (): boolean => { try { navigator.getGamepads?.(); } catch { return true; } const p = document as unknown as { permissionsPolicy?: { allowsFeature(f: string): boolean }; featurePolicy?: { allowsFeature(f: string): boolean; features?(): string[] } }, q = p.permissionsPolicy ?? p.featurePolicy; try { return !!q && q.allowsFeature("gamepad") === false && !!p.featurePolicy?.features?.().includes("gamepad"); } catch { return false; } };
export const pads = (): Gamepad[] => { try { return [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g && g.connected); } catch { return []; } };
export { isWheel };
/** The controllers among them. */
export const thumbPads = (): Gamepad[] => pads().filter((g) => !isWheel(g));
/** The controller in use: the one that moved last. */
let padAt = -1; export const activePad = (): Gamepad | undefined => { const p = thumbPads(); return p.find((g) => g.index === padAt) ?? p[0]; };
export const devKey = (g: Gamepad): string => g.id;
export function readSource(s: Source | null): number {
  if (!s) return 0; const g = pads().find((p) => p.id === s.dev); if (!g) return 0;
  const v = s.kind === "button" ? (g.buttons[s.index]?.value ?? 0) : (g.axes[s.index] ?? 0), span = s.to - s.from;
  return Math.abs(span) < 0.05 ? 0 : clamp01((v - s.from) / span);
}
/** Finds the control that has moved furthest from a snapshot: the calibration wizard's ear. */
export type Snapshot = Map<string, { axes: number[]; buttons: number[] }>;
/** A stick of any ordinary controller, for looking around in menus. */
export const padAxis = (i: number): number => { for (const g of thumbPads()) { const q = stateOf(g).axes, v = q[i] ?? 0; if (Math.abs(v) > 0.16 && atHome(`${g.index}/${g.id}/${i >> 1}`, q[i & 2] ?? 0, q[(i & 2) + 1] ?? 0)) return v; } return 0; };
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
  if (rigReady()) out.push({ id: "wheel", name: save.settings.rigStick ? "Your own set-up" : "Wheel and pedals" });
  for (const g of pads()) if (!isWheel(g) || g.mapping === "standard") out.push({ id: `pad${g.index}`, name: padName(g.id) });
  return out;
}
/** What the player is most likely holding. */
export const bestDevice = (): Device => { const d = devices(), w = d.find((x) => x.id === "wheel"); if (w) return "wheel"; if (lastDevice === "pad") return d.find((x) => x.id === `pad${padAt}`)?.id ?? d.find((x) => x.id.startsWith("pad"))?.id ?? (touchy ? "touch" : "keys"); return lastDevice === "touch" ? "touch" : "keys"; };

export class Slot {
  device: Device; /** The steering does exactly what the hands say. */ raw = false; /** There is a shaker under the seat: kerbs and gears come through more clearly. */ shaker = false; private hands = new Hands(); private seen: PadState | null = null; private prev = new Set<Action>(); private now = new Set<Action>(); /** Buttons that were already down when a menu closed: they were meant for it, and count again once they are let go. */ private stale = new Set<Action>(); private late = false; rumbleAt = 0; /** What the crew has been told: 0 nothing, otherwise tyre + 1. */ order = 0;
  constructor(device: Device) { this.device = device; }
  private keys(): Keys { return this.device === "keysL" ? KEYS_L : this.device === "keysR" ? KEYS_R : save.settings.keys; }
  private pad(): Gamepad | undefined { return this.device.startsWith("pad") ? pads().find((g) => g.index === Number(this.device.slice(3))) : undefined; }
  get connected(): boolean { return this.device.startsWith("keys") || this.device === "touch" || (this.device === "wheel" ? rigReady() : !!this.pad()); }
  private want(a: Action): number {
    if (this.device.startsWith("keys")) return this.keys()[a].some((k) => down.has(k)) ? 1 : 0;
    if (this.device === "wheel") return a === "data" && save.settings.keys.data.some((k) => down.has(k)) ? 1 : readSource(save.settings.rig[a]);
    if (this.device === "touch") { const S = save.settings, x = S.touch === "tilt" && tilt.live ? tilt.steer(S.reach) : finger.steer; return a === "steerL" ? clamp01(-x) : a === "steerR" ? clamp01(x) : a === "throttle" ? finger.throttle : a === "brake" ? finger.brake : finger.on.has(a) || finger.tap.has(a) ? 1 : 0; }
    const g = this.seen; if (!g) return 0; const top = Math.max(0, ...padKeys(a).map((i) => g.b[i] ?? 0));
    if (a === "throttle" || a === "brake") return trigger(top);
    if (a === "steerL" || a === "steerR") { const S = save.settings, v = stick(g.axes[S.padStick === "right" ? 2 : 0] ?? 0, S.deadzone, S.curve) + ((g.b[PB.right] ?? 0) - (g.b[PB.left] ?? 0)); return clamp01(a === "steerL" ? -v : v); }
    return top > 0.5 ? 1 : 0;
  }
  /** Where the driver looks with the stick that does not steer: right and down are positive, nothing at rest. */ gaze: [number, number] = [0, 0];
  /** What the driver asks for just now, whatever the car makes of it: at 260 km/h it hardly turns its wheels, however far somebody steers. */
  get asks(): { steer: number; throttle: number; brake: number } { return { steer: this.want("steerR") - this.want("steerL"), throttle: this.want("throttle"), brake: this.want("brake") }; }
  /** Edge-triggered: true once per press. */
  pressed(a: Action): boolean { return this.now.has(a) && !this.prev.has(a); }
  held(a: Action): boolean { return this.now.has(a); }
  /** Call once per frame. Turns device state into car controls. */
  read(v: Vehicle, dt: number, out: Controls): void {
    const pad = this.pad(); this.seen = pad ? stateOf(pad) : null; { const k = save.settings.padStick === "right" ? 0 : 2, x = this.seen?.axes[k] ?? 0, y = this.seen?.axes[k + 1] ?? 0; this.gaze = pad && atHome(`${pad.index}/${pad.id}/${k >> 1}`, x, y) ? gaze(x, y) : [0, 0]; } this.prev = this.now; this.now = new Set(); for (const a of ["hand", "boost", "up", "down", "look", "camera", "rescue", "pause", "pit", "data"] as const) if (this.want(a) <= 0.5) this.stale.delete(a); else { if (this.late) this.stale.add(a); if (!this.stale.has(a)) this.now.add(a); } this.late = false; if (this.device === "touch") finger.tap.clear();
    const S = save.settings, arrows = this.device === "touch" && S.touch === "arrows", dir = this.want("steerR") - this.want("steerL"), t = this.want("throttle"), b = this.want("brake"), H = this.hands, help = this.raw ? -1 : S.help;
    if (this.device === "wheel" && !S.rigStick) { out.steer = wheelRack(dir, S.wheelRange); H.thr = t; H.brk = b; }
    else out.steer = H.move(v, this.device.startsWith("keys") || arrows ? "keys" : this.device === "touch" ? (S.touch === "tilt" && tilt.live ? "tilt" : "thumb") : "stick", this.device === "wheel" ? stick(dir, S.deadzone, S.curve) : dir, t, b, help, dt);
    out.throttle = H.thr; out.brake = H.brk; out.hand = this.want("hand"); out.boost = this.now.has("boost"); out.up = this.now.has("up"); out.down = this.now.has("down"); out.pit = this.order;
  }
  /** Feel: the pad's two motors, or the wheel's force feedback. */
  feel(v: Vehicle, dt: number, hit: number): void {
    const S = save.settings;
    if (this.device === "wheel") { ffb.push(clamp(v.ffb * S.ffb * 0.8 + (v.surf.some((x) => x === 1) ? Math.sin(performance.now() * 0.09) * 0.16 * S.ffb : 0) + (hit > 2 ? (Math.random() - 0.5) * S.ffb : 0), -1, 1)); return; }
    if (this.device === "touch") { this.rumbleAt -= dt; if (this.rumbleAt > 0 || S.rumble <= 0) return; if (app) { this.hands_(v, hit); return; } if (!navigator.vibrate) return; const sp = clamp01(v.speed / 30), ms = hit > 2 ? Math.min(90, 14 + hit * 7) : sp > 0.2 && v.surf.some((x) => x === 1) ? 9 : sp > 0.2 && v.surf.some((x) => x === 2 || x === 3) ? 12 : 0; if (ms) { navigator.vibrate(Math.round(ms * S.rumble)); this.rumbleAt = 0.07 + ms / 1000; } return; }
    this.rumbleAt -= dt; if (this.rumbleAt > 0 || S.rumble <= 0) return; const g = this.pad(), m = g?.vibrationActuator; if (!m) return; this.rumbleAt = 0.045;
    const slip = Math.max(...v.slip), kerb = v.surf.some((x) => x === 1) ? (this.shaker ? 0.75 : 0.45) : this.shaker && v.shift > 0 && v.spec.gears.length > 1 ? 0.3 : 0, off = v.surf.some((x) => x === 2 || x === 3) ? 0.4 : 0, sp = clamp01(v.speed / 30);
    // Newer controllers can shake each trigger: the brakes when the tyres are about to lock, the gas when they spin.
    if ((m as { effects?: readonly string[] }).effects?.includes("trigger-rumble")) { const lock = clamp01((Math.max(...v.spinK.map((k) => -k)) / v.spec.peakK - 0.8) * 1.2) * v.brake, spin = clamp01((Math.max(...v.spinK) / v.spec.peakK - 0.8) * 1.2) * v.throttle; if (lock + spin > 0.05 && v.speed > 4) { void m.playEffect("trigger-rumble" as GamepadHapticEffectType, { duration: 70, leftTrigger: lock * S.rumble * 0.7, rightTrigger: spin * S.rumble * 0.6, strongMagnitude: clamp01(hit * 0.09 + off * sp) * S.rumble, weakMagnitude: kerb * sp * S.rumble } as GamepadEffectParameters).catch(() => undefined); return; } }
    const strong = clamp01(hit * 0.09 + off * sp), weak = clamp01(kerb * sp + clamp01((slip - 1) * 0.5) * 0.5 * sp + (v.rpm > v.spec.redline * 0.97 ? 0.12 : 0));
    if (strong + weak > 0.02) m.playEffect?.("dual-rumble", { duration: 70, strongMagnitude: strong * S.rumble, weakMagnitude: weak * S.rumble })?.catch?.(() => undefined);
  }
  /** In the app a phone can do more than buzz: a deep shake off the road, a fine one on kerbs and when a tyre lets go, and a knock for every hit. */
  private hands_(v: Vehicle, hit: number): void {
    const R = save.settings.rumble, sp = clamp01(v.speed / 30), kerb = v.surf.filter((x) => x === 1).length / 4, off = v.surf.filter((x) => x === 2 || x === 3).length / 4, slip = Math.max(...v.slip); this.rumbleAt = 0.05; if (hit > 1.2) { shell.knock(clamp01(0.25 + hit * 0.09) * R); this.rumbleAt = 0.12; return; }
    const strong = clamp01(off * 0.9 * sp), weak = clamp01(kerb * 1.3 * sp + clamp01((slip - 1.1) * 0.5) * 0.45 * sp + (v.shift > 0 && v.spec.gears.length > 1 ? 0.5 : 0)); if (strong + weak > 0.03) shell.feel(strong * R, weak * R);
  }
  reset(): void { this.hands.rest(); finger.tap.clear(); }
  /** A menu has just closed over the race. */
  back(): void { this.late = true; }
}

// --- Pads in menus ---------------------------------------------------------------------------------
const held = new Map<string, number>();
/** Next controller button pressed goes to the callback instead of the game (rebinding). Waits until everything is let go first. */
let catcher: { f: (i: number) => void; free: boolean } | null = null; export const capturePad = (f: ((i: number) => void) | null): void => { catcher = f ? { f, free: false } : null; };
export function pollMenus(now: number): void {
  for (const g of pads()) {
    if (isWheel(g) && g.mapping !== "standard") continue; const q = stateOf(g), home = atHome(`${g.index}/${g.id}/0`, q.axes[0] ?? 0, q.axes[1] ?? 0), x = home ? q.axes[0] ?? 0 : 0, y = home ? q.axes[1] ?? 0 : 0, b = (i: number) => (q.b[i] ?? 0) > 0.5;
    // Whatever moves is what the driver is holding: a button, a trigger, a stick.
    const live = q.b.findIndex((z) => z > 0.5), rx = q.axes[2] ?? 0, ry = q.axes[3] ?? 0; if (live >= 0 || Math.hypot(x, y) > 0.5 || (atHome(`${g.index}/${g.id}/1`, rx, ry) && Math.hypot(rx, ry) > 0.5)) { lastDevice = "pad"; padAt = g.index; }
    if (catcher) { if (live < 0) catcher.free = true; else if (catcher.free) { const f = catcher.f; catcher = null; for (const n of ["up", "down", "left", "right", "ok", "back", "menu", "alt", "prev", "next"]) held.set(`${g.index}${n}`, now + 600); f(live); } continue; }
    const st: [Nav, boolean][] = [["up", b(12) || y < -0.6], ["down", b(13) || y > 0.6], ["left", b(14) || x < -0.6], ["right", b(15) || x > 0.6], ["ok", b(0)], ["back", b(1)], ["menu", b(9)], ["alt", b(3)], ["prev", b(4)], ["next", b(5)]];
    for (const [n, on] of st) { const k = `${g.index}${n}`, t = held.get(k); if (!on) { held.delete(k); continue; } const rep = ["up", "down", "left", "right"].includes(n); if (t === undefined) { held.set(k, now + 380); if (!mode.driving || n === "menu") nav(n, "pad"); } else if (rep && now > t && !mode.driving) { held.set(k, now + 110); nav(n, "pad"); } }
  }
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
const NAMES: Record<string, string> = { Space: "Space", ShiftLeft: "Left Shift", ShiftRight: "Right Shift", ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Escape: "Esc", Enter: "Enter", Period: ".", Comma: ",", Slash: "/", Backspace: "Backspace", ControlLeft: "Left Ctrl", ControlRight: "Right Ctrl", AltLeft: "Left Alt", AltRight: "Right Alt" };
export const keyName = (c: string): string => NAMES[c] ?? c.replace(/^Key|^Digit/, "");
const padLabel = (a: Action, d: Device): string => { if (a === "steerL" || a === "steerR") return save.settings.padStick === "right" ? "Right stick" : "Left stick"; const g = pads().find((p) => p.index === Number(d.slice(3))), i = padKeys(a)[0]; return i === undefined ? "–" : buttonName(g?.id ?? "", i); };
/** Name of a button on the controller in hand. */
export const padButton = (i: number): string => buttonName(activePad()?.id ?? "", i);
/** The label to show for an action on the device in hand. */
export const labelFor = (a: Action, d: Device): string => (d.startsWith("pad") ? padLabel(a, d) : d === "wheel" ? "wheel button" : d === "touch" ? (a === "pit" ? "The button" : "Tap") : keyName((d === "keysL" ? KEYS_L : d === "keysR" ? KEYS_R : save.settings.keys)[a][0] ?? "?"));
