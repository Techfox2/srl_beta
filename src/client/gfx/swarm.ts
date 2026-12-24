/**
 * What carries you from one place to another: particles in the colours of the league. They come in from the edge of what you see, run together until there is nothing else left, and later they come apart
 * again, the middle first. They lie on top of whatever is being drawn and glow with it, so the two places never have to be there at the same time.
 */
import * as THREE from "three";
import { clamp01 } from "../../sim/math.ts";
import { lean } from "../path.ts";

/** The colours of the splash, one running into the next, as light. */
export const SPLASH = /* glsl */ `vec3 hues(float x){ x=fract(x)*6.; vec3 a=vec3(.97,.91,.09),b=vec3(.18,.80,.88),c=vec3(.83,.16,.52),d=vec3(.11,.62,.52),e=vec3(.30,.24,.95),f=vec3(.72,.10,.62); float k=fract(x); k=k*k*(3.-2.*k); vec3 q=x<1.?mix(a,b,k):x<2.?mix(b,c,k):x<3.?mix(c,d,k):x<4.?mix(d,e,k):x<5.?mix(e,f,k):mix(f,a,k); return q*q; }`;
const FLOW = /* glsl */ `vec2 flow(vec2 p, float t){ return vec2(cos(p.y*2.1+t*.7)+.5*cos(p.y*4.3-t*1.1+p.x*1.7),-cos(p.x*1.9-t*.6)-.5*cos(p.x*4.1+t*.9+p.y*1.3)); }
float band(vec2 h, float t){ return .16*h.x-.11*h.y+.09*sin(h.y*1.9+t*.42)+.08*sin(h.x*2.4-t*.33+h.y); }`;

export class Swarm {
  readonly scene = new THREE.Scene(); readonly cam = new THREE.Camera(); /** 0 none of them yet .. 1 nothing else to be seen. */ form = 0; /** 0 .. 1 they have come apart. */ gone = 0;
  private readonly u = { uT: { value: 0 }, uF: { value: 0 }, uG: { value: 0 }, uAsp: { value: 1 }, uPx: { value: 1000 } }; private readonly keep: { dispose(): void }[] = [];
  constructor() {
    const N = lean ? 5200 : 15000, home = new Float32Array(N * 3), luck = new Float32Array(N * 4); let q = 0x2f6e2b1; const rnd = (): number => { q = (q + 0x6d2b79f5) | 0; let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let i = 0; i < N; i++) { home.set([((i * 0.7548776662466927) % 1) * 2.3 - 1.15, ((i * 0.5698402909980532) % 1) * 2.3 - 1.15, 0], i * 3); luck.set([rnd(), rnd(), rnd(), rnd()], i * 4); }
    // Behind them a dust so fine that no two grains can be told apart. It closes the last gaps.
    const dust = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, vertexShader: "varying vec2 vH; uniform float uAsp; void main(){ vH=position.xy*vec2(uAsp,1.); gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: /* glsl */ `varying vec2 vH; uniform float uT,uF,uG,uAsp; ${SPLASH}${FLOW}
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float grains(vec2 p){ vec2 i=floor(p), f=fract(p)-.5; float a=h2(i); vec2 o=(vec2(h2(i+3.1),h2(i+7.7))-.5)*.62; return (.35+a)*smoothstep(.10+.24*a,.02,length(f-o)); }
void main(){ float r=length(vH)/length(vec2(uAsp,1.)); vec2 w=vH+flow(vH*1.3,uT)*.11; float cloud=n2(w*3.2+uT*.25)*.6+n2(w*8.-uT*.4)*.4;
  float into=smoothstep(cloud*.55+(1.-r)*.45,cloud*.55+(1.-r)*.45+.22,uF*1.24-.06), out_=smoothstep(cloud*.6+r*.4,cloud*.6+r*.4+.16,uG*1.2-.04), a=into*(1.-out_); if(a<.003) discard;
  float rim=out_*(1.-out_)*4.+into*(1.-into)*2.; vec3 c=hues(band(vH,uT)+cloud*.10)*(.10+.24*cloud)+hues(band(vH,uT)+.07)*(grains(w*34.)*.9+grains(w*71.+5.)*.55+${lean ? "0." : "grains(w*140.+9.)*.4"}); gl_FragColor=vec4(c*(1.+rim*2.4)*a,a); }` });
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dust); bed.frustumCulled = false; bed.renderOrder = 1; this.scene.add(bed);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(home, 3)); g.setAttribute("aR", new THREE.BufferAttribute(luck, 4));
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, vertexShader: /* glsl */ `attribute vec4 aR; uniform float uT,uF,uG,uAsp,uPx; varying vec3 vC; ${SPLASH}${FLOW}
void main(){ vec2 full=vec2(uAsp,1.), h=position.xy*full, way=normalize(h+1e-4); float r=length(h)/length(full);
  // In: from the edge, on a spiral, each at its own moment.
  float f=clamp((uF*1.3-(1.-r)*.55-aR.x*.32)/.42,0.,1.); f=f*f*(3.-2.*f); float left=1.-f;
  // Out: the middle first. They drift apart, sink and shrink.
  float g=clamp((uG*1.35-r*.55-aR.w*.32)/.46,0.,1.); vec2 p=h+flow(h*1.3+aR.xy*.4,uT)*(.05+.10*aR.z);
  p+=left*(way*(.45+.9*aR.y)+vec2(-way.y,way.x)*left*(.6+.6*aR.x)+flow(h*2.+3.,uT*.6)*.3); p+=way*g*g*(.35+aR.y*.8)+flow(h*2.2+aR.zw,uT*1.3)*g*.30; p.y-=g*g*.3;
  float big=pow(aR.z,5.), s=mix(.0065,.040,big)*(1.+.3*sin(uT*(2.+3.*aR.y)+aR.x*40.))*smoothstep(0.,.25,f)*(1.-g*g*.92); if(g>=1.||f<=0.) s=0.;
  gl_Position=vec4(p/full,0.,1.); gl_PointSize=s*uPx; if(s<=0.) gl_Position=vec4(2.,2.,2.,1.); float flare=left*2.2+4.*g*(1.-g)*1.6; vC=hues(band(h,uT)+aR.x*.07)*mix(1.9,.55,big)*(1.+flare); }`,
      fragmentShader: "varying vec3 vC; void main(){ vec2 q=gl_PointCoord*2.-1.; float d=dot(q,q); if(d>1.) discard; float a=smoothstep(1.,.25,d); gl_FragColor=vec4(vC*(.55+1.9*exp(-d*6.))*a,a*.92); }" });
    const dots = new THREE.Points(g, m); dots.frustumCulled = false; dots.renderOrder = 2; this.scene.add(dots); this.keep.push(g, m, dust, bed.geometry);
  }
  /** Some of them can be seen. */ get on(): boolean { return this.form > 0.001 && this.gone < 0.999; }
  /** Never painted yet. The graphics driver gets to know them with the very first picture, in which none of them shows, so that nobody has to wait for that later. */ private fresh = true; get due(): boolean { return this.on || this.fresh; }
  /** Before every picture they are part of. w, h: its size in dots. */
  set(time: number, w: number, h: number): void { this.fresh = false; const u = this.u; u.uT.value = time % 900; u.uF.value = clamp01(this.form); u.uG.value = clamp01(this.gone); u.uAsp.value = w / h; u.uPx.value = Math.min(h, w * 1.25); }
  dispose(): void { for (const k of this.keep) k.dispose(); }
}
