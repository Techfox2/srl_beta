/** Car models. Made by tools/cars (python pack.py), stored as small binary files, unpacked here into geometry. */
import { bytesOf } from "../bytes.ts";
import * as THREE from "three";
import { bodyOf, type CarSpec, specOf } from "../../sim/cars.ts";

/** Paint, trim and glass of one level of detail. */
export interface CarLod { paint: THREE.BufferGeometry; trim: THREE.BufferGeometry; glass: THREE.BufferGeometry | null }
/** face: 0 both flanks, 1 top read from behind, 2 top read from the front, 3 front, 4 rear. What: -1 the car's number, 0-15 a sponsor slot. */
export type Decal = [face: number, u: number, v: number, width: number, what: number];
export interface CarModel {
  spec: CarSpec; lods: CarLod[]; wheelF: THREE.BufferGeometry[]; wheelR: THREE.BufferGeometry[]; decals: Decal[];
  /** Glass of the left and right side mirror: corner and size, seen from behind. */ mirrors: [THREE.Vector4, THREE.Vector4] | null; /** A depth for each of them, m. */ mirrorZ: number;
  /** Steering wheel: x, y, z and how far its top leans away. */ steer: THREE.Vector4; /** Where the driver sits: floor of the seat. */ seat: THREE.Vector3;
  /** Driver's eye, and the bonnet camera. */ eye: THREE.Vector3; hood: THREE.Vector3;
  /** Tail lamps and headlamps, for glows and beams. */ lamps: THREE.Vector3[]; heads: THREE.Vector3[]; exhaust: THREE.Vector3[];
}
type P3 = [number, number, number];
interface Extra { eye: P3; hood: P3; lamps: P3[]; heads: P3[]; exhaust: P3[]; decals: Decal[] }
const FORMULA: Extra = { eye: [0, 0.79, 0.02], hood: [0, 1.09, 0.34], lamps: [[0, 0.316, 2.34]], heads: [], exhaust: [[0, 0.425, 2.27]], decals: [[0, 1.16, 0.66, 0.36, -1], [0, 0.26, 0.535, 0.44, 0], [0, -1.10, 0.44, 0.40, 3], [2, 0, -1.92, 0.20, -1], [0, 1.72, 0.56, 0.22, 5], [1, 0, 1.0, 0.001, 0]] };
const EXTRA: Record<string, Extra> = {
  stock: { eye: [-0.34, 1.05, 0.28], hood: [0, 1.03, -0.92], lamps: [[0.62, 0.78, 2.38], [-0.62, 0.78, 2.38]], heads: [[0.72, 0.57, -2.30], [-0.72, 0.57, -2.30]], exhaust: [[0.95, 0.168, 0.68], [-0.95, 0.168, 0.68]], decals: [[0, 0.03, 0.545, 0.84, -1], [1, 0, 0.29, 0.88, -1], [2, 0, -1.86, 0.62, 0], [0, 2.06, 0.54, 0.36, 1], [0, -1.98, 0.42, 0.24, 4], [3, 0, 1.196, 0.25, 12], [4, 0, 0.558, 0.50, 2], [0, -0.36, 0.285, 0.26, 6], [0, 0.34, 0.285, 0.32, 7], [1, 0, 1.98, 0.62, 3]] },
  cup: { eye: [-0.33, 1.03, -0.02], hood: [0, 1.01, -1.10], lamps: [[0.70, 0.667, 2.02], [-0.70, 0.667, 2.02]], heads: [[0.68, 0.652, -2.10], [-0.68, 0.652, -2.10]], exhaust: [[0.066, 0.345, 2.12], [-0.066, 0.345, 2.12]], decals: [[0, -0.21, 0.52, 0.66, -1], [1, 0, 0.18, 0.66, -1], [2, 0, -1.38, 0.54, 0], [0, 1.44, 0.725, 0.32, 1], [3, 0, 1.160, 0.28, 12], [4, 0, 0.546, 0.38, 2], [0, 0.10, 0.275, 0.32, 4], [0, -0.42, 0.275, 0.28, 6], [3, 0, 0.452, 0.34, 3]] },
  gt: { eye: [-0.33, 1.02, 0.44], hood: [0, 1.01, -0.66], lamps: [[0.62, 0.79, 2.30], [-0.62, 0.79, 2.30]], heads: [[0.735, 0.60, -2.06], [-0.735, 0.60, -2.06]], exhaust: [[0.97, 0.158, 0.80], [-0.97, 0.158, 0.80]], decals: [[0, 0.16, 0.52, 0.68, -1], [2, 0, -1.80, 0.60, 0], [0, 1.96, 0.555, 0.26, 1], [3, 0, 1.141, 0.25, 12], [1, 0, 1.93, 0.72, 2], [0, 0.46, 0.265, 0.30, 4], [0, -0.14, 0.265, 0.28, 6], [4, 0, 0.785, 0.40, 5]] },
  proto: { eye: [-0.17, 0.90, 0.02], hood: [0, 1.06, -0.66], lamps: [[0.82, 0.565, 2.47], [-0.82, 0.565, 2.47]], heads: [[0.81, 0.48, -2.08], [-0.81, 0.48, -2.08]], exhaust: [[0, 0.445, 2.53]], decals: [[0, -0.02, 0.345, 0.50, -1], [2, 0, -2.02, 0.50, -1], [0, 2.18, 0.52, 0.34, 0], [2, 0, -1.62, 0.42, 1], [0, 0.88, 0.32, 0.22, 5], [1, 0.8, 1.05, 0.001, 0]] },
  shadow: { eye: [-0.33, 0.985, -0.06], hood: [0, 0.94, -0.95], lamps: [[0.61, 0.77, 2.25], [-0.61, 0.77, 2.25]], heads: [[0.742, 0.247, -2.25], [-0.742, 0.247, -2.25]], exhaust: [[0.12, 0.555, 2.35], [-0.12, 0.555, 2.35]], decals: [[0, -0.13, 0.49, 0.62, -1], [2, 0, -1.84, 0.42, 0], [0, 1.94, 0.55, 0.44, 1], [3, 0, 1.070, 0.26, 12], [1, 0, 0.28, 0.62, -1], [0, 2.30, 1.10, 0.36, 2], [0, -2.02, 0.40, 0.24, 5], [0, 0.92, 0.80, 0.24, 6]] },
  zenith: { eye: [0, 0.925, 0.015], hood: [0, 0.98, -1.05], lamps: [[0.70, 0.79, 2.42], [-0.70, 0.79, 2.42]], heads: [[0.80, 0.33, -2.36], [-0.80, 0.33, -2.36]], exhaust: [[0.42, 0.54, 2.38], [-0.42, 0.54, 2.38]], decals: [[0, 0.02, 0.36, 0.36, -1], [2, 0.42, -1.92, 0.34, -1], [0, 1.96, 0.72, 0.36, 0], [2, 0, -1.55, 0.34, 5], [0, -0.92, 0.62, 0.30, 1], [4, 0, 0.545, 0.22, 2]] },
  "zenith-b": { eye: [0, 0.925, 0.015], hood: [0, 0.98, -1.05], lamps: [[0.60, 1.10, 2.43], [-0.60, 1.10, 2.43]], heads: [[0.75, 0.24, -2.42], [-0.75, 0.24, -2.42]], exhaust: [[0.735, 0.56, 2.36], [-0.735, 0.56, 2.36]], decals: [[2, 0, -1.72, 0.66, -1], [0, 0.02, 0.33, 0.34, -1], [0, 1.98, 0.70, 0.34, 0], [1, 0, 2.20, 1.10, 1], [4, 0, 0.46, 0.44, 2], [2, 0, -1.22, 0.40, 5]] },
  "zenith-c": { eye: [0, 0.925, 0.015], hood: [0, 0.98, -1.05], lamps: [[0.42, 0.655, 2.44], [-0.42, 0.655, 2.44]], heads: [[0.80, 0.45, -2.30], [-0.80, 0.45, -2.30]], exhaust: [[0.315, 0.49, 2.43], [-0.315, 0.49, 2.43]], decals: [[0, 0.05, 0.22, 0.24, 5], [2, 0.48, -1.80, 0.38, -1], [0, 0.20, 0.56, 0.24, -1], [0, 1.98, 0.66, 0.32, 0], [2, 0, -1.62, 0.30, 1], [4, 0, 0.49, 0.20, 2]] },
  safety: { eye: [-0.33, 1.02, 0.44], hood: [0, 1.01, -0.66], lamps: [[0.62, 0.79, 2.30], [-0.62, 0.79, 2.30]], heads: [[0.735, 0.60, -2.06], [-0.735, 0.60, -2.06]], exhaust: [[0.46, 0.300, 2.36], [-0.46, 0.300, 2.36]], decals: [[0, 0.16, 0.54, 1.02, 0], [2, 0, -1.78, 0.72, 0], [3, 0, 1.141, 0.25, 12], [4, 0, 0.785, 0.42, 0], [1, 0, 1.88, 0.66, 1]] },
  "stock-b": { eye: [-0.34, 1.07, 0.28], hood: [0, 1.05, -0.92], lamps: [[0.817, 0.81, 2.40], [-0.817, 0.81, 2.40]], heads: [[0.705, 0.546, -2.37], [-0.705, 0.546, -2.37]], exhaust: [[0.95, 0.168, 0.68], [-0.95, 0.168, 0.68]], decals: [[0, 0.03, 0.555, 0.86, -1], [1, 0, 0.26, 0.82, -1], [2, 0, -1.86, 0.58, 0], [0, 1.50, 0.872, 0.50, 1], [0, -1.98, 0.42, 0.24, 4], [3, 0, 1.284, 0.25, 12], [1, 0, 1.62, 1.10, 2], [0, -0.36, 0.285, 0.26, 6], [0, 0.34, 0.285, 0.32, 7]] },
  "stock-c": { eye: [-0.34, 1.03, 0.28], hood: [0, 1.03, -0.92], lamps: [[0.66, 0.795, 2.40], [-0.66, 0.795, 2.40]], heads: [[0.70, 0.535, -2.36], [-0.70, 0.535, -2.36]], exhaust: [[0.95, 0.168, 0.68], [-0.95, 0.168, 0.68]], decals: [[0, 0.02, 0.535, 0.82, -1], [1, 0, 0.27, 0.84, -1], [2, 0, -1.90, 0.52, 0], [0, 2.06, 0.56, 0.36, 1], [0, -1.98, 0.42, 0.24, 4], [3, 0, 1.186, 0.25, 12], [4, 0, 0.552, 0.48, 2], [0, 0.34, 0.285, 0.32, 7], [0, -0.36, 0.285, 0.26, 6], [1, 0, 2.17, 0.54, 3]] },
  "gt-b": { eye: [-0.33, 1.02, 0.02], hood: [0, 1.0, -1.14], lamps: [[0.63, 0.808, 2.29], [-0.63, 0.808, 2.29]], heads: [[0.77, 0.53, -1.98], [-0.77, 0.53, -1.98]], exhaust: [[0.062, 0.640, 2.32], [-0.062, 0.640, 2.32]], decals: [[0, -0.21, 0.50, 0.64, -1], [2, 0, -1.92, 0.46, 0], [0, 1.97, 0.605, 0.26, 1], [3, 0, 1.045, 0.22, 12], [1, 0, 1.90, 0.70, 2], [0, 0.12, 0.262, 0.28, 4], [0, -0.34, 0.262, 0.26, 6], [4, 0, 0.862, 0.22, 5]] },
  "gt-c": { eye: [-0.33, 1.02, 0.44], hood: [0, 1.02, -0.84], lamps: [[0.66, 0.79, 2.28], [-0.66, 0.79, 2.28]], heads: [[0.67, 0.565, -2.20], [-0.67, 0.565, -2.20]], exhaust: [[0.97, 0.158, 0.775]], decals: [[0, 0.08, 0.50, 0.62, -1], [2, 0, -1.90, 0.58, 0], [0, 1.95, 0.53, 0.26, 1], [3, 0, 1.180, 0.25, 12], [1, 0, 1.90, 0.66, 2], [0, 0.52, 0.27, 0.28, 4], [0, -0.38, 0.27, 0.28, 6], [4, 0, 0.74, 0.42, 5]] },
  "proto-b": { eye: [-0.17, 0.915, 0.0], hood: [0, 1.06, -0.66], lamps: [[0.72, 0.567, 2.48], [-0.72, 0.567, 2.48]], heads: [[0.82, 0.43, -2.10], [-0.82, 0.43, -2.10]], exhaust: [[0, 0.445, 2.53]], decals: [[0, -0.02, 0.355, 0.50, -1], [2, 0, -2.0, 0.44, -1], [0, 2.18, 0.52, 0.34, 0], [2, 0, -1.60, 0.40, 1], [0, 0.88, 0.34, 0.22, 5], [1, 0.8, 1.05, 0.001, 0]] },
  "proto-c": { eye: [-0.17, 0.915, 0.0], hood: [0, 1.06, -0.66], lamps: [[0.86, 0.50, 2.46], [-0.86, 0.50, 2.46]], heads: [[0.85, 0.45, -2.08], [-0.85, 0.45, -2.08]], exhaust: [[0, 0.445, 2.53]], decals: [[0, -0.02, 0.36, 0.50, -1], [2, 0, -2.0, 0.50, -1], [0, 2.18, 0.52, 0.34, 0], [2, 0, -1.60, 0.42, 1], [0, 0.88, 0.32, 0.22, 5], [1, 0.8, 1.05, 0.001, 0]] },
  formula: FORMULA, "formula-oval": FORMULA,
  kart: { eye: [0, 0.86, 0.175], hood: [0, 0.78, -0.42], lamps: [], heads: [], exhaust: [[0.55, 0.235, 0.475]], decals: [[3, 0, 0.415, 0.23, -1], [0, 0.0, 0.145, 0.20, -1]] },
  volt: { eye: [0, 0.755, -0.105], hood: [0, 1.17, 0.30], lamps: [[0, 0.312, 2.30]], heads: [], exhaust: [], decals: [[0, 0.78, 0.735, 0.34, -1], [0, 0.02, 0.33, 0.62, 0], [0, -0.98, 0.33, 0.30, 3], [2, 0, -2.18, 0.22, -1], [0, 0.93, 0.30, 0.22, 5], [2, 0, -2.62, 0.15, 12]] },
};

const files = import.meta.glob("../assets/cars/*.bin", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const models = new Map<string, CarModel>(), pending = new Map<string, Promise<CarModel>>();
export function carModel(id: string): CarModel { const m = models.get(id); if (!m) throw new Error(`Car model "${id}" is not loaded yet`); return m; }
export const carLoaded = (id: string): boolean => models.has(id);
/** Fetches and unpacks a model once; every caller gets the same promise. */
export function loadCar(id: string): Promise<CarModel> {
  let p = pending.get(id);
  if (!p) { p = read(id).then((m) => (models.set(id, m), m)); p.catch(() => pending.delete(id)); pending.set(id, p); }
  return p;
}
/** A class and every body somebody in this list has chosen for it. A body that doesn't arrive stops nobody, that car wears the first one. */
export const loadBodies = (car: string, looks: Iterable<{ body?: number }>): Promise<unknown> => Promise.all([loadCar(car), ...[...new Set([...looks].map((l) => bodyOf(car, l.body)))].filter((id) => id !== car).map((id) => loadCar(id).catch((e) => console.warn("body", id, e)))]);
export const loadCars = (ids: Iterable<string>): Promise<CarModel[]> => Promise.all([...new Set(ids)].map(loadCar));

export async function inflate(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer()); }

/** sRGB colour, livery slot, roughness, metalness, glow kind, part. */
type MatRow = [number, number, number, number, number, number];
interface Header { car: string; mats: MatRow[]; wheel: MatRow[]; meshes: [id: string, lod: number, cls: number, nv: number, ni: number][]; wheelAt: [number, number, number, number]; driver: P3 }

/** Reads one mesh from the stream: planes of differences, see pack() in tools/cars/pack.py. */
export function unpackMesh(d: Uint8Array, o: number, nv: number, ni: number, mats: MatRow[]): { g: THREE.BufferGeometry; next: number } {
  const pos = new Float32Array(nv * 3), nor = new Int16Array(nv * 4), col = new Uint8Array(nv * 4), mat = new Uint8Array(nv * 4), oct = new Float32Array(nv * 2);
  for (let a = 0; a < 5; a++) {
    let v = 0; for (let i = 0; i < nv; i++) { const z = d[o + i]! | (d[o + nv + i]! << 8); v += (z >>> 1) ^ -(z & 1); if (a < 3) pos[i * 3 + a] = ((v &= 0xffff) - 32768) * 1e-4; else oct[i * 2 + a - 3] = v / 1000; }
    o += nv * 2;
  }
  for (let i = 0; i < nv; i++) {
    let x = oct[i * 2]!, y = oct[i * 2 + 1]!; const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const t = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = t; }
    const l = 32767 / Math.hypot(x, y, z); nor[i * 4] = x * l; nor[i * 4 + 1] = y * l; nor[i * 4 + 2] = z * l;
  }
  let m = 0; for (let i = 0; i < nv; i++) { m = (m + d[o + i]!) & 255; const q = mats[m]!, k = i * 4; col[k] = q[0] >> 16; col[k + 1] = (q[0] >> 8) & 255; col[k + 2] = q[0] & 255; col[k + 3] = q[1] * 50; mat[k] = q[2] * 255; mat[k + 1] = q[3] * 255; mat[k + 2] = q[4] * 16 + q[5]; }
  o += nv; m = 0; for (let i = 0; i < nv; i++) { m = (m + d[o + i]!) & 255; mat[i * 4 + 3] = m * 4; } o += nv;
  const idx = new Uint16Array(ni); let hw = 0; for (let i = 0; i < ni; i++) { const v = hw - (d[o + i]! | (d[o + ni + i]! << 8)); idx[i] = v; if (v === hw) hw++; } o += ni * 2;
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true)); g.setAttribute("aCol", new THREE.BufferAttribute(col, 4, true)); g.setAttribute("aMat", new THREE.BufferAttribute(mat, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); g.computeBoundingBox();
  return { g, next: o };
}
/**
 * Lays the screens out flat. Their corners say where on the picture they are, in place of roughness and metalness:
 * the upper half of it for the one on the wheel, the lower half for the one on the dashboard. See gfx/dash.ts.
 */
export function screens(g: THREE.BufferGeometry, wheel: number): void {
  const P = g.attributes.position!.array, M = g.attributes.aMat!.array, n = P.length / 3;
  for (const on of [true, false]) {
    const t = on ? -wheel : 0.25, c = Math.cos(t), s = Math.sin(t), list: [number, number, number][] = [];
    for (let i = 0; i < n; i++) { const k = M[i * 4 + 2]!; if (k >> 4 === 4 && ((k & 15) === 5) === on) list.push([i, P[i * 3]!, P[i * 3 + 1]! * c + P[i * 3 + 2]! * s]); }
    if (!list.length) continue; const x0 = Math.min(...list.map((q) => q[1])), x1 = Math.max(...list.map((q) => q[1])), y0 = Math.min(...list.map((q) => q[2])), y1 = Math.max(...list.map((q) => q[2]));
    for (const [i, x, y] of list) { M[i * 4] = Math.round(((x - x0) / (x1 - x0)) * 255); M[i * 4 + 1] = Math.round((on ? 0.5 : 0) * 255 + ((y - y0) / (y1 - y0)) * 127); }
  }
}
/** Finds the glass of the two side mirrors. */
function mirrorsOf(g: THREE.BufferGeometry): [CarModel["mirrors"], number] {
  const P = g.attributes.position!.array, M = g.attributes.aMat!.array, B = [[9, 9, -9, -9], [9, 9, -9, -9]]; let z = 0, n = 0; for (let i = 0; i < P.length / 3; i++) { if (M[i * 4 + 2]! >> 4 !== 7) continue; const b = B[P[i * 3]! < 0 ? 0 : 1]!; b[0] = Math.min(b[0]!, P[i * 3]!); b[1] = Math.min(b[1]!, P[i * 3 + 1]!); b[2] = Math.max(b[2]!, P[i * 3]!); b[3] = Math.max(b[3]!, P[i * 3 + 1]!); z += P[i * 3 + 2]!; n++; }
  return n ? [B.map((b) => new THREE.Vector4(b[0], b[1], b[2]! - b[0]!, b[3]! - b[1]!)) as [THREE.Vector4, THREE.Vector4], z / n] : [null, 0];
}
async function read(id: string): Promise<CarModel> {
  const url = files[`../assets/cars/${id}.bin`]; if (!url) throw new Error(`No model for car "${id}"`);
  const raw = await bytesOf(url), n = new DataView(raw.buffer).getUint32(4, true), h = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + n))) as Header, d = await inflate(raw.slice(8 + n));
  const lods = [0, 1, 2].map(() => ({ paint: null, trim: null, glass: null }) as unknown as CarLod), wheelF: THREE.BufferGeometry[] = [], wheelR: THREE.BufferGeometry[] = []; let o = 0;
  for (const [mid, k, cls, nv, ni] of h.meshes) {
    const w = mid[0] === "w", r = unpackMesh(d, o, nv, ni, w ? h.wheel : h.mats); o = r.next;
    if (w) (mid === "wf" ? wheelF : wheelR)[k] = r.g; else lods[mid === "body" ? 0 : k + 1]![cls === 0 ? "paint" : cls === 1 ? "trim" : "glass"] = r.g;
  }
  for (const L of lods) if (L.trim) screens(L.trim, h.wheelAt[3]); const [mirrors, mirrorZ] = mirrorsOf(lods[0]!.trim);
  // A second body stands on the wheels of the first.
  const base = id.replace(/-[bc]$/, ""), own = base === id ? { wheelF, wheelR } : await loadCar(base);
  const E = EXTRA[id]!, v3 = (p: P3) => new THREE.Vector3(...p);
  return { spec: specOf(base)!, lods, wheelF: own.wheelF, wheelR: own.wheelR, mirrors, mirrorZ, decals: E.decals, steer: new THREE.Vector4(...h.wheelAt), seat: v3(h.driver), eye: v3(E.eye), hood: v3(E.hood), lamps: E.lamps.map(v3), heads: E.heads.map(v3), exhaust: E.exhaust.map(v3) };
}
