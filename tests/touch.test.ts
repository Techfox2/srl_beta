/** Steering with fingers and by turning the phone. */
import { describe, expect, it } from "vitest";
import { rollOf } from "../src/client/tilt.ts";
import { press, slide } from "../src/client/ui/thumb.ts";

const DEG = Math.PI / 180;
/** The browser's beta and gamma for a phone held upright in front of you, lying on its side (screen = 90 or 270) or not, then turned right by `turn` degrees and leaned back by `lean`. */
function held(screen: number, turn: number, lean: number): { beta: number; gamma: number } {
  const c = Math.cos(lean * DEG), a = screen * DEG, right = -Math.sin(turn * DEG) * c, up = Math.cos(turn * DEG) * c, z = Math.sin(lean * DEG);
  // "Up" as the device sees it: the picture's axes turned back onto the device.
  const x = right * Math.cos(a) + up * Math.sin(a), y = -right * Math.sin(a) + up * Math.cos(a); return { beta: Math.asin(y) / DEG, gamma: Math.atan2(-x, z) / DEG };
}
describe("tilt", () => {
  it("reads the same turn whichever way round the phone is, and at any lean", () => {
    for (const s of [0, 90, 180, 270]) for (const lean of [5, 30, 60]) for (const turn of [-40, -10, 0, 10, 40]) { const { beta, gamma } = held(s, turn, lean), r = rollOf(beta, gamma, s); expect(r.angle / DEG, `screen ${s}, lean ${lean}, turn ${turn}`).toBeCloseTo(turn, 5); expect(r.clear).toBeCloseTo(Math.cos(lean * DEG), 5); }
  });
  it("knows when the phone lies flat and says nothing useful", () => { expect(rollOf(0, 0, 90).clear).toBeLessThan(0.01); });
  it("is level for a phone on its left or right side", () => { expect(rollOf(0, -90, 90).angle).toBeCloseTo(0, 6); expect(rollOf(0, 90, 270).angle).toBeCloseTo(0, 6); });
});
describe("thumbs", () => {
  it("a pedal gives full from its middle up and at least a fifth when touched", () => { expect(press(100, 100, 300)).toBe(1); expect(press(200, 100, 300)).toBe(1); expect(press(250, 100, 300)).toBeCloseTo(0.6, 6); expect(press(300, 100, 300)).toBeCloseTo(0.2, 6); expect(press(400, 100, 300)).toBeCloseTo(0.2, 6); expect(press(20, 100, 300)).toBe(1); });
  it("steers from where the thumb came down and never past full lock", () => { const f = { x: 200, x0: 200 }; expect(slide(f, 80)).toBe(0); f.x = 160; expect(slide(f, 80)).toBeLessThan(0); f.x = 280; expect(slide(f, 80)).toBe(1); f.x = 400; expect(slide(f, 80)).toBe(1); });
  it("turning back works at once after sliding too far", () => { const f = { x: 400, x0: 200 }; slide(f, 80); f.x = 360; const v = slide(f, 80); expect(v).toBeLessThan(0.5); expect(v).toBeGreaterThan(0); f.x = 320; expect(slide(f, 80)).toBeCloseTo(0, 6); });
});
