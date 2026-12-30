/**
 * The rig the league sends you. It has no screens: a seat, a wheel, pedals, and a helmet that hangs over your head like the sting of a scorpion.
 * It is made of parts, because you put it together yourself. Everything stands in the rig's own space: its middle on the floor, -z is forward.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp01, lerp, smooth } from "../../sim/math.ts";
import { box, drawn, into, lathe, std, tube, type V3 } from "./bits.ts";
import { wheelModel } from "./inside.ts";
import { late } from "./late.ts";
import { type Look, PAL } from "./looks.ts";
import { loadHelmet, lookUniforms, makeHelmet } from "./people.ts";

export type Part = "frame" | "core" | "seat" | "column" | "pedals" | "tail" | "wheel" | "helmet" | "shaker" | "legs" | "belts" | "wind" | "cup";
/** The parts of the first parcel, in the order of the manual. The frame lies in the box already. */
export const KIT: readonly Part[] = ["core", "seat", "column", "pedals", "tail", "wheel", "helmet"];
type Way = [z: number, y: number];
const X = new THREE.Vector3(1, 0, 0), V = new THREE.Vector3(), W = new THREE.Vector3(), GLOW = [PAL.cyan, PAL.yellow, PAL.pink];
/** A beam along a line: `side` is the direction its width runs in, w and h its size on the way (0..1). Its ends are round. */
export function beam(line: V3[], side: THREE.Vector3, w: (t: number) => number, h: (t: number) => number, a = 0, b = 1, n = 64, square = 4): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(line.map((p) => new THREE.Vector3(...p))), M = 26, pos: number[] = [], idx: number[] = [], P = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), len = c.getLength() * (b - a), rows: [t: number, k: number, out: number][] = [];
  const cap = (t: number, s: number) => [0.02, 0.35, 0.7, 0.92].map((k): [number, number, number] => [t, Math.sqrt(1 - (1 - k) ** 2), s * (1 - k) * Math.min(h(t), len) * 0.42]); rows.push(...cap(a, -1)); for (let i = 0; i <= n; i++) rows.push([lerp(a, b, i / n), 1, 0]); rows.push(...cap(b, 1).reverse());
  for (const [t, k, out] of rows) { c.getPointAt(clamp01(t), P); c.getTangentAt(clamp01(t), T); N.copy(T).cross(side).normalize(); P.addScaledVector(T, out); for (let j = 0; j < M; j++) { const q = (j / M) * Math.PI * 2, cs = Math.cos(q), sn = Math.sin(q), x = Math.sign(cs) * Math.abs(cs) ** (2 / square) * w(t) * 0.5 * k, y = Math.sign(sn) * Math.abs(sn) ** (2 / square) * h(t) * 0.5 * k; pos.push(P.x + side.x * x + N.x * y, P.y + side.y * x + N.y * y, P.z + side.z * x + N.z * y); } }
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < M; j++) { const p = i * M + j, q = i * M + ((j + 1) % M); idx.push(p, q, p + M, q, q + M, p + M); } const e = pos.length / 3; for (const [row, s] of [[0, 1], [rows.length - 1, -1]] as const) { const m = pos.length / 3; let x = 0, y = 0, z = 0; for (let j = 0; j < M; j++) { x += pos[(row * M + j) * 3]!; y += pos[(row * M + j) * 3 + 1]!; z += pos[(row * M + j) * 3 + 2]!; } pos.push(x / M, y / M, z / M); for (let j = 0; j < M; j++) { const p = row * M + j, q = row * M + ((j + 1) % M); idx.push(...(s > 0 ? [m, q, p] : [m, p, q])); } } void e;
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const flat = (p: Way[]): V3[] => p.map(([z, y]) => [0, y, z]);
/** A surface that is bent along one line and rolled up at its sides, like a bucket seat. `line` runs from the front edge over the pan and up the back. */
export function bent(line: Way[], wide: (v: number) => number, deep: (v: number) => number): { sheet(off: number, inU: number, v0: number, v1: number, puff?: number, nu?: number): THREE.BufferGeometry; at(u: number, v: number, off: number): THREE.Vector3 } {
  const c = new THREE.CatmullRomCurve3(line.map(([z, y]) => new THREE.Vector3(0, y, z))), T = new THREE.Vector3(), A = new THREE.Vector3();
  const at = (u: number, v: number, off: number): THREE.Vector3 => { const k = clamp01(v); c.getPointAt(k, A); c.getTangentAt(k, T); const s = Math.abs(u) ** 2.8 * deep(v) + off; return new THREE.Vector3(u * wide(v) * (1 - 0.08 * Math.abs(u) ** 4), A.y + T.z * s, A.z - T.y * s); };
  return { at, sheet(off, inU, v0, v1, puff = 0, nu = 40) { const q = new THREE.PlaneGeometry(1, 1, nu, 72), p = q.attributes.position!; for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 2, y = p.getY(i) * 2, e = puff * Math.max(0, 1 - Math.abs(x) ** 6) ** 0.6 * Math.max(0, 1 - Math.abs(y) ** 8) ** 0.6, r = at(x * inU, lerp(v0, v1, y / 2 + 0.5), off + e); p.setXYZ(i, r.x, r.y, r.z); } q.computeVertexNormals(); return q; } };
}

/** loose: where the part lies until you pick it up, as the place of its handle and the way it is turned. k: 0 lies there, 1 is mounted. grab: the handle, where it is once mounted. */
interface Piece { root: THREE.Group; loose: THREE.Vector3; turn: THREE.Quaternion; k: number; want: number; grab: THREE.Vector3; hot: boolean; /** In your hand. */ held: boolean; lift: number; /** On its way out of the box, 0..1. */ out: number }
/** Upgrades come in a small box, and rise out of it. */ const BOX: V3 = [-0.62, 0.4, -0.3], NONE = new THREE.Quaternion();
/** The spine under everything, and the tail that carries the helmet. */
const SPINE: Way[] = [[-1.06, 0.115], [-0.85, 0.098], [-0.5, 0.1], [-0.05, 0.112], [0.3, 0.15], [0.56, 0.27], [0.71, 0.46]], TAIL: Way[] = [[0.71, 0.47], [0.805, 0.72], [0.845, 1.02], [0.82, 1.32], [0.705, 1.57], [0.5, 1.72], [0.27, 1.735]];
const PROFILE: Way[] = [[-0.37, 0.455], [-0.29, 0.485], [-0.1, 0.43], [0.06, 0.395], [0.17, 0.42], [0.27, 0.54], [0.36, 0.74], [0.425, 0.94], [0.46, 1.1], [0.475, 1.21], [0.478, 1.27]];
/** Where the wheel sits and how far it leans. */ export const HUB = { p: [0, 0.752, -0.395] as V3, tilt: 0.3 };
/** The helmet while nobody wears it. */ export const HANG: V3 = [0, 1.46, 0.235];
export class SimRig {
  readonly root = new THREE.Group(); /** Everything that moves when the legs do. */ readonly body = new THREE.Group(); readonly parts = new Map<Part, Piece>(); /** 0 asleep .. 1 awake. */ power = 0; wake = 0;
  private lit: { m: THREE.MeshBasicMaterial; c: THREE.Color; at: number; k: number }[] = []; private t = 0; private look: Look; private fans: THREE.Object3D[] = []; private rods: THREE.Object3D[] = []; private car = ""; private gone = false; private tip = new THREE.Group(); private swing = 0; private bows = new THREE.Group(); private glowL = new THREE.PointLight(0x9fe8ff, 0, 2.2, 1.7); /** How it leans when somebody sits in it: pitch, roll, up. */ readonly lean = new THREE.Vector3(); private now = new THREE.Vector3(); private rise = 0;
  private readonly shell = new THREE.MeshPhysicalMaterial({ color: 0xe6e3dc, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18 }); private readonly ink = new THREE.MeshPhysicalMaterial({ color: 0x15171e, roughness: 0.42, metalness: 0.15, clearcoat: 0.35, clearcoatRoughness: 0.3 }); private readonly metal = std(0x5a5e68, 0.32, { metalness: 0.9 }); private readonly rubber = std(0x101115, 0.85);
  constructor(look: Look) {
    this.look = look; this.root.add(this.body); for (const id of ["frame", ...KIT] as Part[]) this.make(id); for (const id of ["core", "seat", "column", "pedals", "tail"] as const) this.rest(id); this.glowL.position.set(0, 0.3, 0.05); this.body.add(this.glowL);
  }
  private seam(g: THREE.BufferGeometry, to: THREE.Object3D, col: string, at: number, k = 1): THREE.Mesh { const c = new THREE.Color(col), m = new THREE.MeshBasicMaterial({ color: 0x000000 }), q = new THREE.Mesh(g, m); this.lit.push({ m, c, at, k }); to.add(q); return q; }
  private piece(id: Part, grab: V3, at: V3 = BOX, turn: V3 = [0, 0, 0]): THREE.Group { const root = new THREE.Group(); this.parts.set(id, { root, loose: new THREE.Vector3(...at), turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn, "YXZ")), k: 1, want: 1, grab: new THREE.Vector3(...grab), hot: false, held: false, lift: 0, out: 1 }); this.body.add(root); return root; }
  /** Lays a part on the floor instead of into it. */
  private rest(id: Part): void { const p = this.parts.get(id)!, q = p.root; q.position.set(0, 0, 0); q.quaternion.copy(p.turn); const b = new THREE.Box3(), was = q.parent; q.removeFromParent(); q.updateMatrixWorld(true); b.setFromObject(q, true); was?.add(q); if (!b.isEmpty()) p.loose.y = W.copy(p.grab).applyQuaternion(p.turn).y - b.min.y; }
  /** Builds a part. Upgrades are built when they arrive. */
  make(id: Part): void { if (this.parts.has(id)) return; this.build(id); const p = this.parts.get(id); if (p) weld(p.root); for (const f of this.rods) weld(f); }
  private build(id: Part): void {
    const { shell, ink, metal, rubber } = this;
    if (id === "frame") {
      const g = this.piece(id, [0, 0.12, -0.3]), w = (t: number) => 0.13 + 0.085 * Math.sin(Math.PI * Math.min(1, t * 1.25)) ** 0.8, h = (t: number) => lerp(0.05, 0.078, smooth(0.1, 0.8, t)); into(g, beam(flat(SPINE), X, w, h), shell); into(g, beam(flat(SPINE.map(([z, y]) => [z, y + 0.012] as Way)), X, (t) => w(t) * 0.5, (t) => h(t) * 0.92, 0.02, 0.985), ink);
      const c = new THREE.CatmullRomCurve3(flat(SPINE).map((p) => new THREE.Vector3(...p))); for (const s of [-1, 1]) { const line: V3[] = []; for (let i = 0; i <= 24; i++) { const t = 0.03 + (0.94 * i) / 24, p = c.getPointAt(t), T = c.getTangentAt(t); line.push([s * w(t) * 0.262, p.y + T.z * (h(t) * 0.5 + 0.0035), p.z - T.y * (h(t) * 0.5 + 0.0035)]); } this.seam(tube(line, 0.0026, 70, false, 6), g, PAL.cyan, 0.1); }
      // Two bows stand on the floor. They go when the legs come.
      this.bows.userData.loose = true; g.add(this.bows); for (const [z, half] of [[-0.62, 0.3], [0.36, 0.36]] as const) { const y = z < 0 ? 0.085 : 0.15, L: V3[] = [[-half, 0.02, z], [-half * 0.8, 0.034, z], [-half * 0.4, y * 0.82, z], [0, y, z], [half * 0.4, y * 0.82, z], [half * 0.8, 0.034, z], [half, 0.02, z]]; into(this.bows, beam(L, new THREE.Vector3(0, 0, 1), (t) => lerp(0.05, 0.1, Math.sin(Math.PI * t)), () => 0.034), ink); for (const s of [-1, 1]) into(this.bows, new THREE.CylinderGeometry(0.03, 0.034, 0.014, 24), rubber, s * half * 0.97, 0.007, z); }
      into(g, box(0.3, 0.02, 0.1, 0.008), ink, 0, 0.118, -0.98); return;
    }
    if (id === "core") {
      const g = this.piece(id, [0, 0.26, 0.075], [-0.52, 0, 0.42]), y = 0.155; into(g, lathe([[0, 0], [0.1, 0], [0.128, 0.008], [0.136, 0.03], [0.132, 0.05], [0.122, 0.056], [0.122, 0.166], [0.132, 0.172], [0.138, 0.19], [0.132, 0.212], [0.142, 0.228], [0.165, 0.25], [0.16, 0.254], [0.1, 0.236], [0, 0.232]], 72), ink, 0, y, 0.075);
      GLOW.forEach((c, i) => { this.seam(new THREE.TorusGeometry(0.1235, 0.0052, 10, 90).rotateX(Math.PI / 2), g, c, 0.2 + i * 0.13, 1.5).position.set(0, y + 0.081 + i * 0.03, 0.075); }); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; into(g, box(0.008, 0.104, 0.014, 0.003), metal, Math.sin(a) * 0.1275, y + 0.111, 0.075 + Math.cos(a) * 0.1275).rotation.y = a; }
      return;
    }
    if (id === "seat") {
      const g = this.piece(id, [0, 0.7, 0.2], [-1.05, 0, 0.66], [0, 0.75, 0]), B = bent(PROFILE, (v) => (v < 0.4 ? lerp(0.225, 0.235, v / 0.4) : v < 0.74 ? lerp(0.235, 0.275, smooth(0.4, 0.68, v)) : lerp(0.275, 0.13, smooth(0.74, 0.93, v))), (v) => (v < 0.32 ? lerp(0.05, 0.12, v / 0.32) : v < 0.74 ? 0.155 : lerp(0.155, 0.05, smooth(0.74, 0.94, v))));
      const weave = cloth(), cover = std(this.look.b, 0.96, { side: THREE.DoubleSide, bumpMap: weave, bumpScale: 1.6 }), dark = std(0x23252e, 0.96, { side: THREE.DoubleSide, bumpMap: weave, bumpScale: 1.6 }), white = this.shell.clone(), black = this.ink.clone(); white.side = black.side = THREE.DoubleSide; into(g, B.sheet(-0.022, 1, 0, 1), white); into(g, B.sheet(0, 0.992, 0.002, 0.998), black);
      { const rim: V3[] = [], push = (u: number, v: number) => { const p = B.at(u, v, -0.011); rim.push([p.x, p.y, p.z]); }; for (let i = 0; i <= 46; i++) push(1, i / 46); for (let i = 1; i < 10; i++) push(1 - i / 5, 1); for (let i = 0; i <= 46; i++) push(-1, 1 - i / 46); for (let i = 1; i < 14; i++) push(-1 + i / 7, 0); into(g, tube(rim, 0.0125, 240, true, 9), ink); for (const s of [-1, 1]) { const L: V3[] = []; for (let i = 0; i <= 40; i++) { const p = B.at(s, 0.06 + (0.86 * i) / 40, -0.013); L.push([p.x + s * 0.0118, p.y, p.z]); } this.seam(tube(L, 0.0027, 80, false, 6), g, PAL.pink, 0.55); } }
      into(g, B.sheet(0.006, 0.66, 0.035, 0.335, 0.03), dark); into(g, B.sheet(0.006, 0.6, 0.45, 0.6, 0.026), dark); into(g, B.sheet(0.006, 0.56, 0.62, 0.77, 0.026), cover); into(g, B.sheet(0.006, 0.76, 0.865, 0.982, 0.03), cover); for (const s of [-1, 1]) { into(g, B.sheet(0.012, 0.07, 0.06, 0.36, 0.016, 14).applyMatrix4(new THREE.Matrix4().makeTranslation(s * 0.198, 0.052, 0)), dark); }
      // Arms to rest on. There is something scratched into the left one, on the side nobody sees.
      for (const s of [-1, 1]) { into(g, tube([[s * 0.245, 0.56, 0.2], [s * 0.3, 0.575, 0.17], [s * 0.322, 0.61, 0.1], [s * 0.322, 0.648, 0.04]], 0.014, 40), metal); into(g, box(0.062, 0.03, 0.26, 0.014), ink, s * 0.322, 0.665, -0.03); into(g, box(0.052, 0.012, 0.235, 0.006), dark, s * 0.322, 0.683, -0.03); } const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.09).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: scratched(), transparent: true, depthWrite: false, roughness: 0.4, metalness: 0.5 })); mark.position.set(-0.322, 0.6494, -0.045); g.add(mark); return;
    }
    if (id === "column") {
      const g = this.piece(id, [0, 0.42, -0.66], [-0.66, 0, -0.18], [0, 0.55, Math.PI / 2]), L = flat([[-0.5, 0.115], [-0.645, 0.2], [-0.725, 0.38], [-0.69, 0.56], [-0.575, 0.665]]); into(g, beam(L, X, (t) => lerp(0.105, 0.062, t), (t) => lerp(0.07, 0.05, t), 0, 1, 50), shell); into(g, beam(L.map(([x, y, z]) => [x, y + 0.006, z + 0.012] as V3), X, (t) => lerp(0.05, 0.028, t), (t) => lerp(0.07, 0.05, t), 0.05, 0.96, 50), ink);
      const m = new THREE.Group(); m.position.set(...HUB.p); m.rotation.x = -HUB.tilt; g.add(m); into(m, new THREE.CylinderGeometry(0.061, 0.066, 0.17, 48).rotateX(Math.PI / 2), ink, 0, 0, -0.165); into(m, new THREE.CylinderGeometry(0.066, 0.066, 0.018, 48).rotateX(Math.PI / 2), shell, 0, 0, -0.075); into(m, new THREE.CylinderGeometry(0.026, 0.026, 0.07, 32).rotateX(Math.PI / 2), metal, 0, 0, -0.045); this.seam(new THREE.TorusGeometry(0.0575, 0.0032, 10, 80), m, PAL.yellow, 0.75, 1.3).position.z = -0.0655; for (let i = 0; i < 7; i++) into(m, new THREE.TorusGeometry(0.0655, 0.0022, 8, 48), metal, 0, 0, -0.115 - i * 0.018); return;
    }
    if (id === "pedals") {
      const g = this.piece(id, [0, 0.24, -0.98], [-1.08, 0, 0.02], [-0.42, 0.8, 0]); const plate = into(g, box(0.42, 0.016, 0.235, 0.008), ink, 0, 0.165, -0.985); plate.rotation.x = 0.42; into(g, box(0.4, 0.03, 0.05, 0.012), shell, 0, 0.132, -0.87);
      [[0.135, 0.06, 0.145, 0.3], [0, 0.078, 0.085, 0.315], [-0.135, 0.062, 0.085, 0.31]].forEach(([x, w, h, y], i) => { into(g, tube([[x!, 0.185, -1.03], [x!, 0.235, -1.055], [x!, y!, -1.045]], 0.009, 20), metal); const f = new THREE.Group(); f.position.set(x!, y! - (i ? 0 : 0.045), -1.026); f.rotation.x = -0.5; g.add(f); into(f, box(w!, h!, 0.009, 0.004), metal); for (let a = -1; a <= 1; a++) for (let b = 0; b < (i ? 3 : 5); b++) into(f, new THREE.CylinderGeometry(0.0042, 0.0042, 0.006, 12).rotateX(Math.PI / 2), rubber, a * w! * 0.3, (b - (i ? 1 : 2)) * 0.025, 0.006); }); this.seam(box(0.36, 0.0035, 0.0035, 0.0015), g, PAL.cyan, 0.02).position.set(0, 0.1485, -0.848); return;
    }
    if (id === "tail") {
      const g = this.piece(id, [0, 1.1, 0.78], [0.62, 0, 0.12], [0, Math.PI / 2, Math.PI / 2]), L = flat(TAIL), N = 8, w = (t: number) => lerp(0.142, 0.066, t), h = (t: number) => lerp(0.088, 0.042, t); into(g, beam(L, X, (t) => w(t) * 0.5, (t) => h(t) * 0.62, 0, 1, 90, 2.4), ink);
      const c = new THREE.CatmullRomCurve3(L.map((p) => new THREE.Vector3(...p))); for (let i = 0; i < N; i++) { const a = i / N + 0.008, b = (i + 1) / N - 0.022, hump = (t: number) => 1 + 0.13 * Math.sin(Math.PI * clamp01((t - a) / (b - a))) - 0.2 * smooth(0.5, 1, (t - a) / (b - a)); into(g, beam(L, X, (t) => w(t) * hump(t), (t) => h(t) * hump(t), a, b, 18, 3.4), shell); const t = (i + 1) / N - 0.007, p = c.getPointAt(Math.min(1, t)), T = c.getTangentAt(Math.min(1, t)), ring = this.seam(new THREE.TorusGeometry(0.5, 0.055, 8, 44), g, GLOW[i % 3]!, 0.6 + i * 0.05, 1.25); ring.position.copy(p); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), T); ring.scale.set(w(t) * 0.62, h(t) * 0.86, 0.045); }
      this.tip.position.set(0, 1.735, 0.27); this.tip.userData.loose = true; g.add(this.tip); into(this.tip, new THREE.SphereGeometry(0.03, 32, 24), metal, 0, -0.022, -0.02); return;
    }
    if (id === "helmet") {
      const g = this.piece(id, [...HANG], [-0.3, 0.15, -0.66], [0.8, 0.95, 0]), U = lookUniforms(this.look, ""); (U.uVisor!.value as THREE.Vector3).set(0.02, 0.02, 0.025); const hang = new THREE.Group(); hang.position.set(...HANG); hang.rotation.x = 0.12; hang.userData.loose = true; g.add(hang); void late(loadHelmet().then((H) => { if (this.gone) return; const q = makeHelmet(H, U, 0); hang.add(q); }));
      // Where others have a visor this one has a dark band with a line of light in it: the projectors sit behind it.
      for (const [y, col, k] of [[0.012, PAL.cyan, 1.2], [0.004, PAL.yellow, 0.8], [-0.004, PAL.pink, 0.8]] as const) { const L: V3[] = []; for (let i = 0; i <= 30; i++) { const a = (i / 30 - 0.5) * 2.1; L.push([Math.sin(a) * 0.134, y, 0.006 - Math.cos(a) * 0.147]); } this.seam(tube(L, 0.0011, 60), hang, col, 1, k); }
      into(hang, new THREE.CylinderGeometry(0.03, 0.038, 0.024, 36), ink, 0, 0.148, 0.02); into(hang, tube([[0, 0.155, 0.02], [0, 0.2, 0.026], [0, 0.236, 0.026]], 0.012, 20), rubber); into(hang, tube([[0.02, 0.15, 0.03], [0.05, 0.2, 0.09], [0.035, 0.235, 0.15], [0.012, 0.25, 0.19]], 0.0045, 40), rubber); return;
    }
    if (id === "wheel") { this.piece(id, HUB.p, [-0.72, 0.04, -0.72], [-Math.PI / 2 + HUB.tilt, 0.5, 0]); return; }
    if (id === "shaker") { const g = this.piece(id, [0, 0.302, -0.19]); into(g, new THREE.CylinderGeometry(0.052, 0.052, 0.21, 44).rotateZ(Math.PI / 2), ink, 0, 0.302, -0.19); for (let i = 0; i < 9; i++) into(g, new THREE.TorusGeometry(0.0535, 0.0042, 8, 44).rotateY(Math.PI / 2), metal, (i - 4) * 0.021, 0.302, -0.19); for (const s of [-1, 1]) into(g, new THREE.CylinderGeometry(0.056, 0.05, 0.016, 44).rotateZ(Math.PI / 2), shell, s * 0.112, 0.302, -0.19); into(g, box(0.07, 0.11, 0.05, 0.01), ink, 0, 0.365, -0.19); this.seam(new THREE.TorusGeometry(0.03, 0.0026, 8, 40).rotateY(Math.PI / 2), g, PAL.yellow, 0.35, 1.4).position.set(-0.121, 0.302, -0.19); return; }
    if (id === "legs") {
      const g = this.piece(id, [0, 0.12, -0.6]); for (const [x, z, y] of [[-0.27, -0.6, 0.1], [0.27, -0.6, 0.1], [0, 0.5, 0.225]] as const) { const foot = new THREE.Group(); foot.position.set(x, 0, z); this.root.add(foot); this.rods.push(foot); into(foot, lathe([[0, 0], [0.066, 0], [0.07, 0.006], [0.062, 0.018], [0.038, 0.024], [0, 0.024]], 48), ink); into(foot, new THREE.CylinderGeometry(0.031, 0.035, 0.11, 36), shell, 0, 0.078, 0); into(foot, new THREE.CylinderGeometry(0.016, 0.016, 0.2, 28), std(0xc9ccd3, 0.12, { metalness: 1 }), 0, 0.17, 0); this.seam(new THREE.TorusGeometry(0.0325, 0.0024, 8, 40).rotateX(Math.PI / 2), foot, PAL.cyan, 0.05, 1.3).position.y = 0.134; into(g, new THREE.SphereGeometry(0.03, 28, 20), metal, x, y, z); }
      const L: V3[] = [[-0.27, 0.1, -0.6], [-0.16, 0.112, -0.6], [0, 0.108, -0.6], [0.16, 0.112, -0.6], [0.27, 0.1, -0.6]]; into(g, beam(L, new THREE.Vector3(0, 0, 1), () => 0.07, () => 0.036), ink); return;
    }
    if (id === "belts") {
      const g = this.piece(id, [0, 0.8, 0.3]), B = bent(PROFILE, () => 0.3, () => 0.155), web = std(this.look.a === "#101219" ? this.look.c : this.look.a, 0.85, { side: THREE.DoubleSide }); for (const s of [-1, 1]) { into(g, B.sheet(0.044, 0.085, 0.3, 0.845, 0.004, 8).applyMatrix4(new THREE.Matrix4().makeTranslation(s * 0.085, 0, 0)), web); into(g, tube([[s * 0.24, 0.485, 0.14], [s * 0.19, 0.545, 0.075], [s * 0.1, 0.565, 0.045], [s * 0.03, 0.555, 0.055]], 0.011, 40).scale(1, 1, 1), web); into(g, new THREE.CylinderGeometry(0.038, 0.038, 0.062, 36).rotateZ(Math.PI / 2), ink, s * 0.09, 1.045, 0.535); into(g, new THREE.CylinderGeometry(0.041, 0.041, 0.01, 36).rotateZ(Math.PI / 2), metal, s * 0.125, 1.045, 0.535); this.seam(new THREE.TorusGeometry(0.028, 0.0024, 8, 40).rotateY(Math.PI / 2), g, PAL.pink, 0.7, 1.3).position.set(s * 0.131, 1.045, 0.535); }
      into(g, new THREE.CylinderGeometry(0.034, 0.036, 0.018, 40).rotateX(Math.PI / 2 - 0.7), metal, 0, 0.553, 0.05); return;
    }
    if (id === "wind") {
      const g = this.piece(id, [0, 0.8, -0.67]); for (const s of [-1, 1]) { into(g, tube([[0, 0.61, -0.665], [s * 0.1, 0.66, -0.69], [s * 0.19, 0.76, -0.68], [s * 0.215, 0.83, -0.66]], 0.0095, 40), metal); const f = new THREE.Group(); f.position.set(s * 0.222, 0.9, -0.645); f.lookAt(s * 0.05, 1.18, 0.3); g.add(f); into(f, lathe([[0.066, -0.022], [0.078, -0.022], [0.082, 0], [0.078, 0.022], [0.066, 0.022], [0.062, 0], [0.066, -0.022]], 60).rotateX(Math.PI / 2), shell); const r = new THREE.Group(); r.userData.loose = true; f.add(r); this.fans.push(r); into(r, new THREE.CylinderGeometry(0.016, 0.016, 0.02, 24).rotateX(Math.PI / 2), ink); for (let i = 0; i < 7; i++) { const b = into(r, box(0.022, 0.048, 0.0016, 0.0006).translate(0, 0.038, 0).rotateY(0.6), ink); b.rotation.z = (i / 7) * Math.PI * 2; } for (let i = 1; i < 4; i++) into(f, new THREE.TorusGeometry(0.018 * i, 0.0009, 6, 40), metal, 0, 0, 0.017); this.seam(new THREE.TorusGeometry(0.0735, 0.0022, 8, 60), f, PAL.cyan, 0.85, 1.2).position.z = 0.0215; } return;
    }
    if (id === "cup") { const g = this.piece(id, [0.4, 0.66, -0.04]), wood = std(0x9a6a40, 0.7), mug = std(0xfcf551, 0.35), t = new THREE.Group(); t.position.set(0.402, 0.652, -0.05); t.rotation.z = 0.07; g.add(t); into(t, box(0.1, 0.022, 0.11, 0.004), wood); into(t, box(0.02, 0.05, 0.03, 0.003), wood, -0.045, -0.03, 0); for (const z of [-0.035, 0.035]) into(t, new THREE.CylinderGeometry(0.005, 0.005, 0.004, 14), std(0xb08a4a, 0.3, { metalness: 0.9 }), -0.038, 0.012, z); into(t, new THREE.CylinderGeometry(0.037, 0.034, 0.088, 32, 1, true), std(0xfcf551, 0.35, { side: THREE.DoubleSide }), 0.008, 0.035, 0); into(t, new THREE.CylinderGeometry(0.034, 0.034, 0.003, 32), mug, 0.008, -0.008, 0); into(t, new THREE.TorusGeometry(0.024, 0.0055, 10, 24), mug, 0.054, 0.036, 0); into(t, new THREE.CircleGeometry(0.0355, 28).rotateX(-Math.PI / 2), std(0x1c0f08, 0.2), 0.008, 0.066, 0); }
  }
  /** Puts the wheel of a car on the hub, the same one the hands hold inside it. */
  async fit(car: string): Promise<void> { if (car === this.car) return; this.car = car; const p = this.parts.get("wheel")!, m = await wheelModel(car, this.look); if (!m || this.gone || this.car !== car) return; p.root.clear(); const h = new THREE.Group(); h.position.set(...HUB.p); h.rotation.x = -HUB.tilt; h.add(m); p.root.add(h); }
  /** Which parts are on it. All others lie on the floor, or are not there at all. */
  set(have: readonly string[], lying: readonly string[] = []): void { for (const id of [...have, ...lying]) this.make(id as Part); for (const [id, p] of this.parts) { const on = id === "frame" || have.includes(id); p.root.visible = on || lying.includes(id); p.k = p.want = on ? 1 : 0; } this.settle(); }
  /** Lets a part hop out of the box to the place where it will lie. */
  spill(id: Part): void { this.make(id); const p = this.parts.get(id)!; p.root.visible = true; p.k = p.want = 0; p.out = 0; this.settle(); }
  /** The old wheel goes into the small box, and the next one comes out of it. */
  async change(car: string): Promise<void> { const p = this.parts.get("wheel")!; p.loose.set(...BOX); p.turn.identity(); p.want = 0; await new Promise((r) => setTimeout(r, 750)); p.root.visible = false; p.k = 0; await this.fit(car); p.out = 0; p.root.visible = true; this.settle(); }
  /** Lifts a part off the floor and puts it where it belongs. */
  mount(id: Part): void { this.make(id); const p = this.parts.get(id)!; p.root.visible = true; p.want = 1; p.held = p.hot = false; }
  /** A place on a part in the world. */
  at(id: Part): THREE.Vector3 { const p = this.parts.get(id)!; p.root.updateWorldMatrix(true, false); return p.grab.clone().applyMatrix4(p.root.matrixWorld); }
  /** Where a part will sit once it is mounted. */
  home(id: Part): THREE.Vector3 { this.make(id); this.body.updateWorldMatrix(true, false); return this.parts.get(id)!.grab.clone().applyMatrix4(this.body.matrixWorld); }
  private settle(): void {
    for (const [id, p] of this.parts) {
      if (id === "frame") continue; if (p.k >= 1) { p.root.position.set(0, 0, 0); p.root.quaternion.identity(); p.root.scale.setScalar(1); continue; }
      // A part turns about its handle, or it would swing round the middle of the rig.
      p.root.quaternion.copy(p.turn).slerp(NONE, smooth(0.1, 0.92, p.k)); V.copy(p.loose).lerp(p.grab, smooth(0, 1, p.k)); V.y += Math.sin(Math.PI * clamp01(p.k)) * 0.3 + p.lift * (1 - smooth(0, 0.6, p.k)) * (0.2 + 0.012 * Math.sin(this.t * 2.2)); if (p.out < 1) { const e = smooth(0, 1, p.out); V.lerpVectors(W.set(p.loose.y === BOX[1] ? BOX[0] : 0, 0.2, p.loose.y === BOX[1] ? BOX[2] : 0), V, e); V.y += Math.sin(Math.PI * p.out) * 0.22; } p.root.scale.setScalar(p.out < 1 ? lerp(0.25, 1, smooth(0, 0.8, p.out)) : 1); p.root.position.copy(V).sub(W.copy(p.grab).multiplyScalar(p.root.scale.x).applyQuaternion(p.root.quaternion));
    }
    const legs = this.parts.get("legs"); this.bows.visible = !legs || !legs.root.visible || legs.k < 0.5; for (const f of this.rods) f.visible = !!legs?.root.visible && legs.k > 0.5;
  }
  frame(dt: number): void {
    this.t += dt; for (const p of this.parts.values()) p.lift += ((p.held ? 1 : p.hot ? 0.14 : 0) - p.lift) * Math.min(1, dt * 9); for (const p of this.parts.values()) if (p.out < 1) p.out = Math.min(1, p.out + dt / 0.6); for (const p of this.parts.values()) if (p.k !== p.want) p.k = p.want > p.k ? Math.min(p.want, p.k + dt / 0.95) : Math.max(p.want, p.k - dt / 0.6); this.settle(); this.wake += (this.power - this.wake) * Math.min(1, dt * 1.6);
    // Light runs up from the pedals to the helmet, once every few seconds, as if it breathed.
    for (const l of this.lit) { const u = (this.t * 0.32) % 1.6, near = Math.exp(-(((u - l.at) * 5) ** 2)), on = clamp01(this.wake * 2.2 - l.at * 1.2), v = l.k * (0.035 + on * (1.1 + 1.5 * near)); l.m.color.copy(l.c).multiplyScalar(v); } this.glowL.intensity = this.wake * 0.42;
    for (const f of this.fans) f.rotation.z += dt * (2 + this.wake * 22); this.swing = Math.sin(this.t * 1.1) * 0.012; this.tip.rotation.x = this.swing;
    const legs = this.parts.get("legs"), up = legs?.root.visible && legs.k >= 1 ? 1 : 0; this.rise += (up - this.rise) * Math.min(1, dt * 1.8); this.now.lerp(this.lean, Math.min(1, dt * 4)); const idle = up * this.wake; this.body.position.y = this.rise * 0.1 + this.now.z + idle * 0.004 * Math.sin(this.t * 0.9); this.body.rotation.set(this.now.x * up + idle * 0.004 * Math.sin(this.t * 0.7), 0, this.now.y * up + idle * 0.004 * Math.sin(this.t * 0.53)); this.rods.forEach((f, i) => { f.children[2]!.position.y = lerp(0.1, 0.17, this.rise) + (i < 2 ? -this.now.x * 0.5 : this.now.x * 0.4); });
  }
  dispose(): void { this.gone = true; }
}
/** Makes one mesh of everything that has the same material and never moves on its own. What does is marked `loose`, and is welded by itself. */
function weld(root: THREE.Object3D): void {
  root.updateMatrixWorld(true); const home = root.matrixWorld.clone().invert(), by = new Map<THREE.Material, THREE.Mesh[]>(), look = (o: THREE.Object3D): void => { for (const c of [...o.children]) { if (c.userData.loose) { weld(c); continue; } const m = c as THREE.Mesh; if (m.isMesh && m.castShadow && !Array.isArray(m.material) && !c.children.length) { const l = by.get(m.material); if (l) l.push(m); else by.set(m.material, [m]); } else look(c); } }; look(root);
  for (const [mat, l] of by) { if (l.length < 2) continue; const map = !!((mat as THREE.MeshStandardMaterial).map ?? (mat as THREE.MeshStandardMaterial).bumpMap), parts = l.map((m) => { const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(home, m.matrixWorld)); if (!map) g.deleteAttribute("uv"); return g; }), one = mergeGeometries(parts); for (const g of parts) g.dispose(); if (!one) continue; for (const m of l) { m.removeFromParent(); m.geometry.dispose(); } const q = new THREE.Mesh(one, mat); q.castShadow = q.receiveShadow = true; root.add(q); }
}
/** Threads over and under each other, for a cushion. */
let woven: THREE.CanvasTexture | null = null;
function cloth(): THREE.CanvasTexture { if (woven) return woven; const t = (woven = drawn(64, 64, (c) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const over = (x + y) % 2; for (let k = 0; k < 4; k++) { const v = over ? 150 + 100 * Math.sin(((k + 0.5) / 4) * Math.PI) : 60 + 90 * Math.sin(((k + 0.5) / 4) * Math.PI); c.fillStyle = `rgb(${v},${v},${v})`; if (over) c.fillRect(x * 4, y * 4 + k, 4, 1); else c.fillRect(x * 4 + k, y * 4, 1, 4); } } })); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 6); return t; }
/** A letter, a number and a lot of time. */
function scratched(): THREE.CanvasTexture {
  return drawn(256, 640, (c) => { c.save(); c.translate(128, 330); c.rotate(-Math.PI / 2); c.strokeStyle = "#d3d7e0"; c.lineCap = "round"; const cut = (p: [number, number][], w = 5): void => { for (let k = 0; k < 3; k++) { c.lineWidth = w - k * 1.4; c.globalAlpha = 0.55 + k * 0.2; c.beginPath(); p.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x + Math.sin(i * 7 + k * 3) * 2.2, y + Math.cos(i * 5 + k * 2) * 2.2)); c.stroke(); } }; cut([[-190, -58], [-104, -62]]); cut([[-148, -60], [-151, 4], [-146, 62]]); cut([[-84, 58], [-83, 60]], 8); cut([[-28, -34], [-14, -58], [14, -56], [20, -30], [-4, 8], [-32, 58], [26, 55]]); cut([[62, -34], [82, -60], [80, 2], [84, 60]]); cut([[118, 66], [196, 40]], 3); c.restore(); });
}
