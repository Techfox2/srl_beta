/** The people of the opening, in their own clothes: Dad and Mum on the sofa, Gus from the tyres, the doctor, the man at the microphone. Made by tools/people/cast.py.
 * They breathe, blink, look at each other, and while a line of theirs is spoken their mouth moves with it. */
import * as THREE from "three";
import { readBag, type Bag } from "./bag.ts";
import { BONE, EYES, eyeMaterial, hairMaterial, PARENT, picture, plain, skinMaterial, strandMaterial, type Uniforms } from "./people.ts";
import type { Speech } from "./speech.ts";

type P3 = [number, number, number];
interface CastMeta { joints: P3[]; eyes: P3; hair: number }
export type Role = "dad" | "mum" | "doctor" | "gus" | "voice";
/** Hair and eyes are colours, everything else is in the files. sheen: how smooth the cloth is. */
const LOOKS: Record<Role, { tint: string; eyes: number; stubble: number; cloth: number; shoes: number; dye?: string }> = {
  dad: { tint: "#4b3a2c", eyes: 4, stubble: 0.55, cloth: 0.92, shoes: 0.6 }, mum: { tint: "#6b4025", eyes: 2, stubble: 0.35, cloth: 0.92, shoes: 0.5 }, doctor: { tint: "#1d1613", eyes: 0, stubble: 0.35, cloth: 0.88, shoes: 0.4 }, gus: { tint: "#8d8a86", eyes: 1, stubble: 0.7, cloth: 0.9, shoes: 0.6 }, voice: { tint: "#77706a", eyes: 5, stubble: 0.3, cloth: 0.8, shoes: 0.35 },
};
/** What a face can do, in the order of the files. */
const DOES = ["blink", "smile", "open", "round", "brows", "worry"] as const; type Does = (typeof DOES)[number];

const bags = new Map<Role, Promise<Bag<CastMeta>>>(); const files = import.meta.glob("../assets/people/cast-*.bin", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const bag = (r: Role): Promise<Bag<CastMeta>> => { let b = bags.get(r); if (!b) { b = readBag<CastMeta>(files[`../assets/people/cast-${r}.bin`]!); b.catch(() => bags.delete(r)); bags.set(r, b); } return b; };
const buf = (a: Float32Array | Uint8Array | Int16Array | Uint16Array, k: number, norm = false) => new THREE.BufferAttribute(a, k, norm);
function geometry(B: Bag<CastMeta>, id: string): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), p = B.f(`${id}.p`), n = p.length / 3, xy = B.f(`${id}.n`), N = new Float32Array(n * 3), ao = B.b(`${id}.ao`), k = B.has(`${id}.k`) ? B.b(`${id}.k`) : null, A = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { let x = xy[i * 2]!, y = xy[i * 2 + 1]!; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const t = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = t; } const l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l; A[i * 2] = ao[i]! / 63; A[i * 2 + 1] = k ? k[i]! / 255 : 0; }
  g.setAttribute("position", buf(p, 3)); g.setAttribute("normal", buf(N, 3)); g.setAttribute("uv", buf(B.f(`${id}.uv`), 2)); g.setAttribute("aAo", buf(A, 2)); g.setAttribute("skinIndex", buf(B.b(`${id}.bi`), 4)); g.setAttribute("skinWeight", buf(B.b(`${id}.bw`), 4, true));
  if (B.has(`${id}.r`)) g.setAttribute("aFace", buf(B.f(`${id}.r`), 3)); if (B.has(`${id}.t`)) g.setAttribute("aT", buf(B.f(`${id}.t`), 3)); if (B.has(`${id}.rim`)) g.setAttribute("aRim", buf(B.b(`${id}.rim`), 1, true));
  const does = DOES.filter((d) => B.has(`${id}.${d}`)); if (does.length) { const none = new Float32Array(n * 3); g.morphAttributes.position = DOES.map((d) => buf(does.includes(d) ? B.f(`${id}.${d}`) : none, 3)); g.morphTargetsRelative = true; } g.setIndex(buf(B.i(`${id}.i`), 1)); return g;
}
const TMP = new THREE.Vector3(), TMP2 = new THREE.Vector3(), QT = new THREE.Quaternion();
/** One of them. Stands or sits in their own place, face towards -z, the soles at 0. */
export class Actor {
  readonly group = new THREE.Group(); readonly U: Uniforms; readonly bones: THREE.Bone[] = []; readonly ready: Promise<void>; /** World direction of the main lamp. */ readonly key = new THREE.Vector3(0.4, 0.6, -0.7).normalize();
  /** What they feel, 0..1; the face follows by itself. */ mood = 0; worry = 0; brows = 0; /** How far they are leaning in, 0..1. */ lean = 0;
  /** Asks how loud they are right now, 0..1. Unset: they listen to their own voice, see `says`. */ private speech: Speech | null = null; private meshes: THREE.SkinnedMesh[] = []; private skeleton: THREE.Skeleton | null = null; private t = Math.random() * 20; private nextBlink = 1.2; private lid = 0; private yaw = 0; private pitch = 0; private open = 0; private round = 0; private smile = 0; private sad = 0; private up = 0; private beat = 0; private nod = 0; private meta: CastMeta | null = null; gone = false; /** 1: eyes shut. */ shut = 0;
  readonly role: Role;
  constructor(role: Role) {
    this.role = role;
    const L = LOOKS[role]; this.U = { uTone: { value: new THREE.Color(1, 1, 1) }, uHairC: { value: new THREE.Color(L.tint) }, /* Seen from close by, in the light of a room, an eye is darker than the colour one gives it a name for. */ uIris: { value: new THREE.Color(EYES[L.eyes]!).multiplyScalar(0.3) }, uGaze: { value: new THREE.Vector2() }, uKey: { value: this.key }, uKeyI: { value: 0.9 }, uStubble: { value: L.stubble }, uLit: { value: 1 }, uMouth: { value: 0.1 } }; this.ready = this.build().catch((e) => { console.warn("Cast", role, e); });
  }
  private async build(): Promise<void> {
    const r = this.role, L = LOOKS[r], B = await bag(r), M = B.meta, pic = (n: string, c = true) => picture(`cast-${r}-${n}.webp`, c), [skin, cloth, clothn, shoes, teeth, tongue, brows, eye, hair] = await Promise.all([pic("skin"), pic("cloth"), pic("clothn", false).catch(() => null), pic("shoes"), picture("cast-teeth.webp", true), picture("cast-tongue.webp", true), picture("brows.webp", false), picture("eye.webp", true), M.hair >= 0 ? picture(`hair${M.hair}.webp`, false) : null]); if (this.gone) return; this.meta = M;
    M.joints.forEach(() => this.bones.push(new THREE.Bone())); M.joints.forEach((p, i) => { const q = PARENT[i]!; if (q < 0) this.bones[i]!.position.set(...p); else { const o = M.joints[q]!; this.bones[i]!.position.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]); this.bones[q]!.add(this.bones[i]!); } }); this.group.add(this.bones[0]!); this.group.updateMatrixWorld(true); this.bones[0]!.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.group.matrixWorld).invert(); this.skeleton = new THREE.Skeleton(this.bones, this.bones.map((b) => new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld).invert()));
    const U = this.U, list: [string, THREE.Material][] = [["skin", skinMaterial(U, skin)], ["eyes", eyeMaterial(U, eye)], ["brow", strandMaterial(U, brows, false)], ["lashes", strandMaterial(U, brows, true)], ["teeth", plain({ map: teeth, roughness: 0.3 }, U, true)], ["tongue", plain({ map: tongue, roughness: 0.35 }, U, true)], ["cloth", plain({ map: cloth, normalMap: clothn, roughness: L.cloth, side: THREE.DoubleSide }, U)], ["shoes", plain({ map: shoes, roughness: L.shoes }, U)]];
    if (hair) { list.push(["hair", hairMaterial(U, hair, false, false)], ["hair", hairMaterial(U, hair, false, true)]); } const geo = new Map<string, THREE.BufferGeometry>();
    this.meshes = list.map(([id, m]) => { let g = geo.get(id); if (!g) geo.set(id, (g = geometry(B, id))); const o = new THREE.SkinnedMesh(g, m), thin = m.transparent; o.name = id; o.frustumCulled = false; o.castShadow = !thin && id !== "teeth" && id !== "tongue"; o.receiveShadow = !thin || id === "hair"; o.renderOrder = thin ? (id === "hair" ? 2 : 1) : 0; this.group.add(o); o.bind(this.skeleton!, new THREE.Matrix4()); return o; });
  }
  get there(): boolean { return this.meshes.length > 0; }
  /** Where the eyes are, in world space. */
  face(o = new THREE.Vector3()): THREE.Vector3 { const e = this.meta?.eyes ?? [0, 1.6, 0]; return this.group.localToWorld(o.set(e[0], e[1], e[2] - 0.08)); }
  /** From now on the mouth moves with this line, until it is over. */
  says(s: Speech | null): void { this.speech = s; }
  update(dt: number, look: THREE.Vector3 | null): void {
    if (!this.there) return; const t = (this.t += dt), B = this.bones, br = Math.sin(t * 1.45), s = this.speech?.(dt) ?? null, loud = s ? s.loud : 0, near = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-dt * k));
    this.open = near(this.open, loud, loud > this.open ? 30 : 20); this.round = near(this.round, s ? s.round * Math.min(1, loud * 2.2) : 0, 14); this.smile = near(this.smile, this.mood * (s ? 0.6 : 1), 4); this.sad = near(this.sad, this.worry, 3); this.beat = near(this.beat, s ? Math.min(1, loud * 1.6) : 0, 5); this.up = near(this.up, this.brows + this.beat * 0.35 * (0.5 + 0.5 * Math.sin(t * 1.9)), 5); (this.U.uMouth!.value as number) = 0.05 + this.open * 0.5;
    // While they talk, the head and the hands take part.
    this.nod = near(this.nod, this.beat * (Math.sin(t * 3.1) * 0.6 + Math.sin(t * 5.3 + 1) * 0.4), 9); const g1 = this.beat * (0.5 + 0.5 * Math.sin(t * 2.3)), g2 = this.beat * (0.5 + 0.5 * Math.sin(t * 1.7 + 2));
    B[BONE.chest]!.rotation.set(br * 0.007 + this.lean * 0.10, this.beat * Math.sin(t * 0.9) * 0.03, 0); B[BONE.spine]!.rotation.set(-br * 0.003 + this.lean * 0.12, 0, Math.sin(t * 0.41) * 0.006); B[BONE.clavL]!.rotation.z = -br * 0.009; B[BONE.clavR]!.rotation.z = br * 0.009; B[BONE.foreR]!.rotation.set(-g1 * 0.22, 0, g1 * 0.06); B[BONE.handR]!.rotation.set(-g1 * 0.14, 0, g1 * 0.20); B[BONE.foreL]!.rotation.set(-g2 * 0.10, 0, -g2 * 0.03); B[BONE.handL]!.rotation.set(-g2 * 0.08, 0, 0);
    let ty = Math.sin(t * 0.33) * 0.05 + Math.sin(t * 0.87) * 0.02, tp = Math.sin(t * 0.49 + 2) * 0.02; if (look) { this.face(TMP); TMP2.copy(look).sub(TMP); TMP2.applyQuaternion(this.group.getWorldQuaternion(QT).invert()); ty = Math.max(-1.15, Math.min(1.15, Math.atan2(-TMP2.x, -TMP2.z))) + ty * 0.4; tp = Math.max(-0.45, Math.min(0.45, Math.atan2(TMP2.y, Math.hypot(TMP2.x, TMP2.z)))) + tp * 0.5; }
    const e = 1 - Math.exp(-dt * 4.2), hy = ty * 0.82, hp = tp * 0.7; this.yaw += (hy - this.yaw) * e; this.pitch += (hp - this.pitch) * e; (this.U.uGaze!.value as THREE.Vector2).set(Math.max(-0.075, Math.min(0.075, (ty - this.yaw) * 0.16 + Math.sin(t * 1.3) * Math.sin(t * 0.7) * 0.006)), Math.max(-0.05, Math.min(0.05, (tp - this.pitch) * 0.12)));
    B[BONE.neck]!.rotation.set(this.pitch * 0.4 + this.nod * 0.012, this.yaw * 0.4, 0, "YXZ"); B[BONE.head]!.rotation.set(this.pitch * 0.6 + this.nod * 0.035, this.yaw * 0.6, Math.sin(t * 0.37) * 0.012 + this.nod * 0.014 + this.sad * 0.03, "YXZ");
    this.nextBlink -= dt; if (this.nextBlink < 0) { this.nextBlink = 1.4 + Math.random() * 3.8; this.lid = 1; } this.lid = Math.max(0, this.lid - dt * 7); const lid = Math.max(this.shut, Math.sin(Math.min(1, this.lid) * Math.PI)), v: Record<Does, number> = { blink: lid, smile: this.smile, open: this.open * 0.62, round: this.round, brows: this.up, worry: this.sad };
    for (const m of this.meshes) if (m.morphTargetInfluences?.length) DOES.forEach((d, i) => { m.morphTargetInfluences![i] = v[d]; });
  }
  dispose(): void { this.gone = true; const g = new Set<THREE.BufferGeometry>(); for (const m of this.meshes) { g.add(m.geometry); (m.material as THREE.Material).dispose(); } g.forEach((x) => x.dispose()); this.skeleton?.dispose(); this.group.removeFromParent(); }
}
