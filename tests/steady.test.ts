/** Holding the frame rate: what the picture gives up, and when it gets it back. */
import { expect, it } from "vitest";
import { allowed, every, Steady } from "../src/client/steady.ts";

/** Runs for so many seconds. cost: seconds one picture takes at a share of the resolution. The screen shows it at its next refresh. */
function drive(T: Steady, screen: number, sec: number, cost: (a: number) => number, rate: number | null = null): { sizes: number; simpler: number } {
  const turns = every(screen, rate), out = { sizes: 0, simpler: 0 }; for (let t = 0; t < sec; ) { const dt = Math.max(turns, Math.ceil(cost(T.adapt) / screen - 1e-6)) * screen; t += dt; const v = T.step(dt, allowed(screen, turns)); if (v === "size") out.sizes++; if (v === "simpler") out.simpler++; } return out;
}
it("a fast screen is no reason to blur the picture: 72 a second on a screen for 144 are fine", () => { const T = new Steady(0.6, false); expect(drive(T, 1 / 144, 600, (a) => 0.004 + 0.009 * a * a)).toEqual({ sizes: 0, simpler: 0 }); expect(T.adapt).toBe(1); });
it("gives up some resolution when pictures come late, and no more than it takes", () => { const T = new Steady(0.6, false); drive(T, 1 / 60, 30, (a) => 0.003 + 0.018 * a * a); expect(T.adapt).toBeLessThan(0.9); expect(T.adapt).toBeGreaterThan(0.7); });
it("on the edge it does not go up and down for a whole race", () => { const T = new Steady(0.6, false), cost = (a: number): number => 0.003 + 0.0145 * a * a; const first = drive(T, 1 / 60, 300, cost).sizes, later = drive(T, 1 / 60, 900, cost).sizes; expect(first).toBeLessThan(20); expect(later).toBeLessThan(14); });
it("comes back up once the hard part is over", () => { const T = new Steady(0.6, false); drive(T, 1 / 60, 20, (a) => 0.003 + 0.022 * a * a); expect(T.adapt).toBeLessThan(0.9); drive(T, 1 / 60, 180, (a) => 0.002 + 0.01 * a * a); expect(T.adapt).toBe(1); });
it("takes the resolution back if dots are not to blame, and a phone goes to half the pace", () => { const T = new Steady(0.6, true); drive(T, 1 / 60, 12, () => 0.024, 60); expect(T.adapt).toBe(1); expect(T.half).toBe(true); });
it("asks for a simpler picture only at the smallest resolution", () => { const T = new Steady(0.6, false); expect(drive(T, 1 / 60, 60, (a) => 0.01 + 0.09 * a * a).simpler).toBeGreaterThan(0); expect(T.adapt).toBe(0.6); });
