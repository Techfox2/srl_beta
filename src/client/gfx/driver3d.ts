/** The driver in the car: suit, belts and helmet, with hands that stay on the wheel. */
import * as THREE from "three";
import type { Look } from "./looks.ts";
import { BONE, type Body, dress, loadHelmet, lookUniforms, makeBody, wearHelmet } from "./people.ts";

export interface Driver {
  group: THREE.Group; setLook(l: Look): void; show(on: boolean): void;
  /** Angle of the steering wheel, radians. */ steer(a: number): void;
  /** Middle and tilt of the steering wheel, in the car. */ reach(w: THREE.Vector4): void;
  /** Seen from the driver's own eyes: arms and lap only. */ inside(on: boolean): void;
}
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3(), QA = new THREE.Quaternion(), QF = new THREE.Quaternion(), QH = new THREE.Quaternion(), QT = new THREE.Quaternion(), ID = new THREE.Quaternion();

export class Arm {
  private s = new THREE.Vector3(); private e = new THREE.Vector3(); private w = new THREE.Vector3(); private l1: number; private l2: number; private b: THREE.Bone[];
  constructor(body: Body, i: number) { const J = body.meta.joints; this.s.fromArray(J[i]!); this.e.fromArray(J[i + 1]!); this.w.fromArray(J[i + 2]!); this.l1 = this.s.distanceTo(this.e); this.l2 = this.e.distanceTo(this.w); this.b = [body.bones[i]!, body.bones[i + 1]!, body.bones[i + 2]!]; }
  /** Turns the grip about the wheel's axis; shoulder and elbow follow. held: the middle of the wheel these hands were made for. */
  turn(centre: THREE.Vector3, axis: THREE.Vector3, a: number, held = centre): void { QH.setFromAxisAngle(axis, a); W.copy(this.w).sub(held).applyQuaternion(QH).add(centre); this.reach(a); }
  /** Reaches for a point with the wrist. */
  to(p: THREE.Vector3, axis: THREE.Vector3, a: number): void { QH.setFromAxisAngle(axis, a); W.copy(p); this.reach(a); }
  /** From the wrist to the elbow, after the last reach. */ readonly fore = new THREE.Vector3(0, -1, 0);
  private reach(a: number): void {
    A.copy(W).sub(this.s); const d = Math.min(this.l1 + this.l2 - 0.004, Math.max(Math.abs(this.l1 - this.l2) + 0.01, A.length())); A.normalize();
    const x = (this.l1 ** 2 - this.l2 ** 2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, this.l1 ** 2 - x * x)); B.copy(this.e).sub(this.s); B.y -= 0.12 * Math.abs(Math.sin(a)); B.addScaledVector(A, -B.dot(A)).normalize(); E.copy(this.s).addScaledVector(A, x).addScaledVector(B, h);
    QA.setFromUnitVectors(C.copy(this.e).sub(this.s).normalize(), A.copy(E).sub(this.s).normalize()); QF.setFromUnitVectors(C.copy(this.w).sub(this.e).normalize(), A.copy(W).sub(E).normalize());
    // The forearm takes half of the hand's twist.
    QT.copy(QF).invert().premultiply(QH); const tw = 2 * Math.atan2(QT.x * A.x + QT.y * A.y + QT.z * A.z, QT.w), t = ((((tw + Math.PI) % 6.2832) + 6.2832) % 6.2832) - Math.PI; QF.premultiply(QT.setFromAxisAngle(A, t * 0.5));
    this.fore.copy(E).sub(W).normalize(); this.b[0]!.quaternion.copy(QA); this.b[1]!.quaternion.copy(QA).invert().multiply(QF); this.b[2]!.quaternion.copy(QF).invert().multiply(QH);
  }
}

/** Formula cars are driven lying down, and so is the seventh car: sitting up, the head would stand through its glass. In a kart you sit up, whatever its wheels look like. */
export const poseOf = (S: { id: string; openWheel: boolean }): "sit" | "lie" => ((S.openWheel && S.id !== "kart") || S.id === "zenith" ? "lie" : "sit");
/** Where the wheel was when the two poses were made (tools/people/poses.py). A car may hold its own a little elsewhere. */
const HELD = { sit: new THREE.Vector3(0, 0.56, -0.47), lie: new THREE.Vector3(0, 0.415, -0.46) };
export function makeDriver(look: Look, pose: "sit" | "lie", level: number): Driver {
  const group = new THREE.Group(), U = lookUniforms(look, ""), centre = new THREE.Vector3(0, 0.5, -0.46), axis = new THREE.Vector3(0, -0.3, 0.95); let body: Body | null = null, arms: Arm[] = [], helmet: THREE.Group | null = null, a = 0, done = 99, eyes = false;
  void Promise.all([makeBody(pose === "sit" ? "seat-sit" : "seat-lie", level ? 3 : 1, U), loadHelmet()]).then(([b, H]) => {
    body = b; const m = b.mesh; m.geometry.computeBoundingSphere(); m.boundingSphere = m.geometry.boundingSphere!.clone(); m.boundingSphere.radius *= 1.15; m.frustumCulled = true; helmet = wearHelmet(b, H, U, level ? 2 : 1); helmet.visible = !eyes; if (!level) arms = [new Arm(b, BONE.armL), new Arm(b, BONE.armR)]; group.add(b.group); done = 99;
  }).catch((e) => { console.warn("Driver model", e); });
  return {
    group, setLook: (l) => dress(U, l, ""), show: (on) => { group.visible = on; },
    steer(x) { a = Math.max(-2.2, Math.min(2.2, x)); if (!body || Math.abs(a - done) < 0.004 || !group.visible) return; done = a; for (const q of arms) q.turn(centre, axis, a, HELD[pose]); const B_ = body.bones, t = Math.max(-1, Math.min(1, a)); B_[BONE.neck]!.quaternion.copy(ID); B_[BONE.neck]!.rotation.set(0, t * 0.05, t * 0.03); B_[BONE.head]!.rotation.set(0, t * 0.10, t * 0.035); },
    reach(w) { centre.set(w.x, w.y, w.z).sub(group.position); axis.set(0, Math.sin(w.w), Math.cos(w.w)); done = 99; },
    inside(on) { eyes = on; U.uInside!.value = on ? 1 : 0; if (helmet) helmet.visible = !on; },
  };
}
