/** Draws a set of cars of one class: bodies, trim, spinning wheels, drivers, damage and the materialise effect. */
import * as THREE from "three";
import { clamp, clamp01, rng } from "../../sim/math.ts";
import type { Impact, Vehicle } from "../../sim/vehicle.ts";
import { carShape, helmetGeometry, type CarShape } from "./carshape.ts";
import { BOX, CrushTexture, LN, LX, LY, LZ, paintMaterial, setLook, sharedUniforms, trimMaterial, type CarUniforms } from "./carmat.ts";
import type { Look } from "./looks.ts";

/** Everything needed to draw one car at one moment. Built from the live sim, a replay frame or the network. */
export interface Pose {
  p: THREE.Vector3; q: THREE.Quaternion; steer: number; spin: number[]; om: number[]; comp: number[];
  brake: number; heat: number; boost: number; flap: number; susp: number[];
}
export const newPose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), steer: 0, spin: [0, 0, 0, 0], om: [0, 0, 0, 0], comp: [0, 0, 0, 0], brake: 0, heat: 0, boost: 0, flap: 0, susp: [0, 0, 0, 0] });
export function poseFrom(v: Vehicle, o: Pose, dt: number): Pose {
  o.p.set(v.p.x, v.p.y, v.p.z); o.q.set(v.q.x, v.q.y, v.q.z, v.q.w); o.steer = v.steer;
  for (let i = 0; i < 4; i++) { o.om[i] = v.om[i]!; o.spin[i] = (o.spin[i]! + v.om[i]! * dt) % (Math.PI * 2); o.comp[i] = v.comp[i]!; o.susp[i] = v.dmg.susp[i]!; }
  o.brake = v.brake; o.heat += ((v.brake * clamp01(v.speed / 60)) - o.heat) * Math.min(1, dt * (v.brake > 0.1 ? 1.1 : 0.35));
  return o;
}

export interface Debris { mesh: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; life: number; floor: number }
export interface CarView { group: THREE.Group; body: THREE.LOD; U: CarUniforms; driver: THREE.Group | null; helmetU: { a: THREE.Color; b: THREE.Color }; inside: THREE.Object3D[]; hidden: boolean; lost: boolean[] }

const helmet = helmetGeometry();
export function makeDriver(look: Look, body = true): THREE.Group {
  const g = new THREE.Group(), shell = new THREE.MeshPhysicalMaterial({ color: look.helmet, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
  const u = { b: { value: new THREE.Color(look.helmet2) }, a: { value: shell.color } };
  shell.onBeforeCompile = (s) => {
    s.uniforms.uH2 = u.b;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vH;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvH=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vH; uniform vec3 uH2;").replace("#include <color_fragment>", `#include <color_fragment>
      float w=fwidth(vH.x)+.0005; float top=smoothstep(-w,w,.032-abs(abs(vH.x)-.045)); float band=smoothstep(-w,w,.018-abs(vH.y+.055+vH.z*.25)); float back=smoothstep(-w,w,vH.z-.075+vH.y*.5);
      diffuseColor.rgb=mix(diffuseColor.rgb,uH2,max(top*step(.0,vH.y+.0),max(band,back)));`);
  };
  const m = new THREE.Mesh(helmet.shell, shell); g.add(m);
  g.add(new THREE.Mesh(helmet.visor, new THREE.MeshPhysicalMaterial({ color: 0x14100a, roughness: 0.04, metalness: 0.6, envMapIntensity: 1.6 })));
  if (body) { const sh = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.2, 6, 14), new THREE.MeshStandardMaterial({ color: look.b, roughness: 0.85 })); sh.rotation.z = Math.PI / 2; sh.position.set(0, -0.23, 0.05); g.add(sh); }
  g.userData.look = (l: Look) => { shell.color.set(l.helmet); u.b.value.set(l.helmet2); };
  return g;
}

const Mtx = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), V1 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Vector3(0, 0, 0);

export class Fleet {
  readonly shape: CarShape; readonly views: CarView[] = []; readonly root = new THREE.Group(); readonly debris: Debris[] = [];
  private crush: CrushTexture; private wF: THREE.InstancedMesh; private wR: THREE.InstancedMesh; private instF: THREE.InstancedBufferAttribute; private instR: THREE.InstancedBufferAttribute;
  private wheelU: CarUniforms; private disp: Float32Array[]; readonly looks: Look[];

  constructor(car: string, looks: Look[], shadows = true) {
    const S = (this.shape = carShape(car)), n = looks.length; this.looks = looks;
    this.crush = new CrushTexture(Math.max(1, n)); this.disp = looks.map(() => new Float32Array(LN * 3));
    looks.forEach((look, i) => {
      const U = sharedUniforms(i, this.crush), g = new THREE.Group(), lod = new THREE.LOD();
      const paint = paintMaterial(U, S.panel, S.arch, S.decals, look), trim = trimMaterial(U);
      for (const [bg, tg, dist] of [[S.body, S.trim, 0], [S.bodyLow, S.trimLow, 45]] as const) {
        const l = new THREE.Group(), a = new THREE.Mesh(bg, paint), b = new THREE.Mesh(tg, trim);
        a.castShadow = shadows; b.castShadow = shadows; a.receiveShadow = b.receiveShadow = shadows; l.add(a, b); lod.addLevel(l, dist);
      }
      lod.position.y = -S.spec.cg; g.add(lod);
      let driver: THREE.Group | null = null;
      if (S.spec.openWheel) { driver = makeDriver(look); driver.position.set(0, S.eye.y - S.spec.cg - 0.02, S.eye.z + 0.06); g.add(driver); }
      this.root.add(g);
      this.views.push({ group: g, body: lod, U, driver, helmetU: { a: new THREE.Color(), b: new THREE.Color() }, inside: [], hidden: false, lost: [false, false, false, false] });
    });
    this.wheelU = sharedUniforms(0, this.crush);
    const mk = (geo: THREE.BufferGeometry) => { const g = geo.clone(), at = new THREE.InstancedBufferAttribute(new Float32Array(n * 2 * 4), 4); g.setAttribute("aInst", at); const m = new THREE.InstancedMesh(g, trimMaterial(this.wheelU, true), n * 2); m.castShadow = shadows; m.frustumCulled = false; this.root.add(m); return [m, at] as const; };
    [this.wF, this.instF] = mk(S.wheelF); [this.wR, this.instR] = mk(S.wheelR);
  }
  setLook(i: number, l: Look): void { this.looks[i] = l; setLook(this.views[i]!.U, l); this.views[i]!.driver?.userData.look(l); }

  update(i: number, o: Pose, time: number): void {
    const v = this.views[i]!, S = this.shape.spec, U = v.U;
    v.group.position.copy(o.p); v.group.quaternion.copy(o.q); v.group.updateMatrixWorld();
    U.uBrake!.value = o.brake > 0.05 ? 1 : 0; U.uTime!.value = time; U.uFlap!.value = o.flap; this.wheelU.uTime!.value = time;
    const reveal = U.uReveal!.value as number;
    if (v.driver) v.driver.visible = reveal > 1.5 && !v.hidden;
    for (let w = 0; w < 4; w++) {
      const front = w < 2, side = w & 1 ? 1 : -1, r = front ? S.rf : S.rr, m = front ? this.wF : this.wR, a = front ? this.instF : this.instR, k = i * 2 + (w & 1);
      const gone = v.lost[w]! || (v.hidden && !S.openWheel);
      const rest = (9.81 / (2 * Math.PI * (front ? S.freqF : S.freqR)) ** 2);
      V1.set(side * (front ? S.tf : S.tr), -S.cg + r + clamp((o.comp[w]! - rest) * 1, -0.09, 0.12), front ? -S.a : S.b);
      Q1.setFromAxisAngle(Y, (front ? -o.steer * S.steerMax : 0) + (side < 0 ? Math.PI : 0) + (o.susp[w]! > 0.15 ? side * o.susp[w]! * 0.22 : 0));
      Q2.setFromAxisAngle(X, (side < 0 ? 1 : -1) * o.spin[w]!); Q1.multiply(Q2);
      if (o.susp[w]! > 0.3) Q1.premultiply(Q2.setFromAxisAngle(new THREE.Vector3(0, 0, 1), side * o.susp[w]! * 0.2));
      Mtx.compose(V1, Q1, gone ? ZERO : ONE); M2.multiplyMatrices(v.group.matrixWorld, Mtx); m.setMatrixAt(k, M2);
      a.setXYZW(k, reveal, o.heat, clamp01((Math.abs(o.om[w]!) - 22) / 60), 0);
    }
  }
  flush(): void { this.wF.instanceMatrix.needsUpdate = this.wR.instanceMatrix.needsUpdate = true; this.instF.needsUpdate = this.instR.needsUpdate = true; }
  /** Hides a body for driver's-eye views; open-wheel cars keep their nose and wheels. */
  setInside(i: number, inside: boolean): void { const v = this.views[i]!; v.hidden = inside; if (v.driver) v.driver.visible = !inside; }

  /** Pushes the bodywork in where the car was hit. Depth follows the energy of the hit. */
  dent(i: number, h: Impact, scale = 1): void {
    const S = this.shape.spec, depth = Math.min(0.5, Math.max(0, h.dv - 1.6) * 0.03) * scale; if (depth <= 0.004) return;
    const D = this.disp[i]!, r = rng(Math.floor(h.x * 91 + h.z * 57 + h.dv * 13));
    const px = h.x, py = h.y + S.cg, pz = h.z, rad = 0.55 + depth * 1.1;
    for (let z = 0; z < LZ; z++) for (let y = 0; y < LY; y++) for (let x = 0; x < LX; x++) {
      const k = (x + LX * y + LX * LY * z) * 3, nx = (x / (LX - 1) - 0.5) * 2 * BOX.x, ny = (y / (LY - 1)) * BOX.y, nz = (z / (LZ - 1) - 0.5) * 2 * BOX.z;
      const d = Math.hypot(nx - px, (ny - py) * 0.8, nz - pz) / rad; if (d > 2) continue;
      const f = Math.exp(-d * d * 1.4) * depth * (0.8 + r() * 0.5), j = f * 0.3;
      D[k] = clamp(D[k]! + h.nx * f + (r() - 0.5) * j, -0.42, 0.42); D[k + 1] = clamp(D[k + 1]! + h.ny * f * 0.5 + (r() - 0.35) * j, -0.3, 0.22); D[k + 2] = clamp(D[k + 2]! + h.nz * f + (r() - 0.5) * j, -0.62, 0.62);
    }
    this.upload(i);
  }
  private upload(i: number): void {
    const D = this.disp[i]!, T = this.crush.data; let any = 0;
    for (let k = 0; k < LN; k++) { const o = (i * LN + k) * 4; T[o] = D[k * 3]!; T[o + 1] = D[k * 3 + 1]!; T[o + 2] = D[k * 3 + 2]!; any += Math.abs(D[k * 3]!) + Math.abs(D[k * 3 + 2]!); }
    this.crush.tex.needsUpdate = true; this.views[i]!.U.uCrushed!.value = any > 0.01 ? 1 : 0;
  }
  repair(i: number): void { this.disp[i]!.fill(0); this.upload(i); const v = this.views[i]!; (v.U.uHide!.value as THREE.Vector4).set(0, 0, 0, 0); v.lost = [false, false, false, false]; v.U.uDirt!.value = 0.12; }

  /** Tears off a part that the sim says is gone. slot: 1 front wing, 2 rear wing, 3 mirrors, 10-13 a wheel. */
  shed(i: number, slot: number, vel: THREE.Vector3, floor: number): void {
    const v = this.views[i]!, H = v.U.uHide!.value as THREE.Vector4, S = this.shape;
    let geo: THREE.BufferGeometry | null = null; const local = new THREE.Vector3();
    if (slot >= 10) { const w = slot - 10; if (v.lost[w]) return; v.lost[w] = true; geo = w < 2 ? S.wheelF : S.wheelR; local.set((w & 1 ? 1 : -1) * (w < 2 ? S.spec.tf : S.spec.tr), 0, w < 2 ? -S.spec.a : S.spec.b); }
    else { const key = slot === 1 ? "x" : slot === 2 ? "y" : "z"; if (H[key] > 0.5) return; H[key] = 1; geo = partGeometry(S.trimLow, slot); }
    if (!geo) return;
    const mesh = new THREE.Mesh(geo, slot >= 10 ? trimMaterial(sharedUniforms(0, this.crush)) : trimMaterial({ ...v.U, uHide: { value: new THREE.Vector4() } })); mesh.castShadow = true;
    if (slot < 10) { geo.computeBoundingBox(); const c = geo.boundingBox!.getCenter(new THREE.Vector3()); mesh.geometry = geo.clone().translate(-c.x, -c.y, -c.z); local.copy(c).y -= S.spec.cg; }
    mesh.position.copy(local).applyMatrix4(v.group.matrixWorld); mesh.quaternion.copy(v.group.quaternion); this.root.add(mesh);
    const r = Math.random;
    this.debris.push({ mesh, v: vel.clone().multiplyScalar(0.8).add(new THREE.Vector3((r() - 0.5) * 5, 2 + r() * 4, (r() - 0.5) * 5)), w: new THREE.Vector3((r() - 0.5) * 12, (r() - 0.5) * 9, (r() - 0.5) * 12), life: 14, floor });
  }
  dispose(): void { this.crush.tex.dispose(); this.wF.dispose(); this.wR.dispose(); this.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; m?.dispose?.(); }); }
  stepDebris(dt: number): void {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]!; d.life -= dt; d.v.y -= 9.8 * dt; d.mesh.position.addScaledVector(d.v, dt);
      const s = d.w.length(); if (s > 0.01) d.mesh.quaternion.premultiply(Q1.setFromAxisAngle(V1.copy(d.w).divideScalar(s), s * dt));
      if (d.mesh.position.y < d.floor + 0.12) { d.mesh.position.y = d.floor + 0.12; d.v.y = Math.abs(d.v.y) * 0.35; d.v.x *= 1 - 1.6 * dt; d.v.z *= 1 - 1.6 * dt; d.w.multiplyScalar(1 - 1.5 * dt); }
      if (d.life <= 0) { this.root.remove(d.mesh); this.debris.splice(i, 1); }
    }
  }
}
const parts = new Map<string, THREE.BufferGeometry | null>();
function partGeometry(g: THREE.BufferGeometry, part: number): THREE.BufferGeometry | null {
  const key = g.uuid + part, c = parts.get(key); if (c !== undefined) return c;
  const mat = g.attributes.aMat!, keep: number[] = [];
  for (let i = 0; i < mat.count; i += 3) { const p = mat.getW(i); if (p === part || (part === 2 && p === 4)) keep.push(i, i + 1, i + 2); }
  if (!keep.length) { parts.set(key, null); return null; }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) { const n = a.itemSize, arr = new Float32Array(keep.length * n); keep.forEach((v, i) => { for (let k = 0; k < n; k++) arr[i * n + k] = a.array[v * n + k]!; }); out.setAttribute(name, new THREE.BufferAttribute(arr, n)); }
  parts.set(key, out); return out;
}
