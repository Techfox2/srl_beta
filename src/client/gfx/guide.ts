/** The line on the road: arrows along the best way round, and where the car has to slow down for it. */
import * as THREE from "three";
import { fit } from "../../sim/ai.ts";
import type { Line } from "../../sim/line.ts";
import { clamp01 } from "../../sim/math.ts";
import { at, sample, type Track } from "../../sim/track.ts";
import type { Vehicle } from "../../sim/vehicle.ts";

/** Samples along the line, metres between them, and half the width that is painted, m. */
const N = 96, GAP = 2.6, HALF = 1.15;
/** How much a car at `u` m/s has to give away over the next metres for `want` m/s, m/s². */
const slow = (u: number, want: number): number => Math.max(0, (u * u - want * want) / (2 * GAP));

export class Guide {
  readonly mesh: THREE.Mesh; private readonly t: Track; private readonly line: Line; private readonly pos = new Float32Array(N * 6); private readonly info = new Float32Array(N * 6); private readonly geo = new THREE.BufferGeometry(); private readonly mat: THREE.ShaderMaterial; private readonly how = new Float32Array(N); private mark = -1;
  constructor(t: Track, line: Line) {
    this.t = t; this.line = line;
    const idx: number[] = []; for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute("aI", new THREE.BufferAttribute(this.info, 3).setUsage(THREE.DynamicDrawUsage)); this.geo.setIndex(idx);
    // aI: metres along the road, how hard to brake there, how much shows. The arrows are cut out of the strip, so they bend with the road.
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8, uniforms: { uMark: { value: new THREE.Vector2(-1, 0) }, uFast: { value: 0 } },
      vertexShader: "attribute vec3 aI; varying vec3 vI; varying float vX; void main(){ vI=aI; vX=(float(gl_VertexID%2)*2.-1.)*" + HALF.toFixed(2) + "; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: /* glsl */ `varying vec3 vI; varying float vX; uniform vec2 uMark; uniform float uFast;
void main(){ float s=vI.x, k=vI.y, x=abs(vX), wx=fwidth(vX)*.8+1e-4, ws=fwidth(s)*.8+1e-4;
  // An arrow every 2.6 m. They are longer where the brakes are needed, so the colour is not the only sign. Far away they run together, and so they do at speed: two metres further in every picture, they would seem to run backwards.
  float f=fract((s+x*1.15)/2.6)*2.6, len=mix(.62,1.55,smoothstep(.25,.7,k)), arrow=smoothstep(-ws,ws,f)*smoothstep(-ws,ws,len-f), a=mix(arrow,len/2.6,max(uFast,smoothstep(.7,2.2,ws)))*smoothstep(-wx,wx,.46-x);
  // Where braking starts there is a bar across.
  float bar=uMark.y*smoothstep(-ws,ws,.24-abs(s-uMark.x))*smoothstep(-wx,wx,${(HALF - 0.08).toFixed(2)}-x)*smoothstep(-wx,wx,x-.60);
  vec3 c=mix(mix(vec3(.10,.72,.86),vec3(1.,.60,.06),smoothstep(.12,.38,k)),vec3(1.,.07,.20),smoothstep(.42,.72,k)); a=max(a*vI.z,bar*min(1.,vI.z*1.6)*.9); if(a<.004) discard; gl_FragColor=vec4(mix(c,vec3(1.,.07,.20),bar)*a*1.25,a*.62); }` });
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
  /** all: the whole line, not only where the brakes are needed. */
  update(c: Vehicle, all: boolean, dt: number): void {
    const { t, line: L, pos, info, how } = this, P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, s0 = Math.floor((c.loc.s + 5) / GAP) * GAP, good = Math.max(0.7, Math.min(1.04, fit(c))) * 0.985; let u = Math.max(4, c.vx), mark = -1;
    // What the bends and the brakes allow, not how fast the car usually gets: with a tow or a trick it is faster, and that is no reason to brake.
    // Drives ahead in the mind: on the gas until the bend asks for less, a tenth of a second earlier than the best in the league would brake.
    for (let i = 0; i < N; i++) {
      const s = s0 + i * GAP, here = sample(t, L.m, s) * good, want = Math.min(here, sample(t, L.m, s + u * 0.1) * good), dec = slow(u, want); how[i] = clamp01(dec / 11);
      if (dec > 0) u = Math.max(want, Math.sqrt(Math.max(9, u * u - 2 * GAP * 26))); else { const v = sample(t, L.v, s), free = sample(t, L.v, s + GAP), push = Math.max(1.5, (free * free - v * v) / (2 * GAP)); u = Math.min(want, Math.sqrt(u * u + 2 * GAP * push)); }
    }
    for (let p = 0; p < 2; p++) for (let i = 1; i < N - 1; i++) how[i] = (how[i - 1]! + 2 * how[i]! + how[i + 1]!) / 4;
    for (let i = 0; i < N; i++) {
      const s = s0 + i * GAP, d = sample(t, L.d, s), k = how[i]!, near = clamp01((s - c.loc.s - 6) / 9), show = near * clamp01((N - i) / 26) * (all ? 0.7 + 0.25 * k : clamp01((k - 0.1) / 0.16) * 0.9);
      if (mark < 0 && i > 3 && k > 0.45 && how[i - 1]! <= 0.45) mark = s - GAP * (1 - (0.45 - how[i - 1]!) / Math.max(1e-3, k - how[i - 1]!));
      const o = i * 6; at(t, s, d - HALF, P); pos[o] = P.x; pos[o + 1] = P.y + 0.03; pos[o + 2] = P.z; at(t, s, d + HALF, P); pos[o + 3] = P.x; pos[o + 4] = P.y + 0.03; pos[o + 5] = P.z; info[o] = info[o + 3] = s; info[o + 1] = info[o + 4] = k; info[o + 2] = info[o + 5] = show;
    }
    const fast = clamp01((c.speed - 55) / 40); this.mat.uniforms.uFast!.value = fast * fast * (3 - 2 * fast) * 0.92;
    // The bar moves with the speed, but it does not jump about.
    const m = this.mat.uniforms.uMark!.value as THREE.Vector2; if (mark < 0) m.y = Math.max(0, m.y - dt * 5); else { this.mark = this.mark < 0 || Math.abs(mark - this.mark) > 12 || !m.y ? mark : this.mark + (mark - this.mark) * Math.min(1, dt * 9); m.x = this.mark; m.y = Math.min(1, m.y + dt * 5); }
    this.geo.attributes.position!.needsUpdate = true; this.geo.attributes.aI!.needsUpdate = true;
  }
  dispose(): void { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}
