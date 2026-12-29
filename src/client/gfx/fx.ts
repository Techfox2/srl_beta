/** What the cars leave in the air and on the road: smoke, dust, spray, sparks, rubber, shards. */
import * as THREE from "three";
import type { Floor } from "./spare.ts";
import { clamp01 } from "../../sim/math.ts";
import type { Mood } from "./env.ts";
import { SPLASH } from "./looks.ts";
import { lean } from "../path.ts";

const QUAD = new THREE.PlaneGeometry(1, 1);
/** A ring of camera-facing sprites, moved on the CPU, drawn in one call. */
class Sprites {
  readonly mesh: THREE.Mesh; private n: number; private at = 0; readonly pos: Float32Array; readonly vel: Float32Array; readonly dat: Float32Array; readonly col: Float32Array;
  private life: Float32Array; private span: Float32Array; private size: Float32Array; private grow: Float32Array; private alpha: Float32Array; private drag: Float32Array; private grav: Float32Array; live = 0;
  private aP: THREE.InstancedBufferAttribute; private aD: THREE.InstancedBufferAttribute; private aC: THREE.InstancedBufferAttribute; private aV: THREE.InstancedBufferAttribute;
  constructor(n: number, add: boolean, stretch: boolean) {
    this.n = n; const F = (k: number) => new Float32Array(n * k); this.pos = F(3); this.vel = F(3); this.dat = F(4); this.col = F(3); this.life = F(1); this.span = F(1); this.size = F(1); this.grow = F(1); this.alpha = F(1); this.drag = F(1); this.grav = F(1);
    const g = new THREE.InstancedBufferGeometry(); g.index = QUAD.index; g.setAttribute("position", QUAD.attributes.position!); g.setAttribute("uv", QUAD.attributes.uv!);
    const mk = (a: Float32Array, k: number, name: string) => { const q = new THREE.InstancedBufferAttribute(a, k); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, q); return q; };
    this.aP = mk(this.pos, 3, "iP"); this.aV = mk(this.vel, 3, "iV"); this.aD = mk(this.dat, 4, "iD"); this.aC = mk(this.col, 3, "iC"); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: {},
      vertexShader: /* glsl */ `attribute vec3 iP,iV,iC; attribute vec4 iD; varying vec2 vU; varying vec4 vC; varying float vR;
void main(){ vU=uv*2.-1.; vC=vec4(iC,iD.y); vR=iD.z; vec4 c=modelViewMatrix*vec4(iP,1.); if(iD.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
${stretch ? "vec3 v=(modelViewMatrix*vec4(iV,0.)).xyz; float l=length(v.xy)+1e-4; vec2 d=v.xy/l; float len=iD.x+min(1.4,length(iV)*.022); c.xy+=d*position.y*len+vec2(-d.y,d.x)*position.x*iD.x;" : "float a=iD.z; mat2 r=mat2(cos(a),-sin(a),sin(a),cos(a)); c.xy+=r*position.xy*iD.x;"}
gl_Position=projectionMatrix*c; }`,
      fragmentShader: /* glsl */ `varying vec2 vU; varying vec4 vC; varying float vR;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ float r=length(vU); if(r>1.) discard; ${add ? "float a=pow(1.-r,1.6); gl_FragColor=vec4(vC.rgb*a*vC.a,0.);" : "float q=n(vU*1.6+vR*9.)*.6+n(vU*3.7+vR*5.)*.4; float a=smoothstep(1.,.15,r+(.55-q)*.75)*vC.a; gl_FragColor=vec4(vC.rgb*(.75+.5*q),a);"} }` });
    if (add) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = add ? 7 : 6;
  }
  put(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, life: number, alpha: number, c: readonly number[], drag = 1, grav = 0): void {
    const i = this.at; this.at = (i + 1) % this.n; const k = i * 3; this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z; this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz; this.col[k] = c[0]!; this.col[k + 1] = c[1]!; this.col[k + 2] = c[2]!;
    this.size[i] = size; this.grow[i] = grow; this.life[i] = this.span[i] = life; this.alpha[i] = alpha; this.drag[i] = drag; this.grav[i] = grav; this.dat[i * 4 + 2] = Math.random() * 6.28;
  }
  step(dt: number, floor: number): void {
    this.live = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * 4; if (this.life[i]! <= 0) { this.dat[o] = 0; continue; } this.live++; this.life[i]! -= dt; const k = i * 3, f = clamp01(this.life[i]! / this.span[i]!), dr = Math.exp(-this.drag[i]! * dt);
      this.vel[k]! *= dr; this.vel[k + 1] = this.vel[k + 1]! * dr - this.grav[i]! * dt; this.vel[k + 2]! *= dr;
      this.pos[k]! += this.vel[k]! * dt; this.pos[k + 1]! += this.vel[k + 1]! * dt; this.pos[k + 2]! += this.vel[k + 2]! * dt;
      if (this.grav[i]! > 0 && this.pos[k + 1]! < floor) { this.pos[k + 1] = floor; this.vel[k + 1] = Math.abs(this.vel[k + 1]!) * 0.4; }
      this.size[i]! += this.grow[i]! * dt; this.dat[o] = this.size[i]!; this.dat[o + 1] = this.alpha[i]! * f * Math.min(1, (this.span[i]! - this.life[i]!) * 14 + 0.25);
    }
    this.aP.needsUpdate = this.aV.needsUpdate = this.aD.needsUpdate = this.aC.needsUpdate = true;
  }
  clear(): void { this.life.fill(0); }
}

const hex = (h: string, k = 1): [number, number, number] => { const c = new THREE.Color(h); return [c.r * k, c.g * k, c.b * k]; };
const SPARK = [3.4, 1.5, 0.45] as const, SPLASHES = SPLASH.map((q) => hex(q, 2.2));

export class Fx {
  readonly group = new THREE.Group(); private smoke: Sprites; private glow: Sprites; readonly air: [number, number, number]; private wet: boolean;
  private skidGeo = new THREE.BufferGeometry(); private skidPos: Float32Array; private skidA: Float32Array; private skidAt = 0; private last = new Map<number, [number, number, number, number, number, number]>(); private skidN: number;
  private blob: THREE.InstancedMesh; private rain: THREE.LineSegments | null = null; private rainU = { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() } }; private motes: THREE.Points; private moteU = { uC: { value: new THREE.Vector3() }, uA: { value: 0 } };
  floor = 0;

  constructor(mood: Mood, cars: number, detail: number) {
    this.wet = mood.wet; const l = 0.16 + mood.ambient * 0.18 + mood.keyI * 0.035, t = new THREE.Color(mood.horizon).lerp(new THREE.Color("#ffffff"), 0.6); this.air = [t.r * l, t.g * l, t.b * l];
    this.smoke = new Sprites(Math.round(700 * detail + 200), false, false); this.glow = new Sprites(Math.round(600 * detail + 200), true, true); this.group.add(this.smoke.mesh, this.glow.mesh);
    // Rubber on the road.
    const n = (this.skidN = Math.round(3500 * detail + 700)); this.skidPos = new Float32Array(n * 12); this.skidA = new Float32Array(n * 4); const idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    this.skidGeo.setAttribute("position", new THREE.BufferAttribute(this.skidPos, 3).setUsage(THREE.DynamicDrawUsage)); this.skidGeo.setAttribute("aA", new THREE.BufferAttribute(this.skidA, 1).setUsage(THREE.DynamicDrawUsage)); this.skidGeo.setIndex(new THREE.BufferAttribute(idx, 1));
    const sk = new THREE.Mesh(this.skidGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: "attribute float aA; varying float vA; void main(){ vA=aA; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying float vA; void main(){ gl_FragColor=vec4(vec3(.008),vA); }" })); sk.frustumCulled = false; sk.renderOrder = 1; this.group.add(sk);
    // Soft contact shadow: sits the car on the road whatever the light does.
    /* It rides along with the car, so where it lies the streaks of the road are left out, like on the car itself. */ const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...(lean ? {} : { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }), polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, vertexShader: "varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }", fragmentShader: "varying vec2 vU; void main(){ /* The sides of the car are at .74 and .80: it has to be dark up to there, or it floats. */ vec2 q=abs(vU); float d=length(max(q-vec2(.62,.735),0.)*vec2(2.63,4.6)); d=1.-min(1.,d); gl_FragColor=vec4(vec3(0.),.93*d*d*(3.-2.*d)); }" });
    this.blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), bm, Math.max(1, cars)); this.blob.frustumCulled = false; this.blob.renderOrder = 2; this.group.add(this.blob);
    const box = 26, N = this.wet ? 5200 : 0;
    if (N) {
      const p = new Float32Array(N * 6), a = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const x = Math.random() * box, y = Math.random() * box, z = Math.random() * box; p.set([x, y, z, x, y, z], i * 6); a[i * 2 + 1] = 1; }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("aE", new THREE.BufferAttribute(a, 1));
      this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.rainU, vertexShader: `attribute float aE; uniform float uT; uniform vec3 uC,uV; varying float vA; void main(){ vec3 w=vec3(1.5,-21.,.8); vec3 p=position+w*uT; p=mod(p-uC,${box}.)-${box / 2}.+uC; vec3 rel=(w-uV)*.016; p+=rel*aE; vec4 q=viewMatrix*vec4(p,1.); vA=(aE<.5?.0:.34)*smoothstep(13.,5.,length(p-uC))*smoothstep(.6,2.,-q.z); gl_Position=projectionMatrix*q; }`, fragmentShader: "varying float vA; void main(){ gl_FragColor=vec4(.62,.72,.82,vA); }" })); this.rain.frustumCulled = false; this.rain.renderOrder = 9; this.group.add(this.rain);
    }
    // Motes of light hanging in the simulated air: at 300 km/h they are most of what you feel.
    const M = 420, mp = new Float32Array(M * 3), mc = new Float32Array(M * 3); for (let i = 0; i < M; i++) { mp.set([Math.random() * 60, Math.random() * 14, Math.random() * 60], i * 3); mc.set(hex(SPLASH[i % 6]!), i * 3); }
    const mg = new THREE.BufferGeometry(); mg.setAttribute("position", new THREE.BufferAttribute(mp, 3)); mg.setAttribute("aC", new THREE.BufferAttribute(mc, 3));
    this.motes = new THREE.Points(mg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.moteU, vertexShader: "attribute vec3 aC; uniform vec3 uC; varying vec3 vC; void main(){ vec3 p=position; p.xz=mod(p.xz-uC.xz,60.)-30.+uC.xz; p.y+=uC.y-2.; float d=length(p-uC); vC=aC*smoothstep(30.,12.,d)*smoothstep(1.,4.,d); vec4 q=viewMatrix*vec4(p,1.); gl_PointSize=clamp(26./-q.z,1.,5.); gl_Position=projectionMatrix*q; }", fragmentShader: "varying vec3 vC; uniform float uA; void main(){ float r=length(gl_PointCoord*2.-1.); gl_FragColor=vec4(vC*uA*smoothstep(1.,.2,r),0.); }" })); this.motes.frustumCulled = false; this.motes.renderOrder = 7; this.group.add(this.motes);
  }
  /** The soft one, on the road under a car. `f` is that road, `z` the middle of the car. */ shadow(i: number, m: THREE.Matrix4, hx: number, hz: number, f: Floor, show: boolean, z = 0): void { const w = show ? hx * 2.7 : 0, l = hz * 2.5; M4.set(w, 0, 0, 0, f.x * w, 1, f.z * l, f.h + 0.03 + f.z * z, 0, 0, l, z, 0, 0, 0, 1).premultiply(m); this.blob.setMatrixAt(i, M4); this.blob.instanceMatrix.needsUpdate = true; }
  /** Lays rubber under a tyre. key identifies the wheel; strength 0 lifts it. */
  skid(key: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, half: number, a: number): void {
    if (a < 0.03) { this.last.delete(key); return; }
    const p = this.last.get(key), cur: [number, number, number, number, number, number] = [x - rx * half, y - ry * half + 0.012, z - rz * half, x + rx * half, y + ry * half + 0.012, z + rz * half];
    if (p) { const d = Math.hypot(cur[0] - p[0], cur[2] - p[2]); if (d < 0.25) return; if (d < 6) { const i = this.skidAt; this.skidAt = (i + 1) % this.skidN; this.skidPos.set([...p, ...cur], i * 12); this.skidA.fill(Math.min(0.75, a), i * 4, i * 4 + 4); this.fresh++; } }
    this.last.set(key, cur);
  }
  private dirty = false; /** Pieces of rubber since the last picture. */ private fresh = 0;
  tyreSmoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, k: number): void { const a = this.air; this.smoke.put(x, y + 0.15, z, vx * 0.25 + (Math.random() - 0.5) * 1.5, vy * 0.2 + 0.7 + Math.random(), vz * 0.25 + (Math.random() - 0.5) * 1.5, 0.28, 1.1 + k * 1.5, 0.45 + k * 0.8, 0.07 + k * 0.2, [a[0] * 1.9, a[1] * 1.9, a[2] * 1.95], 1.6); }
  /** What rises from a car that has burnt: dark at the bottom, and it takes its time. */
  plume(x: number, y: number, z: number): void { const a = this.air, k = 0.18 + Math.random() * 0.22; this.smoke.put(x + (Math.random() - 0.5) * 0.9, y + 0.3, z + (Math.random() - 0.5) * 0.9, 0.7 + (Math.random() - 0.5) * 0.7, 2.6 + Math.random() * 1.5, 0.3 + (Math.random() - 0.5) * 0.7, 0.7, 1.5, 4.5 + Math.random() * 2, 0.34, [a[0] * k, a[1] * k, a[2] * k], 0.12); }
  dust(x: number, y: number, z: number, vx: number, vz: number, c: readonly number[], k = 1): void { this.smoke.put(x, y + 0.1, z, vx * 0.35 + (Math.random() - 0.5) * 3, 1 + Math.random() * 2.2, vz * 0.35 + (Math.random() - 0.5) * 3, 0.4, 2.3, 0.6 + Math.random() * 0.5, 0.3 * k, c, 1.4); }
  spray(x: number, y: number, z: number, vx: number, vz: number, k: number): void { const a = this.air; this.smoke.put(x, y + 0.2, z, vx * 0.62 + (Math.random() - 0.5) * 3, 1.6 + Math.random() * 2.4, vz * 0.62 + (Math.random() - 0.5) * 3, 0.6, 5.5, 0.55 + Math.random() * 0.4, 0.2 * k, [a[0] * 1.3, a[1] * 1.45, a[2] * 1.6], 2.2); }
  sparks(x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number, spread = 5): void { for (let i = 0; i < n; i++) { const r = () => (Math.random() - 0.5) * spread; this.glow.put(x, y, z, vx * 0.7 + r(), vy * 0.4 + Math.random() * spread * 0.7, vz * 0.7 + r(), 0.035 + Math.random() * 0.03, 0, 0.25 + Math.random() * 0.6, 1, SPARK, 0.7, 9.8); } }
  shards(x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number): void { for (let i = 0; i < n; i++) { const r = () => (Math.random() - 0.5) * 9; this.smoke.put(x, y, z, vx * 0.75 + r(), Math.random() * 5 + vy, vz * 0.75 + r(), 0.05 + Math.random() * 0.13, 0, 1 + Math.random(), 1.2, Math.random() < 0.5 ? [0.02, 0.02, 0.025] : [0.3, 0.32, 0.35], 0.5, 9.8); } }
  splash(x: number, y: number, z: number, n: number, speed: number, vx = 0, vz = 0): void { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, e = Math.random() * 1.2, s = speed * (0.3 + Math.random()); this.glow.put(x, y, z, vx + Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, vz + Math.sin(a) * Math.cos(e) * s, 0.06 + Math.random() * 0.1, 0, 0.4 + Math.random() * 0.9, 1, SPLASHES[i % 6]!, 1.5, 2); } }
  step(dt: number, time: number, cam: THREE.Vector3, vel: THREE.Vector3, moteLevel: number): void {
    this.smoke.step(dt, this.floor); this.glow.step(dt, this.floor); this.rainU.uT.value = time % 500; this.rainU.uC.value.copy(cam); this.rainU.uV.value.copy(vel); this.moteU.uC.value.copy(cam); this.moteU.uA.value = moteLevel; this.motes.visible = moteLevel > 0.01;
    if (this.dirty || this.fresh) { /* Only the new pieces go to the graphics chip, not the whole road. */
      const P = this.skidGeo.attributes.position as THREE.BufferAttribute, A = this.skidGeo.attributes.aA as THREE.BufferAttribute, n = Math.min(this.fresh, this.skidN), from = this.skidAt - n, all = this.dirty || n === this.skidN;
      if (all) { P.clearUpdateRanges(); A.clearUpdateRanges(); } for (const [a, b] of all ? [[0, this.skidN]] as const : from < 0 ? [[0, this.skidAt], [this.skidN + from, this.skidN]] as const : [[from, this.skidAt]] as const) if (b > a) { P.addUpdateRange(a * 12, (b - a) * 12); A.addUpdateRange(a * 4, (b - a) * 4); }
      P.needsUpdate = A.needsUpdate = true; this.dirty = false; this.fresh = 0;
    }
  }
  clear(): void { this.smoke.clear(); this.glow.clear(); this.skidA.fill(0); this.last.clear(); this.dirty = true; }
  dispose(): void { this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); this.blob.dispose(); }
}
const M4 = new THREE.Matrix4();
