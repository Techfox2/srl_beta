/** What the mirrors show: the road behind, drawn small, one mirror per frame. The three pictures share one texture. */
import * as THREE from "three";

export type Side = "left" | "mid" | "right";
interface View { side: Side; cam: THREE.PerspectiveCamera; p: THREE.Vector3; turn: THREE.Quaternion; /** Where its glass is in the car's own space, and how far it reaches on the screen. */ glass: THREE.Vector3; wide: number; seen: boolean }
const V = new THREE.Vector3(), Q = new THREE.Quaternion();
/** How wide the sheet is for each picture setting, at most. */
const MOST = { low: 448, medium: 640, high: 896, ultra: 1152 } as const;
export class Rear {
  /** Where each picture is on the sheet: corner and size. */ readonly at: Record<Side, THREE.Vector4> = { mid: new THREE.Vector4(0, 0, 1, 0.5), left: new THREE.Vector4(0, 0.5, 0.5, 0.5), right: new THREE.Vector4(0.5, 0.5, 0.5, 0.5) };
  private rt: THREE.WebGLRenderTarget; private views: View[] = []; private turn = 0; private wait = 0; private readonly every: number; private readonly hide: THREE.Object3D[];
  /**
   * mirrors: where the one on the right is, the left one mirrors it. mid: the glass of the one in the middle and a place behind the cabin to look from. Either may be missing.
   * hide: things that are only there for the driver, and things too small to be seen in a mirror. across: width of the picture on the screen, in its own pixels.
   */
  constructor(o: { mirrors: THREE.Vector3 | null; /** Where the driver sees them, left and right, if that is somewhere else. */ seen?: readonly THREE.Vector3[] | null; mid: { glass: THREE.Vector3; tail: THREE.Vector3 } | null; hide: THREE.Object3D[]; across: number; quality: keyof typeof MOST; split: boolean }) {
    this.hide = o.hide; this.every = o.quality === "low" ? 3 : o.quality === "medium" || o.split ? 2 : 1;
    // The middle one takes up to two fifths of the screen, and more dots than the screen has are wasted.
    const w = Math.max(384, Math.min(MOST[o.quality], Math.round((o.across * 0.42) / 8) * 8)); this.rt = new THREE.WebGLRenderTarget(w, w / 2, { type: THREE.HalfFloatType, samples: o.quality === "low" || o.quality === "medium" ? 0 : 2 });
    const add = (side: Side, h: number, asp: number, p: THREE.Vector3, yaw: number, pitch: number, glass: THREE.Vector3, wide: number): void => void this.views.push({ side, cam: new THREE.PerspectiveCamera((2 * Math.atan(Math.tan((h * Math.PI) / 360) / asp) * 180) / Math.PI, asp, 0.15, 900), p, turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, Math.PI + yaw, 0, "YXZ")), glass, wide, seen: false });
    if (o.mid) add("mid", 54, 4, o.mid.tail, 0, -0.035, o.mid.glass, 0.5);
    if (o.mirrors) for (const s of [-1, 1] as const) { const p = new THREE.Vector3(o.mirrors.x * s, o.mirrors.y, o.mirrors.z); add(s < 0 ? "left" : "right", 38, 2, p, s * 0.15, -0.03, o.seen?.[s < 0 ? 0 : 1] ?? p, 0.2); }
  }
  get tex(): THREE.Texture { return this.rt.texture; }
  /** False until every mirror has had a picture. */ get ready(): boolean { return this.views.every((v) => v.seen); }
  /** The mirror whose turn it is. At first each gets one picture, later only those with their glass on the screen do. */
  private next(car: THREE.Object3D, eye: THREE.Camera): View | null {
    const L = this.views, fresh = L.find((v) => !v.seen); if (fresh) return fresh;
    for (let i = 0; i < L.length; i++) { const v = L[++this.turn % L.length]!, p = V.copy(v.glass).applyMatrix4(car.matrixWorld).project(eye); if (p.z < 1 && Math.abs(p.x) < 1 + v.wide && Math.abs(p.y) < 1 + v.wide) return v; } return null;
  }
  /** Draws one mirror. body: the car itself, of which a simple version is enough here. eye: who looks into them. line: the painted racing line, which no mirror knows about. lazy: the machine is busy, so take longer. */
  draw(r: THREE.WebGLRenderer, scene: THREE.Scene, car: THREE.Object3D, body: THREE.LOD, eye: THREE.Camera, line: THREE.Object3D | null, lazy = false): void {
    if (this.ready && this.wait-- > 0) return; const k = this.next(car, eye); if (!k) return; this.wait = this.every - (lazy ? 0 : 1);
    const a = this.at[k.side], W = this.rt.width, H = this.rt.height, c = k.cam; c.position.copy(k.p).applyMatrix4(car.matrixWorld); c.quaternion.copy(car.getWorldQuaternion(Q)).multiply(k.turn); c.updateMatrixWorld();
    const hide = line ? [...this.hide, line] : this.hide, was = hide.map((o) => o.visible), self = body.autoUpdate, seen = body.levels.map((l) => l.object.visible), old = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, ac = r.autoClear;
    for (const o of hide) o.visible = false; body.autoUpdate = false; body.levels.forEach((l, i) => { l.object.visible = i === 1; }); r.shadowMap.autoUpdate = false; r.autoClear = true;
    this.rt.viewport.set(a.x * W, a.y * H, a.z * W, a.w * H); this.rt.scissor.copy(this.rt.viewport); this.rt.scissorTest = true; r.setRenderTarget(this.rt); r.render(scene, c); k.seen = true;
    r.setRenderTarget(old); r.shadowMap.autoUpdate = auto; r.autoClear = ac; hide.forEach((o, i) => { o.visible = was[i]!; }); body.autoUpdate = self; body.levels.forEach((l, i) => { l.object.visible = seen[i]!; });
  }
  dispose(): void { this.rt.dispose(); }
}
