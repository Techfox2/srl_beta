/** Work that nobody would see, left out. */
import * as THREE from "three";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const up = THREE.Object3D.prototype.updateMatrixWorld;
/** What is hidden doesn't need to know where it is. Whoever shows it has to do so before the picture is drawn, then it finds its place again by itself. */
export function dozes<T extends THREE.Object3D>(o: T): T { o.updateMatrixWorld = function (this: T, force?: boolean): void { if (this.visible) up.call(this, force); }; return o; }
/** For things that never move again: they are put in place now, and not looked at any more. */
export function settle(o: THREE.Object3D): void { o.updateMatrixWorld = up; o.updateMatrixWorld(true); o.traverse((q) => { q.matrixAutoUpdate = false; }); o.updateMatrixWorld = () => undefined; }

/** Puts many copies of one thing into the world in heaps of neighbours, so that only the heaps in view are drawn. */
export function scatter(g: THREE.BufferGeometry, m: THREE.Material, list: readonly { x: number; z: number }[], put: (im: THREE.InstancedMesh, k: number, i: number) => void, cell = 220): THREE.InstancedMesh[] {
  const heaps = new Map<string, number[]>(); list.forEach((p, i) => { const k = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`; (heaps.get(k) ?? heaps.set(k, []).get(k)!).push(i); });
  return [...heaps.values()].map((is) => { const im = new THREE.InstancedMesh(g, m, is.length); is.forEach((i, k) => put(im, k, i)); im.computeBoundingSphere(); return im; });
}

/**
 * Makes few meshes out of many: everything directly in `root` that has a plain colour goes into one mesh for each kind of surface, and carries its colour in its corners. It looks the same and is one call instead of fifty.
 * Only for things that stay where they are. `keep` is left alone.
 */
/* `fine`: cut every face into pieces no longer than this, in metres, for light that is worked out at the corners. */
export function bundle(root: THREE.Object3D, keep: ReadonlySet<THREE.Object3D> = new Set(), fine = 0): void {
  const by = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]>(), plain = THREE.Material.prototype.onBeforeCompile; root.updateMatrixWorld(true);
  for (const o of root.children) { const q = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>, m = q.material; if (keep.has(o) || !q.isMesh || q.children.length || (q as unknown as THREE.InstancedMesh).isInstancedMesh || !m.isMeshStandardMaterial || m.type !== "MeshStandardMaterial" || m.map || m.bumpMap || m.normalMap || m.alphaMap || m.transparent || m.vertexColors || m.emissiveIntensity * (m.emissive.r + m.emissive.g + m.emissive.b) > 0 || m.onBeforeCompile !== plain) continue; const k = [m.roughness, m.metalness, m.side, q.castShadow, q.receiveShadow, m.flatShading].join(); (by.get(k) ?? by.set(k, []).get(k)!).push(q); }
  for (const L of by.values()) {
    if (L.length < 2 && !fine) continue; const parts = L.map((q) => { const g = q.geometry.index ? q.geometry.toNonIndexed() : q.geometry.clone(), n = g.attributes.position!.count, c = new Float32Array(n * 3), col = q.material.color; for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k); for (let i = 0; i < n; i++) c.set([col.r, col.g, col.b], i * 3); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); q.updateMatrix(); return g.applyMatrix4(q.matrix); });
    let g = mergeGeometries(parts); for (const p of parts) p.dispose(); if (!g) continue; if (fine) { const cut = new TessellateModifier(fine, 6).modify(g); g.dispose(); g = cut; } const m = L[0]!.material.clone(); m.color.set(0xffffff); m.vertexColors = true; const one = new THREE.Mesh(g, m); one.castShadow = L[0]!.castShadow; one.receiveShadow = L[0]!.receiveShadow; for (const q of L) { q.removeFromParent(); q.geometry.dispose(); q.material.dispose(); } root.add(one);
  }
}
/** A wheel for the distance: a drum with two discs, in the colours of the real one. */
export function drum(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const P = from.attributes.position!, C = from.attributes.aCol!, M = from.attributes.aMat!; let R = 0, w = 0; for (let i = 0; i < P.count; i++) { R = Math.max(R, Math.hypot(P.getY(i), P.getZ(i))); w = Math.max(w, Math.abs(P.getX(i))); }
  // What the tyre and the rim look like on average. Spokes that only show at speed, and their blur, stay out of it.
  const mean = (a: number, b: number): [number[], number[]] => { const c = [0, 0, 0, 0], m = [0, 0, 0, 0]; let n = 0; for (let i = 0; i < P.count; i++) { const r = Math.hypot(P.getY(i), P.getZ(i)) / R; if (r < a || r > b || Math.round(M.getZ(i)) > 1) continue; n++; for (let k = 0; k < 4; k++) { c[k]! += C.getComponent(i, k); m[k]! += M.getComponent(i, k); } } return [c.map((v) => v / Math.max(1, n)), m.map((v) => v / Math.max(1, n))]; }, tyre = mean(0.78, 1), rim = mean(0, 0.62);
  const N = 12, pos: number[] = [], nor: number[] = [], col: number[] = [], mat: number[] = [], idx: number[] = [], at = (x: number, r: number, a: number, n: [number, number], [c, m]: [number[], number[]]): number => { pos.push(x, Math.cos(a) * r, Math.sin(a) * r); nor.push(n[0], Math.cos(a) * n[1], Math.sin(a) * n[1]); col.push(c[0]!, c[1]!, c[2]!, 0); mat.push(m[0]!, m[1]!, 0, 235); return pos.length / 3 - 1; };
  for (let i = 0; i < N; i++) { const a = (i / N) * 6.2832, b = ((i + 1) / N) * 6.2832, q = [at(-w, R, a, [0, 1], tyre), at(w, R, a, [0, 1], tyre), at(-w, R, b, [0, 1], tyre), at(w, R, b, [0, 1], tyre)] as const; idx.push(q[0], q[2], q[1], q[1], q[2], q[3]); for (const s of [-1, 1]) { const n: [number, number] = [s, 0], e = [at(s * w, R, a, n, tyre), at(s * w, R, b, n, tyre), at(s * w, R * 0.7, a, n, tyre), at(s * w, R * 0.7, b, n, tyre)] as const, f = [at(s * w * 0.8, R * 0.7, a, n, rim), at(s * w * 0.8, R * 0.7, b, n, rim), at(s * w * 0.8, 0, a, n, rim)] as const; idx.push(...(s > 0 ? [e[0], e[1], e[2], e[1], e[3], e[2], f[0], f[1], f[2]] : [e[0], e[2], e[1], e[1], e[2], e[3], f[0], f[2], f[1]])); } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("aCol", new THREE.Float32BufferAttribute(col, 4)); g.setAttribute("aMat", new THREE.Float32BufferAttribute(mat, 4)); g.setIndex(idx); g.computeBoundingSphere(); return g;
}

/** The rough shape of something: all corners inside one small cube become one. */
export function rough(parts: readonly THREE.BufferGeometry[], cell: number): THREE.BufferGeometry {
  const at = new Map<string, number>(), sum: number[] = [], idx: number[] = [], seen = new Set<string>();
  for (const g of parts) { const p = g.attributes.position!, x = g.index!, to: number[] = []; for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)], k = v.map((q) => Math.round(q / cell)).join(); let n = at.get(k); if (n === undefined) { at.set(k, (n = sum.length / 4)); sum.push(0, 0, 0, 0); } for (let q = 0; q < 3; q++) sum[n * 4 + q]! += v[q]!; sum[n * 4 + 3]!++; to.push(n); }
    for (let i = 0; i < x.count; i += 3) { const a = to[x.getX(i)]!, b = to[x.getX(i + 1)]!, c = to[x.getX(i + 2)]!; if (a === b || b === c || a === c) continue; const k = [a, b, c].sort((q, w) => q - w).join(); if (seen.has(k)) continue; seen.add(k); idx.push(a, b, c); } }
  const g = new THREE.BufferGeometry(), pos = new Float32Array((sum.length / 4) * 3); for (let i = 0; i < sum.length / 4; i++) for (let q = 0; q < 3; q++) pos[i * 3 + q] = sum[i * 4 + q]! / sum[i * 4 + 3]!; g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
/** The road under a car, in the car's own space: height at its middle, and the slope to the rear and to the right. */
export interface Floor { h: number; z: number; x: number }
/**
 * The shadows of cars on a phone. A shadow map would paint every car a second time from the sun, for every picture. Here the simplest model of each is pressed flat onto the road along the light instead, all of them in one go.
 * A mark in the stencil keeps the places where a car lies over itself from getting darker twice.
 */
export class Flat {
  readonly mesh: THREE.InstancedMesh; private readonly plane: THREE.InstancedBufferAttribute; private readonly U = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uDark: { value: 0.5 } }; private n = 0; private static readonly UP = new THREE.Vector3();
  constructor(parts: readonly THREE.BufferGeometry[], most: number) {
    const g = rough(parts, 0.11); this.plane = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4); this.plane.setUsage(THREE.DynamicDrawUsage); g.setAttribute("aP", this.plane);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, uniforms: this.U, vertexShader: "attribute vec4 aP; uniform vec3 uSun; void main(){ vec3 w=(instanceMatrix*vec4(position,1.)).xyz; w-=uSun*(max(-.2,dot(w,aP.xyz)-aP.w)/max(.12,dot(uSun,aP.xyz))); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }", fragmentShader: "uniform float uDark; void main(){ gl_FragColor=vec4(0.,0.,0.,uDark); }" });
    this.mesh = new THREE.InstancedMesh(g, m, most); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.count = 0;
  }
  /** Towards the sun, and how much of the light it is. */
  light(sun: THREE.Vector3, dark: number): void { this.U.uSun.value.copy(sun); this.U.uDark.value = dark; }
  /** `down`: from the middle of a car to where its model begins. */
  put(world: THREE.Matrix4, down: number, floor: Floor): void { if (this.n >= this.plane.count) return; const e = world.elements, u = Flat.UP.set(e[4]!, e[5]!, e[6]!), M = this.mesh.instanceMatrix.array as Float32Array, o = this.n * 16; for (let i = 0; i < 16; i++) M[o + i] = e[i]!; for (let i = 0; i < 3; i++) M[o + 12 + i] = e[12 + i]! - e[4 + i]! * down; const x = e[12]! + u.x * floor.h, y = e[13]! + u.y * floor.h, z = e[14]! + u.z * floor.h; u.set(e[4]! - e[0]! * floor.x - e[8]! * floor.z, e[5]! - e[1]! * floor.x - e[9]! * floor.z, e[6]! - e[2]! * floor.x - e[10]! * floor.z).normalize(); this.plane.setXYZW(this.n, u.x, u.y, u.z, u.x * x + u.y * y + u.z * z + 0.012); this.n++; }
  flush(): void { this.mesh.count = this.n; this.mesh.visible = this.n > 0; this.n = 0; this.mesh.instanceMatrix.needsUpdate = this.plane.needsUpdate = true; }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
