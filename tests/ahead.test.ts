/** The map of the road ahead: the right corner, the right way round, and enough road on the picture. */
import { describe, expect, it } from "vitest";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { corners, follows, next, reach } from "../src/client/ui/ahead.ts";

const of = (id: string, car = "gt") => { const t = getTrack(id); return { t, list: corners(t, getLine(t, car).v) }; };
describe("the road ahead", () => {
  it("knows the famous corners: which way, how far round, how slow", () => {
    const { t, list } = of("francorchamps"), at = (s: number) => next(list, s, t.length)!;
    const source = at(20); expect(source.corner.side).toBe(-1); expect(source.corner.turn).toBeGreaterThan(130); expect(source.corner.kind).toBe(3); expect(source.left).toBeGreaterThan(150); expect(source.left).toBeLessThan(260);
    const combes = at(1700); expect(combes.corner.side).toBe(-1); expect(combes.left).toBeGreaterThan(450); expect(combes.left).toBeLessThan(620); expect([2, 3]).toContain(combes.corner.kind);
    const pouhon = at(3400); expect(pouhon.corner.side).toBe(1); expect(pouhon.corner.turn).toBeGreaterThan(100);
  });
  it("in a corner it already shows the one after it, and over the line it goes on with the first", () => { const { t, list } = of("monza"); for (const c of list) { const n = next(list, c.a + 1, t.length)!; expect(n.corner).not.toBe(c); expect(n.left).toBeGreaterThan(0); } const last = list.filter((c) => c.kind).at(-1)!; expect(next(list, last.a + 5, t.length)!.corner).toBe(list.find((c) => c.kind)); });
  it("every circuit that turns has a next corner everywhere, and none on a bank", () => { for (const { id, kind } of BUILT_IN) { const { t, list } = of(id, kind === "oval" ? "stock" : "gt"); if (kind === "oval") { expect(list, id).toEqual([]); continue; } expect(list.filter((c) => c.kind).length, id).toBeGreaterThan(3); for (let s = 0; s < t.length; s += 100) expect(next(list, s, t.length)!.left).toBeLessThan(t.length); for (const c of list) expect(t.bowl[Math.floor(c.apex / t.ds) % t.n]).toBe(0); } }, 60000);
  it("a corner is larger on it than on the whole lap, most of all on the longest", () => { for (const id of ["nordschleife", "monza10", "francorchamps", "baku", "monaco"]) { const { t } = of(id), w = Math.max(t.bounds.maxX - t.bounds.minX, t.bounds.maxZ - t.bounds.minZ), all = 360 / w, near = 312 / reach(45, 200); expect(near / all, id).toBeGreaterThan(id === "monaco" ? 1.6 : 3); if (id === "nordschleife") expect(near / all).toBeGreaterThan(8); } });
  it("shows more road at speed, and always as far as the next corner if it isn't a kilometre away", () => { expect(reach(90, 0)).toBeGreaterThan(reach(30, 0) * 1.8); for (const left of [50, 300, 700]) expect(reach(20, left)).toBeGreaterThan(left); expect(reach(100, 5000)).toBeLessThanOrEqual(950); });
  it("decides by itself where it helps", () => { const T = (id: string) => getTrack(id); expect(follows("auto", T("nordschleife"), false)).toBe(true); expect(follows("auto", T("fernhallow-park"), false)).toBe(true); expect(follows("auto", T("nuremberg"), false)).toBe(false); expect(follows("auto", T("nuremberg"), true)).toBe(true); expect(follows("auto", T("larkmoor-superspeedway"), true)).toBe(false); expect(follows("whole", T("nordschleife"), false)).toBe(false); expect(follows("ahead", T("nuremberg"), false)).toBe(true); expect(follows("off", T("nordschleife"), true)).toBe(false); });
});
