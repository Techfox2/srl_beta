/**
 * A circuit as you see it. Close to the road everything is physical; further out the simulation runs
 * out of world, and the land turns into lines of light. Built from the same surface the cars drive on.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp, lerp, loopDiff, mod, rng, smooth } from "../../sim/math.ts";
import type { Line } from "../../sim/line.ts";
import type { SpecialZones } from "../../sim/special.ts";
import { boxOf, pitU } from "../../sim/pit.ts";
import { at, KERB_WIDTH, locate, newLoc, type Track } from "../../sim/track.ts";
import { clearance, woods } from "./place.ts";
import { MOODS, skyMaterial, type Mood } from "./env.ts";
import { buildPits, byBox, pitPaint, pitPoint, type PitView, type Team } from "./pits.ts";
import { BRANDS, PAL, SPLASH } from "./looks.ts";

export interface World {
  group: THREE.Group; mood: Mood; sun: THREE.DirectionalLight;
  /** Moves the shadow box and sky with the camera. */ update(cam: THREE.Vector3, focus: THREE.Vector3, time: number): void;
  /** Start lights: 0-5 red, -1 green, -2 off. */ lights(n: number): void;
  /** Brightness of the floodlight pool at a distance along the lap. */ pool(s: number): number;
  zones(on: boolean): void;
  /** Null where there is no pit lane. */ pits: PitView | null;
  dispose(): void;
}
export interface WorldOptions { mood?: Mood; detail: number; line?: Line; zones?: SpecialZones; shadows: number; /** Who stops in which box, in the order of the cars. */ teams?: Team[] }

const NOISE = /* glsl */ `
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return vn(p)*.5+vn(p*2.1+7.)*.28+vn(p*4.3+3.)*.14+vn(p*8.7)*.08; }`;

/** Asphalt grain: one tiling texture, R = tone, G = height. */
function grainTexture(): THREE.Texture {
  const n = 512, c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d")!, im = x.createImageData(n, n), r = rng(5);
  const f = new Float32Array(n * n); for (let i = 0; i < n * n; i++) f[i] = r();
  const g = (px: number, py: number) => f[mod(py, n) * n + mod(px, n)]!;
  for (let y = 0; y < n; y++) for (let q = 0; q < n; q++) {
    const a = (g(q, y) + g(q + 1, y) + g(q, y + 1) + g(q + 1, y + 1)) / 4, stone = g(q >> 1, y >> 1) > 0.86 ? 0.35 : 0, i = (y * n + q) * 4;
    im.data[i] = clamp(a * 150 + stone * 160 + 20, 0, 255); im.data[i + 1] = clamp(a * 200 + stone * 90, 0, 255); im.data[i + 2] = g(q >> 2, y >> 2) * 255; im.data[i + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t;
}
let grain: THREE.Texture | null = null;

function boardTexture(accent: string): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 4096; c.height = 512; const x = c.getContext("2d")!;
  const bg = [PAL.ink, "#e7e3da", PAL.ink, "#14303a", "#e7e3da", accent, PAL.ink, "#4a1040", PAL.yellow, PAL.ink, "#e7e3da", "#241b4e", PAL.ink, "#0f3f38", PAL.ink, "#e7e3da"];
  for (let i = 0; i < 16; i++) {
    const X = (i % 8) * 512, Y = (i >> 3) * 256, b = bg[i]!, light = ["#e7e3da", PAL.yellow, PAL.cyan, PAL.pink, PAL.teal, PAL.peri].includes(b);
    x.fillStyle = b; x.fillRect(X, Y, 512, 256); x.fillStyle = light ? "#0b0c12" : "#f3f0ea"; x.textAlign = "center"; x.textBaseline = "middle";
    let s = 150; do { x.font = `italic ${i % 2 ? 700 : 900} ${s--}px "Archivo Variable", sans-serif`; } while (x.measureText(BRANDS[i]!).width > 430);
    x.fillText(BRANDS[i]!, X + 256, Y + 134);
    if (BRANDS[i] === "SRL") SPLASH.slice(0, 3).forEach((q, k) => { x.fillStyle = q; x.fillRect(X + 20, Y + 200 + k * 14, 472, 8); });
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function crowdTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 256; const x = c.getContext("2d")!, r = rng(77);
  const skin = ["#e9bf9f", "#c98f6b", "#8f5a3a", "#5d3a26", "#f0d0b4"], cloth = [...SPLASH, "#e7e3da", "#30333d", "#1b1d25", "#8c1410", "#10285a", "#c8541a", "#454955"];
  for (let row = 0; row < 4; row++) for (let i = 0; i < 58; i++) {
    if (r() < 0.1) continue;
    const px = i * 17.6 + r() * 5 + (row % 2) * 8, base = row * 64 + 62 + r() * 3, h = 30 + r() * 12;
    x.fillStyle = cloth[Math.floor(r() * cloth.length)]!; x.beginPath(); x.roundRect(px, base - h, 14, h, [6, 6, 0, 0]); x.fill();
    if (r() < 0.22) { x.fillRect(px - 2, base - h - 18, 4, 22); x.fillRect(px + 12, base - h - 18, 4, 22); }
    x.fillStyle = skin[Math.floor(r() * 5)]!; x.beginPath(); x.arc(px + 7, base - h - 6, 5.4, 0, 7); x.fill();
    x.fillStyle = ["#1a1310", "#3a2413", "#c79a4e", cloth[Math.floor(r() * 6)]!][Math.floor(r() * 4)]!; x.beginPath(); x.arc(px + 7, base - h - 8, 5.5, Math.PI, 0); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function treeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 1536; c.height = 512; const x = c.getContext("2d")!, r = rng(12);
  for (let k = 0; k < 3; k++) {
    const X = k * 512 + 256; x.strokeStyle = "#1d1712"; x.lineCap = "round";
    if (k === 1) {
      // A conifer.
      x.lineWidth = 12; x.beginPath(); x.moveTo(X, 510); x.lineTo(X, 40); x.stroke();
      for (let i = 0; i < 1500; i++) { const t = r(), w = 14 + t * 150, a = (r() * 2 - 1) * w, y = 26 + t * 450; const l = 30 + r() * 36, g = Math.floor(28 + r() * 40 + (1 - Math.abs(a) / w) * 8); x.strokeStyle = `rgba(${g * 0.55},${g},${g * 0.62},.95)`; x.lineWidth = 2 + r() * 3; x.beginPath(); x.moveTo(X + a * 0.6, y); x.lineTo(X + a, y + l * 0.55); x.stroke(); }
    } else {
      x.lineWidth = 20; x.beginPath(); x.moveTo(X, 510); x.lineTo(X + 4, 300); x.stroke(); x.lineWidth = 9;
      for (const s of [-1, 1, -0.5, 0.6]) { x.beginPath(); x.moveTo(X, 380); x.quadraticCurveTo(X + s * 40, 300, X + s * 110, 220); x.stroke(); }
      const blobs = Array.from({ length: 13 }, () => [X + (r() - 0.5) * 270, 90 + r() * 220, 50 + r() * 50]);
      for (let i = 0; i < 5200; i++) { const b = blobs[i % 13]!, a = r() * 6.28, q = Math.sqrt(r()) * b[2]!; const px = b[0]! + Math.cos(a) * q, py = b[1]! + Math.sin(a) * q * 0.8; const sh = clamp(1 - (py - 60) / 330 + (r() - 0.5) * 0.5, 0, 1), g = 34 + sh * 62; x.fillStyle = k ? `rgb(${g * 0.8},${g * 0.95},${g * 0.4})` : `rgb(${g * 0.58},${g},${g * 0.46})`; x.beginPath(); x.ellipse(px, py, 3 + r() * 5, 2 + r() * 3, a, 0, 7); x.fill(); }
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function fenceTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d")!;
  x.strokeStyle = "rgba(190,196,206,.95)"; x.lineWidth = 3;
  for (let i = -8; i < 16; i++) { x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32 + 256, 256); x.moveTo(i * 32 + 256, 0); x.lineTo(i * 32, 256); x.stroke(); }
  x.lineWidth = 6; x.strokeStyle = "rgba(215,220,228,1)"; for (const y of [3, 128, 252]) { x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d")!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.12, "rgba(255,255,255,.55)"); g.addColorStop(0.4, "rgba(255,255,255,.12)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); return t;
}

/** Shaders here are assembled per circuit, so no two materials may share a compiled program by accident. */
let serial = 0;
const std = (o: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial(o), id = `srl-world-${serial++}`; m.customProgramCacheKey = () => id; return m; };
const LAMP_GAP = 78;

export function buildWorld(t: Track, o: WorldOptions): World {
  const mood = o.mood ?? MOODS[t.spec.theme.time], group = new THREE.Group(), spec = t.spec, oval = spec.kind === "oval", street = spec.kind === "street", setting = spec.theme.setting;
  const rnd = rng(spec.nodes.length * 131 + Math.round(t.length)), accent = SPLASH[Math.round(t.length) % 6]!, accent2 = SPLASH[(Math.round(t.length) + 2) % 6]!;
  grain ??= grainTexture();
  const uTime = { value: 0 }, uLights = { value: mood.lights }, uZones = { value: 0 }, own: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { own.push(x); return x; };
  const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = false, recv = true): THREE.Mesh => { keep(g); keep(m); const q = new THREE.Mesh(g, m); q.castShadow = cast; q.receiveShadow = recv; group.add(q); return q; };
  const nLamps = Math.max(8, Math.round(t.length / LAMP_GAP)), lampGap = t.length / nLamps;
  const pool = (s: number): number => { const f = Math.abs(mod(s / lampGap, 1) - 0.5) * 2; return lerp(1, 0.62 + 0.52 * f * f * (3 - 2 * f), mood.lights); };
  const loc = newLoc(), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, G = { ...P };
  const poolGLSL = `float pool(float s){ float f=abs(fract(s/${lampGap.toFixed(4)})-.5)*2.; return mix(1.,.62+.52*f*f*(3.-2.*f),uLights); }`;

  const boxes = byBox(o.teams), paint = pitPaint(t, boxes), pit = t.pit;
  /** Behind the row of garages or halls, where the plain barrier stops. */
  const garaged = (i: number): boolean => { if (!pit || oval) return false; const u = pitU(t, i * t.ds); return u > pit.first - 17.6 && u < pit.first + 201.6; };

  // --- The surface ---------------------------------------------------------------------------------
  {
    // Outwards from the edge of the road. The pit side has more rows, so that the lane lies true on a banked apron.
    const LANE = [3.2, 4.8, 7, 10, 13.5];
    const cols = (i: number): number[] => {
      const w = t.hw[i]!, out = (wall: number, pits: boolean): number[] => { const k = Math.min(w + KERB_WIDTH, wall), a = [w, w + (k - w) * 0.5, k]; if (!pits) return [...a, lerp(k, wall, 0.15), lerp(k, wall, 0.5), wall]; const f = Math.min(1, (wall - w) / 14); return [...a, ...LANE.map((q) => Math.max(k, w + q * f)), wall]; };
      return [...out(t.wallL[i]!, pit?.side === -1).reverse().map((q) => -q), -w * 0.5, 0, w * 0.5, ...out(t.wallR[i]!, pit?.side === 1)];
    };
    const m = cols(0).length, ap = new Float32Array(pit ? (t.n + 1) * m * 3 : 0), n = t.n, pos = new Float32Array((n + 1) * m * 3), nor = new Float32Array((n + 1) * m * 3), a = new Float32Array((n + 1) * m * 4), b = new Float32Array((n + 1) * m * 4), idx: number[] = [];
    for (let q = 0; q <= n; q++) {
      const i = q % n, c = cols(i), v = o.line ? o.line.v[i]! : 50, vb = o.line ? o.line.v[(i + 12) % n]! : 50, brk = clamp((v - vb) / 7, 0, 1);
      for (let j = 0; j < m; j++) {
        const d = c[j]!, k = (q * m + j) * 3, x = t.px[i]! - t.tz[i]! * d, z = t.pz[i]! + t.tx[i]! * d;
        loc.i = i; at(t, i * t.ds, d, P); locate(t, x, z, loc);
        const same = Math.abs(loopDiff(loc.i, i, n)) < 3;
        pos[k] = x; pos[k + 1] = same ? loc.h : P.y; pos[k + 2] = z; nor[k] = same ? loc.nx : 0; nor[k + 1] = same ? loc.ny : 1; nor[k + 2] = same ? loc.nz : 0;
        const w4 = (q * m + j) * 4; a[w4] = q * t.ds; a[w4 + 1] = d; a[w4 + 2] = t.hw[i]!; a[w4 + 3] = d > 0 ? t.kerbR[i]! : t.kerbL[i]!;
        b[w4] = o.line ? o.line.d[i]! : 0; b[w4 + 1] = brk; b[w4 + 2] = Math.abs(t.k[i]!) * 100; b[w4 + 3] = d > 0 ? t.wallR[i]! : t.wallL[i]!; if (pit) pitPoint(t, i, ap, (q * m + j) * 3);
        if (q < n && j < m - 1) { const e = q * m + j; idx.push(e, e + 1, e + m, e + 1, e + m + 1, e + m); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("aA", new THREE.BufferAttribute(a, 4)); g.setAttribute("aB", new THREE.BufferAttribute(b, 4)); if (pit) g.setAttribute("aP", new THREE.BufferAttribute(ap, 3)); g.setIndex(idx);
    // Winding: check one triangle faces up.
    const A = new THREE.Vector3().fromArray(pos, idx[0]! * 3), B = new THREE.Vector3().fromArray(pos, idx[1]! * 3), C = new THREE.Vector3().fromArray(pos, idx[2]! * 3);
    if (B.sub(A).cross(C.sub(A)).y < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i]!; idx[i] = idx[i + 1]!; idx[i + 1] = q; } g.setIndex(idx); }
    const mat = std({ color: 0xffffff, roughness: 0.9, envMapIntensity: 0.55 }), z = o.zones;
    const drs = z?.drs ?? [];
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uGrain: { value: grain }, uTime, uLights, uZones, uAcc: { value: new THREE.Color(accent) }, uAcc2: { value: new THREE.Color(accent2) }, uLen: { value: t.length }, uWet: { value: mood.wet ? 1 : 0 }, uDrs: { value: Array.from({ length: 3 }, (_, i) => new THREE.Vector2(...(drs[i] ?? [-1, -1]))) }, uSurge: { value: new THREE.Vector4(z?.surge.s0 ?? -1, z?.surge.s1 ?? -1, z?.surge.d0 ?? 0, z?.surge.d1 ?? 0) }, ...paint?.uniforms });
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute vec4 aA,aB; varying vec4 vA,vB; varying vec3 vW;${paint ? " attribute vec3 aP; varying vec3 vP;" : ""}`).replace("#include <begin_vertex>", `#include <begin_vertex>\nvA=aA; vB=aB; vW=position;${paint ? " vP=aP;" : ""}`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
varying vec4 vA,vB; varying vec3 vW; uniform sampler2D uGrain; uniform float uTime,uLights,uLen,uWet,uZones; uniform vec3 uAcc,uAcc2; uniform vec2 uDrs[3]; uniform vec4 uSurge;
${NOISE}
${poolGLSL}
float aa(float d){ float w=fwidth(d)*.75+1e-5; return smoothstep(-w,w,d); }
${paint?.head ?? ""}`)
        .replace("#include <color_fragment>", /* glsl */ `
float s=vA.x, d=vA.y, hw=vA.z, ad=abs(d), ed=ad-hw; float dist=length(vViewPosition);
vec3 g1=texture2D(uGrain,vW.xz*.42).rgb, g2=texture2D(uGrain,vW.zx*.071).rgb; float big=fb(vW.xz*.045);
float rough=.86, hgt=0.; vec3 c;
// Tarmac: aggregate, laid strips, repairs, rubber.
vec3 tar=vec3(.052,.053,.057)*(.62+.55*g1.r+.18*g2.r)*(.8+.45*big);
float strip=step(.5,fract(d/7.3+.25)); tar*=.95+.1*strip; tar*=1.-.35*exp(-pow(abs(fract(d/7.3+.25)-.5)*7.3-.0,2.)*900.);
float patchy=step(.86,h21(vec2(floor(s/23.),floor(d/3.6)))); tar*=1.-.22*patchy;
float dl=d-vB.x; float groove=exp(-dl*dl*.32)*(.55+.45*vB.y)+exp(-pow(abs(dl)-.82,2.)*9.)*.5*vB.y; float streak=.75+.5*vn(vec2(d*9.,s*.05));
tar=mix(tar,vec3(.017,.017,.019),clamp(groove*.62*streak,0.,.82)); 
float marbles=exp(-pow(abs(dl)-2.6,2.)*1.6)*step(.86,vn(vW.xz*7.)); tar*=1.-.25*marbles;
float isRoad=aa(-ed); float isKerb=aa(ed)*aa(${KERB_WIDTH.toFixed(2)}-ed)*step(.3,vA.w);
// Beyond the road.
float gn=fb(vW.xz*.35), gd=fb(vW.xz*3.7); vec3 grass=mix(vec3(.020,.040,.013),vec3(.050,.072,.022),gn)*(.55+.9*gd)*(.7+.5*g1.g); grass=mix(grass,vec3(.10,.085,.04)*(.6+.6*gd),smoothstep(.52,.8,big)*.55); grass*=.85+.3*step(.5,fract(s/16.));
vec3 grav=vec3(.24,.205,.155)*(.45+.75*g1.r)*(.75+.4*gn); vec3 flat_=tar*1.5+vec3(.012);
vec3 off; ${spec.runoff === "tarmac" ? `off=flat_; { float st=aa(.5-abs(fract((s+ad*1.0)/7.)-.5)*2.-.12); off=mix(off,uAcc*.32,st*step(1.8,ed)*step(ed,4.6)*step(.45,vB.z)); } rough=.8;` : spec.runoff === "gravel" ? `float gv=smoothstep(.36,.44,vB.z+ .06*(gn-.5))*smoothstep(1.4,2.4,ed+gd*.8); off=mix(grass,grav,gv); hgt=gd*.02;` : `off=grass; hgt=gd*.02;`}
c=mix(off,tar,isRoad);
// Kerbs in the circuit's own colours, worn by tyres.
float block=step(.5,fract(s/2.6)); vec3 kc=mix(vec3(.72,.70,.66),uAcc*.85,block); kc*=.55+.5*g2.r; kc=mix(kc,vec3(.03),.55*smoothstep(.35,.75,vn(vec2(d*6.,s*.23)))); c=mix(c,kc,isKerb); rough=mix(rough,.55,isKerb);
// Paint.
float wear=.7+.3*step(.28,vn(vW.xz*5.3)); float line=aa(.075-abs(ed+.18)); ${paint ? `if(d*${pit!.side}.>0.&&vP.x>-2.&&vP.x<${(pit!.len + 2).toFixed(1)}&&vP.z<2.7) line*=step(.5,fract(s/2.4));` : ""}
float lane=0.; ${oval ? "lane=0.;" : ""}
float st=min(s,uLen-s); float chk=step(.5,fract(d/1.0))*step(.5,fract(s/1.0+.0))+step(fract(d/1.0),.5)*step(fract(s/1.0),.5); float inStart=aa(1.-abs(s-0.)*step(s,uLen*.5)-min(uLen-s,1e4)*step(uLen*.5,s))*isRoad;
float back=uLen-s; float slotN=floor((back-4.)/8.2); float sl=fract((back-4.)/8.2)*8.2; float col=mod(slotN,2.)<.5?-1.:1.; float gx=min(hw*.45,3.2); float inSlot=step(4.,back)*step(slotN,20.5)*step(0.,slotN);
float gb=inSlot*max(aa(.07-abs(sl-.8))*aa(1.25-abs(d-col*gx)), aa(.07-abs(abs(d-col*gx)-1.25))*step(.8,sl)*step(sl,3.)); ${oval ? "gb=0.;" : ""}
c=mix(c,vec3(.70,.69,.66)*wear,max(max(line,lane)*isRoad,gb*isRoad)); c=mix(c,mix(vec3(.02),vec3(.75,.74,.72),step(.5,chk)),inStart);
rough=mix(rough,.6,max(line*isRoad,gb));
${paint?.body ?? ""}
diffuseColor.rgb=c*mix(1.,.55,uWet*isRoad);
float puddle=uWet*smoothstep(.42,.62,fb(vW.xz*.11)+.12*(1.-abs(dl)*.1)); rough=mix(rough,mix(.42,.06,puddle),uWet*max(isRoad,isKerb)); rough=mix(rough,rough*(.82+.36*g1.g),isRoad);`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=rough;")
        .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
{ float hh=mix(g1.g*.0045*(1.-puddle)+hgt, 0., smoothstep(12.,60.,dist)); vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition); vec3 r1=cross(dy,normal), r2=cross(normal,dx); float det=dot(dx,r1); vec3 gr=sign(det)*(dFdx(hh)*r1+dFdy(hh)*r2); normal=normalize(abs(det)*normal-gr); }`)
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
float pl=pool(s); reflectedLight.directDiffuse*=pl; reflectedLight.directSpecular*=pl;`)
        .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
if(uZones>.5){ float z=0.; for(int i=0;i<3;i++){ vec2 q=uDrs[i]; if(q.x<0.) continue; float inn=q.x<q.y?step(q.x,s)*step(s,q.y):max(step(q.x,s),step(s,q.y)); z=max(z,inn); }
  float chev=aa(.13-abs(fract((s*.5+abs(d)*.35)/7.-uTime*.9)-.5)); totalEmissiveRadiance+=uAcc2*z*chev*aa(.35-abs(ad-hw+.75))*1.6*isRoad;
  float su=step(uSurge.x,s)*step(s,uSurge.y)*step(uSurge.z,d)*step(d,uSurge.w); totalEmissiveRadiance+=mix(uAcc,uAcc2,.5+.5*sin(s-uTime*9.))*su*(.35+.9*aa(.12-abs(fract((s+d)/2.-uTime*2.)-.5)))*1.3; }
${paint?.glow ?? ""}`);
    };
    const road = add(g, mat, false, true); road.frustumCulled = false;
  }

  // --- Barriers and fences -------------------------------------------------------------------------
  const wallH = oval || street ? 1.05 : 0.95; let pitWall: THREE.Material | null = null;
  {
    const boards = keep(boardTexture(accent));
    for (const side of [-1, 1] as const) {
      const pos: number[] = [], uv: number[] = [], cl: number[] = [], idx: number[] = [], fp: number[] = [], fu: number[] = [], fi: number[] = [], W = side < 0 ? t.wallL : t.wallR;
      const step = Math.max(1, Math.round(4 / t.ds)); let q = 0;
      const seg: number[] = []; for (let i = 0; i < t.n; i += step) seg.push(i); seg.push(t.n);
      for (const i0 of seg) {
        const i = i0 % t.n, d = side * W[i]!; at(t, i * t.ds, d, P); const x = P.x, z = P.z, y = P.y; const ox = -P.tz * side * 0.35, oz = P.tx * side * 0.35;
        const u = i0 * t.ds;
        // inner foot, inner top, outer top, outer foot (deep, to meet the land)
        pos.push(x, y - 0.3, z, x, y + wallH, z, x + ox, y + wallH, z + oz, x + ox * 1.4, y - 6, z + oz * 1.4); uv.push(u, -0.3, u, wallH, u, wallH + 0.35, u, -6);
        const near = Math.min(i0, t.n - i0) * t.ds < 420; const b = street || near || oval ? 1 : Math.abs(t.k[i]!) > 0.004 ? 0.5 : 0; cl.push(b, b, b, b);
        fp.push(x + ox * 0.6, y + wallH, z + oz * 0.6, x + ox * 0.6, y + wallH + 2.9, z + oz * 0.6, x + ox * 0.6 - ox * 2.4, y + wallH + 3.7, z + oz * 0.6 - oz * 2.4); fu.push(u / 1.6, 0, u / 1.6, 1.8, u / 1.6, 2.4);
        if (i0 !== t.n && !(pit?.side === side && garaged(i) && garaged((i + step) % t.n))) { for (let k = 0; k < 3; k++) { const a = q * 4 + k; idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); } for (let k = 0; k < 2; k++) { const a = q * 3 + k; fi.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } }
        q++;
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("aB", new THREE.Float32BufferAttribute(cl, 1)); g.setIndex(idx);
      const gn = g.toNonIndexed(); gn.computeVertexNormals(); g.dispose();
      const m = std({ roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.6 });
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, { uBoards: { value: boards }, uAcc: { value: new THREE.Color(accent) }, uLights, uGrain: { value: grain } });
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aB; varying float vB; varying vec2 vS;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvB=aB; vS=uv;");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vB; varying vec2 vS; uniform sampler2D uBoards,uGrain; uniform vec3 uAcc; uniform float uLights;\n${NOISE}\n${poolGLSL}`)
          .replace("#include <color_fragment>", /* glsl */ `float y=vS.y, H=${wallH.toFixed(2)}; vec3 gg=texture2D(uGrain,vS*vec2(.12,.5)).rgb;
vec3 c=vec3(.30,.30,.29)*(.65+.4*gg.r)*(.75+.35*fb(vS*vec2(.2,2.)));
${oval || street ? "" : "{ float rail=abs(fract(y*3.1)-.5); c=vec3(.33,.345,.36)*(.55+.8*smoothstep(.1,.4,rail)); }"}
float bn=floor(vS.x/9.); float on=step(.35,vB)*step(.12,y)*step(y,H-.06)*step(h21(vec2(bn,3.)),.35+vB*.6);
vec2 bu=vec2(fract(vS.x/9.),clamp((y-.12)/(H-.18),0.,1.)); float id=floor(h21(vec2(bn,${side + 5}.))*16.); vec2 cel=vec2(mod(id,8.),1.-floor(id/8.)); ${side > 0 ? "bu.x=1.-bu.x;" : ""}
vec3 bc=texture2D(uBoards,(cel+vec2(.004+bu.x*.992,bu.y*.98+.01))/vec2(8.,2.)).rgb; c=mix(c,bc*.75,on*step(.01,bu.x)*step(bu.x,.99));
c=mix(c,uAcc*.7,step(H-.06,y)*step(y,H+.4)); c*=1.-.5*smoothstep(.28,.0,y); c=mix(c,vec3(.02),.65*smoothstep(.6,.95,vn(vec2(vS.x*.16,y*3.)))*step(y,.7));
diffuseColor.rgb=c;`).replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nfloat pl=pool(vS.x); reflectedLight.directDiffuse*=pl; reflectedLight.directSpecular*=pl;");
      };
      add(gn, m, true).frustumCulled = false; if (pit?.side === side) pitWall = m;
      if ((oval && side > 0) || street) {
        const f = new THREE.BufferGeometry(); f.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3)); f.setAttribute("uv", new THREE.Float32BufferAttribute(fu, 2)); f.setIndex(fi); f.computeVertexNormals();
        const fm = std({ map: keep(fenceTexture()), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6, opacity: 0.8 }); const mesh = add(f, fm, false, false); mesh.frustumCulled = false; mesh.renderOrder = 3;
        const pg = new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6); pg.translate(0, 1.6, 0); const cnt = Math.floor(t.length / 6), im = new THREE.InstancedMesh(keep(pg), keep(std({ color: 0x8a8f98, metalness: 0.7, roughness: 0.45 })), cnt), M = new THREE.Matrix4();
        for (let i = 0; i < cnt; i++) { const s = i * 6, j = Math.floor(s / t.ds) % t.n; at(t, s, side * (W[j]! + 0.24), P); M.makeTranslation(P.x, P.y + wallH - (pit?.side === side && garaged(j) ? 60 : 0), P.z); im.setMatrixAt(i, M); } im.frustumCulled = false; group.add(im);
      }
    }
  }

  // --- Land ----------------------------------------------------------------------------------------
  const B = t.bounds, pad = 620, seed = rnd() * 90;
  const vnoise = (x: number, z: number): number => { const f = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + seed) * 43758.5453; return q - Math.floor(q); }; const ix = Math.floor(x), iz = Math.floor(z), u = smooth(0, 1, x - ix), v = smooth(0, 1, z - iz); return lerp(lerp(f(ix, iz), f(ix + 1, iz), u), lerp(f(ix, iz + 1), f(ix + 1, iz + 1), u), v); };
  const hill = (x: number, z: number): number => { const s = setting === "forest" ? 52 : setting === "desert" ? 40 : setting === "coast" ? 22 : 12; return (vnoise(x / 260, z / 260) * 0.7 + vnoise(x / 110, z / 110) * 0.22 + vnoise(x / 45, z / 45) * 0.08 - 0.35) * s; };
  const coarse: number[] = []; for (let i = 0; i < t.n; i += Math.max(1, Math.round(7 / t.ds))) coarse.push(i);
  const nearest = (x: number, z: number): [number, number] => { let b = 0, bd = Infinity; for (const i of coarse) { const d = (t.px[i]! - x) ** 2 + (t.pz[i]! - z) ** 2; if (d < bd) { bd = d; b = i; } } return [b, Math.sqrt(bd)]; };
  const seaSide = setting === "coast" ? (B.minX + B.maxX) / 2 : 0;
  const land = (x: number, z: number): { y: number; far: number } => {
    const [i, dist] = nearest(x, z); loc.i = i; locate(t, x, z, loc);
    const d = loc.d, R = t.wallR[loc.i]!, L = t.wallL[loc.i]!, w = d > 0 ? R : L, over = Math.abs(d) < dist * 0.7 ? dist - w : Math.abs(d) - w;
    // A scratch point of its own: callers are still holding P.
    at(t, loc.s, d > 0 ? R : -L, G); const edge = G.y; at(t, loc.s, -L, G); const lowL = G.y; at(t, loc.s, R, G); const low = Math.min(lowL, G.y, t.py[loc.i]!);
    const base = over < 5 ? low - 1.3 : edge - 0.45; let wild = hill(x, z) + lerp(edge, (B.minY + B.maxY) / 2, smooth(60, 380, over));
    if (setting === "coast") wild -= smooth(120, 330, x - B.maxX + 60) * 46;
    void seaSide;
    return { y: lerp(base, wild, smooth(8, 150, over)), far: over };
  };
  {
    const cell = o.detail > 0.6 ? 13 : 20, x0 = B.minX - pad, z0 = B.minZ - pad, nx = Math.ceil((B.maxX - B.minX + pad * 2) / cell), nz = Math.ceil((B.maxZ - B.minZ + pad * 2) / cell);
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3), far = new Float32Array((nx + 1) * (nz + 1)), idx: number[] = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const k = j * (nx + 1) + i, x = x0 + i * cell, z = z0 + j * cell, h = land(x, z); pos[k * 3] = x; pos[k * 3 + 1] = h.y; pos[k * 3 + 2] = z; far[k] = h.far; if (i < nx && j < nz) idx.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aF", new THREE.BufferAttribute(far, 1)); g.setIndex(idx); g.computeVertexNormals();
    const col = { forest: ["#1c2a12", "#39431c"], desert: ["#8a5a38", "#b98a5c"], coast: ["#3d4a26", "#7b7350"], city: ["#2a2c30", "#3b3d42"], plain: ["#273517", "#4e5426"], void: ["#101218", "#181b24"] }[setting];
    const m = std({ roughness: 0.95, envMapIntensity: 0.4 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime, uC1: { value: new THREE.Color(col[0]!) }, uC2: { value: new THREE.Color(col[1]!) }, uAcc: { value: new THREE.Color(accent) }, uAcc2: { value: new THREE.Color(accent2) }, uGrain: { value: grain }, uEdge: { value: setting === "void" ? 20 : 260 } });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aF; varying float vF; varying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvF=aF; vW=position;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vF; varying vec3 vW; uniform vec3 uC1,uC2,uAcc,uAcc2; uniform float uTime,uEdge; uniform sampler2D uGrain;\n${NOISE}`)
        .replace("#include <color_fragment>", /* glsl */ `float n1=fb(vW.xz*.02), n2=fb(vW.xz*.31); diffuseColor.rgb=mix(uC1,uC2,smoothstep(.3,.7,n1))*(.5+.85*n2)*(.75+.4*texture2D(uGrain,vW.xz*.13).r);
float edgeN=vF+(n1-.5)*170.; float holo=smoothstep(uEdge,uEdge+130.,edgeN); diffuseColor.rgb*=1.-holo;`)
        .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
{ vec2 q=vW.xz/26.; vec2 w=fwidth(q); vec2 l=smoothstep(w*1.6,w*.3,abs(fract(q-.5)-.5))*clamp(.35/ (w*8.),0.,1.); float ct=vW.y/5.; float cw=fwidth(ct); float cl=smoothstep(cw*1.6,cw*.3,abs(fract(ct-.5)-.5))*clamp(.4/(cw*6.),0.,1.);
  vec3 hc=mix(uAcc,uAcc2,fb(vW.xz*.004+uTime*.01)); float pulse=.6+.9*smoothstep(.96,1.,sin(length(vW.xz)*.012-uTime*.7)); float fade=smoothstep(uEdge+520.,uEdge+90.,vF);
  totalEmissiveRadiance+=hc*(max(l.x,l.y)*.35+cl*.6)*holo*fade*pulse*.55; float seam=smoothstep(26.,0.,abs(edgeN-uEdge-40.)); totalEmissiveRadiance+=hc*seam*.05*holo; }`);
    };
    add(g, m, false, true).frustumCulled = false;
    if (setting === "coast") {
      const sea = std({ color: 0x06141c, roughness: 0.12, metalness: 0.2 }); sea.onBeforeCompile = (s) => { s.uniforms.uTime = uTime; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW=position;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vW; uniform float uTime;\n${NOISE}`).replace("#include <normal_fragment_maps>", "vec2 q=vW.xy*.11; float a=fb(q+uTime*.12)-fb(q+vec2(.12,0.)+uTime*.12), b=fb(q+uTime*.12)-fb(q+vec2(0.,.12)+uTime*.12); normal=normalize(normal+(viewMatrix*vec4(a,0.,b,0.)).xyz*1.6);"); };
      const s = add(new THREE.PlaneGeometry(5000, 5000), sea, false, false); s.rotation.x = -Math.PI / 2; s.position.set(0, B.minY - 20, 0);
    }
  }

  // --- Things that stand around --------------------------------------------------------------------
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(), V = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const instanced = (g: THREE.BufferGeometry, m: THREE.Material, list: { x: number; y: number; z: number; r: number; s: [number, number, number]; c?: THREE.Color }[], cast = false): THREE.InstancedMesh | null => {
    if (!list.length) return null; keep(g); keep(m); const im = new THREE.InstancedMesh(g, m, list.length);
    list.forEach((p, i) => { im.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.setFromAxisAngle(UP, p.r), S1.set(...p.s))); if (p.c) im.setColorAt(i, p.c); });
    im.castShadow = cast; im.receiveShadow = false; im.frustumCulled = false; group.add(im); return im;
  };
  const free = clearance(t);

  // Light towers with glows and shafts.
  if (mood.lights > 0.05) {
    const poles: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.16, 0.3, 17, 8).translate(0, 8.5, 0), new THREE.BoxGeometry(4.6, 0.2, 0.25).translate(0, 17, 0), new THREE.BoxGeometry(4.6, 0.2, 0.25).translate(0, 18.2, 0)];
    const heads: THREE.BufferGeometry[] = []; for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) heads.push(new THREE.BoxGeometry(0.72, 0.5, 0.18).rotateX(0.5).translate((i - 2) * 0.9, 17 + r * 1.2, 0.25));
    const places = [], glow: number[] = [];
    for (let i = 0; i < nLamps; i++) {
      const s = i * lampGap, side = oval ? 1 : i % 2 ? 1 : -1, j = Math.floor(s / t.ds) % t.n, d = side * ((side > 0 ? t.wallR : t.wallL)[j]! + (oval ? 4 : 3.4)); at(t, s, d, P); if (!free(P.x, P.z, 1)) continue;
      const r = Math.atan2(P.tz * side, -P.tx * side) ; void r; const yaw = Math.atan2(-(-P.tz * side), -(P.tx * side)); places.push({ x: P.x, y: P.y - 0.5, z: P.z, r: yaw, s: [1, 1, 1] as [number, number, number] }); glow.push(P.x, P.y + 17.2, P.z);
    }
    instanced(mergeGeometries(poles)!, std({ color: 0x3a3e46, metalness: 0.7, roughness: 0.5 }), places);
    instanced(mergeGeometries(heads)!, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf4f6ff).multiplyScalar(9 * mood.lights) }), places);
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(glow, 3));
    const pts = new THREE.Points(keep(pg), keep(new THREE.PointsMaterial({ map: keep(glowTexture()), size: 26, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(0xbfd0ff).multiplyScalar(0.55 * mood.lights), fog: false }))); pts.frustumCulled = false; pts.renderOrder = 4; group.add(pts);
    // Light only shows in the air when there is water in it.
    if (mood.wet) {
      const cone = new THREE.ConeGeometry(9, 17, 18, 1, true).translate(0, 8.5, 0), shaft = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uI: { value: 0.045 * mood.lights } }, vertexShader: "varying float vY; varying vec3 vN,vV; void main(){ vY=position.y/17.; vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.); vN=normalize(mat3(modelViewMatrix)*mat3(instanceMatrix)*normal); vV=normalize(-p.xyz); gl_Position=projectionMatrix*p; }", fragmentShader: "varying float vY; varying vec3 vN,vV; uniform float uI; void main(){ float f=pow(abs(dot(normalize(vN),normalize(vV))),2.); gl_FragColor=vec4(vec3(.72,.82,1.)*uI*f*vY*vY,1.); }" });
    const sh = instanced(cone, shaft, places.map((p) => ({ ...p, x: p.x + Math.sin(p.r) * 5, z: p.z + Math.cos(p.r) * 5 }))); if (sh) sh.renderOrder = 4; }
  }

  // People: rows of a picture that never quite stand still.
  const cm = std({ map: keep(crowdTexture()), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.5 });
  cm.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime; varying vec3 vP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=(instanceMatrix*vec4(position,1.)).xyz; transformed.y+=sin(uTime*3.+vP.x*.4+vP.z*.7+position.z*2.)*.05;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vP; uniform float uTime;\n${NOISE}`).replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{ vec2 c=floor(vec2(vP.x+vP.z,vP.y)*1.1); float f=h21(c+floor(uTime*7.)); totalEmissiveRadiance+=diffuseColor.rgb*.06; diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.33))),diffuseColor.rgb,.62)*.8; totalEmissiveRadiance+=vec3(1.,1.,1.1)*step(.9985,f)*9.; }");
  };

  // Grandstands on the main straight and wherever the outside of a slow corner has room.
  {
    const place: { x: number; y: number; z: number; r: number; s: [number, number, number] }[] = [], used: number[] = [];
    const tryAt = (s: number, side: number) => {
      const j = Math.floor(mod(s, t.length) / t.ds) % t.n, d = side * ((side > 0 ? t.wallR : t.wallL)[j]! + 13); at(t, s, d, P);
      if (Math.abs(t.k[j]!) > 0.0025 && !oval) return; if (!free(P.x, P.z, 9) || used.some((u) => Math.abs(loopDiff(u, s * 1, t.length)) < 23 && u * side > 0)) return;
      used.push(s * side || 0.01 * side); place.push({ x: P.x, y: P.y - (oval ? 2.2 : 0.2), z: P.z, r: Math.atan2(-P.tz * side, P.tx * side), s: [1, 1, 1] });
    };
    const span = oval ? 0.18 : 0.045; for (let s = -t.length * span; s < t.length * span; s += 24.5) { tryAt(s, 1); if (!oval) tryAt(s, -1); }
    for (let i = 0; i < t.n; i += Math.round(24.5 / t.ds)) { const k = Math.abs(t.k[mod(i - Math.round(60 / t.ds), t.n)]!); if (!oval && k > 0.012 && place.length < 46) { const side = t.k[mod(i - Math.round(60 / t.ds), t.n)]! > 0 ? 1 : -1; tryAt(i * t.ds, side); } }
    const parts: THREE.BufferGeometry[] = [], rows = 14, crowd: THREE.BufferGeometry[] = [];
    // Local axes: +z faces away from the track, x along it.
    for (let r = 0; r < rows; r++) { parts.push(new THREE.BoxGeometry(24, 0.52 * (r + 1), 0.86).translate(0, 0.26 * (r + 1) + 1.6, r * 0.86 - 5)); const g = new THREE.PlaneGeometry(24, 1.25); g.rotateY(Math.PI); g.translate(0, 1.6 + 0.52 * (r + 1) + 0.55, r * 0.86 - 4.9); const u = g.attributes.uv!; for (let k = 0; k < 4; k++) u.setXY(k, u.getX(k) * 0.78 + r * 0.37, (Math.floor((r * 7) % 4) + u.getY(k)) / 4); crowd.push(g); }
    parts.push(new THREE.BoxGeometry(24.2, 1.8, 0.3).translate(0, 0.9, -5.4), new THREE.BoxGeometry(24.4, 0.25, 13.5).rotateX(-0.09).translate(0, 13.6, 1)); for (const x of [-11.6, 0, 11.6]) parts.push(new THREE.BoxGeometry(0.35, 13.5, 0.35).translate(x, 6.7, 7.2), new THREE.BoxGeometry(0.2, 0.2, 12).rotateX(-0.09).translate(x, 13.2, 1));
    instanced(mergeGeometries(parts)!, std({ color: 0x565a63, roughness: 0.85 }), place, o.detail > 0.6);
    instanced(mergeGeometries(crowd)!, cm, place);
    // LED ribbon along the roof line.
    instanced(new THREE.BoxGeometry(24.4, 0.5, 0.12).translate(0, 14.1, -5.7), new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(1.7) }), place);
  }

  // The start gantry, timing posts, braking boards.
  let lamps: THREE.MeshBasicMaterial[] = [];
  {
    const j = Math.round(6 / t.ds) % t.n; at(t, 6, 0, P); const yaw = Math.atan2(-P.tx, -P.tz), pu = pit ? pitU(t, 6) : -1, leg = pit && pu > pit.w0 + 6 && pu < pit.w1 - 6 ? t.hw[j]! + pit.wall : 0, L = leg && pit!.side < 0 ? leg : t.wallL[j]! > 30 ? t.hw[j]! + 4 : t.wallL[j]! + 1, R = leg && pit!.side > 0 ? leg : t.wallR[j]! + 1.1, w = L + R, g = new THREE.Group(); g.position.set(P.x, P.y, P.z); g.rotation.y = yaw; const off = (R - L) / 2;
    const steel = keep(std({ color: 0x1c1e25, metalness: 0.6, roughness: 0.4 })), bx = (a: number, b: number, c: number, x: number, y: number, z: number, m: THREE.Material = steel) => { const q = new THREE.Mesh(keep(new THREE.BoxGeometry(a, b, c)), m); q.position.set(x, y, z); q.castShadow = true; g.add(q); return q; };
    bx(0.7, 7.6, 0.9, -L, 3.8, 0); bx(0.7, 7.6, 0.9, R, 3.8, 0); bx(w + 0.7, 1.7, 0.9, off, 7.6, 0);
    const c = document.createElement("canvas"); c.width = 2048; c.height = 160; const x = c.getContext("2d")!; x.fillStyle = "#07080c"; x.fillRect(0, 0, 2048, 160); x.textBaseline = "middle";
    SPLASH.slice(0, 3).forEach((q, i) => { x.fillStyle = q; x.fillRect(0, 36 + i * 34, 700, 18); x.fillRect(1348, 36 + i * 34, 700, 18); }); x.fillStyle = "#f3f0ea"; x.textAlign = "center"; x.font = `italic 900 150px "Archivo Variable", sans-serif`; x.fillText("SRL", 1024, 88);
    const tx = keep(new THREE.CanvasTexture(c)); tx.colorSpace = THREE.SRGBColorSpace; const face = new THREE.Mesh(keep(new THREE.PlaneGeometry(w - 1, 1.35)), keep(new THREE.MeshBasicMaterial({ map: tx, color: new THREE.Color(1.6, 1.6, 1.6) }))); face.position.set(off, 7.6, 0.47); g.add(face);
    const back = face.clone(); back.rotation.y = Math.PI; back.position.z = -0.47; g.add(back);
    bx(3.6, 1.0, 0.25, 0, 5.95, 0.2);
    for (let i = 0; i < 5; i++) { const m = keep(new THREE.MeshBasicMaterial({ color: 0x120202 })); lamps.push(m); for (const y of [6.15, 5.78]) { const q = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 18)), m); q.rotation.x = Math.PI / 2; q.position.set((i - 2) * 0.62, y, 0.36); g.add(q); } }
    group.add(g);
    // Timing posts at the two sector lines: knee high, at the edge of the road, nothing over it.
    for (const [k, f] of [[0, 1 / 3], [1, 2 / 3]] as const) for (const side of [-1, 1]) { const jj = Math.floor((t.length * f) / t.ds) % t.n; at(t, t.length * f, side * Math.min((side > 0 ? t.wallR : t.wallL)[jj]! - 0.35, t.hw[jj]! + 1.9), P); const post = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.07, 0.09, 0.8, 10)), steel), cap = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.085, 0.085, 0.1, 10)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(SPLASH[k + 1]!).multiplyScalar(1.6) }))); post.position.set(P.x, P.y + 0.4, P.z); cap.position.set(P.x, P.y + 0.82, P.z); post.castShadow = true; group.add(post, cap); }
    if (o.line && !oval) {
      const bc = document.createElement("canvas"); bc.width = 384; bc.height = 128; const b = bc.getContext("2d")!; ["150", "100", "50"].forEach((q, i) => { b.fillStyle = "#f3f0ea"; b.fillRect(i * 128, 0, 128, 128); b.fillStyle = "#0b0c12"; b.font = `900 62px "Archivo Variable", sans-serif`; b.textAlign = "center"; b.textBaseline = "middle"; b.fillText(q, i * 128 + 64, 68); });
      const bt = keep(new THREE.CanvasTexture(bc)); bt.colorSpace = THREE.SRGBColorSpace; const bm = keep(std({ map: bt, roughness: 0.6, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.22, side: THREE.DoubleSide }));
      for (let i = 0; i < t.n; i++) { const v = o.line.v, a = v[i]!, b2 = v[(i + 1) % t.n]!, prev = v[mod(i - 1, t.n)]!; let min = a; for (let q = 0; q < 90; q++) min = Math.min(min, v[(i + q) % t.n]!); if (prev <= a && a > b2 && a - min > 17) { const turn = Math.sign(sampleK(t, i)); [150, 100, 50].forEach((m, q) => { const s = i * t.ds + 60 - m + 50, jx = Math.floor(mod(s, t.length) / t.ds) % t.n, sd = turn > 0 ? 1 : -1; at(t, s, sd * Math.min((sd > 0 ? t.wallR : t.wallL)[jx]! - 0.6, t.hw[jx]! + 3.4), P); const pg = new THREE.PlaneGeometry(1.1, 1.1); const u = pg.attributes.uv!; for (let e = 0; e < 4; e++) u.setX(e, (u.getX(e) + q) / 3); const me = new THREE.Mesh(keep(pg), bm); me.position.set(P.x, P.y + 1.0, P.z); me.rotation.y = Math.atan2(-P.tx, -P.tz); group.add(me); }); } }
    }
  }

  // The pits.
  let pits: PitView | null = null;
  if (pit && paint) {
    const { lamp } = buildPits(t, boxes, { group, keep, std, accent, lights: mood.lights, shadows: o.shadows > 0, wall: pitWall!, wallH, crowd: cm }), G2 = paint.uniforms.uGuide!.value as THREE.Vector2[];
    pits = { lamp, guide: (player, car, on) => { G2[player]?.set(car < 0 ? -1 : boxOf(car), car < 0 ? 0 : on); } };
  }

  // Scenery by setting.
  if (setting === "forest" || setting === "plain" || setting === "coast") {
    const list: { x: number; y: number; z: number; r: number; s: [number, number, number]; c: THREE.Color }[][] = [[], [], []];
    for (const q of woods(t, setting, rnd, o.detail, setting === "plain" ? (x, z) => vnoise(x / 60, z / 60) >= 0.55 : undefined)) { const h = land(q.x, q.z); if (setting === "coast" && h.y < B.minY - 16) continue; list[q.kind]!.push({ x: q.x, y: h.y - 0.5, z: q.z, r: q.turn, s: [q.w, q.h, q.w], c: new THREE.Color(q.tone * 0.98, q.tone, q.tone * 0.9) }); }
    const tex = keep(treeTexture());
    list.forEach((l, k) => { const gs = [0, 1, 2].map((r) => { const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((r * Math.PI) / 3), u = g.attributes.uv!, nn = g.attributes.normal!; for (let e = 0; e < 4; e++) { u.setX(e, (u.getX(e) + k) / 3); nn.setXYZ(e, 0, 0.85, 0.5); } return g; }); const m = std({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.9 }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal; float faceDirection=1.;"); }; instanced(mergeGeometries(gs)!, m, l, false); });
  }
  if (setting === "city") {
    const list: { x: number; y: number; z: number; r: number; s: [number, number, number]; c: THREE.Color }[] = []; for (let i = 0; i < 2600 * o.detail && list.length < 420; i++) { const x = lerp(B.minX - 330, B.maxX + 330, rnd()), z = lerp(B.minZ - 330, B.maxZ + 330, rnd()), w = 16 + rnd() * 20, dd = 16 + rnd() * 20; if (!free(x, z, Math.hypot(w, dd) / 2 + 5) || list.some((q) => Math.abs(q.x - x) < (q.s[0] + w) / 2 + 3 && Math.abs(q.z - z) < (q.s[2] + dd) / 2 + 3)) continue; const [, dist] = nearest(x, z); const h = (10 + rnd() ** 2 * 60) * (0.55 + smooth(40, 260, dist)); list.push({ x, y: B.minY - 1, z, r: 0, s: [w, h, dd] as [number, number, number], c: new THREE.Color().setHSL(0.6 + rnd() * 0.15, 0.08, 0.1 + rnd() * 0.16) }); }
    const m = std({ roughness: 0.55, metalness: 0.1 });
    m.onBeforeCompile = (s) => { s.uniforms.uTime = uTime; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP,vNn; varying float vId;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=(instanceMatrix*vec4(position,1.)).xyz; vNn=normal; vId=instanceMatrix[3].x*.37+instanceMatrix[3].z*.71;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vP,vNn; varying float vId; uniform float uTime;\n${NOISE}`).replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
if(abs(vNn.y)<.5){ vec2 q=vec2(abs(vNn.x)>.5?vP.z:vP.x,vP.y)/vec2(2.6,3.3); vec2 id=floor(q), f=fract(q); float on=step(.62,h21(id+floor(vId))); float w=step(.16,f.x)*step(f.x,.84)*step(.25,f.y)*step(f.y,.8); vec3 wc=mix(vec3(1.,.72,.42),vec3(.62,.8,1.),step(.7,h21(id*1.7+vId))); totalEmissiveRadiance+=wc*w*on*(.25+.9*h21(id+3.))*${(0.25 + mood.lights * 0.75).toFixed(2)}; diffuseColor.rgb*=1.-w*.6; }`); };
    instanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), m, list, false);
  }
  if (setting === "desert") {
    const g = new THREE.CylinderGeometry(0.62, 1, 1, 14, 5), p = g.attributes.position!; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = 1 + 0.13 * Math.sin(a * 5) + 0.08 * Math.sin(a * 11 + p.getY(i) * 6) + (Math.round(p.getY(i) * 5) % 2 ? 0.05 : 0); p.setXYZ(i, p.getX(i) * r, p.getY(i) + 0.5, p.getZ(i) * r); } g.computeVertexNormals();
    const list = []; for (let i = 0; i < 900 && list.length < 60; i++) { const x = lerp(B.minX - 520, B.maxX + 520, rnd()), z = lerp(B.minZ - 520, B.maxZ + 520, rnd()), r = 20 + rnd() * 50; if (!free(x, z, r + 40)) continue; const h = land(x, z); list.push({ x, y: h.y - 6, z, r: rnd() * 6, s: [r, 14 + rnd() * 46, r * (0.6 + rnd() * 0.8)] as [number, number, number], c: new THREE.Color().setHSL(0.045 + rnd() * 0.02, 0.42, 0.24 + rnd() * 0.1) }); }
    instanced(g, std({ roughness: 1, flatShading: true }), list);
    const rock = new THREE.IcosahedronGeometry(1, 1), rl = []; for (let i = 0; i < 700 * o.detail; i++) { const j = Math.floor(rnd() * t.n), side = rnd() < 0.5 ? -1 : 1; at(t, j * t.ds, side * ((side > 0 ? t.wallR : t.wallL)[j]! + 6 + rnd() * 120), P); if (!free(P.x, P.z, 4)) continue; const s = 0.4 + rnd() ** 3 * 3; rl.push({ x: P.x, y: land(P.x, P.z).y, z: P.z, r: rnd() * 6, s: [s, s * 0.7, s * 1.2] as [number, number, number], c: new THREE.Color().setHSL(0.05, 0.35, 0.22 + rnd() * 0.12) }); }
    instanced(rock, std({ roughness: 1, flatShading: true }), rl);
  }

  // --- Sky and light -------------------------------------------------------------------------------
  const skyM = keep(skyMaterial(mood)), sky = new THREE.Mesh(keep(new THREE.SphereGeometry(900, 48, 32)), skyM); sky.frustumCulled = false; sky.renderOrder = -10; group.add(sky);
  const sun = new THREE.DirectionalLight(mood.key, mood.keyI), dir = new THREE.Vector3(Math.sin(mood.keyAz) * Math.cos(mood.keyEl), Math.sin(mood.keyEl), -Math.cos(mood.keyAz) * Math.cos(mood.keyEl));
  if (o.shadows > 0) { sun.castShadow = true; sun.shadow.mapSize.set(o.shadows, o.shadows); const r = 42; Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 260 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; }
  group.add(sun, sun.target); const hemi = new THREE.HemisphereLight(new THREE.Color(mood.horizon).lerp(new THREE.Color(mood.zenith), 0.4), new THREE.Color(mood.ground), mood.ambient * 1.2); group.add(hemi);
  return {
    group, mood, sun, pool, pits,
    zones(on) { uZones.value = on ? 1 : 0; },
    update(cam, focus, time) { uTime.value = time; skyM.uniforms.uT!.value = time; sky.position.copy(cam); const g = 84 / Math.max(1, o.shadows); V.copy(focus); V.x = Math.round(V.x / g) * g; V.z = Math.round(V.z / g) * g; sun.target.position.copy(V); sun.position.copy(V).addScaledVector(dir, 130); },
    lights(n) { lamps.forEach((m, i) => (n === -1 ? m.color.setRGB(0.2, 9, 0.8) : n > i ? m.color.setRGB(11, 0.25, 0.12) : m.color.setRGB(0.05, 0.01, 0.01))); },
    dispose() { for (const x of own) x.dispose(); group.traverse((q) => { if (q instanceof THREE.InstancedMesh) q.dispose(); }); },
  };
}
const sampleK = (t: Track, i: number): number => { let b = 0; for (let q = 0; q < 120; q++) { const k = t.k[(i + q) % t.n]!; if (Math.abs(k) > Math.abs(b)) b = k; } return b; };
