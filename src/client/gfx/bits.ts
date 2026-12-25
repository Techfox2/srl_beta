/** Small tools for building things by hand: indoors, on a table, in a yard. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type V3 = [number, number, number];
export const std = (color: THREE.ColorRepresentation, roughness = 0.8, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, ...o });
/** Adds a mesh that throws and takes shadows. */
export const into = (g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; g.add(q); return q; };
export const box = (w: number, h: number, d: number, r = 0.004): THREE.BufferGeometry => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
export const lathe = (p: [number, number][], n = 40): THREE.BufferGeometry => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n);
export const tube = (p: V3[], r: number, n = 40, closed = false, round = 10): THREE.BufferGeometry => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q)), closed), n, r, round, closed);
/** Sets a font as large as `size`, or as large as fits into `width`. Letters grow evenly with their size, so one look at them is enough. */
export function fit(x: CanvasRenderingContext2D, text: string, font: (px: number) => string, size: number, width: number, least = 1): number { x.font = font(size); const w = x.measureText(text).width; if (w > width) { size = Math.max(least, Math.floor((size * width) / w)); x.font = font(size); } return size; }
export function drawn(w: number, h: number, f: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture { const c = document.createElement("canvas"); c.width = w; c.height = h; f(c.getContext("2d")!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
/** Everything in a room that nobody comes back to: shapes, materials with their pictures, and the shadow pictures of the lamps. */
export function clearOut(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Light) { o.dispose(); return; } const m = o as THREE.Mesh; if (!m.geometry) return; m.geometry.dispose();
    for (const q of Array.isArray(m.material) ? m.material : [m.material]) { const s = q as THREE.MeshStandardMaterial | undefined; s?.map?.dispose(); s?.bumpMap?.dispose(); s?.emissiveMap?.dispose(); s?.dispose(); }
  });
}
