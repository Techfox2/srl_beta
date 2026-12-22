import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { BufferGeometry } from "three";
import { CARS } from "../src/sim/cars.ts";
import { inflate, unpackMesh } from "../src/client/gfx/carfile.ts";

type Part = { id: string; lod: number; cls: number; g: BufferGeometry };
describe.each(Object.keys(CARS))("the %s model", (id) => {
  const parts: Part[] = [], spec = CARS[id]!; let left = 0, head: { car: string; wheelAt: number[]; driver: number[] };
  beforeAll(async () => {
    const b = new Uint8Array(readFileSync(new URL(`../src/client/assets/cars/${id}.bin`, import.meta.url))), n = new DataView(b.buffer, b.byteOffset).getUint32(4, true), h = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))); head = h;
    expect(new TextDecoder().decode(b.subarray(0, 4))).toBe("SRL1"); const d = await inflate(b.slice(8 + n)); let o = 0;
    for (const [mesh, lod, cls, nv, ni] of h.meshes) { const r = unpackMesh(d, o, nv, ni, String(mesh).startsWith("w") ? h.wheel : h.mats); o = r.next; parts.push({ id: mesh, lod, cls, g: r.g }); } left = d.length - o;
  });
  const box = (f: (p: Part) => boolean) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const p of parts.filter(f)) { const a = p.g.getAttribute("position"); for (let i = 0; i < a.count; i++) [a.getX(i), a.getY(i), a.getZ(i)].forEach((v, k) => { b[k] = Math.min(b[k]!, v); b[k + 3] = Math.max(b[k + 3]!, v); }); } return b as [number, number, number, number, number, number]; };
  it("reads to the last byte, and no face points at a missing corner", () => { expect(left).toBe(0); for (const p of parts) { const n = p.g.getAttribute("position").count, ix = p.g.getIndex()!; let top = 0; for (let i = 0; i < ix.count; i++) top = Math.max(top, ix.getX(i)); expect(top).toBeLessThan(n); } });
  it("is as big as the physics says", () => { const b = box((p) => p.id === "body"); expect(Math.abs((b[5] - b[2]) / 2 / spec.hz - 1)).toBeLessThan(0.12); expect(Math.max(-b[0], b[3])).toBeLessThan(spec.hx + 0.16); expect(b[1]).toBeGreaterThan(0.015); });
  it("has wheels of the right size", () => { for (const [w, r] of [["wf", spec.rf], ["wr", spec.rr]] as const) for (const lod of [0, 1]) { const b = box((p) => p.id === w && p.lod === lod); expect(Math.abs((b[4] - b[1]) / 2 - r)).toBeLessThan(0.012); } });
  it("gets lighter with distance", () => { const tri = (f: (p: Part) => boolean) => parts.filter(f).reduce((n, p) => n + p.g.getIndex()!.count / 3, 0), a = tri((p) => p.id === "body"), b = tri((p) => p.id === "far" && p.lod === 0), c = tri((p) => p.id === "far" && p.lod === 1); expect(a).toBeLessThan(80000); expect(b).toBeLessThan(a * 0.4); expect(c).toBeLessThan(b * 0.4); expect(head.car).toBe(id); });
});
