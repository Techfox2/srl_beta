import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { openBag, type Bag } from "../src/client/gfx/bag.ts";
import { Actor, DOES, type Role } from "../src/client/gfx/cast.ts";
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

/** The people of the opening. They used to have hair out of see-through strips, and from behind one looked into their heads. */
describe.each<Role>(["dad", "mum", "doctor", "gus", "voice"])("%s in the opening", (role) => {
  let b: Bag<Record<string, unknown>>; beforeAll(async () => { b = await open(`cast-${role}.bin`); }); afterAll(() => { vi.unstubAllGlobals(); });
  it("has hair that is closed all the way round", () => { const i = b.i("hair.i"), n = b.f("hair.p").length / 3, e = new Map<number, number>(); corners(i, n); for (let t = 0; t < i.length; t += 3) for (let k = 0; k < 3; k++) { const a = i[t + k]!, c = i[t + ((k + 1) % 3)]!; e.set(a * n + c, (e.get(a * n + c) ?? 0) + 1); } /* Every edge is walked as often one way as the other. */ let holes = 0; for (const [k, c] of e) if (e.get((k % n) * n + Math.floor(k / n)) !== c) holes++; expect(holes).toBe(0); expect(i.length / 3).toBeGreaterThan(1000); });
  it("has a face that can do everything it is asked to", () => { const n = b.f("skin.p").length; for (const d of DOES) { expect(b.has(`skin.${d}`), d).toBe(true); const m = b.f(`skin.${d}`); expect(m.length).toBe(n); let most = 0; for (let i = 0; i < n; i += 3) most = Math.max(most, Math.hypot(m[i]!, m[i + 1]!, m[i + 2]!)); expect(most, d).toBeGreaterThan(0.002); expect(most, d).toBeLessThan(0.06); } });
  it("stays small", () => { expect(statSync(url(`cast-${role}.bin`)).size).toBeLessThan(200_000); let t = 0; for (const id of ["skin", "hands", "eyes", "brow", "teeth", "hair", "wear"]) { const i = b.i(`${id}.i`); corners(i, b.f(`${id}.p`).length / 3); t += i.length / 3; } expect(t).toBeLessThan(26_500); });
  it("is solid: nothing on them can be seen through", async () => {
    vi.stubGlobal("fetch", async () => new Response(readFileSync(url(`cast-${role}.bin`)))); const a = new Actor(role); await a.ready; expect(a.there).toBe(true); a.mood = 0.6; a.shut = 1; for (let i = 0; i < 40; i++) a.update(0.05, new THREE.Vector3(0, 1.3, -2));
    let n = 0; a.group.traverse((o) => { const m = (o as THREE.SkinnedMesh).material as THREE.MeshStandardMaterial | undefined; if (!m) return; n++; expect([m.transparent, m.opacity, m.alphaTest, m.alphaToCoverage, m.depthWrite, m.map], o.name).toEqual([false, 1, 0, false, true, null]); }); expect(n).toBe(7);
    const skin = a.group.children.find((o) => o.name === "skin") as THREE.SkinnedMesh; expect(skin.morphTargetInfluences).toHaveLength(DOES.length); expect(skin.morphTargetInfluences![DOES.indexOf("blink")]).toBe(1); a.dispose();
  });
});
it("needs less than a megabyte for all five of them", () => { const all = readdirSync(new URL(".", url("x"))).filter((f) => f.startsWith("cast-")); expect(all.filter((f) => f.endsWith(".webp")).sort()).toEqual(["cast-teeth.webp", "cast-tongue.webp"]); expect(all.reduce((s, f) => s + statSync(url(f)).size, 0)).toBeLessThan(1_000_000); });
