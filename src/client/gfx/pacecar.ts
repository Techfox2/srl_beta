/**
 * The safety car as you see it, and the gate where the race starts again. Where the league runs, light draws the car
 * onto the road and takes it away again; out in the world it is simply there, already rolling.
 */
import * as THREE from "three";
import { mod } from "../../sim/math.ts";
import { GREEN, HOME } from "../../sim/pace.ts";
import type { Race } from "../../sim/race.ts";
import { at, type Track } from "../../sim/track.ts";
import { carLoaded, loadCar } from "./carfile.ts";
import { Fleet, newPose } from "./fleet.ts";
import type { Fx } from "./fx.ts";
import type { Lamps } from "./lamps.ts";
import { adCell, SAFETY_CELL, type Look } from "./looks.ts";

/** Yellow with a black tail in the league, white with an orange one out in the world. */
const PAINT = (real: boolean): Look => ({ a: real ? "#eceae4" : "#fcf551", b: real ? "#f0561d" : "#101219", c: "#101219", pattern: 3, num: 0, helmet: "#101219", helmet2: real ? "#f0561d" : "#fcf551", finish: 0, design: 1, visor: 0, ads: [SAFETY_CELL, adCell("SRL"), SAFETY_CELL] });
const glowMap = (): THREE.Texture => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d")!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.18, "rgba(255,255,255,.5)"); g.addColorStop(0.5, "rgba(255,255,255,.12)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };

export class PaceCar {
  readonly root = new THREE.Group(); private fleet: Fleet | null = null; private pose = newPose(); private reveal = 0; private gone = false; private readonly real: boolean; private readonly slot: number; private beams: THREE.Sprite[] = []; private readonly map = glowMap(); private readonly gate: Gate;
  /** `slot` is the place of its shadow among the others. */
  constructor(t: Track, real: boolean, shadows: boolean, lod: number, slot: number) {
    this.real = real; this.slot = slot; this.gate = new Gate(t, this.map); this.root.add(this.gate.root);
    if (carLoaded("safety")) this.build(shadows, lod); else void loadCar("safety").then(() => { if (!this.gone) this.build(shadows, lod); }).catch((e) => console.error("safety car", e));
  }
  private build(shadows: boolean, lod: number): void {
    const f = (this.fleet = new Fleet("safety", [PAINT(this.real)], shadows, lod)); f.root.visible = false; f.views[0]!.U.uBeacon!.value = 1; this.root.add(f.root); for (const x of [-0.31, 0.31]) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.map, color: 0xff8a1c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); s.position.set(x, 1.29 - f.shape.spec.cg, 0.42); s.scale.setScalar(1.5); f.views[0]!.group.add(s); this.beams.push(s); }
  }
  get shown(): boolean { return this.reveal > 0.05; }
  hide(): void { this.reveal = 0; if (this.fleet) this.fleet.root.visible = false; this.gate.root.visible = false; }
  /** `lead` is how far the picture runs ahead of the race, s. */
  update(r: Race, lead: number, dt: number, time: number, dark: number, fx: Fx, lamps: Lamps | null): void {
    const p = r.pace, f = this.fleet, c = r.safety; this.gate.update(p.phase === HOME ? p.gate : -1, dt, time); if (!f || !c) return;
    // Light needs a moment to draw it. On its way home it goes as it came, or simply out of sight.
    if (p.phase === GREEN) this.reveal = this.real ? 0 : Math.max(0, this.reveal - dt * 1.1); else if (p.phase === HOME && p.t > (this.real ? 17 : 3)) this.reveal = Math.max(0, this.reveal - dt * (this.real ? 9 : 0.95)); else if (p.phase !== HOME || this.reveal > 0) this.reveal = Math.min(2, this.real ? 2 : this.reveal + dt * 0.85);
    const v = f.views[0]!; v.U.uReveal!.value = this.reveal; f.root.visible = this.shown; if (!this.shown) { fx.shadow(this.slot, M, 0.1, 0.1, this.pose.floor, false); return; } const S = f.shape.spec, o = this.pose, k = p.phase === GREEN ? 0 : 1;
    o.p.set(c.p.x + c.v.x * lead * k, c.p.y + c.v.y * lead * k, c.p.z + c.v.z * lead * k); o.q.set(c.q.x, c.q.y, c.q.z, c.q.w); o.steer += (c.steer - o.steer) * Math.min(1, dt * 6); o.brake = this.slowing(p.v, dt); for (let w = 0; w < 4; w++) { o.om[w] = p.v / (w < 2 ? S.rf : S.rr); o.spin[w] = (o.spin[w]! + o.om[w]! * dt) % 6.28318; o.comp[w] = 9.81 / (2 * Math.PI * (w < 2 ? S.freqF : S.freqR)) ** 2; }
    v.U.uBeacon!.value = p.phase === HOME ? 0 : 1; if (lamps) f.lamps(0, (a, b) => lamps.near(p.s, a, b), lamps.colour, false); f.update(0, o, time); f.flush(); fx.shadow(this.slot, M.compose(o.p, o.q, ONE), S.hx, S.hz, o.floor, this.reveal > 1.4, S.boxZ);
    this.beams.forEach((s, i) => { const u = (time * 1.3 + (i ? 0 : 0.5)) % 1, on = u < 0.48 && (u * 4.1) % 1 > 0.24 && p.phase !== HOME && this.reveal > 1.3; (s.material as THREE.SpriteMaterial).opacity = on ? 0.35 + 0.65 * dark : 0; });
  }
  private last = 0; private br = 0;
  private slowing(v: number, dt: number): number { if (dt > 0) { const a = (v - this.last) / dt; this.last = v; this.br += ((a < -1.2 ? 1 : 0) - this.br) * Math.min(1, dt * 9); } return this.br > 0.5 ? 1 : 0; }
  dispose(): void { this.gone = true; this.fleet?.dispose(); this.gate.dispose(); for (const s of this.beams) s.material.dispose(); this.map.dispose(); }
}

/** Two boards of light at the edge of the road and a line between them: amber while everybody waits, green for a moment when it is on. */
class Gate {
  readonly root = new THREE.Group(); private t: Track; private at = -1; private left = 0; private mat: THREE.MeshBasicMaterial; private glow: THREE.SpriteMaterial; private line: THREE.Mesh; private boards: THREE.Mesh[] = []; private halos: THREE.Sprite[] = []; private geo = new THREE.PlaneGeometry(1, 1);
  constructor(t: Track, map: THREE.Texture) {
    this.t = t; this.root.visible = false; this.mat = new THREE.MeshBasicMaterial({ color: 0xffa51f, side: THREE.DoubleSide, fog: false }); this.glow = new THREE.SpriteMaterial({ map, color: 0xffa51f, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8, fog: false }); this.line = new THREE.Mesh(this.geo, this.mat); this.root.add(this.line);
    const back = new THREE.MeshStandardMaterial({ color: 0x0c0d11, roughness: 0.6 }); for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 0.1), back), f = new THREE.Mesh(this.geo, this.mat), h = new THREE.Sprite(this.glow); f.scale.set(1.3, 1.9, 1); f.position.z = 0.056; h.scale.set(5, 6, 1); h.position.z = 0.4; b.add(f, h); this.boards.push(b); this.halos.push(h); this.root.add(b); }
  }
  update(gate: number, dt: number, time: number): void {
    if (gate >= 0 && gate !== this.at) this.stand(gate); if (gate >= 0) this.left = 4.5; else if (this.left > 0) this.left -= dt; this.root.visible = this.left > 0; if (!this.root.visible) { this.at = -1; return; }
    const go = gate < 0, on = go || (time * 1.6) % 1 < 0.6; this.mat.color.setHex(go ? 0x2dff86 : 0xffa51f).multiplyScalar(on ? 2.4 : 0.25); this.glow.color.setHex(go ? 0x2dff86 : 0xff9a1f); this.glow.opacity = on ? 0.55 : 0.05;
  }
  private stand(s: number): void {
    this.at = s; const t = this.t, i = Math.floor(mod(s, t.length) / t.ds) % t.n, hw = t.hw[i]!, A = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, B = { ...A }; at(t, s, -hw, A); at(t, s, hw, B); const yaw = Math.atan2(-A.tx, -A.tz);
    this.line.position.set((A.x + B.x) / 2, (A.y + B.y) / 2 + 0.035, (A.z + B.z) / 2); this.line.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)); this.line.rotation.set(-Math.PI / 2, 0, 0); this.line.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(A.y - B.y, 2 * hw))); this.line.scale.set(hw * 2, 0.32, 1);
    this.boards.forEach((b, k) => { const side = k ? 1 : -1, wall = (k ? t.wallR : t.wallL)[i]!, d = Math.min(wall + 0.7, hw + 5.5), P = at(t, s, side * d, { ...A }); b.position.set(P.x, P.y + 2.1, P.z); b.rotation.set(0, yaw + side * 0.22, 0); });
  }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); this.glow.dispose(); for (const b of this.boards) { b.geometry.dispose(); (b.material as THREE.Material).dispose(); } }
}
const M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
