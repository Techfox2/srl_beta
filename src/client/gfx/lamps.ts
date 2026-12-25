/** Lamps along the road: street lamps with an arm over the kerb in towns, tall floodlight masts behind the barrier everywhere else. And their light, on the road and on the cars that pass. */
import { lean } from "../path.ts";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mod } from "../../sim/math.ts";
import { at, type Track } from "../../sim/track.ts";
import { std, type Stage } from "./shade.ts";

export type LampKind = "street" | "mast";
export interface LampOptions extends Stage {
  kind: LampKind; /** 0 off (they still stand there), 1 deep night. */ lights: number; /** How warm the light is, 0 white to 1 orange. */ warm: number; shadows: boolean;
  /** Under a roof. */ covered(i: number): boolean; /** Off every stretch of road, by so many metres. */ free(x: number, z: number, room: number): boolean; /** A building, a stand or water. */ taken(x: number, z: number, room: number): boolean;
}
/** Metres between two of them, by the kind. There is always an even number, so that left and right take turns all the way round. */
export function lampRow(t: Track, kind: LampKind): { n: number; gap: number } { const n = Math.max(8, 2 * Math.round(t.length / (kind === "street" ? 30 : 104) / 2)); return { n, gap: t.length / n }; }
const HIGH = { street: 9.05, mast: 24 } as const;

/** The light of a whole row of lamps as a function of the place on the road: `s` round the lap, `d` to the right. */
export function lampGLSL(t: Track, kind: LampKind): string {
  const { gap } = lampRow(t, kind), [along, across, off] = kind === "street" ? [6.2, 6.0, 2.4] : [30, 34, 5];
  return `float lamps(float s, float d){ float q=s/${gap.toFixed(4)}, i=floor(q+.5), a=(q-i)*${gap.toFixed(3)}, b=d-(mod(i,2.)<.5?-1.:1.)*${off.toFixed(1)}; return exp(-a*a/${(2 * along * along).toFixed(1)}-b*b/${(2 * across * across).toFixed(1)}); }`;
}

/** Two lamps near a car: where they are, and how strong, as the car's paint wants it. */
export interface Lamps { colour: THREE.Color; /** Writes the lamp behind and the lamp ahead of a place on the lap. */ near(s: number, a: THREE.Vector4, b: THREE.Vector4): void }

/** Round things have fewer corners on a phone. */ const R = (n: number): number => (lean ? Math.max(4, Math.round(n * 0.5)) : n);
export function streetLamp(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const arm = new THREE.CatmullRomCurve3([[0, 7.2, 0], [0, 8.1, 0.08], [0, 8.78, 0.55], [0, 9.04, 1.35], [0, 9.1, 2.3]].map((p) => new THREE.Vector3(...(p as [number, number, number])))), flat = (g: THREE.BufferGeometry) => g.toNonIndexed() as THREE.BufferGeometry;
  const metal = mergeGeometries([new THREE.CylinderGeometry(0.056, 0.085, 6.5, R(10)).translate(0, 4.0, 0), new THREE.CylinderGeometry(0.115, 0.13, 1.0, R(10)).translate(0, 0.5, 0), new THREE.CylinderGeometry(0.16, 0.17, 0.05, R(12)).translate(0, 0.03, 0), new THREE.TubeGeometry(arm, lean ? 7 : 16, 0.046, R(8)), new THREE.SphereGeometry(1, R(14), R(7), 0, Math.PI * 2, 0, Math.PI / 2).scale(0.155, 0.085, 0.4).translate(0, 9.1, 2.62), new THREE.CylinderGeometry(1, 1, 0.045, R(14)).scale(0.155, 1, 0.4).translate(0, 9.085, 2.62)].map(flat))!;
  return [metal, flat(new THREE.SphereGeometry(1, R(14), R(5), 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.125, 0.045, 0.34).translate(0, 9.06, 2.62))];
}
function mast(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const flat = (g: THREE.BufferGeometry) => g.toNonIndexed() as THREE.BufferGeometry, H = HIGH.mast, metal: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.14, 0.34, H, R(12)).translate(0, H / 2, 0), new THREE.CylinderGeometry(0.5, 0.55, 0.3, R(12)).translate(0, 0.15, 0)], light: THREE.BufferGeometry[] = [];
  // Three rows of round lamps on a frame that leans over the road, with a grating behind it to stand on.
  for (let r = 0; r < 3; r++) { const y = H - 0.7 + r * 0.72, z = 0.34 + r * 0.05; metal.push(new THREE.BoxGeometry(3.5, 0.07, 0.07).translate(0, y, z)); for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.86, turn = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2 + 0.58 + r * 0.05).rotateY((i - 1.5) * 0.13).translate(x, y - 0.02, z + 0.22); metal.push(turn(new THREE.CylinderGeometry(0.29, 0.17, 0.3, R(14), 1, true))); if (!lean) metal.push(turn(new THREE.CylinderGeometry(0.17, 0.12, 0.14, 12).translate(0, -0.2, 0))); light.push(turn(new THREE.CylinderGeometry(0.265, 0.265, 0.02, R(14)).translate(0, 0.1, 0))); } }
  for (const x of [-1.55, 1.55]) metal.push(new THREE.BoxGeometry(0.06, 1.6, 0.06).translate(x, H - 0.02, 0.36)); metal.push(new THREE.BoxGeometry(3.1, 0.05, 0.62).translate(0, H - 1.35, -0.12), new THREE.BoxGeometry(3.1, 0.04, 0.04).translate(0, H - 0.42, -0.42)); for (const x of [-1.5, -0.5, 0.5, 1.5]) metal.push(new THREE.BoxGeometry(0.04, 0.95, 0.04).translate(x, H - 0.88, -0.42));
  return [mergeGeometries(metal.map(flat))!, mergeGeometries(light.map(flat))!];
}

export function buildLamps(t: Track, o: LampOptions): Lamps {
  const { n, gap } = lampRow(t, o.kind), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, street = o.kind === "street", spots: (THREE.Vector4 | null)[] = [], stand: { x: number; y: number; z: number; r: number }[] = [], colour = new THREE.Color("#eef3ff").lerp(new THREE.Color("#ffb468"), o.warm), glow: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = i * gap, j = Math.floor(s / t.ds) % t.n, first = t.bowl[j] || (i % 2 ? 1 : -1); let put = false;
    // Right behind the barrier in a street: where a house stands there, the arm comes out of its wall. A mast finds itself a place further out, between stands and trees.
    if (!o.covered(j)) for (const [side, out] of (street ? [[first, 0.62], [first, 1.5], [-first, 0.62]] : [[first, 11], [first, 7], [first, 26], [first, 4], [-first, 9]]) as [number, number][]) {
      const d = side * ((side > 0 ? t.wallR : t.wallL)[j]! + out); at(t, s, d, P); if (!o.free(P.x, P.z, street ? 0.35 : 1.5) || (!street && o.taken(P.x, P.z, 2))) continue; const r = Math.atan2(side * P.tz, -side * P.tx), reach = street ? 2.62 : 0.5; stand.push({ x: P.x, y: P.y - (street ? 0.12 : 0.6), z: P.z, r }); const x = P.x + Math.sin(r) * reach, z = P.z + Math.cos(r) * reach, y = P.y + HIGH[o.kind] - 0.1; spots.push(new THREE.Vector4(x, y, z, 1)); glow.push(x, y, z); put = true; break;
    }
    if (!put) spots.push(null);
  }
  const [metal, light] = (street ? streetLamp() : mast()).map((g) => o.keep(g)) as [THREE.BufferGeometry, THREE.BufferGeometry], on = o.lights > 0.2, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), steel = o.keep(std({ color: street ? 0x3d4247 : 0x8b9097, metalness: 0.65, roughness: street ? 0.5 : 0.42 })), lens = o.keep(on ? new THREE.MeshBasicMaterial({ color: colour.clone().multiplyScalar((street ? 15 : 11) * Math.min(1, o.lights * 1.3)) }) : std({ color: 0xc9cdd0, roughness: 0.2 }));
  // In pieces, so that only the lamps in view are drawn.
  for (let a = 0; a < stand.length; a += 6) { const part = stand.slice(a, a + 6); for (const [g, m] of [[metal, steel], [light, lens]] as const) { const im = new THREE.InstancedMesh(g, m, part.length); part.forEach((p, k) => im.setMatrixAt(k, M.compose(V.set(p.x, p.y, p.z), Q.setFromAxisAngle(UP, p.r), ONE))); im.computeBoundingSphere(); im.castShadow = o.shadows && g === metal && !on; o.put(im); } }
  if (on && glow.length) {
    // Air and eyes make a little halo. It fades to nothing before its own edge, and never grows into a disc.
    const g = o.keep(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.Float32BufferAttribute(glow, 3)); const m = o.keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: colour.clone().multiplyScalar((street ? 0.5 : 0.62) * Math.min(1, o.lights * 1.2)) }, r: { value: street ? 1.5 : 4.4 } }, vertexShader: "uniform float r; varying float vK; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; float s=r*projectionMatrix[1][1]*620./max(1.,-p.z); gl_PointSize=clamp(s,3.,150.); vK=clamp(s/3.,.25,1.)*smoothstep(900.,300.,-p.z); }", fragmentShader: "uniform vec3 c; varying float vK; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard; float e=1.-d; gl_FragColor=vec4(c*(exp(-d*d*42.)*1.3+e*e*e*e*.42)*vK,0.); }" })); const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 4; o.put(p);
  }
  // What a lamp gives at the road below it, brought to the distance it hangs at.
  const power = o.lights * (street ? 8.5 * 9 ** 2 : 5.5 * 29 ** 2);
  const put = (k: number, v: THREE.Vector4): void => { const q = on ? spots[mod(k, n)] : null; if (q) v.set(q.x, q.y, q.z, power); else v.w = 0; }; return { colour, near(s, a, b) { const i = Math.floor(s / gap); put(i, a); put(i + 1, b); } };
}
