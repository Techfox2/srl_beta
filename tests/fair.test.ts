import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Pyramid } from "../src/client/gfx/cans.ts";
const from = new THREE.Vector3(0.16, 1.3, 0.95), run = (p: Pyramid, sec = 3): void => { for (let i = 0; i < sec * 60; i++) p.step(1 / 60); };
describe("ten cans", () => {
  it("stand still until somebody throws", () => { const p = new Pyramid(); expect(p.cans.length).toBe(10); run(p, 5); expect(p.left).toBe(10); for (const c of p.cans) expect(c.p.distanceTo(c.home)).toBe(0); });
  it("fall when the row under them goes", () => { const p = new Pyramid(); p.toss(from, new THREE.Vector3(0.02, 1.09, -1.57), 0.34); run(p); expect(p.left).toBeLessThan(6); expect(p.still).toBe(true); for (const c of p.cans) expect(Number.isFinite(c.p.x + c.p.y + c.p.z + c.q.w)).toBe(true); });
  it("stay where they are when the ball goes past", () => { const p = new Pyramid(); p.toss(from, new THREE.Vector3(0.6, 1.5, -1.57), 0.34); run(p); expect(p.left).toBe(10); p.reset(); expect(p.ball.live).toBe(false); });
  it("can all be cleared with three good balls, and not with one", () => { let won = 0, first = 0; for (let k = 0; k < 12; k++) { const p = new Pyramid(); for (let b = 0; b < 3; b++) { const on = p.cans.filter((c) => !c.gone); if (!on.length) break; const low = on.reduce((a, c) => (c.p.y < a.p.y - 0.03 || (Math.abs(c.p.y - a.p.y) < 0.03 && Math.abs(c.p.x) < Math.abs(a.p.x)) ? c : a)); p.toss(from, new THREE.Vector3(low.p.x + (k - 6) * 0.004, low.p.y + 0.02, -1.57), 0.34); run(p); if (!b && !p.left) first++; } if (!p.left) won++; } expect(won).toBeGreaterThan(3); expect(first).toBeLessThan(4); });
});
