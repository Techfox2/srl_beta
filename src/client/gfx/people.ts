/** People: faces, hair, race suits and helmets. Made by tools/people, dressed in the colours of a Look. */
import * as THREE from "three";
import { type CabinLight, cabinLit } from "./cabin.ts";
import { readBag, type Bag } from "./bag.ts";
import { bytesOf } from "../bytes.ts";
import { inflate, unpackMesh } from "./carfile.ts";
import { SHADE, VERT_IN, VERT_SET } from "./carmat.ts";
import { breath } from "./photo.ts";
import type { Speech } from "./speech.ts";
import { CELL_W, decalAtlas, numberCell, type Look } from "./looks.ts";

type P3 = [number, number, number];
export interface Figure { face: number; hair: number; /** Colours. */ skin: string; tint: string; eyes: number; /** 0 slim, 1 medium, 2 broad. */ build: number }
interface HeadMeta { hair: string[]; skins: P3[]; faces: { tone: boolean; brow: number; neck: P3; head: P3; k: Record<string, P3> }[] }
interface SuitMeta { joints: P3[]; chest: number[]; neckm: number[]; headm: number[]; neck: P3; carry: number[] | null; rest: P3[] }
interface Style { name: string; mesh?: number; shell?: "buzz" | "curls"; wear?: "cap" | "scarf" }
export const STYLES: Style[] = [{ name: "Short", mesh: 0 }, { name: "Side parting", mesh: 1 }, { name: "Swept back", mesh: 2 }, { name: "Crop", mesh: 3 }, { name: "Messy", mesh: 4 }, { name: "Curls", shell: "curls" }, { name: "Buzz cut", shell: "buzz" }, { name: "Shaved" }, { name: "Ponytail", mesh: 5 }, { name: "Bun", mesh: 6 }, { name: "Braid", mesh: 7 }, { name: "Bob", mesh: 8 }, { name: "Fringe", mesh: 9 }, { name: "Long parting", mesh: 10 }, { name: "Headscarf", wear: "scarf" }, { name: "Team cap", shell: "buzz", wear: "cap" }];
export const FACES = 12; export const EYES = ["#5a3417", "#8a5a2a", "#6f7a3a", "#4f7f63", "#4d7ea8", "#7f8f9c"]; export const BUILDS = ["Slim", "Medium", "Broad"];

// --- Files ----------------------------------------------------------------------------------------------
const files = import.meta.glob("../assets/people/*", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const url = (n: string): string => { const u = files[`../assets/people/${n}`]; if (!u) throw new Error(`No file people/${n}`); return u; };
const once = <T>(f: () => Promise<T>): (() => Promise<T>) => { let p: Promise<T> | null = null; return () => { if (!p) { p = f(); p.catch(() => { p = null; }); } return p; }; };
const heads = once(() => readBag<HeadMeta>(url("heads.bin")));
/** What a mouth does, and what is behind the lips: only for those who speak. */
const mouths = once(() => readBag<{ lip: number }>(url("talk.bin")));
const suits = new Map<string, () => Promise<Bag<SuitMeta>>>(); const suit = (n: string): Promise<Bag<SuitMeta>> => { let f = suits.get(n); if (!f) suits.set(n, (f = once(() => readBag<SuitMeta>(url(`${n}.bin`))))); return f(); };
const pics = new Map<string, () => Promise<THREE.Texture>>();
export function picture(n: string, colour: boolean): Promise<THREE.Texture> {
  let f = pics.get(n); if (!f) pics.set(n, (f = once(async () => { const t = await new THREE.TextureLoader().loadAsync(url(n)); t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; }))); return f();
}
export interface HelmetShape { near: THREE.BufferGeometry[]; mid: THREE.BufferGeometry[]; far: THREE.BufferGeometry[] }
/** Loads what sits in every car, so nobody drives without a driver. */
export const preloadDrivers = (): Promise<unknown> => Promise.all([loadHelmet(), suit("seat-sit"), suit("seat-lie")]).catch((e) => { console.warn("Driver models", e); });
/** Each level: painted shell, everything else. */
export const loadHelmet = once(async (): Promise<HelmetShape> => {
  const raw = await bytesOf(url("helmet.bin")), n = new DataView(raw.buffer).getUint32(4, true), h = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + n))) as { mats: Parameters<typeof unpackMesh>[4]; meshes: [string, number, number, number, number][] }, d = await inflate(raw.slice(8 + n)), out: HelmetShape = { near: [], mid: [], far: [] }; let o = 0;
  for (const [id, lod, cls, nv, ni] of h.meshes) { const r = unpackMesh(d, o, nv, ni, h.mats); o = r.next; (id === "body" ? out.near : lod ? out.far : out.mid)[cls] = r.g; } return out;
});

// --- Shared shader pieces ---------------------------------------------------------------------------------
export type Uniforms = Record<string, THREE.IUniform>;
const NOISE = /* glsl */ `
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float n31(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
const INK = /* glsl */ `uniform sampler2D uDecal; uniform sampler2D uName; uniform vec3 uA,uB,uC,uH,uH2; uniform float uPat,uNum,uBrand,uNamed,uDesign,uFinish; uniform vec3 uAds;
float brand(float k){ return uAds.x<-.5?48.+mod(uBrand+k,12.):k<.5?uAds.x:k<1.5?uAds.y:k<2.5?uAds.z:k<3.5?uAds.y:uAds.z; }
float ink(float id, vec2 uv, float px){ if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) return 0.; vec2 c=vec2(mod(id,8.),7.-floor(id/8.)); return textureLod(uDecal,(c+clamp(uv,.004,.996))/8.,max(0.,log2(px*${CELL_W}.)-1.)).r; }
float edge(float d){ float w=fwidth(d)+1e-5; return smoothstep(-w,w,d); }
float lum(vec3 c){ return dot(c,vec3(.3,.6,.1)); }
uniform float uPlain; vec3 mark(vec3 c, float id, vec2 uv, float px, bool ring){ if(uPlain>.5) return c; float d=ink(id,uv,px), w=clamp(px*${CELL_W}./50.,.004,.35); bool light=lum(c)>.24; vec3 m=light?vec3(.008,.009,.014):vec3(.93,.92,.90); if(ring) c=mix(c,vec3(1.)-m,smoothstep(.22-w,.22+w,d)); return mix(c,m,smoothstep(.5-w,.5+w,d)); }`;
/** Light that seeps through skin: a soft red edge where the main lamp fades. */
const SEEP = /* glsl */ `{ vec3 kl=normalize((viewMatrix*vec4(uKey,0.)).xyz); float nl=dot(normal,kl); float wr=max(0.,(nl+.5)/1.5); outgoingLight+=diffuseColor.rgb*vec3(1.,.30,.17)*max(0.,wr*wr-max(nl,0.))*uKeyI*mix(.2,.7,clamp(vAo,0.,1.)); }`;

/** A figure made of light: uShow 0 nothing, 1 outlines, 2 solid. HP is the point on the standing body. */
const HOLO = (at: string): string => /* glsl */ `
if(uShow<1.999){ vec3 hp=${at}; float grow=clamp(uShow,0.,1.), solid=clamp(uShow-1.,0.,1.), cut=mix(-.2,2.2,solid)-hp.y+(h31(floor(hp*60.))-.5)*.16;
  if(cut>0.){ float seam=smoothstep(.2,0.,cut); gl_FragColor.rgb+=vec3(.16,.72,1.)*seam*seam*2.6; }
  else { vec3 fq=vec3(13.), fw=fwidth(hp)*fq+1e-4, gp=smoothstep(fw*1.3,fw*.2,abs(fract(hp*fq-.5)-.5))*clamp(.25/fw,0.,1.); float rim=pow(1.-abs(dot(normalize(vViewPosition),normalize(normal))),2.), on=max(gp.x,max(gp.y,gp.z))*.5+rim*.8; if(h31(floor(hp*20.)+floor(uClock*7.))>grow*1.25) on*=.1; if(on<.1) discard; gl_FragColor.rgb=vec3(.12,.60,1.)*on*(.35+.9*grow); } }`;
/** What a visor's coating throws back: smoke, blue, gold, ruby, green. */
const VISOR: P3[] = [[0.05, 0.055, 0.065], [0.05, 0.16, 0.42], [0.50, 0.27, 0.05], [0.42, 0.05, 0.07], [0.05, 0.34, 0.16]];
let blank: THREE.Texture | null = null;
function noName(): THREE.Texture { if (!blank) { blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true; } return blank; }
const names = new Map<string, THREE.Texture>();
/** The driver's name as a stencil, for the back of the suit. */
function nameTexture(name: string): THREE.Texture {
  const s = name.trim().toUpperCase().slice(0, 14), had = names.get(s); if (had) return had; const c = document.createElement("canvas"); c.width = 768; c.height = 96; const x = c.getContext("2d")!; let q = 84; const set = () => { x.font = `italic 800 ${q}px "Archivo Variable", "Archivo", "Arial Black", sans-serif`; }; set(); while (q > 20 && x.measureText(s).width > 740) { q -= 4; set(); }
  x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff"; x.fillText(s, 384, 52); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; if (names.size > 24) { const k = names.keys().next().value!; names.get(k)!.dispose(); names.delete(k); } names.set(s, t); return t;
}
function lookUniforms(l: Look, name: string): Uniforms {
  const U: Uniforms = { uDecal: { value: decalAtlas().tex }, uName: { value: noName() }, uNamed: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uH: { value: new THREE.Color() }, uH2: { value: new THREE.Color() }, uPat: { value: 0 }, uNum: { value: 0 }, uBrand: { value: 0 }, uAds: { value: new THREE.Vector3(-1, -1, -1) }, uDesign: { value: 0 }, uFinish: { value: 0 }, uLit: { value: 1 }, uShow: { value: 2 }, uClock: { value: 0 }, uInside: { value: 0 }, uVisor: { value: new THREE.Vector3(0.16, 0.10, 0.30) }, uPlain: { value: 0 } }; dress(U, l, name); return U;
}
export function dress(U: Uniforms, l: Look, name: string): void {
  (U.uA!.value as THREE.Color).set(l.a); (U.uB!.value as THREE.Color).set(l.b); (U.uC!.value as THREE.Color).set(l.c); (U.uH!.value as THREE.Color).set(l.helmet); (U.uH2!.value as THREE.Color).set(l.helmet2); (U.uVisor!.value as THREE.Vector3).fromArray(VISOR[l.visor ?? l.num % 5] ?? VISOR[0]!); U.uPat!.value = l.pattern; U.uNum!.value = numberCell(l.num); U.uBrand!.value = (l.num * 7) % 16; if (l.ads) (U.uAds!.value as THREE.Vector3).set(...l.ads); else (U.uAds!.value as THREE.Vector3).setScalar(-1); U.uDesign!.value = l.design ?? 1 + (l.num % 7); U.uFinish!.value = l.finish; U.uPlain!.value = l.plain ? 1 : 0; U.uNamed!.value = name.trim() ? 1 : 0; U.uName!.value = name.trim() ? nameTexture(name) : noName();
}

// --- Materials --------------------------------------------------------------------------------------------
/** Suit, gloves, boots, belts. aRest is where a point sits on the pattern, so the print follows the cloth. */
function suitMaterial(U: Uniforms, cabin?: { L: CabinLight; M: { value: THREE.Matrix4 } }): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.8, sheen: 0.35, sheenRoughness: 0.55, sheenColor: new THREE.Color(0x9fb0c8), envMapIntensity: 0.9 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); if (cabin) cabinLit(s, cabin.L, cabin.M, "vAo*.9", true);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aRest; attribute vec2 aKind; varying vec3 vR; varying float vKind; varying float vAo;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvR=aRest; vKind=aKind.x; vAo=aKind.y/63.;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
varying vec3 vR; varying float vKind; varying float vAo; uniform vec3 uJ[8]; uniform float uLit,uInside,uShow,uClock;
${NOISE}
${INK}
float gRound;
/** The car's pattern, cut for a body. y counts from the waist, t runs down a sleeve. */
vec3 cut(vec3 p, bool arm, float t, float neck){
  vec3 c=uA; float y=p.y-uJ[1].y, x=arm?sign(p.x)*.30:p.x, h=arm?neck-.04-t*.34:y;
  if(uPat<.5) return c;
  if(uPat<1.5){ float d=h-.16-x*.75; c=mix(c,uB,edge(-d)*step(-.62,h)); c=mix(c,uC,edge(.014-abs(d-.026))); if(h<-.30) c=mix(c,uA,edge(-.42-h)); }
  else if(uPat<2.5){ for(int i=0;i<3;i++){ float d=arm?abs(t-.30-float(i)*.17)*.30:abs(h-.30+x*.62+float(i)*.072)*.85; c=mix(c,i==0?uB:i==1?uC:mix(uB,uC,.5),edge(.0235-d)); } }
  else if(uPat<3.5){ float d=x+.0; c=mix(c,uB,edge(-d)); c=mix(c,uC,edge(.010-abs(d+.012))*(arm?0.:1.)); }
  else if(uPat<4.5){ float d=h-.31+abs(x)*.75; if(!arm){ c=mix(c,uB,edge(.055-abs(d))); c=mix(c,uC,edge(.012-abs(d+.095))); } else { c=mix(c,uB,edge(.12-abs(t-.55))); c=mix(c,uC,edge(.025-abs(t-.82))); } }
  else if(uPat<5.5){ vec2 q=mat2(.707,-.707,.707,.707)*(arm?vec2(gRound,-t*.29):p.xy)*52.; float r=clamp((.42-h)*1.25,0.,1.); vec2 f=fract(q)-.5; c=mix(c,uB,edge(r*.76-length(f))); }
  else if(uPat<6.5){ float d1=h*.9+x*1.5-.13, d2=h*1.4-x*.8-.12; c=mix(c,uB,edge(-d1)); c=mix(c,uC,edge(-d1)*edge(d2+.16)*edge(-d2)); }
  else { float d=arm?abs(t-.62)-.16:abs(h-.17)-.055; c=mix(c,uB,edge(-d*(arm?.3:1.))); float e=arm?abs(t-.36)-.03:abs(h-.255)-.010; c=mix(c,uC,edge(-e*(arm?.3:1.))); }
  return c;
}`)
      .replace("#include <color_fragment>", /* glsl */ `
int kind=int(vKind+.5); vec3 q=vec3(abs(vR.x),vR.yz); vec3 SE=uJ[3]-uJ[2]; float up=dot(q-uJ[2],SE)/dot(SE,SE); float da=length(q-uJ[2]-SE*clamp(up,0.,1.)); { vec3 EW=uJ[4]-uJ[3]; float t2=dot(q-uJ[3],EW)/dot(EW,EW), db=length(q-uJ[3]-EW*clamp(t2,0.,1.3)); if(db<da&&t2>0.){ da=db; up=1.+t2*length(EW)/length(SE); } } float neck=uJ[0].y-uJ[1].y; float hole=min(up-.02,(.118-da)*4.); bool arm=hole>0.&&(vR.y>uJ[1].y-.05||q.x>.29); { vec3 ad=normalize(SE), a1=normalize(cross(ad,vec3(0.,0.,1.))), rv=q-uJ[2]-SE*up; gRound=atan(dot(rv,vec3(0.,0.,1.)),dot(rv,a1))*.056; } vec3 fn=normalize(cross(dFdx(vR),dFdy(vR))); bool front=fn.z<0.;  float px=length(fwidth(vR))*.72; vec3 col=uA; float rough=.8, seam=9.; float y=vR.y-uJ[1].y;
if(uInside>.5&&(kind==1&&y>.2||kind==8||kind==3||!arm&&y>neck-.24)) discard;
if(uPlain>.5&&(kind==7||kind==8)) discard;
if(uInside>1.5&&(kind==5||arm&&up>1.05&&dot(q-uJ[4],normalize(uJ[4]-uJ[3]))>-.035)) discard;
if(kind==0||kind==4){
  col=cut(vR,arm,up,neck);
  // Yoke, side panels and piping, as on every made-to-measure suit.
  if(!arm){ float side=abs(q.x)-(y>0.?.150:.165); if(uPat>.5&&uPat!=3.) { float leg=edge(-(y+.10))*edge(q.x-.196+max(0.,-(y+.55))*.02); col=mix(col,uB,leg); col=mix(col,uC,edge(.004-abs(q.x-.193+max(0.,-(y+.55))*.02))*step(y,-.10)); } else col=mix(col,uC,edge(.006-abs(q.x-.192))*step(y,-.10)); }
  seam=min(seam,abs(hole)/max(fwidth(hole),1e-6)*px); if(!arm){ seam=min(seam,abs(y-neck+.105+.02*cos(vR.x*12.))); if(y<-.12) seam=min(seam,abs(vR.x)); float ky=vR.y-uJ[6].y; if(front&&y<-.2) seam=min(seam,min(abs(ky-.085),abs(ky+.085))); } else { seam=min(seam,abs(up-1.02)*.28); }
  float pl=px;
  if(!arm){
    vec2 f=vec2(front?-vR.x:vR.x,y);
    if(front&&y>.02){ col=mark(col,60.,(f-vec2(.085,neck-.155))/vec2(.095,.0475)+.5,pl/.095,false); col=mark(col,brand(1.),(f-vec2(-.085,neck-.155))/vec2(.105,.0525)+.5,pl/.105,false); col=mark(col,brand(0.),(f-vec2(0.,neck-.285))/vec2(.235,.1175)+.5,pl/.235,false); }
    if(!front&&y>.02){ col=mark(col,uNum,(f-vec2(0.,neck-.30))/vec2(.30,.15)+.5,pl/.30,true); if(uNamed>.5){ vec2 nv=(f-vec2(0.,neck-.175))/vec2(.29,.03625)+.5; if(nv.x>0.&&nv.x<1.&&nv.y>0.&&nv.y<1.) col=mix(col,lum(col)>.24?vec3(.01):vec3(.93),texture2D(uName,nv).a); } }
    if(front&&y<-.30&&y>-.48) col=mark(col,brand(vR.x>0.?3.:5.),(vec2(f.x-(vR.x>0.?-.098:.098),y+.36))/vec2(.115,.0575)+.5,pl/.115,false);
  } else if(up<.95){ vec2 f=vec2((vR.x>0.?-1.:1.)*(vR.z-uJ[2].z-.01),(.36-up)*.29); col=mark(col,uNum,f/vec2(.125,.0625)+.5,px/.125,true); col=mark(col,brand(2.),(f+vec2(0.,.085))/vec2(.11,.055)+.5,px/.11,false); }
  if(kind==4){ col*=.86; float z=abs(vR.x); if(z<.0035){ col=mix(vec3(.45),vec3(.10),step(.5,fract(vR.y*260.))*step(z,.0028)); rough=.35; } seam=min(seam,abs(z-.0105)); }
  float st=smoothstep(.0011+px*.6,.0002,seam)*clamp(.0022/px,0.,1.); col*=1.-.42*st; float dash=smoothstep(.0009+px*.6,.0,abs(seam-.0035))*step(.35,fract((vR.x+vR.y+vR.z)*190.)); col=mix(col,col*.6+.05,dash*.55*clamp(.0016/px-.6,0.,1.));
} else if(kind==1){ col=uB; if(uPat<.5) col=uC; col*=1.-.12*step(.5,fract((vR.x*.7+vR.z)*170.))*clamp(.003/px,0.,1.); rough=.9; }
else if(kind==2){ col=vec3(.016); rough=.55; if(abs(vR.x)<.024&&front){ col=vec3(.42); rough=.3; } seam=9.; }
else if(kind==3){ col=uC; rough=.72; }
else if(kind==5){ vec3 hd=normalize(uJ[4]-uJ[3]), hb=normalize(cross(vec3(0.,0.,1.),hd)), r=q-uJ[4]; float al=dot(r,hd), bk=dot(r,hb), sd=r.z; col=vec3(.017); rough=.84; float pad=edge(.0-(.0-bk)-.012)*edge(al-.028)*edge(.112-al); vec3 pc=lum(uB)<.03?uA:uB; col=mix(col,pc,pad); col=mix(col,pc*.45,pad*smoothstep(.0014,.0,abs(fract(al*42.)-.5)/42.)); col=mix(col,uC,edge(.0022-abs(al-.030))*edge(bk-.0)); if(al<-.002) { col=pc; if(al<-.030) col=uC; } col*=.86+.28*n31(vR*170.); }
else if(kind==6){ float zf=vR.z, h=vR.y; col=vec3(.020); rough=.55; if(h<.013){ col=vec3(.30,.29,.27); rough=.9; col*=.8+.4*step(.5,fract(zf*150.)); } else { float toe=edge(-(zf+.175)+.012*cos(vR.x*30.)); vec3 k=lum(uB)<.03?uA:uB; col=mix(col,k*.92,edge(.0335-abs(zf+.105-(h-.05)*.25))*edge(h-.026)); float st1=abs(abs(zf+.105-(h-.05)*.25)-.0305); seam=min(seam,min(st1,abs(zf+.175-.012*cos(vR.x*30.)))); col=mix(col,uC,edge(.0026-abs(h-.0165))); col=mix(col,vec3(.05),toe); if(abs(zf+.105-(h-.05)*.25)<.026&&abs(vR.x)>.028) col=mark(col,60.,vec2((vR.x>0.?-1.:1.)*sign(fn.x*vR.x)*(zf+.105),h-.046)/vec2(.046,.023)+.5,px/.046,false); float tw=n31(vR*260.); col*=.8+.4*tw; col*=1.-.4*smoothstep(.0011+px*.6,.0002,seam)*clamp(.0022/px,0.,1.); } }
else if(kind==7){ col=mix(vec3(.60,.015,.02),vec3(.02),step(.5,fract(uNum*.37))); float w=fract((vR.x+vR.y)*420.); col*=.88+.12*step(.5,w)*clamp(.0014/px,0.,1.); rough=.6; }
else if(kind==8){ vec2 w=floor(vR.xy*420.); col=vec3(.018)*(1.+.5*mod(w.x+w.y,2.)*clamp(.0016/px,0.,1.)); rough=.28; }
diffuseColor.rgb=col;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=rough;")
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
if(kind<2||kind==5||kind==7){ float fz=length(vViewPosition), k=(1.-smoothstep(1.,6.,fz)); vec3 np=vR*vec3(38.,30.,38.); float e=n31(np)*.6+n31(np*2.7)*.4+n31(vR*420.)*.10*(1.-smoothstep(.6,2.2,fz)); vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition); vec3 r1=cross(dy,normal),r2=cross(normal,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(e)*r1+dFdy(e)*r2)*.0042*k; vec3 qn=abs(det)*normal+g; if(dot(qn,qn)>1e-24) normal=normalize(qn); }`)
      .replace("#include <aomap_fragment>", "{ float sh=clamp(vAo,0.,1.); reflectedLight.indirectDiffuse*=sh; reflectedLight.directDiffuse*=mix(.35,1.,smoothstep(.0,.6,sh)); reflectedLight.indirectSpecular*=sh*sh; reflectedLight.directSpecular*=smoothstep(.1,.5,sh); }")
      .replace("#include <opaque_fragment>", `outgoingLight*=uLit;\n#include <opaque_fragment>\n${HOLO("vR")}\ngl_FragColor.a=0.;`);
  }; m.customProgramCacheKey = () => (cabin ? "srl-suit-4-in" : "srl-suit-4"); return m;
}
const BUMP = /* glsl */ `vec3 bumped(vec3 n, float dhx, float dhy){ vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition); vec3 r1=cross(dy,n),r2=cross(n,dx); float det=dot(dx,r1); vec3 q=abs(det)*n+sign(det)*(dhx*r1+dhy*r2); float l=dot(q,q); return l>1e-24?q/sqrt(l):n; }`;
export function skinMaterial(U: Uniforms, map: THREE.Texture): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.5, specularIntensity: 0.55, envMapIntensity: 0.95 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aAo; varying float vAo; varying float vHair; varying vec3 vP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAo=aAo.x; vHair=aAo.y; vP=aFace;").replace("varying vec3 vP;", "attribute vec3 aFace; varying vec3 vP;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vAo; varying float vHair; varying vec3 vP; uniform vec3 uTone,uKey,uHairC; uniform float uKeyI,uStubble,uLit;\n${NOISE}\n${BUMP}`)
      .replace("#include <map_fragment>", /* glsl */ `#include <map_fragment>
{ diffuseColor.rgb*=uTone; float cap=smoothstep(.05,.75,vHair+.25*(n31(vP*420.)-.5)); diffuseColor.rgb=mix(diffuseColor.rgb,uHairC*.45+diffuseColor.rgb*.22,uStubble*cap*(.6+.4*n31(vP*1100.))); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=roughness; { float o=smoothstep(.045,.0,abs(vP.x))*smoothstep(-.07,-.085,vP.z); roughnessFactor-=.09*o; float lips=smoothstep(.026,.018,abs(vP.x))*smoothstep(.012,.007,abs(vP.y+.068)); roughnessFactor-=.10*lips; }")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n{ float k=1.-smoothstep(.6,3.,length(vViewPosition)); float h=dot(texture2D(map,vMapUv).rgb,vec3(.33))*.0011+n31(vP*620.)*.00016; normal=bumped(normal,dFdx(h)*k*1.,dFdy(h)*k*1.); }")
      .replace("#include <aomap_fragment>", "{ float sh=clamp(vAo,0.,1.); vec3 bl=mix(vec3(sh),sqrt(vec3(sh)),vec3(.8,.35,.25)); reflectedLight.indirectDiffuse*=bl; reflectedLight.directDiffuse*=mix(vec3(.4,.28,.25),vec3(1.),smoothstep(.0,.65,sh)); reflectedLight.indirectSpecular*=sh*sh; reflectedLight.directSpecular*=smoothstep(.15,.6,sh); }")
      .replace("#include <opaque_fragment>", `${SEEP}\noutgoingLight*=uLit;\n#include <opaque_fragment>\ngl_FragColor.a=0.;`);
  }; m.customProgramCacheKey = () => "srl-skin-1"; return m;
}
export function eyeMaterial(U: Uniforms, map: THREE.Texture): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vUp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvUp=normal.y;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vUp; uniform vec3 uIris; uniform vec2 uGaze; uniform float uLit;").replace("#include <map_fragment>", /* glsl */ `
{ vec2 u=vMapUv-uGaze; vec4 t=texture2D(map,u); float r=length(u-.5); float ir=smoothstep(.203,.186,r); float pu=smoothstep(.078,.064,r); float g=dot(t.rgb,vec3(.33)); vec3 iris=uIris*(.35+3.4*g)*mix(1.25,.75,smoothstep(.10,.19,r)); iris*=1.-.75*smoothstep(.172,.2,r); vec3 white=t.rgb*vec3(.98,.95,.93); vec3 c=mix(white,iris,ir); c=mix(c,vec3(.004),pu); c*=mix(.30,1.,smoothstep(.55,-.05,vUp)); diffuseColor.rgb=c; }`)
      .replace("#include <opaque_fragment>", "outgoingLight*=uLit;\n#include <opaque_fragment>\ngl_FragColor.a=0.;");
  }; m.customProgramCacheKey = () => "srl-eye-1"; return m;
}
/** Brows and lashes: a stencil in the hair's colour. */
export function strandMaterial(U: Uniforms, map: THREE.Texture, lash: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.75, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uHairC; uniform float uLit;").replace("#include <map_fragment>", `{ float a=texture2D(map,vMapUv).r; diffuseColor=vec4(${lash ? "vec3(.012,.009,.008)" : "uHairC*.42+vec3(.004)"},a*${lash ? ".95" : ".92"}); }`).replace("#include <opaque_fragment>", "outgoingLight*=uLit;\n#include <opaque_fragment>"); }; m.blending = THREE.CustomBlending; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.customProgramCacheKey = () => `srl-strand-${lash}`; return m;
}
/** Light on strands: two highlights that run across them, the second in the hair's own colour. */
const STRANDS = /* glsl */ `
#undef RE_Direct
vec3 gT; float gS;
void RE_Direct_Hair(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
  vec3 L=directLight.direction, N=geometryNormal; float nl=dot(N,L), tl=dot(gT,L); float df=mix(saturate(nl*.72+.28),sqrt(max(0.,1.-tl*tl)),.35)*smoothstep(-.35,.25,nl);
  reflectedLight.directDiffuse+=directLight.color*df*BRDF_Lambert(material.diffuseColor);
  vec3 H=normalize(L+geometryViewDir), t1=normalize(gT+N*(-.05+(gS-.5)*.26)), t2=normalize(gT+N*(.12+(gS-.5)*.34)); float a=dot(t1,H), b=dot(t2,H), front=smoothstep(-.2,.6,nl);
  reflectedLight.directSpecular+=directLight.color*front*(vec3(.030)*pow(max(0.,1.-a*a),70.)+material.diffuseColor*.42*pow(max(0.,1.-b*b),13.)*(.35+gS));
}
#define RE_Direct RE_Direct_Hair`;
/** Hair is drawn twice: the solid part, then the thin ends over it. */
export function hairMaterial(U: Uniforms, map: THREE.Texture, chunky: boolean, ends: boolean): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.62, side: THREE.DoubleSide, specularIntensity: 0.22, envMapIntensity: 0.9 }); if (ends) { m.transparent = true; m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; } else { m.alphaToCoverage = true; m.alphaTest = 0.001; }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aFace,aT; attribute float aRim; varying vec3 vP,vT; varying float vRim;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=aFace; vRim=aRim;").replace("#include <skinnormal_vertex>", "#include <skinnormal_vertex>\nvT=normalMatrix*(skinMatrix*vec4(aT,0.)).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform vec3 uHairC; uniform float uLit; varying vec3 vP,vT; varying float vRim;\n${NOISE}\n${BUMP}`).replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${STRANDS}`).replace("#include <map_fragment>", /* glsl */ `
{ vec4 t=texture2D(map,vMapUv); float g=t.r; ${chunky ? "vec3 w=vP*vec3(520.,90.,520.); g=.25+.6*n31(w)+.25*n31(vP*70.);" : ""} gS=clamp(g,0.,1.); vec3 c=uHairC*mix(.22,1.20,gS*gS*(3.-2.*gS)); c*=.84+.32*n31(vP*70.); c*=mix(.5,1.,smoothstep(-.12,.02,vP.y)); float a=t.a; a*=smoothstep(.02,.42,vRim*1.15+(gS-.62)*.9); ${ends ? "a=smoothstep(.04,.62,a)*.96; if(a<.01) discard;" : "a=clamp((a-.62)/max(fwidth(a),.05)+.5,0.,1.);"} diffuseColor=vec4(c,a); }`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
{ vec3 T=vT; T-=normal*dot(T,normal); float l=dot(T,T); gT=l>1e-8?T/sqrt(l):normalize(cross(normal,vec3(1.,0.,0.))); float kf=1.-smoothstep(.7,4.,length(vViewPosition)); normal=bumped(normal,dFdx(gS)*.0014*kf,dFdy(gS)*.0014*kf); }`)
      .replace("#include <aomap_fragment>", "{ float d=mix(.35,1.,gS); reflectedLight.indirectSpecular*=d*.6; reflectedLight.indirectDiffuse*=mix(.55,1.,gS); }")
      .replace("#include <opaque_fragment>", "outgoingLight*=uLit;\n#include <opaque_fragment>");
  }; m.customProgramCacheKey = () => `srl-hair-2-${chunky}-${ends}`; return m;
}
/** Very short hair: thin layers over the scalp, each with fewer strands than the one below. */
function shellMaterial(U: Uniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aFace; attribute vec2 aLayer; varying vec3 vP; varying vec2 vL;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=aFace; vL=aLayer;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform vec3 uHairC; uniform float uLit; varying vec3 vP; varying vec2 vL;\n${NOISE}`).replace("#include <map_fragment>", /* glsl */ `
{ float n=n31(vP*760.)*.7+h31(floor(vP*1500.))*.3; if(n<vL.x*.62+(1.-vL.y)*.75) discard; diffuseColor.rgb=uHairC*mix(.45,1.1,vL.x); }`).replace("#include <opaque_fragment>", "outgoingLight*=uLit;\n#include <opaque_fragment>\ngl_FragColor.a=0.;");
  }; m.customProgramCacheKey = () => "srl-shell-2"; return m;
}
/** Curls: strands along the ribbon, dark towards the scalp. */
function curlMaterial(U: Uniforms): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.7, side: THREE.DoubleSide, specularIntensity: 0.15 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aFace,aT; attribute vec2 aLayer; varying vec3 vP,vT; varying vec2 vL;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=aFace; vL=aLayer;").replace("#include <skinnormal_vertex>", "#include <skinnormal_vertex>\nvT=normalMatrix*(skinMatrix*vec4(aT,0.)).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform vec3 uHairC; uniform float uLit; varying vec3 vP,vT; varying vec2 vL;\n${NOISE}`).replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${STRANDS}`).replace("#include <map_fragment>", /* glsl */ `
float deep=clamp(vL.x*1.5,0.,1.); { float x=fract(vL.y), k=floor(vL.y); gS=.25+.75*n31(vec3(x*7.,vL.x*3.,k*3.7)); diffuseColor.rgb=uHairC*mix(.25,1.15,gS)*mix(.18,1.,deep)*(.8+.4*h31(vec3(k,1.,2.))); }`)
      .replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;").replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n{ vec3 T=vT-normal*dot(vT,normal); float l=dot(T,T); gT=l>1e-8?T/sqrt(l):vec3(0.,1.,0.); }")
      .replace("#include <aomap_fragment>", "{ float d=mix(.12,1.,deep); reflectedLight.indirectSpecular*=d*.4; reflectedLight.indirectDiffuse*=d; reflectedLight.directDiffuse*=mix(.4,1.,deep); reflectedLight.directSpecular*=deep*deep*1.4; }").replace("#include <opaque_fragment>", "outgoingLight*=uLit;\n#include <opaque_fragment>\ngl_FragColor.a=0.;");
  }; m.customProgramCacheKey = () => "srl-curl-1"; return m;
}
function clothMaterial(U: Uniforms, cap: boolean): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ roughness: cap ? 0.75 : 0.62, side: THREE.DoubleSide, sheen: 0.2, sheenRoughness: 0.45, sheenColor: new THREE.Color(0xc8ccd8) });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aFace; attribute vec2 aUv; varying vec3 vP; varying vec2 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=aFace; vW=aUv;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vP; varying vec2 vW; uniform float uLit;\n${NOISE}\n${INK}\n${BUMP}`).replace("#include <map_fragment>", cap ? /* glsl */ `
{ float u=atan(vP.x,-(vP.z-.085))/6.2832; float px=length(fwidth(vP))*.72; vec3 c=uA; float seam=9.; if(vW.y<1.5){ float pn=abs(fract(u*6.+.5)-.5)/6.; seam=min(pn*.55*(1.-vW.y*.85),abs(vW.y-.06)*.11); if(vW.y>.975) c=uC; else { c=mix(c,uC,edge(.010-abs(vW.y-.028))*step(.17,abs(u))); vec2 q=vec2(-vP.x,vP.y-.094); if(abs(u)<.17) c=mark(c,60.,q/vec2(.092,.046)+.5,px/.092,false); vec2 qs=vec2((vP.x>0.?-1.:1.)*(vP.z-.075),vP.y-.066); if(abs(u)>.17&&abs(u)<.33) c=mark(c,uNum,qs/vec2(.070,.035)+.5,px/.070,true); vec2 qb=vec2(vP.x,vP.y-.050); if(abs(u)>.40) c=mark(c,brand(0.),qb/vec2(.070,.035)+.5,px/.070,false); } if(!gl_FrontFacing) c=uA*.35; } else if(vW.y<3.){ float r=vW.y-2.; vec3 pk=dot(abs(uB-uA),vec3(1.))<.08?uC:uB; c=mix(pk,uC,edge(r-.93)); seam=abs(fract(r*6.)-.5)*.0117; } else c=uA*.55; c*=1.-.35*smoothstep(.0008+px*.5,.0,seam)*clamp(.002/px,0.,1.); diffuseColor.rgb=c*(.94+.12*n31(vP*900.)); }` : /* glsl */ `
{ vec3 c=mix(uB,vec3(lum(uB)),.25); vec2 e=vec2(vP.x/.0615,(vP.y+.024)/(vP.y>-.024?.083:.0885)); float px=length(fwidth(vP))*.72; c*=1.-.3*smoothstep(.0008+px*.5,0.,abs(length(e)-1.145)*.068)*step(vP.z,.07)*clamp(.002/px,0.,1.); c*=.90+.14*n31(vP*vec3(800.)); diffuseColor.rgb=c; }`)
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n{ float k=1.-smoothstep(.6,3.,length(vViewPosition)); float h=n31(vP*620.)*.0003; normal=bumped(normal,dFdx(h)*k,dFdy(h)*k); }")
      .replace("#include <opaque_fragment>", "outgoingLight*=uLit;\n#include <opaque_fragment>\ngl_FragColor.a=0.;");
  }; m.customProgramCacheKey = () => `srl-cloth-2-${cap}`; return m;
}
/** Helmet: shell with one of eight designs, visor, vents. Coordinates: middle of the head, face -z. */
export function helmetMaterial(U: Uniforms, shell: boolean): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial(shell ? { color: 0xffffff, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 } : { color: 0xffffff, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.03 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERT_IN}\nvarying vec3 vP; varying vec3 vN0;`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT_SET}\nvP=position; vN0=normal;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec4 vCol; varying vec4 vMat; varying float vShade; varying vec3 vP; varying vec3 vN0; uniform float uLit,uShow,uClock; uniform vec3 uVisor;\n${NOISE}\n${INK}
vec3 design(vec3 p){
  float x=abs(p.x), back=p.z, y=p.y; vec3 c=uH; float d;
  if(uDesign<.5) return c;
  if(uDesign<1.5){ c=mix(c,uH2,edge(.030-x)); c=mix(c,uC,edge(.0052-abs(x-.041))); c=mix(c,uH2,edge(.007-abs(x-.056))); d=y+.082-back*.10; c=mix(c,uH2,edge(-d)); c=mix(c,uC,edge(.0042-abs(d-.010))); }
  else if(uDesign<2.5){ float w=back*.55-y*1.0-.022; float zig=abs(fract(back*7.+.25)-.5)*.045; d=w+zig-.010; c=mix(c,uH2,edge(.030-abs(d))); c=mix(c,uC,edge(.0052-abs(abs(d)-.038))); c=mix(c,uH2,edge(-(y+.098))); }
  else if(uDesign<3.5){ d=y-.055+back*.22; c=mix(c,uH2,edge(d)); c=mix(c,uC,edge(.0068-abs(d+.012))); c=mix(c,uC,edge(.0030-abs(d+.027))); d=y+.074-back*.12; c=mix(c,uH2,edge(-d)); c=mix(c,uC,edge(.0042-abs(d-.012))); }
  else if(uDesign<4.5){ d=p.x+back*.18*sin(y*16.); c=mix(c,uH2,edge(d)); c=mix(c,uC,edge(.0060-abs(d))); }
  else if(uDesign<5.5){ d=abs(fract((back+x*.95)*8.2)-.5)-.27; c=mix(c,uH2,edge(-d*.12)*edge(.092-x)*edge(y-.012)); c=mix(c,uC,edge(.0052-abs(x-.098))*edge(y-.012)); c=mix(c,uH2,edge(-(y+.078-back*.14))); }
  else if(uDesign<6.5){ float n=n31(p*19.+uNum)*.62+n31(p*47.)*.28+n31(p*120.)*.10; float g=n+back*1.6-.18; c=mix(c,uH2,edge(g-.56)); c=mix(c,uC,edge(g-.56)*edge(.70-g)*edge(n31(p*31.+9.)-.42)); }
  else { d=.062-abs(y-.016-back*.38)-abs(back-.03)*.24; float f=abs(fract((back*1.0+y*.55)*17.)-.5); c=mix(c,uH2,edge(d)*edge(back+.045)); c=mix(c,uC,edge(d)*edge(back+.045)*edge(.12-f)); c=mix(c,uH2,edge(.0160-x)*edge(y-.03)); }
  return c;
}`)
      .replace("#include <color_fragment>", shell ? /* glsl */ `
{ vec3 c=vCol.a>3.5?design(vP):vCol.a>2.5?uC:vCol.a>1.5?uH2:vCol.rgb; float px=length(fwidth(vP))*.72;
  if(vCol.a>3.5){ vec3 n=normalize(vN0); if(abs(n.x)>.5&&vP.z>.0){ vec2 q=vec2((.074-vP.z)*(vP.x>0.?1.:-1.),vP.y-.018); c=mark(c,uNum,q/vec2(.105,.0525)+.5,px/.105,true); } if(n.y>.55){ vec2 q=vec2(vP.x,.042-vP.z); c=mark(c,uNum,q/vec2(.085,.0425)+.5,px/.085,true); } if(n.z>.35&&vP.y<.02){ vec2 q=vec2(vP.x,vP.y+.042); c=mark(c,60.,q/vec2(.085,.0425)+.5,px/.085,false); } if(n.z<-.2&&vP.y<-.05){ vec2 q=vec2(-vP.x,vP.y+.083); c=mark(c,brand(0.),q/vec2(.072,.036)+.5,px/.072,false); } }
  diffuseColor.rgb=c; }` : /* glsl */ `
{ vec3 c=vCol.a>3.5?uH:vCol.a>2.5?uC:vCol.a>1.5?uH2:vCol.rgb; float px=length(fwidth(vP))*.72; if(vCol.a>1.5&&vCol.a<2.5){ c=uH2; vec2 q=vec2(-vP.x,vP.y-.040); c=mark(c,60.,q/vec2(.050,.025)+.5,px/.050,false); c=mark(c,brand(1.),(q-vec2(sign(-vP.x)*.052,.0))/vec2(.044,.022)+.5,px/.044,false); } if(vMat.z>.5&&vMat.z<1.5) c=vec3(.004,.005,.008); diffuseColor.rgb=c; }`)
      .replace("#include <roughnessmap_fragment>", shell ? "float roughnessFactor=uFinish>.5&&uFinish<1.5?.6:uFinish>1.5?.25:.34;" : "float roughnessFactor=vMat.x; if(vMat.z>.5&&vMat.z<1.5) roughnessFactor=.07;")
      .replace("#include <metalnessmap_fragment>", shell ? "float metalnessFactor=uFinish>1.5?.75:0.;" : "float metalnessFactor=vMat.y;")
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>\n${shell ? "material.clearcoat*=uFinish>.5&&uFinish<1.5?.12:1.;" : "if(vMat.z<.5) material.clearcoat*=vMat.x<.3?1.:0.; else { float nv=saturate(dot(normal,normalize(vViewPosition))); material.specularColor=mix(vec3(.05),uVisor+uVisor.brg*1.1*pow(1.-nv,1.5),.85); }"}`)
      .replace("#include <aomap_fragment>", SHADE).replace("#include <opaque_fragment>", `outgoingLight*=uLit;\n#include <opaque_fragment>\n${HOLO("vP+vec3(0.,1.6,0.)")}\ngl_FragColor.a=0.;`);
  }; m.customProgramCacheKey = () => `srl-helmet-5-${shell}`; return m;
}
export function makeHelmet(H: HelmetShape, U: Uniforms, level: 0 | 1 | 2): THREE.Group {
  const g = new THREE.Group(), q = level === 0 ? H.near : level === 1 ? H.mid : H.far; q.forEach((geo, i) => { if (geo) { const o = new THREE.Mesh(geo, helmetMaterial(U, i === 0)); o.castShadow = o.receiveShadow = true; g.add(o); } }); return g;
}
export { lookUniforms };

/** Teeth and everyday cloth: an ordinary surface, darker where it lies in a fold or behind the lips (`wet`). */
export function plain(o: THREE.MeshStandardMaterialParameters, U: Uniforms, wet = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(o); m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aAo; varying float vAo; varying vec3 vIn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAo=aAo.x; vIn=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vAo; varying vec3 vIn; uniform float uLit;").replace("#include <aomap_fragment>", "{ float sh=clamp(vAo,0.,1.); reflectedLight.indirectDiffuse*=sh; reflectedLight.directDiffuse*=mix(.35,1.,smoothstep(.0,.6,sh)); reflectedLight.indirectSpecular*=sh*sh; reflectedLight.directSpecular*=smoothstep(.1,.5,sh); }").replace("#include <opaque_fragment>", `outgoingLight*=uLit${wet ? "*uMouth*vec3(1.,.84,.72)" : ""};\n#include <opaque_fragment>\ngl_FragColor.a=0.;`); if (wet) s.fragmentShader = s.fragmentShader.replace("uniform float uLit;", "uniform float uLit; uniform float uMouth;");
  }; m.customProgramCacheKey = () => `srl-plain-${wet}`; return m;
}

// --- Heads ------------------------------------------------------------------------------------------------
/** The points everything on a head hangs from, moved into the pose of a body. */
interface Shape { P: Float32Array; F: Float32Array; N: Float32Array; blink: Float32Array; smile: Float32Array; W: Uint8Array; R: Float32Array; /** Only of those who speak. */ open?: Float32Array; round?: Float32Array; teeth?: THREE.BufferGeometry; tongue?: THREE.BufferGeometry }
const unit3 = (a: Float32Array): void => { for (let i = 0; i < a.length; i += 3) { const l = Math.hypot(a[i]!, a[i + 1]!, a[i + 2]!) || 1; a[i]! /= l; a[i + 1]! /= l; a[i + 2]! /= l; } };
function addNormals(P: ArrayLike<number>, idx: ArrayLike<number>, at: (i: number) => number, N: Float32Array): void {
  for (let t = 0; t < idx.length; t += 3) { const a = at(idx[t]!) * 3, b = at(idx[t + 1]!) * 3, c = at(idx[t + 2]!) * 3, ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!, x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [a, b, c]) { N[k]! += x; N[k + 1]! += y; N[k + 2]! += z; } } unit3(N);
}
function shape(H: Bag<HeadMeta>, face: number, S: SuitMeta, T: Bag<{ lip: number }> | null = null): Shape {
  const mean = H.f("face"), d = H.f(`face${face}`), n = mean.length / 3, F = new Float32Array(n * 3), P = new Float32Array(n * 3), N = new Float32Array(n * 3), W = H.b("bones"), R = new Float32Array(n * 9); for (let i = 0; i < F.length; i++) F[i] = mean[i]! + d[i]!;
  const c = H.f("skin.c"); addNormals(F, H.i("skin.i"), (i) => c[i]!, N); const move = (name: string, H_: Bag<unknown> = H) => { const at = H_.f(`${name}.at`), v = H_.f(name), o = new Float32Array(n * 3); for (let i = 0; i < at.length; i++) for (let a = 0; a < 3; a++) o[at[i]! * 3 + a] = v[i * 3 + a]!; return o; }, blink = move("blink"), smile = move("smile"), me = H.meta.faces[face]!, M = [S.chest, S.neckm, S.headm], open = T ? move("open", T) : undefined, round = T ? move("round", T) : undefined;
  for (let i = 0; i < n; i++) {
    const w = [1 - (W[i * 2]! + W[i * 2 + 1]!) / 255, W[i * 2]! / 255, W[i * 2 + 1]! / 255], m = new Array<number>(12).fill(0); for (let k = 0; k < 3; k++) for (let a = 0; a < 12; a++) m[a]! += w[k]! * M[k]![a]!;
    const p = [0, 1, 2].map((a) => F[i * 3 + a]! - me.neck[a]! + S.neck[a]!), turn = (v: Float32Array) => { const x = v[i * 3]!, y = v[i * 3 + 1]!, z = v[i * 3 + 2]!; for (let a = 0; a < 3; a++) v[i * 3 + a] = m[a * 4]! * x + m[a * 4 + 1]! * y + m[a * 4 + 2]! * z; };
    for (let a = 0; a < 3; a++) { P[i * 3 + a] = m[a * 4]! * p[0]! + m[a * 4 + 1]! * p[1]! + m[a * 4 + 2]! * p[2]! + m[a * 4 + 3]!; for (let b = 0; b < 3; b++) R[i * 9 + a * 3 + b] = m[a * 4 + b]!; } turn(N); turn(blink); turn(smile); if (open) turn(open); if (round) turn(round);
  }
  const behind = (name: string): THREE.BufferGeometry | undefined => {
    if (!T) return undefined; const v = T.f(`${name}.p`), nn = T.f(`${name}.nn`), d = T.f(`${name}.open`), c = v.length / 3, g = new THREE.BufferGeometry(), m = S.headm, l = T.meta.lip * 3, rot = (a: Float32Array, o: P3 | null) => { const q = new Float32Array(c * 3); for (let i = 0; i < c; i++) { const x = a[i * 3]! + (o ? o[0] : 0), y = a[i * 3 + 1]! + (o ? o[1] : 0), z = a[i * 3 + 2]! + (o ? o[2] : 0); for (let k = 0; k < 3; k++) q[i * 3 + k] = m[k * 4]! * x + m[k * 4 + 1]! * y + m[k * 4 + 2]! * z + (o ? m[k * 4 + 3]! : 0); } return new THREE.BufferAttribute(q, 3); }, none = new THREE.BufferAttribute(new Float32Array(c * 3), 3);
    const by = [0, 1, 2].map((a) => (a ? F[l + a]! - mean[l + a]! : 0) - me.neck[a]! + S.neck[a]!) as P3; g.setAttribute("position", rot(v, by)); g.setAttribute("normal", rot(nn, null)); g.setAttribute("uv", new THREE.BufferAttribute(T.f(`${name}.uv`), 2)); g.setAttribute("aAo", new THREE.BufferAttribute(new Float32Array(c * 2).fill(1), 2)); g.morphAttributes.position = [none, none, rot(d, null), none]; g.morphTargetsRelative = true; bones(g, c, () => [0, 255]); g.setIndex(new THREE.BufferAttribute(T.i(`${name}.i`), 1)); return g;
  };
  return { P, F, N, blink, smile, W, R, open, round, teeth: behind("teeth"), tongue: behind("tongue") };
}
const buf = (a: Float32Array | Uint8Array | Uint16Array, k: number, norm = false) => new THREE.BufferAttribute(a, k, norm);
/** Bone numbers of the small skeleton: 2 chest, 3 neck, 4 head. */
function bones(g: THREE.BufferGeometry, n: number, w: (i: number) => [number, number]): void { const si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const [a, b] = w(i); si[i * 4] = 2; si[i * 4 + 1] = 3; si[i * 4 + 2] = 4; sw[i * 4] = Math.max(0, 255 - a - b); sw[i * 4 + 1] = a; sw[i * 4 + 2] = b; } g.setAttribute("skinIndex", buf(si, 4)); g.setAttribute("skinWeight", buf(sw, 4, true)); }
function skinGeometry(H: Bag<HeadMeta>, S: Shape): THREE.BufferGeometry {
  const c = H.f("skin.c"), n = c.length, g = new THREE.BufferGeometry(), take = (a: Float32Array) => { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) o[i * 3 + k] = a[c[i]! * 3 + k]!; return o; }, ao = H.b("skin.ao"), hair = H.b("scalp"), f = new Float32Array(n * 2); ao.forEach((v, i) => { f[i * 2] = v / 63; f[i * 2 + 1] = hair[c[i]!]! / 255; });
  g.setAttribute("position", buf(take(S.P), 3)); g.setAttribute("normal", buf(take(S.N), 3)); g.setAttribute("aFace", buf(take(S.F), 3)); g.setAttribute("uv", buf(H.f("skin.uv"), 2)); g.setAttribute("aAo", buf(f, 2)); bones(g, n, (i) => [S.W[c[i]! * 2]!, S.W[c[i]! * 2 + 1]!]); g.morphAttributes.position = [S.blink, S.smile, S.open, S.round].flatMap((a) => (a ? [buf(take(a), 3)] : [])); g.morphTargetsRelative = true; g.setIndex(buf(H.i("skin.i"), 1)); return g;
}
/** Anything that hangs on the head: three points, their weights, an offset. soft: how far normals follow a ball instead of the strands. */
function hungGeometry(H: Bag<HeadMeta>, S: Shape, name: string, k: P3, soft = 0): THREE.BufferGeometry {
  const r = H.f(`${name}.r`), w = H.f(`${name}.w`), o = H.f(`${name}.o`), idx = H.i(`${name}.i`), n = r.length / 3, P = new Float32Array(n * 3), F = new Float32Array(n * 3), D = [new Float32Array(n * 3), new Float32Array(n * 3)], g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) { const R = r[i * 3]! * 9, off = [o[i * 3]! * k[0], o[i * 3 + 1]! * k[1], o[i * 3 + 2]! * k[2]]; for (let a = 0; a < 3; a++) { let p = S.R[R + a * 3]! * off[0]! + S.R[R + a * 3 + 1]! * off[1]! + S.R[R + a * 3 + 2]! * off[2]!, f = off[a]!, b = 0, s = 0; for (let q = 0; q < 3; q++) { const j = r[i * 3 + q]! * 3 + a, e = w[i * 3 + q]!; p += S.P[j]! * e; f += S.F[j]! * e; b += S.blink[j]! * e; s += S.smile[j]! * e; } P[i * 3 + a] = p; F[i * 3 + a] = f; D[0]![i * 3 + a] = b; D[1]![i * 3 + a] = s; } }
  // Points that share a place share a normal, so seams in the picture do not show in the light.
  const key = new Map<string, number>(), same = new Int32Array(n); for (let i = 0; i < n; i++) { const q = `${Math.round(P[i * 3]! * 2e4)},${Math.round(P[i * 3 + 1]! * 2e4)},${Math.round(P[i * 3 + 2]! * 2e4)}`; let j = key.get(q); if (j === undefined) key.set(q, (j = i)); same[i] = j; }
  if (/^hair(0|1|2|3|5|6)$/.test(name)) {
    // The open edge of the big cap is the hairline: it frays instead of ending in a cut.
    const up = Int32Array.from(same), root = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]!]!; i = up[i]!; } return i; }, uses = new Map<number, number>(), rim = new Float32Array(n).fill(1); for (let t = 0; t < idx.length; t += 3) for (let q = 0; q < 3; q++) { const a = same[idx[t + q]!]!, b = same[idx[t + ((q + 1) % 3)]!]!, e = Math.min(a, b) * 65536 + Math.max(a, b); uses.set(e, (uses.get(e) ?? 0) + 1); up[root(a)] = root(b); }
    const size = new Map<number, number>(); for (let i = 0; i < n; i++) { const q = root(same[i]!); size.set(q, (size.get(q) ?? 0) + 1); } const open = new Set<number>(); for (const [e, c] of uses) if (c === 1) { const a = Math.floor(e / 65536); if (size.get(root(a))! > n * 0.2) open.add(a).add(e % 65536); } for (let i = 0; i < n; i++) if (open.has(same[i]!)) rim[i] = 0; g.setAttribute("aRim", buf(rim, 1));
  }
  const N0 = new Float32Array(n * 3), N = new Float32Array(n * 3); addNormals(P, idx, (i) => same[i]!, N0); for (let i = 0; i < n; i++) { const b = [F[i * 3]!, F[i * 3 + 1]! - 0.02, F[i * 3 + 2]! - 0.09], l = Math.hypot(b[0]!, b[1]!, b[2]!) || 1; let sg = 1; if (soft) sg = N0[same[i]! * 3]! * b[0]! + N0[same[i]! * 3 + 1]! * b[1]! + N0[same[i]! * 3 + 2]! * b[2]! < 0 ? -1 : 1; for (let a = 0; a < 3; a++) N[i * 3 + a] = N0[same[i]! * 3 + a]! * sg * (1 - soft) + (b[a]! / l) * soft; } unit3(N);
  g.setAttribute("position", buf(P, 3)); g.setAttribute("normal", buf(N, 3)); g.setAttribute("aFace", buf(F, 3)); const uv = H.f(`${name}.uv`); g.setAttribute("uv", buf(uv, 2)); g.setAttribute("aUv", buf(uv, 2)); if (H.has(`${name}.t`)) { const t = H.f(`${name}.t`), T = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const R = r[i * 3]! * 9; for (let a = 0; a < 3; a++) T[i * 3 + a] = S.R[R + a * 3]! * t[i * 3]! + S.R[R + a * 3 + 1]! * t[i * 3 + 1]! + S.R[R + a * 3 + 2]! * t[i * 3 + 2]!; } g.setAttribute("aT", buf(T, 3)); } if (name.startsWith("hair") && !g.hasAttribute("aRim")) g.setAttribute("aRim", buf(new Float32Array(n).fill(1), 1)); bones(g, n, (i) => [S.W[r[i * 3]! * 2]!, S.W[r[i * 3]! * 2 + 1]!]);
  if (D[0]!.some((v) => Math.abs(v) > 1e-5) || name === "eyes") { g.morphAttributes.position = [buf(D[0]!, 3), buf(D[1]!, 3)]; g.morphTargetsRelative = true; } g.setIndex(buf(idx, 1)); return g;
}
function shellGeometry(H: Bag<HeadMeta>, S: Shape, curls: boolean): THREE.BufferGeometry {
  const c = H.f("skin.c"), idx = H.i("skin.i"), hair = H.b("scalp"), tri: number[] = []; for (let t = 0; t < idx.length; t += 3) { const q = [c[idx[t]!]!, c[idx[t + 1]!]!, c[idx[t + 2]!]!]; if (q.some((i) => hair[i]! > 0)) tri.push(...q); }
  // Curls need more points than the scalp has.
  let V = [...new Set(tri)], at = new Map(V.map((v, i) => [v, i])), T = tri.map((i) => at.get(i)!); let pos = V.flatMap((v) => [S.P[v * 3]!, S.P[v * 3 + 1]!, S.P[v * 3 + 2]!]), nor = V.flatMap((v) => [S.N[v * 3]!, S.N[v * 3 + 1]!, S.N[v * 3 + 2]!]), rest = V.flatMap((v) => [S.F[v * 3]!, S.F[v * 3 + 1]!, S.F[v * 3 + 2]!]), msk = V.map((v) => hair[v]! / 255), wt = V.map((v) => [S.W[v * 2]!, S.W[v * 2 + 1]!] as [number, number]);
  if (curls) return curlGeometry(pos, nor, rest, msk, wt, T);
  const n = pos.length / 3, L = 6, g = new THREE.BufferGeometry(), P = new Float32Array(n * L * 3), N = new Float32Array(n * L * 3), F = new Float32Array(n * L * 3), A = new Float32Array(n * L * 2), I: number[] = [], W: [number, number][] = [];
  for (let l = 0; l < L; l++) { const u = l / (L - 1); for (let i = 0; i < n; i++) { const h = 0.0042 * msk[i]!, o = i + l * n; for (let a = 0; a < 3; a++) { const up = nor[i * 3 + a]!; P[o * 3 + a] = pos[i * 3 + a]! + up * (h * u + 0.0004); N[o * 3 + a] = up; F[o * 3 + a] = rest[i * 3 + a]! + up * h * u; } A[o * 2] = u; A[o * 2 + 1] = msk[i]!; W.push(wt[i]!); } for (const t of T) I.push(t + l * n); }
  void at; V = []; at = new Map(); T = []; pos = []; nor = []; rest = []; msk = []; wt = [];
  g.setAttribute("position", buf(P, 3)); g.setAttribute("normal", buf(N, 3)); g.setAttribute("aFace", buf(F, 3)); g.setAttribute("aLayer", buf(A, 2)); bones(g, n * L, (i) => W[i]!); g.setIndex(I); return g;
}

/** Every curl is a ribbon wound round its own axis, growing out of the scalp and falling a little. */
function curlGeometry(pos: number[], nor: number[], rest: number[], msk: number[], wt: [number, number][], tri: number[]): THREE.BufferGeometry {
  let seed = 7; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, area: number[] = []; let sum = 0; const v3 = (a: number[], i: number) => new THREE.Vector3(a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!), A = new THREE.Vector3(), B = new THREE.Vector3();
  for (let t = 0; t < tri.length; t += 3) { const a = v3(pos, tri[t]!), m = (msk[tri[t]!]! + msk[tri[t + 1]!]! + msk[tri[t + 2]!]!) / 3; A.copy(v3(pos, tri[t + 1]!)).sub(a); B.copy(v3(pos, tri[t + 2]!)).sub(a); sum += A.cross(B).length() * (m > 0.25 ? 1 : 0); area.push(sum); }
  const N_ = 1150, SEG = 26, P: number[] = [], N: number[] = [], F: number[] = [], T: number[] = [], L: number[] = [], W: [number, number][] = [], I: number[] = [], ax = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), c = new THREE.Vector3(), r0 = new THREE.Vector3(), out = new THREE.Vector3(), tan = new THREE.Vector3(), up = new THREE.Vector3();
  for (let k = 0; k < N_; k++) {
    const x = rnd() * sum; let t = area.findIndex((q) => q >= x); if (t < 0) t = 0; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const id = [tri[t * 3]!, tri[t * 3 + 1]!, tri[t * 3 + 2]!], w = [1 - u - v, u, v], mix3 = (a: number[], o: THREE.Vector3) => { o.set(0, 0, 0); for (let q = 0; q < 3; q++) o.addScaledVector(v3(a, id[q]!), w[q]!); return o; };
    mix3(pos, c); mix3(rest, r0); mix3(nor, out).normalize(); const m = msk[id[0]!]! * w[0]! + msk[id[1]!]! * w[1]! + msk[id[2]!]! * w[2]!, top = Math.min(1, Math.max(0, (r0.y + 0.03) / 0.13)), len = (0.016 + 0.026 * top) * (0.75 + 0.5 * rnd()) * Math.min(1, 0.45 + m * 0.7), rad = 0.0042 + 0.0034 * rnd(), wide = 0.0026 + 0.0016 * rnd(), turns = (len / 0.0125) * (0.85 + 0.4 * rnd()), ph = rnd() * 6.283, dirn = rnd() < 0.5 ? -1 : 1, side = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], base = P.length / 3; up.copy(out); const at = c.clone();
    for (let s = 0; s < SEG; s++) {
      const f = s / (SEG - 1); ax.copy(out).multiplyScalar(1 - f * 0.55); ax.y -= f * f * 0.75 * (1 - top * 0.45); ax.x += side[0]! * 0.7; ax.y += side[1]! * 0.4; ax.z += side[2]! * 0.7; ax.normalize(); if (s) at.addScaledVector(ax, len / (SEG - 1)); e1.set(-ax.z, 0.15, ax.x).cross(ax).normalize(); e2.copy(ax).cross(e1); const a = ph + dirn * turns * f * 6.283, R = rad * Math.min(1, 0.25 + f * 3) * (1 - 0.25 * f * f), ca = Math.cos(a), sa = Math.sin(a); B.copy(e1).multiplyScalar(ca).addScaledVector(e2, sa); tan.copy(e1).multiplyScalar(-sa).addScaledVector(e2, ca).multiplyScalar((dirn * R * turns * 6.283) / len).add(ax).normalize(); A.copy(at).addScaledVector(B, R); const taper = Math.sin(Math.min(1, (1 - f) * 5) * 1.571);
      for (const q of [-1, 1]) { const px = A.x + ax.x * q * wide * 0.5 * taper, py = A.y + ax.y * q * wide * 0.5 * taper, pz = A.z + ax.z * q * wide * 0.5 * taper; P.push(px, py, pz); F.push(r0.x + px - c.x, r0.y + py - c.y, r0.z + pz - c.z); N.push(B.x * 0.62 + up.x * 0.5, B.y * 0.62 + up.y * 0.5, B.z * 0.62 + up.z * 0.5); T.push(tan.x, tan.y, tan.z); L.push(f, q * 0.5 + 0.5 + k); W.push(wt[id[0]!]!); }
      if (s) { const o = base + s * 2; I.push(o - 2, o - 1, o, o, o - 1, o + 1); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", buf(new Float32Array(P), 3)); g.setAttribute("normal", buf(new Float32Array(N), 3)); g.setAttribute("aFace", buf(new Float32Array(F), 3)); g.setAttribute("aT", buf(new Float32Array(T), 3)); g.setAttribute("aLayer", buf(new Float32Array(L), 2)); bones(g, P.length / 3, (i) => W[i]!); g.setIndex(I); return g;
}

// --- Bodies -----------------------------------------------------------------------------------------------
export const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 0, 16, 17];
export const BONE = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, clavL: 5, armL: 6, foreL: 7, handL: 8, clavR: 9, armR: 10, foreR: 11, handR: 12 } as const;
const suitGeo = new Map<string, THREE.BufferGeometry>();
function suitGeometry(B: Bag<SuitMeta>, name: string, level: number): THREE.BufferGeometry {
  const id = `${name}/${level}`, had = suitGeo.get(id); if (had) return had; const k = `m${level}`, g = new THREE.BufferGeometry(), xy = B.f(`${k}.n`), n = xy.length / 2, N = new Int16Array(n * 4), kd = B.b(`${k}.k`), ao = B.b(`${k}.ao`), K = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { let x = xy[i * 2]!, y = xy[i * 2 + 1]!; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const t = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = t; } const l = 32767 / Math.hypot(x, y, z); N[i * 4] = x * l; N[i * 4 + 1] = y * l; N[i * 4 + 2] = z * l; K[i * 2] = kd[i]!; K[i * 2 + 1] = ao[i]!; }
  g.setAttribute("position", buf(B.f(`${k}.p`), 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 4, true)); g.setAttribute("aRest", buf(B.f(`${k}.r`), 3)); g.setAttribute("aKind", buf(K, 2)); g.setAttribute("skinIndex", buf(B.b(`${k}.bi`), 4)); g.setAttribute("skinWeight", buf(B.b(`${k}.bw`), 4, true)); g.setIndex(buf(B.i(`${k}.i`), 1)); g.computeBoundingSphere(); suitGeo.set(id, g); return g;
}
export interface Body { group: THREE.Group; mesh: THREE.SkinnedMesh; bones: THREE.Bone[]; skeleton: THREE.Skeleton; meta: SuitMeta; U: Uniforms }
export async function makeBody(file: string, level: number, U: Uniforms, cabin?: { L: CabinLight; M: { value: THREE.Matrix4 } }): Promise<Body> {
  const B = await suit(file), S = B.meta, list = S.joints.map(() => new THREE.Bone()); S.joints.forEach((p, i) => { const q = PARENT[i]!; if (q < 0) list[i]!.position.set(...p); else { const o = S.joints[q]!; list[i]!.position.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]); list[q]!.add(list[i]!); } });
  const V: Uniforms = { ...U, uJ: { value: S.rest.map((p) => new THREE.Vector3(Math.abs(p[0]), p[1], p[2])) } }, mesh = new THREE.SkinnedMesh(suitGeometry(B, file, level), suitMaterial(V, cabin)), group = new THREE.Group(); group.add(list[0]!, mesh); group.updateMatrixWorld(true); const skeleton = new THREE.Skeleton(list); mesh.bind(skeleton, new THREE.Matrix4()); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; return { group, mesh, bones: list, skeleton, meta: S, U: V };
}

/** Middle of the helmet, seen from the joint under the skull. */
const HELMET = new THREE.Vector3(0, 0.045, 0.003);
/** Puts a helmet on a body, tilted the way the pose holds its head. */
export function wearHelmet(b: Body, H: HelmetShape, U: Uniforms, level: 0 | 1 | 2): THREE.Group {
  const g = makeHelmet(H, U, level), h = b.meta.headm; g.quaternion.setFromRotationMatrix(new THREE.Matrix4().set(h[0]!, h[1]!, h[2]!, 0, h[4]!, h[5]!, h[6]!, 0, h[8]!, h[9]!, h[10]!, 0, 0, 0, 0, 1)); g.position.copy(HELMET).applyQuaternion(g.quaternion); b.bones[BONE.head]!.add(g); return g;
}

/** Throws away what was made for one head, and what was made for one body. */
const strip = (head: THREE.Mesh[]): void => { for (const m of head) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } };
const shed = (b: Body, helmet: THREE.Group | null): void => { (b.mesh.material as THREE.Material).dispose(); b.mesh.skeleton.dispose(); helmet?.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose(); }); };
/** A whole person, standing, helmet under the arm. */
export class Person {
  readonly group = new THREE.Group(); readonly U: Uniforms; private body: Body | null = null; private headMeshes: THREE.SkinnedMesh[] = []; private helmet: THREE.Group | null = null; private builtFor = ""; private bodyFor = -1; private busy = Promise.resolve(); private t = Math.random() * 20; private nextBlink = 1.5; private lid = 0; mood = 0; private smile = 0; private yaw = 0; private pitch = 0; /** World direction of the main lamp. */ readonly key = new THREE.Vector3(0.4, 0.6, -0.7).normalize(); gone = false; carry = true; /** Set before `set`: this one speaks, and is seen doing it. */ talks = false; private speech: Speech | null = null; private open = 0; private round = 0; private beat = 0;
  constructor(l: Look, name: string) { this.U = { ...lookUniforms(l, name), uTone: { value: new THREE.Color(1, 1, 1) }, uHairC: { value: new THREE.Color() }, uIris: { value: new THREE.Color() }, uGaze: { value: new THREE.Vector2() }, uKey: { value: this.key }, uKeyI: { value: 0.9 }, uStubble: { value: 0 }, uMouth: { value: 0.1 } }; }
  /** Is shown every new part before anybody else, and takes as long as it needs. Until then this person stays as they were, and somebody new is not there yet (`ready`). See `meet` in late.ts. */ first: ((o: THREE.Object3D[]) => Promise<void>) | null = null;
  /** From now on the mouth moves with this line, until it is over (null). */
  says(s: Speech | null): void { this.speech = s; }
  setLook(l: Look, name: string): void { dress(this.U, l, name); }
  /** Changes run one after the other; the last one wins. */
  /* Whoever clicks through ten haircuts wants to see the last one, not wait for the nine before it. */ private asked = 0;
  set(f: Figure): Promise<void> { const n = ++this.asked; this.busy = this.busy.then(() => (n === this.asked ? this.build(f) : undefined)).catch((e) => { console.warn("Driver model", e); }); return this.busy; }
  private async build(f: Figure): Promise<void> {
    if (this.gone) return; const style = STYLES[f.hair] ?? STYLES[0]!, H = (await heads()), face = ((f.face % FACES) + FACES) % FACES, me = H.meta.faces[face]!;
    // The new body and the new head are put on together at the end. Until then the old ones stay where they are.
    const was = this.body; let body = was, helmet = this.helmet;
    if (!body || this.bodyFor !== f.build) { const b = (body = await makeBody(["suit-slim", "suit-medium", "suit-broad"][f.build] ?? "suit-medium", 0, this.U)); if (this.gone) return; helmet = null; if (this.carry && b.meta.carry) { const h = await loadHelmet(); helmet = makeHelmet(h, this.U, 0); const c = b.meta.carry, m = new THREE.Matrix4().set(c[3]!, c[4]!, c[5]!, c[0]!, c[6]!, c[7]!, c[8]!, c[1]!, c[9]!, c[10]!, c[11]!, c[2]!, 0, 0, 0, 1), sp = b.bones[BONE.hips]!; m.premultiply(new THREE.Matrix4().copy(b.skeleton.boneInverses[BONE.hips]!)); m.decompose(helmet.position, helmet.quaternion, helmet.scale); sp.add(helmet); } }
    // Skin: the nearest of six pictures, tinted the rest of the way.
    const want = new THREE.Color(f.skin), female = !me.tone, cand = [0, 1, 2, 3, 4, 5].filter((i) => (i % 2 === 0) === female), far = (c: P3) => Math.abs(Math.log((c[0] + c[1] + c[2]) / (want.r + want.g + want.b))), pic = cand.reduce((a, b) => (far(H.meta.skins[b]!) < far(H.meta.skins[a]!) ? b : a)), mean = H.meta.skins[pic]!;
    const tint = (): void => { (this.U.uTone!.value as THREE.Color).setRGB(want.r / mean[0], want.g / mean[1], want.b / mean[2], THREE.LinearSRGBColorSpace);
      (this.U.uHairC!.value as THREE.Color).set(f.tint); (this.U.uIris!.value as THREE.Color).set(EYES[f.eyes] ?? EYES[0]!); this.U.uStubble!.value = style.name === "Shaved" ? 0.35 : style.shell ? 0.8 : style.wear === "scarf" ? 0 : 0.35; };
    const id = `${face}/${f.hair}/${f.build}/${pic}/${this.talks}`; if (id === this.builtFor) { tint(); return; } const [skinPic, brows, eye] = await Promise.all([picture(`skin${pic}.webp`, true), picture("brows.webp", false), picture("eye.webp", true)]), hairPic = style.mesh === undefined ? null : await picture(`hair${style.mesh}.webp`, false); const T = this.talks ? await mouths() : null, white = T && (await picture("cast-teeth.webp", true)), red = T && (await picture("cast-tongue.webp", true)); if (this.gone) return;
    const S = shape(H, face, body.meta, T), one: P3 = [1, 1, 1], list: [THREE.BufferGeometry, THREE.Material][] = [[skinGeometry(H, S), skinMaterial(this.U, skinPic)], [hungGeometry(H, S, "eyes", me.k.eyes ?? one), eyeMaterial(this.U, eye)], [hungGeometry(H, S, `brow${me.brow}`, me.k[`brow${me.brow}`] ?? one), strandMaterial(this.U, brows, false)], [hungGeometry(H, S, "lashes", me.k.lashes ?? one), strandMaterial(this.U, brows, true)]];
    /* Hair is as much work as the rest of the head. Somebody is looking at the picture, so it gets one of its own. */ if (this.first) await breath();
    if (style.mesh !== undefined && hairPic) { const g = hungGeometry(H, S, `hair${style.mesh}`, me.k[`hair${style.mesh}`] ?? one, 0.35), chunky = style.mesh === 4; list.push([g, hairMaterial(this.U, hairPic, chunky, false)]); if (!chunky) list.push([g, hairMaterial(this.U, hairPic, false, true)]); } if (style.shell) list.push([shellGeometry(H, S, false), shellMaterial(this.U)]); if (style.shell === "curls") list.push([shellGeometry(H, S, true), curlMaterial(this.U)]); if (style.wear) list.push([hungGeometry(H, S, style.wear, one), clothMaterial(this.U, style.wear === "cap")]);
    if (S.teeth && S.tongue) list.push([S.teeth, plain({ map: white, roughness: 0.3 }, this.U, true)], [S.tongue, plain({ map: red, roughness: 0.35 }, this.U, true)]);
    const head = list.map(([g, m], i) => { const o = new THREE.SkinnedMesh(g, m); o.frustumCulled = false; const thin = (m as THREE.Material).transparent; o.castShadow = !thin; o.receiveShadow = !thin || i > 3; o.renderOrder = thin ? (i > 3 ? 2 : 1) : 0; o.bind(body.skeleton, new THREE.Matrix4()); return o; });
    if (this.first) await this.first(body === was ? head : [body.group, ...head]); if (this.gone) { strip(head); if (body !== was) shed(body, helmet); return; }
    // The old things are thrown away last: a shader that nobody uses any more goes with them, and the new things mostly need the same ones.
    if (body !== was) { if (was) this.group.remove(was.group); this.group.add(body.group); } for (const m of this.headMeshes) m.removeFromParent(); body.group.add(...head); tint();
    strip(this.headMeshes); if (was && body !== was) shed(was, this.helmet); this.body = body; this.bodyFor = f.build; this.helmet = helmet; this.headMeshes = head; this.builtFor = id;
  }
  get ready(): boolean { return this.headMeshes.length > 0; }
  /** Where the face is, in the group's space. */
  face(o: THREE.Vector3): THREE.Vector3 { const j = this.body?.meta.joints[BONE.head]; return j ? o.set(j[0], j[1] + 0.055, j[2] - 0.05) : o.set(0, 1.62, 0); }
  /** Breathing, blinking, a look around. look: point in world space the person looks at, or null. */
  update(dt: number, look: THREE.Vector3 | null, calm = false): void {
    const b = this.body; if (!b || !this.headMeshes.length) return; this.t += dt; const t = this.t, k = calm ? 0.35 : 1, B = b.bones, br = Math.sin(t * 1.55) * k; B[BONE.chest]!.rotation.x = br * 0.006; B[BONE.spine]!.rotation.x = -br * 0.003; B[BONE.clavL]!.rotation.z = -br * 0.008; B[BONE.clavR]!.rotation.z = br * 0.008;
    const sway = Math.sin(t * 0.43) * 0.008 * k; B[BONE.spine]!.rotation.z = sway; B[BONE.chest]!.rotation.z = -sway * 0.6; B[BONE.armR]!.rotation.x = Math.sin(t * 0.6 + 1) * 0.012 * k;
    let ty = Math.sin(t * 0.31) * 0.10 * k + Math.sin(t * 0.83) * 0.03 * k, tp = Math.sin(t * 0.47 + 2) * 0.03 * k; if (look) { const f = this.face(TMP); this.group.localToWorld(f); TMP2.copy(look).sub(f); const q = this.group.getWorldQuaternion(QT).invert(); TMP2.applyQuaternion(q); ty = Math.max(-0.75, Math.min(0.75, Math.atan2(-TMP2.x, -TMP2.z))) * 0.72 + ty * 0.25; tp = Math.max(-0.3, Math.min(0.35, Math.atan2(TMP2.y, Math.hypot(TMP2.x, TMP2.z)))) * 0.6 + tp * 0.4; }
    const e = 1 - Math.exp(-dt * 4.5); this.yaw += (ty - this.yaw) * e; this.pitch += (tp - this.pitch) * e; const gz = (ty - this.yaw) * 0.5; (this.U.uGaze!.value as THREE.Vector2).set(Math.max(-0.05, Math.min(0.05, gz * 0.2 + (look ? 0 : Math.sin(t * 1.1) * 0.006))), (tp - this.pitch) * 0.06);
    B[BONE.neck]!.rotation.set(this.pitch * 0.4, this.yaw * 0.42, 0, "YXZ"); B[BONE.head]!.rotation.set(this.pitch * 0.6, this.yaw * 0.58, Math.sin(t * 0.37) * 0.012 * k, "YXZ");
    this.nextBlink -= dt; if (this.nextBlink < 0) { this.nextBlink = 1.6 + Math.random() * 4.2; this.lid = 1; } this.lid = Math.max(0, this.lid - dt * 7.5); const lid = Math.sin(Math.min(1, this.lid) * Math.PI); this.smile += (this.mood - this.smile) * Math.min(1, dt * 5); for (const m of this.headMeshes) if (m.morphTargetInfluences?.length) { m.morphTargetInfluences[0] = lid; m.morphTargetInfluences[1] = this.smile * (1 - this.beat * 0.4); if (m.morphTargetInfluences.length > 2) { m.morphTargetInfluences[2] = this.open * 0.62; m.morphTargetInfluences[3] = this.round; } }
    if (this.talks) this.talk(dt);
  }
  /** The mouth, and what the head and the free arm add to it. Comes after everything else that moves them. */
  private talk(dt: number): void {
    const s = this.speech?.(dt) ?? null, loud = s ? s.loud : 0, near = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-dt * k)), t = this.t, B = this.body!.bones; this.open = near(this.open, loud, loud > this.open ? 30 : 20); this.round = near(this.round, s ? s.round * Math.min(1, loud * 2.2) : 0, 14); this.beat = near(this.beat, s ? Math.min(1, loud * 1.6) : 0, 4); (this.U.uMouth!.value as number) = 0.05 + this.open * 0.5;
    const b = this.beat, g = b * (0.5 + 0.5 * Math.sin(t * 2.3)); B[BONE.head]!.rotation.x += b * (Math.sin(t * 3.1) * 0.022 + Math.sin(t * 5.3 + 1) * 0.014); B[BONE.head]!.rotation.z += b * Math.sin(t * 2.1) * 0.014; B[BONE.foreR]!.rotation.set(-g * 0.55, 0, g * 0.10); B[BONE.handR]!.rotation.set(-g * 0.2, 0, g * 0.3);
  }
  dispose(): void { this.gone = true; for (const m of this.headMeshes) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } (this.body?.mesh.material as THREE.Material | undefined)?.dispose(); this.body?.mesh.skeleton.dispose(); this.helmet?.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose(); }); this.group.removeFromParent(); }
}
const TMP = new THREE.Vector3(), TMP2 = new THREE.Vector3(), QT = new THREE.Quaternion();
