/** The helmet of the rig from inside: it comes down over your eyes, shuts, and where others have a visor it has light. */
import * as THREE from "three";
import { clamp01, lerp, smooth } from "../../sim/math.ts";
import { std, tube, type V3 } from "./bits.ts";
import { PAL } from "./looks.ts";

type Hole = [w: number, h: number, r: number];
const round = (p: THREE.Path, [w, h, r]: Hole): void => { p.moveTo(-w / 2 + r, -h / 2); p.lineTo(w / 2 - r, -h / 2); p.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0, false); p.lineTo(w / 2, h / 2 - r); p.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2, false); p.lineTo(-w / 2 + r, h / 2); p.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI, false); p.lineTo(-w / 2, -h / 2 + r); p.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5, false); };
/** The front of the helmet from behind: a hole for the eyes, and below it the chin, which hangs lower in the middle than at the sides. */
function front(hole: Hole, chin: number, wide: number, top: number): THREE.Shape { const s = new THREE.Shape(); s.moveTo(-wide, top); s.lineTo(-wide, chin + 0.09); s.bezierCurveTo(-wide * 0.6, chin + 0.075, -0.13, chin + 0.012, 0, chin); s.bezierCurveTo(0.13, chin + 0.012, wide * 0.6, chin + 0.075, wide, chin + 0.09); s.lineTo(wide, top); s.lineTo(-wide, top); const q = new THREE.Path(); round(q, hole); s.holes.push(q); return s; }
/** A ring round a hole, a little padded. */
function lip(hole: Hole, by: number): THREE.Shape { const s = new THREE.Shape(); round(s, [hole[0] + by * 2, hole[1] + by * 2, hole[2] + by]); const q = new THREE.Path(); round(q, hole); s.holes.push(q); return s; }
const EYES: Hole = [0.216, 0.112, 0.042];
export class Helm {
  /** Hangs in front of the camera. */ readonly root = new THREE.Group(); /** 0 above the head .. 1 on it. */ down = 0; /** The front closes. */ shut = 0; /** The projectors. */ light = 0;
  private body = new THREE.Group(); private plate = new THREE.Group(); private lines: THREE.MeshBasicMaterial[] = []; private lens: THREE.MeshBasicMaterial; private edge: THREE.MeshBasicMaterial; private strips: THREE.Mesh[] = []; private lamp = new THREE.PointLight(0x9fe8ff, 0, 0.6, 1.6); private t = 0;
  constructor() {
    const dark = std(0x14161d, 1), pad = std(0x20232c, 1), rim = std(0x2a2c35, 0.5), R = this.root; R.add(this.body); R.visible = false; const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); q.frustumCulled = false; this.body.add(q); return q; };
    // Above the hole, and below it, the lining fills the whole view while it passes.
    add(new THREE.ShapeGeometry(front(EYES, -0.16, 0.8, 0.75), 32), dark, 0, 0, -0.118); add(new THREE.ExtrudeGeometry(lip(EYES, 0.03), { depth: 0.02, bevelEnabled: true, bevelSize: 0.009, bevelThickness: 0.009, bevelSegments: 6, curveSegments: 28 }), pad, 0, 0, -0.112); { const L: V3[] = []; for (let i = 0; i <= 40; i++) { const x = (i / 40 - 0.5) * 0.62; L.push([x, -0.158 + 0.42 * x * x, -0.114]); } add(tube(L, 0.0065, 90), pad); add(tube(L.map(([x, y, z]) => [x, y + 0.017, z] as V3), 0.0012, 90), rim); }
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.05, 40, 28).scale(0.72, 1, 0.5), pad, s * 0.135, -0.07, -0.1);
    this.lens = new THREE.MeshBasicMaterial({ color: 0x000000 }); for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(0.0062, 0.008, 0.012, 28).rotateX(Math.PI / 2), rim, s * 0.082, 0.05, -0.098); add(new THREE.CircleGeometry(0.0045, 28), this.lens, s * 0.082, 0.05, -0.0915); }
    this.lamp.position.set(0, 0.03, -0.06); this.body.add(this.lamp); this.body.add(this.plate); const q = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.13), new THREE.MeshBasicMaterial({ color: 0x030406 })); q.frustumCulled = false; this.edge = new THREE.MeshBasicMaterial({ color: 0x000000 }); const e = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.0011), this.edge); e.position.set(0, -0.0645, 0.0004); e.frustumCulled = false; this.plate.add(q, e);
    [PAL.yellow, PAL.cyan, PAL.pink].forEach((c, i) => { const m = new THREE.MeshBasicMaterial({ color: 0x000000 }); m.userData.c = new THREE.Color(c); this.lines.push(m); const L: V3[] = []; for (let k = 0; k <= 24; k++) { const x = (k / 24 - 0.5) * 0.24; L.push([x, (1 - i) * 0.0055 + 0.0055 * Math.sin(x * 20 + i * 0.35), 0.0012]); } const l = new THREE.Mesh(tube(L, 0.0008, 90), m); l.frustumCulled = false; this.strips.push(l); this.plate.add(l); });
  }
  frame(dt: number): void {
    this.t += dt; this.root.visible = this.down > 0.001; if (!this.root.visible) return; const k = smooth(0, 1, this.down); this.body.position.set(0, lerp(0.46, 0, k), lerp(0.05, 0, k)); this.body.rotation.x = lerp(0.5, 0, k);
    this.plate.position.set(0, lerp(0.128, 0, smooth(0, 1, this.shut)), -0.1155); this.plate.visible = this.shut > 0; this.edge.color.setRGB(0.4, 0.95, 1).multiplyScalar(2.6 * Math.sin(Math.PI * clamp01(this.shut))); const L = clamp01(this.light); this.lamp.intensity = L * 0.03 + 0.012 * this.down; this.lens.color.setRGB(0.55, 0.92, 1).multiplyScalar(0.05 + L * 5);
    this.lines.forEach((m, i) => { const on = clamp01(L * 3 - i * 0.45); m.color.copy(m.userData.c as THREE.Color).multiplyScalar(on * (1.6 + 0.5 * Math.sin(this.t * 9 + i * 2))); this.strips[i]!.scale.set(Math.max(0.001, smooth(0, 1, on)), 1, 1); });
  }
}
