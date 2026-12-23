/** Draws a set of cars of one class: bodies, trim, spinning wheels, drivers, damage and the materialise effect. */
import * as THREE from "three";
import { clamp, clamp01, rng } from "../../sim/math.ts";
import type { Impact, Vehicle } from "../../sim/vehicle.ts";
import { carModel, type CarModel } from "./carfile.ts";
import { BOX, CrushTexture, glassMaterial, LN, LX, LY, LZ, paintMaterial, setLook, sharedUniforms, trimMaterial, type CarUniforms } from "./carmat.ts";
import { makeDriver, poseOf, type Driver } from "./driver3d.ts";
import type { Look } from "./looks.ts";

/** Everything needed to draw one car at one moment. Built from the live sim, a replay frame or the network. */
export interface Pose {
  p: THREE.Vector3; q: THREE.Quaternion; steer: number; spin: number[]; om: number[]; comp: number[];
  brake: number; heat: number; boost: number; flap: number; susp: number[]; /** Rubber: 0 hard, 1 soft, 2 wet. */ tyre: number; /** 1 wheels on, 0 off, for a stop. */ on: number;
}
export const newPose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), steer: 0, spin: [0, 0, 0, 0], om: [0, 0, 0, 0], comp: [0, 0, 0, 0], brake: 0, heat: 0, boost: 0, flap: 0, susp: [0, 0, 0, 0], tyre: 1, on: 1 });
export function poseFrom(v: Vehicle, o: Pose, dt: number): Pose {
  o.p.set(v.p.x, v.p.y, v.p.z); o.q.set(v.q.x, v.q.y, v.q.z, v.q.w); o.steer = v.steer; o.tyre = v.tyre;
  for (let i = 0; i < 4; i++) { o.om[i] = v.om[i]!; o.spin[i] = (o.spin[i]! + v.om[i]! * dt) % (Math.PI * 2); o.comp[i] = v.comp[i]!; o.susp[i] = v.dmg.susp[i]!; }
  o.brake = v.brake; o.heat += ((v.brake * clamp01(v.speed / 60)) - o.heat) * Math.min(1, dt * (v.brake > 0.1 ? 1.1 : 0.35));
  return o;
}

export interface Debris { mesh: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; life: number; floor: number }
export interface CarView { group: THREE.Group; body: THREE.LOD; U: CarUniforms; driver: Driver | null; hidden: boolean; /** Behind the camera, where only a mirror looks. */ back: boolean; lost: boolean[]; /** What throws a shadow, unless somebody sits inside. */ casts: THREE.Mesh[] }

const Mtx = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), V1 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

/** Distances at which cars get simpler, in metres. */
const NEAR = 14, FAR = 46;

interface Wheels { near: THREE.InstancedMesh; far: THREE.InstancedMesh; nearAt: THREE.InstancedBufferAttribute; farAt: THREE.InstancedBufferAttribute; nearTint: THREE.InstancedBufferAttribute; farTint: THREE.InstancedBufferAttribute }
export class Fleet {
  readonly shape: CarModel; readonly views: CarView[] = []; readonly root = new THREE.Group(); readonly debris: Debris[] = [];
  private crush: CrushTexture; private wheels: [Wheels, Wheels]; private wheelU: CarUniforms; private disp: Float32Array[]; readonly looks: Look[];

  /** The model must be loaded first, see loadCar(). `lod` below 1 makes cars simpler sooner, for slower machines. */
  constructor(car: string, looks: Look[], shadows = true, lod = 1, /** Nobody in them. */ empty = false) {
    const S = (this.shape = carModel(car)), n = looks.length; this.looks = looks;
    this.crush = new CrushTexture(Math.max(1, n)); this.disp = looks.map(() => new Float32Array(LN * 3));
    looks.forEach((look, i) => {
      const U = sharedUniforms(i, this.crush), g = new THREE.Group(), body = new THREE.LOD(), casts: THREE.Mesh[] = []; (U.uWheelAt!.value as THREE.Vector4).copy(S.steer);
      const paint = paintMaterial(U, S.decals, look, S.spec.openWheel ? 0 : 0.55), trim = trimMaterial(U), glass = glassMaterial(U); let driver: Driver | null = null;
      S.lods.forEach((L, k) => {
        const l = new THREE.Group(); for (const [geo, mat] of [[L.paint, paint], [L.trim, trim]] as const) { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = shadows; if (shadows) casts.push(m); l.add(m); }
        if (L.glass) { const m = new THREE.Mesh(L.glass, glass); m.renderOrder = 3; l.add(m); }
        if (!empty && (k === 0 || (k === 1 && S.spec.openWheel))) { const d = makeDriver(look, poseOf(S.spec), k); d.group.position.copy(S.seat); d.reach(S.steer); l.add(d.group); if (driver) { const first: Driver = driver; driver = { ...first, setLook: (q) => { first.setLook(q); d.setLook(q); }, show: (on) => { first.show(on); d.show(on); }, steer: (x) => { first.steer(x); d.steer(x); }, inside: (on) => { first.inside(on); d.inside(on); } }; } else driver = d; }
        body.addLevel(l, [0, NEAR, FAR][k]! * lod, 0.08);
      });
      body.position.y = -S.spec.cg; g.add(body); this.root.add(g);
      this.views.push({ group: g, body, U, driver, hidden: false, back: false, lost: [false, false, false, false], casts });
    });
    this.wheelU = sharedUniforms(0, this.crush);
    const mk = (geo: THREE.BufferGeometry) => { const g = new THREE.BufferGeometry(); g.setIndex(geo.index); for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a as THREE.BufferAttribute); const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 2 * 4), 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute("aInst", at); const tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 2 * 3), 3); tint.setUsage(THREE.DynamicDrawUsage); g.setAttribute("aTint", tint); const m = new THREE.InstancedMesh(g, trimMaterial(this.wheelU, true), n * 2); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = m.receiveShadow = shadows; m.frustumCulled = false; m.count = 0; this.root.add(m); return [m, at, tint] as const; };
    this.wheels = [S.wheelF, S.wheelR].map((q) => { const [near, nearAt, nearTint] = mk(q[0]!), [far, farAt, farTint] = mk(q[1]!); return { near, far, nearAt, farAt, nearTint, farTint }; }) as unknown as [Wheels, Wheels];
  }
  setLook(i: number, l: Look): void { this.looks[i] = l; setLook(this.views[i]!.U, l); this.views[i]!.driver?.setLook(l); }

  private fresh = true; private level = -1;
  /** Keeps every car at one level of detail, for models seen in miniature. */
  fix(k: number): void { this.level = k; for (const v of this.views) { v.body.autoUpdate = false; v.body.levels.forEach((l, i) => { l.object.visible = i === k; }); } }
  /** Nobody sees a car behind the camera except in a mirror, where it is as wide as a thumbnail. So it can be simpler, and so can its shadow. Null when it is not known who looks. */
  look(from: THREE.Vector3 | null, ahead: THREE.Vector3): void {
    if (this.level >= 0) return; for (const v of this.views) { const b = v.body, d = from ? V1.copy(v.group.position).sub(from) : null; v.back = !!d && d.dot(ahead) < -3; if (v.back) { const k = Math.min(b.levels.length - 1, d!.lengthSq() < 90 ? 1 : 2); b.autoUpdate = false; b.levels.forEach((l, i) => { l.object.visible = i === k; }); } else b.autoUpdate = true; }
  }
  update(i: number, o: Pose, time: number): void {
    if (this.fresh) { this.fresh = false; for (const w of this.wheels) w.near.count = w.far.count = 0; }
    const v = this.views[i]!, S = this.shape.spec, U = v.U;
    v.group.position.copy(o.p); v.group.quaternion.copy(o.q); v.group.updateMatrixWorld();
    U.uBrake!.value = o.brake > 0.05 ? 1 : 0; U.uTime!.value = time; U.uFlap!.value = o.flap; U.uSteer!.value = -o.steer * 1.9; this.wheelU.uTime!.value = time;
    const reveal = U.uReveal!.value as number;
    if (v.driver) { v.driver.show(reveal > 1.6 && !(U.uSeat!.value as number)); v.driver.steer(-o.steer * 1.9); } const near = !v.back && (this.level < 0 ? v.body.getCurrentLevel() : this.level) === 0;
    for (let w = 0; w < 4; w++) {
      const front = w < 2, side = w & 1 ? 1 : -1, r = front ? S.rf : S.rr, W = this.wheels[front ? 0 : 1], m = near ? W.near : W.far, a = near ? W.nearAt : W.farAt, tint = near ? W.nearTint : W.farTint, B = U.uB!.value as THREE.Color;
      if (v.lost[w]! || (v.hidden && !S.openWheel)) continue; const k = m.count++;
      const rest = (9.81 / (2 * Math.PI * (front ? S.freqF : S.freqR)) ** 2);
      V1.set(side * ((front ? S.tf : S.tr) + (1 - o.on) * 0.22), -S.cg + r + clamp((o.comp[w]! - rest) * 1, -0.09, 0.12), front ? -S.a : S.b);
      Q1.setFromAxisAngle(Y, (front ? -o.steer * S.steerMax : 0) + (side < 0 ? Math.PI : 0) + (o.susp[w]! > 0.15 ? side * o.susp[w]! * 0.22 : 0));
      Q2.setFromAxisAngle(X, (side < 0 ? 1 : -1) * o.spin[w]!); Q1.multiply(Q2);
      if (o.susp[w]! > 0.3) Q1.premultiply(Q2.setFromAxisAngle(new THREE.Vector3(0, 0, 1), side * o.susp[w]! * 0.2));
      Mtx.compose(V1, Q1, ONE); M2.multiplyMatrices(v.group.matrixWorld, Mtx); m.setMatrixAt(k, M2);
      a.setXYZW(k, o.on >= 1 ? reveal : o.on > 0.5 ? 1.4 + (o.on - 0.5) * 0.4 : o.on * 2.8, o.on < 1 ? 0 : o.heat, clamp01((Math.abs(o.om[w]!) - 22) / 60), o.tyre); tint.setXYZ(k, B.r, B.g, B.b);
    }
  }
  /** The lamps over a car, for its paint. `mine`: its wheels stand for everybody's. */
  lamps(i: number, near: (a: THREE.Vector4, b: THREE.Vector4) => void, colour: THREE.Color, mine: boolean): void { for (const U of mine ? [this.views[i]!.U, this.wheelU] : [this.views[i]!.U]) { near(U.uLampA!.value as THREE.Vector4, U.uLampB!.value as THREE.Vector4); (U.uLampC!.value as THREE.Color).copy(colour); } }
  /** Call once after updating a frame's cars. */
  flush(): void { this.fresh = true; for (const w of this.wheels) { w.near.instanceMatrix.needsUpdate = w.far.instanceMatrix.needsUpdate = w.nearAt.needsUpdate = w.farAt.needsUpdate = w.nearTint.needsUpdate = w.farTint.needsUpdate = true; } }
  /** Hides a body for driver's-eye views; open-wheel cars keep their nose and wheels. own: the cockpit is a model of its own. */
  setInside(i: number, inside: boolean, own = false): void { const v = this.views[i]!; v.hidden = inside; v.driver?.inside(inside); (v.U.uHide!.value as THREE.Vector4).w = 0; const s = own ? 1 : 0; if (v.U.uSeat!.value !== s) { v.U.uSeat!.value = s; for (const m of v.casts) m.castShadow = !own; } if (!inside) v.U.uMirOn!.value = 0; }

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
    if (slot >= 10) { const w = slot - 10; if (v.lost[w]) return; v.lost[w] = true; geo = w < 2 ? S.wheelF[1]! : S.wheelR[1]!; local.set((w & 1 ? 1 : -1) * (w < 2 ? S.spec.tf : S.spec.tr), 0, w < 2 ? -S.spec.a : S.spec.b); }
    else { const key = slot === 1 ? "x" : slot === 2 ? "y" : "z"; if (H[key] > 0.5) return; H[key] = 1; geo = partGeometry(S.lods[1]!.trim, slot); }
    if (!geo) return;
    const mesh = new THREE.Mesh(geo, trimMaterial({ ...v.U, uHide: { value: new THREE.Vector4(0, 0, 0, 0) }, ...(slot >= 10 ? { uCrushed: { value: 0 } } : {}) })); mesh.castShadow = true;
    if (slot < 10) { geo.computeBoundingBox(); const c = geo.boundingBox!.getCenter(new THREE.Vector3()); mesh.geometry = geo.clone().translate(-c.x, -c.y, -c.z); local.copy(c).y -= S.spec.cg; }
    mesh.position.copy(local).applyMatrix4(v.group.matrixWorld); mesh.quaternion.copy(v.group.quaternion); this.root.add(mesh);
    const r = Math.random;
    this.debris.push({ mesh, v: vel.clone().multiplyScalar(0.8).add(new THREE.Vector3((r() - 0.5) * 5, 2 + r() * 4, (r() - 0.5) * 5)), w: new THREE.Vector3((r() - 0.5) * 12, (r() - 0.5) * 9, (r() - 0.5) * 12), life: 14, floor });
  }
  dispose(): void { this.crush.tex.dispose(); for (const w of this.wheels) { w.near.dispose(); w.far.dispose(); } this.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; m?.dispose?.(); }); }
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
  const mat = g.attributes.aMat!, idx = g.index!, keep: number[] = [], seen = new Map<number, number>();
  for (let i = 0; i < idx.count; i += 3) { const p = Math.round(mat.getZ(idx.getX(i))) & 15; if (p === part || (part === 2 && p === 4)) for (let k = 0; k < 3; k++) { const v = idx.getX(i + k); if (!seen.has(v)) seen.set(v, seen.size); keep.push(seen.get(v)!); } }
  if (!keep.length) { parts.set(key, null); return null; }
  const out = new THREE.BufferGeometry(); out.setIndex(keep);
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) { const n = a.itemSize, arr = new (a.array.constructor as Float32ArrayConstructor)(seen.size * n); for (const [v, i] of seen) for (let k = 0; k < n; k++) arr[i * n + k] = a.array[v * n + k]!; out.setAttribute(name, new THREE.BufferAttribute(arr, n, a.normalized)); }
  parts.set(key, out); return out;
}
