import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { openBag, type Bag } from "../src/client/gfx/bag.ts";
import { driverFrom, newDriver } from "../src/client/store.ts";

const url = (n: string) => new URL(`../src/client/assets/people/${n}`, import.meta.url), open = (n: string) => openBag<Record<string, unknown>>(new Uint8Array(readFileSync(url(n))), n);
const span = (a: Float32Array, k: number) => { let lo = 1e9, hi = -1e9; for (let i = k; i < a.length; i += 3) { lo = Math.min(lo, a[i]!); hi = Math.max(hi, a[i]!); } return [lo, hi] as const; };
const corners = (i: Uint16Array, points: number) => { let top = 0; for (const x of i) top = Math.max(top, x); expect(i.length % 3).toBe(0); expect(top).toBeLessThan(points); };

describe.each(["suit-slim", "suit-medium", "suit-broad", "seat-sit", "seat-lie"])("the %s model", (id) => {
  let b: Bag<Record<string, unknown>>; beforeAll(async () => { b = await open(`${id}.bin`); });
  const levels = id.startsWith("seat") ? ["m0", "m1", "m2", "m3"] : ["m0", "m1", "m2"];
  it("gets at least two and a half times lighter from level to level, with sound triangles", () => { let last = Infinity; for (const m of levels) { const p = b.f(`${m}.p`), i = b.i(`${m}.i`); corners(i, p.length / 3); expect(i.length).toBeLessThan(last / 2.5); last = i.length; } expect(last / 3).toBeLessThan(1500); });
  it("hangs every point on its bones", () => { for (const m of levels) { const i = b.b(`${m}.bi`), w = b.b(`${m}.bw`); for (let q = 0; q < w.length; q += 4) { const s = w[q]! + w[q + 1]! + w[q + 2]! + w[q + 3]!; expect(s).toBeGreaterThan(240); expect(Math.max(i[q]!, i[q + 1]!, i[q + 2]!, i[q + 3]!)).toBeLessThan(19); } } });
  it("is the size of a person", () => { const [lo, hi] = span(b.f("m0.p"), 1); if (id.startsWith("suit")) { expect(lo).toBeGreaterThan(-0.03); expect(lo).toBeLessThan(0.03); expect(hi).toBeGreaterThan(1.4); expect(hi).toBeLessThan(1.65); } else expect(hi - lo).toBeLessThan(1.3); });
});
describe("the heads", () => {
  let b: Bag<Record<string, unknown>>; beforeAll(async () => { b = await open("heads.bin"); });
  it("has twelve faces that really differ", () => { for (let a = 0; a < 12; a++) { const A = b.f(`face${a}`); expect(A.length).toBe(b.f("face").length); for (let c = a + 1; c < 12; c++) { const C = b.f(`face${c}`); let d = 0; for (let i = 0; i < A.length; i += 3) d = Math.max(d, Math.hypot(A[i]! - C[i]!, A[i + 1]! - C[i + 1]!, A[i + 2]! - C[i + 2]!)); expect(d).toBeGreaterThan(0.004); } } });
  it("has eleven hair styles that point at existing pictures", () => { const h = b.meta.hair as string[]; expect(h.length).toBe(11); h.forEach((_, i) => { corners(b.i(`hair${i}.i`), b.f(`hair${i}.uv`).length / 2); expect(existsSync(url(`hair${i}.webp`))).toBe(true); }); corners(b.i("skin.i"), b.f("skin.c").length); });
});
it("turns the six drawn figures of old saves into hair styles and keeps the rest", () => {
  const d = driverFrom({ name: "Robin", figure: 3, a: "#123456" }); expect(d.style).toBe(9); expect(d.name).toBe("Robin"); expect(d.a).toBe("#123456"); expect(d.face).toBe(newDriver().face); expect("figure" in d).toBe(false); expect(driverFrom(undefined)).toEqual(newDriver()); expect(driverFrom({ ...newDriver(), style: 4 }).style).toBe(4);
});
