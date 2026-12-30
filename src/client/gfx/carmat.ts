/** Car shaders: paint with liveries and decals, trim, crumpling, and the light-to-metal materialise effect. */
import * as THREE from "three";
import { lean } from "../path.ts";
import type { Decal } from "./carfile.ts";
import { idleScreen } from "./dash.ts";
import { CELL_W, decalAtlas, numberCell, type Look } from "./looks.ts";

/** Crush lattice: 5 x 3 x 7 nodes over the body, one texture row per car. Vertices move with the nodes around them. */
export const LX = 5, LY = 3, LZ = 7, LN = LX * LY * LZ;
export class CrushTexture {
  readonly data: Float32Array; readonly tex: THREE.DataTexture;
  readonly rows: number;
  constructor(rows: number) {
    this.rows = rows;
    this.data = new Float32Array(LN * rows * 4);
    this.tex = new THREE.DataTexture(this.data, LN, rows, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
  }
}
export interface CarUniforms { [k: string]: THREE.IUniform }
export const BOX = new THREE.Vector3(1.05, 1.3, 2.75);

export const VERT_HEAD = /* glsl */ `
uniform sampler2D uCrush; uniform float uRow; uniform float uCrushed; uniform vec4 uHide; uniform float uDrop;
varying vec3 vObj; varying vec3 vObjN; varying float vCrush;
vec3 node(ivec3 c){ return texelFetch(uCrush, ivec2(c.x + ${LX}*c.y + ${LX * LY}*c.z, int(uRow)), 0).xyz; }
vec3 crush(vec3 p){
  vec3 g = clamp((p/vec3(${BOX.x * 2},${BOX.y},${BOX.z * 2}) + vec3(.5,0.,.5)), 0., 1.) * vec3(${LX - 1}.,${LY - 1}.,${LZ - 1}.);
  ivec3 b = ivec3(min(floor(g), vec3(${LX - 2}.,${LY - 2}.,${LZ - 2}.))); vec3 f = g - vec3(b); f = f*f*(3.-2.*f);
  vec3 r = mix(mix(mix(node(b),node(b+ivec3(1,0,0)),f.x),mix(node(b+ivec3(0,1,0)),node(b+ivec3(1,1,0)),f.x),f.y),
    mix(mix(node(b+ivec3(0,0,1)),node(b+ivec3(1,0,1)),f.x),mix(node(b+ivec3(0,1,1)),node(b+ivec3(1,1,1)),f.x),f.y),f.z);
  float m = length(r);
  // Sheet metal does not bend smoothly: folds grow with the depth of the dent.
  vec3 q = p*9.; vec3 w = sin(q.yzx*1.7+sin(q.zxy*2.3)) * cos(q.zxy*1.3+q);
  return r + w*m*.10;
}`;
export const VERT_BODY = /* glsl */ `
vObj = position; vObjN = normal; vCrush = 0.;
if(uCrushed>.5){ vec3 dq = crush(position); vCrush = length(dq); transformed += dq; }`;

/**
 * A car appears from one point: the middle of its floor, where the beam lands. From there it grows upwards and outwards, first its outlines, then the car. How far away a place is counts in metres, height a little more,
 * so that the roof is not there before the sills. `EDGE`: where the front stands in the beginning and in the end, far enough beyond the last wing for its torn edge.
 */
export const RISE = 1.35, EDGE = { lines: [-0.1, 4.5], solid: [-0.6, 4.2] } as const;
export const awayFrom = (x: number, y: number, z: number): number => Math.hypot(x, y * RISE, z);
/** Where the front stands, m from the middle of the floor: of the outlines (0 to 1) or of the finished car (1 to 2). */
export const frontAt = (reveal: number): number => { const [a, b] = reveal <= 1 ? EDGE.lines : EDGE.solid, k = Math.min(1, Math.max(0, reveal <= 1 ? reveal : reveal - 1)); return a + (b - a) * k; };
/** The same in the shaders: `front_` of the outlines or of the car, for a share of the way from 0 to 1. */
const f1 = (x: number): string => x.toFixed(2);
export const SPREADS = `float away_(vec3 p){ return length(p*vec3(1.,${f1(RISE)},1.)); } float lines_(float k){ return mix(${f1(EDGE.lines[0])},${f1(EDGE.lines[1])},k); } float solid_(float k){ return mix(${f1(EDGE.solid[0])},${f1(EDGE.solid[1])},k); }`;
/** Wheels are drawn by themselves and don't know where on the car they sit. This is how far one of them has come when the front has got that far: it waits for it, and then takes the shape it always takes. */
export function wheelReveal(reveal: number, away: number): number { if (reveal >= 2) return 2; const d = frontAt(reveal) - away; return reveal <= 1 ? Math.min(1, Math.max(0, (d - 0.1) / 2.3)) : 1 + Math.min(1, Math.max(0, (3.5 + d) / 7.2)); }

/** Fragment pieces shared by every car material. */
const HOLO_HEAD = /* glsl */ `
${SPREADS}
uniform float uReveal; uniform float uTime; uniform float uCarLit; uniform vec4 uFix,uFixR;
varying vec3 vObj; varying vec3 vObjN; varying float vCrush;
float hash31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 splash(float t){ t=fract(t)*4.; vec3 y=vec3(.97,.91,.09), c=vec3(.18,.81,.88), k=vec3(.65,.11,.4), v=vec3(.28,.22,.93);
  return t<1.?mix(y,c,t):t<2.?mix(c,k,t-1.):t<3.?mix(k,v,t-2.):mix(v,y,t-3.); }`;
/** Runs last: decides hologram / seam of light / finished surface. uReveal 0 = nothing, 1 = outlines, 2 = solid. */
/** One place on the car, or one part of it, can be less there than the rest: the crew is changing it. Middle and how much is there, reach and which part. */
const FIXING = /* glsl */ `bool fixed_(float part){ if(uFixR.w<-.5) return false; if(uFixR.w>.5) return abs(part-uFixR.w)<.5||(uFixR.w>1.5&&abs(part-4.)<.5); vec3 q=(vObj-uFix.xyz)/uFixR.xyz; return length(q)+(vnoise(vObj*vec3(9.,13.,9.))-.5)*.22<1.; }`;
const holo = (wheel: boolean): string => /* glsl */ `
/* What the crew changes, and every wheel, closes along a line of its own. */ ${wheel ? "float rv=vInst.x, along=(length(vObj.yz)-.18)*1.4; const bool own=true;" : "float rv=uReveal, along=0.; bool own=fixed_(vMat.w); if(own){ rv=min(rv,uFix.w); along=(vObj.z-uFix.z)/uFixR.z*3.1; }"}
if(rv<.004) discard;
if(rv<2.){
  vec3 fq = vec3(5.,6.,5.), fw = fwidth(vObj)*fq + 1e-4; vec3 gp = smoothstep(fw*1.3, fw*.2, abs(fract(vObj*fq-.5)-.5)) * clamp(.22/fw,0.,1.);
  vec3 an = abs(normalize(vObjN)); float lines = max(gp.z*(1.-an.z*an.z), max(gp.y*(1.-an.y*an.y), gp.x*step(.75,an.y))); float rim = pow(1.-abs(dot(normalize(vViewPosition), normalize(normal))),3.);
  float grow = clamp(rv,0.,1.), solid = clamp(rv-1.,0.,1.), far = away_(vObj);
  /* torn like the end of a brush stroke, not sawn off */ float cut = (own ? along-mix(3.5,-3.7,solid) : solid_(solid)-far) + (vnoise(vObj*vec3(7.,24.,2.2))-.5)*.85 + (vnoise(vObj*vec3(17.,58.,5.))-.5)*.30;
  if(cut > 0.){
    vec3 sc=splash(vObj.y*.5+vObj.z*.3+.2); float seam=smoothstep(.40,.34,cut); gl_FragColor.rgb = mix(gl_FragColor.rgb, sc*sc*1.25, seam*.92) + vec3(1.3,1.45,1.6)*smoothstep(.07,0.,cut);
  } else {
    float on = lines*.8+rim*.55; on*=smoothstep(-.06,.06,(own?grow*2.3-vObj.y*.9-.05:lines_(grow)-far)-vnoise(vObj*vec3(5.,18.,2.))*.8); if(on<.10) discard;
    vec3 blue = mix(vec3(.16,.55,1.),splash((own?vObj.z*.22:far*.24)+uTime*.25),smoothstep(.2,1.,solid+grow*.35));
    gl_FragColor = vec4(blue*on*(.6+1.5*grow),0.);
  }
}
gl_FragColor.rgb *= uCarLit; gl_FragColor.a = 0.;`;

/** What is too fine to be modelled: honeycomb behind an opening (10), and the prisms in the bottom of a lamp. Far away the pattern turns into its own average, so nothing flickers. */
const FINE = /* glsl */ `vec2 onto_(){ vec3 n=abs(vObjN); return n.y>.72?vObj.xz:n.x>.80?vObj.zy:vObj.xy; }
float comb_(vec2 p){ p/=.0165; const vec2 r=vec2(1.,1.7320508); vec2 a=mod(p,r)-r*.5, b=mod(p-r*.5,r)-r*.5, g=abs(dot(a,a)<dot(b,b)?a:b); float d=max(dot(g,vec2(.5,.8660254)),g.x), w=length(fwidth(p))*.7+1e-4; return mix(smoothstep(.405-w,.405+w,d),.30,smoothstep(.30,.75,w)); }
float prism_(vec2 p){ p*=95.; vec2 f=abs(fract(p)-.5); float w=length(fwidth(p)); return mix(.35+1.9*min(f.x,f.y)+.5*step(f.x,f.y),.80,smoothstep(.25,.7,w)); }`;

/** Lamps going by overhead: two lights of their own, only for cars, with a reflection as wide as the lamp. */
const PASSING = (on: "paint" | "trim" | "glass"): string => /* glsl */ `if(uLampA.w+uLampB.w>0.){ ${on === "paint" ? "float cr=material.clearcoatRoughness; material.clearcoatRoughness=max(cr,.13);" : on === "glass" ? "float cr=material.roughness; material.roughness=.12;" : ""} for(int q=0;q<2;q++){ vec4 L_=q<1?uLampA:uLampB; if(L_.w<=0.) continue; vec3 to=(viewMatrix*vec4(L_.xyz,1.)).xyz+vViewPosition; float l2=max(dot(to,to),9.); IncidentLight il; il.direction=to/sqrt(l2); il.color=uLampC*L_.w/l2; il.visible=true; RE_Direct(il,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight); } ${on === "paint" ? "material.clearcoatRoughness=cr;" : on === "glass" ? "material.roughness=cr;" : ""} }
#include <lights_fragment_end>`;
const PASSING_HEAD = "uniform vec4 uLampA,uLampB; uniform vec3 uLampC;";

export function sharedUniforms(row: number, crush: CrushTexture): CarUniforms {
  return {
    uCrush: { value: crush.tex }, uRow: { value: row }, uCrushed: { value: 0 }, /** Lost wings and mirrors, and the steering wheel. */ uHide: { value: new THREE.Vector4(0, 0, 0, 0) }, uDrop: { value: 0 }, uReveal: { value: 2 }, uFix: { value: new THREE.Vector4(0, 0, 0, 2) }, uFixR: { value: new THREE.Vector4(1, 1, 1, -1) }, /** How far away the new part still is. */ uFixAt: { value: new THREE.Vector3() }, uTime: { value: 0 }, uCarLit: { value: 1 },
    uBrake: { value: 0 }, uHead: { value: 1 }, uDirt: { value: 0.12 }, uRain: { value: 0 }, /** The amber lamps of a safety car. */ uBeacon: { value: 0 }, uFlap: { value: 0 }, /** Fans in the tail: how far from the middle, how high, how fast. */ uFan: { value: new THREE.Vector3() }, uDash: { value: idleScreen() }, uSteer: { value: 0 }, uWheelAt: { value: new THREE.Vector4() }, /** The driver sits in it: the cockpit is another model then. */ uSeat: { value: 0 }, /** Half width, belt line, from where to where: paint in there is the inside of the car. */ uBox: { value: new THREE.Vector4() }, /** How far forward the roof reaches just now: what lies ahead of it is left out. */ uLid: { value: 0 }, /** The left and the right mirror, for whoever sits in the car: where the middle of the glass goes, and how far it turns towards the driver, rad. And where it was, and how much larger it gets. */ uMirBy: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uMirMid: { value: [new THREE.Vector4(0, 0, 0, 1), new THREE.Vector4(0, 0, 0, 1)] }, /** The lamps over the road, behind and ahead: place in the world and power. */ uLampA: { value: new THREE.Vector4(0, 0, 0, 0) }, uLampB: { value: new THREE.Vector4(0, 0, 0, 0) }, uLampC: { value: new THREE.Color(1, 1, 1) },
    uMir: { value: null }, uMirOn: { value: 0 }, uMirAt: { value: [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(0, 0, 1, 1)] }, uMirTo: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  };
}
export const MAX_DECALS = 10;
/** Vertex data every car mesh carries: aCol = colour and livery slot, aMat = roughness, metalness, glow and part, baked shade. */
export const VERT_IN = /* glsl */ `attribute vec4 aCol; attribute vec4 aMat; varying vec4 vCol; varying vec4 vMat; varying float vShade;`;
export const VERT_SET = /* glsl */ `vCol=vec4(aCol.rgb*aCol.rgb*(aCol.rgb*.305+.682)+aCol.rgb*.0125,floor(aCol.a*5.1+.5)); { float gp=floor(aMat.z+.5); float gl=floor(gp/16.); vMat=vec4(aMat.x/255.,aMat.y/255.,gl,gp-gl*16.); } vShade=aMat.w/252.;`;
/** Baked shade darkens light from the surroundings, and reflections in hollows. */
export const SHADE = /* glsl */ `
{ float sh=min(1.,vShade); reflectedLight.indirectDiffuse*=sh; reflectedLight.directDiffuse*=mix(.45,1.,smoothstep(.0,.5,sh)); float nv=saturate(dot(normal,normalize(vViewPosition))); float so=clamp(pow(nv+sh,exp2(-16.*roughnessFactor-1.))-1.+sh,0.,1.); so=mix(sh*sh,so,.35); reflectedLight.indirectSpecular*=so; reflectedLight.directSpecular*=smoothstep(.05,.45,sh);
#ifdef USE_CLEARCOAT
clearcoatSpecularIndirect*=so; clearcoatSpecularDirect*=smoothstep(.05,.45,sh);
#endif
}`;
const CRUMPLED = /* glsl */ `{ float k=clamp(vCrush*9.,0.,1.); if(k>0.){ vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); if(dot(fn,normal)<0.) fn=-fn; normal=normalize(mix(normal,fn,k*.85)); } }`;

/** What is painted on a car: the names, the number and the pattern. Also for the picture of it in the car data, see plan.ts. */
export const SKIN = /* glsl */ `// Distance to a decal's outline, in the atlas's own units: above .5 is ink. px = size of a pixel in cells.
float ink(float id, vec2 uv, float px){ vec2 c=vec2(mod(id,8.),7.-floor(id/8.)); return textureLod(uDecal,(c+clamp(uv,.004,.996))/8.,max(0.,log2(px*${CELL_W}.)-1.)).r; }
float edge(float d){ float w=fwidth(d)+1e-5; return smoothstep(-w,w,d); }
// Which name goes on place k: the league's own, the team's boards, or whoever pays for it.
float brand(float k){ if(k>11.5) return uAds.x<-.5?60.:uAds.x; if(uAds.x<-.5) return 48.+mod(uBrand+k,12.); return k<.5?uAds.x:k<1.5?uAds.y:k<2.5?uAds.z:k<3.5?uAds.y:k<4.5?uAds.x:k<5.5?uAds.z:k<6.5?uAds.y:uAds.z; }
vec3 livery(vec3 p, vec3 n){
  float x=abs(p.x); vec3 c=uA; float l=p.z*.42;
  if(uPat<.5) return c;
  if(uPat<1.5){ float d=p.y-.42-l*.55-.10*sin(p.z*1.1); c=mix(c,uB,edge(-d)); c=mix(c,uC,edge(.022-abs(d-.045))); }
  else if(uPat<2.5){ float u=(p.y-.30)*1.5+l*.7; for(int i=0;i<3;i++){ float k=abs(u-.25-float(i)*.21); c=mix(c,i==0?uB:i==1?uC:mix(uB,uC,.5),edge(.065-k)*step(n.y,.55)); } if(n.y>=.55){ for(int i=0;i<3;i++) c=mix(c,i==0?uB:i==1?uC:mix(uB,uC,.5),edge(.05-abs(x-.1-float(i)*.15))); } }
  else if(uPat<3.5){ float d=p.z-.25+(p.y-.6)*.9; c=mix(c,uB,edge(d)); c=mix(c,uC,edge(.035-abs(d+.09))); }
  else if(uPat<4.5){ float d=abs(fract((p.z+ (abs(n.x)>.5?abs(p.y-.62)*1.3:x*.9))*.62+.1)-.5)-.36; c=mix(c,uB,edge(-abs(d+.02)+.09)*smoothstep(1.9,-.6,-p.z)); c=mix(c,uC,edge(.02-abs(d+.14))*smoothstep(1.9,-.6,-p.z)); }
  else if(uPat<5.5){ vec2 q=abs(n.x)>.5?p.zy:p.zx; q=mat2(.707,-.707,.707,.707)*q*11.; float r=clamp((p.z+1.2)*.36,0.,1.); vec2 f=fract(q)-.5; c=mix(c,uB,edge(r*.74-length(f))); }
  else if(uPat<6.5){ float d1=p.z*.9+p.y*1.7-1.15, d2=p.z*1.5-p.y*1.1-.2; c=mix(c,uB,edge(d1)); c=mix(c,uC,edge(d1)*edge(-d2)*edge(d2+.85)); }
  else { c=mix(c,uB,edge(.24-abs(p.z-.95+p.y*.25))); c=mix(c,uC,edge(.045-abs(p.z-.60+p.y*.25))); c=mix(c,uB,edge(-p.z-1.75)); }
  return c;
}`;
export const SKIN_IN = /* glsl */ `uniform sampler2D uDecal; uniform vec3 uA,uB,uC; uniform float uPat,uNum,uBrand; uniform vec3 uAds; uniform vec4 uDk[${MAX_DECALS}]; uniform float uDw[${MAX_DECALS}];`;
/** Gives `col`, the paint at this place, and `sticker`, whether there is something stuck on it. */
export const coat = (side: number): string => /* glsl */ `vec3 oN = normalize(vObjN); vec3 col = vCol.a>3.5?livery(vObj, oN):vCol.a>2.5?uC:vCol.a>1.5?uB:uA; float sticker=0.;
{ vec3 pf=fwidth(vObj); float pix=length(pf)*.72; int face=abs(oN.x)>.52?0:oN.y>.55?1:oN.z<0.?3:4;
  for(int i=0;i<${MAX_DECALS};i++){ vec4 k=uDk[i]; int f=int(k.x+.5); if(k.x<-.5||!(f==face||(f==2&&face==1)||(f==3&&vObj.y>.9&&oN.z<-.25))||(f==0&&vObj.x*sign(oN.x)<${side.toFixed(2)})) continue;
    vec2 q = f==0?vec2((k.y-vObj.z)*(vObj.x>0.?1.:-1.),vObj.y-k.z) : f==1?vec2(vObj.x-k.y,k.z-vObj.z) : f==2?vec2(k.y-vObj.x,vObj.z-k.z) : f==3?vec2(k.y-vObj.x,vObj.y-k.z) : vec2(vObj.x-k.y,vObj.y-k.z);
    if(f==2) q.x=(vObj.x-k.y)*-1.; vec2 uv=q/vec2(k.w,k.w*.5)+.5; if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) continue;
    vec3 at=f==0?vec3(vObj.x>0.?.95:-.95,k.z,k.y):f==1||f==2?vec3(k.y,.9,k.z):vec3(k.y,k.z,vObj.z); float num=step(uDw[i],-.5), px=pix/k.w, d=ink(num>.5?uNum:brand(uDw[i]),uv,px), w=clamp(px*${CELL_W}./50.,.004,.35);
    float lum=dot(f==3||abs(uAds.x-40.)<.5?col:livery(at,f==0?vec3(1.,0.,0.):vec3(0.,1.,0.)),vec3(.3,.6,.1)); bool light=lum>.24; vec3 mark=light?vec3(.008,.009,.014):vec3(.93,.92,.90);
    if(num>.5){ float o=smoothstep(.22-w,.22+w,d); col=mix(col,light?vec3(.93,.92,.90):vec3(.008,.009,.014),o); sticker=max(sticker,o); }
    float t=smoothstep(.5-w,.5+w,d); col=mix(col,mark,t); sticker=max(sticker,t); } }`;

/** `side`: how far out from the middle a surface has to be to carry the marks of the flanks. */
/** From the seat of a closed car the roof is left out: the eye of a game sits further back than a head does, and would look at the ceiling. The cockpit brings a brow of its own (tools/cars/inside.py). When the head turns it slides shut from behind (`uLid`), or one would look into the sky beside the door. */
const ROOFLESS = /* glsl */ `uniform float uSeat; uniform vec4 uBox; uniform float uLid; bool overhead(){ return uSeat>.5&&uBox.x>.3&&vObj.y>uBox.y+.11&&abs(vObj.x)<uBox.x+.12&&vObj.z>uBox.z-.1&&vObj.z<uBox.w; } bool roofed(){ return overhead()&&vObj.z<uLid; }`;
export function paintMaterial(U: CarUniforms, decals: Decal[], look: Look, side = 0): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ /* Colour below, lacquer above. The colour itself hardly mirrors anything: when it did, a bright sky lay on every car like chalk. */ color: 0xffffff, metalness: 0, roughness: 0.55, specularIntensity: 0.35, clearcoat: 1, clearcoatRoughness: 0.045, envMapIntensity: 1.15 });
  const dk = Array.from({ length: MAX_DECALS }, (_, i) => { const d = decals[i]; return d ? new THREE.Vector4(d[0], d[1], d[2], d[3]) : new THREE.Vector4(-1, 0, 0, 1); }), dw = Array.from({ length: MAX_DECALS }, (_, i) => decals[i]?.[4] ?? -2);
  Object.assign(U, { uDecal: { value: decalAtlas().tex }, uDk: { value: dk }, uDw: { value: dw }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uPat: { value: 0 }, uNum: { value: 0 }, uBrand: { value: 0 }, uAds: { value: new THREE.Vector3(-1, -1, -1) }, uFinish: { value: 0 } });
  setLook(U, look);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERT_IN}\n${VERT_HEAD}`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT_SET}\n${VERT_BODY}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
${PASSING_HEAD}
uniform sampler2D uDecal; ${lean ? "" : "uniform mat3 normalMatrix;"} uniform vec3 uA,uB,uC; uniform float uPat,uNum,uBrand,uFinish,uDirt; uniform vec3 uAds; uniform vec4 uDk[${MAX_DECALS}]; uniform float uDw[${MAX_DECALS}]; varying vec4 vCol; varying vec4 vMat; varying float vShade;
${HOLO_HEAD}
${FIXING}
${ROOFLESS}
${SKIN}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
${coat(side)}
float scr = clamp(vCrush*3.4-.32,0.,1.); float sn=vnoise(vObj*vec3(40.,70.,9.))*.6+vnoise(vObj*vec3(120.,160.,30.))*.4;
col=mix(col, vec3(.10,.10,.11), smoothstep(.66-scr*.24,.72-scr*.2,sn)*min(1.,scr*1.6)*.85);
float low=smoothstep(.55,.05,vObj.y); float dirt=uDirt*(.25+low)*(.55+.45*vnoise(vObj*vec3(9.,14.,4.))+.25*vnoise(vObj*60.)-.12); col=mix(col, vec3(.09,.08,.07), clamp(dirt,0.,.7));
float flake=0.; if(uFinish>1.5){ float fz=length(vViewPosition); flake=(1.-smoothstep(3.,14.,fz)); }
diffuseColor.rgb = col;
// From the seat you see the skin from behind, and the tub. Nobody paints those.
if(roofed()) discard;
bool within=uSeat>.5&&(!gl_FrontFacing||/* a duct in the roof */overhead()||(abs(vObj.x)<uBox.x&&/* the footwell reaches further forward, under the bonnet */vObj.y<uBox.y*(vObj.z>uBox.z?1.:.58)&&vObj.z>uBox.z-.9&&vObj.z<uBox.w)); if(within) diffuseColor.rgb=vec3(.020,.021,.025)*(.8+.4*vnoise(vObj*vec3(60.,60.,60.)));`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `float roughnessFactor = roughness; if(uFinish>.5&&uFinish<1.5) roughnessFactor=.62; else if(uFinish>1.5) roughnessFactor=.27; roughnessFactor=mix(roughnessFactor,.85,clamp(dirt*1.4+scr*.5,0.,1.)); if(within) roughnessFactor=.7;`)
      .replace("#include <metalnessmap_fragment>", /* glsl */ `float metalnessFactor = within?0.:(uFinish>1.5?.78:metalness)*(1.-sticker);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${CRUMPLED}`)
      .replace("#include <clearcoat_normal_fragment_maps>", /* glsl */ `#include <clearcoat_normal_fragment_maps>
${lean ? "" : `/* Lacquer is sprayed on panels laid by hand: over a door the reflection swings a little, and from close by it has the skin of an orange. */ { vec3 grain=vObj*230.; float near=1.-smoothstep(.12,.32,length(fwidth(grain))); normal=normalize(normal+normalMatrix*(sin(vObj.zxy*vec3(7.,5.,6.)+1.6*sin(vObj.yzx*vec3(4.,3.,5.)))*.0022+(vec3(vnoise(grain),vnoise(grain+19.),vnoise(grain+47.))-.5)*.012*near)); }`}
/* The colour lies under the lacquer. Looked at from the side, light has a longer way through it: it gets darker and fuller there, so a curve looks round. */ if(!within){ float nv=saturate(dot(normal,normalize(vViewPosition))); float deep=pow(1.-nv,1.6)*(uFinish>.5&&uFinish<1.5?.35:1.); vec3 full=diffuseColor.rgb*diffuseColor.rgb/max(.02,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))); diffuseColor.rgb=mix(diffuseColor.rgb*1.03,full*.62,deep*.75); }
clearcoatNormal = normal; if(flake>0.){ vec3 fc=floor(vObj*900.); vec3 fr=vec3(hash31(fc),hash31(fc+7.),hash31(fc+13.))-.5; normal=normalize(normal+fr*.22*flake); }`)
      .replace("#include <lights_physical_fragment>", /* glsl */ `#include <lights_physical_fragment>
material.clearcoatF0 = vec3(.07); /* Fresh lacquer, polished before every race: nearly twice what glass gives back. */ material.clearcoat *= within?0.:(uFinish>.5&&uFinish<1.5?.12:1.)*(1.-clamp(dirt*1.5+scr,0.,1.));`)
      .replace("#include <lights_fragment_maps>", /* glsl */ `#include <lights_fragment_maps>
/* What stands along the horizon, trees and stands and fences, is dark against the sky and mirrors as a line in every flank. Without it a door is one flat colour. */ { vec3 w=inverseTransformDirection(reflect(-geometryViewDir,geometryClearcoatNormal),viewMatrix); float top=.06+.045*vnoise(w*vec3(7.,0.,7.)+31.); clearcoatRadiance*=1.-.75*smoothstep(-.03,.0,w.y)*(1.-smoothstep(top,top+.05,w.y)); }`)
      .replace("#include <lights_fragment_end>", PASSING("paint"))
      .replace("#include <aomap_fragment>", SHADE)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>\n${holo(false)}`);
  };
  m.customProgramCacheKey = () => `srl-paint-14-${side}`;
  return m;
}
const NO_ADS: [number, number, number] = [-1, -1, -1];
export function setLook(U: CarUniforms, l: Look): void {
  (U.uA!.value as THREE.Color).set(l.a); (U.uB!.value as THREE.Color).set(l.b); (U.uC!.value as THREE.Color).set(l.c);
  U.uPat!.value = l.pattern; U.uNum!.value = numberCell(l.num); U.uBrand!.value = (l.num * 7) % 16; (U.uAds!.value as THREE.Vector3).set(...(l.ads ?? NO_ADS)); U.uFinish!.value = l.finish;
}

/** Everything that is not painted bodywork: carbon, rubber, metal, lamps, the cabin. Parts: 1 front wing or splitter, 2 rear wing, 3 mirrors, 4 moving flap (1 open for speed, -1 the flat race trim of the Volt), 5 steering wheel, 6 the cabin, 7 what turns in a fan; on wheels 1 spokes, 2 their blur. */
export function trimMaterial(U: CarUniforms, instanced = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERT_IN} ${instanced ? "attribute vec4 aInst; attribute vec3 aTint; varying vec4 vInst; varying vec3 vTint;" : ""} uniform float uFlap,uSteer,uSeat${instanced ? "" : ",uTime"}; uniform vec4 uWheelAt,uFixR; uniform vec3 uFixAt,uFan; uniform vec4 uMirBy[2],uMirMid[2];\n${VERT_HEAD}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT_SET}\n${instanced ? "vInst=aInst; vTint=aTint; vObj=position; vObjN=normal; vCrush=0.;" : VERT_BODY}
${instanced ? "if((vMat.w>.5&&vMat.w<1.5&&aInst.z>.55)||(vMat.w>1.5&&aInst.z<.35)) transformed*=0.;" : `
int part=int(vMat.w+.5); if((part==1&&uHide.x>.5)||(part==2&&uHide.y>.5)||(part==3&&uHide.z>.5)||(part==4&&uHide.y>.5)||(part==5&&uHide.w>.5)||(uSeat>.5&&(part==5||part==6||/* the plain black windows of the simpler models, known by their polish */(vMat.x>.05&&vMat.x<.07&&vMat.y>.08&&vMat.y<.12)))) transformed=vec3(0.,-50.,0.);
if(uFixR.w>.5&&(part==int(uFixR.w+.5)||(uFixR.w>1.5&&part==4))) transformed+=uFixAt;
if(part==3&&uSeat>.5) { vec4 to=position.x<0.?uMirBy[0]:uMirBy[1], was=position.x<0.?uMirMid[0]:uMirMid[1]; if(to.y>.1){ vec3 q=(transformed-was.xyz)*was.w; float c=cos(to.w), s=sin(to.w); transformed=vec3(q.x*c+q.z*s,q.y,q.z*c-q.x*s)+to.xyz; } }
if(part==4) transformed.y+=uFlap>0.?uFlap*.06*step(0.,transformed.z):uFlap*.055*smoothstep(2.3,2.48,transformed.z);
if(part==7){ float sd=sign(position.x), a=uTime*uFan.z*sd, c=cos(a), s=sin(a); vec2 q=transformed.xy-vec2(sd*uFan.x,uFan.y); transformed.xy+=vec2(q.x*c-q.y*s,q.x*s+q.y*c)-q; }
if(part==5){ vec3 q=transformed-uWheelAt.xyz; float c=cos(uWheelAt.w),s=-sin(uWheelAt.w),a=cos(uSteer),b=sin(uSteer); q=vec3(q.x,q.y*c+q.z*s,q.z*c-q.y*s); q=vec3(q.x*a-q.y*b,q.x*b+q.y*a,q.z); transformed=vec3(q.x,q.y*c-q.z*s,q.y*s+q.z*c)+uWheelAt.xyz; }`}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec4 vCol; varying vec4 vMat; varying float vShade; ${instanced ? "varying vec4 vInst; varying vec3 vTint;" : ""} uniform float uBrake,uHead,uRain,uBeacon; ${PASSING_HEAD} ${instanced ? "" : "uniform vec3 uA,uB,uC; uniform sampler2D uDash,uMir; uniform float uMirOn; uniform vec4 uMirAt[2],uMirTo[2];"}\n${HOLO_HEAD}\n${instanced ? "" : `${FIXING}\n${ROOFLESS}\n${FINE}`}`)
      .replace("#include <color_fragment>", `diffuseColor.rgb=vCol.rgb; ${instanced ? "if(vCol.a>.5) diffuseColor.rgb=vTint;" : "if(vCol.a>.5) diffuseColor.rgb=vCol.a>3.5?uA:vCol.a>2.5?uC:vCol.a>1.5?uB:uA; if(roofed()) discard; if(uSeat>.5&&!gl_FrontFacing) diffuseColor.rgb=vec3(.02,.021,.025);"} ${instanced ? "if(vCol.b<.06&&vCol.r>.7&&vCol.g>.4) diffuseColor.rgb=vInst.w<.5?vec3(.80,.79,.75):vInst.w<1.5?vCol.rgb:vec3(.03,.36,.92); if(vMat.w>1.5){ float r=length(vObj.yz); diffuseColor.rgb*=.75+.25*sin(r*60.); if(fract(gl_FragCoord.x*.5+floor(gl_FragCoord.y)*.5)<.25&&vMat.w<2.5) discard; }" : ""}`)
      .replace("#include <roughnessmap_fragment>", (instanced ? "" : "if(int(vMat.z+.5)==10){ float hx=comb_(onto_()); diffuseColor.rgb=mix(vec3(.0015),diffuseColor.rgb,hx); }\n") + "bool screen=int(vMat.z+.5)==4; if(screen) diffuseColor.rgb=vec3(.004); float roughnessFactor=screen?.22:vMat.x;").replace("#include <metalnessmap_fragment>", "float metalnessFactor=screen?0.:vMat.y;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${CRUMPLED}`)
      .replace("#include <lights_fragment_end>", PASSING("trim"))
      .replace("#include <aomap_fragment>", SHADE)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
int kind=int(vMat.z+.5);
if(kind==1) totalEmissiveRadiance+=vec3(1.,.012,.006)*(.5+uBrake*2.8)${instanced ? "" : "*(vMat.y>.2?prism_(onto_())*.10:1.)"}; else if(kind==2) totalEmissiveRadiance+=vec3(1.,.97,.9)*uHead*16.; else if(kind==3) totalEmissiveRadiance+=vec3(1.,.01,.01)*uRain*5.*step(.5,fract(uTime*4.)); ${instanced ? "" : "else if(kind==4) totalEmissiveRadiance+=texture2D(uDash,vMat.xy).rgb*1.15;"} else if(kind==6) totalEmissiveRadiance+=vec3(.93,.97,1.)*(.4+uHead*7.); else if(kind==9) totalEmissiveRadiance+=(diffuseColor.rgb+.04)*(1.2+uHead*5.); else if(kind==8){ float f=fract(uTime*1.3+(vObj.x>0.?0.:.5)); totalEmissiveRadiance+=vec3(1.,.34,.02)*uBeacon*(.12+11.*step(f,.48)*step(.24,fract(f*4.1))); }
${instanced ? "if(kind==5) totalEmissiveRadiance+=vec3(1.,.18,.02)*vInst.y*vInst.y*7.;" : ""}`)
      .replace("#include <opaque_fragment>", `${instanced ? "" : "if(int(vMat.z+.5)==7&&uMirOn>.5){ vec4 k=vObj.x<0.?uMirAt[0]:uMirAt[1], to=vObj.x<0.?uMirTo[0]:uMirTo[1]; vec2 q=clamp((vObj.xy-k.xy)/k.zw,0.,1.); vec2 e=min(q,1.-q); outgoingLight=texture2D(uMir,to.xy+vec2(1.-q.x,q.y)*to.zw).rgb*vec3(.83,.86,.88)*smoothstep(-.01,.05,min(e.x*1.8,e.y))+reflectedLight.directSpecular*.1; }"}\n#include <opaque_fragment>\n${holo(instanced)}`);
  };
  m.customProgramCacheKey = () => `srl-trim-20-${instanced}`;
  return m;
}

/** Windows and lamp covers: a dark tint that lets the cabin show, with full-strength reflections on top. */
export function glassMaterial(U: CarUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.02, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.1 });
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERT_IN}\n${VERT_HEAD}`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT_SET}\n${VERT_BODY}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec4 vCol; varying vec4 vMat; varying float vShade; uniform float uBrake; ${PASSING_HEAD}\n${HOLO_HEAD}\n${FIXING}`).replace("#include <lights_fragment_end>", PASSING("glass"))
      .replace("#include <color_fragment>", "/* A window comes in once the metal round it is there. */ if((uReveal<2.&&solid_(clamp(uReveal-1.,0.,1.))-away_(vObj)<.55)||(uFix.w<1.97&&uFixR.w<.5&&fixed_(0.))) discard; diffuseColor.rgb=vCol.rgb;").replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${CRUMPLED}`)
      .replace("#include <opaque_fragment>", `/* A clear cover, a coloured one in front of a lamp, or a window. */ bool dyed=vCol.r>.3&&vCol.g<.3; float tint=dyed?.46:vCol.r>.3?.05:.52; float cr=smoothstep(.10,.28,vCrush)*smoothstep(.45,.5,abs(fract(vnoise(vObj*vec3(9.,13.,7.))*6.)-.5)); float nv=saturate(dot(normal,normalize(vViewPosition))); tint=mix(tint,1.,pow(1.-nv,5.)); vec3 g=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)*tint+reflectedLight.directSpecular+reflectedLight.indirectSpecular; g=mix(g,vec3(.55),cr*.7); tint=max(tint,cr*.7); if(dyed) g+=vCol.rgb*(vCol.g<.05?.035+uBrake*.55:.03); gl_FragColor=vec4(g*uCarLit,tint);`);
  };
  m.customProgramCacheKey = () => "srl-glass-5";
  return m;
}
