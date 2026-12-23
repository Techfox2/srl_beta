/** Gloved hands, made by tools/people/grip.py: closed round a bar that runs along y through the origin. */
import * as THREE from "three";
import { readBag } from "./bag.ts";
import { type CabinLight, cabinLit, NOISE3 } from "./cabin.ts";

/** Which way the forearm of the right hand pointed when it was modelled, from the wrist to the elbow. */
export const FORE = new THREE.Vector3(0.2, -0.6, 0.76).normalize();
/** Bends the cuff after the arm. at: the wrist, to: the turn from the modelled forearm to the real one. */
export interface Cuff { uWrist: { value: THREE.Vector3 }; uBend: { value: THREE.Vector4 } }
export interface Grip { /** Left and right. */ geo: [THREE.BufferGeometry, THREE.BufferGeometry]; /** The right wrist. */ wrist: THREE.Vector3 }
const files = import.meta.glob("../assets/people/grip.bin", { query: "?url", import: "default", eager: true }) as Record<string, string>;
let pending: Promise<Grip> | null = null;
export function loadGrip(): Promise<Grip> { return (pending ??= read().then((g) => (loadGrip.ready = g))); }
loadGrip.ready = null as Grip | null;
async function read(): Promise<Grip> {
  const b = await readBag<{ wrist: [number, number, number] }>(files["../assets/people/grip.bin"]!), p = b.f("h.p"), o = b.f("h.n"), ao = b.b("h.ao"), k = b.b("h.k"), idx = b.i("h.i"), n = ao.length;
  const make = (s: 1 | -1): THREE.BufferGeometry => {
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { let x = o[i * 2]!, y = o[i * 2 + 1]!; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const t = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = t; } const l = Math.hypot(x, y, z) || 1; P.set([p[i * 3]! * s, p[i * 3 + 1]!, p[i * 3 + 2]!], i * 3); N.set([(x / l) * s, y / l, z / l], i * 3); K.set([k[i * 3]!, k[i * 3 + 1]!, k[i * 3 + 2]!, ao[i]! * 4], i * 4); }
    const I = new Uint16Array(idx); if (s < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]!; I[i + 1] = I[i + 2]!; I[i + 2] = t; } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("aK", new THREE.BufferAttribute(K, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
  };
  return { geo: [make(-1), make(1)], wrist: new THREE.Vector3(...b.meta.wrist) };
}
/** Fabric on the back, suede inside, seams on the outside where they don't press, a strap round the wrist. aK: cuff, round the finger, along it, open sky. */
export function gloveMaterial(L: CabinLight, carM: { value: THREE.Matrix4 }, C: CabinLight, cuff: Cuff): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, C, cuff); cabinLit(s, L, carM, "(.30+.70*vK.w)*.86", true);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aK; varying vec4 vK; varying vec3 vO; uniform vec3 uWrist; uniform vec4 uBend; vec3 bent(vec3 v, float k){ vec4 q=normalize(mix(vec4(0.,0.,0.,1.),uBend,k)); return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }").replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nfloat ck=smoothstep(.0,.42,aK.x+.10); objectNormal=bent(objectNormal,ck);").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed=uWrist+bent(transformed-uWrist,ck); vK=vec4(aK.xyz,aK.w*255./252.); vO=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
varying vec4 vK; varying vec3 vO; uniform vec3 uA,uB,uC2; ${NOISE3} float gl(vec3 c){ return dot(c,vec3(.3,.6,.1)); }`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
float cf=vK.x, rd=vK.y, al=vK.z, foot=length(fwidth(vO)), rgh=.92, hgt=0.; vec3 main=mix(uB,vec3(gl(uB)),.12)*.82, deep=gl(uA)>.35?uA*.30:max(uA,vec3(.018)), col=deep; float weave=in3(vO*1500.), wk=1.-smoothstep(.3,1.3,foot*1100.);
float wr=fwidth(rd)+1e-4, wa=fwidth(al)+1e-4, wc=fwidth(cf)+1e-4; float hand=1.-smoothstep(.055-wc,.055+wc,cf);
// Back of the fingers in the first colour, the back of the hand dark with a band across the knuckles, the inside black suede.
float back=1.-smoothstep(.40-wr,.40+wr,rd), palm=smoothstep(.63-wr,.63+wr,rd);
float band=smoothstep(.30-wa,.30+wa,al)*(1.-smoothstep(.485-wa,.485+wa,al)); vec3 bk=mix(deep,main,max(band,smoothstep(.56-wa,.56+wa,al)*.0)); float thin=smoothstep(.0,.004,abs(al-.27)-.006); bk=mix(uC2,bk,mix(1.,thin,step(al,.4))); bk=mix(bk,main*.92,smoothstep(.53-wa,.53+wa,al)*(1.-smoothstep(.93-wa,.93+wa,al)));
vec3 side=deep*.8+.004; vec3 in_=vec3(.016,.016,.018); col=mix(side,bk,back); col=mix(col,in_,palm);
// Folds where the joints bend.
float j=0.; for(int i=0;i<3;i++){ float c=i==0?.60:i==1?.735:.865; j+=smoothstep(.034,.0,abs(al-c)); } float fold=(sin(al*330.+in3(vO*120.)*3.)*.5+.5)*j*back*hand; hgt+=fold*.00055; col*=1.-.22*fold;
// Outside seams, sewn with bright thread.
float s1=abs(rd-.40), s2=abs(rd-.63), se=min(s1,s2); float ridge=smoothstep(.030,.0,se)*hand*smoothstep(.10,.2,al); hgt+=ridge*.0010; float st=smoothstep(.010+wr,.004,se)*step(.42,fract((vO.x+vO.y+vO.z)*330.))*hand*smoothstep(.10,.2,al)*(1.-smoothstep(.0008,.0022,foot)); col=mix(col,mix(main,vec3(.82),.45),st*.75);
// Grip print on the inside.
{ vec2 q=vO.xy*vec2(210.,210.); q.x+=step(1.,mod(q.y,2.))*.5; vec2 f=fract(q)-.5; float d=smoothstep(.34,.24,length(f))*palm*hand*smoothstep(.12,.2,al); col=mix(col,vec3(.05),d*.7); hgt+=d*.00020; rgh=mix(rgh,.55,d); }
// Cuff, strap and hem.
float cu=1.-hand; vec3 cc=mix(main,deep,smoothstep(.55-wc,.55+wc,cf)); cc=mix(uC2,cc,smoothstep(.0,.006,abs(cf-.56)-.012)); float strap=smoothstep(.17-wc,.17+wc,cf)*(1.-smoothstep(.45-wc,.45+wc,cf)); cc=mix(cc,vec3(.020),strap); hgt+=strap*.0014*cu; float hemL=smoothstep(.010,.0,abs(cf-.90)); cc*=1.-.4*hemL; col=mix(col,cc,cu); hgt+=cu*(smoothstep(.02,.0,abs(cf-.90))*-.0004+in3(vO*vec3(60.,90.,60.))*.0016*(1.-strap));
float n2=in3(vO*vec3(34.,40.,37.)); hgt+=(n2*.0011+weave*.00013*wk)*(1.-palm*.5); col*=(.84+.26*n2)*mix(1.,.74+.5*weave,wk); diffuseColor.rgb=col;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=rgh;").replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal=bumped(-vViewPosition,normal,hgt);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{ float rim=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.); diffuseColor.rgb*=1.+rim*.9; }");
  };
  m.customProgramCacheKey = () => "srl-glove-1"; return m;
}
