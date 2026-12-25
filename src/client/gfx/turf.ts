/** Real blades of grass beside the road. Only the stretch round the camera exists; it is sown again as you drive on, always the same at the same spot. */
import * as THREE from "three";
import { mod, rng } from "../../sim/math.ts";
import { at, soilAt, type Track } from "../../sim/track.ts";
import { std, type Stage } from "./shade.ts";

const TILE = 20;
export interface Turf { root: THREE.Group; update(cam: THREE.Vector3): void }
/** `bare`: places where the ground is something else, by sample and side. */
export function buildTurf(t: Track, o: Stage & { detail: number; colour: THREE.Color; near: (x: number, z: number) => readonly [number, number]; bare: (i: number, side: number, ed: number) => boolean }): Turf | null {
  if (o.detail < 0.5) return null;
  const reach = o.detail < 0.8 ? 32 : o.detail < 1 ? 50 : 72, dense = o.detail < 0.8 ? 3 : o.detail < 1 ? 5.5 : 8, MOST = Math.ceil(TILE * 2 * 9 * dense), n = Math.max(1, Math.floor(t.length / TILE)), span = Math.ceil(reach / TILE) + 1;
  // One tuft: nine blades, each a bent strip of two pieces. position: foot and share of the height; aB: which way it is wide and which way it leans.
  const pos: number[] = [], way: number[] = [], idx: number[] = [], q0 = rng(5); for (let k = 0; k < 9; k++) { const a = q0() * 6.28, d = 0.5 * Math.sqrt(q0()), x = Math.cos(a) * d, z = Math.sin(a) * d, y = q0() * 6.28, l = 0.25 + q0() * 0.55, h = 0.6 + q0() * 0.4, b = pos.length / 3; for (const [e, v] of [[-1, 0], [1, 0], [-0.7, 0.55], [0.7, 0.55], [0, 1]] as const) { pos.push(x, v * h, z); way.push(Math.cos(y) * e, Math.sin(y) * e, Math.cos(a + 0.6) * l * v * v * h, Math.sin(a + 0.6) * l * v * v * h); } idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4); }
  const m = o.keep(std({ side: THREE.DoubleSide, roughness: 0.95, envMapIntensity: 0.4 }));
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: o.uTime, uCol: { value: o.colour }, uReach: { value: reach } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 iA,iB,aB; uniform float uTime,uReach; varying vec3 vT;").replace("#include <beginnormal_vertex>", "vec3 objectNormal=normalize(vec3(aB.z*.35,1.,aB.w*.35));")
      .replace("#include <begin_vertex>", `float far_=distance(cameraPosition,iA.xyz), near_=1.-smoothstep(uReach*.5,uReach,far_); vec2 w_=vec2(sin(uTime*1.6+iA.x*.31+iA.z*.2),cos(uTime*1.3+iA.z*.33))*.16+vec2(sin(uTime*5.1+iA.x*2.),0.)*.05; float c_=cos(iB.x), s_=sin(iB.x), h_=iA.w*near_;
vec2 q=position.xz*iB.y+aB.xy*(.0045+far_*.00042)+aB.zw*h_; q=vec2(q.x*c_+q.y*s_,-q.x*s_+q.y*c_)+w_*h_*position.y*position.y; vec3 transformed=iA.xyz+vec3(q.x,position.y*h_-.01,q.y); if(near_<=.0) transformed=iA.xyz; vT=vec3(iB.z,iB.w,position.y);`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vT; uniform vec3 uCol;")
      .replace("#include <color_fragment>", "vec3 dry=vec3(1.05,.88,.46)*dot(uCol,vec3(.4,.8,.2)); diffuseColor.rgb=mix(uCol*vec3(.95,1.,.9),dry,vT.y)*(.38+1.25*vT.z)*vT.x;")
      .replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal; float faceDirection=1.;");
  };
  interface Tile { k: number; used: number; mesh: THREE.Mesh; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; g: THREE.InstancedBufferGeometry }
  const pool: Tile[] = [], P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }; let clock = 0;
  const root = new THREE.Group(); o.put(root);
  const make = (): Tile => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute("aB", new THREE.Float32BufferAttribute(way, 4)); g.setIndex(idx); const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute("iA", a); g.setAttribute("iB", b); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); o.keep(g); const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; root.add(mesh); return { k: -1, used: 0, mesh, a, b, g }; };
  const sow = (T: Tile, k: number): void => {
    const r = rng(k * 7919 + 17), A = T.a.array as Float32Array, B = T.b.array as Float32Array; let c = 0, lo = Infinity, hi = -Infinity; const s0 = (k * t.length) / n, len = t.length / n;
    for (const side of [-1, 1]) {
      const mid = Math.floor(mod(s0 + len / 2, t.length) / t.ds) % t.n, wide = Math.min(11, (side > 0 ? t.wallR : t.wallL)[mid]! - t.hw[mid]!), want = Math.min(MOST / 2, len * wide * dense);
      for (let q = 0; q < want && c < MOST; q++) {
        const s = s0 + r() * len, i = Math.floor(mod(s, t.length) / t.ds) % t.n, hw = t.hw[i]!, room = (side > 0 ? t.wallR : t.wallL)[i]! - hw, wide = (side > 0 ? t.wideR : t.wideL)[i]!, kerb = wide > 0.15 ? wide * (1 + t.rim) + 0.12 : 0.28, paved = (side > 0 ? t.runR : t.runL)[i]!, foot = r() < 0.09, ed = foot ? room - 0.1 - r() * 0.3 : kerb + (Math.min(room, 11) - kerb - 0.1) * r() ** 1.25; if (ed < kerb || ed < paved || (ed > 1.5 && !foot && soilAt(t, i, ed, side > 0) === 1) || ed > room || o.bare(i, side, ed)) continue;
        at(t, s, side * (hw + ed), P); A[c * 4] = P.x; A[c * 4 + 1] = P.y; A[c * 4 + 2] = P.z; A[c * 4 + 3] = foot ? 0.22 + r() * 0.3 : (0.075 + r() * 0.075) * (1 + 0.7 * (ed / 11)); B[c * 4] = r() * 6.28; B[c * 4 + 1] = 0.34 + r() * 0.3; B[c * 4 + 2] = 0.8 + r() * 0.45; B[c * 4 + 3] = r() < 0.1 ? 0.75 : r() * 0.22; lo = Math.min(lo, P.y); hi = Math.max(hi, P.y); c++;
      }
    }
    T.k = k; T.g.instanceCount = c; T.a.needsUpdate = T.b.needsUpdate = true; at(t, s0 + len / 2, 0, P); T.g.boundingSphere!.center.set(P.x, P.y, P.z); T.g.boundingSphere!.radius = 34 + TILE / 2 + (hi > lo ? hi - lo : 0);
  };
  return { root, update(cam) {
    clock++; const [i, d] = o.near(cam.x, cam.z), c = Math.floor((i * t.ds * n) / t.length); for (const T of pool) if (T.used !== clock) T.mesh.visible = false; if (d > 60) return; let fresh = 0;
    for (let q = -span; q <= span; q++) { const k = mod(c + q, n); let T = pool.find((x) => x.k === k); if (!T) { if (fresh > 2 && pool.length >= span * 2 + 1) continue; T = pool.length < (span * 2 + 1) * 2 + 2 ? undefined : pool.reduce((a, b) => (b.used < a.used ? b : a)); if (!T) { T = make(); pool.push(T); } sow(T, k); fresh++; } T.used = clock; T.mesh.visible = T.g.instanceCount > 0; }
  } };
}
