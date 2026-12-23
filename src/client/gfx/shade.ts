/** What every surface out there shares: noise, the grain of tarmac, soft glows, and materials that never share a program by accident. */
import * as THREE from "three";
import { clamp, mod, rng } from "../../sim/math.ts";

export const NOISE = /* glsl */ `
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return vn(p)*.5+vn(p*2.1+7.)*.28+vn(p*4.3+3.)*.14+vn(p*8.7)*.08; }`;

/** Asphalt grain: one tiling texture, R = tone, G = height. */
function grainTexture(): THREE.Texture {
  const n = 512, c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d")!, im = x.createImageData(n, n), r = rng(5);
  const f = new Float32Array(n * n); for (let i = 0; i < n * n; i++) f[i] = r();
  const g = (px: number, py: number) => f[mod(py, n) * n + mod(px, n)]!;
  for (let y = 0; y < n; y++) for (let q = 0; q < n; q++) {
    const a = (g(q, y) + g(q + 1, y) + g(q, y + 1) + g(q + 1, y + 1)) / 4, stone = g(q >> 1, y >> 1) > 0.86 ? 0.35 : 0, i = (y * n + q) * 4;
    im.data[i] = clamp(a * 150 + stone * 160 + 20, 0, 255); im.data[i + 1] = clamp(a * 200 + stone * 90, 0, 255); im.data[i + 2] = g(q >> 2, y >> 2) * 255; im.data[i + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t;
}
let made: THREE.Texture | null = null;
export const grain = (): THREE.Texture => (made ??= grainTexture());

export function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d")!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.12, "rgba(255,255,255,.55)"); g.addColorStop(0.4, "rgba(255,255,255,.12)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); return t;
}

/** Shaders here are assembled per circuit, so no two materials may share a compiled program by accident. */
let serial = 0;
export const std = (o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => { const m = new THREE.MeshStandardMaterial(o), id = `srl-world-${serial++}`; m.customProgramCacheKey = () => id; return m; };
/** Adds a mesh to the circuit and remembers to throw it away with it. */
export interface Stage { add(g: THREE.BufferGeometry, m: THREE.Material, cast?: boolean, recv?: boolean): THREE.Mesh; keep<T extends { dispose(): void }>(x: T): T; /** Adds something that is ready as it is. */ put(x: THREE.Object3D): void; uTime: { value: number } }
/** Collects flat faces for one mesh: positions with normals and whatever else each corner carries. */
export class Faces {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly idx: number[] = []; readonly more: Record<string, { size: number; v: number[] }> = {};
  constructor(more: Record<string, number> = {}) { for (const [k, size] of Object.entries(more)) this.more[k] = { size, v: [] }; }
  get count(): number { return this.pos.length / 3; }
  corner(x: number, y: number, z: number, nx: number, ny: number, nz: number, ...rest: (number[] | number)[]): number { const i = this.count; this.pos.push(x, y, z); this.nor.push(nx, ny, nz); let k = 0; for (const m of Object.values(this.more)) { const q = rest[k++]!; if (typeof q === "number") m.v.push(q); else m.v.push(...q); } return i; }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
  /** Four corners in turn, seen from outside against the clock. */ quad(a: number, b: number, c: number, d: number): void { this.idx.push(a, b, c, a, c, d); }
  done(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3)); for (const [k, m] of Object.entries(this.more)) g.setAttribute(k, new THREE.Float32BufferAttribute(m.v, m.size)); g.setIndex(this.idx); g.computeBoundingSphere(); return g; }
}
