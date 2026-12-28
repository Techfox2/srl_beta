/**
 * What stands between the circuit and everybody else, built the way it is built: three corrugated rails on posts, blocks of concrete with a foot and a joint every four metres,
 * stacks of tyres where somebody may arrive in a hurry, and boards that hang in front of all that as panels of their own. The inner face is where the physics has its wall.
 */
import * as THREE from "three";
import { lerp, mod, rng } from "../../sim/math.ts";
import { at, type Track } from "../../sim/track.ts";
import { lean } from "../path.ts";
import { Faces, grain, NOISE, std, type Stage } from "./shade.ts";
import { rush } from "./tiles.ts";

export interface BarrierOptions extends Stage {
  /** Height, m. */ high: number; accent: string; /** Colours of the tyres. */ belt: readonly string[]; /** One picture with sixteen names, eight across. */ boards: THREE.Texture; uLampCol: { value: THREE.Color }; /** Shader code for the light of the lamps. */ pools: string; lit(at: string, d: string, k: number): string;
  /** No names, dull paint: a country road at night. */ plain: boolean; detail: number;
  /** Concrete instead of steel there? */ hard(i: number, side: 1 | -1): boolean; /** How many boards: none, some, one after the other. */ names(i: number): number; /** Nothing to build: a garage stands there. */ none(i: number, side: 1 | -1): boolean; /** How far down the outside goes to meet the land. */ deep(i: number, side: 1 | -1): number;
}
const STEEL = 0, CONCRETE = 1, TYRE = 2, BOARD = 3, BACK = 4;
/** Cross-section of one rail: outwards and up, m. A phone gets by with five corners. */
const BEAM: readonly (readonly [number, number])[] = lean ? [[0.05, 0], [0, 0.065], [0.055, 0.155], [0, 0.245], [0.05, 0.31]] : [[0.052, 0], [0.008, 0.028], [0, 0.085], [0.05, 0.132], [0.05, 0.178], [0, 0.225], [0.008, 0.282], [0.052, 0.31]];
/** A block: a foot, a slope, and an upright part. */
const BLOCK: readonly (readonly [number, number])[] = [[0, -0.3], [0, 0.09], [0.095, 0.34], [0.15, 1], [0.17, 1.02], [0.33, 1.02], [0.35, 1]];

export interface Barrier { /** A free-standing wall out of the same blocks: both feet of each station, and the metres round the lap. */ wall(rows: readonly { a: THREE.Vector3; b: THREE.Vector3; s: number }[]): THREE.BufferGeometry; material: THREE.Material }

export function buildBarrier(t: Track, o: BarrierOptions): Barrier {
  const H = o.high, P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, r = rng(Math.round(t.length) + 41), faces = (): Faces => new Faces({ uv: 2, aK: 1, aT: 2, aV: 1 });
  /** A row of corners along `prof` at one station. Normals are worked out from the profile. */
  type Spot = { x: number; y: number; z: number; ox: number; oz: number; s: number };
  const spot = (side: 1 | -1, s: number): Spot => { const q = mod(s, t.length) / t.ds, i = Math.floor(q) % t.n, W = side > 0 ? t.wallR : t.wallL, w = lerp(W[i]!, W[(i + 1) % t.n]!, q - Math.floor(q)); at(t, mod(s, t.length), side * w, P); return { x: P.x, y: P.y, z: P.z, ox: -P.tz * side, oz: P.tx * side, s }; };
  const slope = (p: readonly (readonly [number, number])[], i: number): [number, number] => { const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; };
  const row = (F: Faces, q: Spot, prof: readonly (readonly [number, number])[], kind: number, tone: number, up = 0, dy = 0): number => { let first = -1; prof.forEach(([a, y], i) => { const [na, ny] = slope(prof, i), k = F.corner(q.x + q.ox * a, q.y + y + up + dy, q.z + q.oz * a, q.ox * na, ny, q.oz * na, [q.s, y + up], kind, [a, y], tone); if (!i) first = k; }); return first; };
  /** Two rows make a surface. Which way round depends on the side of the road. */
  const join = (F: Faces, a: number, b: number, n: number, side: number): void => { for (let i = 0; i + 1 < n; i++) if (side > 0) F.quad(a + i, a + i + 1, b + i + 1, b + i); else F.quad(a + i, b + i, b + i + 1, a + i + 1); };

  // --- Rails, blocks and tyres, in pieces of about 240 m. ---
  const m = material(o), step = Math.max(1, Math.round(4 / t.ds)), seg: number[] = []; for (let i = 0; i < t.n; i += step) seg.push(i); seg.push(t.n); const PART = 60, posts: { x: number; y: number; z: number; yaw: number }[] = [];
  for (const side of [-1, 1] as const) for (let part = 0; part + 1 < seg.length; part += PART) {
    const F = faces(); let was = "", rails: number[] = [], back = -1;
    for (let k = part; k < Math.min(seg.length - 1, part + PART); k++) {
      const i0 = seg[k]!, i1 = seg[k + 1]!, i = i0 % t.n, s0 = i0 * t.ds, s1 = i1 === t.n ? t.length : i1 * t.ds; if (o.none(i, side) && o.none(i1 % t.n, side)) { was = ""; continue; }
      const soft = !o.plain && (side > 0 ? t.soilR : t.soilL)[i] === 3, kind = soft ? "tyre" : o.hard(i, side) ? "block" : "rail", A = spot(side, s0), B = spot(side, s1), down = -o.deep(i, side);
      if (kind === "rail") {
        const pitch = (H - 0.03) / 3, rail = (q: Spot): number[] => [0, 1, 2].map((e) => row(F, q, BEAM, STEEL, 1, 0.03 + e * pitch)), cover = (q: Spot): number => row(F, q, [[0.19, -0.3], [0.19, H - 0.09], [0.24, H - 0.07], [0.49, down]], BACK, 1); if (was !== kind) { rails = rail(A); back = cover(A); }
        const next = rail(B), behind = cover(B); rails.forEach((a, e) => join(F, a, next[e]!, BEAM.length, side)); join(F, back, behind, 4, side); rails = next; back = behind;
        /* On a phone nobody makes them out behind the rails. */ const every = lean ? 1e9 : 2; if (!lean) for (let s = s0; s < s1 - 0.5; s += every) { const q = spot(side, s); posts.push({ x: q.x + q.ox * 0.115, y: q.y, z: q.z + q.oz * 0.115, yaw: Math.atan2(q.ox, q.oz) }); }
      } else if (kind === "block") {
        // Every block was set down on its own, so none stands exactly like its neighbour.
        const tone = 0.86 + r() * 0.24, L = s1 - s0, p = BLOCK.map(([a, y]) => [a, y > 0.9 ? y * H - (y === 1 ? 0.02 : 0.03) : y] as const), a = spot(side, s0 + 0.018), b = spot(side, s1 - 0.018); for (const q of [a, b]) { const d = (r() - 0.5) * 0.026; q.x += q.ox * (d + 0.01); q.z += q.oz * (d + 0.01); } const up = (r() - 0.5) * 0.014, n0 = row(F, a, p, CONCRETE, tone, 0, up), n1 = row(F, b, p, CONCRETE, tone, 0, up); join(F, n0, n1, p.length, side); void L;
        const g0 = row(F, A, [[0.12, -0.3], [0.2, H - 0.05], [0.49, down]], BACK, 0.4), g1 = row(F, B, [[0.12, -0.3], [0.2, H - 0.05], [0.49, down]], BACK, 0.4); join(F, g0, g1, 3, side);
      } else {
        // Tyres: round to the front, one bulge above the other, and the holes to be seen from above.
        const n = Math.max(1, Math.round((s1 - s0) / 0.62)), L = (s1 - s0) / n, R = L / 2, arc = lean ? [-1.35, 0, 1.35] : [-1.5, -0.75, 0, 0.75, 1.5], T = 4, h = (H - 0.02) / T, lift: [number, number, number][] = []; for (let e = 0; e < T; e++) { lift.push([e * h, 0.035, -0.8], [(e + 0.5) * h, 0, 0]); if (!lean) lift.push([(e + 0.86) * h, 0.018, 0.7]); } lift.push([T * h, 0.04, 0.9]);
        for (let c = 0; c < n; c++) { const mid = spot(side, s0 + (c + 0.5) * L), tx = mid.oz * side, tz = -mid.ox * side, tone = Math.floor((s0 + c * L) / 3.72) % 2, shift = (r() - 0.5) * 0.05; let old = -1; for (const th of arc) { let first = -1; for (const [y, inn, ny] of lift) { const cs = Math.cos(th), sn = Math.sin(th), a = R - (R - inn) * cs + shift + 0.02, d = (R - inn) * sn, l = Math.hypot(1, ny), k = F.corner(mid.x + mid.ox * a + tx * d, mid.y + y, mid.z + mid.oz * a + tz * d, (-mid.ox * cs + tx * sn) / l, ny / l, (-mid.oz * cs + tz * sn) / l, [mid.s, y], TYRE, [0, 9], tone); if (first < 0) first = k; } if (old >= 0) join(F, old, first, lift.length, side); old = first; }
          const top: number[] = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, d]) => F.corner(mid.x + mid.ox * (R + a! * R + shift) + tx * d! * R, mid.y + H - 0.03, mid.z + mid.oz * (R + a! * R + shift) + tz * d! * R, 0, 1, 0, [mid.s, H], TYRE, [a!, d!], tone)); if (side > 0) F.quad(top[0]!, top[3]!, top[2]!, top[1]!); else F.quad(top[0]!, top[1]!, top[2]!, top[3]!); }
        const g0 = row(F, A, [[0.3, -0.3], [0.3, H - 0.06], [0.62, H - 0.06], [0.7, down]], BACK, 0.5), g1 = row(F, B, [[0.3, -0.3], [0.3, H - 0.06], [0.62, H - 0.06], [0.7, down]], BACK, 0.5); join(F, g0, g1, 4, side);
      }
      was = kind;
    }
    if (F.count) o.add(F.done(), m, true);
  }

  // --- Boards: panels nine metres long, a hand's breadth in front of the barrier, with an edge and a gap to the next one. ---
  if (!o.plain) for (const side of [-1, 1] as const) {
    let F = faces(), begun = 0; const flush = (): void => { if (F.count) o.add(F.done(), m, false); F = faces(); }, cells = Math.floor(t.length / 9);
    for (let c = 0; c < cells; c++) {
      const s0 = (c * t.length) / cells, L = t.length / cells, i = Math.floor((s0 + L / 2) / t.ds) % t.n, dens = o.names(i), luck = r(), id = Math.floor(r() * 16); if (c - begun > 27) { flush(); begun = c; }
      if (dens < 0.35 || luck > 0.35 + dens * 0.65 || [0.1, 0.5, 0.9].some((f) => { const j = Math.floor((s0 + L * f) / t.ds) % t.n; return o.none(j, side) || (side > 0 ? t.soilR : t.soilL)[j] === 3; })) continue;
      const hard = o.hard(i, side), a0 = hard ? 0.045 : -0.018, lo = hard ? 0.30 : 0.13, hi = H - (hard ? 0.10 : 0.07), N = lean ? 2 : 4, lean_ = hard ? 0.075 : 0, cx = id % 8, cy = 1 - Math.floor(id / 8), T = (f: number, v: number): [number, number] => [(cx + 0.006 + 0.988 * (side > 0 ? 1 - f : f)) / 8, (cy + 0.015 + 0.97 * v) / 2]; let was_: number[] = [];
      for (let k = 0; k <= N; k++) { const f = k / N, q = spot(side, s0 + 0.05 + (L - 0.1) * f), put = (a: number, y: number, na: number, ny: number, uv: [number, number]): number => F.corner(q.x + q.ox * a, q.y + y, q.z + q.oz * a, q.ox * na, ny, q.oz * na, [q.s, y], BOARD, uv, 1), now = [put(a0, lo, -1, 0, T(f, 0)), put(a0 + lean_, hi, -1, 0, T(f, 1)), put(a0 + lean_, hi, 0, 1, [0, -1]), put(a0 + lean_ + 0.05, hi, 0, 1, [0, -1])]; if (k) for (const [x, y] of [[0, 1], [2, 3]] as const) if (side > 0) F.quad(was_[x]!, was_[y]!, now[y]!, now[x]!); else F.quad(was_[x]!, now[x]!, now[y]!, was_[y]!); was_ = now; }
    }
    flush();
  }

  // --- Posts behind the rails. ---
  if (posts.length) {
    const g = o.keep(new THREE.BoxGeometry(0.07, H + 0.02, 0.13).translate(0, H / 2 - 0.04, 0)), pm = o.keep(std({ color: 0x8d9297, roughness: 0.6, metalness: lean ? 0 : 0.5 }, !lean)), M = new THREE.Matrix4(), size = 240; for (let q = 0; q < posts.length; q += size) { const part = posts.slice(q, q + size), im = new THREE.InstancedMesh(g, pm, part.length); part.forEach((p, k) => im.setMatrixAt(k, M.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z))); im.computeBoundingSphere(); im.receiveShadow = true; o.put(im); }
  }

  return { material: m, wall(rows) {
    const F = faces(); for (let k = 0; k + 1 < rows.length; k++) { const p = rows[k]!, q = rows[k + 1]!, tone = 0.88 + r() * 0.2; for (const flip of [false, true]) { const near = flip ? "b" : "a", far = flip ? "a" : "b", ends = [p, q].map((e, z): Spot => { const w = e[far].clone().sub(e[near]), l = w.length(), n = z ? p : q, to = 0.018 / Math.max(0.1, n[near].distanceTo(e[near])); return { x: lerp(e[near].x, n[near].x, to), y: e[near].y, z: lerp(e[near].z, n[near].z, to), ox: w.x / l, oz: w.z / l, s: e.s }; }), half = p.a.distanceTo(p.b) / 2, prof = [[0, -0.3], [0, 0.09], [half * 0.38, 0.34], [half * 0.6, H - 0.02], [half * 0.7, H], [half, H]] as const, a = row(F, ends[0]!, prof, CONCRETE, tone), b = row(F, ends[1]!, prof, CONCRETE, tone); join(F, a, b, prof.length, flip ? -1 : 1); } }
    return F.done();
  } };
}

function material(o: BarrierOptions): THREE.MeshStandardMaterial {
  const m = std({ roughness: 0.6, envMapIntensity: 0.7 }), H = o.high;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uBoards: { value: o.boards }, uAcc: { value: new THREE.Color(o.plain ? "#4a4d52" : o.accent) }, uBelt: { value: o.belt.slice(0, 2).map((c) => new THREE.Color(c)) }, uLampCol: o.uLampCol, uGrain: { value: grain() }, uRush: rush });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aK,aV; attribute vec2 aT; varying vec2 vS,vT; varying float vK,vTone;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvS=uv; vT=aT; vK=aK; vTone=aV;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vS,vT; varying float vK,vTone; uniform sampler2D uBoards,uGrain; uniform float uRush; uniform vec3 uAcc,uBelt[2];\n${lean ? "// The names on the boards run past. How far they get while the picture is taken: the way along the barrier, in the measure of the picture they are cut from.\nvec3 smeared(vec2 p, float u){ vec2 ux=vec2(dFdx(u),dFdy(u)), a=dFdx(p), b=dFdy(p), t=(a*ux.x+b*ux.y)/max(dot(ux,ux),1e-9)*uRush; if(dot(t,t)<1e-7) return texture2D(uBoards,p).rgb; vec3 c=vec3(0.); for(int i=0;i<4;i++) c+=textureGrad(uBoards,p+t*(float(i)/3.-.5),a+t*.25,b).rgb; return c*.25; }" : ""}\n${NOISE}\n${o.pools}`)
      .replace("#include <color_fragment>", /* glsl */ `float y=vS.y, u=vS.x, rough=.6, metal=0.; int kind=int(vK+.5); vec3 c; vec3 gg=texture2D(uGrain,vec2(u*.31,y*.9)).rgb;${lean ? " float run=smoothstep(.12,.62,uRush); gg=mix(gg,vec3(.5),run);" : ""} /* Stains, rust and drops are for whoever stands close enough. */ bool fine=dot(vViewPosition,vViewPosition)<${lean ? "900." : "4900."}; float scuff=0.; if(fine) scuff=smoothstep(.62,.92,vn(vec2(u*.16,y*3.)))*step(y,.72)*step(.02,y);
if(kind==${STEEL}){ // Galvanised, joined every four metres with eight bolts.
  float ry=mod(y-.03,${((H - 0.03) / 3).toFixed(3)}), wave=.5+.5*cos((ry-.085)*44.9), j=abs(fract(u/4.+.5)-.5)*4., w=fwidth(u)*.7+.006${lean ? "+uRush*.25" : ""}; c=vec3(.27,.285,.30)*(.78+.36*fb(vec2(u*.33,y*5.)))*(.9+.2*gg.r)*(.46+.66*wave)*(1.-.75*smoothstep(.018,.0,ry)-.75*smoothstep(.292,.312,ry)); c*=1.-.55*smoothstep(w+.008,w*.3,abs(j-.16)); if(fine){ vec2 b=vec2(abs(j-.08),abs(ry-.155)-.075); c*=1.-.5*smoothstep(.022,.012,length(b))*step(fwidth(u),.02); c=mix(c,vec3(.16,.09,.05),.30*smoothstep(.72,.95,vn(vec2(u*.9,y*2.)))*smoothstep(.35,.1,j)); } c*=1.-.45*smoothstep(.22,.0,y); c=mix(c,vec3(.022),.62*scuff); c=mix(c,uAcc*.62,smoothstep(${(H - 0.075).toFixed(3)},${(H - 0.065).toFixed(3)},y)*(.75+.25*step(.3,vn(vec2(u*1.7,1.))))); rough=.40; metal=.55; }
else if(kind==${CONCRETE}){ // Poured in moulds, rained on, and hit.
  c=vec3(.43,.425,.41)*vTone*(.70+.42*fb(vec2(u*.7,y*2.6)))*(.84+.32*gg.r); if(fine) c*=1.-.34*smoothstep(.52,.8,vn(vec2(u*2.7,y*.35)))*smoothstep(.0,.9,y); c*=1.-.5*smoothstep(.20,.0,y); c=mix(c,vec3(.03),.55*scuff); c=mix(c,uAcc*.62,smoothstep(${(H - 0.105).toFixed(3)},${(H - 0.095).toFixed(3)},y)*(.55+.45*step(.36,vn(vec2(u*2.1,y*9.))))); rough=.92; }
else if(kind==${TYRE}){ c=mix(uBelt[0],uBelt[1],vTone)*.62*(.75+.4*gg.r)*(.82+.3*vn(vec2(u*1.3,y*4.))); if(vT.y<8.){ float q=length(vT); c=mix(vec3(.012),c*.8,smoothstep(.52,.58,q)*smoothstep(1.02,.96,q)); } else { c*=.80+.20*step(.5,fract(y*46.)); c=mix(c,vec3(.03),.7*scuff); } rough=.88; }
else if(kind==${BOARD}){ c=vT.y<0.?vec3(.55,.56,.57):${lean ? "smeared(vT,u)" : "texture2D(uBoards,vT).rgb"}*.80*(.94+.12*gg.r); c*=1.-.25*smoothstep(.22,.12,y); c=mix(c,vec3(.03),.35*scuff*step(0.,vT.y)); rough=.42; }
else { c=mix(vec3(.030,.034,.022),vec3(.075,.08,.075),smoothstep(-.1,${(H * 0.8).toFixed(2)},y))*(.6+.8*vn(vec2(u*1.9,y*2.3)))*vTone; float pst=abs(fract(u/2.)-.5); c=mix(c,vec3(.17),smoothstep(.035,.02,pst)*step(y,${(H - 0.1).toFixed(2)})*step(.6,vTone)); rough=.95; }
diffuseColor.rgb=c;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=rough;").replace("#include <metalnessmap_fragment>", "float metalnessFactor=metal;")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${o.lit("vS.x", "6.0", 0.62)}`);
  };
  return m;
}
