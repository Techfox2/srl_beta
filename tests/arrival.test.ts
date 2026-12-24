import { describe, expect, it } from "vitest";
import { CLOSING, DONE, FALL, OUTLINE, reveal } from "../src/client/gfx/arrival.ts";
import { bristles, PAIRS } from "../src/client/gfx/ink.ts";
import { Swarm } from "../src/client/gfx/swarm.ts";

describe("the arrival", () => {
  it("shows nothing before the beam lands, then outlines, then the car", () => { expect(reveal(-1)).toBe(0); expect(reveal(FALL)).toBe(0); expect(OUTLINE).toBeGreaterThan(FALL); expect(reveal(CLOSING)).toBeCloseTo(1); expect(reveal(DONE)).toBe(2); expect(reveal(99)).toBe(2); let last = 0; for (let s = 0; s < DONE; s += 0.05) { expect(reveal(s)).toBeGreaterThanOrEqual(last); last = reveal(s); } });
  it("is over before the lights of an online race begin", () => expect(1 + DONE).toBeLessThan(4.7));
});
describe("the brush", () => {
  const t = bristles(), { data, width: W, height: H } = t.image as { data: Uint8Array; width: number; height: number }, at = (x: number, y: number, k: number) => data[(((y + H) % H) * W + ((x + W) % W)) * 4 + k]!;
  it("covers as much as it is asked to", () => { for (const k of [0, 1]) for (const some of [0.2, 0.5, 0.8]) { let n = 0; for (let i = 0; i < W * H; i++) if (data[i * 4 + k]! / 255 > 1 - some) n++; expect(n / W / H).toBeCloseTo(some, 1); } });
  it("has no seam where it begins again, and its bristles run along the stroke", () => { let edge = 0, along = 0, across = 0; for (let y = 0; y < H; y++) { edge += Math.abs(at(-1, y, 0) - at(0, y, 0)); along += Math.abs(at(200, y, 0) - at(201, y, 0)); across += Math.abs(at(200, y, 0) - at(200, y + 1, 0)); } expect(edge).toBeLessThan(along * 3 + H); expect(across).toBeGreaterThan(along * 5); });
  it("is made once", () => { expect(bristles()).toBe(t); for (const [a, b] of PAIRS) { expect(a).not.toBe(b); expect(Math.max(a, b)).toBeLessThan(8); } });
});
describe("the strokes", () => {
  it("are asked for once before anybody needs them, and then only while they show", () => { const w = new Swarm(); expect(w.on).toBe(false); expect(w.due).toBe(true); w.set(0, 100, 50); expect(w.due).toBe(false); w.form = 0.5; expect(w.on && w.due).toBe(true); w.form = 1; w.gone = 1; expect(w.on).toBe(false); });
});
