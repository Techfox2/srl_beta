import { describe, expect, it } from "vitest";
import { besideAt, CLOSING, DONE, FALL, OUTLINE, reveal } from "../src/client/gfx/arrival.ts";
import { awayFrom, EDGE, frontAt, wheelReveal } from "../src/client/gfx/carmat.ts";
import { bristles, PAIRS } from "../src/client/gfx/ink.ts";
import { Swarm } from "../src/client/gfx/swarm.ts";
import { CARS } from "../src/sim/cars.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";

describe("the arrival", () => {
  it("shows nothing before the beam lands, then outlines, then the car", () => { expect(reveal(-1)).toBe(0); expect(reveal(FALL)).toBe(0); expect(OUTLINE).toBeGreaterThan(FALL); expect(reveal(CLOSING)).toBeCloseTo(1); expect(reveal(DONE)).toBe(2); expect(reveal(99)).toBe(2); let last = 0; for (let s = 0; s < DONE; s += 0.05) { expect(reveal(s)).toBeGreaterThanOrEqual(last); last = reveal(s); } });
  // The torn edge reaches 0.58 m to either side of the front, the first outlines hang back by up to 0.8 m.
  it("begins in the middle of the floor and ends beyond the last wing of every car", () => {
    expect(EDGE.solid[0] + 0.58).toBeLessThan(awayFrom(0, 0, 0)); expect(EDGE.lines[0]).toBeLessThan(0); expect(awayFrom(0, 0.5, 0)).toBeLessThan(awayFrom(0, 1.1, 0)); expect(awayFrom(0, 0, -2)).toBe(awayFrom(0, 0, 2));
    for (const c of Object.values(CARS)) { const last = awayFrom(c.hx, c.id === "kart" ? 0.9 : 1.2, c.hz + Math.abs(c.boxZ)); expect(last, c.id).toBeLessThan(EDGE.solid[1] - 0.58); expect(last, c.id).toBeLessThan(EDGE.lines[1] - 0.8); }
  });
  it("lets the wheels wait until it gets to them", () => { const far = awayFrom(0.8, 0.33, 1.7); expect(wheelReveal(0.2, far)).toBe(0); expect(wheelReveal(1, far)).toBeGreaterThan(0.75); expect(wheelReveal(2, far)).toBe(2); let last = 0; for (let r = 0; r <= 2; r += 0.02) { const w = wheelReveal(r, far); expect(w).toBeGreaterThanOrEqual(last - 1e-9); expect(frontAt(r) < far && r > 1 ? w < 1.5 : true).toBe(true); last = w; } });
  it("is watched from beside the car, never from inside a wall", () => {
    let close = 0; for (const b of BUILT_IN) { const t = getTrack(b.id), w = Math.min(t.hw[0]! * 0.45, 3.2); for (let p = 0; p < 21; p++) { const s = t.length - 8 - p * 8.2, d = p % 2 ? w : -w, x = besideAt(t, s, d), i = Math.round(s / t.ds) % t.n, to = Math.abs(d + x); expect(Math.sign(x)).toBe(Math.sign(d)); expect(to, b.id).toBeLessThan((x > 0 ? t.wallR : t.wallL)[i]! - 0.25); if (t.pit && t.pit.side === Math.sign(x)) expect(to, b.id).toBeLessThan(t.hw[i]! + t.pit.wall - 0.5); if (Math.abs(x) < 2.4) close++; } }
    expect(close).toBeLessThan(40);
  });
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
