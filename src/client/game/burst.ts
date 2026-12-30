/** How seat 21 leaves the road: a tyre with nothing left on it lets go at full speed. The road does the rest, and the physics of the race decide where it ends. */
import type { Race } from "../../sim/race.ts";
import { DT, noControls, type Vehicle } from "../../sim/vehicle.ts";

export class Burst {
  t = 0; /** 1: she leaves the road to the right. */ readonly side: 1 | -1; private flown = false; /** Seconds since she took off, -1 before. */ air = -1; private readonly r: Race; private readonly i: number;
  constructor(r: Race, i: number, side: 1 | -1) { this.r = r; this.i = i; this.side = side; const c = r.cars[i]!, w = side > 0 ? 3 : 2; c.wear[w] = 1; c.temp[w] = 190; c.spare = 9; }
  private get car(): Vehicle { return this.r.cars[this.i]!; }
  /** How long she has been lying still. */ still = 0;
  /** Which way round she goes over: the way she is sliding. */ private way = 1;
  /** Off the ground, and afterwards. She turns over at least once whatever she touches first; then the world has her; and in the end the gravel holds on to what is left. */
  private fly(c: Vehicle): void {
    const a = (this.air += DT); /* Round her own length: about any other axis a long thin thing begins to wobble instead of turning over. */ if (a < 1) { const k = DT * 16, q = c.q, X = 2 * (q.x * q.z + q.w * q.y), Y = 2 * (q.y * q.z - q.w * q.x), Z = 1 - 2 * (q.x * q.x + q.y * q.y), w = 6.8 * this.way; c.w.x += (X * w - c.w.x) * k; c.w.y += (Y * w - c.w.y) * k; c.w.z += (Z * w - c.w.z) * k; return; }
    const up = 1 - 2 * (c.q.x ** 2 + c.q.z ** 2), low = c.p.y - c.loc.h < 1.6, tired = Math.min(1, Math.max(0, (a - 3) / 4)); if (!low) return; const turn = Math.exp(-DT * (0.25 + 3.2 * tired)), v = Math.hypot(c.v.x, c.v.z), slow = Math.min(v, DT * (up > 0.8 ? 2.5 + 7 * tired : 7 + 5 * tired)); c.w.x *= turn; c.w.y *= turn; c.w.z *= turn; if (v > 0.01) { c.v.x -= (c.v.x / v) * slow; c.v.z -= (c.v.z / v) * slow; }
  }
  /** Before every step of the physics. */
  step(): void {
    const c = this.car, s = this.side, t = (this.t += DT), u = this.r.ctl[this.i]!; Object.assign(u, noControls(), { steer: t < 0.5 ? -s * 0.7 : 0, brake: t > 0.25 ? 1 : 0 }); this.still = c.speed < 0.6 && Math.hypot(c.w.x, c.w.y, c.w.z) < 0.4 ? this.still + DT : 0; if (this.air >= 0) { this.fly(c); return; }
    const v = Math.hypot(c.v.x, c.v.z); if (v < 6) return; const dx = c.v.x / v, dz = c.v.z / v; /* The bare rim bites, and the tail comes round. */ if (t > 0.12 && t < 0.75) { const want = -s * 3.1 * Math.min(1, (t - 0.12) * 4); c.w.y += (want - c.w.y) * DT * 45; } const push = t < 0.9 ? 11 : 4; c.v.x += -dz * s * push * DT; c.v.z += dx * s * push * DT; if (t > 0.3) c.dmg.susp[s > 0 ? 3 : 2] = 1;
    // Sideways, on three wheels, at more than two hundred: whichever digs in first throws her over.
    const q = c.q, fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)), along = Math.abs(fx * dx + fz * dz); if (!this.flown && t > 0.55 && (along < 0.35 || t > 1.15)) { this.flown = true; this.air = 0; c.v.y += 5.4 + Math.min(2.4, v * 0.03); const lie = -fx * dz + fz * dx; this.way = (Math.abs(lie) > 0.2 ? lie : s) > 0 ? 1 : -1; c.w.y *= 0.4; c.dmg.wingF = c.dmg.wingR = true; c.dmg.front = Math.max(c.dmg.front, 0.7); c.dmg.susp[s > 0 ? 1 : 0] = 1; }
  }
}

/** What the paper makes of a speed in km/h. */
export const fast = (v: number): string => (v >= 300 ? "more than 300 km/h" : v >= 270 ? "almost 300 km/h" : `about ${Math.round(v / 10) * 10} km/h`);
/** And of what happened: the way it was seen, whether she was in front already and whether the barrier was in the way. */
export const crashed = (o: { led: boolean; wall: boolean }): string => `Tilda Marlow ${o.led ? "had just taken" : "was about to take"} the lead when a rear tyre came apart. Her car ${o.wall ? "left the road, turned over and hit the barrier" : "spun, turned over and came to rest a long way down the road"}.`;
