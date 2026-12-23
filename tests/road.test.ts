import { describe, expect, it } from "vitest";
import { newAi } from "../src/sim/ai.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Race } from "../src/sim/race.ts";
import { LAKE, PLACES, ROAD } from "../src/sim/road.ts";

describe("the road behind the last stand", () => {
  const t = getTrack(ROAD);
  it("is in no list and has no pits", () => { expect(BUILT_IN.some((x) => x.id === ROAD.id)).toBe(false); expect(t.pit).toBeNull(); });
  it("passes the water, the kart track and the street in that order, and ends before it closes", () => { expect(PLACES.start).toBeLessThan(PLACES.lead); expect(PLACES.lead).toBeLessThan(PLACES.lake - LAKE.long); expect(PLACES.lake + LAKE.long).toBeLessThan(PLACES.hut); expect(PLACES.hut).toBeLessThan(PLACES.street[0]); expect(PLACES.house).toBeGreaterThan(PLACES.street[0]); expect(PLACES.house).toBeLessThan(PLACES.street[1]); expect(PLACES.street[1]).toBeLessThan(t.length - 200); });
  it("can be driven in the dark without leaving it", () => { for (let i = 0; i < t.n; i++) { expect(Math.abs(t.grade[i]!)).toBeLessThan(0.09); expect(Math.abs(t.k[i]!)).toBeLessThan(1 / 80); } const r = new Race(t, { car: "gt", laps: 9, seed: 1, mode: "practice", damage: 0, wet: false, rolling: false, steward: false }, [{ id: "a", name: "", num: 0, look: 0 }], getLine(t, "gt", false, "practice")); r.put(0, PLACES.start, 0, 0); r.ai[0] = newAi(1, -1.6, 0.4, 1); const c = r.cars[0]!; let n = 0, off = 0; while (c.loc.s < PLACES.house && n++ < 240 * 200) { r.step(); if (Math.abs(c.loc.d) > t.hw[0]!) off++; } expect(c.loc.s).toBeGreaterThanOrEqual(PLACES.house); expect(off).toBeLessThan(240); });
});
