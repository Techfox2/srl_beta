/**
 * How a car gets onto a road that was empty a moment ago: a thin white-hot beam comes down from the sky, a star flares up where it strikes, rings run out over the ground, and strokes and chips of paint fall
 * in with it. All of them come down along the beam, splash on the ground and run outwards and up to where the car is going to be. The outlines follow them from the middle of the floor (carmat.ts draws those),
 * then the bodywork, upwards and to both ends at once, and the beam thins out until it is gone.
 */
import * as THREE from "three";
import { clamp, clamp01, rng, smooth } from "../../sim/math.ts";
import { pitU, WALL_HALF } from "../../sim/pit.ts";
import type { Track } from "../../sim/track.ts";
import { lean } from "../path.ts";
import type { CarModel } from "./carfile.ts";
import { SPREADS } from "./carmat.ts";
import { bristles, BRUSH, FLARE, PAIRS, POTS } from "./ink.ts";
import { band } from "./swarm.ts";

/** Seconds after the beam was called: it touches the ground, the outlines begin to grow, the bodywork begins to close, all is done. */
export const FALL = 0.34, OUTLINE = 0.62, CLOSING = 1.75, DONE = 3.1;
/** How far a car has come at that moment, for `uReveal`: 0 nothing, 1 its outlines, 2 the car. */
export const reveal = (s: number): number => clamp01((s - OUTLINE) / (CLOSING - OUTLINE)) + clamp01((s - CLOSING) / (DONE - CLOSING));
/** Where its driver stands meanwhile, m to the side of the car (right is positive) at s, d on the road: on the outside, where nobody else is waiting, far enough to see all of the car, and never inside a barrier or the pit wall. */
export function besideAt(t: Track, s: number, d: number): number {
  const side = d >= 0 ? 1 : -1, i = ((Math.round(s / t.ds) % t.n) + t.n) % t.n, p = t.pit, u = p ? pitU(t, s) : 0, solid = p && p.side === side && u > p.w0 - 6 && u < p.w1 + 6 ? t.hw[i]! + p.wall - WALL_HALF : (side > 0 ? t.wallR : t.wallL)[i]!;
  return side * clamp(solid - Math.abs(d) - 0.8, 1.1, 4.1);
}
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
const PAINT = { transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true } as const, ADD = { ...PAINT, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
/** The front of the falling beam, and how much of it is still there. */
const FRONT = `float low=${HIGH.toFixed(1)}*(1.-clamp(uS/${FALL.toFixed(2)},0.,1.)), left=1.-smoothstep(0.,1.,uOut);`;

export class Arrival {
  readonly root = new THREE.Group(); /** What stands upright, and what lies on the road like the car does. */ private readonly tall = new THREE.Group(); private readonly flat = new THREE.Group(); private readonly keep: { dispose(): void }[] = []; private readonly cg: number;
  private readonly u = { /** Seconds since the beam was called. */ uS: { value: -1 }, uT: { value: 0 }, /** 0..1: how much of the beam has gone. */ uOut: { value: 0 }, uK: { value: 1 }, uReveal: { value: 0 }, tBrush: { value: bristles() } };
  constructor(S: CarModel) {
    this.cg = S.spec.cg; this.root.add(this.tall, this.flat); this.root.visible = false; const u = this.u, R = lean ? 13 : 24, BODY = lean ? 420 : 1300, OFF = lean ? 70 : 170, save = <T extends { dispose(): void }>(x: T): T => { this.keep.push(x); return x; }, add = (to: THREE.Group, g: THREE.BufferGeometry, m: THREE.ShaderMaterialParameters, order: number): void => { const o = new THREE.Mesh(save(g), save(new THREE.ShaderMaterial({ uniforms: u, ...m }))); o.frustumCulled = false; o.renderOrder = order; to.add(o); };
    const many = (n: number, [p, i]: [number[], number[]], sets: Record<string, Float32Array>, size = 4): THREE.InstancedBufferGeometry => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); for (const [k, a] of Object.entries(sets)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, k === "aP" ? 3 : size)); g.instanceCount = n; return g; }, quad: [number[], number[]] = [[-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]];
    // The beam: a white-hot line, a glow of streaks that fall, and three threads of lightning that wind round it. It always turns its face to you.
    add(this.tall, new THREE.PlaneGeometry(2, HIGH, 1, 1).translate(0, HIGH / 2, 0), { ...ADD, vertexShader: "varying vec2 vP; void main(){ vec3 o=(modelMatrix*vec4(0.,position.y,0.,1.)).xyz; vec2 to=normalize(cameraPosition.xz-o.xz); vP=vec2(position.x*2.6,position.y); o.xz+=vec2(to.y,-to.x)*vP.x; gl_Position=projectionMatrix*viewMatrix*vec4(o,1.); }", fragmentShader: /* glsl */ `varying vec2 vP; uniform float uS,uT,uOut,uK; uniform sampler2D tBrush; ${POTS}
float jag(float y, float k){ float a=texture2D(tBrush,vec2(y*.021+k*.37,k*.13+floor(uT*9.+k)*.171)).g, b=texture2D(tBrush,vec2(y*.09+k*.71,k*.29+floor(uT*14.+k)*.117)).g; return (a-.5)*1.1+(b-.5)*.34; }
void main(){ ${FRONT} if(vP.y<low||uS<0.) discard; float y=vP.y, hit=exp(-max(0.,uS-${FALL.toFixed(2)})*3.), foot=smoothstep(0.,.25,y), x=abs(vP.x);
  // Broad at the moment it lands, then thinner and thinner until it is a thread, and then nothing.
  float w=(.045+.085*hit)*mix(.25,1.,left)*(1.+.25*exp(-y*.8)), core=exp(-pow(x/w,2.)), halo=exp(-x*x*(2.2+3.*uOut))*(.14+.34*hit), near=exp(-x*(5.+4.*uOut))*.55;
  float fall=texture2D(tBrush,vec2(y*.030+uT*2.6,vP.x*.11+.2)).r, fine=texture2D(tBrush,vec2(y*.055+uT*4.2,vP.x*.33+.6)).r; float streaks=smoothstep(.62,.80,fall)*exp(-x*x*1.1)*.55+smoothstep(.80,.90,fine)*exp(-x*x*.9)*.65;
  vec3 c=mix(pot(1.)*1.1+vec3(.04,.10,.12),mix(pot(5.),pot(0.),smoothstep(1.,7.,y)),smoothstep(.15,3.2,y+x)); vec3 sum=c*(halo+near)+mix(pot(2.),pot(0.),smoothstep(-1.4,1.4,vP.x))*streaks*(.6+.8*hit);
  for(int i=0;i<${lean ? 2 : 3};i++){ float k=float(i), d=abs(vP.x-jag(y,k*3.3+1.)*(.55+.55*k)); sum+=mix(vec3(.30,.55,1.),vec3(1.,.35,.75),k*.5)*(exp(-d*d*2600.)*1.7+exp(-d*14.)*.14)*step(.42,fract(sin(floor(uT*(7.+k*3.))*12.9+k*4.7)*43758.5)); }
  sum+=vec3(1.5,1.62,1.75)*core*(1.+1.4*hit)+vec3(1.7)*exp(-(y-low)*.35)*step(.5,low)*exp(-x*x*9.); gl_FragColor=vec4(sum*left*foot*uK,0.); }` }, 9);
    // Ribbons of paint that come down with it, go round the car, and lie down on it where it takes shape.
    const spec = S.spec, ring = `vec2(${(spec.hx + 0.42).toFixed(2)},${(spec.hz + 0.30).toFixed(2)})`, turns = lots(R, 21), pots = new Float32Array(R * 4), pr = rng(8); for (let i = 0; i < R; i++) { const q = PAIRS[Math.floor(pr() * PAIRS.length)]!, sw = pr() < 0.5; pots.set([q[sw ? 1 : 0], q[sw ? 0 : 1], pr(), pr()], i * 4); }
    add(this.flat, many(R, band(52), { aR: turns, aC: pots }), { ...PAINT, vertexShader: /* glsl */ `attribute vec4 aR,aC; uniform float uS,uT; varying vec2 vU; varying vec3 vK; varying vec3 vA,vB; ${POTS}
vec3 way(float t){ float sgn=aC.z<.8?1.:-1., an=aR.x*6.2831853+sgn*t*(4.4+2.6*aR.y), fall=clamp(t/.32,0.,1.), out_=smoothstep(.26,.92,t); vec2 o=mix(vec2(.10+.16*aR.z),${ring}*(1.02+.30*aR.z),out_); float y=mix(4.5+6.*aR.w,.05,fall)*step(t,.32)+step(.32,t)*mix(.05,.10+1.05*aC.w,smoothstep(.0,1.,out_*1.15))+.14*sin(t*9.+aR.z*9.)*out_*(1.-out_)*2.; return vec3(cos(an)*o.x,y,sin(an)*o.y+${spec.boxZ.toFixed(2)}*out_); }
void main(){ float t0=${(FALL - 0.2).toFixed(2)}+aR.y*.55, k=(uS-t0)/1.2, head=clamp(1.-pow(1.-clamp(k,0.,1.),1.8),0.,1.), tail=clamp((k-.34)/.86,0.,1.); tail=tail*tail*(3.-2.*tail); float t=mix(tail,head,position.y), s=position.y, w=mix(.05,.30,aR.w*aR.w)*pow(max(0.,1.-pow(abs(s*2.-1.),2.4)),.8);
  vec3 p=way(t), e=(modelMatrix*vec4(p,1.)).xyz, d=(modelMatrix*vec4(way(t+.02),1.)).xyz-e, side=normalize(cross(d,cameraPosition-e)+vec3(0.,1e-5,0.)); e+=side*position.x*w; gl_Position=projectionMatrix*viewMatrix*vec4(e,1.); if(k<=0.||head-tail<.004) gl_Position=vec4(2.,2.,2.,1.); vU=vec2(t*22./max(w,.05)*.35,position.x); vK=vec3(s,aC.w*7.+aR.x,smoothstep(.75,1.,tail)); vA=pot(aC.x); vB=pot(aC.y); }`,
      fragmentShader: /* glsl */ `varying vec2 vU; varying vec3 vK; varying vec3 vA,vB; uniform float uK; ${BRUSH} void main(){ vec3 b; float ends=smoothstep(0.,.12,vK.x)*smoothstep(1.,.7,vK.x), a=stroke(vU,vK.y,.45+.55*ends,.14*(1.-ends)+vK.z,b); if(a<.01) discard; gl_FragColor=vec4(coat(vA,vB,vK.x-.45,b)*a*(1.05+.35*smoothstep(.6,1.,vK.x))*min(1.3,uK),a*min(1.,uK*1.4)); }` }, 9);
    // Chips of the same paint: every one has its place on the car. They splash up from the foot of the beam, and the places close to it are taken first. When the bodywork closes over a place, its chip is thrown off, away from the middle.
    const chip = `varying vec2 vQ; varying vec3 vC; varying float vS; uniform float uK; void main(){ float k=abs(vQ.y+(vS-.5)*.8*vQ.x)-(1.-vQ.x)*(.20+.36*vS)*smoothstep(-1.,-.55-.4*vS,vQ.x), a=smoothstep(.0,-.14,k)*min(1.,uK*1.4); if(a<.01) discard; gl_FragColor=vec4(vC*a,a); }`, lay = `vec3 e=(modelMatrix*vec4(p,1.)).xyz, d=(modelMatrix*vec4(p+go,1.)).xyz-e; d=normalize(d+vec3(1e-5)); vec3 side=normalize(cross(d,cameraPosition-e)); e+=d*position.x*s*(1.5+2.2*aR.y)+side*position.y*s; gl_Position=projectionMatrix*viewMatrix*vec4(e,1.); vQ=position.xy; vS=aR.y;`;
    add(this.flat, many(BODY, quad, { aP: skinOf(S, BODY), aR: lots(BODY, 5) }), { ...PAINT, vertexShader: /* glsl */ `attribute vec3 aP; attribute vec4 aR; uniform float uS,uT,uReveal; varying vec2 vQ; varying vec3 vC; varying float vS; ${POTS}
${SPREADS}
void main(){ vec3 to=aP; float far=away_(to), t0=${(FALL - 0.02).toFixed(2)}+far*.27+aR.x*.30, k=clamp((uS-t0)/.62,0.,1.), q=1.-pow(1.-k,2.6), an=aR.z*6.2831853; vec3 from=vec3(cos(an)*mix(.02,.22,aR.w),.04,sin(an)*mix(.02,.22,aR.w)), way=to-from, p=from+way*q, go=normalize(way+vec3(0.,.001,0.)); float hop=.18+.55*aR.y; p.y+=hop*4.*q*(1.-q); go=mix(normalize(go+vec3(0.,hop*2.*(1.-2.*q),0.)),vec3((aR.x-.5)*.3,(aR.w-.5)*.3,1.),q*q*q);
  float cut=solid_(clamp(uReveal-1.,0.,1.))-far+.2, off=smoothstep(-.05,.9,cut)*step(1.,uReveal); p+=(normalize(to+vec3(0.,.35,0.))*(.5+.6*aR.z)+vec3((aR.x-.5)*.5,.2*aR.y,(aR.w-.5)*.5))*off*off; float s=mix(.013,.034,aR.w*aR.w)*(1.+.9*(1.-q))*(1.-off)*smoothstep(0.,.05,k); ${lay} if(s<=.0004) gl_Position=vec4(2.,2.,2.,1.); vC=pot(floor(mod(to.y*2.6+to.z*.9+aR.x*1.6,8.)))*(1.05+.5*(1.-q)); }`, fragmentShader: chip }, 9);
    // What misses the car skids away over the road.
    add(this.flat, many(OFF, quad, { aR: lots(OFF, 9) }), { ...PAINT, vertexShader: /* glsl */ `attribute vec4 aR; uniform float uS,uT; varying vec2 vQ; varying vec3 vC; varying float vS; ${POTS}
void main(){ float t=max(0.,uS-${FALL.toFixed(2)}-aR.w*.10), life=.6+aR.y*.9, k=clamp(t/life,0.,1.), an=aR.z*6.2831853, v=mix(3.,16.,aR.x*aR.x), r=.4+v*(1.-exp(-t*2.6))/2.6; vec3 p=vec3(cos(an)*r,.03+abs(sin(t*(4.+3.*aR.y)))*exp(-t*2.4)*(.15+.6*aR.w),sin(an)*r), go=vec3(cos(an),0.,sin(an)); float s=mix(.014,.046,aR.w*aR.w)*(1.-k*k); ${lay} if(t<=0.||k>=1.) gl_Position=vec4(2.,2.,2.,1.); vC=pot(floor(aR.y*7.99))*(1.6-.5*k); }`, fragmentShader: chip }, 9);
    // The star where it strikes, with one long arm to either side.
    add(this.tall, new THREE.PlaneGeometry(2, 2), { ...ADD, depthTest: false, vertexShader: "varying vec2 vQ; void main(){ vec3 o=(modelMatrix*vec4(0.,.42,0.,1.)).xyz, to=normalize(cameraPosition-o), x=normalize(cross(vec3(0.,1.,0.),to)), y=cross(to,x); o+=to*1.3+x*position.x*6.5+y*position.y*3.4; vQ=position.xy*vec2(6.5,3.4); gl_Position=projectionMatrix*viewMatrix*vec4(o,1.); }", fragmentShader: /* glsl */ `varying vec2 vQ; uniform float uS,uT,uOut,uK; ${POTS}${FLARE}
void main(){ float t=uS-${FALL.toFixed(2)}; if(t<-.02) discard; float big=exp(-max(0.,t)*1.9), now=smoothstep(-.02,.05,t)*(1.-smoothstep(0.,.3,uOut)), size=mix(.75,3.4,big); vec2 q=vQ/size; float s=flare(q,.42+.10*sin(uT*.4))*1.5+flare(q*1.5,1.05)*.8, arm=exp(-abs(vQ.y)*mix(60.,22.,big))*exp(-abs(vQ.x)*mix(1.6,.42,big))*(.25+1.1*big);
  gl_FragColor=vec4((mix(pot(1.),pot(2.),.45)*1.9*s+vec3(1.)*s*s*.35+vec3(1.,.10,.32)*arm*1.5+vec3(1.)*arm*arm*.8)*now*mix(.30,1.,big)*uK,0.); }` }, 10);
    // The road lights up where it hits, and thin rings run out from there, broken where the brush ran dry.
    add(this.flat, new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), { ...ADD, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7, vertexShader: "varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: /* glsl */ `varying vec2 vP; uniform float uS,uT,uOut,uK; uniform sampler2D tBrush; ${POTS}
void main(){ float t=uS-${FALL.toFixed(2)}; if(t<0.) discard; float r=length(vP), an=atan(vP.y,vP.x)/6.2831853, left=1.-smoothstep(0.,1.,uOut), px=fwidth(r)*1.1; vec3 c=mix(pot(1.),pot(5.),smoothstep(.6,3.,r))*exp(-r*r*.16)*left*(.22+1.5*exp(-t*3.));
  for(int i=0;i<${lean ? 4 : 5};i++){ float k=float(i), at=(1.1+k*1.25)*(1.-exp(-t*(3.4-k*.35)))+k*.12*t, w=max(px,.012+.018*fract(k*.6)), on=smoothstep(.30+.09*k,.42+.09*k,textureLod(tBrush,vec2(an*(1.+mod(k,2.))+k*.23+t*.05*(k-2.),k*.17+.1),1.).r); c+=mix(vec3(.75,.88,1.),mix(pot(2.),pot(0.),mod(k,2.)),.35+.12*k)*exp(-pow((r-at)/w,2.))*on*left*(.9+1.6*exp(-t*2.)); }
  float wave=2.+10.*(1.-exp(-t*2.4)); c+=pot(1.)*exp(-pow((r-wave)*(1.3+t*.5),2.))*exp(-t*2.6)*1.1; gl_FragColor=vec4(c*(1.-smoothstep(9.,13.,r))*uK,0.); }` }, 2);
  }
  /** s: seconds since the beam was called. p, q: where the car is. calm: a third of the light. bright: how much more of it there has to be, against the light of the day. */
  update(s: number, time: number, p: THREE.Vector3, q: THREE.Quaternion, calm: boolean, bright = 1): void {
    const u = this.u; this.root.visible = s > 0 && s < DONE + 0.4; if (!this.root.visible) return; this.flat.position.set(0, -this.cg + 0.02, 0).applyQuaternion(q).add(p); this.flat.quaternion.copy(q); this.tall.position.copy(this.flat.position);
    u.uS.value = s; u.uT.value = time % 600; u.uOut.value = smooth(CLOSING - 0.35, DONE + 0.25, s); u.uK.value = (calm ? 0.35 : 1) * bright; u.uReveal.value = reveal(s);
  }
  dispose(): void { this.root.removeFromParent(); for (const k of this.keep) k.dispose(); }
}
