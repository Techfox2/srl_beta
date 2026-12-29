import { describe, expect, it } from "vitest";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { leagueField, LEVELS, nerveOf, referenceLap } from "../src/sim/career.ts";
import { ahead, bendsOf, dares, guards, newDuel, urge } from "../src/sim/duel.ts";
import { Race } from "../src/sim/race.ts";

describe("bends worth fighting for", () => {
  it.each([["fernhallow-park", "gt"], ["copperbeck-ridge", "formula"], ["port-vellamy", "cup"]])("on %s the %s brakes before every one of them", (id, car) => {
    const t = getTrack(id), L = getLine(t, car), B = bendsOf(L); expect(B.length).toBeGreaterThan(3);
    for (const b of B) { const i = Math.round(b.from / t.ds) % t.n, j = Math.round(b.apex / t.ds) % t.n; expect(L.v[j]!).toBeLessThan(L.v[i]! * 0.9); /* The inside is where the line goes. */ expect(Math.sign(L.d[j]! || 1) === b.inside || Math.abs(L.d[j]!) < 2.5).toBe(true); }
    const a = ahead(L, B[1]!.from - 40, t.length)!; expect(a.i).toBe(1); expect(a.to).toBeCloseTo(40, 0);
  });
  it("finds none where nobody has to brake", () => { const t = getTrack("daytonaoval"); expect(bendsOf(getLine(t, "stock"))).toEqual([]); expect(ahead(getLine(t, "stock"), 10, t.length)).toBeNull(); });
});
describe("a driver's head", () => {
  it("goes after somebody within reach, and rests when nobody is", () => { const D = newDuel(), at = (f: number, r: number) => urge(D, 0.5, 0.8, f, r, 4000); expect(at(1, 9)).toBeGreaterThan(0.01); expect(at(1, 9)).toBeGreaterThan(at(3, 9)); expect(at(9, 9)).toBeLessThan(0); expect(at(9, 0.4)).toBeCloseTo(0, 5); });
  it("dares more with more nerve, and the longer it is stuck", () => { const share = (f: (roll: number) => boolean) => Array.from({ length: 100 }, (_, i) => f(i / 100)).filter(Boolean).length; expect(share((x) => dares(0.9, 0, x))).toBeGreaterThan(share((x) => dares(0.2, 0, x)) + 30); expect(share((x) => dares(0.2, 20, x))).toBeGreaterThan(share((x) => dares(0.2, 0, x))); expect(share((x) => guards(0.9, x))).toBeGreaterThan(share((x) => guards(0.1, x))); });
  it("has more nerve on every level, and the same names", () => {
    const F = LEVELS.map((l) => leagueField(5, 2, 1, 1, { name: "x", num: 1 }, l.at)), mean = F.map((f) => f.slice(1).reduce((a, e) => a + e.ai!.nerve, 0) / (f.length - 1)); for (let i = 1; i < mean.length; i++) expect(mean[i]!).toBeGreaterThan(mean[i - 1]! + 0.05);
    expect(nerveOf(0.5)).toBe(0); expect(F[4]!.map((e) => e.name)).toEqual(F[0]!.map((e) => e.name)); for (const f of F) for (const e of f.slice(1)) { expect(e.ai!.nerve).toBeGreaterThan(0); expect(e.ai!.nerve).toBeLessThanOrEqual(1); }
  });
});
describe("a race among them", () => {
  const run = (level: number, seed: number) => {
    const t = getTrack("fernhallow-park"), F = leagueField(seed, 2, 1, 1, { name: "x", num: 1 }, LEVELS[level]!.at); F[0]!.ai = { skill: F[9]!.ai!.skill, nerve: 0.5, steady: 0.7 }; const r = new Race(t, { car: "gt", laps: 5, seed, mode: "race", damage: 0.5, wet: false, rolling: false, steward: true }, F); r.start(); let late = 0, hard = 0;
    while (r.phase !== "done" && r.time < 600) { r.step(); for (const e of r.events) { if (e.type === "pass" && r.st[e.car]!.lap > 2) late++; if (e.type === "hit" && e.dv > 4 && r.st[e.car]!.lap > 1) hard++; } r.events.length = 0; } return { r, late, hard };
  };
  it.each([[1, 9], [3, 9]])("on level %i is still a race after the second lap, and no demolition", (level, seed) => { const { r, late, hard } = run(level, seed); expect(r.phase).toBe("done"); expect(late).toBeGreaterThan(8); expect(hard).toBeLessThan(25); expect(r.st.filter((s) => s.out).length).toBeLessThan(3); }, 60000);
  it("comes out the same every time", () => { const a = run(2, 4), b = run(2, 4); expect(a.r.order).toEqual(b.r.order); expect(a.r.cars.map((c) => [c.p.x, c.p.z])).toEqual(b.r.cars.map((c) => [c.p.x, c.p.z])); }, 60000);
  it("does not change a lap that somebody drives alone", () => { for (const [t, c] of [["fernhallow-park", "gt"], ["monza", "formula"]] as const) expect(referenceLap(t, c, false, true)).toBeCloseTo(referenceLap(t, c), 2); }, 60000);
});
