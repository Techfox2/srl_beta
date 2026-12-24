import { describe, expect, it } from "vitest";
import { CLOSING, DONE, FALL, OUTLINE, reveal } from "../src/client/gfx/arrival.ts";
import { Swarm } from "../src/client/gfx/swarm.ts";

describe("the arrival", () => {
  it("shows nothing before the beam lands, then outlines, then the car", () => { expect(reveal(-1)).toBe(0); expect(reveal(FALL)).toBe(0); expect(OUTLINE).toBeGreaterThan(FALL); expect(reveal(CLOSING)).toBeCloseTo(1); expect(reveal(DONE)).toBe(2); expect(reveal(99)).toBe(2); let last = 0; for (let s = 0; s < DONE; s += 0.05) { expect(reveal(s)).toBeGreaterThanOrEqual(last); last = reveal(s); } });
  it("is over before the lights of an online race begin", () => expect(1 + DONE).toBeLessThan(4.7));
});
describe("the particles", () => {
  it("are asked for once before anybody needs them, and then only while they show", () => { const w = new Swarm(); expect(w.on).toBe(false); expect(w.due).toBe(true); w.set(0, 100, 50); expect(w.due).toBe(false); w.form = 0.5; expect(w.on && w.due).toBe(true); w.form = 1; w.gone = 1; expect(w.on).toBe(false); });
});
