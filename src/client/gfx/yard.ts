/** Who and what stands around at the kart track: the man who runs it, a friend who waits their turn, and the karts nobody has hired today. */
import { win } from "../device.ts";
import * as THREE from "three";
import { KART } from "../../sim/cars.ts";
import { at, sample, type Track } from "../../sim/track.ts";
import { Fleet, newPose, type Pose } from "./fleet.ts";
import { PARKED } from "./kartpark.ts";
import { late } from "./late.ts";
import type { Look } from "./looks.ts";
import { Person } from "./people.ts";

/** Kit that gets lent out: the overall, the white helmet, a number that belongs to the kart. */
export const rental = (num: number, a = "#1f4f9e", c = "#c8a02a"): Look => ({ a, b: "#e9e3d4", c, pattern: 0, num, helmet: "#f1efe9", helmet2: "#22252c", finish: 0, design: 0, visor: 0, plain: true });
const P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, V = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

export class Yard {
  readonly root = new THREE.Group(); readonly arno: Person; readonly mika: Person; private fleet: Fleet; private poses: Pose[] = []; private track: Track; private t = 0; /** Somebody stands here, and they look at them and not at the kart. */ eye: THREE.Vector3 | null = null;
  constructor(track: Track, sun: THREE.Vector3, shadows: boolean, lod: number) {
    this.track = track; const colours = ["#b8231a", "#e0b414", "#2f7a46", "#1f4f9e", "#c8541a"]; this.fleet = new Fleet("kart", PARKED.map((_, i) => rental([3, 12, 5, 9, 14][i]!, colours[i]!)), shadows, lod, true); this.root.add(this.fleet.root);
    PARKED.forEach(([s, d, turn], i) => { const p = newPose(), rest = (f: number) => 9.81 / (2 * Math.PI * f) ** 2; this.ground(s, d, p.p); p.p.y = track.py[0]! + 0.04 + KART.cg; p.q.setFromAxisAngle(UP, Math.atan2(-P.tx, -P.tz) - turn); p.comp = [rest(KART.freqF), rest(KART.freqF), rest(KART.freqR), rest(KART.freqR)]; p.steer = [0.5, -0.3, 0.1, -0.7, 0.4][i]!; this.poses.push(p); this.fleet.views[i]!.U.uReveal!.value = 2; });
    this.arno = new Person({ ...rental(1, "#33402f", "#c8541a"), helmet: "#c8541a" }, ""); this.mika = new Person(rental(4), ""); for (const p of [this.arno, this.mika]) { p.key.copy(sun).normalize(); p.U.uKeyI!.value = 0.5; p.talks = true; this.root.add(p.group); }
    void late(this.arno.set({ face: 8, hair: 15, skin: "#d9a07c", tint: "#8d8a84", eyes: 5, build: 2 })); void late(this.mika.set({ face: 5, hair: 4, skin: "#b98660", tint: "#2b1a12", eyes: 2, build: 0 })); this.arno.mood = 0.25; this.mika.mood = 0.9;
    this.stand(this.arno, 9, track.hw[0]! + 6.1); this.stand(this.mika, 11.2, track.hw[0]! + 6.3);
  }
  private ground(s: number, d: number, o: THREE.Vector3): THREE.Vector3 { at(this.track, s, d, P); return o.set(P.x, P.y, P.z); }
  /** Puts somebody somewhere, turned towards a point of the road. */
  stand(who: Person, s: number, d: number, to: [number, number] = [2, 0]): void { this.ground(s, d, who.group.position); this.ground(to[0], to[1], V); V.sub(who.group.position); who.group.rotation.set(0, Math.atan2(-V.x, -V.z), 0); }
  /** Both of them watch what you do. */
  step(dt: number, me: THREE.Vector3): void { this.t += dt; if (this.eye) V.copy((me = this.eye)); else V.copy(me).y += 0.6; for (const p of [this.arno, this.mika]) { const d = p.group.position.distanceTo(me); p.group.visible = true; if (d > 2.5) { const a = Math.atan2(-(me.x - p.group.position.x), -(me.z - p.group.position.z)); Q.setFromAxisAngle(UP, a); p.group.quaternion.slerp(Q, 1 - Math.exp(-dt * 1.6)); } p.update(dt, V); } this.poses.forEach((p, i) => this.fleet.update(i, p, this.t)); this.fleet.flush(); }
  dispose(): void { this.arno.dispose(); this.mika.dispose(); this.fleet.dispose(); this.root.removeFromParent(); }
}

/** A camera that walks slowly round a spot. `side` moves the subject out of the middle, -1..1. */
export class Walk {
  readonly cam = new THREE.PerspectiveCamera(34, 1, 0.05, 4200); private a: number; private o: { at: THREE.Vector3; r: number; h: number; from: number; turn: number; look: number; side: number }; private t = 0;
  constructor(o: Walk["o"]) { this.o = o; this.a = o.from; this.update(0); }
  update(dt: number): void {
    this.t += dt; const o = this.o, W = win.w, H = win.h, tall = H > W, a = this.a + o.turn * this.t, r = o.r * (tall ? 1.55 : 1); this.cam.position.set(o.at.x + Math.sin(a) * r, o.at.y + o.h + Math.sin(this.t * 0.7) * 0.012, o.at.z + Math.cos(a) * r); this.cam.lookAt(o.at.x, o.at.y + o.look, o.at.z); if (o.side) this.cam.setViewOffset(W, H, tall ? 0 : -W * o.side * 0.24, tall ? H * Math.abs(o.side) * 0.2 : 0, W, H); else this.cam.clearViewOffset();
  }
}
/** The same camera in front of somebody who talks to you. */
export function facing(who: Person, side = 0, near = 1.5): Walk { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(who.group.quaternion); return new Walk({ at: who.group.position.clone(), r: near, h: 1.6, from: Math.atan2(f.x, f.z) + 0.32, turn: -0.012, look: 1.53, side }); }
/** Direction the kart track's straight runs in, as an angle for the camera. */
export const along = (t: Track): number => Math.atan2(-t.tx[0]!, -t.tz[0]!); void sample;
