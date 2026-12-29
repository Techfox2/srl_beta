/** The driver in the car: suit, belts and helmet, with hands that stay on the wheel. */
import * as THREE from "three";
import type { Look } from "./looks.ts";
import { BONE, type Body, dress, loadHelmet, lookUniforms, makeBody, wearHelmet } from "./people.ts";

export interface Driver {
  group: THREE.Group; setLook(l: Look): void; show(on: boolean): void;
  /** Angle of the steering wheel, radians. */ steer(a: number): void;
  /** What pulls at the driver, m/s²: to the right, forwards. Call it before steer(). */ ride(ay: number, ax: number, time: number): void;
  /** Middle and tilt of the steering wheel, in the car. */ reach(w: THREE.Vector4): void;
  /** Seen from the driver's own eyes: arms and lap only. */ inside(on: boolean): void;
}
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3(), QA = new THREE.Quaternion(), QF = new THREE.Quaternion(), QH = new THREE.Quaternion(), QT = new THREE.Quaternion(), ID = new THREE.Quaternion(), UP = new THREE.Vector3(), HOLD = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);

/** How far the wheel turns for a rack position, radians. In a kart it sits on the column itself, so the small corrections are the ones you see. */
export const turned = (S: { id: string }, steer: number): number => (S.id === "kart" ? (Math.sign(steer) * 1.62 * (1 - Math.exp(-2.6 * Math.abs(steer)))) / 0.9257 : steer * 1.9);

/** A hand on its way over the top rolls round the rim, so that the wrist stays between the wheel and the driver. i: 0 left, 1 right. a: angle of the wheel, to the left. */
export const rolled = (i: number, a: number): number => { const up = Math.sin(Math.max(-1.57, Math.min(1.57, i ? a : -a))), k = up > 0 ? 0.95 * up * up * (3 - 2 * up) : 0.12 * up; return i ? -k : k; };

/** The upper body: hips in the seat, the rest gives way. It leans out of a bend, falls forward under the brakes and turns the shoulders after the wheel. loose: 1 no belts, 0 tied down. */
export class Torso {
  private spine: THREE.Bone; private chest: THREE.Bone; private js = new THREE.Vector3(); private jc = new THREE.Vector3(); private qs = new THREE.Quaternion(); private r = 0; private vr = 0; private p = 0; private vp = 0; private at = -1; private loose: number;
  /** How the chest has turned. */ readonly q = new THREE.Quaternion(); private back = new THREE.Quaternion();
  constructor(body: Body, loose: number) { this.loose = loose; const J = body.meta.joints; this.js.fromArray(J[BONE.spine]!); this.jc.fromArray(J[BONE.chest]!); this.spine = body.bones[BONE.spine]!; this.chest = body.bones[BONE.chest]!; }
  get roll(): number { return this.r; }
  /** A body is a weight on a spring. */
  feel(ay: number, ax: number, time: number): void {
    const dt = Math.min(0.05, Math.max(0, time - this.at)), jump = this.at < 0 || Math.abs(time - this.at) > 0.5; this.at = time; const k = this.loose, r = Math.max(-0.17, Math.min(0.17, ay * 0.0078)) * k, p = Math.max(-0.13, Math.min(0.06, ax * 0.0085)) * k; if (jump) { this.r = r; this.p = p; this.vr = this.vp = 0; return; }
    this.vr += ((r - this.r) * 95 - this.vr * 11) * dt; this.r += this.vr * dt; this.vp += ((p - this.p) * 95 - this.vp * 11) * dt; this.p += this.vp * dt;
  }
  /** a: angle of the wheel. */
  pose(a: number): void {
    const far = Math.min(1.9, Math.abs(a)), pitch = this.p - far * far * (0.014 + 0.012 * this.loose), roll = this.r; this.spine.rotation.set(pitch * 0.5, a * 0.03, roll * 0.55); this.chest.rotation.set(pitch * 0.5, a * (0.07 + 0.06 * this.loose), roll * 0.45); this.qs.copy(this.spine.quaternion); this.q.copy(this.qs).multiply(this.chest.quaternion); this.back.copy(this.q).invert();
  }
  /** A place in the car, as the chest sees it: where it would be if the chest had never moved. */
  into(p: THREE.Vector3): THREE.Vector3 { p.sub(this.js); QT.copy(this.qs).invert(); p.applyQuaternion(QT).sub(C.copy(this.jc).sub(this.js)); QT.copy(this.chest.quaternion).invert(); return p.applyQuaternion(QT).add(this.jc); }
  /** The same for a turn. */ turn(q: THREE.Quaternion): THREE.Quaternion { return q.premultiply(this.back); }
}

/** So far a shoulder comes forward when the arm alone is too short, m. */
const REACH = 0.08;
export class Arm {
  private s = new THREE.Vector3(); private e = new THREE.Vector3(); private w = new THREE.Vector3(); private l1: number; private l2: number; private b: THREE.Bone[]; private s0 = new THREE.Vector3(); private root = new THREE.Vector3(); /** The shoulders this arm hangs on, if they move. */ torso: Torso | null = null;
  constructor(body: Body, i: number) { const J = body.meta.joints; this.s.fromArray(J[i]!); this.e.fromArray(J[i + 1]!); this.w.fromArray(J[i + 2]!); this.l1 = this.s.distanceTo(this.e); this.l2 = this.e.distanceTo(this.w); this.b = [body.bones[i]!, body.bones[i + 1]!, body.bones[i + 2]!]; this.s0.copy(this.s); this.root.copy(this.b[0]!.position); }
  /** Turns the grip about the wheel's axis; shoulder and elbow follow. P: the wheel these hands were made for. wide: how much bigger this one is, tilt: how far its top leans away. */
  turn(i: number, centre: THREE.Vector3, axis: THREE.Vector3, a: number, P: (typeof HELD)["sit"], wide: number, tilt: number): void {
    const k = i ? 1 : -1; UP.set(0, axis.z, -axis.y); QH.setFromAxisAngle(axis, a); HOLD.set(k * (0.127 + wide), 0, 0).addScaledVector(UP, 0.012).applyQuaternion(QH).add(centre);
    QH.multiply(QT.setFromAxisAngle(UP, rolled(i, a))).multiply(QT.setFromAxisAngle(X, P.tilt - tilt)); W.set(P.at.x + k * 0.127, P.at.y + 0.012 * Math.cos(P.tilt), P.at.z - 0.012 * Math.sin(P.tilt)); W.subVectors(this.w, W).applyQuaternion(QH).add(HOLD); this.reach(a);
  }
  /** Reaches for a point with the wrist. */
  to(p: THREE.Vector3, axis: THREE.Vector3, a: number): void { QH.setFromAxisAngle(axis, a); W.copy(p); this.reach(a); }
  /** From the wrist to the elbow, after the last reach. */ readonly fore = new THREE.Vector3(0, -1, 0);
  private reach(a: number): void {
    const T = this.torso; if (T) { T.into(W); T.turn(QH); } A.copy(W).sub(this.s0); { const push = Math.max(0, Math.min(REACH, A.length() - this.l1 - this.l2 + 0.03)); this.s.copy(this.s0).addScaledVector(A.normalize(), push); this.b[0]!.position.copy(this.root).addScaledVector(A, push); }
    A.copy(W).sub(this.s); const d = Math.min(this.l1 + this.l2 - 0.004, Math.max(Math.abs(this.l1 - this.l2) + 0.01, A.length())); A.normalize();
    const x = (this.l1 ** 2 - this.l2 ** 2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, this.l1 ** 2 - x * x)); B.copy(this.e).sub(this.s); B.y -= 0.12 * Math.abs(Math.sin(a)); B.addScaledVector(A, -B.dot(A)).normalize(); E.copy(this.s).addScaledVector(A, x).addScaledVector(B, h);
    QA.setFromUnitVectors(C.copy(this.e).sub(this.s).normalize(), A.copy(E).sub(this.s).normalize()); QF.setFromUnitVectors(C.copy(this.w).sub(this.e).normalize(), A.copy(W).sub(E).normalize());
    // The forearm takes half of the hand's twist.
    QT.copy(QF).invert().premultiply(QH); const tw = 2 * Math.atan2(QT.x * A.x + QT.y * A.y + QT.z * A.z, QT.w), t = ((((tw + Math.PI) % 6.2832) + 6.2832) % 6.2832) - Math.PI; QF.premultiply(QT.setFromAxisAngle(A, t * 0.5));
    this.fore.copy(E).sub(W).normalize(); if (T) this.fore.applyQuaternion(T.q); this.b[0]!.quaternion.copy(QA); this.b[1]!.quaternion.copy(QA).invert().multiply(QF); this.b[2]!.quaternion.copy(QF).invert().multiply(QH);
  }
}

/** Formula cars are driven lying down, and so is the seventh car: sitting up, the head would stand through its glass. In a kart you sit up, whatever its wheels look like. */
export const poseOf = (S: { id: string; openWheel: boolean }): "sit" | "lie" => ((S.openWheel && S.id !== "kart") || S.id === "zenith" ? "lie" : "sit");
/** Where the wheel was when the two poses were made (tools/people/poses.py). A car may hold its own a little elsewhere. */
const HELD = { sit: { at: new THREE.Vector3(0, 0.56, -0.47), tilt: 0.3 }, lie: { at: new THREE.Vector3(0, 0.415, -0.46), tilt: 0.35 } };
export function makeDriver(look: Look, pose: "sit" | "lie", level: number, /** Nothing but the seat holds you in there. */ kart = false): Driver {
  const group = new THREE.Group(), U = lookUniforms(look, ""), centre = new THREE.Vector3(0, 0.5, -0.46), axis = new THREE.Vector3(0, 0.3, 0.95); let tilt = 0; const loose = kart ? 1 : 0.2; let body: Body | null = null, arms: Arm[] = [], torso: Torso | null = null, helmet: THREE.Group | null = null, a = 0, done = 99, eyes = false, felt = 0;
  void Promise.all([makeBody(pose === "sit" ? "seat-sit" : "seat-lie", level ? 3 : 1, U), loadHelmet()]).then(([b, H]) => {
    body = b; const m = b.mesh; m.geometry.computeBoundingSphere(); m.boundingSphere = m.geometry.boundingSphere!.clone(); m.boundingSphere.radius *= 1.15; m.frustumCulled = true; helmet = wearHelmet(b, H, U, level ? 2 : 1); helmet.visible = !eyes; if (!level || kart) { torso = new Torso(b, loose); arms = [new Arm(b, BONE.armL), new Arm(b, BONE.armR)]; for (const q of arms) q.torso = torso; } group.add(b.group); done = 99;
  }).catch((e) => { console.warn("Driver model", e); });
  return {
    group, setLook: (l) => dress(U, l, ""), show: (on) => { group.visible = on; },
    steer(x) { a = Math.max(-2.2, Math.min(2.2, x)); const lean = torso?.roll ?? 0; if (!body || (Math.abs(a - done) < 0.004 && Math.abs(lean - felt) < 0.002) || !group.visible) return; done = a; felt = lean; torso?.pose(a); arms.forEach((q, i) => q.turn(i, centre, axis, a, HELD[pose], kart ? 0.023 : 0, kart ? tilt : HELD[pose].tilt)); const B_ = body.bones, t = Math.max(-1, Math.min(1, a)); B_[BONE.neck]!.quaternion.copy(ID); if (kart) { /* The body goes out, the head stays up and looks into the bend. */ B_[BONE.neck]!.rotation.set(0, t * 0.13, t * 0.05 - lean * 0.45); B_[BONE.head]!.rotation.set(0, t * 0.24, t * 0.06 - lean * 0.45); } else { B_[BONE.neck]!.rotation.set(0, t * 0.05, t * 0.03); B_[BONE.head]!.rotation.set(0, t * 0.10, t * 0.035); } },
    ride(ay, ax, time) { if (group.visible) torso?.feel(ay, ax, time); },
    reach(w) { centre.set(w.x, w.y, w.z).sub(group.position); axis.set(0, Math.sin(w.w), Math.cos(w.w)); tilt = w.w; done = 99; },
    inside(on) { eyes = on; U.uInside!.value = on ? 1 : 0; if (helmet) helmet.visible = !on; },
  };
}
