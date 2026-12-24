/** A small set with its own light and camera, for the things that happen away from the desk. */
import { win } from "../device.ts";
import * as THREE from "three";
import { lerp, smooth } from "../../sim/math.ts";
import { engine } from "../engine.ts";
import type { V3 } from "./bits.ts";

export interface Shot { p: V3; l: V3; fov: number; /** So many metres have to fit across the picture at the point looked at, however narrow the screen is. */ wide?: number }
const V = new THREE.Vector3(), RAY = new THREE.Raycaster();
export abstract class Stage {
  readonly scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(40, 1, 0.02, 60); mouse = new THREE.Vector2(); protected t = 0; protected exposure = 1.6; protected sway = 1; private env: THREE.WebGLRenderTarget | null = null;
  private a: Shot; private b: Shot; private k = 1; private dur = 1; private look = new THREE.Vector3();
  constructor(first: Shot) { this.a = this.b = first; this.look.set(...first.l); }
  /** Call it once everything stands: the light in the room is caught for reflections. */
  protected ready(strength = 0.5): void { const pm = new THREE.PMREMGenerator(engine.renderer); this.env = pm.fromScene(this.scene, 0.02, 0.05, 30); pm.dispose(); this.scene.environment = this.env.texture; this.scene.environmentIntensity = strength; }
  /** Moves the camera. */
  to(s: Shot, sec = 0.8): void { const c = this.cam.position; this.a = { p: [c.x, c.y, c.z], l: [this.look.x, this.look.y, this.look.z], fov: this.fov, wide: this.wide }; this.b = s; this.k = sec > 0 ? 0 : 1; this.dur = Math.max(0.01, sec); }
  private fov = 40; private wide = 0;
  protected abstract step(dt: number): void;
  frame(dt: number): void {
    this.t += dt; this.k = Math.min(1, this.k + dt / this.dur); this.step(dt); const k = smooth(0, 1, this.k), c = this.cam, asp = win.w / win.h, mix = (a: V3, b: V3, i: 0 | 1 | 2): number => lerp(a[i], b[i], k); this.fov = lerp(this.a.fov, this.b.fov, k); c.aspect = asp; this.wide = lerp(this.a.wide ?? 0, this.b.wide ?? 0, k); c.position.set(mix(this.a.p, this.b.p, 0), mix(this.a.p, this.b.p, 1) + Math.sin(this.t * 1.4) * 0.003 * this.sway, mix(this.a.p, this.b.p, 2)); this.look.set(mix(this.a.l, this.b.l, 0), mix(this.a.l, this.b.l, 1), mix(this.a.l, this.b.l, 2)); { /* A narrow screen gets a wider lens first, then a few steps back. */ const far = V.copy(c.position).sub(this.look), half = Math.tan((this.fov * Math.PI) / 360), more = Math.max(1, this.wide / (2 * far.length() * half * asp)), lens = Math.min(1.38, more); c.fov = (Math.atan(half * lens) * 360) / Math.PI; if (more > lens) c.position.copy(this.look).addScaledVector(far, more / lens); } V.copy(this.look); V.x += this.mouse.x * 0.05 * this.sway; V.y -= this.mouse.y * 0.035 * this.sway; c.lookAt(V); c.updateProjectionMatrix(); c.updateMatrixWorld();
    const p = engine.post.state; p.exposure = this.exposure; p.speed = 0; engine.eye.copy(c.position); engine.post.size(win.w * engine.scale, win.h * engine.scale); engine.post.render(this.scene, c, this.t, dt);
  }
  /** Where a point is in the window, 0..1, or null when it is behind the camera. */
  spot(p: THREE.Vector3): [number, number] | null { V.copy(p).project(this.cam); return V.z > 1 ? null : [(V.x + 1) / 2, (1 - V.y) / 2]; }
  /** What lies under a place in the window. */
  hit(x: number, y: number, among: THREE.Object3D[]): THREE.Intersection | null { RAY.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), this.cam); return RAY.intersectObjects(among, true)[0] ?? null; }
  /** Moonlight through something with a frame, for sets that are indoors at night. */
  protected moon(from: V3, to: V3, strength: number, size = 2): void { const m = new THREE.DirectionalLight(0x8ea8ff, strength); m.position.set(...from); m.target.position.set(...to); m.castShadow = true; m.shadow.mapSize.set(1024, 1024); Object.assign(m.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.3, far: 12 }); m.shadow.bias = -0.0008; m.shadow.normalBias = 0.006; this.scene.add(m, m.target); }
  dispose(): void { this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) { m.geometry.dispose(); for (const q of Array.isArray(m.material) ? m.material : [m.material]) { (q as THREE.MeshStandardMaterial)?.map?.dispose(); q?.dispose(); } } }); this.env?.dispose(); }
}
