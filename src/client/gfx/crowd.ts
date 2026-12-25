/**
 * Everybody who came to watch. Each person is one small picture that turns towards you, out of a sheet made by
 * tools/people/crowd.py: calm, and with their arms up. They notice cars that come past, and they jump for them.
 * Far away the stands show rows of a picture put together from the same people.
 */
import * as THREE from "three";
import { lean } from "../path.ts";
import { rng } from "../../sim/math.ts";
import { picture } from "./pictures.ts";
import { NOISE, std, type Stage } from "./shade.ts";

const COLS = 21, ROWS = 6, SPAN = 2.36, TILE = 90;
/** First cell and number of people of each sort. Fans take two cells each: calm, then loud. */
const SORT = { fan: [0, 36], seated: [72, 12], marshal: [84, 8], press: [92, 6], guest: [98, 10], walker: [108, 18] } as const;
export type Sort = keyof typeof SORT;
/** Marshals who hold something up or out, for the flag in their hand. */
export const FLAGGERS = [85, 87, 89] as const;
export const PLAIN_CLOTHES = ["#e7e3da", "#d8d4c8", "#30333d", "#1b1d25", "#8c1410", "#b8201c", "#10285a", "#1f4fa8", "#c8541a", "#454955", "#8a8f98", "#c9b487", "#2a4a34", "#e0b414", "#6f7f92", "#a8a49a", "#7a3b5e", "#3d7f86"];
/** Cloth that has been washed a few times: hardly anybody wears a pure colour. */
const worn = (k: THREE.Color): THREE.Color => { const l = 0.3 * k.r + 0.6 * k.g + 0.1 * k.b; return k.lerp(new THREE.Color(l, l, l), 0.34).multiplyScalar(0.8); };
export interface CrowdLook { /** Shirts people wear here. */ cloth: string[]; /** What the supporters of the day wear, and how many of them do. */ colours: string[]; loyal: number }

export class Crowd {
  /** 0 to 1: how much there is to shout about anywhere on the circuit. */ readonly cheer = { value: 0.12 }; /** Cars that are close to somebody: place, and how much they matter. */ readonly near = { value: [0, 1, 2].map(() => new THREE.Vector4(0, -999, 0, 0)) };
  /** How many people are close to the camera, 0 to 1, for the sound. */ presence = 0;
  /** Up to here people are people, m. Further off the rows of the stands take over. */ readonly reach: number;
  private tiles = new Map<string, number[]>(); private meshes: { m: THREE.Mesh; c: THREE.Vector3; r: number }[] = []; private r = rng(4711); private look: CrowdLook; readonly sheet: THREE.Texture | null; private cols = new Map<string, [number, number, number]>(); count = 0;
  constructor(look: CrowdLook, detail: number, keep: <T extends { dispose(): void }>(x: T) => T) {
    this.look = look; this.reach = detail < 0.5 ? 55 : detail < 0.7 ? 110 : detail < 1 ? 190 : 280; const img = picture("crowd");
    if (img) { const t = keep(new THREE.Texture(img)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.premultiplyAlpha = false; t.needsUpdate = true; this.sheet = t; } else this.sheet = null;
  }
  private rgb(c: string): [number, number, number] { let v = this.cols.get(c); if (!v) { const k = worn(new THREE.Color(c)); this.cols.set(c, (v = [k.r * 255, k.g * 255, k.b * 255])); } return v; }
  /** Somebody at a spot; `far` people stay in the picture for longer because no rows stand in for them. */
  put(x: number, y: number, z: number, sort: Sort, o: { cell?: number; live?: number; far?: boolean; tall?: number; cloth?: string } = {}): void {
    if (!this.sheet) return; const r = this.r, [first, n] = SORT[sort], L = this.look, cell = o.cell ?? first + Math.floor(r() * n) * (sort === "fan" ? 2 : 1), c = this.rgb(o.cloth ?? (r() < L.loyal ? L.colours[Math.floor(r() * L.colours.length)]! : L.cloth[Math.floor(r() * L.cloth.length)]!)), k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)},${o.far ? 1 : 0}`; let t = this.tiles.get(k); if (!t) this.tiles.set(k, (t = []));
    t.push(x, y, z, (o.tall ?? 1) * (0.94 + r() * 0.12), c[0], c[1], c[2], r() * 255, cell, sort === "fan" ? 255 * (o.live ?? 1) : 0, sort === "fan" ? 1 : 0, o.far ? 1 : 0); this.count++;
  }
  /** Turns everybody who was put somewhere into meshes. */
  build(o: Stage & { lights: number; real: boolean }): void {
    if (!this.sheet || !this.tiles.size) return; const m = o.keep(this.material(o)), quad = [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0];
    for (const [k, t] of this.tiles) {
      const n = t.length / 12, A = new Float32Array(n * 4), C = new Uint8Array(n * 4), D = new Uint8Array(n * 4), order = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
      const box = new THREE.Box3(), v = new THREE.Vector3(); order.forEach((s, i) => { for (let q = 0; q < 4; q++) { A[i * 4 + q] = t[s * 12 + q]!; C[i * 4 + q] = t[s * 12 + 4 + q]!; D[i * 4 + q] = t[s * 12 + 8 + q]!; } box.expandByPoint(v.set(A[i * 4]!, A[i * 4 + 1]!, A[i * 4 + 2]!)); });
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(quad, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(12).fill(0.577), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute("iA", new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute("iC", new THREE.InstancedBufferAttribute(C, 4, true)); g.setAttribute("iD", new THREE.InstancedBufferAttribute(D, 4)); g.instanceCount = n; box.expandByScalar(2); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); o.keep(g);
      const q = new THREE.Mesh(g, m); q.receiveShadow = true; q.userData.far = k.endsWith(",1"); q.userData.n = n; o.put(q); this.meshes.push({ m: q, c: g.boundingSphere.center, r: g.boundingSphere.radius });
    }
    this.tiles.clear();
  }
  /** Leaves out what is too far away, and thins out crowds in the open with distance. */
  update(cam: THREE.Vector3): void { let sum = 0; for (const q of this.meshes) sum += (q.m.userData.n as number) * Math.max(0, 1 - Math.max(0, q.c.distanceTo(cam) - q.r * 0.6) / 95) ** 2; this.presence = 1 - Math.exp(-sum / 420); for (const q of this.meshes) { const d = q.c.distanceTo(cam) - q.r, far = q.m.userData.far as boolean, R = far ? this.reach * 2.6 : this.reach; q.m.visible = d < R; if (q.m.visible && far) (q.m.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil((q.m.userData.n as number) * Math.min(1, Math.max(0.3, 1.25 - Math.max(0, d) / R))); } }

  private material(o: { uTime: { value: number }; lights: number; real: boolean }): THREE.MeshStandardMaterial {
    const m = std({ roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.55 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: o.uTime, uCheer: this.cheer, uNear: this.near, uPeople: { value: this.sheet }, uReach: { value: this.reach }, uNight: { value: o.lights } });
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
attribute vec4 iA,iC,iD; uniform float uTime,uCheer,uReach; uniform vec4 uNear[3]; varying vec2 vQ; varying vec4 vWear; varying vec3 vHow;`)
        .replace("#include <beginnormal_vertex>", `vec3 to_=cameraPosition-iA.xyz; float away_=length(to_); vec2 f_=normalize(to_.xz+1e-4); vec3 objectNormal=normalize(vec3(f_.x*.75,.5,f_.y*.75));`)
        .replace("#include <begin_vertex>", `float seed=iC.a, close_=0.; for(int k=0;k<3;k++) close_=max(close_,uNear[k].w*(1.-smoothstep(16.,78.,distance(uNear[k].xyz,iA.xyz))));
float ex=max(uCheer,close_)*iD.y/255., on=iD.z*step(seed*.93+.05,ex+.10*sin(uTime*.7+seed*50.+iA.x*.05));
float hop=on*abs(sin(uTime*(4.6+seed*2.6)+seed*40.))*.15, sway=sin(uTime*(1.1+seed)+seed*60.)*(.012+.045*on), H=${SPAN.toFixed(2)}*iA.w;
float here=iD.w>.5?1.:step(away_,uReach); vec3 transformed=iA.xyz+(vec3(f_.y,0.,-f_.x)*((position.x+sway*position.y)*H*.5)+vec3(0.,position.y*H-.04+hop,0.))*here;
float cell=iD.x+on; vQ=vec2((mod(cell,${COLS}.)+.5+position.x*.985)/${COLS}.,1.-(floor(cell/${COLS}.)+1.-position.y*.99)/${ROWS}.); vWear=iC; vHow=vec3(on,position.y,seed);`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
varying vec2 vQ; varying vec4 vWear; varying vec3 vHow; uniform sampler2D uPeople; uniform float uTime,uNight;\n${NOISE}`)
        .replace("#include <color_fragment>", `vec4 px=texture2D(uPeople,vQ); vec2 dq=fwidth(vQ*vec2(${COLS * 96}.,${ROWS * 192}.)); float a_=px.a*(1.+.22*clamp(log2(max(max(dq.x,dq.y),1.)),0.,3.5)); if(a_<.42) discard;
float dye=smoothstep(.58,.66,px.a)*(1.-smoothstep(.82,.9,px.a)); vec3 pc=mix(px.rgb,px.rgb*vWear.rgb*1.18,dye); /* They stand close, so only heads and shoulders get much of the sky. */ diffuseColor.rgb=pc*mix(.38,1.,smoothstep(.05,.85,vHow.y));`)
        .replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal; float faceDirection=1.;")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
totalEmissiveRadiance+=diffuseColor.rgb*(.04+.11*uNight); float fl=step(.9988,h21(vec2(vHow.z*97.,floor(uTime*9.+vHow.z*31.))))*smoothstep(.09,.0,abs(vHow.y-.70)); totalEmissiveRadiance+=vec3(9.,9.4,10.)*fl;
${o.real ? "" : "if(vHow.x>.5&&vHow.z>.45&&vHow.y>.86) totalEmissiveRadiance+=vWear.rgb*uNight*5.;"}`);
    }; return m;
  }
}

/** Rows of people for stands in the distance: four rows, two metres high and about thirty long, out of the same sheet. Null without it. */
export function rowsOfPeople(look: CrowdLook): HTMLCanvasElement | null {
  const img = picture("crowd"); if (!img) return null; const K = lean ? 0.5 : 1, W = 2048 * K, H = 1024 * K, PW = 96 * K, PH = 192 * K, RH = H / 4, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d")!, one = document.createElement("canvas"); one.width = PW; one.height = PH; const p = one.getContext("2d", { willReadFrequently: true })!, r = rng(77), col = new THREE.Color();
  const stock = Array.from({ length: 72 }, (_, k) => { p.clearRect(0, 0, PW, PH); p.drawImage(img, (k % COLS) * 96, Math.floor(k / COLS) * 192, 96, 192, 0, 0, PW, PH); return p.getImageData(0, 0, PW, PH); });
  // Hands in the air stay inside their own row.
  for (let row = 0; row < 4; row++) { x.save(); x.beginPath(); x.rect(0, row * RH, W, RH); x.clip(); for (let i = 0; i < 62; i++) {
    if (r() < 0.08) continue; const q = stock[Math.floor(r() * 36) * 2 + (r() < 0.34 ? 1 : 0)]!, d = new ImageData(new Uint8ClampedArray(q.data), PW, PH), a = d.data; col.set(r() < look.loyal ? look.colours[Math.floor(r() * look.colours.length)]! : look.cloth[Math.floor(r() * look.cloth.length)]!); worn(col); const [R, G, B] = [col.r, col.g, col.b].map((v) => 1.12 * v ** (1 / 2.2)) as [number, number, number];
    for (let k = 0; k < a.length; k += 4) { if (a[k + 3]! > 150 && a[k + 3]! < 215) { a[k] = a[k]! * R; a[k + 1] = a[k + 1]! * G; a[k + 2] = a[k + 2]! * B; } a[k + 3] = a[k + 3]! > 105 ? 255 : 0; } p.putImageData(d, 0, 0);
    const wide = (1.18 * W) / 30.8, high = (SPAN * RH) / 1.95; x.drawImage(one, i * (W / 62) + (r() - 0.5) * 9 * K - wide / 2, row * RH + RH - high, wide, high);
  } x.restore(); }
  return c;
}
