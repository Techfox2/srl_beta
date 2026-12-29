/** Two people who talk while there is racing: the commentator at his desk, and Gus at the pit wall. Each has a small set of their own, seen on a television or in a window beside the race. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { rng } from "../../sim/math.ts";
import { win } from "../device.ts";
import { engine } from "../engine.ts";
import { lean } from "../path.ts";
import { clearOut } from "./bits.ts";
import { Actor } from "./cast.ts";
import { caught } from "./env.ts";
import { LeanFilm } from "./film.ts";
import { dull } from "./lean.ts";
import { type Film, Post } from "./post.ts";

const std = (color: THREE.ColorRepresentation, roughness = 0.6, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, ...o });
const art = (w: number, h: number, f: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture => { const c = document.createElement("canvas"); c.width = w; c.height = h; f(c.getContext("2d")!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
/** The sign of the Pro Racing League: three letters leaning into the wind and a chequered edge. */
export function crest(c: CanvasRenderingContext2D, x: number, y: number, h: number, ink = "#f4f1ea", red = "#c8261c"): void {
  c.save(); c.translate(x, y); c.transform(1, 0, -0.2, 1, 0, 0); c.font = `900 ${h}px 'Archivo Variable', sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; const w = c.measureText("PRL").width; c.fillStyle = red; c.fillRect(-w / 2 - h * 0.18, -h * 0.55, w + h * 0.36, h * 1.08); c.fillStyle = ink; c.fillText("PRL", 0, h * 0.04); const q = h * 0.09; for (let i = 0; i * q < w + h * 0.36; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? "#101216" : ink; c.fillRect(-w / 2 - h * 0.18 + i * q, h * 0.53 + j * q, Math.min(q, w + h * 0.36 - i * q), q); } c.restore();
}

export class Booth {
  readonly scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(26, 1, 0.05, 40); readonly actor: Actor; private t = 0; private env: THREE.Texture | null = null; private readonly eye = new THREE.Vector3(); private readonly at = new THREE.Vector3(); exposure = 1.25;
  readonly who: "voice" | "gus";
  constructor(who: "voice" | "gus") {
    this.who = who; const s = this.scene, r = rng(who === "gus" ? 5 : 9); this.actor = new Actor(who); s.add(this.actor.group); const into = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, g: THREE.Object3D = s): THREE.Mesh => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; g.add(q); return q; }, box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, rad = 0.008): THREE.Mesh => into(new RoundedBoxGeometry(w, h, d, 2, Math.min(rad, w / 2.1, h / 2.1, d / 2.1)), m, x, y, z);
    if (who === "voice") {
      // A desk, a microphone, sheets with numbers on them, and behind him the sign of the league between two walls of light.
      s.background = new THREE.Color(0x0a0f1a); const back = into(new THREE.PlaneGeometry(6, 3.4), new THREE.MeshBasicMaterial({ map: art(1536, 870, (c) => { const g = c.createLinearGradient(0, 0, 1536, 870); g.addColorStop(0, "#0b1a33"); g.addColorStop(0.5, "#173a66"); g.addColorStop(1, "#0a1428"); c.fillStyle = g; c.fillRect(0, 0, 1536, 870); c.save(); c.transform(1, 0, -0.25, 1, 130, 0); for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(${i % 5 ? "120,180,255" : "255,90,70"},${0.03 + r() * 0.1})`; c.fillRect(r() * 1536, 0, 8 + r() * 90, 870); } c.restore(); crest(c, 1010, 330, 120); c.fillStyle = "rgba(255,255,255,.75)"; c.font = "700 27px 'Archivo Variable', sans-serif"; c.textAlign = "center"; c.fillText("PRO RACING LEAGUE", 1000, 436); }) }), 0, 1.45, 2.1); back.rotation.y = Math.PI; back.castShadow = false; (back.material as THREE.MeshBasicMaterial).color.setScalar(0.62);
      const top = std(0x20242c, 0.25, { metalness: 0.3 }), wood = std(0x7a1c16, 0.35); box(2.4, 0.045, 0.72, 0, 0.735, -0.52, top, 0.012); box(2.3, 0.66, 0.04, 0, 0.38, -0.8, wood); const paper = std(0xf0ede4, 0.9, { map: art(256, 360, (c) => { c.fillStyle = "#f3f0e8"; c.fillRect(0, 0, 256, 360); c.fillStyle = "#3a3d44"; for (let i = 0; i < 26; i++) for (let k = 0; k < 5; k++) c.fillRect(18 + k * 46, 24 + i * 12.5, 14 + r() * 24, 4); }) }); for (const [x, z, a] of [[0.32, -0.52, 0.2], [0.42, -0.55, -0.1], [-0.42, -0.5, 0.35]] as const) { const q = into(new THREE.PlaneGeometry(0.21, 0.297).rotateX(-Math.PI / 2), paper, x, 0.7605 + Math.abs(a) * 0.003, z); q.rotation.y = a + Math.PI; }
      const mic = new THREE.Group(); mic.position.set(-0.2, 0.758, -0.6); s.add(mic); into(new THREE.CylinderGeometry(0.055, 0.06, 0.02, 28), std(0x121316, 0.4), 0, 0.01, 0, mic); const neck = new THREE.CatmullRomCurve3([[0, 0.02, 0], [0, 0.16, 0.0], [0.03, 0.27, 0.05], [0.07, 0.32, 0.12]].map((p) => new THREE.Vector3(...(p as [number, number, number])))); into(new THREE.TubeGeometry(neck, 24, 0.006, 10), std(0x26282d, 0.35, { metalness: 0.7 }), 0, 0, 0, mic); const foam = into(new THREE.SphereGeometry(0.028, 20, 14).scale(1, 1, 1.5), std(0xc8261c, 1), 0.08, 0.33, 0.145, mic); foam.lookAt(0, 1.2, 0);
      const key = new THREE.SpotLight(0xfff0dc, 46, 9, 0.5, 0.6, 1.7); key.position.set(-1.5, 2.5, -2.3); key.target.position.set(0, 1.1, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01; key.shadow.radius = 4; key.shadow.camera.near = 1; const fill = new THREE.PointLight(0xa8c8ff, 7, 8, 1.7); fill.position.set(1.9, 1.7, -1.8); const rim = new THREE.PointLight(0x6fa8ff, 10, 7, 1.7); rim.position.set(1.0, 2.2, 1.4); s.add(key, key.target, fill, rim, new THREE.HemisphereLight(0x9ab4e0, 0x30262a, 0.5)); this.actor.key.set(-0.5, 0.5, -0.75).normalize(); this.eye.set(0.10, 1.24, -2.05); this.at.set(0.20, 1.14, 0); this.cam.fov = 25;
    } else {
      // Out of focus behind him: a garage with its lamps on, a stack of tyres, the wall of the pits, red and white. In front, two screens throw their light on him.
      s.background = new THREE.Color(0x1a1d22); const back = into(new THREE.PlaneGeometry(7.4, 4), new THREE.MeshBasicMaterial({ map: art(1024, 554, (c) => {
        const d = document.createElement("canvas"); d.width = 256; d.height = 138; const q = d.getContext("2d")!; q.fillStyle = "#2b3038"; q.fillRect(0, 0, 256, 138); q.fillStyle = "#d8dce2"; q.fillRect(0, 0, 256, 26); q.fillStyle = "#b3241b"; q.fillRect(0, 26, 256, 7); for (let i = 0; i < 4; i++) { q.fillStyle = "#14171c"; q.fillRect(8 + i * 64, 38, 54, 74); q.fillStyle = "#f3f6ff"; q.fillRect(14 + i * 64, 42, 42, 4); q.fillStyle = i % 2 ? "#a9201a" : "#3b4656"; q.fillRect(12 + i * 64, 84, 46, 28); for (let k = 0; k < 3; k++) { q.fillStyle = "#08090b"; q.beginPath(); q.arc(20 + i * 64 + k * 14, 100, 8, 0, 7); q.fill(); q.fillStyle = "#d9b52a"; q.beginPath(); q.arc(20 + i * 64 + k * 14, 100, 3, 0, 7); q.fill(); } } q.fillStyle = "#7d8188"; q.fillRect(0, 112, 256, 26); for (let i = 0; i < 9; i++) { q.fillStyle = ["#c8261c", "#e8e6df", "#22262e", "#dcb51f"][i % 4]!; const x = 10 + r() * 236; q.fillRect(x, 74 + r() * 8, 7, 34); q.fillStyle = "#c79a78"; q.beginPath(); q.arc(x + 3.5, 72, 4, 0, 7); q.fill(); }
        /* Blurred by hand, a few times over: not every browser blurs on a canvas. */ c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high"; const e = document.createElement("canvas"); e.width = 64; e.height = 35; const m = e.getContext("2d")!; m.imageSmoothingQuality = "high"; m.drawImage(d, 0, 0, 64, 35); c.drawImage(e, 0, 0, 1024, 554); c.globalAlpha = 0.25; for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; c.drawImage(d, Math.cos(a) * 22 - 4, Math.sin(a) * 22 - 4, 1032, 562); } }) }), 0, 1.5, 3.4); back.rotation.y = Math.PI; back.castShadow = false; (back.material as THREE.MeshBasicMaterial).color.setScalar(1.7);
      const steel = std(0x30343b, 0.4, { metalness: 0.6 }), glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.9, 1.1) }); box(0.05, 1.9, 0.05, 0.92, 0.95, 0.35, steel); box(0.05, 0.05, 1.5, 0.92, 1.88, 0.0, steel); box(0.56, 0.35, 0.03, 0.78, 1.42, -0.12, steel).rotation.y = -0.9; const sc = into(new THREE.PlaneGeometry(0.5, 0.29), glow, 0.765, 1.42, -0.125); sc.rotation.y = -0.9 + Math.PI; sc.castShadow = false;
      const sun = new THREE.SpotLight(0xfff2dd, 150, 12, 0.5, 0.7, 1.7); sun.position.set(-2.0, 3.6, -2.6); sun.target.position.set(0, 1.4, 0); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.01; sun.shadow.radius = 3; sun.shadow.camera.near = 1; const cool = new THREE.PointLight(0x9fd4ff, 3.4, 5, 1.8); cool.position.set(1.0, 1.5, -0.9); const rim = new THREE.PointLight(0xffe0b0, 8, 6, 1.8); rim.position.set(0.9, 2.2, 1.6); s.add(sun, sun.target, cool, rim, new THREE.HemisphereLight(0xbfd2ee, 0x5a5048, 0.95)); this.actor.key.set(-0.5, 0.6, -0.7).normalize(); this.eye.set(-0.06, 1.62, -1.75); this.at.set(0.0, 1.53, 0); this.cam.fov = 25;
    }
    this.env = s.environment = caught(engine.renderer, s, 30); s.environmentIntensity = 0.5; if (lean) dull(s, 0.4);
  }
  /** Somebody carries the camera: it breathes a little. */
  private pose(dt: number, aspect: number): void { this.t += dt; const c = this.cam, t = this.t, k = this.who === "gus" ? 1 : 0.25; c.aspect = aspect; c.position.copy(this.eye); c.position.x += Math.sin(t * 0.7) * 0.012 * k; c.position.y += Math.sin(t * 1.1 + 1) * 0.008 * k; c.lookAt(this.at.x + Math.sin(t * 0.5) * 0.006 * k, this.at.y + Math.sin(t * 0.83) * 0.005 * k, this.at.z); c.updateProjectionMatrix(); c.updateMatrixWorld(); this.actor.update(dt, c.position); }
  /** Draws the set with this film: into the whole window, or into a part of it. */
  draw(film: Film, dt: number, w: number, h: number, scale: number, view?: { x: number; y: number; w: number; h: number }): void { this.pose(dt, w / h); if (lean) engine.renderer.shadowMap.needsUpdate = true; film.state.exposure = this.exposure; film.size(w * scale, h * scale); film.render(this.scene, this.cam, this.t, dt, view); }
  dispose(): void { this.actor.dispose(); clearOut(this.scene); this.env?.dispose(); }
}
/** One more film beside the big one, for a picture in the picture. */
export const newFilm = (samples = 4): Film => (lean ? new LeanFilm(engine.renderer, samples) : new Post(engine.renderer, samples));

/** A window in the corner with somebody talking in it. It is drawn after the race, over it. */
export class Inset {
  readonly booth: Booth; private readonly film = newFilm(); private k = 0; private want = 0; readonly frame_: HTMLElement;
  constructor(booth: Booth, frame: HTMLElement) { this.booth = booth; this.frame_ = frame; Object.assign(this.film.state, { bloom: 0.4, grain: 0.35, vignette: 0.5, blur: 0 }); }
  show(on: boolean): void { this.want = on ? 1 : 0; this.frame_.classList.toggle("on", on); }
  get shown(): boolean { return this.k > 0.01; }
  /** Call it right after the picture it lies on. */
  draw(dt: number): void {
    this.k += (this.want - this.k) * Math.min(1, dt * 9); if (!this.want && this.k < 0.02) { this.k = 0; return; } if (this.want && this.k > 0.985) this.k = 1; const b = this.frame_.getBoundingClientRect(); if (b.width < 4) return; const h = b.height * Math.max(0.02, this.k);
    this.film.state.fade = 1 - this.k; this.booth.draw(this.film, dt, b.width, b.height, engine.scale, { x: b.left, y: win.h - b.bottom + (b.height - h) / 2, w: b.width, h });
  }
  dispose(): void { this.film.dispose(); this.booth.dispose(); this.frame_.remove(); }
}
