/** Further out: hamlets with light in the windows, animals and hay in the fields, wind turbines, banners down the fronts of a town, and in the league a car made of light. */
import * as THREE from "three";
import { rng } from "../../sim/math.ts";
import type { Track } from "../../sim/track.ts";
import type { Dressing } from "./banks.ts";
import type { Clear } from "./place.ts";
import { FIELD, GRASS, HALL, STAND, type Building } from "./real.ts";
import { Shape } from "./props.ts";

export interface Afar { update(time: number): void }
type Ask = Dressing & { free: Clear; busy: Clear; setting: string; real: boolean; /** What the map says grows there; null in the league. */ cover: ((x: number, z: number) => number) | null; walls: string[]; roofs: string[] };

function things(): Record<string, Shape> {
  const S: Record<string, Shape> = {};
  // Animals and bales, simple as toys: nobody gets closer than fifty metres.
  { const s = new Shape(); s.put(new THREE.SphereGeometry(1, 8, 6).scale(0.42, 0.44, 0.85).translate(0, 1.0, 0), "#ffffff", { paint: 1 }).put(new THREE.SphereGeometry(1, 7, 5).scale(0.2, 0.22, 0.36).translate(0, 1.12, -1.05), "#ffffff", { paint: 2 }).box(0.44, 0.5, 0.5, 0, 1.06, 0.25, "#ffffff", { paint: 2 }); for (const x of [-0.24, 0.24]) for (const z of [-0.55, 0.55]) s.box(0.13, 0.75, 0.13, x, 0.38, z, "#ffffff", { paint: 1 }); S.cow = s; }
  { const s = new Shape(); s.put(new THREE.IcosahedronGeometry(1, 1).scale(0.33, 0.32, 0.5).translate(0, 0.62, 0), "#ece6d8").put(new THREE.SphereGeometry(1, 6, 5).scale(0.12, 0.15, 0.2).translate(0, 0.72, -0.56), "#2a2622"); for (const x of [-0.16, 0.16]) for (const z of [-0.26, 0.26]) s.box(0.07, 0.4, 0.07, x, 0.2, z, "#2a2622"); S.sheep = s; }
  { const s = new Shape(); s.tube(0.75, 1.25, 0, 0, 0.74, 0, "#c9ab62", {}, 12).tube(0.5, 1.27, 0, 0, 0.74, 0, "#a88a48", {}, 10); S.bale = s; }
  // A house under a pitched roof, and a barn. Paint 1 walls, 2 roof.
  const house = (w: number, d: number, h: number, r: number, barn: boolean): Shape => { const s = new Shape(), a = w / 2, b = d / 2, e = 0.45, lamp = { glow: 2.6 }; s.box(w, h + 2, d, 0, h / 2 - 1, 0, "#ffffff", { paint: 1 }); for (const q of [-1, 1]) { s.face(q > 0 ? [[-a - e, h - 0.25, b + e], [a + e, h - 0.25, b + e], [a + e, h + r, 0], [-a - e, h + r, 0]] : [[a + e, h - 0.25, -b - e], [-a - e, h - 0.25, -b - e], [-a - e, h + r, 0], [a + e, h + r, 0]], "#ffffff", { paint: 2 }); s.face(q > 0 ? [[a, h, b], [a, h, -b], [a, h + r, 0]] : [[-a, h, -b], [-a, h, b], [-a, h + r, 0]], "#efefef", { paint: 1 }); }
    if (barn) { for (const q of [-1, 1]) s.box(3.4, 3.4, 0.08, 0, 1.7, q * (b + 0.03), "#5a3a26").box(0.12, 3.4, 0.1, 0, 1.7, q * (b + 0.05), "#e9e4d6"); return s; } s.box(0.7, 1.8, 0.7, a * 0.45, h + r * 0.85, -b * 0.3, "#8a5a48"); for (const q of [-1, 1]) { for (let i = 0; i < Math.floor(w / 2.6); i++) for (let k = 0; k < Math.floor(h / 2.6); k++) { const x = -a + 1.5 + i * 2.6; if (q > 0 && k === 0 && i === 1) s.box(1.0, 2.1, 0.07, x, 1.05, q * (b + 0.03), "#4a3226"); else s.box(1.24, 1.44, 0.05, x, 1.55 + k * 2.6, q * (b + 0.02), "#f1efe8").box(1.0, 1.2, 0.07, x, 1.55 + k * 2.6, q * (b + 0.03), (i + k * 2 + (q > 0 ? 0 : 1)) % 3 ? "#ffd08a" : "#20262d", (i + k * 2 + (q > 0 ? 0 : 1)) % 3 ? lamp : {}); } } return s; };
  S.house = house(9, 7.5, 5.2, 3.4, false); S.cottage = house(7.5, 6.5, 2.9, 3.0, false); S.barn = house(16, 9.5, 5.2, 4.2, true);
  { const s = new Shape(); s.box(6, 7, 13, 0, 3, 2, "#ffffff", { paint: 1 }); for (const q of [-1, 1]) s.face(q > 0 ? [[3.3, 6.3, 8.8], [3.3, 6.3, -4.6], [0, 11, -4.6], [0, 11, 8.8]] : [[-3.3, 6.3, -4.6], [-3.3, 6.3, 8.8], [0, 11, 8.8], [0, 11, -4.6]], "#ffffff", { paint: 2 }); s.face([[-3, 6.5, 8.5], [3, 6.5, 8.5], [0, 10.8, 8.5]], "#efefef", { paint: 1 }).box(4.2, 16, 4.2, 0, 7, -6, "#ffffff", { paint: 1 }).tube(3.2, 9, 1, 0, 19.4, -6, "#ffffff", { paint: 2 }, 4, 0.05).box(0.12, 1.6, 0.12, 0, 24.4, -6, "#d9b21e").box(0.8, 0.12, 0.12, 0, 24.6, -6, "#d9b21e"); for (const z of [-1, 2.4, 5.8]) for (const q of [-1, 1]) s.box(0.06, 2.6, 0.9, q * 3.02, 3.6, z, "#ffcf8a", { glow: 1.6 }); s.tube(0.9, 0.08, 2, 0, 12, -8.13, "#f1efe8", {}, 14); S.church = s; }
  { const s = new Shape(); s.tube(1.6, 74, 1, 0, 37, 0, "#eceff1", {}, 10, 0.95).box(2.2, 2.4, 6.4, 0, 75, 0.4, "#eceff1").box(0.5, 0.5, 0.5, 0, 76.5, 2, "#ff2a18", { glow: 6 }); S.mast = s; }
  { const s = new Shape(); s.put(new THREE.SphereGeometry(1.25, 10, 7), "#eceff1"); for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283, g = new THREE.CylinderGeometry(0.12, 1.0, 34, 5).scale(1, 1, 0.28).translate(0, 18, 0).rotateZ(a); s.put(g, "#f1f3f5"); } S.rotor = s; }
  return S;
}

export function buildAfar(t: Track, o: Ask): Afar {
  const S = things(), { rnd, ground: G } = o, wild = ["forest", "plain", "coast"].includes(o.setting), steps: ((time: number) => void)[] = [], M = new THREE.Matrix4();
  /** A spot beside the lap, `over` metres behind the barrier, or null where something else is. */
  const spot = (lo: number, hi: number, room: number): { x: number; z: number; yaw: number } | null => { const j = Math.floor(rnd() * t.n), sd = rnd() < 0.5 ? 1 : -1, d = (sd > 0 ? t.wallR : t.wallL)[j]! + lo + rnd() * (hi - lo), x = t.px[j]! - t.tz[j]! * sd * d, z = t.pz[j]! + t.tx[j]! * sd * d; return o.free(x, z, lo * 0.8) && !o.busy(x, z, room) ? { x, z, yaw: Math.atan2(-t.tz[j]! * sd, t.tx[j]! * sd) } : null; }, meadow = (x: number, z: number): boolean => !o.cover || o.cover(x, z) === GRASS || o.cover(x, z) === FIELD;
  if (wild && o.detail > 0.5) {
    // Herds, each looking about the same way.
    for (let h = 0, i = 0; h < 7 && i < 90; i++) { const q = spot(46, 170, 16); if (!q || !meadow(q.x, q.z)) continue; h++; const kind = rnd(), way = rnd() * 6.28, col = [["#f1efe8", "#1c1a18"], ["#6a4128", "#7a5236"], ["#1f1c1a", "#2a2623"], ["#c9b48e", "#d9c8a6"]][Math.floor(rnd() * 4)]!; for (let e = 0, n = 7 + Math.floor(rnd() * 9); e < n; e++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * 21, x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d; if (!o.free(x, z, 14) || o.busy(x, z, 3) || !meadow(x, z)) continue; o.heap(x, z).stamp(kind < 0.4 ? S.cow! : kind < 0.72 ? S.sheep! : S.bale!, x, G.drawn(x, z) - 0.03, z, way + (rnd() - 0.5) * (kind < 0.72 ? 2.6 : 0.3), { paint: col, size: 0.94 + rnd() * 0.2 }); } }
    // Hamlets for the league; a real place has its own houses.
    if (!o.real || !o.cover) for (let h = 0, i = 0; h < 3 && i < 200; i++) { const q = spot(95, 175, 34); if (!q || !o.free(q.x, q.z, 74)) continue; h++; const c = G.drawn(q.x, q.z), put = (s: Shape, x: number, z: number, yaw: number): void => { const y = G.drawn(x, z); if (Math.abs(y - c) > 13 || !o.free(x, z, 52)) return; o.heap(x, z).stamp(s, x, y - 0.2, z, yaw, { paint: [o.walls[Math.floor(rnd() * o.walls.length)]!, o.roofs[Math.floor(rnd() * o.roofs.length)]!] }); }; if (h !== 2) o.heap(q.x, q.z).stamp(S.church!, q.x, c - 0.6, q.z, q.yaw, { paint: ["#e6e0d2", "#4a3a34"] }); for (let e = 0; e < 11; e++) { const a = e * 2.4, d = 15 + e * 2.7, x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d; put(e % 5 === 4 ? S.barn! : rnd() < 0.5 ? S.house! : S.cottage!, x, z, Math.floor(rnd() * 4) * 1.57 + q.yaw); } }
  }
  if (o.real && ["plain", "coast", "forest", "desert"].includes(o.setting) && o.detail > 0.5) {
    const at: { x: number; y: number; z: number; yaw: number; k: number }[] = [], yaw = rnd() * 6.28; for (let i = 0; i < 160 && at.length < 7; i++) { const q = spot(250, 520, 30); if (!q || !o.free(q.x, q.z, 230) || at.some((e) => Math.hypot(e.x - q.x, e.z - q.z) < 210)) continue; const y = G.land(q.x, q.z).y; at.push({ x: q.x, y, z: q.z, yaw: yaw + (rnd() - 0.5) * 0.3, k: rnd() * 6 }); o.heap(q.x, q.z).stamp(S.mast!, q.x, y - 1, q.z, yaw); }
    if (at.length) { const im = o.move(S.rotor!, at.length), Y = new THREE.Matrix4(), Z = new THREE.Matrix4(); im.frustumCulled = false; steps.push((time) => { at.forEach((q, i) => im.setMatrixAt(i, M.makeTranslation(q.x - Math.sin(q.yaw) * 3.4, q.y + 74, q.z - Math.cos(q.yaw) * 3.4).multiply(Y.makeRotationY(q.yaw)).multiply(Z.makeRotationZ(time * 0.95 + q.k)))); im.instanceMatrix.needsUpdate = true; }); }
  }
  return { update(time) { for (const f of steps) f(time); } };
}

/** Long banners down the fronts that look at the road. */
export function dressFronts(t: Track, list: readonly Building[], o: Dressing, near: (x: number, z: number) => readonly [number, number]): void {
  const r = rng(list.length + 77); let n = 0;
  for (const b of list) {
    if (b.style === STAND || b.style === HALL || b.lift || b.h < 9 || n > 260) continue; const c = b.p.length / 2; for (let i = 0; i < c; i++) {
      const k = (i + 1) % c, ax = b.p[i * 2]!, az = b.p[i * 2 + 1]!, bx = b.p[k * 2]!, bz = b.p[k * 2 + 1]!, L = Math.hypot(bx - ax, bz - az); if (L < 9) continue; const mx = (ax + bx) / 2, mz = (az + bz) / 2, [j, d] = near(mx, mz), side = (mz - t.pz[j]!) * t.tx[j]! - (mx - t.px[j]!) * t.tz[j]! > 0 ? 1 : -1, over = d - (side > 0 ? t.wallR : t.wallL)[j]!; if (over > 34 || over < 0.5 || r() > 0.55) continue;
      let nx = (bz - az) / L, nz = -(bx - ax) / L; const to = (t.px[j]! - mx) * nx + (t.pz[j]! - mz) * nz; if (Math.abs(to) < d * 0.55) continue; if (to < 0) { nx = -nx; nz = -nz; } const many = L > 24 ? 2 : 1, w = 2.0 + r() * 0.8, h = Math.min(11, b.h * 0.55), y = o.ground.land(mx, mz).y + 4.3; for (let q = 0; q < many; q++) { const off = many > 1 ? (q - 0.5) * L * 0.5 : (r() - 0.5) * L * 0.3, x = mx + ((bx - ax) / L) * off + nx * 0.32, z = mz + ((bz - az) / L) * off + nz * 0.32; o.ads.hang([x - (nz * w) / 2, y, z + (nx * w) / 2], [x + (nz * w) / 2, y, z - (nx * w) / 2], h, Math.floor(r() * 16), { turned: true, sway: 0.09 }); n++; }
    }
  }
}

/** The league's landmark: tonight's car ten times as big, drawn in light, turning over the trees in the colours of whoever leads. */
export function hologram(parts: readonly THREE.BufferGeometry[], at: THREE.Vector3, uTime: { value: number }, keep: <T extends { dispose(): void }>(x: T) => T): { root: THREE.Group; colours: (a: string, b: string) => void } {
  const uA = { value: new THREE.Color("#75e8f1") }, uB = { value: new THREE.Color("#ea70d0") }, root = new THREE.Group(), m = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, premultipliedAlpha: true, uniforms: { uTime, uA, uB }, vertexShader: "varying vec3 vN,vV,vP; void main(){ vP=position; vec4 p=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-p.xyz); gl_Position=projectionMatrix*p; }", fragmentShader: `varying vec3 vN,vV,vP; uniform vec3 uA,uB; uniform float uTime; void main(){ float rim=pow(1.-abs(dot(normalize(vN),vV)),2.2), y=vP.y*26.-uTime*.8, w=fwidth(y), line=mix(smoothstep(.5-w,.5,abs(fract(y)-.5)+.12),.4,smoothstep(.3,.8,w)); float band=smoothstep(.10,.0,abs(fract(vP.z*.12-uTime*.09)-.5)-.0)*.8, flick=.9+.1*sin(uTime*37.)*sin(uTime*13.); vec3 c=mix(uB,uA,smoothstep(.2,.9,vP.y)); gl_FragColor=vec4(c*(rim*1.1+line*.16+band*.35)*flick,0.); }` }));
  for (const g of parts) { const q = new THREE.Mesh(g, m); q.renderOrder = 4; root.add(q); }
  const cone = new THREE.Mesh(keep(new THREE.CylinderGeometry(26, 2.2, 24, 28, 1, true).translate(0, -13, 0)), keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, premultipliedAlpha: true, uniforms: { uA }, vertexShader: "varying float vY; void main(){ vY=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying float vY; uniform vec3 uA; void main(){ gl_FragColor=vec4(uA*pow(1.-vY,1.6)*.10,0.); }" }))); cone.renderOrder = 4; const body = new THREE.Group(); body.add(...root.children); body.scale.setScalar(10); root.add(body, cone); root.position.copy(at);
  return { root, colours(a, b) { uA.value.set(a); uB.value.set(b); const lift = (c: THREE.Color): void => { const k = Math.max(c.r, c.g, c.b); if (k < 0.35) c.addScalar(0.3); }; lift(uA.value); lift(uB.value); } };
}
