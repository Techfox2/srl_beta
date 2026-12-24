/**
 * How a car gets onto a road that was empty a moment ago: a beam of particles comes down from the sky, runs out over the ground, and gives the car its shape grain by grain, from the wheels up. Then the outlines
 * light up (carmat.ts draws those), the bodywork closes from the nose to the tail, and the beam thins out until it is gone.
 */
import * as THREE from "three";
import { clamp01, rng, smooth } from "../../sim/math.ts";
import { lean } from "../path.ts";
import type { CarModel } from "./carfile.ts";
import { SPLASH } from "./swarm.ts";

/** Seconds after the beam was called: it touches the ground, the outlines begin to grow, the bodywork begins to close, all is done. */
export const FALL = 0.34, OUTLINE = 0.62, CLOSING = 1.75, DONE = 3.1;
/** How far a car has come at that moment, for `uReveal`: 0 nothing, 1 its outlines, 2 the car. */
export const reveal = (s: number): number => clamp01((s - OUTLINE) / (CLOSING - OUTLINE)) + clamp01((s - CLOSING) / (DONE - CLOSING));
const HIGH = 95;
const targets = new WeakMap<CarModel, Float32Array>();
/** Points spread evenly over the skin of a car, wheels included. The same for every car of a kind. */
function skinOf(S: CarModel, n: number): Float32Array {
  const known = targets.get(S); if (known && known.length === n * 3) return known; const r = rng(7), out = new Float32Array(n * 3), parts: { p: Float32Array; i: ArrayLike<number>; o: [number, number, number]; flip: number }[] = [], L = S.lods[1]!;
  for (const g of [L.paint, L.trim]) parts.push({ p: g.attributes.position!.array as Float32Array, i: g.index!.array, o: [0, 0, 0], flip: 1 }); for (const [w, x, z, q] of [[S.wheelF, S.spec.tf, -S.spec.a, S.spec.rf], [S.wheelR, S.spec.tr, S.spec.b, S.spec.rr]] as const) for (const s of [-1, 1]) parts.push({ p: w[1]!.attributes.position!.array as Float32Array, i: w[1]!.index!.array, o: [s * x, q, z], flip: s });
  const sum: number[] = []; let all = 0; const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), at = (v: THREE.Vector3, q: (typeof parts)[number], k: number): THREE.Vector3 => { const j = q.i[k]! * 3; return v.set(q.p[j]! * q.flip + q.o[0], q.p[j + 1]! + q.o[1], q.p[j + 2]! + q.o[2]); };
  for (const q of parts) for (let k = 0; k < q.i.length; k += 3) { at(A, q, k); at(B, q, k + 1).sub(A); at(C, q, k + 2).sub(A); all += B.cross(C).length(); sum.push(all); }
  const first: number[] = []; let c = 0; for (const q of parts) { first.push(c); c += q.i.length / 3; }
  for (let i = 0; i < n; i++) { const w = ((i + r()) / n) * all; let lo = 0, hi = sum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m]! < w) lo = m + 1; else hi = m; } let k = parts.length - 1; while (first[k]! > lo) k--; const q = parts[k]!, t = (lo - first[k]!) * 3; let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } at(A, q, t); at(B, q, t + 1).sub(A); at(C, q, t + 2).sub(A); A.addScaledVector(B, u).addScaledVector(C, v); out.set([A.x, A.y, A.z], i * 3); }
  targets.set(S, out); return out;
}
const lots = (n: number, seed: number): Float32Array => { const r = rng(seed), a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = r(); return a; };
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

export class Arrival {
  readonly root = new THREE.Group(); /** What stands upright, and what lies on the road like the car does. */ private readonly tall = new THREE.Group(); private readonly flat = new THREE.Group(); private readonly keep: { dispose(): void }[] = []; private readonly cg: number;
  private readonly u = { /** Seconds since the beam was called. */ uS: { value: -1 }, uT: { value: 0 }, /** 0..1: how much of the beam has gone. */ uOut: { value: 0 }, uK: { value: 1 }, uPx: { value: 900 }, uReveal: { value: 0 } };
  constructor(S: CarModel) {
    this.cg = S.spec.cg; this.root.add(this.tall, this.flat); this.root.visible = false; const u = this.u, N = lean ? 1500 : 5200, BODY = lean ? 3600 : 11000, RING = lean ? 500 : 1500, save = <T extends { dispose(): void }>(x: T): T => { this.keep.push(x); return x; }, add = (to: THREE.Group, o: THREE.Object3D, order: number): void => { o.frustumCulled = false; o.renderOrder = order; to.add(o); };
    // The light the particles fall in. Everything goes round without a beginning: whole numbers of waves, and colours that come back to themselves.
    const col = save(new THREE.CylinderGeometry(2.7, 2.35, HIGH, 40, 1, true).translate(0, HIGH / 2, 0)); add(this.tall, new THREE.Mesh(col, save(new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: u, vertexShader: "varying vec3 vP,vN,vV; void main(){ vP=position; vec4 p=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=-p.xyz; gl_Position=projectionMatrix*p; }", fragmentShader: /* glsl */ `varying vec3 vP,vN,vV; uniform float uS,uT,uOut,uK; ${SPLASH}
void main(){ float low=${HIGH.toFixed(1)}*(1.-clamp(uS/${FALL.toFixed(2)},0.,1.)); if(vP.y<low||uS<0.) discard; float an=atan(vP.z,vP.x), f=pow(abs(dot(normalize(vN),normalize(vV))),1.6);
  float st=.55+.30*sin(an*9.+vP.y*.35+uT*5.)+.25*sin(an*17.-vP.y*.8-uT*9.)+.2*sin(an*4.-uT*2.+vP.y*1.9); float tip=exp(-(vP.y-low)*.10)*step(.5,low), hush=(1.-smoothstep(0.,1.,uOut))*smoothstep(0.,1.5,vP.y), ground=1.+1.2*exp(-vP.y*.45);
  vec3 c=hues(an/6.2831853+vP.y*.012-uT*.22); gl_FragColor=vec4((mix(vec3(.55,.85,1.),c,.8)*st*.34*ground*exp(-vP.y*.012)+vec3(1.6)*tip)*f*hush*uK,min(.6,uK*.17)*f*hush*min(1.,ground)); }`, blendDst: THREE.OneMinusSrcAlphaFactor }))), 8);
    // What falls in it: short lines, because they are fast.
    const quad = save(new THREE.InstancedBufferGeometry()); quad.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); quad.setAttribute("aR", new THREE.InstancedBufferAttribute(lots(N, 3), 4)); quad.instanceCount = N;
    add(this.tall, new THREE.Mesh(quad, save(new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: u, vertexShader: /* glsl */ `attribute vec4 aR; uniform float uS,uT,uOut; varying vec2 vQ; varying vec3 vC; ${SPLASH}
void main(){ vQ=position.xy; float v=mix(48.,120.,aR.x), y=mod(aR.y*${HIGH.toFixed(1)}-uS*v,${HIGH.toFixed(1)}), low=${HIGH.toFixed(1)}*(1.-clamp(uS/${FALL.toFixed(2)},0.,1.)), an=aR.z*6.2831853+uS*(1.5+2.5*aR.w)+y*.06, rad=mix(.35,2.25,sqrt(aR.w))*(1.+y*.004);
  vec3 c=vec3(cos(an)*rad,y,sin(an)*rad), w=(modelMatrix*vec4(c,1.)).xyz, to=normalize(cameraPosition-w), side=normalize(cross(vec3(0.,1.,0.),to)); float here=step(low,y)*step(uOut,fract(aR.w*7.31+aR.x))*smoothstep(0.,2.,y+.6)*step(0.,uS), wide=mix(.006,.020,aR.x*aR.x)*(1.+length(cameraPosition-w)*.03);
  w+=side*position.x*wide+vec3(0.,1.,0.)*position.y*mix(.10,.62,aR.x); gl_Position=here>0.?projectionMatrix*viewMatrix*vec4(w,1.):vec4(2.,2.,2.,1.); vC=hues(an/6.2831853*.5+y*.01-uT*.15+aR.x*.2)*(1.1+2.2*aR.x)*here; }`, fragmentShader: "varying vec2 vQ; varying vec3 vC; uniform float uK; void main(){ float a=(1.-vQ.x*vQ.x)*(1.-vQ.y*vQ.y); gl_FragColor=vec4(vC*a*a*uK*1.6,0.); }" }))), 9);
    // What becomes of them: every one has its place on the car. Low places are taken first. When the bodywork closes over a place, its particle lifts off and goes out.
    const pts = (n: number, seed: number, pos: Float32Array, vert: string, order: number): void => { const g = save(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aR", new THREE.BufferAttribute(lots(n, seed), 4)); add(this.flat, new THREE.Points(g, save(new THREE.ShaderMaterial({ ...ADD, uniforms: u, vertexShader: `attribute vec4 aR; uniform float uS,uT,uPx,uReveal; varying vec3 vC; ${SPLASH}\n${vert}`, fragmentShader: "varying vec3 vC; uniform float uK; void main(){ vec2 q=gl_PointCoord*2.-1.; float d=dot(q,q); if(d>1.) discard; gl_FragColor=vec4(vC*(exp(-d*3.2)-.04)*uK,0.); }" }))), order); };
    pts(BODY, 5, skinOf(S, BODY), /* glsl */ `void main(){ vec3 to=position; float t0=${(FALL - 0.05).toFixed(2)}+to.y*.34+aR.x*.62, k=clamp((uS-t0)/.62,0.,1.), e=1.-pow(1.-k,3.), an=aR.z*6.2831853+uS*3.; vec3 from=vec3(cos(an)*mix(.4,2.1,aR.w),to.y+2.5+8.*aR.y,sin(an)*mix(.4,2.1,aR.w)), p=mix(from,to,e);
  p.xz+=vec2(sin(k*7.+aR.x*9.),cos(k*6.+aR.y*9.))*.35*k*(1.-k); float cut=to.z-mix(3.3,-3.5,clamp(uReveal-1.,0.,1.)), off=smoothstep(-.10,.75,cut); p+=vec3((aR.x-.5)*.5,.35+aR.y*.8,(aR.z-.5)*.5)*off*off; vec4 q=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q;
  float s=mix(.010,.026,aR.w*aR.w)*(1.+1.6*(1.-e))*(1.-off)*step(.001,k); gl_PointSize=min(26.,s*uPx/max(.3,-q.z)); if(s<=.0004) gl_Position=vec4(2.,2.,2.,1.); float blink=.65+.35*sin(uT*(5.+9.*aR.y)+aR.x*50.); vC=hues(to.y*.45+to.z*.16+uT*.18)*(1.2+3.2*(1.-e)+3.*smoothstep(-.25,.05,cut)*(1.-off))*blink; }`, 9);
    // The ones that miss run out over the road.
    pts(RING, 9, new Float32Array(RING * 3), /* glsl */ `void main(){ float t=max(0.,uS-${FALL.toFixed(2)}-aR.w*.10), life=.55+aR.y*.9, k=clamp(t/life,0.,1.), an=aR.z*6.2831853, v=mix(3.,17.,aR.x*aR.x), r=1.5+v*(1.-exp(-t*2.6))/2.6; vec3 p=vec3(cos(an)*r,.03+abs(sin(t*(5.+4.*aR.y)))*exp(-t*2.4)*(.15+.5*aR.w),sin(an)*r); vec4 q=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; float s=mix(.012,.034,aR.w)*(1.-k*k); gl_PointSize=min(28.,s*uPx/max(.3,-q.z)); if(t<=0.||k>=1.) gl_Position=vec4(2.,2.,2.,1.); vC=hues(an/6.2831853+t*.12)*(3.4-2.2*k); }`, 9);
    // The road lights up where it hits.
    const pool = save(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2)); add(this.flat, new THREE.Mesh(pool, save(new THREE.ShaderMaterial({ ...ADD, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7, uniforms: u, vertexShader: "varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: /* glsl */ `varying vec2 vP; uniform float uS,uT,uOut,uK; ${SPLASH}
void main(){ float t=uS-${FALL.toFixed(2)}; if(t<0.) discard; float r=length(vP), an=atan(vP.y,vP.x), go=1.6+11.*(1.-exp(-t*2.4)), wave=exp(-pow((r-go)*(1.4+t*.5),2.))*exp(-t*2.1)*2.2, glow=exp(-r*r*.10)*(1.-smoothstep(0.,1.,uOut))*(.35+1.3*exp(-t*3.)); vec3 c=hues(an/6.2831853+r*.04-uT*.2); gl_FragColor=vec4(c*(wave+glow)*(1.-smoothstep(9.,13.,r))*.55*uK,0.); }` }))), 2);
  }
  /** s: seconds since the beam was called. p, q: where the car is. px: dots per metre at a distance of one metre. calm: a third of the light. bright: how much more of it there has to be, against the light of the day. */
  update(s: number, time: number, p: THREE.Vector3, q: THREE.Quaternion, px: number, calm: boolean, bright = 1): void {
    const u = this.u; this.root.visible = s > 0 && s < DONE + 0.4; if (!this.root.visible) return; this.flat.position.set(0, -this.cg + 0.02, 0).applyQuaternion(q).add(p); this.flat.quaternion.copy(q); this.tall.position.copy(this.flat.position);
    u.uS.value = s; u.uT.value = time % 600; u.uOut.value = smooth(CLOSING - 0.35, DONE + 0.25, s); u.uK.value = (calm ? 0.35 : 1) * bright; u.uPx.value = px; u.uReveal.value = reveal(s);
  }
  dispose(): void { this.root.removeFromParent(); for (const k of this.keep) k.dispose(); }
}
