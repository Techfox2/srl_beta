import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { bundle } from "../src/client/gfx/spare.ts";
import { pane, sweep } from "../src/client/gfx/street.ts";

const cube = (x: number, o: THREE.MeshStandardMaterialParameters = {}): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xff0000, roughness: 0.8, ...o })); m.position.x = x; return m; };
const faces = (o: THREE.Object3D): number => { let n = 0; o.traverse((q) => { const g = (q as THREE.Mesh).geometry; if (g) n += (g.index?.count ?? g.attributes.position!.count) / 3; }); return n; };

describe("things that never move", () => {
  it("become one, in their places and colours", () => {
    const g = new THREE.Group(); g.add(cube(0), cube(5, { color: 0x0000ff }), cube(9)); bundle(g); expect(g.children.length).toBe(1); expect(faces(g)).toBe(36);
    const m = g.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; m.geometry.computeBoundingBox(); expect(m.geometry.boundingBox!.max.x).toBeCloseTo(9.5); expect(m.material.vertexColors).toBe(true); const c = m.geometry.attributes.color!, blue = [...Array(c.count).keys()].filter((i) => c.getZ(i) > 0.9).length; expect(blue).toBe(36);
  });
  it("leave everything alone that is lit, see-through, patterned, different or still needed", () => {
    const g = new THREE.Group(), kept = cube(1), own = cube(2, { roughness: 0.3 }), lit = cube(3, { emissive: 0xffffff }), glass = cube(4, { transparent: true }), art = cube(5, { map: new THREE.Texture() }); own.name = "own"; g.add(kept, own, lit, glass, art, cube(6), cube(7)); bundle(g, new Set([kept]));
    for (const q of [kept, own, lit, glass, art]) expect(q.parent, q.name).toBe(g); expect(g.children.length).toBe(6);
  });
  it("can be cut finer for light at the corners", () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial())); bundle(g, new Set(), 0.5); expect(faces(g)).toBeGreaterThan(100); const p = (g.children[0] as THREE.Mesh).geometry.attributes.position!, a = new THREE.Vector3(), b = new THREE.Vector3(); for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); expect(a.distanceTo(b)).toBeLessThan(0.75); } });
});
describe("the window", () => {
  // Places are written into these shaders as numbers. A minus before a negative number is two of them, and the whole pane stays black.
  it("has no number with two signs", () => { for (const s of [pane().fragmentShader, sweep().material.fragmentShader]) { expect(s).not.toMatch(/--/); expect(s).not.toMatch(/undefined|NaN|\[object/); let d = 0; for (const c of s) { if (c === "{") d++; if (c === "}") d--; } expect(d).toBe(0); } });
  it("shows plain weather until there is something to see", () => { const U = pane().uniforms; expect(U.on!.value).toBe(0); for (const k of ["tF", "tM", "tN", "tC"]) expect((U[k]!.value as THREE.DataTexture).isDataTexture).toBe(true); });
});
describe("the crowd's voices", () => {
  it("go round without a seam", async () => {
    const { endless } = await import("../src/client/audio/synth.ts"), rate = 1000, d = Float32Array.from({ length: 5300 }, (_, i) => Math.sin(i / 7)), buf = (n: number, x = new Float32Array(n)) => ({ length: n, sampleRate: rate, getChannelData: () => x }), ctx = { createBuffer: (_: number, n: number) => buf(n) } as unknown as BaseAudioContext;
    const o = endless(ctx, buf(d.length, d) as unknown as AudioBuffer).getChannelData(0); expect(o.length).toBe(4700); expect(Math.abs(o[0]! - o[4699]!)).toBeLessThan(0.2); expect(o[2000]).toBe(d[2000]);
  });
});
