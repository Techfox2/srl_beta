/** What a teacher puts out on the road: cones that fall over, signs that say which side, paint for a stopping place, rings for a line. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mod } from "../../sim/math.ts";
import type { Cone } from "../../sim/school.ts";
import { at, sample, type Track } from "../../sim/track.ts";
import type { Vehicle } from "../../sim/vehicle.ts";

const P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, Q = new THREE.Quaternion(), V = new THREE.Vector3(), W = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0);
const tint = (g: THREE.BufferGeometry, c: string): THREE.BufferGeometry => { const n = g.attributes.position!.count, a = new Float32Array(n * 3), q = new THREE.Color(c); for (let i = 0; i < n; i++) a.set([q.r, q.g, q.b], i * 3); g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g; };
interface Piece { mesh: THREE.Group; v: THREE.Vector3; w: THREE.Vector3; floor: number; down: number; home: THREE.Vector3; turn: number }

export class Course {
  readonly root = new THREE.Group(); private pieces: Piece[] = []; private rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = []; private paint: THREE.Mesh | null = null; private own: { dispose(): void }[] = []; private track: Track;
  /** Somebody has hit one. */ onHit: (() => void) | null = null;
  private cone: THREE.BufferGeometry; private skin: THREE.MeshStandardMaterial; private disc: THREE.BufferGeometry; private stick: THREE.BufferGeometry; private arrows: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial]; private shadows: boolean;
  private size: number;
  /** `size`: cars need bigger cones than karts. */
  constructor(track: Track, shadows: boolean, size = 1) {
    this.track = track; this.size = size; this.shadows = shadows; const keep = <T extends { dispose(): void }>(x: T): T => { this.own.push(x); return x; };
    const slope = (y: number) => 0.128 - (y - 0.035) * 0.222, ring = (a: number, b: number, c: string) => tint(new THREE.CylinderGeometry(slope(b), slope(a), b - a, 22, 1, true).translate(0, (a + b) / 2, 0), c);
    this.cone = keep(mergeGeometries([tint(new THREE.BoxGeometry(0.33, 0.035, 0.33).translate(0, 0.0175, 0).toNonIndexed() as THREE.BufferGeometry, "#26221f"), ...[ring(0.035, 0.17, "#e2511a"), ring(0.17, 0.27, "#ebe7dd"), ring(0.27, 0.36, "#e2511a"), ring(0.36, 0.42, "#ebe7dd"), ring(0.42, 0.5, "#e2511a"), tint(new THREE.CylinderGeometry(0.0, 0.0245, 0.012, 22).translate(0, 0.506, 0), "#c74312")].map((g) => g.toNonIndexed() as THREE.BufferGeometry)])!);
    this.skin = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })); this.disc = keep(new THREE.CircleGeometry(0.27, 40)); this.stick = keep(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8).translate(0, 0.72, 0));
    const arrow = (right: boolean) => { const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d")!; x.translate(128, 128); x.fillStyle = "#e9ecef"; x.beginPath(); x.arc(0, 0, 128, 0, 7); x.fill(); x.fillStyle = "#1557b0"; x.beginPath(); x.arc(0, 0, 116, 0, 7); x.fill(); x.rotate(right ? Math.PI * 0.75 : -Math.PI * 0.75); x.fillStyle = "#ffffff"; x.beginPath(); x.moveTo(0, -84); x.lineTo(56, -22); x.lineTo(20, -22); x.lineTo(20, 78); x.lineTo(-20, 78); x.lineTo(-20, -22); x.lineTo(-56, -22); x.closePath(); x.fill(); const t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12 })); };
    this.arrows = [arrow(false), arrow(true)];
  }
  private spot(s: number, d: number): THREE.Vector3 { at(this.track, mod(s, this.track.length), d, P); return new THREE.Vector3(P.x, P.y, P.z); }
  /** Clears the road and puts out what this lesson needs. */
  set(cones: readonly Cone[], o: { box?: readonly [number, number]; rings?: readonly [number, number][] } = {}): void {
    this.clear(); for (const c of cones) this.put(c.s, c.d, c.side);
    if (o.box) this.paint = this.mark(o.box[0], o.box[1]);
    for (const [s, d] of o.rings ?? []) { const mat = new THREE.MeshBasicMaterial({ color: 0xf2c12e, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), mesh = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.22, 48).rotateX(-Math.PI / 2), mat); mesh.position.copy(this.spot(s, d)).y += 0.025; mesh.renderOrder = 2; this.rings.push({ mesh, mat }); this.root.add(mesh); }
  }
  private put(s: number, d: number, side: number): void {
    const g = new THREE.Group(), p = this.spot(s, d), yaw = Math.atan2(-P.tx, -P.tz) , body = new THREE.Mesh(this.cone, this.skin); body.castShadow = this.shadows; body.receiveShadow = true; g.add(body);
    if (side) { const pole = new THREE.Mesh(this.stick, this.skin), face = new THREE.Mesh(this.disc, this.arrows[side > 0 ? 1 : 0]!); face.position.y = 1.06; face.castShadow = pole.castShadow = this.shadows; g.add(pole, face); }
    g.position.copy(p); g.rotation.y = yaw; g.scale.setScalar(this.size); this.root.add(g); this.pieces.push({ mesh: g, v: new THREE.Vector3(), w: new THREE.Vector3(), floor: p.y, down: 0, home: p.clone(), turn: yaw });
  }
  /** A white box across the road with a hatched floor, drawn on the surface itself. */
  private mark(a: number, b: number): THREE.Mesh {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], w = this.size > 1 ? 2.3 : 2.6, n = 10; for (let i = 0; i <= n; i++) for (const e of [-1, 1]) { const s = a + ((b - a) * i) / n, q = this.spot(s, e * w); pos.push(q.x, q.y + 0.012, q.z); uv.push(((b - a) * i) / n, e * w); } for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
    const m = new THREE.MeshStandardMaterial({ color: 0xece8de, roughness: 0.7, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, side: THREE.DoubleSide }), len = b - a; m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vB;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvB=uv;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vB;").replace("#include <color_fragment>", `{ float e=min(min(vB.x,${len.toFixed(2)}-vB.x),${w.toFixed(2)}-abs(vB.y)), f=fwidth(e)+1e-4, rim=smoothstep(.16+f,.16-f,e); float h=abs(fract((vB.x+vB.y)*.62)-.5)-.42, k=fwidth(h)+1e-4; diffuseColor.a=max(rim*.92,smoothstep(-k,k,h)*.34); if(diffuseColor.a<.01) discard; }`); };
    const q = new THREE.Mesh(g, m); q.receiveShadow = true; q.renderOrder = 2; this.root.add(q); return q;
  }
  /** A ring that has been driven through turns green, a missed one goes dark. */
  ring(i: number, state: number): void { const r = this.rings[i]; if (r) r.mat.color.set(state > 0 ? 0x37c86a : state < 0 ? 0x8a2a20 : 0xf2c12e); }
  /** Moves what has been knocked over. */
  step(dt: number, cars: readonly Vehicle[]): void {
    if (dt <= 0) return; for (const p of this.pieces) {
      const m = p.mesh; if (p.v.lengthSq() < 9) for (const c of cars) { const S = c.spec; V.copy(m.position).sub(W.set(c.p.x, c.p.y, c.p.z)); Q.set(-c.q.x, -c.q.y, -c.q.z, c.q.w); V.applyQuaternion(Q); if (Math.abs(V.x) > S.hx + 0.16 || Math.abs(V.z - S.boxZ) > S.hz + 0.16 || c.speed < 0.6) continue;
        const side = Math.sign(V.x || 1), k = 0.85 + Math.random() * 0.35; Q.set(c.q.x, c.q.y, c.q.z, c.q.w); W.set(side * (0.8 + c.speed * 0.08 * Math.abs(V.x)), 0, 0).applyQuaternion(Q); if (!p.down) { this.onHit?.(); } p.v.set(c.v.x * k + W.x, 1.1 + Math.min(4.2, c.speed * 0.17) * Math.random() + 0.5, c.v.z * k + W.z); p.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 14); p.down = 1; m.position.y += 0.03; break; }
      if (!p.down || p.down > 1) continue; p.v.y -= 9.8 * dt; m.position.addScaledVector(p.v, dt); const s = p.w.length(); if (s > 0.01) m.quaternion.premultiply(Q.setFromAxisAngle(V.copy(p.w).divideScalar(s), s * dt));
      if (m.position.y < p.floor + 0.09) {
        m.position.y = p.floor + 0.09; p.v.y = Math.abs(p.v.y) > 0.8 ? Math.abs(p.v.y) * 0.32 : 0; const f = Math.exp(-3.4 * dt); p.v.x *= f; p.v.z *= f; p.w.multiplyScalar(Math.exp(-5 * dt));
        // It comes to rest on its side: the tip and the edge of the foot touch the ground.
        W.set(0, 1, 0).applyQuaternion(m.quaternion); const lie = V.set(W.x, 0.2, W.z); if (lie.x * lie.x + lie.z * lie.z < 0.01) lie.set(1, 0.2, 0); lie.normalize(); Q.setFromUnitVectors(W, lie); m.quaternion.premultiply(Q.slerp(ID, Math.exp(-9 * dt))); if (p.v.lengthSq() < 0.02 && W.angleTo(lie) < 0.03) p.down = 2;
      }
    }
  }
  clear(): void { for (const p of this.pieces) this.root.remove(p.mesh); this.pieces = []; for (const r of this.rings) { this.root.remove(r.mesh); r.mesh.geometry.dispose(); r.mat.dispose(); } this.rings = []; if (this.paint) { this.root.remove(this.paint); this.paint.geometry.dispose(); (this.paint.material as THREE.Material).dispose(); this.paint = null; } }
  dispose(): void { this.clear(); for (const o of this.own) o.dispose(); this.root.removeFromParent(); }
}
const ID = new THREE.Quaternion(); void Z; void UP; void sample;
