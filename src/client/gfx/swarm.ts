/**
 * What carries you from one place to another: somebody paints over the world. Strokes in the colours of the league shoot across what you see, more and more of them, until there is nothing else left. Later they tear
 * open in the middle, curl round the hole and are gone. They lie on top of whatever is being drawn and glow with it, so the two places never have to be there at the same time.
 */
import * as THREE from "three";
import { clamp01, rng } from "../../sim/math.ts";
import { lean } from "../path.ts";
import { bristles, BRUSH, FLARE, PAIRS, POTS } from "./ink.ts";

/** The colours of the splash, one running into the next, as light. */
export const SPLASH = /* glsl */ `vec3 hues(float x){ x=fract(x)*6.; vec3 a=vec3(.97,.91,.09),b=vec3(.18,.80,.88),c=vec3(.83,.16,.52),d=vec3(.11,.62,.52),e=vec3(.30,.24,.95),f=vec3(.72,.10,.62); float k=fract(x); k=k*k*(3.-2.*k); vec3 q=x<1.?mix(a,b,k):x<2.?mix(b,c,k):x<3.?mix(c,d,k):x<4.?mix(d,e,k):x<5.?mix(e,f,k):mix(f,a,k); return q*q; }`;
/** The way the brush goes: up to the right. */
const UP = 0.46;
/** How far the hole in the middle has come, for something that is r away from it (0 middle .. 1 corner). Above 0: it is in the hole. */
const HOLE = /* glsl */ `float hole(float r, float noise){ return uG*1.78-.10-r*1.05-noise*.52; }`;
const HEAD = /* glsl */ `uniform float uT,uF,uG,uAsp; ${HOLE}`;
/** Four corners, for everything that is drawn many times. */
function many(n: number, corners: number[], index: number[], sets: Record<string, Float32Array>): THREE.InstancedBufferGeometry { const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(corners, 3)); g.setIndex(index); for (const [k, a] of Object.entries(sets)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; return g; }
const QUAD: [number[], number[]] = [[-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]];
/** A band of n pieces: x from -1 to 1, y from 0 to 1. */
export const band = (n: number): [number[], number[]] => { const p: number[] = [], i: number[] = []; for (let k = 0; k <= n; k++) p.push(-1, k / n, 0, 1, k / n, 0); for (let k = 0; k < n; k++) i.push(k * 2, k * 2 + 1, k * 2 + 3, k * 2, k * 2 + 3, k * 2 + 2); return [p, i]; };

export class Swarm {
  readonly scene = new THREE.Scene(); readonly cam = new THREE.Camera(); /** 0 none of them yet .. 1 nothing else to be seen. */ form = 0; /** 0 .. 1 they have come apart. */ gone = 0;
  private readonly u = { uT: { value: 0 }, uF: { value: 0 }, uG: { value: 0 }, uAsp: { value: 1 }, tBrush: { value: bristles() } }; private readonly keep: { dispose(): void }[] = [];
  constructor() {
    const r = rng(0x51), S = lean ? 36 : 66, F = lean ? 50 : 130, L = 4, uniforms = this.u, FLAT = { uniforms, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true } as const, put = (g: THREE.BufferGeometry, m: THREE.Material, order: number): void => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; this.scene.add(o); this.keep.push(g, m); };
    // The ground everything is painted on: night blue, a glow or two, dark blots. It runs along with the strokes and closes the gaps between them.
    put(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...FLAT, vertexShader: "varying vec2 vH; uniform float uAsp; void main(){ vH=position.xy*vec2(uAsp,1.); gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: /* glsl */ `varying vec2 vH; uniform sampler2D tBrush; ${HEAD}
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float star(vec2 p, float some){ vec2 i=floor(p), f=fract(p)-.5; float a=h2(i); vec2 o=(vec2(h2(i+3.1),h2(i+7.7))-.5)*.7; return step(some,a)*smoothstep(.11,.03,length(f-o))*(.3+fract(a*97.)); }
void main(){ vec2 far=vec2(uAsp,1.); float ext=length(far), r=length(vH)/ext; vec2 d=vec2(${Math.cos(UP).toFixed(4)},${Math.sin(UP).toFixed(4)}), q=vec2(dot(vH,d),dot(vH,vec2(-d.y,d.x)));
  vec2 b=texture2D(tBrush,vec2(q.x*.17-uT*.012,q.y*.62)).rg, big=texture2D(tBrush,vec2(q.x*.11+.4-uT*.008,q.y*.13+.2)).rg; float way=(q.x/ext)*.5+.5, need=way*.62+b.x*.30+b.y*.08, in_=uF*1.62-.36-need; float w=clamp(fwidth(need),.01,.2);
  float a=smoothstep(-w,w,in_); if(a<.004) discard;
  // The hole is torn along its edge: bristles that go round, looked up by hand so that there is no seam where the circle begins.
  float e=-1.; if(uG>0.){ float an=atan(vH.y,vH.x)/6.2831853, turn=textureLod(tBrush,vec2(an*1.+r*.35-uG*.22,r*.42),1.).r*.8+textureLod(tBrush,vec2(an*3.+.3+r*.4,r*1.1+.2),1.).g*.2, we=${lean ? ".016" : ".011"}; e=hole(r,turn); a*=1.-smoothstep(-we,we,e); if(a<.004) discard; }
  vec3 c=vec3(.0035,.0045,.017); c+=vec3(.010,.030,.20)*smoothstep(.45,1.,big.y)*(.55+.45*sin(q.x*1.7+1.)); c+=vec3(.16,.010,.075)*smoothstep(.62,1.,big.y)*smoothstep(.3,-.5,q.y*sin(q.x*1.3)); c*=mix(.40,1.,smoothstep(.30,.36,b.y)); c+=vec3(.012,.03,.13)*smoothstep(.82,.86,b.x);
  c+=vec3(.55,.68,1.)*(star(vH*19.,.72)${lean ? "" : "+star(vH*41.+9.,.80)*.6"})*.5; float rim=smoothstep(-.035,-.004,e)*step(.004,uG); c+=mix(vec3(.85,.05,.42),vec3(1.,.55,.75),rim)*rim*1.6; float lead=smoothstep(.10,.0,in_)*step(uF,.995); c+=vec3(.05,.25,.75)*lead*.6; gl_FragColor=vec4(c*a,a); }` }), 1);
    // The strokes. Each has a middle, a direction, a bend and perhaps a hook at its end; it is drawn from its tail to its head, and wiped away in the same order.
    const A = new Float32Array(S * 4), B = new Float32Array(S * 4), C = new Float32Array(S * 4); for (let i = 0; i < S; i++) {
      const line = i >= S - L, k = i / (S - L), kind = line ? 3 : k < 0.42 ? 0 : k < 0.72 ? 1 : 2, across = (((i * 0.6180339887) % 1) * 2 - 1) * 1.04, along = (r() * 2 - 1) * 0.72, /* neighbours are often painted out of the same pots */ pair = PAIRS[(Math.floor((across + 1.1) * 4.3) * 3 + (r() < 0.35 ? Math.floor(r() * 9) : 0)) % PAIRS.length]!, swap = r() < 0.3, hook = !line && r() < 0.3 ? (r() < 0.5 ? -1 : 1) * (1.8 + r() * 1.9) : 0;
      const ang = UP + (r() - 0.5) * (line ? 0.10 : 0.30), w = [0.06 + r() ** 2 * 0.15, 0.024 + r() * 0.03, 0.007 + r() * 0.012, 0.0042 + r() * 0.003][kind]!, long = [1.35 + r() * 1.3, 0.9 + r() * 1.2, 0.8 + r() * 1.6, 3.4][kind]! * (hook ? 0.75 : 1);
      A.set([along * Math.cos(UP) - across * Math.sin(UP) * 1.05, along * Math.sin(UP) + across * Math.cos(UP) * 1.05, ang, long], i * 4); B.set([w, line ? 0 : (r() - 0.5) * 1.15, hook, r()], i * 4); C.set([pair[swap ? 1 : 0]!, pair[swap ? 0 : 1]!, line ? 0.12 + 0.5 * r() : [0.22, 0.10, 0.0][kind]! + r() * 0.42, line ? 1 : 0], i * 4);
    }
    // Wide ones first, so that the fine ones end up on top.
    put(many(S, ...band(32), { aA: A, aB: B, aC: C }), new THREE.ShaderMaterial({ ...FLAT, side: THREE.DoubleSide, vertexShader: /* glsl */ `attribute vec4 aA,aB,aC; varying vec2 vU; varying vec4 vK; varying vec3 vA,vB; ${HEAD}${POTS}
void main(){ float seed=aB.w, line=aC.w, f=clamp((uF*1.06-aC.z)/.36,0.,1.), wide=mix(.42,1.,clamp(uAsp*.75,0.,1.)); f=1.-pow(1.-f,2.4); vec2 full=vec2(uAsp,1.); float ext=length(full), r=length(aA.xy*full)/ext, g=clamp((uG*1.5-r*.62-seed*.22)/.62,0.,1.);
  // Behind the head comes the tail. What is left of it lies in between, pointed at both ends.
  float tail=g*g*1.02, head=f, t=mix(tail,head,position.y), L=aA.w*mix(.8,1.12,clamp(uAsp-.4,0.,1.)), th=aA.z+.05*sin(uT*.5+seed*20.); vec2 p=vec2(0.); float n=10., dt=(t-.5)/n; for(float i=0.;i<10.;i++){ float s=.5+dt*(i+.5), a=th+aB.y*(s-.5)*2.+.34*sin(s*6.+seed*31.)*(1.-line)+aB.z*smoothstep(.52,1.05,s)*smoothstep(.5,1.,s); p+=vec2(cos(a),sin(a))*dt*L; }
  float at=th+aB.y*(t-.5)*2.+.34*sin(t*6.+seed*31.)*(1.-line)+aB.z*smoothstep(.52,1.05,t)*smoothstep(.5,1.,t); vec2 c=aA.xy*full+vec2(cos(th),sin(th))*(uT*.0+.05*sin(uT*.23+seed*9.)-(1.-f)*.35); vec2 way=normalize(c+1e-4); p+=c+way*g*g*.55+vec2(-way.y,way.x)*g*.28;
  float s=position.y, taper=line>.5?pow(max(0.,4.*s*(1.-s)),.35):pow(max(0.,1.-pow(abs(s*2.-1.),2.6)),.75)*mix(.72,1.,s), w=aB.x*wide*taper*(1.+.9*g); p+=vec2(-sin(at),cos(at))*position.x*w;
  gl_Position=vec4(p/full,0.,1.); if(f<=0.||head-tail<.004) gl_Position=vec4(2.,2.,2.,1.); vU=vec2(t*L/max(aB.x*wide,.004),position.x); vK=vec4(s,seed,length(p)/ext,line); vA=pot(aC.x); vB=pot(aC.y); vK.w=line; }`,
      fragmentShader: /* glsl */ `varying vec2 vU; varying vec4 vK; varying vec3 vA,vB; ${HEAD}${BRUSH}
void main(){ if(vK.w>.5){ float a=(1.-vU.y*vU.y); a*=a*(1.-smoothstep(-.05,.02,hole(vK.z,.5))); gl_FragColor=vec4(mix(vec3(.35,.62,1.),vec3(1.),a)*a*2.6,a*.6); return; }
  vec3 b; float ends=smoothstep(0.,.10,vK.x)*smoothstep(1.,.62,vK.x), a=stroke(vec2(vU.x,vU.y),vK.y,.45+.55*ends,max(0.,.16*(1.-smoothstep(.0,.35,vK.x))+.13*smoothstep(.7,1.,vK.x)),b); a*=1.-smoothstep(-.02,.02,hole(vK.z,b.x*.8+.1)); if(a<.01) discard;
  vec3 c=coat(vA,vB,vK.x-.42-fract(vK.y*5.)*.25,b); gl_FragColor=vec4(c*a,a); }` }), 2);
    // What splashes off: small flat chips, longer than they are wide, all in the direction of the brush.
    const P = new Float32Array(F * 4), Q = new Float32Array(F * 4); for (let i = 0; i < F; i++) { P.set([r() * 2.3 - 1.15, r() * 2.3 - 1.15, UP + (r() - 0.5) * 0.9, 0.006 + 0.020 * r() ** 3], i * 4); Q.set([Math.floor(r() * 8), r(), 0.1 + r() * 0.6, r()], i * 4); }
    put(many(F, ...QUAD, { aA: P, aB: Q }), new THREE.ShaderMaterial({ ...FLAT, side: THREE.DoubleSide, vertexShader: /* glsl */ `attribute vec4 aA,aB; varying vec2 vQ; varying vec3 vC; varying float vS; ${HEAD}${POTS}
void main(){ vec2 full=vec2(uAsp,1.), h=aA.xy*full; float r=length(h)/length(full), f=clamp((uF*1.06-aB.z)/.3,0.,1.), g=clamp((uG*1.5-r*.6-aB.w*.2)/.5,0.,1.), a=aA.z; f=1.-pow(1.-f,3.); vec2 d=vec2(cos(a),sin(a)), way=normalize(h+1e-4), p=h-d*(1.-f)*1.1+d*uT*.012*(aB.y-.3)+way*g*g*.8+vec2(-way.y,way.x)*g*.4; a+=g*3.*(aB.y-.5); d=vec2(cos(a),sin(a));
  float s=aA.w*smoothstep(0.,.4,f)*(1.-g*g); p+=d*position.x*s*(1.4+2.6*aB.y)+vec2(-d.y,d.x)*position.y*s; gl_Position=vec4(p/full,0.,1.); if(s<=.0002) gl_Position=vec4(2.,2.,2.,1.); vQ=position.xy; vC=pot(aB.x)*1.15; vS=aB.y; }`,
      fragmentShader: "varying vec2 vQ; varying vec3 vC; varying float vS; void main(){ float k=abs(vQ.y+(vS-.5)*.8*vQ.x)-(1.-vQ.x)*(.18+.34*vS)*smoothstep(-1.,-.55-.4*vS,vQ.x), a=smoothstep(.0,-.12,k); if(a<.01) discard; gl_FragColor=vec4(vC*a,a); }" }), 3);
    // Where a line of light crosses a stroke it burns.
    const N = 4, G = new Float32Array(N * 4), J = new Float32Array(N * 4); for (let i = 0; i < N; i++) { const q = (S - L + (i % L)) * 4, s = (i * 0.618 + 0.2) % 1 - 0.5; G.set([A[q]! + Math.cos(A[q + 2]!) * s * 1.2, A[q + 1]! + Math.sin(A[q + 2]!) * s * 1.2, A[q + 2]!, [0.36, 0.15, 0.22, 0.12][i]!], i * 4); J.set([[2, 0, 3, 1, 5][i % 5]!, r(), C[q + 2]! + 0.2, 0], i * 4); }
    put(many(N, ...QUAD, { aA: G, aB: J }), new THREE.ShaderMaterial({ ...FLAT, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vertexShader: /* glsl */ `attribute vec4 aA,aB; varying vec2 vQ; varying vec3 vC; varying float vTurn; ${HEAD}${POTS}
void main(){ vec2 full=vec2(uAsp,1.), h=aA.xy*full; float r=length(h)/length(full), f=clamp((uF*1.06-aB.z)/.16,0.,1.), s=aA.w*(1.+.10*sin(uT*1.1+aB.y*30.))*(f+.6*f*(1.-f)*4.)*(1.-smoothstep(-.25,.0,hole(r,.5)))*mix(.7,1.,clamp(uAsp,0.,1.)); vec2 p=h+position.xy*s*2.; gl_Position=vec4(p/full,0.,1.); if(s<=.001) gl_Position=vec4(2.,2.,2.,1.); vQ=position.xy; vC=pot(aB.x); vTurn=aA.z; }`,
      fragmentShader: /* glsl */ `varying vec2 vQ; varying vec3 vC; varying float vTurn; ${FLARE} void main(){ float k=flare(vQ,vTurn); gl_FragColor=vec4((vC*1.6+.35)*k+vec3(1.2)*k*k*.5,0.); }` }), 4);
  }
  /** Some of them can be seen. */ get on(): boolean { return this.form > 0.001 && this.gone < 0.999; }
  /** Never painted yet. The graphics driver gets to know them with the very first picture, in which none of them shows, so that nobody has to wait for that later. */ private fresh = true; get due(): boolean { return this.on || this.fresh; }
  /** Before every picture they are part of. w, h: its size in dots. */
  set(time: number, w: number, h: number): void { this.fresh = false; const u = this.u; u.uT.value = time % 900; u.uF.value = clamp01(this.form); u.uG.value = clamp01(this.gone); u.uAsp.value = w / h; }
  dispose(): void { for (const k of this.keep) k.dispose(); }
}
