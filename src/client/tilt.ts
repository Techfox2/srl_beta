/** Steering by turning the phone like a wheel. Gravity tells how far it is turned, so it works at any angle you hold it at. */
import { clamp } from "../sim/math.ts";

const RAD = Math.PI / 180;
/**
 * How far the picture is turned clockwise against "up", in radians, and how clearly gravity shows it (0 = the phone lies flat).
 * beta and gamma are the browser's device angles, screen is how far the picture is rotated on the device (0, 90, 180, 270).
 */
export function rollOf(beta: number, gamma: number, screen: number): { angle: number; clear: number } {
  const b = beta * RAD, g = gamma * RAD, a = screen * RAD, x = -Math.cos(b) * Math.sin(g), y = Math.sin(b);
  const right = x * Math.cos(a) - y * Math.sin(a), up = x * Math.sin(a) + y * Math.cos(a); return { angle: Math.atan2(-right, up), clear: Math.hypot(right, up) };
}
type Ask = { requestPermission?: () => Promise<string> };
class Tilt {
  /** Turned right is positive, radians. */ angle = 0; private mid = 0; private seen = 0; private on = false;
  /** iPhones ask the player, and only right after a tap. */
  get asks(): boolean { return typeof DeviceOrientationEvent !== "undefined" && !!(DeviceOrientationEvent as unknown as Ask).requestPermission; }
  async start(): Promise<boolean> {
    if (typeof DeviceOrientationEvent === "undefined") return false; try { if (this.asks && (await (DeviceOrientationEvent as unknown as Ask).requestPermission!()) !== "granted") return false; } catch { return false; }
    if (!this.on) { this.on = true; addEventListener("deviceorientation", (e) => { if (e.beta === null || e.gamma === null) return; const r = rollOf(e.beta, e.gamma, screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0); this.seen = performance.now(); if (r.clear > 0.22) this.angle = r.angle; }); } return true;
  }
  /** The phone really sends something. Some browsers stay silent without saying so. */
  get live(): boolean { return performance.now() - this.seen < 700; }
  /** However you hold it now is straight ahead from here on: some people race lying on their side. */
  center(): void { this.mid = this.angle; }
  level(): void { this.mid = 0; }
  /** -1..1. `reach` scales how far you have to turn: 1 is about 32 degrees. */
  steer(reach: number): number { let d = this.angle - this.mid; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; const v = clamp(d / (32 * RAD * reach), -1, 1), m = Math.max(0, Math.abs(v) - 0.03) / 0.97; return Math.sign(v) * m ** 1.15; }
}
export const tilt = new Tilt();
