/**
 * Grass that stands up. Close to the camera there are many narrow blades, further off fewer and wider ones, always just as many as it takes to hide the ground: from the seat you look at grass from the side,
 * and one blade thirty metres away covers three metres of what is behind it. So a closed meadow costs hardly more triangles than a car, on a phone too.
 * The blades take their colour from the same formula as the ground below them, or they would look like hair on a carpet.
 */
import * as THREE from "three";
import { mod, rng, smooth } from "../../sim/math.ts";
import { at, soilAt, type Track } from "../../sim/track.ts";
import { lean } from "../path.ts";
import { DULL, NOISE, std, type Stage } from "./shade.ts";
import { cut, rush } from "./tiles.ts";

/**
 * The colour of a mown verge, `dry`: how much of the summer has got to it. `base`: the plain colour, `ed`: metres from the road, `room`: from the road to the barrier, `gn` and `big`: small and large differences, 0 to 1.
 * It is mown in lanes along the road, trodden and dusty beside it, and nobody gets close enough to the barrier with the mower.
 */
export const verge = (dry: number): string => /* glsl */ `vec3 verge(vec3 base,float ed,float room,float gn,float big){ float l=abs(fract(ed/5.2+.05*gn)-.5)*2.; vec3 g=base*mix(vec3(.80,.90,.78),vec3(1.26,1.12,.86),gn)*(.87+.27*smoothstep(.42,.58,l)*step(1.,ed)*step(ed,room-1.4));
 g=mix(g,vec3(1.12,.92,.50)*dot(base,vec3(.45,.75,.2)),smoothstep(.50,.82,big+.25*(gn-.5))*${dry.toFixed(2)}); g=mix(g,vec3(.085,.074,.050),.42*smoothstep(.7,.0,ed+(gn-.5)*.7)); return mix(g,g*vec3(1.22,1.04,.70),smoothstep(room-1.7,room-.6,ed)); }`;
/** What share of the blades still stands at that distance. */
export const THIN = lean ? 5.5 : 7.5;
/** At speed nobody sees single blades. Then fewer and wider ones stand, by up to this much, and they hide the ground just as well. */
export const HURRY = 0.8; const hurry = (r: number): number => 1 + HURRY * smooth(0.15, 0.7, r);
export interface Turf { root: THREE.Group; /** How far there are blades, m. */ reach: number; update(cam: THREE.Vector3): void }
export interface TurfOptions extends Stage {
  detail: number; /** How dry it is, as in `verge`. */ dry: number; /** The plain colour of the grass. */ colour: THREE.Color; /** Where the sun is. */ sun: THREE.Vector3; /** Shader code for the light of the lamps, and its colour. */ pools: string; uLampCol: { value: THREE.Color };
  near(x: number, z: number): readonly [number, number]; /** Places where the ground is something else, by sample and side. */ bare(i: number, side: number, ed: number): boolean;
}
const BLADES = lean ? 9 : 11, WIDE = 16;
/** One clump. position: which edge, how far up, how tall. aB: where it grows, which way it leans, and how much. */
function clump(fine: boolean): { pos: number[]; way: number[]; idx: number[] } {
  const pos: number[] = [], way: number[] = [], idx: number[] = [], r = rng(5);
  for (let k = 0; k < BLADES; k++) { const a = r() * 6.28, d = Math.sqrt((k + 0.5) / BLADES), y = a + (r() - 0.5) * 2.4, l = 0.12 + r() * 0.62, h = 0.62 + r() * 0.38, b = pos.length / 3; for (const [e, v] of fine ? ([[-1, 0], [1, 0], [-0.72, 0.55], [0.72, 0.55], [0, 1]] as const) : ([[-1, 0], [1, 0], [0, 1]] as const)) { pos.push(e, v, h); way.push(Math.cos(a) * d, Math.sin(a) * d, y, l); } if (fine) idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4); else idx.push(b, b + 1, b + 2); }
  return { pos, way, idx };
}
export function buildTurf(t: Track, o: TurfOptions): Turf {
  /** Clumps to the square metre right in front of the camera. */ const dense = lean ? (o.detail < 0.4 ? 5 : o.detail < 0.55 ? 9 : o.detail < 0.8 ? 14 : 20) : o.detail < 0.5 ? 8 : o.detail < 0.8 ? 15 : o.detail < 1 ? 25 : 40, reach = lean ? (o.detail < 0.4 ? 26 : 38) : o.detail < 0.5 ? 34 : o.detail < 0.8 ? 48 : o.detail < 1 ? 66 : 84;
  const LONG = lean ? 6 : 5, n = Math.max(1, Math.floor(t.length / LONG)), len = t.length / n, span = Math.ceil(reach / LONG), wide = (lean ? 0.0060 : 0.0048) * Math.sqrt(25 / dense), stand = (d: number): number => 1 / ((1 + (d / THIN) ** 2) * hurry(rush.value));
  /** Tickets: the lower the number, the longer a clump stays when the grass thins out. They are dealt in order, so the first so many of a tile are the ones to draw. */ const DEAL = Math.ceil(dense * len * 13), MOST = DEAL + 32;
  const m = o.keep(std({ roughness: 0.95, envMapIntensity: 0.4 }, false));
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: o.uTime, uCol: { value: o.colour }, uReach: { value: reach }, uSunAt: { value: o.sun }, uLampCol: o.uLampCol, uRush: rush, uCut: cut });
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute vec4 iA,iB,aB; attribute vec3 iS; uniform float uTime,uReach,uRush,uCut; uniform vec3 uCol,uSunAt; varying vec3 vT,vLamp; varying float vBack;\n${NOISE}\n${verge(o.dry)}\n${o.pools}`)
      .replace("#include <beginnormal_vertex>", "float yaw_=aB.z+iB.x*6.2832; vec2 lean_=vec2(cos(yaw_),sin(yaw_)); vec3 objectNormal=normalize(vec3(lean_.x*.32,1.,lean_.y*.32));")
      .replace("#include <begin_vertex>", /* glsl */ `vec3 to_=cameraPosition-iA.xyz; float far_=length(to_), thin_=(1.+far_*far_/${(THIN * THIN).toFixed(1)})*(1.+${HURRY.toFixed(2)}*smoothstep(.15,.7,uRush*uCut)), grow_=clamp((1./thin_-iB.w)*thin_*4.,0.,1.)*(1.-smoothstep(uReach*.72,uReach,far_)), h_=iA.w*position.z*grow_, v_=position.y;
vec2 gust_=vec2(sin(uTime*1.6+iA.x*.31+iA.z*.2),cos(uTime*1.3+iA.z*.33))*.16+vec2(sin(uTime*5.1+iA.x*2.),0.)*.06, c_=normalize(to_.xz+1e-4), r_=normalize(vec2(c_.y,-c_.x)+c_*(fract(aB.z*7.3+iB.x*5.)-.5)*1.1);
vec2 q_=aB.xy*(.11+.10*iB.y)*(1.+far_*.07)+lean_*(aB.w*h_*v_*v_)+r_*(position.x*${wide.toFixed(5)}*sqrt(thin_)*(.75+.5*iB.y))+gust_*h_*v_*v_; vec3 transformed=iA.xyz+vec3(q_.x,h_*v_*(1.-.28*aB.w*v_)-.012,q_.y); if(grow_<=0.) transformed=iA.xyz;
vec2 at_=iA.xz; float gn_=textureLod(uLayers,at_*.00547,1.).r, big_=textureLod(uLayers,at_*.000703,0.).r; vec3 tone_=verge(uCol,iS.y,iS.z,gn_,big_); tone_=mix(tone_,vec3(1.30,1.06,.52)*dot(tone_,vec3(.45,.75,.2)),iB.z);
${lean ? "/* At speed nobody sees single blades, only their colour. */ float run_=smoothstep(.12,.62,uRush*uCut)*.85;" : "const float run_=0.;"} vT=tone_*mix(mix(1.,mix(.40,1.42,v_),clamp(1.35-far_*.012,0.,1.))*(.80+.42*iB.y),.93,run_); float sd_=iS.x<0.?-1.:1.; vLamp=uLampCol*lamps(abs(iS.x)-1.,sd_*(iS.y+6.))*.9; vBack=1.6*v_*pow(max(0.,-dot(normalize(to_),uSunAt)),3.);`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vT,vLamp; varying float vBack;").replace("#include <color_fragment>", "diffuseColor.rgb=vT;")
      // With the sun behind them blades light up from inside.
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${DULL(".85")}\n` + "reflectedLight.directDiffuse*=1.+vBack*vec3(1.1,1.15,.6); reflectedLight.directDiffuse+=diffuseColor.rgb*vLamp;");
  };
  /** A piece of the verge on one side of the road, k counts both sides. Small pieces, because most of what is right beside the camera is not in the picture. */ interface Tile { k: number; used: number; mesh: THREE.Mesh; full: THREE.InstancedBufferGeometry; plain: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; c: THREE.InstancedBufferAttribute; share: Float32Array; count: number; x: number; z: number; /** Half its width, m. */ half: number }
  const pool: Tile[] = [], P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, kinds = [clump(true), clump(false)] as const; let clock = 0;
  const root = new THREE.Group(); o.put(root);
  const make = (): Tile => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), b = new THREE.InstancedBufferAttribute(new Uint8Array(MOST * 4), 4, true), c = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3); for (const q of [a, b, c]) q.setUsage(THREE.DynamicDrawUsage);
    const [full, plain] = kinds.map((K) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(K.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(K.pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute("aB", new THREE.Float32BufferAttribute(K.way, 4)); g.setIndex(K.idx); g.setAttribute("iA", a); g.setAttribute("iB", b); g.setAttribute("iS", c); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); return o.keep(g); }) as [THREE.InstancedBufferGeometry, THREE.InstancedBufferGeometry];
    const mesh = new THREE.Mesh(full, m); mesh.receiveShadow = true; root.add(mesh); return { k: -1, used: 0, mesh, full, plain, a, b, c, share: new Float32Array(MOST), count: 0, x: 0, z: 0, half: 0 };
  };
  const sow = (T: Tile, k: number): void => {
    const r = rng(k * 7919 + 17), A = T.a.array as Float32Array, B = T.b.array as Uint8Array, C = T.c.array as Float32Array, s0 = (k >> 1) * len, side = k & 1 ? 1 : -1; let c = 0, lo = Infinity, hi = -Infinity, wide_ = 0;
    for (let q = 0; q < DEAL && c < MOST; q++) {
      const u = (q + 0.5) / DEAL, s = s0 + r() * len, i = Math.floor(mod(s, t.length) / t.ds) % t.n, right = side > 0, hw = t.hw[i]!, room = (right ? t.wallR : t.wallL)[i]! - hw, rim = (right ? t.wideR : t.wideL)[i]!, from = Math.max(rim > 0.15 ? rim * (1 + t.rim) + 0.02 : 0, (right ? t.runR : t.runL)[i]!), luck = r();
      // Most of it anywhere, some along the edge of the road so that no edge is a line, some at the foot of the barrier where nobody mows.
      const foot = luck < 0.10, rim_ = !foot && luck < 0.17, f = r(), to = Math.min(room, WIDE), /* The far side of a wide verge is never close to the camera. */ out = foot ? room - 0.06 - f * f * 1.1 : rim_ ? from + f * 0.16 : from + (to - from) * f ** 1.35;
      if (out < from || out > room - 0.03 || (!foot && !rim_ && u > 1.25 * stand(out * 0.85)) || (out > 1.5 && !foot && soilAt(t, i, out, right) === 1) || o.bare(i, side, out)) continue;
      at(t, s, side * (hw + out), P); const long = room - out < 1.2 && room > 2.2; A[c * 4] = P.x; A[c * 4 + 1] = P.y; A[c * 4 + 2] = P.z; A[c * 4 + 3] = long ? 0.16 + r() * 0.26 : out < 0.6 ? 0.045 + r() * 0.055 : (0.075 + r() * 0.06) * (1 + 0.55 * Math.min(1, out / 7));
      B[c * 4] = r() * 255; B[c * 4 + 1] = r() * 255; B[c * 4 + 2] = r() < (long ? 0.4 : 0.07) ? 110 + r() * 110 : r() * 26; B[c * 4 + 3] = Math.min(254, u * 255); C[c * 3] = side * (mod(s, t.length) + 1); C[c * 3 + 1] = out; C[c * 3 + 2] = room; T.share[c] = u; lo = Math.min(lo, P.y); hi = Math.max(hi, P.y); wide_ = Math.max(wide_, hw + out); c++;
    }
    T.k = k; T.count = c; T.a.needsUpdate = T.b.needsUpdate = T.c.needsUpdate = true; const m0 = t.hw[Math.floor(mod(s0 + len / 2, t.length) / t.ds) % t.n]!; at(t, s0 + len / 2, (side * (m0 + wide_)) / 2, P); T.x = P.x; T.z = P.z; T.half = Math.max(0, wide_ - m0) / 2; for (const g of [T.full, T.plain]) { g.boundingSphere!.center.set(P.x, (lo + hi) / 2 || P.y, P.z); g.boundingSphere!.radius = Math.hypot(len / 2, T.half, hi > lo ? (hi - lo) / 2 : 0) + 0.6 + len * 0.15; }
  };
  return { root, reach, update(cam) {
    clock++; const [i, d] = o.near(cam.x, cam.z), c = Math.floor((i * t.ds * n) / t.length); for (const T of pool) if (T.used !== clock) T.mesh.visible = false; if (d > 60) return; let fresh = 0;
    // Nearest first, so that nobody sees bare ground in front of the car while the far end is being sown.
    for (let j = 0; j <= span * 4 + 1; j++) {
      const e = j >> 1, q = e % 2 ? (e + 1) / 2 : -e / 2, k = mod(c + q, n) * 2 + (j & 1); let T = pool.find((x) => x.k === k); if (!T) { if (fresh > 3 && pool.length >= span * 4 + 2) continue; T = pool.length < span * 4 + 8 ? undefined : pool.reduce((a, b) => (b.used < a.used ? b : a)); if (!T) { T = make(); pool.push(T); } sow(T, k); fresh++; }
      const gap = Math.max(0, Math.hypot(T.x - cam.x, T.z - cam.z) - Math.hypot(len * 0.55, T.half)); T.used = clock; const most = stand(gap); let a = 0, b = T.count; while (a < b) { const h = (a + b) >> 1; if (T.share[h]! < most) a = h + 1; else b = h; } const g = gap > (lean ? 4 : 9) ? T.plain : T.full; if (T.mesh.geometry !== g) T.mesh.geometry = g; g.instanceCount = a; T.mesh.visible = a > 0 && gap < reach;
    }
  } };
}
