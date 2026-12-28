/** What every surface out there shares: noise, the grain of tarmac, soft glows, and materials that never share a program by accident. */
import * as THREE from "three";
import { clamp, mod, rng } from "../../sim/math.ts";
import { lean } from "../path.ts";
import { simple } from "./lean.ts";
import { again } from "./photo.ts";
import { cut } from "./tiles.ts";

/**
 * `vn` is soft noise, `fb` four layers of it. Both read a picture of chance instead of rolling dice for every dot: between two of its dots the graphics chip mixes for free, and a curve on the way there makes it soft.
 * On a PC `fb` lays the layers over each other on the spot, a phone gets them as one finished picture, which also stays calm in the distance.
 */
export const NOISE = /* glsl */ `
uniform highp sampler2D uNoise;
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); return textureLod(uNoise,(i+f*f*(3.-2.*f)+.5)/256.,0.).r; }
${lean ? "uniform highp sampler2D uLayers; float fb(vec2 p){ return texture2D(uLayers,p/64.).r; }" : "float fb(vec2 p){ return vn(p)*.5+vn(p*2.1+7.)*.28+vn(p*4.3+3.)*.14+vn(p*8.7)*.08; }\n// The same with one look instead of four, for whatever fills the picture. The second number says how far away it is: finely(slopes) plus the logarithm of the scale.\nuniform highp sampler2D uLayers; float fq(vec2 p,float l){ return textureLod(uLayers,p/64.,l).r; } float finely(vec2 a,vec2 b){ return .25*log2(dot(a,a)*dot(b,b)+1e-18)+4.; }"}`;
/** A floor shines when the light comes in flat, and a meadow doesn't: its blades stand in each other's shade. Without this grass turns into sand in the evening. `k`: how much of the ground is grown over, 0 to 1. */
export const DULL = (k: string): string => `{ float dull_=1.-.9*(${k}); reflectedLight.directSpecular*=dull_; reflectedLight.indirectSpecular*=dull_; }`;
/** The same soft noise as `vn` in the shaders, for everything that has to stand where a shader says so. */
let dice: Float32Array | null = null;
export function vn(x: number, y: number): number { if (!dice) { const r = rng(23); dice = Float32Array.from({ length: 256 * 256 }, () => r()); } const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), at = (a: number, b: number): number => dice![(b & 255) * 256 + (a & 255)]!; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }
/** What every shader with NOISE in it needs. The pictures are made once and stay. */
export const CHANCE: { uNoise: { value: THREE.Texture | null }; uLayers: { value: THREE.Texture | null } } = { uNoise: { value: null }, uLayers: { value: null } };
function chance(): typeof CHANCE {
  if (!CHANCE.uNoise.value) { const r = rng(23), d = Uint16Array.from({ length: 256 * 256 }, () => THREE.DataUtils.toHalfFloat(r())), t = new THREE.DataTexture(d, 256, 256, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; CHANCE.uNoise.value = t; }
  return CHANCE;
}
/** Paints the four layers into one picture that repeats after 64 steps, 16 dots to the step. Red and green are two different ones, blue is a single layer. The graphics chip does it in the blink of an eye. */
export function layers(r: THREE.WebGLRenderer): void {
  if (CHANCE.uLayers.value) return; const to = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
  const m = new THREE.ShaderMaterial({ uniforms: { uNoise: chance().uNoise }, depthTest: false, toneMapped: false, vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: `varying vec2 v; uniform highp sampler2D uNoise; float c(vec2 i,float k,float o){ return texelFetch(uNoise,ivec2(mod(mod(i,k)+o,256.)),0).r; }
    float w(float k,float o){ vec2 p=v*k,i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(c(i,k,o),c(i+vec2(1,0),k,o),f.x),mix(c(i+vec2(0,1),k,o),c(i+vec2(1,1),k,o),f.x),f.y); } void main(){ gl_FragColor=vec4(w(64.,0.)*.5+w(134.,7.)*.28+w(275.,3.)*.14+w(557.,11.)*.08,w(64.,101.)*.5+w(134.,57.)*.28+w(275.,33.)*.14+w(557.,61.)*.08,w(64.,171.),1.); }` });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), s = new THREE.Scene(); q.frustumCulled = false; s.add(q); const paint = (): void => { const old = r.getRenderTarget(); r.setRenderTarget(to); r.render(s, new THREE.Camera()); r.setRenderTarget(old); m.dispose(); q.geometry.dispose(); }; paint(); again(to, paint); CHANCE.uLayers.value = to.texture;
}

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
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = lean ? 2 : 8; t.colorSpace = THREE.NoColorSpace; return t;
}
let made: THREE.Texture | null = null;
export const grain = (): THREE.Texture => (made ??= grainTexture());

export function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d")!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.12, "rgba(255,255,255,.55)"); g.addColorStop(0.4, "rgba(255,255,255,.12)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); return t;
}

/** Which line asked for a material. Only for the measuring tools in development. */
const whence = (): string => /\/(\w+)\.ts\S*?:(\d+):\d+\)?$/m.exec((new Error().stack ?? "").split("\n").slice(3).join("\n"))?.slice(1, 3).join(":") ?? "";
/** Shaders here are assembled per circuit, so no two materials may share a compiled program by accident. */
let serial = 0;
/** What is rough mirrors the surroundings so blurred that it is the same light it gets from them anyway. So they are asked once for every dot instead of twice. */
const SOAKED = "irradiance += getIBLIrradiance( geometryNormal );", MIRRORED = "vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );";
export const matteMaps = (): string => { const c = THREE.ShaderChunk.lights_fragment_maps; if (!c.includes(SOAKED) || !c.includes(MIRRORED)) throw new Error("three.js has changed the light of the surroundings"); return `vec3 soaked_=vec3(0.);\n${c.replace(SOAKED, "soaked_=getIBLIrradiance( geometryNormal ); irradiance+=soaked_;").replace(MIRRORED, "vec3 iblRadiance; if(material.roughness>.8) iblRadiance=soaked_*RECIPROCAL_PI; else iblRadiance=getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );")}`; };
const matte = (s: THREE.WebGLProgramParametersWithUniforms): void => { s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_maps>", matteMaps()); };
/** `shiny`: it has to be lit dot by dot even on a phone. Left out, that goes by how smooth it is. */
export const std = (o: THREE.MeshStandardMaterialParameters, shiny = (o.roughness ?? 1) < 0.5 || (o.metalness ?? 0) > 0.35 || !!o.flatShading): THREE.MeshStandardMaterial => {
  const m = new THREE.MeshStandardMaterial(o), id = `srl-world-${serial++}`; let own: THREE.Material["onBeforeCompile"] = () => undefined; m.customProgramCacheKey = () => id;
  Object.defineProperty(m, "onBeforeCompile", { configurable: true, get: () => (s: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => { Object.assign(s.uniforms, chance()); if (lean && !shiny) simple(s); else if (!lean && !shiny && cut.value) matte(s); own.call(m, s, r); }, set: (f) => { own = f; } });
  if (import.meta.env?.DEV) m.name = whence(); return m; };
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
