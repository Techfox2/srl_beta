/**
 * The ground from close up. A patch of real things is laid out once, twenty thousand blades of grass or a few thousand stones, and photographed from straight above. The photo then covers the land.
 * It repeats without a seam, because whatever sticks out on one side is laid out on the other side too. The graphics chip does all of it before the first race, in less time than it takes to blink.
 * Red, green and blue say how the surface differs from its plain colour (two fifths mean not at all), the fourth how high it is.
 */
import * as THREE from "three";
import { rng } from "../../sim/math.ts";
import { lean } from "../path.ts";
import { again, press, sheet, snap, tear } from "./photo.ts";

export interface Tiles { grass: THREE.Texture; stones: THREE.Texture; tar: THREE.Texture }
/** Metres that one photo covers. */
export const PATCH = { grass: 2.4, stones: 1.7, tar: 1.35 } as const;
let made: Tiles | null = null; const none = new THREE.DataTexture(new Uint8Array([102, 102, 102, 128]), 1, 1); none.needsUpdate = true;
/** Before they are made there is a plain grey. */
export const tiles = (): Tiles => made ?? { grass: none, stones: none, tar: none };

type Thing = { x: number; y: number; z: number; s: number; turn: number; tilt: number; tone: number; kind: number };
/** Lays out a patch and takes the photo. `ground` is the colour and height of what lies below. */
function photo(r: THREE.WebGLRenderer, size: number, g: THREE.BufferGeometry, things: Thing[], look: string, ground: string, high: number): THREE.Texture {
  const more: Thing[] = []; for (const t of things) { const R = t.s * 1.2; for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) if ((dx || dz) && t.x + dx > -R && t.x + dx < 1 + R && t.z + dz > -R && t.z + dz < 1 + R) more.push({ ...t, x: t.x + dx, z: t.z + dz }); } const all = [...things, ...more], a = new Float32Array(all.length * 4), b = new Float32Array(all.length * 4); all.forEach((t, i) => { a.set([t.x, t.y, t.z, t.s], i * 4); b.set([t.turn, t.tilt, t.tone, t.kind], i * 4); });
  const geo = new THREE.InstancedBufferGeometry(); geo.index = g.index; for (const [k, v] of Object.entries(g.attributes)) geo.setAttribute(k, v); geo.setAttribute("iA", new THREE.InstancedBufferAttribute(a, 4)); geo.setAttribute("iB", new THREE.InstancedBufferAttribute(b, 4)); geo.instanceCount = all.length;
  const head = "uniform float uHigh; varying vec3 vP,vN; varying vec4 vB; varying vec2 vU;", H = { value: high };
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, toneMapped: false, uniforms: { uHigh: H }, vertexShader: `attribute vec4 iA,iB; ${head}
    void main(){ float c=cos(iB.x),s=sin(iB.x),q=cos(iB.y),w=sin(iB.y); vec3 p=position*iA.w; p=vec3(p.x,p.y*q-p.z*w,p.y*w+p.z*q); p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c)+iA.xyz; vec3 n=normal; n=vec3(n.x,n.y*q-n.z*w,n.y*w+n.z*q); vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); vP=p; vB=iB; vU=uv; gl_Position=vec4(p.x*2.-1.,p.z*2.-1.,1.-clamp(p.y/uHigh,0.,1.)*1.9-.02,1.); }`, fragmentShader: `${head} void main(){ vec3 n=normalize(vN); if(n.y<0.) n=-n; float h=clamp(vP.y/uHigh,0.,1.); vec3 c=vec3(.5); ${look} gl_FragColor=vec4(clamp(c,0.,1.),h); }` });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ toneMapped: false, depthTest: false, depthWrite: false, vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,.99,1.); }", fragmentShader: `varying vec2 v; float r(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float n(vec2 p,float k){ p*=k; vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(r(mod(i,k)),r(mod(i+vec2(1,0),k)),f.x),mix(r(mod(i+vec2(0,1),k)),r(mod(i+vec2(1,1),k)),f.x),f.y); } void main(){ vec3 c=vec3(.5); float h=0.; ${ground} gl_FragColor=vec4(clamp(c,0.,1.),h); }` }));
  const mesh = new THREE.Mesh(geo, m), s = new THREE.Scene(), cam = new THREE.Camera(); mesh.frustumCulled = floor.frustumCulled = false; floor.renderOrder = -1; mesh.renderOrder = 1; s.add(floor, mesh);
  // The smaller sizes are for the distance.
  const first = snap(r, s, cam, size, size), even = new THREE.Mesh(floor.geometry, new THREE.ShaderMaterial({ toneMapped: false, depthTest: false, depthWrite: false, uniforms: { t: { value: first } }, vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: "varying vec2 v; uniform sampler2D t; void main(){ vec4 c=textureLod(t,v,0.); gl_FragColor=vec4(c.rgb/max(textureLod(t,vec2(.5),20.).rgb,vec3(.02))*.4,c.a); }" })), s2 = new THREE.Scene(); even.frustumCulled = false; s2.add(even);
  /* Divided by its own average, once and for all. Otherwise every dot of every picture would have to ask for it. */ const t = snap(r, s2, cam, size, size, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: lean ? 3 : 4 }); tear(first); even.material.dispose();
  geo.dispose(); m.dispose(); floor.geometry.dispose(); (floor.material as THREE.Material).dispose(); return t;
}
/** One blade: a strip that gets narrower and bends over. */
function blade(): THREE.BufferGeometry { const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], N = 4; for (let i = 0; i <= N; i++) { const v = i / N, w = 0.045 * (1 - v ** 1.7) + 0.004, y = v * (1 - 0.32 * v), z = v * v * 0.55; for (const e of [-1, 1]) { pos.push(e * w, y, z); nor.push(e * 0.35, 0.55 + 0.5 * v, -0.75 + 0.5 * v); uv.push(e * 0.5 + 0.5, v); } if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; }
/** A broken stone. */
function stone(): THREE.BufferGeometry { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position!, r = rng(4), at = new Map<string, number>(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join(); const q = at.get(k) ?? at.set(k, 0.72 + r() * 0.36).get(k)!; p.setXYZ(i, p.getX(i) * q, p.getY(i) * q * 0.72, p.getZ(i) * q * 0.9); } g.computeVertexNormals(); return g; }

/** Makes the photos. Call once, when there is a renderer. */
export function layOut(r: THREE.WebGLRenderer): void {
  if (made) return; const m = (made = pictures(r)); again(sheet(m.tar), () => { const n = pictures(r); for (const k of ["grass", "stones", "tar"] as const) { press(r, n[k], sheet(m[k])); tear(n[k]); } });
}
function pictures(r: THREE.WebGLRenderer): Tiles {
  const q = rng(31), size = lean ? 512 : 1024;
  // Grass: tufts that lean their own way, dry blades among the green ones, clover, and soil where it is thin.
  const blades: Thing[] = []; for (let i = 0; i < 2300; i++) { const x = q(), z = q(), way = q() * 6.28, dry = q() < 0.13 ? 1 : 0, long = 0.7 + q() * 0.6; for (let k = 0; k < 11; k++) { const a = q() * 6.28, d = 0.017 * Math.sqrt(q()); blades.push({ x: x + Math.cos(a) * d, y: 0, z: z + Math.sin(a) * d, s: 0.036 * long * (0.6 + q() * 0.6), turn: way + (q() - 0.5) * 2.6, tilt: 0.25 + q() * 0.7, tone: q(), kind: dry && q() < 0.7 ? 1 : 0 }); } }
  const grass = photo(r, size, blade(), blades, "float up=vU.y, side=abs(vU.x-.5)*2.; float l=(.16+.92*pow(h,.62))*(.72+.5*vB.z)*(.86+.2*side)*(.72+.4*max(0.,dot(n,normalize(vec3(.35,.8,-.45))))); c=vB.w>.5?vec3(.80,.70,.42)*l:mix(vec3(.38,.56,.30),vec3(.62,.74,.36),up*.7+vB.z*.3)*l;", "float a=n(v,14.), b=n(v,61.), e=n(v,190.); c=vec3(.20,.165,.12)*(.55+.5*a+.35*b)*(.7+.6*e); c=mix(c,vec3(.12,.17,.08),smoothstep(.35,.75,a)*.6);", 0.034);
  const heap: Thing[] = []; for (let i = 0; i < 5200; i++) { const s = 0.0055 + 0.0135 * q() ** 2.2; heap.push({ x: q(), y: s * (0.15 + q() * 0.7), z: q(), s, turn: q() * 6.28, tilt: q() * 6.28, tone: q(), kind: q() }); }
  const stones = photo(r, size, stone(), heap, "float l=(.50+.62*max(0.,dot(n,normalize(vec3(.45,.75,-.4)))))*(.42+.72*pow(h,.5))*(.68+.55*vB.z); c=(vB.w<.12?vec3(.62,.44,.32):vB.w<.3?vec3(.36,.36,.38):vB.w<.38?vec3(.86,.84,.80):vec3(.60,.55,.47))*l;", "float a=n(v,40.), e=n(v,210.); c=vec3(.22,.19,.15)*(.6+.8*a)*(.7+.6*e);", 0.026);
  const grit: Thing[] = []; for (let i = 0; i < 9000; i++) { const s = 0.0024 + 0.0042 * q() ** 1.6; grit.push({ x: q(), y: -s * 0.35 + q() * s * 0.35, z: q(), s, turn: q() * 6.28, tilt: (q() - 0.5) * 0.8, tone: q(), kind: q() }); }
  const tar = photo(r, size, stone(), grit, "float l=(.62+.5*max(0.,dot(n,normalize(vec3(.4,.8,-.4)))))*(.55+.75*vB.z); c=(vB.w<.10?vec3(.78,.72,.64):vB.w<.2?vec3(.44,.50,.58):vec3(.55,.55,.56))*l;", "float a=n(v,24.), b=n(v,120.), e=n(v,240.); c=vec3(.30,.30,.315)*(.62+.42*a+.3*b)*(.62+.75*e); h=0.;", 0.0065);
  return { grass, stones, tar };
}
/** `patchOf` looks up a photo: one means "like the plain colour". The slopes of the place are handed in, because it is asked inside of branches, where the graphics chip loses count of them. */
export const TILE_GLSL = /* glsl */ `uniform sampler2D uGrassT,uStoneT,uTarT; uniform float uRush,uCut;
${lean ? "// Phones have little to spare for slanted looks: one size of the photo, halfway between what the near and the far side of a dot would need.\nvec4 patchOf(sampler2D t, vec2 p, vec2 gx, vec2 gy, float size){ vec4 c=textureLod(t,p/size,.25*log2(dot(gx,gx)*dot(gy,gy)+1e-18)+log2(512./size)); c.rgb*=2.5; return c; }" : "vec4 patchOf(sampler2D t, vec2 p, vec2 gx, vec2 gy, float size){ vec4 c=textureGrad(t,p/size,gx/size,gy/size); c.rgb*=2.5; return c; }"}
// The same photo at two angles, here one and there the other, by the lie of the land: then nobody sees that it repeats. Only where they meet does it take two looks.
vec4 patchTwice(sampler2D t, vec2 p, vec2 gx, vec2 gy, float size, float k){ mat2 m=mat2(.8,.6,-.6,.8)*.77; k=(k-.5)*mix(3.5,14.,smoothstep(.22,.62,uRush*uCut))+.5; if(k<.15) return patchOf(t,p,gx,gy,size); if(k>.85) return patchOf(t,m*p+3.7,m*gx,m*gy,size); vec4 a=patchOf(t,p,gx,gy,size), b=patchOf(t,m*p+3.7,m*gx,m*gy,size); return mix(a,b,smoothstep(.40,.60,k+(a.a-b.a)*.25)); }
// The faster it goes, the less is left of single stones and blades. From 200 km/h on only the streaks of drawnOut() are looked up.
const vec4 PLAIN=vec4(1.,1.,1.,.3);
vec4 slowTwice(sampler2D t, vec2 p, vec2 gx, vec2 gy, float size, float k){ if(uRush*uCut>=.62) return PLAIN; return mix(patchTwice(t,p,gx,gy,size,k),PLAIN,smoothstep(.4,.62,uRush*uCut)); }
vec4 slowOf(sampler2D t, vec2 p, vec2 gx, vec2 gy, float size){ if(uRush*uCut>=.62) return PLAIN; return mix(patchOf(t,p,gx,gy,size),PLAIN,smoothstep(.4,.62,uRush*uCut)); }
// At speed the stones of the road run into streaks along it. Averaging over a metre would take a hundred looks, so the photo is drawn out along the road instead: s along it, d across. Without that it only flickers, because every picture shows other stones.
vec4 drawnOut(vec4 c, sampler2D t, float s, float d, float size){ float k=smoothstep(.12,.62,uRush); if(k<=0.) return c; vec2 p=vec2(d,s*.045); return mix(c,mix(vec4(1.,1.,1.,c.a),patchOf(t,p,dFdx(p),dFdy(p),size),.62),k); }
// From some distance on nobody can tell a photo from its plain colour, so it isn't looked at any more.
vec4 near_(vec4 c, float dist, float end){ return mix(c,vec4(1.,1.,1.,.35),smoothstep(end*.6,end,dist)); }`;
/** For the uniforms of a shader that looks at the ground. */
/** Metres that the ground moves while the picture is taken. A camera is open for about a ninetieth of a second, and so long is what the eye expects to see run into one. */
export const rush = { value: 0 }; /** 1: what nobody can make out at speed is left out. 0 on Ultra: everything stays. */ export const cut = { value: 1 };
export const TILES = { uRush: rush, uCut: cut, uGrassT: { get value() { return tiles().grass; } }, uStoneT: { get value() { return tiles().stones; } }, uTarT: { get value() { return tiles().tar; } } };
