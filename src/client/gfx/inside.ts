/** The cockpit from the driver's seat: the files of tools/cars/inside.py, and everything on them that is written, glows, turns or reflects. */
import * as THREE from "three";
import { fit } from "./bits.ts";
import type { CarSpec } from "../../sim/cars.ts";
import { type Bag, readBag } from "./bag.ts";
import { cabinLit, type CabinLight, NOISE3 } from "./cabin.ts";
import { Dash } from "./dash.ts";
import { Arm, poseOf, rolled, Torso } from "./driver3d.ts";
import { type Cuff, FORE, gloveMaterial, loadGrip } from "./hands.ts";
import type { Look } from "./looks.ts";
import { BONE, dress, lookUniforms, makeBody } from "./people.ts";
import type { Rear } from "./rear.ts";

type P3 = [number, number, number]; type Group = "fix" | "turn";
interface Flat { k: "text" | "dial" | "screen" | "led" | "mirror"; t: string; g: Group; c: P3; x: P3; y: P3; col?: string; lit?: number; b?: number; tape?: number }
interface Meta { /** Hub of the wheel, and how far its top leans away. */ at: [number, number, number, number]; eye: P3; /** Where the hands hold it: how far out, how far up. */ grip: [number, number]; /** Half width, belt line, from where to where: what is painted in there is the inside of the car. */ box: [number, number, number, number]; /** The helmet: middle and radii of its visor, and the edge of what one sees through it, in degrees from the eyes. */ shell?: [number, number, number, number, number, number]; edge?: [number, number][]; mats: [number, number, number, number, number, number][]; flats: Flat[] }
export interface InsideModel { meta: Meta; geo: Record<Group, THREE.BufferGeometry>; labels: Record<Group, THREE.BufferGeometry | null>; glow: Record<Group, THREE.BufferGeometry | null>; atlas: THREE.CanvasTexture }

const files = import.meta.glob("../assets/inside/*.bin", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const urlOf = (car: string): string | undefined => files[`../assets/inside/${car === "formula-oval" ? "formula" : car}.bin`];
const ready = new Map<string, InsideModel>(), pending = new Map<string, Promise<InsideModel | null>>();
export const insideOf = (car: string): InsideModel | undefined => ready.get(car);
export function loadInside(car: string): Promise<InsideModel | null> {
  let p = pending.get(car); if (p) return p; const url = urlOf(car); p = !url ? Promise.resolve(null) : Promise.all([readBag<Meta>(url), loadGrip()]).then(([b]) => { const m = open(b); ready.set(car, m); return m; }).catch((e) => { pending.delete(car); console.warn("Cockpit", e); return null; }); pending.set(car, p); return p;
}

// --- Geometry ----------------------------------------------------------------------------------------
function open(b: Bag<Meta>): InsideModel {
  const geo = {} as Record<Group, THREE.BufferGeometry>;
  for (const g of ["fix", "turn"] as const) {
    const p = b.f(`${g}.p`), o = b.f(`${g}.n`), m = b.b(`${g}.m`), ao = b.b(`${g}.ao`), n = m.length, nor = new Int16Array(n * 4), col = new Uint8Array(n * 4), mat = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { let x = o[i * 2]!, y = o[i * 2 + 1]!; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const t = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = t; } const l = 32767 / (Math.hypot(x, y, z) || 1); nor.set([x * l, y * l, z * l], i * 4); const q = b.meta.mats[m[i]!]!; col.set([q[0] >> 16, (q[0] >> 8) & 255, q[0] & 255, q[1] * 50], i * 4); mat.set([q[2] * 255, q[3] * 255, q[4] * 16 + q[5], ao[i]! * 4], i * 4); }
    const G = (geo[g] = new THREE.BufferGeometry()); G.setAttribute("position", new THREE.BufferAttribute(p, 3)); G.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true)); G.setAttribute("aCol", new THREE.BufferAttribute(col, 4, true)); G.setAttribute("aMat", new THREE.BufferAttribute(mat, 4)); G.setIndex(new THREE.BufferAttribute(b.i(`${g}.i`), 1)); G.computeBoundingSphere();
  }
  const { atlas, cells } = print(b.meta.flats), of = (g: Group, k: (f: Flat) => boolean, more: (f: Flat, i: number) => number[]): THREE.BufferGeometry | null => quads(b.meta.flats.map((f, i) => [f, i] as const).filter(([f]) => f.g === g && k(f)).map(([f, i]) => ({ f, uv: cells.get(i) ?? [0, 0, 1, 1], more: more(f, i) })));
  const isText = (f: Flat) => f.k === "text" || f.k === "dial", led = (f: Flat): number[] => { const r = /^rev(\d+)\/(\d+)$/.exec(f.t); return r ? [(Number(r[1]) + 0.5) / Number(r[2]), 0] : [0, { green: 1, red: 2, off: 3 }[f.t] ?? 3]; };
  return { meta: b.meta, geo, atlas, labels: { fix: of("fix", isText, (f) => [f.lit ? 1 : 0, 0]), turn: of("turn", isText, (f) => [f.lit ? 1 : 0, 0]) }, glow: { fix: of("fix", (f) => f.k === "led", led), turn: of("turn", (f) => f.k === "led", led) } };
}
/** Flat rectangles as one mesh. uv: x0, y0, x1, y1. */
function quads(list: { f: Flat; uv: number[]; more: number[] }[]): THREE.BufferGeometry | null {
  if (!list.length) return null; const pos: number[] = [], nor: number[] = [], uv: number[] = [], more: number[] = [], idx: number[] = []; const X = new THREE.Vector3(), Y = new THREE.Vector3();
  for (const { f, uv: u, more: m } of list) { const n = X.fromArray(f.x).cross(Y.fromArray(f.y)).normalize(), o = pos.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { pos.push(f.c[0] + f.x[0] * a + f.y[0] * b, f.c[1] + f.x[1] * a + f.y[1] * b, f.c[2] + f.x[2] * a + f.y[2] * b); nor.push(n.x, n.y, n.z); uv.push(a < 0 ? u[0]! : u[2]!, b < 0 ? u[1]! : u[3]!); more.push(m[0]!, m[1]!); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("aLed", new THREE.Float32BufferAttribute(more, 2)); g.setIndex(idx); return g;
}
/** Prints every label of a car onto one sheet. */
function print(flats: Flat[]): { atlas: THREE.CanvasTexture; cells: Map<number, number[]> } {
  const S = 1024, c = document.createElement("canvas"); c.width = c.height = S; const x = c.getContext("2d")!, cells = new Map<number, number[]>(), len = (v: P3) => Math.hypot(...v) * 2;
  const list = flats.map((f, i) => ({ f, i, w: 0, h: 0 })).filter(({ f }) => f.k === "text" || f.k === "dial"); let k = 7600;
  const lay = (): boolean => { let px = 2, py = 2, row = 0; for (const q of list) { const s = q.f.k === "dial" ? k * 0.62 : len(q.f.y) > 0.012 ? k * 0.5 : k; q.w = Math.min(S - 8, Math.ceil(len(q.f.x) * s)); q.h = Math.ceil(len(q.f.y) * s); } list.sort((a, b) => b.h - a.h); for (const q of list) { if (px + q.w + 4 > S) { px = 2; py += row + 4; row = 0; } if (py + q.h + 4 > S) return false; cells.set(q.i, [px, py, q.w, q.h]); px += q.w + 4; row = Math.max(row, q.h); } return true; };
  while (!lay() && k > 2000) k *= 0.88;
  for (const { f, i } of list) {
    const [px, py, w, h] = cells.get(i)! as [number, number, number, number]; x.save(); x.translate(px, py); x.beginPath(); x.rect(0, 0, w, h); x.clip(); x.textAlign = "center"; x.textBaseline = "middle";
    if (f.k === "dial") {
      const n = Number(f.t), r = w / 2; x.translate(r, r); x.fillStyle = x.strokeStyle = f.col ?? "#ddd"; x.font = `700 ${w * 0.115}px "Archivo Variable", sans-serif`; x.lineWidth = w * 0.014;
      for (let q = 0; q < n; q++) { const a = (-150 + (300 * q) / (n - 1)) * (Math.PI / 180); x.save(); x.rotate(a); x.beginPath(); x.moveTo(0, -r * 0.70); x.lineTo(0, -r * 0.79); x.stroke(); x.restore(); if (n < 11 || q % 2 === 0) x.fillText(String(q + 1), Math.sin(a) * r * 0.90, -Math.cos(a) * r * 0.90); }
    } else {
      if (f.tape) { x.fillStyle = "#e7e0cc"; x.fillRect(0, 0, w, h); x.fillStyle = "rgba(0,0,0,.06)"; x.fillRect(0, 0, w, h * 0.12); }
      fit(x, f.t, (s) => `${f.b ? "italic 900" : f.tape ? "italic 650" : "700"} ${s}px "Archivo Variable", sans-serif`, h * (f.b ? 0.9 : 0.8), w * 0.97, 6); x.fillStyle = f.col ?? "#e9e6dc"; x.fillText(f.t, w / 2, h * 0.53);
    }
    x.restore(); cells.set(i, [px / S, 1 - (py + h) / S, (px + w) / S, 1 - py / S]);
  }
  const atlas = new THREE.CanvasTexture(c); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8; atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; return { atlas, cells };
}

// --- Materials ----------------------------------------------------------------------------------------
/** Carbon, suede, rubber, metal: every surface gets the grain it has under the fingers. */
function skin(L: CabinLight, carM: { value: THREE.Matrix4 }, C: CabinLight): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, envMapIntensity: 1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, C); cabinLit(s, L, carM, "vAo");
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aCol; attribute vec4 aMat; varying vec4 vC; varying vec3 vM; varying float vAo; varying vec3 vO; varying vec3 vON;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvC=vec4(aCol.rgb*aCol.rgb*(aCol.rgb*.305+.682)+aCol.rgb*.0125,floor(aCol.a*5.1+.5)); { float g=floor(aMat.z/16.); vM=vec3(aMat.x/255.,aMat.y/255.,aMat.z); } vAo=aMat.w/252.; vO=position; vON=normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
varying vec4 vC; varying vec3 vM; varying float vAo; varying vec3 vO; varying vec3 vON; uniform vec3 uA,uB,uC2,uCage; uniform float uBlink; ${NOISE3}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
vec3 col=vC.a>3.5?uCage:vC.a>2.5?uC2:vC.a>1.5?uB:vC.a>.5?uA:vC.rgb; float code=floor(vM.z+.5), look=floor(code/16.), lamp=code-look*16.; vec3 an=abs(vON); vec2 pq=an.x>an.y&&an.x>an.z?vO.zy:an.y>an.z?vO.xz:vO.xy; float foot=length(fwidth(pq)), hgt=0., rgh=vM.x, met=vM.y, fuzz=0.;
if(look>.5&&look<1.5){ vec2 q=pq*690., id=floor(q), f=fract(q)-.5; float k=1.-smoothstep(.3,.95,foot*690.), w=mod(id.x+id.y*1.,4.)<1.5?1.:0.; float r=w>.5?f.x:f.y; col*=mix(1.,.80+.40*w+.25*(.25-r*r),k); hgt=(.25-r*r)*.00020*k; rgh=mix(rgh,.28+.13*w,k); }
else if(look>1.5&&look<2.5){ float n=in3(vO*1500.)*.6+in3(vO*620.)*.4, b=in3(vO*vec3(38.,46.,42.)); float k=1.-smoothstep(.3,1.2,foot*900.); col*=(.72+.5*b)*mix(1.,.62+.76*n,k); hgt=n*.00016*k; fuzz=.55; }
else if(look>2.5&&look<3.5){ vec2 q=pq*330.; q=vec2(q.x+q.y,q.x-q.y)*.7071; vec2 f=abs(fract(q)-.5); float k=1.-smoothstep(.3,1.,foot*330.); hgt=smoothstep(.10,.34,min(f.x,f.y))*.00038*k; col*=.82+.3*in3(vO*260.); }
else if(look>3.5&&look<4.5){ float n=in3(vO*vec3(90.,2100.,90.))*.55+in3(vO*vec3(1400.,60.,1400.))*.45; float k=1.-smoothstep(.4,1.5,foot*900.); rgh=clamp(rgh+(n-.5)*.34*k,.08,1.); col*=1.+(n-.5)*.24*k; }
else if(look>4.5&&look<5.5){ vec2 q=pq*780.; float k=1.-smoothstep(.3,1.,foot*780.); hgt=(sin(q.x*6.283)*sin(q.y*3.14))*.00010*k; col*=mix(1.,.80+.34*step(.5,fract(q.y)),k); fuzz=.2; }
else if(look>5.5&&look<6.5){ float n=in3(vO*520.)*.6+in3(vO*1150.)*.4; float k=1.-smoothstep(.3,1.2,foot*700.); hgt=n*.00055*k; col*=mix(1.,.6+.75*n,k); }
else if(look>6.5&&look<7.5){ hgt=in3(vO*150.)*.00010; float d=in3(vO*vec3(26.,31.,28.))*.7+in3(vO*140.)*.3; col*=.90+.16*d; rgh+=.10*(d-.5); }
else if(look<.5){ float k=1.-smoothstep(.3,1.2,foot*900.); hgt=in3(vO*950.)*.00009*k; rgh+=.06*(in3(vO*70.)-.5); }
{ float dst=smoothstep(.35,1.,vON.y)*(in3(vO*vec3(31.,9.,27.))*.6+in3(vO*210.)*.4); col+=vec3(.010,.0095,.0085)*dst; }
diffuseColor.rgb=col;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(rgh,.05,1.);").replace("#include <metalnessmap_fragment>", "float metalnessFactor=met;")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif(hgt!=0.) normal=bumped(-vViewPosition,normal,hgt);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nif(lamp>.5) totalEmissiveRadiance+=col*(lamp>1.5?uBlink*3.:1.2); { float rim=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.); diffuseColor.rgb*=1.+fuzz*rim*1.6; }");
  };
  m.customProgramCacheKey = () => "srl-inside-1"; return m;
}

type Led = { uRev: { value: number }; uBlinkT: { value: number }; uLit: { value: number }; uStop: { value: number } };
/** Printed labels. */
function ink(map: THREE.Texture, L: CabinLight, cm: { value: THREE.Matrix4 }, lit: { value: number }): THREE.MeshStandardMaterial { const m = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); m.onBeforeCompile = (s) => { s.uniforms.uLit = lit; cabinLit(s, L, cm, ".62"); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aLed; varying float vLit;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLit=aLed.x;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vLit; uniform float uLit;").replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=diffuseColor.rgb*vLit*uLit;").replace("gl_FragColor.a=0.;", ""); }; m.blending = THREE.CustomBlending; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.customProgramCacheKey = () => "srl-inside-ink"; return m; }
/** Little lights, and those for the revs. */
function lights(led: Led): THREE.ShaderMaterial { return new THREE.ShaderMaterial({ uniforms: led, vertexShader: "attribute vec2 aLed; varying vec2 vL; varying vec2 vU; void main(){ vL=aLed; vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: /* glsl */ `varying vec2 vL; varying vec2 vU; uniform float uRev,uBlinkT,uLit,uStop; void main(){ vec3 c; float on; if(vL.y<.5){ on=step(vL.x,uRev); c=vL.x<.4?vec3(.10,1.,.22):vL.x<.74?vec3(1.,.72,.05):vec3(1.,.08,.05); if(uRev>.985){ on=step(.5,fract(uBlinkT*9.)); c=vec3(.16,.35,1.); } if(uStop>.5){ on=step(.5,fract(uBlinkT*2.+step(.5,vL.x)*.5)); c=vec3(1.,.55,.05); } } else { on=vL.y<2.5?1.:.0; c=vL.y<1.5?vec3(.12,1.,.25):vec3(1.,.08,.05); } vec2 q=vU*2.-1.; float r=smoothstep(1.25,.2,length(q)); gl_FragColor=vec4(mix(c*.035+.006,c*(1.4+2.6*r)*(.5+.5*uLit),on),0.); }` }); }
const sunless = (): CabinLight => ({ uSunM: { value: new THREE.Matrix4() }, uSunMap: { value: null }, uSunOn: { value: 0 }, uSunPx: { value: 1 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uFill: { value: 0.05 }, uWeird: { value: 0 }, uGlow: { value: new THREE.Vector4(0, 0, 0, 0) }, uGlowCol: { value: new THREE.Color(0x8fdcff) }, uLampAt: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uLampCol: { value: [new THREE.Color(), new THREE.Color()] } });
const painted = (): CabinLight => ({ uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC2: { value: new THREE.Color() }, uCage: { value: new THREE.Color() }, uBlink: { value: 0 } });
/** The car's colours for the parts of the cabin that have some. */
function paint(P: CabinLight, l: Look): void { const set = (k: string, c: string) => (P[k]!.value as THREE.Color).set(c); set("uA", l.a); set("uB", l.b); set("uC2", l.c); const lum = (c: string) => { C1.set(c); return C1.r * 0.3 + C1.g * 0.6 + C1.b * 0.1; }; if (lum(l.b) < 0.05) set("uB", lum(l.c) < 0.05 ? "#d8d4cb" : l.c); (P.uCage!.value as THREE.Color).set("#8d9098").lerp(C1.set(l.a), 0.25); }
/** The wheel of a car on its own, for a wall or a rig. Its hub is the middle, and whoever holds it is on the side of +z. */
export async function wheelModel(car: string, look: Look): Promise<THREE.Group | null> {
  const I = await loadInside(car); if (!I) return null; const g = new THREE.Group(), L = sunless(), P = painted(), still = { value: new THREE.Matrix4() }, led: Led = { uRev: { value: 0 }, uBlinkT: { value: 0 }, uLit: { value: 0.35 }, uStop: { value: 0 } }; paint(P, look); L.uFill!.value = 0.02;
  const body = new THREE.Mesh(I.geo.turn, skin(L, still, P)); body.castShadow = body.receiveShadow = true; g.add(body); if (I.labels.turn) { const q = new THREE.Mesh(I.labels.turn, ink(I.atlas, L, still, led.uLit)); q.renderOrder = 1; g.add(q); } if (I.glow.turn) { const q = new THREE.Mesh(I.glow.turn, lights(led)); q.renderOrder = 1; g.add(q); }
  const dark = quads(I.meta.flats.filter((f) => f.k === "screen" && f.g === "turn").map((f) => ({ f, uv: [0, 0, 1, 1], more: [0, 0] }))); if (dark) g.add(new THREE.Mesh(dark, new THREE.MeshStandardMaterial({ color: 0x020304, roughness: 0.16 }))); return g;
}

/** The helmet of the rig from inside, the eyes at the origin. `fix` is the helmet, `turn` the frame of its visor on the hinges. `light`: the projectors, 0..1. */
export interface HelmetModel { fix: THREE.Group; turn: THREE.Group; meta: Meta; light(k: number): void; setLook(l: Look): void }
export async function helmetModel(look: Look): Promise<HelmetModel | null> {
  const I = await loadInside("helmet"); if (!I) return null; const L = sunless(), P = painted(), still = { value: new THREE.Matrix4() }, lit = { value: 0.5 }, out = { fix: new THREE.Group(), turn: new THREE.Group() }; paint(P, look); L.uFill!.value = 0.03; (L.uGlowCol!.value as THREE.Color).set(0x9fe8ff);
  for (const g of ["fix", "turn"] as const) { const m = new THREE.Mesh(I.geo[g], skin(L, still, P)); m.frustumCulled = false; out[g].add(m); if (I.labels[g]) { const q = new THREE.Mesh(I.labels[g]!, ink(I.atlas, L, still, lit)); q.renderOrder = 1; q.frustumCulled = false; out[g].add(q); } }
  return { ...out, meta: I.meta, light: (k) => { P.uBlink!.value = 0.04 + k * 2.6; L.uFill!.value = 0.02 + k * 0.02; (L.uGlow!.value as THREE.Vector4).set(0, 0.02, -0.105, k * 0.17); }, setLook: (l) => paint(P, l) };
}

// --- The cockpit -------------------------------------------------------------------------------------
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), FR = new THREE.Vector3(), AX = new THREE.Vector3(), C1 = new THREE.Color();
const SUN = 1.25;
export class Inside {
  /** Goes into the car's own space, like the bodywork. */ readonly group = new THREE.Group(); readonly eye: THREE.Vector3; /** The eye in the car's own space, whatever body it wears. */ readonly seen: THREE.Vector3; readonly dash: Dash; private wheel = new THREE.Group(); private light: CabinLight; private paint: CabinLight; private turnM = { value: new THREE.Matrix4() }; private led = { uRev: { value: 0 }, uBlinkT: { value: 0 }, uLit: { value: 1 }, uStop: { value: 0 } }; private keep: { dispose(): void }[] = [];
  private rt: THREE.WebGLRenderTarget | null = null; private shade = new THREE.Scene(); private lens = new THREE.OrthographicCamera(-SUN, SUN, SUN, -SUN, 0.1, 6); private shadeWheel = new THREE.Group(); private look = { value: 1 }; /** From the rim to the wrist, in the hand. */ private wrists: [THREE.Vector3, THREE.Vector3]; private hands: { q: THREE.Mesh; c: THREE.Mesh; M: { value: THREE.Matrix4 } }[] = [];
  /** Everything has arrived, the driver's arms included. */ readonly ready: Promise<void>;
  readonly at: THREE.Vector4; private glass: THREE.ShaderMaterial[] = []; /** The middle of the inside mirror, if there is one. */ readonly mirrorAt: THREE.Vector3 | null;
  constructor(I: InsideModel, spec: CarSpec, look: Look, seat: THREE.Vector3, body: THREE.BufferGeometry[], size: number, /** How far this body moves the driver. */ moved = new THREE.Vector3()) {
    const [x, y, z, tilt] = I.meta.at;  this.at = new THREE.Vector4(x, y, z, tilt); this.eye = new THREE.Vector3(...I.meta.eye); this.seen = this.eye.clone().add(moved); const flats = I.meta.flats, mir = flats.find((f) => f.k === "mirror"); this.mirrorAt = mir ? new THREE.Vector3(...mir.c) : null; this.dash = new Dash(spec, flats.filter((f) => f.k === "screen").map((f) => [f.t, Math.hypot(...f.x) / Math.hypot(...f.y)]));
    if (size) { const d = new THREE.DepthTexture(size, size, THREE.FloatType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; this.rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: d, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
    const L: CabinLight = (this.light = sunless()); Object.assign(L, { uSunMap: { value: this.rt?.depthTexture ?? null }, uSunOn: { value: this.rt ? 1 : 0 }, uSunPx: { value: 1 / (size || 1) } });
    this.paint = painted(); const still = { value: new THREE.Matrix4() };
    this.wheel.position.set(x, y, z); this.wheel.rotation.order = "XYZ"; this.group.add(this.wheel); this.shade.add(this.shadeWheel); this.shadeWheel.position.copy(this.wheel.position); const dark = this.save(new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })), cast = (g: THREE.BufferGeometry, to: THREE.Object3D) => { const q = new THREE.Mesh(g, dark); q.frustumCulled = false; to.add(q); return q; };
    for (const g of ["fix", "turn"] as const) {
      const to = g === "fix" ? this.group : this.wheel, cm = g === "fix" ? still : this.turnM, mesh = new THREE.Mesh(I.geo[g], this.save(skin(L, cm, this.paint))); mesh.receiveShadow = true; to.add(mesh); cast(I.geo[g], g === "fix" ? this.shade : this.shadeWheel);
      if (I.labels[g]) { const q = new THREE.Mesh(I.labels[g]!, this.save(ink(I.atlas, L, cm, this.led.uLit))); q.renderOrder = 1; q.receiveShadow = true; to.add(q); } if (I.glow[g]) { const q = new THREE.Mesh(I.glow[g]!, this.save(lights(this.led))); q.renderOrder = 1; to.add(q); }
    }
    for (const f of flats) { if (f.k !== "screen" && f.k !== "mirror") continue; const to = f.g === "fix" ? this.group : this.wheel, mirror = f.k === "mirror", geo = this.save(quads([{ f, uv: mirror ? [0, 0, 1, 1] : this.dash.uv(f.t), more: [0, 0] }])!), mat = this.save(mirror ? this.mirror() : this.screen()), q = new THREE.Mesh(geo, mat); q.renderOrder = 1; to.add(q); if (f.t === "main") { V.fromArray(f.c); if (f.g === "turn") V.applyMatrix4(M.makeRotationX(-tilt)).add(this.wheel.position); (L.uGlow!.value as THREE.Vector4).set(V.x, V.y, V.z + 0.02, 0); } }
    // Hands: the same glove twice, held by the wheel.
    const grip = loadGrip.ready!, [gx, gy] = I.meta.grip, cuff = (): Cuff => ({ uWrist: { value: new THREE.Vector3() }, uBend: { value: new THREE.Vector4(0, 0, 0, 1) } }); this.cuffs = [cuff(), cuff()]; this.wrists = [new THREE.Vector3(-grip.wrist.x, grip.wrist.y, grip.wrist.z), grip.wrist.clone()];
    for (const [i, s] of [[0, -1], [1, 1]] as const) { const geo = grip.geo[i]!, M4 = { value: new THREE.Matrix4() }, q = new THREE.Mesh(geo, this.save(gloveMaterial(L, M4, this.paint, this.cuffs[i]!))); this.cuffs[i]!.uWrist.value.copy(this.wrists[i]!); q.receiveShadow = true; q.position.set(s * gx, gy, 0); this.wheel.add(q); const c = cast(geo, this.shadeWheel); c.position.copy(q.position); this.hands.push({ q, c, M: M4 }); }
    for (const g of body) cast(g, this.shade).position.copy(moved).negate();
    // The driver: a finer body than the one other people see, in the same light as the rest of the cabin.
    this.suit = lookUniforms(look, ""); this.suit.uInside!.value = 2; const seatM = { value: new THREE.Matrix4().makeTranslation(seat) }; this.ready = makeBody(`seat-${poseOf(spec)}`, 0, this.suit, { L, M: seatM }).then((b) => { if (this.gone) return; b.group.position.copy(seat); b.mesh.castShadow = false; this.save(b.mesh.material as THREE.Material); this.save(b.skeleton); this.group.add(b.group); this.seat = seat; this.arms = [new Arm(b, BONE.armL), new Arm(b, BONE.armR)]; this.torso = new Torso(b, spec.id === "kart" ? 1 : 0.2); for (const a of this.arms) a.torso = this.torso; }).catch((e) => console.warn("Driver model", e));
    this.setLook(look); this.group.visible = false;
  }
  private suit: ReturnType<typeof lookUniforms>; private arms: Arm[] = []; private torso: Torso | null = null; private seat = new THREE.Vector3(); private gone = false; private cuffs: [Cuff, Cuff];
  /** Shoulders and elbows follow the hands, and the cuffs follow the arms. */
  private reach(turn: number): void {
    const ax = AX.set(0, Math.sin(this.at.w), Math.cos(this.at.w)); this.torso?.pose(-turn); this.hands.forEach((h, i) => { h.q.rotation.y = h.c.rotation.y = rolled(i, -turn); h.q.updateMatrix(); h.M.value.multiplyMatrices(this.turnM.value, h.q.matrix); });
    this.arms.forEach((a, i) => { const h = this.hands[i]!; a.to(V.copy(this.wrists[i]!).applyMatrix4(h.M.value).sub(this.seat), ax, -turn); const q = this.cuffs[i]!.uBend.value, d = V.copy(a.fore).applyQuaternion(Q.copy(this.wheel.quaternion).multiply(h.q.quaternion).invert()); FR.copy(FORE); if (!i) FR.x *= -1; Q.setFromUnitVectors(FR, d); q.set(Q.x, Q.y, Q.z, Q.w); });
  }
  private save<T extends { dispose(): void }>(x: T): T { this.keep.push(x); return x; }
  private screen(): THREE.MeshStandardMaterial { const m = new THREE.MeshStandardMaterial({ color: 0x020304, roughness: 0.16, metalness: 0, emissive: 0xffffff, emissiveMap: this.dash.tex, envMapIntensity: 0.55 }), look = this.look; m.onBeforeCompile = (s) => { s.uniforms.uLook = look; s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLook;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance*=uLook;").replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a=0.;"); }; m.customProgramCacheKey = () => "srl-inside-screen"; return m; }
  private mirror(): THREE.ShaderMaterial { const m = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, r: { value: new THREE.Vector4(0, 0, 1, 1) }, on: { value: 0 } }, vertexShader: "varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: /* glsl */ `uniform sampler2D t; uniform vec4 r; uniform float on; varying vec2 vU; void main(){ vec2 q=vec2(1.-vU.x,vU.y); vec3 c=on>.5?texture2D(t,r.xy+q*r.zw).rgb:vec3(.03,.035,.045); vec2 e=min(vU,1.-vU); c*=.86*smoothstep(.0,.02,min(e.x*4.,e.y)); gl_FragColor=vec4(c*vec3(.96,.99,1.),0.); }` }); this.glass.push(m); return m; }
  setLook(l: Look): void { dress(this.suit, l, ""); paint(this.paint, l); }
  /** Draws what lies between the sun and the cabin. `sun` points from the scene towards it, `car` is the car's rotation. */
  sun(r: THREE.WebGLRenderer, sun: THREE.Vector3, car: THREE.Quaternion): void {
    if (!this.rt) return; const d = V.copy(sun).applyQuaternion(Q.copy(car).invert()).normalize(), c = this.lens, at = this.eye; c.position.set(at.x * 0.4 + d.x * 3, at.y - 0.32 + d.y * 3, at.z - 0.42 + d.z * 3); c.up.set(Math.abs(d.y) > 0.95 ? 1 : 0, Math.abs(d.y) > 0.95 ? 0 : 1, 0); c.lookAt(at.x * 0.4, at.y - 0.32, at.z - 0.42); c.updateMatrixWorld(); c.updateProjectionMatrix(); (this.light.uSunM!.value as THREE.Matrix4).multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); (this.light.uSunDir!.value as THREE.Vector3).copy(d);
    const old = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, ac = r.autoClear; r.shadowMap.autoUpdate = false; r.autoClear = true; r.setRenderTarget(this.rt); r.render(this.shade, c); r.setRenderTarget(old); r.shadowMap.autoUpdate = auto; r.autoClear = ac;
  }
  /** turn: angle of the wheel, seen by the driver, to the right. day: 0 night .. 1 day. */
  update(time: number, turn: number, o: { rev: number; day: number; exposure: number; stop: boolean; /** What pulls at the driver, m/s²: to the right, forwards. */ ay?: number; ax?: number; rear: Rear | null; lamps?: readonly { at: THREE.Vector3; col: THREE.Color; k: number }[] }): void {
    const w = this.wheel, q = this.shadeWheel; w.rotation.set(-this.at.w, 0, 0); w.quaternion.multiply(Q.setFromAxisAngle(V.set(0, 0, 1), -turn)); q.quaternion.copy(w.quaternion); w.updateMatrix(); this.turnM.value.copy(w.matrix); const E = 1 / Math.max(0.3, o.exposure);
    this.led.uRev.value = o.rev; this.led.uBlinkT.value = time; this.led.uLit.value = E * (0.55 + 1.5 * o.day); this.led.uStop.value = o.stop ? 1 : 0; this.look.value = E * (0.8 + 1.5 * o.day); this.paint.uBlink!.value = 0; (this.light.uGlow!.value as THREE.Vector4).w = E * 0.10 * (1 - o.day * 0.7); this.light.uFill!.value = E * (0.085 + 0.25 * o.day);
    this.torso?.feel(o.ay ?? 0, o.ax ?? 0, time); this.reach(turn); const at = this.light.uLampAt!.value as THREE.Vector4[], lc = this.light.uLampCol!.value as THREE.Color[]; for (let i = 0; i < 2; i++) { const l = o.lamps?.[i]; if (l) { at[i]!.set(l.at.x, l.at.y, l.at.z, l.k); lc[i]!.copy(l.col); } else at[i]!.w = 0; } for (const g of this.glass) { g.uniforms.t!.value = o.rear?.tex ?? null; g.uniforms.on!.value = o.rear?.ready ? 1 : 0; if (o.rear) (g.uniforms.r!.value as THREE.Vector4).copy(o.rear.at.mid); }
  }
  dispose(): void { this.gone = true; for (const k of this.keep) k.dispose(); this.rt?.dispose(); this.rt?.depthTexture?.dispose(); this.dash.dispose(); }
}
