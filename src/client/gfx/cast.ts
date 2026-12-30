/** The people of the opening: Dad and Mum on the sofa, Gus from the tyres, the doctor, the man at the microphone. Cartoon figures, solid from every side, made by tools/people/toon.py.
 * They breathe, blink, look at each other, and while a line of theirs is spoken their mouth moves with it. */
import * as THREE from "three";
import { readBag, type Bag } from "./bag.ts";
import { BONE, PARENT, type Uniforms } from "./people.ts";
import type { Speech } from "./speech.ts";

type P3 = [number, number, number];
interface CastMeta { joints: P3[]; eyes: P3 }
export type Role = "dad" | "mum" | "doctor" | "gus" | "voice";
/** Every other colour is in the files. */
const EYES: Record<Role, string> = { dad: "#4f82b0", mum: "#5f8f4e", doctor: "#7a4a2a", gus: "#6e3f1e", voice: "#6d93ad" };
/** What a face can do, in the order of the files. Lids slide round the ball of the eye, and a straight line would cut through it: `half` is where they are on the way. */
export const DOES = ["blink", "smile", "open", "round", "brows", "worry", "half"] as const; type Does = (typeof DOES)[number];

const bags = new Map<Role, Promise<Bag<CastMeta>>>(); const files = import.meta.glob("../assets/people/cast-*.bin", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const bag = (r: Role): Promise<Bag<CastMeta>> => { let b = bags.get(r); if (!b) { b = readBag<CastMeta>(files[`../assets/people/cast-${r}.bin`]!); b.catch(() => bags.delete(r)); bags.set(r, b); } return b; };
const buf = (a: Float32Array | Uint8Array | Int16Array | Uint16Array, k: number, norm = false) => new THREE.BufferAttribute(a, k, norm);
/** The way the skin looks at every point when it has moved by `d`. */
function facing(p: Float32Array, d: Float32Array | null, i: Uint16Array): Float32Array {
  const q = d ? p.map((v, k) => v + d[k]!) : p, n = new Float32Array(p.length); for (let t = 0; t < i.length; t += 3) { const a = i[t]! * 3, b = i[t + 1]! * 3, c = i[t + 2]! * 3, x = q[b]! - q[a]!, y = q[b + 1]! - q[a + 1]!, z = q[b + 2]! - q[a + 2]!, u = q[c]! - q[a]!, v = q[c + 1]! - q[a + 1]!, w = q[c + 2]! - q[a + 2]!, X = y * w - z * v, Y = z * u - x * w, Z = x * v - y * u; for (const k of [a, b, c]) { n[k]! += X; n[k + 1]! += Y; n[k + 2]! += Z; } }
  for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k]!, n[k + 1]!, n[k + 2]!) || 1; n[k]! /= l; n[k + 1]! /= l; n[k + 2]! /= l; } return n;
}
const LINEAR = Uint16Array.from({ length: 256 }, (_, i) => Math.round(65535 * (i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4)));
function geometry(B: Bag<CastMeta>, id: string): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), p = B.f(`${id}.p`), n = p.length / 3, xy = B.f(`${id}.n`), N = new Float32Array(n * 3), ao = B.b(`${id}.ao`), k = B.b(`${id}.k`), A = new Float32Array(n * 2), ix = B.i(`${id}.i`);
  for (let i = 0; i < n; i++) { let x = xy[i * 2]!, y = xy[i * 2 + 1]!; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const t = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = t; } const l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l; A[i * 2] = ao[i]! / 63; A[i * 2 + 1] = k[i]! / 100; }
  g.setAttribute("position", buf(p, 3)); g.setAttribute("normal", buf(N, 3)); g.setAttribute("color", buf(Uint16Array.from(B.b(`${id}.c`), (v) => LINEAR[v]!), 3, true)); g.setAttribute("aAo", buf(A, 2)); g.setAttribute("skinIndex", buf(B.b(`${id}.bi`), 4)); g.setAttribute("skinWeight", buf(B.b(`${id}.bw`), 4, true)); g.setIndex(buf(ix, 1));
  if (DOES.some((d) => B.has(`${id}.${d}`))) { const none = new Float32Array(n * 3), rest = facing(p, null, ix), all = DOES.map((d) => (B.has(`${id}.${d}`) ? B.f(`${id}.${d}`) : none)); g.morphAttributes.position = all.map((d) => buf(d, 3)); if (id === "skin") g.morphAttributes.normal = all.map((d) => buf(facing(p, d, ix).map((v, i) => v - rest[i]!), 3)); g.morphTargetsRelative = true; } return g;
}
/** Skin, hair and cloth: colour and smoothness come with the points. Light creeps a little round the edge (`seep` is its colour there), and against the light there is a thin bright line. */
function soft(U: Uniforms, seep: P3, rim: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.9 }); m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uSeep: { value: new THREE.Vector3(...seep) }, uRim: { value: rim } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aAo; varying vec2 vAo;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAo=aAo;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vAo; uniform vec3 uKey,uSeep; uniform float uKeyI,uLit,uRim;").replace("#include <roughnessmap_fragment>", "float roughnessFactor=vAo.y;")
      .replace("#include <aomap_fragment>", "float sh=clamp(vAo.x,0.,1.); { vec3 bl=mix(vec3(sh),vec3(sqrt(sh)),uSeep); reflectedLight.indirectDiffuse*=bl; reflectedLight.directDiffuse*=mix(.45+.25*uSeep,vec3(1.),smoothstep(.0,.7,sh)); reflectedLight.indirectSpecular*=sh*sh; reflectedLight.directSpecular*=smoothstep(.1,.6,sh); }")
      .replace("#include <opaque_fragment>", /* glsl */ `{ vec3 kl=normalize((viewMatrix*vec4(uKey,0.)).xyz); float nl=dot(normal,kl), wr=max(0.,(nl+.5)/1.5), nv=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.); outgoingLight+=diffuseColor.rgb*uSeep*max(0.,wr*wr-max(nl,0.))*uKeyI*mix(.2,.7,sh)+(diffuseColor.rgb+.04)*uRim*uKeyI*sh*nv*nv*nv; }\noutgoingLight*=uLit;\n#include <opaque_fragment>\ngl_FragColor.a=0.;`);
  }; m.customProgramCacheKey = () => "srl-toon-1"; return m;
}
/** An eye, painted by angle: a big iris that is lighter below, a pupil, one crisp highlight that always sits on the side of the lamp. */
function eyes(U: Uniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.35, envMapIntensity: 0.6 }); m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vD;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvD=normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vD; uniform vec3 uIris; uniform vec2 uGaze; uniform float uLit,uKeyI,uSide; float gHigh;").replace("#include <map_fragment>", /* glsl */ `
{ vec3 d=normalize(vD); vec2 a=uGaze*vec2(6.25,8.3); vec3 c=normalize(vec3(-sin(a.x)*cos(a.y),sin(a.y),-cos(a.x)*cos(a.y))), rt=normalize(cross(c,vec3(0.,1.,0.))), up=cross(rt,c); vec2 q=vec2(dot(d,rt),dot(d,up)); float r=length(d-c), w=fwidth(r)*.8+.004;
  vec3 iris=uIris*mix(1.35,.55,smoothstep(-.34,.40,q.y)); iris*=mix(1.,.80,smoothstep(.30,.24,r)); iris=mix(iris,uIris*.16,smoothstep(.41,.52,r)); vec3 white=vec3(.90,.90,.89)*mix(vec3(.62,.55,.55),vec3(1.),smoothstep(.62,.12,d.y))*mix(vec3(1.),vec3(.86,.74,.72),smoothstep(.55,1.05,length(d.xy)));
  vec3 k=mix(white,iris,smoothstep(.555+w,.555-w,r)); k=mix(k,vec3(.006,.005,.006),smoothstep(.255+w,.255-w,r)); gHigh=smoothstep(.105+w,.105-w,length(q-vec2(.19*uSide,.215))); diffuseColor.rgb=k; }`)
      .replace("#include <opaque_fragment>", "outgoingLight=mix(outgoingLight,vec3(.35+.65*uKeyI),gHigh); outgoingLight*=uLit;\n#include <opaque_fragment>\ngl_FragColor.a=0.;");
  }; m.customProgramCacheKey = () => "srl-toon-eye-1"; return m;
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
    this.U = { uIris: { value: new THREE.Color(EYES[role]) }, uGaze: { value: new THREE.Vector2() }, uKey: { value: this.key }, uKeyI: { value: 0.9 }, uLit: { value: 1 }, uSide: { value: 1 } }; this.ready = this.build().catch((e) => { console.warn("Cast", role, e); });
  }
  private async build(): Promise<void> {
    const B = await bag(this.role), M = B.meta; if (this.gone) return; this.meta = M;
    M.joints.forEach(() => this.bones.push(new THREE.Bone())); M.joints.forEach((p, i) => { const q = PARENT[i]!; if (q < 0) this.bones[i]!.position.set(...p); else { const o = M.joints[q]!; this.bones[i]!.position.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]); this.bones[q]!.add(this.bones[i]!); } }); this.group.add(this.bones[0]!); this.group.updateMatrixWorld(true); this.bones[0]!.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.group.matrixWorld).invert(); this.skeleton = new THREE.Skeleton(this.bones, this.bones.map((b) => new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld).invert()));
    const U = this.U, skin = soft(U, [1, 0.36, 0.22], 0.30), cloth = soft(U, [0.25, 0.25, 0.25], 0.22), list: [string, THREE.Material][] = [["skin", skin], ["hands", skin], ["eyes", eyes(U)], ["brow", cloth], ["teeth", cloth], ["hair", cloth], ["wear", cloth]];
    this.meshes = list.filter(([id]) => B.has(`${id}.p`)).map(([id, m]) => { const o = new THREE.SkinnedMesh(geometry(B, id), m), inside = id === "eyes" || id === "teeth" || id === "brow"; o.name = id; o.frustumCulled = false; o.castShadow = !inside; o.receiveShadow = true; this.group.add(o); o.bind(this.skeleton!, new THREE.Matrix4()); return o; });
  }
  get there(): boolean { return this.meshes.length > 0; }
  /** Where the eyes are, in world space. */
  face(o = new THREE.Vector3()): THREE.Vector3 { const e = this.meta?.eyes ?? [0, 1.6, 0]; return this.group.localToWorld(o.set(e[0], e[1], e[2] - 0.08)); }
  /** From now on the mouth moves with this line, until it is over. */
  says(s: Speech | null): void { this.speech = s; }
  update(dt: number, look: THREE.Vector3 | null): void {
    if (!this.there) return; const t = (this.t += dt), B = this.bones, br = Math.sin(t * 1.45), s = this.speech?.(dt) ?? null, loud = s ? s.loud : 0, near = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-dt * k));
    this.open = near(this.open, loud, loud > this.open ? 30 : 20); this.round = near(this.round, s ? s.round * Math.min(1, loud * 2.2) : 0, 14); this.smile = near(this.smile, this.mood * (s ? 0.6 : 1), 4); this.sad = near(this.sad, this.worry, 3); this.beat = near(this.beat, s ? Math.min(1, loud * 1.6) : 0, 5); this.up = near(this.up, this.brows + this.beat * 0.35 * (0.5 + 0.5 * Math.sin(t * 1.9)), 5);
    // While they talk, the head and the hands take part.
    this.nod = near(this.nod, this.beat * (Math.sin(t * 3.1) * 0.6 + Math.sin(t * 5.3 + 1) * 0.4), 9); const g1 = this.beat * (0.5 + 0.5 * Math.sin(t * 2.3)), g2 = this.beat * (0.5 + 0.5 * Math.sin(t * 1.7 + 2));
    B[BONE.chest]!.rotation.set(br * 0.007 + this.lean * 0.10, this.beat * Math.sin(t * 0.9) * 0.03, 0); B[BONE.spine]!.rotation.set(-br * 0.003 + this.lean * 0.12, 0, Math.sin(t * 0.41) * 0.006); B[BONE.clavL]!.rotation.z = -br * 0.009; B[BONE.clavR]!.rotation.z = br * 0.009; B[BONE.foreR]!.rotation.set(-g1 * 0.22, 0, g1 * 0.06); B[BONE.handR]!.rotation.set(-g1 * 0.14, 0, g1 * 0.20); B[BONE.foreL]!.rotation.set(-g2 * 0.10, 0, -g2 * 0.03); B[BONE.handL]!.rotation.set(-g2 * 0.08, 0, 0);
    let ty = Math.sin(t * 0.33) * 0.05 + Math.sin(t * 0.87) * 0.02, tp = Math.sin(t * 0.49 + 2) * 0.02; if (look) { this.face(TMP); TMP2.copy(look).sub(TMP); TMP2.applyQuaternion(this.group.getWorldQuaternion(QT).invert()); ty = Math.max(-1.15, Math.min(1.15, Math.atan2(-TMP2.x, -TMP2.z))) + ty * 0.4; tp = Math.max(-0.45, Math.min(0.45, Math.atan2(TMP2.y, Math.hypot(TMP2.x, TMP2.z)))) + tp * 0.5; }
    const e = 1 - Math.exp(-dt * 4.2), hy = ty * 0.82, hp = tp * 0.7; this.yaw += (hy - this.yaw) * e; this.pitch += (hp - this.pitch) * e; (this.U.uGaze!.value as THREE.Vector2).set(Math.max(-0.075, Math.min(0.075, (ty - this.yaw) * 0.16 + Math.sin(t * 1.3) * Math.sin(t * 0.7) * 0.006)), Math.max(-0.05, Math.min(0.05, (tp - this.pitch) * 0.12)));
    B[BONE.neck]!.rotation.set(this.pitch * 0.4 + this.nod * 0.012, this.yaw * 0.4, 0, "YXZ"); B[BONE.head]!.rotation.set(this.pitch * 0.6 + this.nod * 0.035, this.yaw * 0.6, Math.sin(t * 0.37) * 0.012 + this.nod * 0.014 + this.sad * 0.03, "YXZ");
    this.nextBlink -= dt; if (this.nextBlink < 0) { this.nextBlink = 1.4 + Math.random() * 3.8; this.lid = 1; } this.lid = Math.max(0, this.lid - dt * 7); const lid = Math.max(this.shut, Math.sin(Math.min(1, this.lid) * Math.PI)), v: Record<Does, number> = { blink: Math.max(0, lid * 2 - 1), half: 1 - Math.abs(lid * 2 - 1), smile: this.smile, open: this.open * 0.62, round: this.round, brows: this.up, worry: this.sad };
    for (const m of this.meshes) if (m.morphTargetInfluences?.length) DOES.forEach((d, i) => { m.morphTargetInfluences![i] = v[d]; });
  }
  dispose(): void { this.gone = true; const g = new Set<THREE.BufferGeometry>(); for (const m of this.meshes) { g.add(m.geometry); (m.material as THREE.Material).dispose(); } g.forEach((x) => x.dispose()); this.skeleton?.dispose(); this.group.removeFromParent(); }
}
