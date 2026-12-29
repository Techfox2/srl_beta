/** Draws a set of cars of one class: bodies, trim, spinning wheels, drivers, damage and the materialise effect. */
import * as THREE from "three";
import { clamp, clamp01, rng } from "../../sim/math.ts";
import type { Impact, Vehicle } from "../../sim/vehicle.ts";
import { carLoaded, carModel, type CarModel } from "./carfile.ts";
import { bodyOf, type CarSpec } from "../../sim/cars.ts";
import { awayFrom, BOX, CrushTexture, glassMaterial, LN, LX, LY, LZ, paintMaterial, setLook, sharedUniforms, trimMaterial, type CarUniforms, wheelReveal } from "./carmat.ts";
import { makeDriver, poseOf, turned, type Driver } from "./driver3d.ts";
import type { Look } from "./looks.ts";
import type { Step } from "./stop.ts";
import { lean } from "../path.ts";
import { dozes, drum, Flat, type Floor } from "./spare.ts";

/** Everything needed to draw one car at one moment. Built from the live sim, a replay frame or the network. */
export interface Pose {
  p: THREE.Vector3; q: THREE.Quaternion; steer: number; spin: number[]; om: number[]; comp: number[]; /** Where the road is, seen from the car: at its middle, and how much higher a metre to the rear and to the right. */ floor: Floor;
  /** What pulls at the driver, m/s²: to the right, forwards. */ ay: number; ax: number;
  brake: number; heat: number; boost: number; flap: number; susp: number[]; /** Rubber: 0 hard, 1 soft, 2 wet. */ tyre: number; /** 1 wheels on, 0 off, for a stop. */ on: number;
}
/** How far a spring gives way while the car stands. */
export const atRest = (S: CarSpec, w: number): number => 9.81 / (2 * Math.PI * (w < 2 ? S.freqF : S.freqR)) ** 2;
/** The wheels know where the road is. At 400 km/h the air presses a car six centimetres down, and a shadow at the height it stands at would lie under the road. */
export function floorUnder(S: CarSpec, o: Pose): void {
  const l = o.comp.map((c, w) => clamp(c - atRest(S, w), -0.12, 0.16)), f = (l[0]! + l[1]!) / 2, r = (l[2]! + l[3]!) / 2, z = (r - f) / (S.a + S.b); o.floor.h = -S.cg + f + z * S.a; o.floor.z = z; o.floor.x = ((l[1]! - l[0]!) / S.tf + (l[3]! - l[2]!) / S.tr) / 4;
}
export const newPose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), steer: 0, spin: [0, 0, 0, 0], om: [0, 0, 0, 0], comp: [0, 0, 0, 0], floor: { h: 0, z: 0, x: 0 }, ay: 0, ax: 0, brake: 0, heat: 0, boost: 0, flap: 0, susp: [0, 0, 0, 0], tyre: 1, on: 1 });
export function poseFrom(v: Vehicle, o: Pose, dt: number): Pose {
  o.p.set(v.p.x, v.p.y, v.p.z); o.q.set(v.q.x, v.q.y, v.q.z, v.q.w); o.steer = v.steer; o.tyre = v.tyre;
  for (let i = 0; i < 4; i++) { o.om[i] = v.om[i]!; o.spin[i] = (o.spin[i]! + v.om[i]! * dt) % (Math.PI * 2); o.comp[i] = v.comp[i]!; o.susp[i] = v.dmg.susp[i]!; }
  o.ay = v.ay; o.ax = v.ax; o.brake = v.brake; o.heat += ((v.brake * clamp01(v.speed / 60)) - o.heat) * Math.min(1, dt * (v.brake > 0.1 ? 1.1 : 0.35));
  return o;
}

export interface Debris { mesh: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; life: number; floor: number; /** Its shape was made for it. */ own: boolean }
export interface CarView { group: THREE.Group; body: THREE.LOD; /** How simple it is just now, and how far from the camera. */ at: number; far: number; U: CarUniforms; driver: Driver | null; hidden: boolean; /** Behind the camera, where only a mirror looks. */ back: boolean; lost: boolean[]; /** What throws a shadow, unless somebody sits inside. */ casts: THREE.Mesh[]; /** Paint and trim: only from the seat are they seen from behind too. */ skins: THREE.Material[]; /** The body it wears. The wheels are those of the class. */ shape: CarModel }

const Mtx = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), V1 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

/** Distances at which cars get simpler, in metres. */
const NEAR = 14, FAR = 46;

/** Wheels of one kind and one degree of detail, for all cars together. */
interface Rims { m: THREE.InstancedMesh; at: THREE.InstancedBufferAttribute; tint: THREE.InstancedBufferAttribute }
type Wheels = readonly [Rims, Rims, Rims];
export class Fleet {
  readonly shape: CarModel; readonly views: CarView[] = []; readonly root = new THREE.Group(); readonly debris: Debris[] = [];
  private crush: CrushTexture; private wheels: readonly [Wheels, Wheels]; /** Somebody looks into mirrors, so what is behind the camera counts too. */ mirrors = false; /** Shadows without a shadow map, on a phone. */ flat: Flat | null = null; private readonly near: number; private readonly farther: number; private wheelU: CarUniforms; private disp: Float32Array[]; readonly looks: Look[];

  /** The model must be loaded first, see loadCar(). `lod` below 1 makes cars simpler sooner, for slower machines. */
  constructor(car: string, looks: Look[], shadows = true, lod = 1, /** Nobody in them. */ empty = false) {
    /* These cars bring their own blocks of colour, and a pattern over them is one thing too many. Only people may do that. */ if (car === "zenith") looks = looks.map((l) => (l.hired ? { ...l, pattern: 0 } : l));
    const S = (this.shape = carModel(car)), n = looks.length; this.looks = looks; this.near = NEAR * lod; this.farther = FAR * lod;
    this.crush = new CrushTexture(Math.max(1, n)); this.disp = looks.map(() => new Float32Array(LN * 3));
    this.look0 = { shadows, lod, empty };
    looks.forEach((look, i) => { const g = new THREE.Group(); this.root.add(g); this.views.push({ group: g, hidden: false, back: false, at: 0, far: 0, lost: [false, false, false, false], ...this.build(look, sharedUniforms(i, this.crush), g) }); });
    this.wheelU = sharedUniforms(0, this.crush);
    const tyres = trimMaterial(this.wheelU, true), mk = (geo: THREE.BufferGeometry): Rims => { const g = new THREE.BufferGeometry(); g.setIndex(geo.index); for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a as THREE.BufferAttribute); const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 2 * 4), 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute("aInst", at); const tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 2 * 3), 3); tint.setUsage(THREE.DynamicDrawUsage); g.setAttribute("aTint", tint); const m = new THREE.InstancedMesh(g, tyres, n * 2); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = m.receiveShadow = shadows; m.frustumCulled = false; m.count = 0; this.root.add(m); return { m, at, tint }; };
    this.wheels = [S.wheelF, S.wheelR].map((q) => [mk(q[0]!), mk(q[1]!), mk((drums.get(q[1]!) ?? drums.set(q[1]!, drum(q[1]!)).get(q[1]!))!)]) as unknown as readonly [Wheels, Wheels];
  }
  private readonly look0: { shadows: boolean; lod: number; empty: boolean };
  /** One car: the body its driver has chosen, if that has arrived, and the driver in it. */
  private build(look: Look, U: CarUniforms, g: THREE.Group): Pick<CarView, "body" | "U" | "driver" | "casts" | "skins" | "shape"> {
    const { shadows, lod, empty } = this.look0, id = bodyOf(this.shape.spec.id, look.body), S = carLoaded(id) ? carModel(id) : this.shape, body = new THREE.LOD(), casts: THREE.Mesh[] = []; (U.uWheelAt!.value as THREE.Vector4).copy(S.steer);
    if (S.spec.id === "zenith") (U.uFan!.value as THREE.Vector3).set(Math.abs(S.exhaust[0]!.x), S.exhaust[0]!.y, 5); const paint = paintMaterial(U, S.decals, look, S.spec.openWheel ? 0 : 0.55), trim = trimMaterial(U), glass = glassMaterial(U); let driver: Driver | null = null;
    S.lods.forEach((L, k) => {
      const l = dozes(new THREE.Group()); for (const [geo, mat] of [[L.paint, paint], [L.trim, trim]] as const) { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = shadows; if (shadows) casts.push(m); l.add(m); }
      if (L.glass) { const m = new THREE.Mesh(L.glass, glass); m.renderOrder = 3; l.add(m); }
      if (!empty && (k === 0 || (k === 1 && S.spec.openWheel))) { const d = makeDriver(look, poseOf(S.spec), k, S.spec.id === "kart"); d.group.position.copy(S.seat); d.reach(S.steer); l.add(d.group); if (driver) { const first: Driver = driver; driver = { ...first, setLook: (q) => { first.setLook(q); d.setLook(q); }, show: (on) => { first.show(on); d.show(on); }, steer: (x) => { first.steer(x); d.steer(x); }, ride: (y, x, t) => { first.ride(y, x, t); d.ride(y, x, t); }, inside: (on) => { first.inside(on); d.inside(on); } }; } else driver = d; }
      body.addLevel(l, [0, NEAR, FAR][k]! * lod, 0.08);
    });
    body.position.y = -S.spec.cg; g.add(body); return { body, U, driver, casts, skins: [paint, trim], shape: S };
  }
  setLook(i: number, l: Look): void { const v = this.views[i]!, id = bodyOf(this.shape.spec.id, l.body); this.looks[i] = l; if (carLoaded(id) && carModel(id) !== v.shape) { v.group.remove(v.body); v.body.traverse((o) => { ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose?.(); (o as THREE.SkinnedMesh).skeleton?.dispose(); }); Object.assign(v, this.build(l, v.U, v.group)); if (this.level >= 0) this.fix(this.level); return; } setLook(v.U, l); v.driver?.setLook(l); }

  private fresh = true; private level = -1;
  /** Keeps every car at one level of detail, for models seen in miniature. */
  fix(k: number): void { this.level = k; for (const v of this.views) { v.at = k; v.body.autoUpdate = false; v.body.levels.forEach((l, i) => { l.object.visible = i === k; }); } }
  /** Nobody sees a car behind the camera except in a mirror, where it is as wide as a thumbnail. So it can be simpler, and so can its shadow. Null when it is not known who looks. */
  look(from: THREE.Vector3 | null, ahead: THREE.Vector3): void {
    if (this.level >= 0) return; for (const v of this.views) {
      const b = v.body, L = b.levels; if (!from) { v.back = false; v.at = -1; v.far = 0; b.autoUpdate = true; for (const l of L) l.object.updateMatrixWorld = THREE.Object3D.prototype.updateMatrixWorld; continue; }
      // Which model shows is decided here and not while the picture is drawn, so that the others can stay asleep. A car on the border between two doesn't flicker: it changes back a little later than it changed.
      if (b.autoUpdate) { b.autoUpdate = false; for (const l of L) dozes(l.object); } const d = V1.copy(v.group.position).sub(from), far = (v.far = d.length()), past = (k: number, m: number): boolean => far > m * (v.at >= k ? 0.92 : 1); v.back = d.dot(ahead) < -3;
      const k = Math.min(L.length - 1, v.back ? (far < 9.5 ? 1 : 2) : past(2, this.farther) ? 2 : lean || past(1, this.near) ? 1 : 0); v.at = k; for (let i = 0; i < L.length; i++) L[i]!.object.visible = i === k;
    }
  }
  update(i: number, o: Pose, time: number): void {
    if (this.fresh) { this.fresh = false; for (const w of this.wheels) for (const q of w) q.m.count = 0; }
    const v = this.views[i]!, S = this.shape.spec, U = v.U;
    v.group.position.copy(o.p); v.group.quaternion.copy(o.q); v.group.updateMatrixWorld(); floorUnder(S, o);
    U.uBrake!.value = o.brake > 0.05 ? 1 : 0; U.uTime!.value = time; U.uFlap!.value = o.flap; U.uSteer!.value = -turned(S, o.steer); this.wheelU.uTime!.value = time;
    const reveal = U.uReveal!.value as number;
    if (v.driver) { v.driver.show(reveal > 1.5 && !(U.uSeat!.value as number)); v.driver.ride(o.ay, o.ax, time); v.driver.steer(-turned(S, o.steer)); } const at = v.at < 0 ? v.body.getCurrentLevel() : v.at, unseen = v.back && !this.mirrors && v.far > (lean ? 3 : 25), kind = v.back ? (lean ? 2 : 1) : at === 0 ? 0 : at === 2 && (lean || v.far > this.farther * 1.7) && this.level < 0 ? 2 : 1; if (this.flat && reveal > 1.9 && v.far < 40) this.flat.put(v.group.matrixWorld, S.cg, o.floor);
    for (let w = 0; w < 4; w++) {
      const front = w < 2, side = w & 1 ? 1 : -1, r = front ? S.rf : S.rr, { m, at: a, tint } = this.wheels[front ? 0 : 1][kind], B = U.uB!.value as THREE.Color;
      if (unseen || v.lost[w]! || (v.hidden && !S.openWheel && /* you look down on these from the seat */ ((S.id !== "proto" && S.id !== "zenith") || w > 1))) continue; const k = m.count++;
      const rest = (9.81 / (2 * Math.PI * (front ? S.freqF : S.freqR)) ** 2);
      V1.set(side * ((front ? S.tf : S.tr) + (1 - o.on) * 0.22), -S.cg + r + clamp((o.comp[w]! - rest) * 1, -0.09, 0.12), front ? -S.a : S.b);
      Q1.setFromAxisAngle(Y, (front ? -o.steer * S.steerMax : 0) + (side < 0 ? Math.PI : 0) + (o.susp[w]! > 0.15 ? side * o.susp[w]! * 0.22 : 0));
      Q2.setFromAxisAngle(X, (side < 0 ? 1 : -1) * o.spin[w]!); Q1.multiply(Q2);
      if (o.susp[w]! > 0.3) Q1.premultiply(Q2.setFromAxisAngle(new THREE.Vector3(0, 0, 1), side * o.susp[w]! * 0.2));
      Mtx.compose(V1, Q1, ONE); M2.multiplyMatrices(v.group.matrixWorld, Mtx); m.setMatrixAt(k, M2);
      a.setXYZW(k, o.on >= 1 ? (reveal >= 2 ? 2 : wheelReveal(reveal, awayFrom(V1.x, r, V1.z))) : o.on > 0.5 ? 1.4 + (o.on - 0.5) * 0.4 : o.on * 2.8, o.on < 1 ? 0 : o.heat, clamp01((Math.abs(o.om[w]!) - 22) / 60), o.tyre); tint.setXYZ(k, B.r, B.g, B.b);
    }
  }
  /** The lamps over a car, for its paint. `mine`: its wheels stand for everybody's. */
  lamps(i: number, near: (a: THREE.Vector4, b: THREE.Vector4) => void, colour: THREE.Color, mine: boolean): void { for (const U of mine ? [this.views[i]!.U, this.wheelU] : [this.views[i]!.U]) { near(U.uLampA!.value as THREE.Vector4, U.uLampB!.value as THREE.Vector4); (U.uLampC!.value as THREE.Color).copy(colour); } }
  /** Call once after updating a frame's cars. */
  flush(): void { this.fresh = true; this.flat?.flush(); for (const w of this.wheels) for (const q of w) { q.m.visible = q.m.count > 0; if (q.m.count) q.m.instanceMatrix.needsUpdate = q.at.needsUpdate = q.tint.needsUpdate = true; } }
  /** Lets the cars throw their shadows flat on the road, along the light. */
  press(sun: THREE.Vector3, dark: number): void { const S = this.shape; if (!this.flat) { const L = this.shape.lods[2]!; this.flat = new Flat([L.paint, L.trim, ...[[S.wheelF, S.spec.tf, -S.spec.a, S.spec.rf], [S.wheelR, S.spec.tr, S.spec.b, S.spec.rr]].flatMap(([w, x, z, r]) => [-1, 1].map((q) => drum((w as THREE.BufferGeometry[])[1]!).translate(q * (x as number), r as number, z as number)))], 8); this.root.add(this.flat.mesh); } this.flat.light(sun, dark); }
  /** Hides a body for driver's-eye views; open-wheel cars keep their nose and wheels. own: the cockpit is a model of its own. */
  setInside(i: number, inside: boolean, own = false): void { const v = this.views[i]!; v.hidden = inside; v.driver?.inside(inside); (v.U.uHide!.value as THREE.Vector4).w = 0; const s = own ? 1 : 0; if (v.U.uSeat!.value !== s) { v.U.uSeat!.value = s; for (const m of v.casts) m.castShadow = !own; for (const m of v.skins) { m.side = own ? THREE.DoubleSide : THREE.FrontSide; m.needsUpdate = true; } } if (!inside) v.U.uMirOn!.value = 0; }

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
  /** The crew has one place of the car in hand. Null when it is whole again. */
  fixing(i: number, s: Step | null, there = 2, away = 0): void {
    const U = this.views[i]!.U, F = U.uFix!.value as THREE.Vector4, R = U.uFixR!.value as THREE.Vector4, A = U.uFixAt!.value as THREE.Vector3; if (!s) { R.w = -1; F.w = 2; A.set(0, 0, 0); return; }
    F.set(s.at[0], s.at[1], s.at[2], there); R.set(s.size[0], s.size[1], s.size[2], s.part); A.set(0, away * (s.part === 2 ? 0.35 : 0.02), away * (s.part === 1 ? -0.75 : 0.75));
  }
  /** The new part is there: its dents are gone, and what was torn off is back. */
  renew(i: number, s: Step): void {
    const v = this.views[i]!, H = v.U.uHide!.value as THREE.Vector4, D = this.disp[i]!; if (s.part === 1) H.x = 0; if (s.part === 2) H.y = 0; if (s.wheel >= 0) v.lost[s.wheel] = false; if (s.part) return;
    for (let z = 0; z < LZ; z++) for (let y = 0; y < LY; y++) for (let x = 0; x < LX; x++) { const k = (x + LX * y + LX * LY * z) * 3, d = Math.hypot(((x / (LX - 1) - 0.5) * 2 * BOX.x - s.at[0]) / s.size[0], ((y / (LY - 1)) * BOX.y - s.at[1]) / (s.size[1] * 1.5), ((z / (LZ - 1) - 0.5) * 2 * BOX.z - s.at[2]) / s.size[2]), q = clamp01((d - 0.95) / 0.4); for (let e = 0; e < 3; e++) D[k + e]! *= q; }
    this.upload(i);
  }
  repair(i: number): void { this.fixing(i, null); this.disp[i]!.fill(0); this.upload(i); const v = this.views[i]!; (v.U.uHide!.value as THREE.Vector4).set(0, 0, 0, 0); v.lost = [false, false, false, false]; v.U.uDirt!.value = 0.12; }

  /** Tears off a part that the sim says is gone. slot: 1 front wing, 2 rear wing, 3 mirrors, 10-13 a wheel. */
  shed(i: number, slot: number, vel: THREE.Vector3, floor: number): void {
    const v = this.views[i]!, H = v.U.uHide!.value as THREE.Vector4, S = this.shape;
    let geo: THREE.BufferGeometry | null = null; const local = new THREE.Vector3();
    if (slot >= 10) { const w = slot - 10; if (v.lost[w]) return; v.lost[w] = true; geo = w < 2 ? S.wheelF[1]! : S.wheelR[1]!; local.set((w & 1 ? 1 : -1) * (w < 2 ? S.spec.tf : S.spec.tr), 0, w < 2 ? -S.spec.a : S.spec.b); }
    else { const key = slot === 1 ? "x" : slot === 2 ? "y" : "z"; if (H[key] > 0.5) return; H[key] = 1; geo = partGeometry(v.shape.lods[1]!.trim, slot); }
    if (!geo) return;
    const mesh = new THREE.Mesh(geo, trimMaterial({ ...v.U, uHide: { value: new THREE.Vector4(0, 0, 0, 0) }, uFixR: { value: new THREE.Vector4(1, 1, 1, -1) }, uFixAt: { value: new THREE.Vector3() }, ...(slot >= 10 ? { uCrushed: { value: 0 } } : {}) })); mesh.castShadow = true;
    if (slot < 10) { geo.computeBoundingBox(); const c = geo.boundingBox!.getCenter(new THREE.Vector3()); mesh.geometry = geo.clone().translate(-c.x, -c.y, -c.z); local.copy(c).y -= S.spec.cg; }
    mesh.position.copy(local).applyMatrix4(v.group.matrixWorld); mesh.quaternion.copy(v.group.quaternion); this.root.add(mesh);
    const r = Math.random;
    this.debris.push({ mesh, v: vel.clone().multiplyScalar(0.8).add(new THREE.Vector3((r() - 0.5) * 5, 2 + r() * 4, (r() - 0.5) * 5)), w: new THREE.Vector3((r() - 0.5) * 12, (r() - 0.5) * 9, (r() - 0.5) * 12), life: 14, floor, own: slot < 10 });
  }
  /** A wing was cut out for this one piece. A wheel is the one that all others look like. */
  private scrap(d: Debris): void { if (d.own) d.mesh.geometry.dispose(); (d.mesh.material as THREE.Material).dispose(); }
  dispose(): void { for (const d of this.debris) this.scrap(d); this.crush.tex.dispose(); this.flat?.dispose(); for (const w of this.wheels) for (const q of w) { q.m.dispose(); /* The shape belongs to the model and is needed again. Only the lists of where each wheel is go. */ const g = q.m.geometry; g.setIndex(null); for (const k of Object.keys(g.attributes)) if (k !== "aInst" && k !== "aTint") g.deleteAttribute(k); g.dispose(); } this.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; m?.dispose?.(); /* the bones of a driver are a picture of their own */ (o as THREE.SkinnedMesh).skeleton?.dispose(); }); }
  stepDebris(dt: number): void {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]!; d.life -= dt; d.v.y -= 9.8 * dt; d.mesh.position.addScaledVector(d.v, dt);
      const s = d.w.length(); if (s > 0.01) d.mesh.quaternion.premultiply(Q1.setFromAxisAngle(V1.copy(d.w).divideScalar(s), s * dt));
      if (d.mesh.position.y < d.floor + 0.12) { d.mesh.position.y = d.floor + 0.12; d.v.y = Math.abs(d.v.y) * 0.35; d.v.x *= 1 - 1.6 * dt; d.v.z *= 1 - 1.6 * dt; d.w.multiplyScalar(1 - 1.5 * dt); }
      if (d.life <= 0) { this.root.remove(d.mesh); this.scrap(d); this.debris.splice(i, 1); }
    }
  }
}
const drums = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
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
