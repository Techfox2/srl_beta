/** Yachts at their moorings, where a harbour lies beside the road. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng } from "../../sim/math.ts";
import type { Mood } from "./env.ts";
import type { Ground } from "./ground.ts";
import { coverAt, WATER, type Look, type Place } from "./real.ts";
import { std, type Stage } from "./shade.ts";

/** One yacht, 1 m long and pointing along z: a pointed hull, two decks, dark glass. Colours sit in the corners. */
function yacht(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], paint = (g: THREE.BufferGeometry, c: string, glow = 0): THREE.BufferGeometry => { const n = g.attributes.position!.count, k = new THREE.Color(c), v = new Float32Array(n * 3), e = new Float32Array(n).fill(glow); for (let i = 0; i < n; i++) v.set([k.r, k.g, k.b], i * 3); g.setAttribute("color", new THREE.BufferAttribute(v, 3)); g.setAttribute("aE", new THREE.BufferAttribute(e, 1)); g.deleteAttribute("uv"); parts.push(g); return g; };
  const taper = (w: number, h: number, l: number, y: number, z: number, nose: number, c: string, glow = 0): void => { const g = new THREE.BoxGeometry(w, h, l, 1, 1, 6), p = g.attributes.position!; for (let i = 0; i < p.count; i++) { const f = 0.5 - p.getZ(i) / l, up = p.getY(i) / h + 0.5; p.setX(i, p.getX(i) * (1 - nose * Math.max(0, 1 - f * 2.6) ** 1.4) * (0.72 + 0.28 * up)); p.setZ(i, p.getZ(i) + (up - 0.5) * 0.05 * (f < 0.2 ? 1 : 0)); } g.translate(0, y, z); g.computeVertexNormals(); paint(g, c, glow); };
  taper(0.235, 0.095, 1, 0.035, 0, 0.97, "#e9e9e6"); taper(0.237, 0.016, 0.98, 0.062, 0.004, 0.97, "#1c2a3c"); taper(0.185, 0.05, 0.56, 0.105, -0.07, 0.35, "#f0f0ee"); taper(0.188, 0.022, 0.5, 0.108, -0.06, 0.35, "#0c1016", 1); taper(0.15, 0.04, 0.34, 0.15, -0.1, 0.3, "#f0f0ee"); taper(0.153, 0.018, 0.29, 0.152, -0.085, 0.3, "#0c1016", 1); taper(0.05, 0.05, 0.03, 0.19, -0.14, 0, "#d8d8d4");
  return mergeGeometries(parts)!;
}
export function boats(p: Place, look: Look, ground: Ground, o: Stage & { mood: Mood; detail: number }): void {
  if (!look.boats) return; const r = rng(41), c = p.cover, list: { x: number; z: number; y: number; r: number; l: number }[] = [], want = look.boats * Math.min(1, o.detail * 1.2), wet = (x: number, z: number): boolean => coverAt(p, x, z) >= WATER;
  for (let i = 0; i < 40000 && list.length < want; i++) {
    const x = p.near.x0 + r() * c.nx * c.cell, z = p.near.z0 + r() * c.nz * c.cell, v = coverAt(p, x, z); if (v < WATER) continue; const [, d] = ground.nearest(x, z); if (d > 620 || d < 16) continue;
    // Stern to the nearest quay, not in open water.
    let q = -1, best = 99; for (let a = 0; a < 16; a++) { const dx = Math.sin(a * 0.3927), dz = Math.cos(a * 0.3927); for (let s = 8; s <= 40; s += 8) if (!wet(x + dx * s, z + dz * s)) { if (s < best) { best = s; q = a * 0.3927; } break; } } if (q < 0) continue;
    const l = Math.min(best * 1.7, 11 + r() ** 2 * 40); if (list.some((b) => Math.hypot(b.x - x, b.z - z) < (b.l + l) * 0.34)) continue; list.push({ x, z, y: p.water[v - WATER]!, r: q, l });
  }
  if (!list.length) return; const g = o.keep(yacht()), m = o.keep(std({ vertexColors: true, roughness: 0.35, envMapIntensity: 0.9 })), im = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uTime: o.uTime, uNight: { value: o.mood.lights } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aE; varying float vE; uniform float uTime;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvE=aE; float ph=instanceMatrix[3].x*.7; transformed.y+=(sin(uTime*.9+ph)*.006+position.x*sin(uTime*.7+ph)*.03);"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vE; uniform float uNight;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.74,.42)*vE*uNight*.9;"); };
  // The bow points away from the quay: the hull is built with its bow at +z.
  list.forEach((b, i) => im.setMatrixAt(i, M.compose(new THREE.Vector3(b.x, b.y, b.z), Q.setFromAxisAngle(UP, b.r + Math.PI + (r() - 0.5) * 0.12), new THREE.Vector3(b.l, b.l, b.l)))); im.computeBoundingSphere(); o.put(im);
}
