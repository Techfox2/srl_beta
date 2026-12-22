/** Car shaders: paint with liveries and decals, trim, crumpling, and the light-to-metal materialise effect. */
import * as THREE from "three";
import { decalAtlas, numberCell, type Look } from "./looks.ts";
import { PANEL_GLSL } from "./panels.ts";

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

const VERT_HEAD = /* glsl */ `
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
const VERT_BODY = /* glsl */ `
vObj = position; vObjN = normal; vCrush = 0.;
if(uCrushed>.5){ vec3 dq = crush(position); vCrush = length(dq); transformed += dq; }`;

/** Fragment pieces shared by every car material. */
const HOLO_HEAD = /* glsl */ `
uniform float uReveal; uniform float uTime; uniform float uCarLit;
varying vec3 vObj; varying vec3 vObjN; varying float vCrush;
float hash31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 splash(float t){ t=fract(t)*4.; vec3 y=vec3(.97,.91,.09), c=vec3(.18,.81,.88), k=vec3(.65,.11,.4), v=vec3(.28,.22,.93);
  return t<1.?mix(y,c,t):t<2.?mix(c,k,t-1.):t<3.?mix(k,v,t-2.):mix(v,y,t-3.); }`;
/** Runs last: decides hologram / seam of light / finished surface. uReveal 0 = nothing, 1 = outlines, 2 = solid. */
const HOLO_TAIL = /* glsl */ `
if(uReveal<2.){
  vec3 fq = vec3(5.,6.,5.), fw = fwidth(vObj)*fq + 1e-4; vec3 gp = smoothstep(fw*1.3, fw*.2, abs(fract(vObj*fq-.5)-.5)) * clamp(.22/fw,0.,1.);
  vec3 an = abs(normalize(vObjN)); float lines = max(gp.z*(1.-an.z*an.z), max(gp.y*(1.-an.y*an.y), gp.x*step(.75,an.y))); float rim = pow(1.-abs(dot(normalize(vViewPosition), normalize(normal))),3.);
  float grow = clamp(uReveal,0.,1.), solid = clamp(uReveal-1.,0.,1.);
  float cut = vObj.z + (hash31(floor(vObj*46.))-.5)*.34 - mix(3.3,-3.5,solid);
  if(cut > 0.){
    float seam = smoothstep(.34,0.,cut); vec3 sc=splash(vObj.y*.6+uTime*.4+vObj.z*.35); gl_FragColor.rgb += sc*sc*seam*seam*3.2;
  } else {
    float on = lines*.8+rim*.55; if(hash31(floor(vObj*22.)+floor(uTime*8.))>grow*1.3) on*=.12; if(on<.10) discard;
    vec3 blue = mix(vec3(.16,.55,1.),splash(vObj.z*.22+uTime*.25),smoothstep(.2,1.,solid+grow*.35));
    gl_FragColor = vec4(blue*on*(.6+1.5*grow),0.);
  }
}
gl_FragColor.rgb *= uCarLit; gl_FragColor.a = 0.;`;

export function sharedUniforms(row: number, crush: CrushTexture): CarUniforms {
  return {
    uCrush: { value: crush.tex }, uRow: { value: row }, uCrushed: { value: 0 }, uHide: { value: new THREE.Vector4() }, uDrop: { value: 0 }, uReveal: { value: 2 }, uTime: { value: 0 }, uCarLit: { value: 1 },
    uBrake: { value: 0 }, uHead: { value: 1 }, uDirt: { value: 0.12 }, uRain: { value: 0 }, uFlap: { value: 0 },
  };
}
export interface ArchSpec { zf: number; zr: number; rf: number; rr: number; yf: number; yr: number; xIn: number }
export interface DecalSpec { /** Door number: z, y, width; roof number: z, width (0 = none). */ door: [number, number, number]; roof: [number, number]; hood: [number, number]; side: [number, number, number]; tail: [number, number, number] }

export function paintMaterial(U: CarUniforms, panel: THREE.Texture, arch: ArchSpec | null, dc: DecalSpec, look: Look): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.3, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.25 });
  Object.assign(U, {
    uPanel: { value: panel }, uDecal: { value: decalAtlas().tex }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uPat: { value: 0 }, uNum: { value: 0 }, uBrand: { value: 0 }, uFinish: { value: 0 },
    uArch: { value: arch ? new THREE.Vector4(arch.zf, arch.zr, arch.rf, arch.rr) : new THREE.Vector4(0, 0, -1, -1) }, uArchY: { value: arch ? new THREE.Vector3(arch.yf, arch.yr, arch.xIn) : new THREE.Vector3() },
    uDoor: { value: new THREE.Vector3(...dc.door) }, uRoof: { value: new THREE.Vector4(...dc.roof, ...dc.hood) }, uSide: { value: new THREE.Vector3(...dc.side) }, uTail: { value: new THREE.Vector3(...dc.tail) },
  });
  setLook(U, look);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERT_HEAD}`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT_BODY}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
uniform sampler2D uPanel, uDecal; uniform vec3 uA,uB,uC; uniform float uPat,uNum,uBrand,uFinish,uBrake,uHead,uDirt; uniform vec4 uArch,uRoof; uniform vec3 uArchY,uDoor,uSide,uTail;
${HOLO_HEAD}
${PANEL_GLSL}
float cell(float id, vec2 uv){ if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) return 0.; vec2 c=vec2(mod(id,8.),floor(id/8.)); return texture2D(uDecal, vec2((c.x+.01+uv.x*.98)/8., 1.-(c.y+1.-uv.y*.98-.01)/8.), -1.).r; }
float edge(float d){ float w=fwidth(d)+1e-5; return smoothstep(-w,w,d); }
vec3 livery(vec3 p, vec3 n){
  float x=abs(p.x); vec3 c=uA; float l=p.z*.42;
  if(uPat<.5) return c;
  if(uPat<1.5){ float d=p.y-.42-l*.55-.10*sin(p.z*1.1); c=mix(c,uB,edge(-d)); c=mix(c,uC,edge(.035-abs(d-.05))); }
  else if(uPat<2.5){ float u=(p.y-.30)*1.5+l*.7; for(int i=0;i<3;i++){ float k=abs(u-.25-float(i)*.21); c=mix(c,i==0?uB:i==1?uC:mix(uB,uC,.5),edge(.065-k)*step(.5,abs(n.x)+.0)); } float h=abs(x-.0); if(abs(n.x)<.5){ for(int i=0;i<3;i++) c=mix(c,i==0?uB:i==1?uC:mix(uB,uC,.5),edge(.05-abs(h-.1-float(i)*.15))); } }
  else if(uPat<3.5){ float d=p.z-.25+(p.y-.6)*.9; c=mix(c,uB,edge(d)); c=mix(c,uC,edge(.05-abs(d+.10))); }
  else if(uPat<4.5){ float d=abs(fract((p.z+ (abs(n.x)>.5?abs(p.y-.62)*1.3:x*.9))*.62+.1)-.5)-.36; c=mix(c,uB,edge(-abs(d+.02)+.09)*smoothstep(1.9,-.6,-p.z)); c=mix(c,uC,edge(.02-abs(d+.14))*smoothstep(1.9,-.6,-p.z)); }
  else if(uPat<5.5){ vec2 q=abs(n.x)>.5?p.zy:p.zx; q=mat2(.707,-.707,.707,.707)*q*11.; float r=clamp((p.z+1.2)*.36,0.,1.); vec2 f=fract(q)-.5; c=mix(c,uB,edge(r*.74-length(f))); }
  else if(uPat<6.5){ float d1=p.z*.9+p.y*1.7-1.15, d2=p.z*1.5-p.y*1.1-.2; c=mix(c,uB,edge(d1)); c=mix(c,uC,edge(d1)*edge(-d2)*edge(d2+.85)); }
  else { c=mix(c,uB,edge(.24-abs(p.z-.95+p.y*.25))); c=mix(c,uC,edge(.045-abs(p.z-.60+p.y*.25))); c=mix(c,uB,edge(-p.z-1.75)); }
  return c;
}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
{ vec2 a=vec2(vObj.z-uArch.x, vObj.y-uArchY.x), b=vec2(vObj.z-uArch.y, vObj.y-uArchY.y);
  if(abs(vObj.x)>uArchY.z && vObj.y<1. && (length(a)<uArch.z||length(b)<uArch.w)) discard; }
vec3 oN = normalize(vObjN); vec4 pm = panel(vObj, oN);
vec3 col = livery(vObj, oN);
float lum = dot(col, vec3(.3,.6,.1)); vec3 mark = lum>.30?vec3(.012,.013,.02):vec3(.92,.91,.88);
float sgn = vObj.x>0.?-1.:1.;
if(abs(oN.x)>.45){
  float n1=cell(uNum, vec2(.5+sgn*(uDoor.x-vObj.z)/uDoor.z*-1., .5+(vObj.y-uDoor.y)/(uDoor.z*.5)));
  col=mix(col,mark,n1); float n2=cell(48.+uBrand, vec2(.5-sgn*(uSide.x-vObj.z)/uSide.z, .5+(vObj.y-uSide.y)/(uSide.z*.5))); col=mix(col,mark,n2);
  float n3=cell(48.+mod(uBrand+5.,16.), vec2(.5-sgn*(uTail.x-vObj.z)/uTail.z, .5+(vObj.y-uTail.y)/(uTail.z*.5))); col=mix(col,mark,n3);
} else if(oN.y>.5){
  if(uRoof.y>0.) col=mix(col,mark,cell(uNum, vec2(.5+vObj.x/uRoof.y, .5-(vObj.z-uRoof.x)/(uRoof.y*.5))));
  if(uRoof.w>0.) col=mix(col,mark,cell(48.+mod(uBrand+9.,16.), vec2(.5-vObj.x/uRoof.w, .5+(vObj.z-uRoof.z)/(uRoof.w*.5))));
}
float glass=smoothstep(.35,.65,pm.g), blk=smoothstep(.35,.65,pm.b), lamp=pm.a; float gap=pm.r;
float carbon=.5+.5*step(.5,fract((vObj.z+vObj.y+vObj.x)*38.))*step(.5,fract((vObj.z-vObj.y-vObj.x)*38.));
col=mix(col, vec3(.012,.013,.015)*(1.+carbon*.5), blk); col=mix(col, vec3(.006,.007,.009), glass);
col*=mix(.12,1.,gap);
float scr = clamp(vCrush*3.4-.32,0.,1.); float sn=vnoise(vObj*vec3(40.,70.,9.))*.6+vnoise(vObj*vec3(120.,160.,30.))*.4;
col=mix(col, vec3(.10,.10,.11), smoothstep(.66-scr*.24,.72-scr*.2,sn)*min(1.,scr*1.6)*(1.-glass)*.85);
float low=smoothstep(.55,.05,vObj.y); float dirt=uDirt*(.25+low)*(.6+.4*hash31(floor(vObj*40.))); col=mix(col, vec3(.09,.08,.07), clamp(dirt,0.,.7));
diffuseColor.rgb = col;`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `float roughnessFactor = roughness; roughnessFactor=mix(roughnessFactor,.62,uFinish); roughnessFactor=mix(roughnessFactor,.05,glass); roughnessFactor=mix(roughnessFactor,.5,blk); roughnessFactor=mix(roughnessFactor,.85,clamp(dirt*1.4+scr*.5,0.,1.));`)
      .replace("#include <metalnessmap_fragment>", /* glsl */ `float metalnessFactor = mix(metalness,0.,max(glass,blk));`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
{ float k=clamp(vCrush*9.,0.,1.); if(k>0.){ vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); if(dot(fn,normal)<0.) fn=-fn; normal=normalize(mix(normal,fn,k*.85)); } }
{ vec3 sp=vViewPosition; vec3 dx=dFdx(sp), dy=dFdy(sp); float hx=dFdx(gap), hy=dFdy(gap); vec3 r1=cross(dy,normal), r2=cross(normal,dx); float det=dot(dx,r1); vec3 g=sign(det)*(hx*r1+hy*r2); normal=normalize(abs(det)*normal+g*.004); }`)
      .replace("#include <clearcoat_normal_fragment_maps>", /* glsl */ `#include <clearcoat_normal_fragment_maps>
clearcoatNormal = normal;`)
      .replace("#include <lights_physical_fragment>", /* glsl */ `#include <lights_physical_fragment>
material.clearcoat *= (1.-uFinish*.85)*(1.-clamp(dirt*1.5+scr,0.,1.))*(1.-blk*.55);`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
if(lamp>.04){ float front=step(vObj.z,0.); vec3 head=vec3(1.,.97,.9)*uHead*14.*smoothstep(.5,1.,lamp); vec3 tail=vec3(1.,.012,.006)*(.55+uBrake*2.6)*smoothstep(.3,1.,lamp); totalEmissiveRadiance += mix(tail,head,front); }`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>\n${HOLO_TAIL}`);
  };
  m.customProgramCacheKey = () => "srl-paint-3";
  return m;
}
export function setLook(U: CarUniforms, l: Look): void {
  (U.uA!.value as THREE.Color).set(l.a); (U.uB!.value as THREE.Color).set(l.b); (U.uC!.value as THREE.Color).set(l.c);
  U.uPat!.value = l.pattern; U.uNum!.value = numberCell(l.num); U.uBrand!.value = (l.num * 7) % 16; U.uFinish!.value = l.finish;
}

/** Trim: one merged mesh. aCol colour (alpha > 0.5 takes the livery: .6 = A, .8 = B, 1 = C), aMat = roughness, metal, glow kind, part id. */
export function trimMaterial(U: CarUniforms, instanced = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute vec4 aCol; attribute vec4 aMat; varying vec4 vCol; varying vec4 vMat; ${instanced ? "attribute vec4 aInst; varying vec4 vInst;" : ""} uniform float uFlap;\n${VERT_HEAD}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvCol=aCol; vMat=aMat;\n${instanced ? "vInst=aInst; vObj=position; vObjN=normal; vCrush=0.;" : VERT_BODY}
${instanced ? "if((aMat.w>.5&&aMat.w<1.5&&aInst.z>.55)||(aMat.w>1.5&&aInst.z<.35)) transformed*=0.;" : `
float part=floor(aMat.w+.5); if((part==1.&&uHide.x>.5)||(part==2.&&uHide.y>.5)||(part==3.&&uHide.z>.5)||(part==4.&&uHide.y>.5)) transformed=vec3(0.,-50.,0.);
if(part==4.&&uFlap>0.) transformed.y+=uFlap*.06*step(0.,transformed.z);`}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec4 vCol; varying vec4 vMat; ${instanced ? "varying vec4 vInst;" : ""} uniform float uBrake,uHead,uRain; ${instanced ? "" : "uniform vec3 uA,uB,uC;"}\n${HOLO_HEAD}`)
      .replace("#include <color_fragment>", `diffuseColor.rgb=vCol.rgb; ${instanced ? "" : "if(vCol.a>.5) diffuseColor.rgb=vCol.a>.9?uC:vCol.a>.7?uB:uA;"} ${instanced ? "if(vMat.w>1.5){ float r=length(vObj.yz); diffuseColor.rgb*=.75+.25*sin(r*60.); if(fract(gl_FragCoord.x*.5+floor(gl_FragCoord.y)*.5)<.25&&vMat.w<2.5) discard; }" : ""}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=vMat.x;").replace("#include <metalnessmap_fragment>", "float metalnessFactor=vMat.y;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n{ float k=clamp(vCrush*9.,0.,1.); if(k>0.){ vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); normal=normalize(mix(normal,fn,k*.85)); } }`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
float kind=floor(vMat.z+.5);
if(kind==1.) totalEmissiveRadiance+=vec3(1.,.012,.006)*(.5+uBrake*2.8); else if(kind==2.) totalEmissiveRadiance+=vec3(1.,.97,.9)*uHead*16.; else if(kind==3.) totalEmissiveRadiance+=vec3(1.,.01,.01)*uRain*5.*step(.5,fract(uTime*4.)); else if(kind==4.) totalEmissiveRadiance+=diffuseColor.rgb*3.;
${instanced ? "if(kind==5.) totalEmissiveRadiance+=vec3(1.,.18,.02)*vInst.y*vInst.y*7.;" : ""}`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>\n${instanced ? HOLO_TAIL.replace(/uReveal/g, "vInst.x") : HOLO_TAIL}`);
  };
  m.customProgramCacheKey = () => `srl-trim-3-${instanced}`;
  return m;
}
