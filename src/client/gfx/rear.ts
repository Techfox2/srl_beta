/** What the mirrors show: the road behind, drawn small, one mirror per frame. The three pictures share one texture. */
import * as THREE from "three";

export type Side = "left" | "mid" | "right";
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ");
export class Rear {
  /** Where each picture is on the sheet: corner and size. */ readonly at: Record<Side, THREE.Vector4> = { mid: new THREE.Vector4(0, 0, 1, 0.5), left: new THREE.Vector4(0, 0.5, 0.5, 0.5), right: new THREE.Vector4(0.5, 0.5, 0.5, 0.5) };
  private rt: THREE.WebGLRenderTarget; private cams: { side: Side; cam: THREE.PerspectiveCamera; p: THREE.Vector3; yaw: number; pitch: number }[]; private turn = 0; private seen = 0; private wait = 0; readonly every: number;
  /** mirrors: where the side mirrors are. tail: a place behind the cabin for the one in the middle. every: frames between two pictures. */
  constructor(mirrors: THREE.Vector3 | null, tail: THREE.Vector3, width: number, every = 1) {
    this.every = every; this.rt = new THREE.WebGLRenderTarget(width, width / 2, { type: THREE.HalfFloatType, samples: 2 }); const cam = (h: number, asp: number) => { const c = new THREE.PerspectiveCamera((2 * Math.atan(Math.tan((h * Math.PI) / 360) / asp) * 180) / Math.PI, asp, 0.15, 900); return c; };
    this.cams = [{ side: "mid", cam: cam(54, 4), p: tail, yaw: 0, pitch: -0.035 }]; if (mirrors) for (const s of [-1, 1] as const) this.cams.push({ side: s < 0 ? "left" : "right", cam: cam(38, 2), p: new THREE.Vector3(mirrors.x * s, mirrors.y, mirrors.z), yaw: s * 0.15, pitch: -0.03 });
  }
  get tex(): THREE.Texture { return this.rt.texture; }
  /** False until every mirror has had a picture. */ get ready(): boolean { return this.seen >= this.cams.length; }
  /** Draws the next mirror. hide: things that are only there for the driver. */
  draw(r: THREE.WebGLRenderer, scene: THREE.Scene, car: THREE.Object3D, hide: readonly (THREE.Object3D | null | undefined)[]): void {
    if (this.ready && this.wait-- > 0) return; this.wait = this.every - 1; const k = this.cams[this.turn++ % this.cams.length]!, a = this.at[k.side], W = this.rt.width, H = this.rt.height, c = k.cam; c.position.copy(k.p).applyMatrix4(car.matrixWorld); c.quaternion.copy(car.getWorldQuaternion(Q)).multiply(new THREE.Quaternion().setFromEuler(E.set(k.pitch, Math.PI + k.yaw, 0))); c.updateMatrixWorld(); void V;
    const was = hide.map((o) => o?.visible), old = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, ac = r.autoClear; for (const o of hide) if (o) o.visible = false; r.shadowMap.autoUpdate = false; r.autoClear = true;
    this.rt.viewport.set(a.x * W, a.y * H, a.z * W, a.w * H); this.rt.scissor.copy(this.rt.viewport); this.rt.scissorTest = true; r.setRenderTarget(this.rt); r.render(scene, c); r.setRenderTarget(old); r.shadowMap.autoUpdate = auto; r.autoClear = ac; hide.forEach((o, i) => { if (o) o.visible = was[i]!; }); this.seen++;
  }
  dispose(): void { this.rt.dispose(); }
}
