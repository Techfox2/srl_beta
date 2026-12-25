/** Steering by turning the phone like a wheel. Gravity tells how far it is turned, so it works at any angle you hold it at. */
import { clamp } from "../sim/math.ts";

const RAD = Math.PI / 180;
/** An angle between half a turn left and half a turn right. */
const wrap = (a: number): number => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
/** "Up" as the picture sees it: how much of it points to its right edge and how much to its upper one. Together they are 1 for a phone held upright and 0 for one that lies flat. */
export interface Held { right: number; up: number }
/** beta and gamma are the browser's device angles, screen is how far the picture is rotated on the device (0, 90, 180, 270). */
export function heldAs(beta: number, gamma: number, screen: number): Held {
  const b = beta * RAD, g = gamma * RAD, a = screen * RAD, x = -Math.cos(b) * Math.sin(g), y = Math.sin(b);
  return { right: x * Math.cos(a) - y * Math.sin(a), up: x * Math.sin(a) + y * Math.cos(a) };
}
/** How far the picture is turned clockwise against "up", in radians, and how clearly gravity shows it (0 = the phone lies flat). */
export const rollOf = (h: Held): { angle: number; clear: number } => ({ angle: Math.atan2(-h.right, h.up), clear: Math.hypot(h.right, h.up) });
/**
 * How far it is turned away from the way it was held for straight ahead (`mid`), radians, right is positive. The flatter a phone lies, the less gravity says about turning it, and the more every small wobble would count.
 * Nobody turns a phone that lies on their knees like a wheel anyway, they dip one side of it. So from about 65 degrees on, that is what steers: 15 degrees of it are full lock, and nothing jumps or goes dead.
 */
export function turnFrom(h: Held, mid: number): number { const c = Math.cos(mid), s = Math.sin(mid); return Math.atan2(-(h.right * c + h.up * s), Math.max(0.38, h.up * c - h.right * s)); }
/** Degrees to full lock. Never so many that a phone turns its picture round in the middle of a corner. */
export const lockAt = (reach: number): number => clamp(32 * reach, 16, 48);
/** The way from the angle to the steering, -1..1: calm round the middle, where a straight is a hundred small corrections, and all of it at the end. No dead zone, a wheel has none either. */
export function bend(turn: number, reach: number): number { const v = clamp(turn / (lockAt(reach) * RAD), -1, 1); return v * (0.62 + 0.38 * v * v); }

/** Finds out how somebody holds the phone when they mean straight ahead: whatever stays still for a moment. */
export class Middle {
  mid = 0; private slow = 0; private still = 0; private fresh = true;
  /** Call it while there is nothing to steer yet. Flat phones and moving ones are left out. */
  learn(angle: number, clear: number, dt: number): void {
    if (clear < 0.3) { this.still = 0; this.fresh = true; return; } if (this.fresh) { this.slow = angle; this.fresh = false; }
    const off = wrap(angle - this.slow); this.slow = wrap(this.slow + off * Math.min(1, dt * 5)); this.still = Math.abs(off) < 3 * RAD ? this.still + dt : 0;
    if (this.still > 0.3) this.mid = wrap(this.mid + wrap(this.slow - this.mid) * Math.min(1, dt * 5));
  }
}

type Ask = { requestPermission?: () => Promise<string> };
export class Tilt {
  private held: Held = { right: 0, up: 1 }; private readonly middle = new Middle(); private seen = 0; private heard = 0; private on = false; /** The angle the picture is drawn at: a hair behind the hand, without its trembling. */ private drawn = 0;
  /** iPhones ask the player, and only right after a tap. */
  get asks(): boolean { return typeof DeviceOrientationEvent !== "undefined" && !!(DeviceOrientationEvent as unknown as Ask).requestPermission; }
  async start(): Promise<boolean> {
    if (typeof DeviceOrientationEvent === "undefined") return false; try { /* Some answer that they still have to ask, and send the angles all the same. Whether any arrive is what counts, see `live`. */ if (this.asks && (await (DeviceOrientationEvent as unknown as Ask).requestPermission!()) === "denied") return false; } catch { return false; }
    if (!this.on) { this.on = true; addEventListener("deviceorientation", (e) => { if (e.beta === null || e.gamma === null) return; this.held = heldAs(e.beta, e.gamma, screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0); this.seen = performance.now(); this.heard++; }); } return true;
  }
  /** The phone really sends something. Some browsers stay silent without saying so. Others only speak up when an angle changes by a tenth of a degree: a phone that leans on something then says nothing for a while, and that must not take the steering away. */
  get live(): boolean { return this.heard > 4 || performance.now() - this.seen < 700; }
  /** However you hold it now is straight ahead from here on: some people race lying on their side. */
  center(): void { this.middle.mid = rollOf(this.held).angle; }
  level(): void { this.middle.mid = 0; }
  /** The same without being asked, before a start and in a pause. */
  learn(dt: number): void { const r = rollOf(this.held); this.middle.learn(r.angle, r.clear, dt); }
  /** Turned right is positive, radians. */
  get turn(): number { return turnFrom(this.held, this.middle.mid); }
  /** -1..1. `reach` scales how far you have to turn: 1 is 32 degrees. */
  steer(reach: number): number { return bend(this.turn, reach); }
  /** How far the picture has to lean against the phone so that the horizon stays level, radians. Once a frame. */
  lean(dt: number): number { this.drawn += (clamp(this.turn, -55 * RAD, 55 * RAD) - this.drawn) * Math.min(1, dt * 26); return this.drawn; }
}
export const tilt = new Tilt();
