import { describe, expect, it } from "vitest";
import { getTrack } from "../src/sim/catalog.ts";
import { book, compare, Example, type Lap, LapLog, lapKey, MOST, SPOTS } from "../src/client/laps.ts";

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
  it("leaves out laps that were not driven whole", () => { const l = new LapLog(1000); for (let s = 0; s < 700; s++) l.add(s, 40, 1, 0); expect(l.end(20)).toBeNull(); for (let s = 0; s < 1000; s += 4) l.add(s, 40, 1, 0); expect(l.end(25)!.v.every((v) => v === 144)).toBe(true); });
  it("keeps the best lap, and only so many of them", () => { const all: Record<string, Lap> = {}, l = (x: number): Lap => ({ t: x, v: [], p: "" }); expect(book(all, "a/gt", l(60))).toBe(true); expect(book(all, "a/gt", l(61))).toBe(false); expect(all["a/gt"]!.t).toBe(60); for (let i = 0; i < MOST; i++) book(all, `t${i}/gt`, l(50)); expect(Object.keys(all).length).toBe(MOST); expect(all).not.toHaveProperty(["a/gt"]); expect(lapKey("x", "gt", true)).toBe("x/gt/wet"); });
});
