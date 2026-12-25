/** The crews. The league keeps them as light: outlines wait at the box, turn solid when the car stands, and are gone when it leaves. */
import * as THREE from "three";
import { smooth } from "../../sim/math.ts";
import type { CarSpec } from "../../sim/cars.ts";
import type { Look } from "./looks.ts";
import { type Body, dress, loadHelmet, lookUniforms, makeBody, wearHelmet } from "./people.ts";
import { Kit } from "./pits.ts";
import type { Step } from "./stop.ts";

/** One car that is due, being worked on, or just sent off. */
export interface Job { car: number; look: Look; /** Where the car stands or will stand: ground height, heading. */ p: THREE.Vector3; yaw: number; /** Seconds of work done and in all; done < 0 while the car is on its way. */ done: number; total: number; gone: boolean; mine: boolean; /** The part they are changing just now, if it isn't the wheels. */ step: Step | null }
interface Hand { root: THREE.Group; tool: THREE.Object3D; body: Body | null; kind: "wheel" | "jack"; wheel: number; phase: number; /** Where they are on the way to: across, along, which way they look. */ go: THREE.Vector3 }

/** Work on the wheels: 1 on the car, 0 off. */
export const wheelsOn = (done: number, total: number): number => (done < 0 || total <= 0 ? 1 : done < total - 1.3 ? 1 - smooth(0.42, 0.72, done) : smooth(total - 1.3, total - 0.95, done));
/** How high the car hangs, m. */
export const jackUp = (done: number, total: number): number => (done <= 0 || total <= 0 ? 0 : 0.085 * smooth(0.02, 0.24, done) * (1 - smooth(total - 0.26, total - 0.02, done) ** 2));
/** Are the wheel guns running? */
export const gunning = (done: number, total: number): boolean => (done > 0.22 && done < 0.55) || (done > total - 0.98 && done < total - 0.42);

let gunG: THREE.BufferGeometry | null = null, jackG: THREE.BufferGeometry | null = null, tools: THREE.MeshStandardMaterial | null = null;
function gear(): { gun: THREE.BufferGeometry; jack: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } {
  if (!gunG) {
    const k = new Kit(); k.tube(0.047, 0.24, 2, 0, 0, -0.1, "#c9ccd3", 0, 0, 16).tube(0.052, 0.05, 2, 0, 0, 0.03, "#16181d", 0, 0, 16).tube(0.036, 0.1, 2, 0, 0, -0.27, "#6e737d", 0, 0, 14).tube(0.043, 0.09, 2, 0, 0, -0.355, "#2a2c33", 0, 0, 6).tube(0.05, 0.02, 2, 0, 0, -0.2, "#5fe9ff", 0, 1).box(0.036, 0.15, 0.05, 0, -0.09, 0.0, "#101115");
    const hose = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -0.16, 0.01], [0.02, -0.3, 0.12], [0.1, -0.37, 0.4], [0.3, -0.39, 0.75], [0.35, -0.39, 1.2]].map((p) => new THREE.Vector3(...(p as [number, number, number])))), 18, 0.012, 6); k.put(hose, "#d9c21e"); gunG = k.plain();
    const j = new Kit(); j.box(0.36, 0.035, 0.035, 0, 0.8, -0.52, "#c9ccd3").put(new THREE.CylinderGeometry(0.02, 0.02, 0.86, 8).rotateX(0.72).translate(0, 0.475, -0.8), "#c9ccd3").box(0.16, 0.07, 0.62, 0, 0.13, -1.32, "#d9c21e").box(0.34, 0.05, 0.12, 0, 0.19, -1.6, "#2a2c33"); for (const x of [-0.17, 0.17]) j.tube(0.075, 0.05, 0, x, 0.075, -1.08, "#16181d", 0, 0, 14); jackG = j.plain();
    tools = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 });
  }
  return { gun: gunG, jack: jackG!, mat: tools! };
}

class Crew {
  readonly ready: Promise<unknown>; readonly root = new THREE.Group(); car = -1; show = 0; private U = lookUniforms(LOOK, ""); private hands: Hand[] = []; private solid = false;
  private real: boolean;
  constructor(level: number, real: boolean) {
    this.real = real; const G = gear(), H = loadHelmet(), all: Promise<void>[] = [];
    for (let i = 0; i < 5; i++) {
      const kind = i < 4 ? "wheel" : "jack", root = new THREE.Group(), tool = new THREE.Mesh(kind === "wheel" ? G.gun : G.jack, G.mat), h: Hand = { root, tool, body: null, kind, wheel: i, phase: i * 1.7, go: new THREE.Vector3(NaN, 0, 0) }; if (kind === "wheel") { tool.position.set(0.008, 0.425, -0.54); tool.rotation.x = -0.17; } tool.castShadow = true; root.add(tool); this.root.add(root); this.hands.push(h);
      all.push(Promise.all([makeBody(kind === "wheel" ? "crew-kneel" : "crew-brace", level, this.U), H]).then(([b, helmet]) => { h.body = b; b.mesh.frustumCulled = true; wearHelmet(b, helmet, this.U, level === 1 ? 1 : 2); root.add(b.group); }).catch((e) => { console.warn("Crew model", e); }));
    }
    this.ready = Promise.all(all); this.root.visible = false;
  }
  take(j: Job): void { this.car = j.car; for (const h of this.hands) h.go.x = NaN; dress(this.U, j.look, ""); this.show = 0; }
  update(j: Job | null, S: CarSpec, dt: number, time: number): void {
    const want = !j || (j.gone && !this.real) ? 0 : j.done < 0 && !this.real ? 0.86 : 2; if (this.real && j) { this.show = 2; this.solid = true; } if (j && j.done >= 0 && !this.solid) { this.solid = true; this.show = Math.min(this.show, 0.9); } if (!j || j.done < 0) this.solid = false;
    this.show += Math.max(-dt * 5.5, Math.min(dt * (want > 1 ? 4.6 : 1.6), want - this.show)); this.U.uShow!.value = this.show; this.U.uClock!.value = time; this.root.visible = this.show > 0.02; if (!this.root.visible) { if (!j) this.car = -1; return; } if (!j) return;
    this.root.position.copy(j.p); this.root.rotation.y = j.yaw; const on = gunning(j.done, j.total), off = wheelsOn(j.done, j.total) < 0.5 && j.done > 0;
    for (const h of this.hands) {
      h.tool.visible = this.show > 1.35; const buzz = on ? Math.sin(time * 91 + h.phase) * 0.0035 : 0, sway = Math.sin(time * 1.9 + h.phase) * 0.006;
      if (h.kind === "jack") { const up = jackUp(j.done, j.total) / 0.085; h.root.position.set(0, 0, -(S.hz + 1.42)); h.root.rotation.set(0, Math.PI, 0); h.tool.rotation.x = -0.03 * up; h.root.position.y = -0.012 * up; continue; }
      const front = h.wheel < 2, side = h.wheel & 1 ? 1 : -1, face = (front ? S.tf : S.tr) + (front ? S.wf : S.wr) / 2; const back = off ? 0.2 : 0; h.root.userData.back = ((h.root.userData.back as number | undefined) ?? 0) + (back - ((h.root.userData.back as number | undefined) ?? 0)) * Math.min(1, dt * 9);
      // Two of them go where the part is. Whoever is closest takes the way.
      let x = side * (face + 0.9 + (h.root.userData.back as number)), z = front ? -S.a : S.b, yaw = (side * Math.PI) / 2 + (off ? side * 0.05 : 0); const s = j.step; if (s && s.wheel < 0) { const [cx, , cz] = s.at, end = Math.abs(cz) > 0.8; if (end ? front === cz < 0 : side === Math.sign(cx)) { if (end) { x = side * Math.min(0.85, S.hx * 0.72); z = Math.sign(cz) * (S.hz + 0.92); yaw = cz < 0 ? Math.PI - side * 0.25 : side * 0.25; } else { x = side * (S.hx + 0.86); z = front ? -0.62 : 0.62; } } }
      const g = h.go; if (Number.isNaN(g.x)) g.set(x, z, yaw); const k = Math.min(1, dt * 7), turn = Math.atan2(Math.sin(yaw - g.z), Math.cos(yaw - g.z)); g.x += (x - g.x) * k; g.y += (z - g.y) * k; g.z += turn * k; const walk = Math.min(1, Math.hypot(x - g.x, z - g.y) * 2), hum = s && !walk ? Math.sin(time * 83 + h.phase) * 0.003 : buzz;
      h.root.position.set(g.x, Math.abs(Math.sin(time * 9 + h.phase)) * 0.05 * walk, g.y); h.root.rotation.set(hum, g.z + sway, hum * 0.6);
    }
  }
}
const LOOK: Look = { a: "#101219", b: "#75e8f1", c: "#fcf551", pattern: 1, num: 1, helmet: "#75e8f1", helmet2: "#101219", finish: 0 };

/** A few crews for the cars that matter most: the player's first, then whoever is closest. */
export class Crews {
  readonly root = new THREE.Group(); private list: Crew[] = []; private n: number; private level: number; private real: boolean;
  constructor(n: number, level: number, real = false) { this.n = n; this.level = level; this.real = real; }
  /** Calls the people together. Better before the race than when the first car turns in. */
  gather(): Promise<unknown> { if (!this.list.length) for (let i = 0; i < this.n; i++) { const c = new Crew(this.level, this.real); this.list.push(c); this.root.add(c.root); } return Promise.all(this.list.map((c) => c.ready)); }
  update(jobs: Job[], S: CarSpec, eye: THREE.Vector3, dt: number, time: number): void {
    if (jobs.length && !this.list.length) void this.gather();
    jobs.sort((a, b) => Number(b.mine) - Number(a.mine) || a.p.distanceToSquared(eye) - b.p.distanceToSquared(eye)); const want = jobs.filter((j) => j.mine || j.p.distanceToSquared(eye) < 130 * 130).slice(0, this.n);
    for (const c of this.list) { const j = want.find((q) => q.car === c.car) ?? null; c.update(j, S, dt, time); }
    for (const j of want) if (!j.gone && !this.list.some((c) => c.car === j.car)) { const c = this.list.find((q) => q.car < 0); if (c) c.take(j); }
  }
  dispose(): void { this.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && m !== tools) m.dispose(); (o as THREE.SkinnedMesh).skeleton?.dispose(); }); }
}
