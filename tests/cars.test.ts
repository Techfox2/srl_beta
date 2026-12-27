import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { BufferGeometry } from "three";
import { BODIES, bodyOf, CARS, cleanBodies, GUESTS, specOf } from "../src/sim/cars.ts";
import { inflate, unpackMesh } from "../src/client/gfx/carfile.ts";

type Part = { id: string; lod: number; cls: number; g: BufferGeometry };
/** Every body of every class. The second and third stand on the wheels of the first. */
const ALL = Object.keys({ ...CARS, ...GUESTS }).flatMap((c) => (BODIES[c] ?? [0]).map((_, i) => bodyOf(c, i)));
describe.each(ALL)("the %s model", (id) => {
  const parts: Part[] = [], base = id.replace(/-[bc]$/, ""), spec = specOf(base)!; let left = 0, head: { car: string; wheelAt: number[]; driver: number[] };
  beforeAll(async () => {
    const b = new Uint8Array(readFileSync(new URL(`../src/client/assets/cars/${id}.bin`, import.meta.url))), n = new DataView(b.buffer, b.byteOffset).getUint32(4, true), h = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))); head = h;
    expect(new TextDecoder().decode(b.subarray(0, 4))).toBe("SRL1"); const d = await inflate(b.slice(8 + n)); let o = 0;
    for (const [mesh, lod, cls, nv, ni] of h.meshes) { const r = unpackMesh(d, o, nv, ni, String(mesh).startsWith("w") ? h.wheel : h.mats); o = r.next; parts.push({ id: mesh, lod, cls, g: r.g }); } left = d.length - o;
  });
  const box = (f: (p: Part) => boolean) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const p of parts.filter(f)) { const a = p.g.getAttribute("position"); for (let i = 0; i < a.count; i++) [a.getX(i), a.getY(i), a.getZ(i)].forEach((v, k) => { b[k] = Math.min(b[k]!, v); b[k + 3] = Math.max(b[k + 3]!, v); }); } return b as [number, number, number, number, number, number]; };
  it("reads to the last byte, and no face points at a missing corner", () => { expect(left).toBe(0); for (const p of parts) { const n = p.g.getAttribute("position").count, ix = p.g.getIndex()!; let top = 0; for (let i = 0; i < ix.count; i++) top = Math.max(top, ix.getX(i)); expect(top).toBeLessThan(n); } });
  // A corner of a grille and one of a lamp in the same triangle: what lies between them would shine like every lamp there is.
  it("has triangles of one material each", () => { for (const p of parts) { const m = p.g.getAttribute("aMat").array, c = p.g.getAttribute("aCol").array, ix = p.g.getIndex()!.array, of = (v: number) => m[v * 4 + 2]! * 256 + c[v * 4 + 3]!; let mixed = 0; for (let i = 0; i < ix.length; i += 3) if (of(ix[i]!) !== of(ix[i + 1]!) || of(ix[i]!) !== of(ix[i + 2]!)) mixed++; expect(mixed, `${p.id} ${p.lod}`).toBe(0); } });
  it("is as big as the physics says", () => { const b = box((p) => p.id === "body"); expect(Math.abs((b[5] - b[2]) / 2 / spec.hz - 1)).toBeLessThan(0.12); expect(Math.max(-b[0], b[3])).toBeLessThan(spec.hx + 0.16); expect(b[1]).toBeGreaterThan(0.015); });
  it.runIf(id !== base)("brings no wheels of its own", () => expect(parts.some((p) => p.id.startsWith("w"))).toBe(false));
  it.runIf(id === base)("has wheels of the right size", () => { for (const [w, r] of [["wf", spec.rf], ["wr", spec.rr]] as const) for (const lod of [0, 1]) { const b = box((p) => p.id === w && p.lod === lod); expect(Math.abs((b[4] - b[1]) / 2 - r)).toBeLessThan(0.012); } });
  it("gets lighter with distance", () => { const tri = (f: (p: Part) => boolean) => parts.filter(f).reduce((n, p) => n + p.g.getIndex()!.count / 3, 0), a = tri((p) => p.id === "body"), b = tri((p) => p.id === "far" && p.lod === 0), c = tri((p) => p.id === "far" && p.lod === 1); expect(a).toBeLessThan(80000); expect(b).toBeLessThan(a * 0.4); expect(c).toBeLessThan(b * 0.4); expect(head.car).toBe(id); });
});
describe("the choice of a body", () => {
  it("has a name and a sentence for each, and falls back to the first", () => { for (const [car, B] of Object.entries(BODIES)) { expect(CARS[car]).toBeDefined(); expect(new Set(B.map(([n]) => n)).size).toBe(B.length); expect(bodyOf(car, 0)).toBe(car); expect(bodyOf(car, 1)).toBe(`${car}-b`); expect(bodyOf(car, 99)).toBe(car); } expect(bodyOf("volt", 2)).toBe("volt"); });
  it("takes from others only what exists", () => { expect(cleanBodies({ gt: 2, stock: 7, proto: "1", cup: 1, __proto__: { gt: 1 } })).toEqual({ gt: 2 }); for (const x of [null, "gt", 4, [1]]) expect(cleanBodies(x)).toEqual({}); });
});
