import { describe, expect, it } from "vitest";
import { trimFor } from "../src/sim/cars.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { groove, racingLine, speedProfile } from "../src/sim/line.ts";
import { damp, SURFACE } from "../src/sim/track.ts";
import { Guide } from "../src/client/gfx/guide.ts";
import { lineFrom } from "../src/client/store.ts";
import { Race } from "../src/sim/race.ts";

describe("a wet road", () => {
  it("is slippery where the rubber lies, better beside it, and worst on the painted kerbs", () => {
    const t = getTrack("fernhallow-park"), g = groove(t), i = 400, on = damp(t, i, g[i]!, SURFACE.road), off = damp(t, i, g[i]! + 3, SURFACE.road); expect(on).toBeLessThan(0.9); expect(off).toBeGreaterThan(1.05); expect(damp(t, i, g[i]!, SURFACE.kerb)).toBeLessThan(0.9); expect(damp(t, i, 0, SURFACE.grass)).toBe(1); expect(damp(t, i, g[i]! + 2, SURFACE.road)).toBeCloseTo(damp(t, i, g[i]! - 2, SURFACE.road), 9);
  });
  it.each([["silverstone", "formula"], ["port-vellamy", "gt"], ["fernhallow-park", "gt"], ["monaco", "volt"]])("has another line at %s in a %s, and that one is quicker", (id, car) => {
    const t = getTrack(id), S = trimFor(car, "race"), wet = getLine(t, car, true), dry = getLine(t, car, false), usual = speedProfile(t, S, racingLine(t, S.hx), S.aiGrip, 0.8); expect(wet.time).toBeLessThan(usual.time); expect(wet.time).toBeGreaterThan(dry.time);
    let far = 0, n = 0, out = 0; for (let i = 0; i < t.n; i++) { if (Math.abs(wet.d[i]!) > t.hw[i]! - S.hx + 0.01) out++; if (Math.abs(dry.k[i]!) > 0.006) { far += Math.abs(wet.d[i]! - dry.d[i]!); n++; } } expect(far / n).toBeGreaterThan(0.7); expect(out).toBe(0);
  });
  it("only counts when it rains", () => { const t = getTrack("fernhallow-park"), make = (wet: boolean) => new Race(t, { car: "gt", laps: 2, seed: 1, mode: "race", damage: 0, wet, rolling: false, steward: false } as ConstructorParameters<typeof Race>[1], [{ id: "a", name: "", num: 1, look: 0 }]); expect(make(false).cars[0]!.rain).toBe(false); expect(make(true).cars[0]!.rain).toBe(true); });
});
describe("the line on the road", () => {
  it("knows the old switch", () => { expect(lineFrom(true)).toBe("full"); expect(lineFrom(false)).toBe("off"); expect(lineFrom("brake")).toBe("brake"); expect(lineFrom("sometimes")).toBeUndefined(); });
  it("shows only where to brake, or all of it, and never a brake where a car is slow", () => {
    const t = getTrack("fernhallow-park"), L = getLine(t, "gt"), r = new Race(t, { car: "gt", laps: 2, seed: 1, mode: "race", damage: 0, wet: false, rolling: false, steward: false } as ConstructorParameters<typeof Race>[1], [{ id: "a", name: "", num: 1, look: 0 }], L), c = r.cars[0]!, G = new Guide(t, L), info = (G.mesh.geometry.getAttribute("aI").array as Float32Array), hard = () => { let most = 0, seen = 0; for (let i = 0; i < info.length; i += 6) { most = Math.max(most, info[i + 1]!); seen += info[i + 2]!; } return { most, seen }; };
    // In front of the first corner, 720 m round: flat out it has to brake, at walking pace it does not.
    c.loc.s = 600; c.vx = 68; G.update(c, true, 0.016); const fast = hard(); G.update(c, false, 0.016); const only = hard(); c.vx = 12; G.update(c, false, 0.016); const crawl = hard(); expect(fast.most).toBeGreaterThan(0.6); expect(only.seen).toBeGreaterThan(1); expect(only.seen).toBeLessThan(fast.seen * 0.8); expect(crawl.seen).toBeLessThan(only.seen); G.dispose();
  });
});
