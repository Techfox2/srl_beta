import { describe, expect, it } from "vitest";
import { getTrack } from "../src/sim/catalog.ts";
import { book, compare, Example, forget, type Lap, LapLog, lapKey, MOST, passing, record, SPOTS } from "../src/client/laps.ts";

const drive = (track: string, car: string): Lap => { const e = new Example(getTrack(track), car); let n = 0; while (!e.step(20000) && n++ < 200); expect(e.best).not.toBeNull(); return e.best!; };
describe("your lap as data", () => {
  const t = getTrack("fernhallow-park"), ref = drive("fernhallow-park", "stock");
  it("writes down a whole lap that adds up to its time", () => { expect(ref.v.length).toBe(SPOTS); expect(ref.p).toMatch(/^[0-9a-j]{120}$/); const sum = ref.v.reduce((a, v) => a + (t.length / SPOTS) * 3.6 / v, 0); expect(Math.abs(sum - ref.t) / ref.t).toBeLessThan(0.03); });
  it("knows the bends, and finds nothing wrong with a lap against itself", () => { const c = compare(ref, ref, t.length); expect(c.bends.length).toBeGreaterThan(3); expect(c.total).toBe(0); for (const b of c.bends) { expect(b.loss).toBe(0); expect(b.fault).toBe("bits"); } });
  it("tells braking too early from being too slow and from late power", () => {
    const c = compare(ref, ref, t.length), b = c.bends.reduce((a, x) => (ref.v[a.from]! - a.best > ref.v[x.from]! - x.best ? a : x)), at = (f: (v: number, off: number) => number): Lap => ({ ...ref, v: ref.v.map((v, i) => { const off = ((i - b.apex + SPOTS * 1.5) % SPOTS) - SPOTS / 2; return Math.round(f(v, off)); }) }), of = (l: Lap) => compare(l, ref, t.length).bends.find((x) => x.n === b.n)!, from = ((b.from - b.apex + SPOTS * 1.5) % SPOTS) - SPOTS / 2;
    const slow = of(at((v, o) => (o >= -1 && o <= 1 ? v - 14 : v))); expect(slow.fault).toBe("slow"); expect(slow.by).toBeGreaterThan(9); expect(slow.loss).toBeGreaterThan(0);
    const late = of(at((v, o) => (o > 0 && o < 7 ? v * 0.9 : v))); expect(["late", "slow"]).toContain(late.fault); const early = of({ ...ref, v: ref.v.map((v, i) => { const o = ((i - b.apex + SPOTS * 1.5) % SPOTS) - SPOTS / 2; return o >= from && o < 0 ? ref.v[(i + 2) % SPOTS]! : v; }) }); expect(early.fault).toBe("early"); expect(early.by).toBeGreaterThan(9);
  });
  it("knows when a lap came past each place, to drive against it on another day", () => {
    const at = passing(ref, t.length, 10); expect(at.length).toBeGreaterThan(t.length / 10); expect(at[0]).toBe(0); for (let i = 1; i < at.length; i++) expect(at[i]!).toBeGreaterThanOrEqual(at[i - 1]!); expect(at[Math.floor(t.length / 10)]!).toBeGreaterThan(ref.t - 1); expect(at.at(-1)).toBeCloseTo(ref.t, 2);
    const even = passing({ t: 100, v: Array.from({ length: SPOTS }, () => 144), p: "" }, 4000, 10); expect(even[100]).toBeCloseTo(25, 3); expect(even[400]).toBeCloseTo(100, 3);
  });
  it("finds the lap to beat on every circuit, in every car, dry and wet", () => {
    const l = (x: number): Lap => ({ t: x, v: [], p: "" }), S = { bests: { "a/gt": 61, "b/gt": 70, "c/gt": 80 } as Record<string, number>, laps: { "a/gt": l(60), "a/gt/wet": l(66), "c/gt/wet": l(80), "aa/gt": l(50) } as Record<string, Lap> };
    expect(record(S, "a", "gt")).toEqual({ best: 60, lap: S.laps["a/gt"] }); expect(record(S, "a", "gt", true)).toEqual({ best: 66, lap: S.laps["a/gt/wet"] }); /* From before laps were written down. */ expect(record(S, "b", "gt")).toEqual({ best: 70 }); expect(record(S, "b", "gt", true)).toEqual({ best: 0 }); /* Driven in the rain, so it says nothing about a dry road. */ expect(record(S, "c", "gt")).toEqual({ best: 0 }); expect(record(S, "a", "stock")).toEqual({ best: 0 });
    forget(S, "a"); expect(Object.keys(S.laps)).toEqual(["c/gt/wet", "aa/gt"]); expect(Object.keys(S.bests)).toEqual(["b/gt", "c/gt"]);
  });
  it("leaves out laps that were not driven whole", () => { const l = new LapLog(1000); for (let s = 0; s < 700; s++) l.add(s, 40, 1, 0); expect(l.end(20)).toBeNull(); for (let s = 0; s < 1000; s += 4) l.add(s, 40, 1, 0); expect(l.end(25)!.v.every((v) => v === 144)).toBe(true); });
  it("keeps the best lap, and only so many of them", () => { const all: Record<string, Lap> = {}, l = (x: number): Lap => ({ t: x, v: [], p: "" }); expect(book(all, "a/gt", l(60))).toBe(true); expect(book(all, "a/gt", l(61))).toBe(false); expect(all["a/gt"]!.t).toBe(60); for (let i = 0; i < MOST; i++) book(all, `t${i}/gt`, l(50)); expect(Object.keys(all).length).toBe(MOST); expect(all).not.toHaveProperty(["a/gt"]); expect(lapKey("x", "gt", true)).toBe("x/gt/wet"); });
});
