/** The land round a circuit: made-up hills for the league's own circuits, surveyed ground with its waters for the real ones. */
import * as THREE from "three";
import { clamp, lerp, smooth } from "../../sim/math.ts";
import { at, locate, newLoc, type Track } from "../../sim/track.ts";
import type { Mood } from "./env.ts";
import { crossings, nearestTo, onBridge, type Crossing, type Nearest } from "./near.ts";
import { built, coverAt, FIELD, GRASS, heightAt, PAVED, ROCK, SAND, TOWN, WATER, WOOD, type Grid, type Look, type Place } from "./real.ts";
import { lean } from "../path.ts";
import { DULL, Faces, grain, NOISE, type Stage, std } from "./shade.ts";
import { PATCH, TILE_GLSL, TILES } from "./tiles.ts";
import { farFog, LAND, landUniforms, madeLook, madeUp } from "./distance.ts";

export interface Ground {
  /** Height of the land at a point, and how many metres it is behind the barrier. */ land(x: number, z: number): { y: number; far: number };
  nearest: Nearest; crossings: Crossing[]; /** The coarse country round about, and the square in it that is covered by better ground. A place nobody could build has neither. */ far?: Grid; inner?: THREE.Vector4;
  /** Is a building within `room` metres? */ built(x: number, z: number, room: number): boolean;
  /** Is a building or water within `room` metres? */ taken(x: number, z: number, room: number): boolean;
  /** Rounded noise, the same at the same spot. */ noise(x: number, z: number): number;
  /** Height of the ground as it is drawn, for things that stand on it. */ drawn(x: number, z: number): number; /** What it is made of, for more land on top. Needs `aF`, metres behind the barrier. */ material: THREE.Material;
  /** Where the land had to make way for a piece of road further down: how far below the edge of the road it lies behind the barrier there, over the next four metres. 0 everywhere else. */ foot?(i: number, side: 1 | -1): number;
}
/** Is a building or water of a real place within `room` metres? */
export function occupied(p: Place | null, block = p ? built(p) : () => false): (x: number, z: number, room: number) => boolean { return (x, z, room) => { if (!p) return false; if (block(x, z, room)) return true; for (const [a, b] of [[0, 0], [room, 0], [-room, 0], [0, room], [0, -room]] as const) if (coverAt(p, x + a, z + b) >= WATER) return true; return false; }; }
export interface GroundOptions extends Stage { mood: Mood; detail: number; /** No lines of light: the land goes on. */ real: boolean; accent: string; accent2: string; rnd: () => number; /** Forms the made-up land by hand: see Lonely in world.ts. */ shape?: ((x: number, z: number, y: number, s: number, d: number, road: number) => number) | undefined }
const PAD = 620;

/** Height of the coarse country, exactly on the faces that are drawn. */
function onFaces(g: Grid, x: number, z: number): number {
  const u = clamp((x - g.x0) / g.cell, 0, g.nx - 1.001), v = clamp((z - g.z0) / g.cell, 0, g.nz - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * g.nx + i, h = g.h;
  return a + b <= 1 ? h[k]! + (h[k + 1]! - h[k]!) * a + (h[k + g.nx]! - h[k]!) * b : h[k + g.nx + 1]! + (h[k + g.nx]! - h[k + g.nx + 1]!) * (1 - a) + (h[k + 1]! - h[k + g.nx + 1]!) * (1 - b);
}

export function buildGround(t: Track, p: Place | null, look: Look, o: GroundOptions): Ground {
  if (!p) look = madeLook(t.spec.theme.setting, look); const { mood, add, keep, rnd, uTime } = o, B = t.bounds, setting = t.spec.theme.setting, seed = rnd() * 90, loc = newLoc(), G = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, street = t.spec.kind === "street";
  const noise = (x: number, z: number): number => { const f = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + seed) * 43758.5453; return q - Math.floor(q); }; const ix = Math.floor(x), iz = Math.floor(z), u = smooth(0, 1, x - ix), v = smooth(0, 1, z - iz); return lerp(lerp(f(ix, iz), f(ix + 1, iz), u), lerp(f(ix, iz + 1), f(ix + 1, iz + 1), u), v); };
  const hill = (x: number, z: number): number => { const s = setting === "forest" ? 52 : setting === "desert" ? 40 : setting === "coast" ? 22 : 12; return (noise(x / 260, z / 260) * 0.7 + noise(x / 110, z / 110) * 0.22 + noise(x / 45, z / 45) * 0.08 - 0.35) * s; };
  const cross = crossings(t), nearest = nearestTo(t, PAD + 60, cross.length ? (i) => onBridge(t, cross, i) : undefined);
  /** Where a simulation runs out of world there is nothing. Everywhere else the land goes on. */ const endless = !p && setting !== "void", wide = p?.far ?? madeUp(t, setting, 5000, seed);
  const block = p ? built(p) : () => false, cc = p?.cover.cell ?? 16;
  const taken = occupied(p, block);
  const lie = (x: number, z: number): { y: number; far: number } => {
    const [i, dist] = nearest(x, z); loc.i = i; locate(t, x, z, loc);
    const d = loc.d, R = t.wallR[loc.i]!, L = t.wallL[loc.i]!, w = d > 0 ? R : L, over = Math.abs(d) < dist * 0.7 ? dist - w : Math.abs(d) - w;
    // A scratch point of its own: callers are still holding theirs.
    at(t, loc.s, d > 0 ? R : -L, G); const edge = G.y; at(t, loc.s, -L, G); const lowL = G.y; at(t, loc.s, R, G); const low = Math.min(lowL, G.y, t.py[loc.i]!), base = !p ? (over < 5 ? low - 1.3 : edge - 0.45) : over < (street ? 1 : 2.5) ? low - 0.9 : edge - 0.25;
    if (!p) { let wild = hill(x, z) + lerp(edge, (B.minY + B.maxY) / 2, smooth(60, 380, over)); if (setting === "coast") wild -= smooth(120, 330, x - B.maxX + 60) * 46; if (endless) { const far = Math.max(B.minX - x, x - B.maxX, B.minZ - z, z - B.maxZ); if (far > PAD - 300) wild = lerp(wild, onFaces(wide, x, z), smooth(PAD - 300, PAD - 40, far)); } const y = lerp(base, wild, smooth(8, 150, over)); return { y: o.shape && over > 1.5 ? o.shape(x, z, y, loc.s, d, t.py[loc.i]!) : y, far: over }; }
    const out = Math.max(B.minX - x, x - B.maxX, B.minZ - z, z - B.maxZ), c = coverAt(p, x, z); let wild = heightAt(p.near, x, z); if (c === WOOD) wild += 7 * smooth(130, 220, over);
    if (out > PAD - 240) wild = lerp(wild, onFaces(wide, x, z), smooth(PAD - 240, PAD - 40, out));
    let y = lerp(base, wild, smooth(street ? 3 : 6, street ? 34 : 75, over));
    if (c >= WATER && over > 2) y = Math.min(y, p.water[c - WATER]! - 2.6); else if (over > 2) for (const [a, b] of [[cc, 0], [-cc, 0], [0, cc], [0, -cc]] as const) { const q = coverAt(p, x + a, z + b); if (q >= WATER) y = Math.max(y, p.water[q - WATER]! + 0.5); }
    return { y, far: over };
  };

  // --- The ground itself. Far from the road of a real circuit the squares are four times as big. -----
  const cell = p ? (street ? 9 : 13) : o.detail > 0.6 ? 13 : 20, K = 4, Q = 8, side = cell * Q, x0 = B.minX - PAD, z0 = B.minZ - PAD, cx = Math.ceil((B.maxX - B.minX + PAD * 2) / side), cz = Math.ceil((B.maxZ - B.minZ + PAD * 2) / side), W = cx * Q + 1, H = cz * Q + 1, rect = new THREE.Vector4(x0, z0, x0 + cx * side, z0 + cz * side);
  const fine = new Uint8Array(cx * cz); for (let j = 0; j < cz; j++) for (let i = 0; i < cx; i++) fine[j * cx + i] = !p || nearest(x0 + (i + 0.5) * side, z0 + (j + 0.5) * side)[1] < 130 + side * 0.71 ? 1 : 0;
  const isFine = (i: number, j: number): boolean => i < 0 || j < 0 || i >= cx || j >= cz || fine[j * cx + i] === 1;
  const hs = new Float32Array(W * H).fill(NaN), fs = new Float32Array(W * H), raw = (i: number, j: number): number => { i = clamp(i, 0, W - 1); j = clamp(j, 0, H - 1); const k = j * W + i; if (Number.isNaN(hs[k]!)) { const h = lie(x0 + i * cell, z0 + j * cell); hs[k] = h.y; fs[k] = h.far; } return hs[k]!; };
  /* One square is up to thirteen metres wide. Where the road runs along a slope above another piece of the lap, that is enough to carry the hill across the road below. So wherever a face comes up between the barriers, its corners go down until all of it lies under the tarmac. */
  const cut = new Set<number>(), UNDER = 0.35; for (let again = true, turn = 0; again && turn < 20; turn++) { again = false; for (let i = 0; i < t.n; i++) {
    const a = -t.wallL[i]! - 0.4, b = t.wallR[i]! + 0.4, n = Math.ceil((b - a) / 1.5); for (let q = 0; q <= n; q++) {
      at(t, i * t.ds, lerp(a, b, q / n), G); const u = (G.x - x0) / cell, v = (G.z - z0) / cell, e = Math.floor(u), f = Math.floor(v), over = G.y - UNDER; if (turn && !cut.has(f * W + e)) continue; const p_ = u - e, q_ = v - f, up = p_ + q_ <= 1, C = up ? [[e, f, 1 - p_ - q_], [e + 1, f, p_], [e, f + 1, q_]] as const : [[e + 1, f + 1, p_ + q_ - 1], [e, f + 1, 1 - p_], [e + 1, f, 1 - q_]] as const;
      let much = -over, w2 = 0; for (const [x, z, w] of C) { const h = raw(x, z); much += h * w; if (h > over) w2 += w * w; } if (much <= (turn ? 1e-3 : 0.2) || !w2) continue;
      again = true; for (const [x, z, w] of C) { const k = z * W + x; if (hs[k]! <= over) continue; hs[k] = hs[k]! - (much * w) / w2; for (const s of [0, 1, W, W + 1]) cut.add(k - s); }
    }
  } }
  /** On the border to bigger squares the small ones follow their edges, so no gap opens. */
  const snap = (i: number, j: number): number => {
    if (i % Q === 0 && j % K && (!isFine(i / Q - 1, Math.floor(j / Q)) || !isFine(i / Q, Math.floor(j / Q)))) { const a = j - (j % K); return lerp(raw(i, a), raw(i, a + K), (j - a) / K); }
    if (j % Q === 0 && i % K && (!isFine(Math.floor(i / Q), j / Q - 1) || !isFine(Math.floor(i / Q), j / Q))) { const a = i - (i % K); return lerp(raw(a, j), raw(a + K, j), (i - a) / K); }
    return raw(i, j);
  };
  const coarse = (i: number, j: number): boolean => { const a = Math.floor(i / Q), b = Math.floor(j / Q); return !isFine(a, b) || (i % Q === 0 && !isFine(a - 1, b)) || (j % Q === 0 && !isFine(a, b - 1)) || (i % Q === 0 && j % Q === 0 && !isFine(a - 1, b - 1)); };
  const m = p ? realGround(p, look, rect, o) : madeGround(setting, o), T = 6;
  for (let tj = 0; tj < cz; tj += T) for (let ti = 0; ti < cx; ti += T) {
    const F = new Faces({ aF: 1 });
    for (let j = tj; j < Math.min(cz, tj + T); j++) for (let i = ti; i < Math.min(cx, ti + T); i++) {
      const s = isFine(i, j) ? 1 : K, n = Q / s, first = F.count;
      for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) { const u = i * Q + a * s, v = j * Q + b * s, y = snap(u, v), e = coarse(u, v) ? K : 1, dx = (raw(u - e, v) - raw(u + e, v)) / (2 * e * cell), dz = (raw(u, v - e) - raw(u, v + e)) / (2 * e * cell), l = 1 / Math.hypot(dx, 1, dz); raw(u, v); F.corner(x0 + u * cell, y, z0 + v * cell, dx * l, l, dz * l, fs[v * W + u]!); }
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = first + b * (n + 1) + a; F.tri(k, k + n + 1, k + 1); F.tri(k + 1, k + n + 1, k + n + 2); }
    }
    if (F.count) add(F.done(), m, false, true);
  }
  if (!p) { if (setting === "coast") { const s = add(new THREE.PlaneGeometry(80000, 80000, 40, 40).rotateX(-Math.PI / 2), waterMaterial("#06141c", uTime, mood), false, false); s.position.set(0, B.minY - 20, 0); s.frustumCulled = false; } if (endless) country(wide, -1e9, setting, look, rect, o); }
  else { country(p.far, p.sea >= 0 ? p.water[p.sea]! : -1e9, setting, look, rect, o); waters(p, look, rect, o, (x, z) => { const [i, d] = nearest(x, z); return d - Math.max(t.wallL[i]!, t.wallR[i]!); }); }
  const drawn = (x: number, z: number): number => {
    const u = clamp((x - x0) / cell, 0, W - 1.001), v = clamp((z - z0) / cell, 0, H - 1.001), s = isFine(Math.floor(u / Q), Math.floor(v / Q)) ? 1 : K, i = Math.floor(u / s) * s, j = Math.floor(v / s) * s, a = (u - i) / s, b = (v - j) / s, h = (e: number, f: number): number => snap(i + e * s, j + f * s);
    return a + b <= 1 ? h(0, 0) + (h(1, 0) - h(0, 0)) * a + (h(0, 1) - h(0, 0)) * b : h(1, 1) + (h(0, 1) - h(1, 1)) * (1 - a) + (h(1, 0) - h(1, 1)) * (1 - b);
  };
  const made = (x: number, z: number): boolean => cut.has(Math.floor((z - z0) / cell) * W + Math.floor((x - x0) / cell)), land = (x: number, z: number): { y: number; far: number } => { const g = lie(x, z); if (made(x, z)) g.y = Math.min(g.y, drawn(x, z)); return g; };
  const foot = (i: number, side: 1 | -1): number => { let h = 0; if (cut.size) for (const s of [0, 2, 4]) for (const o of [0.2, 0.9]) { const q = (i + Math.round(s / t.ds)) % t.n; at(t, q * t.ds, side * ((side > 0 ? t.wallR : t.wallL)[q]! + o), G); if (made(G.x, G.z)) h = Math.max(h, G.y - drawn(G.x, G.z) + 0.3); } return h; };
  void keep; return { land, foot, nearest, far: wide, inner: rect, crossings: cross, built: block, taken, noise, drawn, material: m };
}

/** What changes slowly over the land doesn't need working out for every dot: a phone does it at the corners of the squares. */
/** Metres from which on the land has no blades of its own any more. */ const FAR = lean ? "55." : "90.";
const SLOW = lean ? " varying float vSlow; uniform highp sampler2D uLayers;" : "", slowly = (k: number): string => (lean ? ` vSlow=textureLod(uLayers,position.xz*${(k / 64).toFixed(7)},0.).r;` : "");
/** Further away than the photo of the grass reaches there are tufts, tracks, damp hollows and dry humps: something for the eye at every distance, or the land looks like baize. */
const MEADOW = /* glsl */ `vec3 meadow(vec2 p,float d){ float k=smoothstep(14.,70.,d); if(k<=0.) return vec3(1.); ${lean ? "vec2 l_=texture2D(uLayers,p*.019).rg; float a=l_.r, b=l_.g, c=b;" : "float l_=log2(max(1.,d*.028)), a=fq(p*1.35,l_), b=fq(p.yx*.27+9.,max(0.,l_-2.)), c=b;"} float t=.66+.68*smoothstep(.25,.78,a)*mix(1.,.72+.56*b,.8); vec3 dry=mix(vec3(.88,1.02,.86),vec3(1.34,1.10,.72),smoothstep(.46,.72,b*.6+c*.4)); return mix(vec3(1.),t*dry,k*.85); }`;
/** The ground of the league: grass that turns into lines of light where the simulation runs out of world. */
function madeGround(setting: string, o: GroundOptions): THREE.Material {
  const col = ({ forest: ["#344c1d", "#61742f"], desert: ["#8a5a38", "#b98a5c"], coast: ["#506530", "#978d5e"], city: ["#2a2c30", "#3b3d42"], plain: ["#3b5421", "#7a8438"], void: ["#101218", "#181b24"] } as Record<string, [string, string]>)[setting]!, m = std({ roughness: 0.95, envMapIntensity: 0.4 }), covers: [string, number] = setting === "desert" ? ["uStoneT", PATCH.stones] : setting === "city" || setting === "void" ? ["uTarT", PATCH.tar] : ["uGrassT", PATCH.grass];
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: o.uTime, uC1: { value: new THREE.Color(col[0]) }, uC2: { value: new THREE.Color(col[1]) }, uAcc: { value: new THREE.Color(o.accent) }, uAcc2: { value: new THREE.Color(o.accent2) }, uGrain: { value: grain() }, uEdge: { value: o.real || setting !== "void" ? 1e6 : 20 } }, TILES);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute float aF; varying float vF; varying vec3 vW;${SLOW}`).replace("#include <begin_vertex>", `#include <begin_vertex>\nvF=aF; vW=position;${slowly(0.02)}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vF; varying vec3 vW; uniform vec3 uC1,uC2,uAcc,uAcc2; uniform float uTime,uEdge; uniform sampler2D uGrain;${lean ? " varying float vSlow;" : ""}\n${NOISE}\n${TILE_GLSL}\n${MEADOW}`)
      .replace("#include <color_fragment>", /* glsl */ `vec2 gX=dFdx(vW.xz), gY=dFdy(vW.xz); float n1=${lean ? "vSlow" : "fq(vW.xz*.02,0.)"}, n2=${lean ? "fb(vW.xz*.31)" : "fq(vW.xz*.31,finely(gX,gY)-1.7)"}; float far_=length(vViewPosition); vec4 pt=vec4(1.); if(far_<${FAR}) pt=near_(${lean ? "patchOf" : "patchTwice"}(${covers[0]},vW.xz,gX,gY,${covers[1].toFixed(2)}${lean ? "" : ",n2"}),far_,${FAR}); diffuseColor.rgb=mix(uC1,uC2,smoothstep(.3,.7,n1))*(.62+.62*n2)*pt.rgb*meadow(vW.xz,far_);
float edgeN=vF+(n1-.5)*170.; float holo=smoothstep(uEdge,uEdge+130.,edgeN); diffuseColor.rgb*=1.-holo;`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${setting === "city" || setting === "void" ? "" : DULL("1.")}`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
${lean ? "if(holo>0.)" : ""}{ vec2 q=vW.xz/26.; vec2 w=fwidth(q); vec2 l=smoothstep(w*1.6,w*.3,abs(fract(q-.5)-.5))*clamp(.35/ (w*8.),0.,1.); float ct=vW.y/5.; float cw=fwidth(ct); float cl=smoothstep(cw*1.6,cw*.3,abs(fract(ct-.5)-.5))*clamp(.4/(cw*6.),0.,1.);
  vec3 hc=mix(uAcc,uAcc2,fb(vW.xz*.004+uTime*.01)); float pulse=.6+.9*smoothstep(.96,1.,sin(length(vW.xz)*.012-uTime*.7)); float fade=smoothstep(uEdge+520.,uEdge+90.,vF);
  totalEmissiveRadiance+=hc*(max(l.x,l.y)*.35+cl*.6)*holo*fade*pulse*.55; float seam=smoothstep(26.,0.,abs(edgeN-uEdge-40.)); totalEmissiveRadiance+=hc*seam*.05*holo; }`);
  };
  return m;
}

/** Ground coloured by the map: a small picture of the place, its edges roughened so that no square shows. */
function realGround(p: Place, look: Look, rect: THREE.Vector4, o: GroundOptions): THREE.Material {
  const c = p.cover, px = new Uint8Array(c.nx * c.nz * 4), col = new THREE.Color(), of = (k: number): [string, number] => (k === WOOD ? [look.wood, 0.1] : k === TOWN ? [look.town, 0.8] : k === SAND ? [look.sand, 0.35] : k === FIELD ? [look.field, 0] : k === PAVED ? [look.paved, 1] : k === ROCK ? [look.rock, 0.5] : k >= WATER ? [look.rock, 0.8] : [look.grass, 0]);
  /* The map calls everything round a circuit built-up land. Out in the country that is mostly lawn, with car parks in between. */
  const rural = look.sprawl < 0.7, at_ = (x: number, z: number): number => { const h = Math.imul(Math.imul(x, 374761393) ^ Math.imul(z, 668265263), 1274126177); return ((h ^ (h >>> 15)) >>> 8 & 1023) / 1023; }, lots = (i: number): boolean => { const U = 42 / c.cell, x = (i % c.nx) / U, z = Math.floor(i / c.nx) / U, a = Math.floor(x), b = Math.floor(z), u = x - a, v = z - b; return lerp(lerp(at_(a, b), at_(a + 1, b), u), lerp(at_(a, b + 1), at_(a + 1, b + 1), u), v) > 0.74 - 0.3 * look.sprawl; };
  for (let i = 0; i < c.data.length; i++) { const [q, hard] = of(rural && c.data[i] === TOWN && !lots(i) ? GRASS : c.data[i]!); col.set(q); const v = 0.92 + 0.16 * (((i * 2654435761) >>> 16) & 255) / 255; col.convertLinearToSRGB(); px[i * 4] = clamp(col.r * v, 0, 1) * 255; px[i * 4 + 1] = clamp(col.g * v, 0, 1) * 255; px[i * 4 + 2] = clamp(col.b * v, 0, 1) * 255; px[i * 4 + 3] = hard * 255; }
  const tex = o.keep(new THREE.DataTexture(px, c.nx, c.nz)); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  const m = std({ roughness: 0.95, envMapIntensity: 0.4 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uCover: { value: tex }, uAt: { value: new THREE.Vector4(p.near.x0, p.near.z0, 1 / (c.nx * c.cell), 1 / (c.nz * c.cell)) }, uJog: { value: c.cell * 1.5 }, uGrain: { value: grain() }, uWet: { value: o.mood.wet ? 1 : 0 }, uNight: { value: o.mood.lights }, uTurf: { value: new THREE.Color(look.grass) } }, TILES);
    // Banks are laid with turf, whatever the map says is below them.
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute float aF,aG; varying float vF,vG; varying vec3 vW;${SLOW}`).replace("#include <begin_vertex>", `#include <begin_vertex>\nvF=aF; vG=aG; vW=position;${slowly(0.013)}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vF,vG; varying vec3 vW; uniform vec3 uTurf; uniform vec4 uAt; uniform float uJog,uWet,uNight; uniform sampler2D uGrain,uCover;${lean ? " varying float vSlow;" : ""}\n${NOISE}\n${TILE_GLSL}\n${MEADOW}`)
      .replace("#include <color_fragment>", /* glsl */ `vec4 cc=mix(texture2D(uCover,(vW.xz+(texture2D(uLayers,vW.xz*.0021).rg-.5)*uJog*1.5-uAt.xy)*uAt.zw),vec4(uTurf,0.),vG);
vec2 gX=dFdx(vW.xz), gY=dFdy(vW.xz); float n1=${lean ? "vSlow" : "fq(vW.xz*.013,0.)"}, n2=${lean ? "fb(vW.xz*.31)" : "fq(vW.xz*.31,finely(gX,gY)-1.7)"}, g1=texture2D(uGrain,vW.xz*.13).r; vec3 soft_=vec3(0.), hard_=vec3(0.); float far_=length(vViewPosition); vec4 pt=vec4(1.); if(cc.a<1.&&far_<${FAR}) pt=near_(${lean ? `patchOf(uGrassT,vW.xz,gX,gY,${PATCH.grass.toFixed(2)})` : `patchTwice(uGrassT,vW.xz,gX,gY,${PATCH.grass.toFixed(2)},n2)`},far_,${FAR}); if(cc.a<1.) soft_=cc.rgb*mix(vec3(.80,.94,.78),vec3(1.32,1.12,.80),smoothstep(.3,.72,n1))*(.66+.62*n2)*pt.rgb*meadow(vW.xz,far_); if(cc.a>0.){ pt=vec4(1.); if(far_<34.) pt=near_(patchOf(uTarT,vW.xz,gX,gY,${PATCH.tar.toFixed(2)}),far_,34.); hard_=cc.rgb*(.80+.34*n2)*pt.rgb; }
diffuseColor.rgb=mix(soft_,hard_,cc.a);${"\n"}// Lanes for the marshals run behind the barrier.
float lane=smoothstep(2.7,1.9,abs(vF-7.5)); if(lane>0.) lane*=smoothstep(.44,.52,vn(vW.xz*.006)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.075,.08)*(.7+.6*g1),lane*.85*step(cc.a,.6)); diffuseColor.rgb*=1.-.35*uWet;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.96,.82,cc.a)-uWet*.35*cc.a;")
      // The floodlights stand at the road. Further off there are only street lamps.
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${DULL("1.-cc.a")}\n` + "reflectedLight.directDiffuse*=mix(1.,.05+.95*exp(-max(0.,vF)/38.),uNight); if(uNight*cc.a>0.&&vF>8.){ vec2 q=vW.xz/27.+vn(vW.zx*.02)*1.4; float lamp=exp(-dot(fract(q)-.5,fract(q)-.5)*16.)*step(.35,h21(floor(q))); reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.66,.36)*lamp*cc.a*uNight*1.5*smoothstep(8.,40.,vF); }");
  };
  void rect; return m;
}

/** Hills and plains up to the horizon. */
function country(g: Grid, sea: number, setting: string, look: Look, r: THREE.Vector4, o: GroundOptions): void {
  const F = new Faces(); let lo = Infinity, hi = -Infinity; for (const h of g.h) if (h > sea - 5) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const h = (i: number, j: number): number => g.h[clamp(j, 0, g.nz - 1) * g.nx + clamp(i, 0, g.nx - 1)]!;
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) { const a = (h(i - 1, j) - h(i + 1, j)) / (2 * g.cell), b = (h(i, j - 1) - h(i, j + 1)) / (2 * g.cell), l = 1 / Math.hypot(a, 1, b); F.corner(g.x0 + i * g.cell, h(i, j), g.z0 + j * g.cell, a * l, l, b * l); }
  for (let j = 0; j + 1 < g.nz; j++) for (let i = 0; i + 1 < g.nx; i++) { const x = g.x0 + i * g.cell, z = g.z0 + j * g.cell; if (x > r.x && z > r.y && x + g.cell < r.z && z + g.cell < r.w) continue; const k = j * g.nx + i; F.tri(k, k + g.nx, k + 1); F.tri(k + 1, k + g.nx, k + g.nx + 1); }
  const m = std({ roughness: 1, envMapIntensity: 0.4 }), C = (v: string) => ({ value: new THREE.Color(v) });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, landUniforms(look, setting, lo, hi), { uTown: C(look.walls[0]!), uRoof: C(look.roofs[0]!), uR: { value: r }, uSprawl: { value: look.sprawl }, uNight: { value: o.mood.lights } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW,vG;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW=position; vG=normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vW,vG; uniform vec3 uTown,uRoof; uniform vec4 uR; uniform float uSprawl,uNight;\n${NOISE}\n${LAND}`)
      .replace("#include <color_fragment>", /* glsl */ `if(vW.x>uR.x+1.&&vW.x<uR.z-1.&&vW.z>uR.y+1.&&vW.z<uR.w-1.) discard;
float n1=fb(vW.xz*.0021), up=clamp((vW.y-uHigh.x)/uHigh.y,0.,1.), st=normalize(vG).y; vec3 c=landAt(vW.xz,up,st);
// Towns on the slopes: a speck for each house.
float zone=smoothstep(1.02-uSprawl,1.25-uSprawl*.9,n1*1.15+(1.-up)*.25)*smoothstep(.6,.86,st); vec2 q=vW.xz/19., id=floor(q), w=fwidth(q); float fade=1.-smoothstep(.35,1.1,max(w.x,w.y)); float hs=h21(id), on=step(hs,.5)*step(max(abs(fract(q.x)-.5),abs(fract(q.y)-.5)),.36); vec3 hc=mix(uTown*.9,uRoof,step(.62,h21(id+9.))); c=mix(c,mix(mix(c,uTown*.62,.34),hc*(.6+.7*h21(id+4.)),on*fade),zone*.8);
diffuseColor.rgb=c;`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{ vec2 q2=vW.xz/31., i2=floor(q2); vec2 w2=fwidth(q2); float f2=1.-smoothstep(.5,1.6,max(w2.x,w2.y)); float s2=step(.6,h21(i2+3.))*smoothstep(.2,.05,length(fract(q2)-.5)); totalEmissiveRadiance+=mix(vec3(1.,.62,.3),vec3(.8,.9,1.),step(.8,h21(i2)))*zone*uNight*mix(.035,s2*.8,f2); }")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${DULL("1.")}\nreflectedLight.directDiffuse*=1.-.93*uNight;`); farFog(s, o.mood);
  };
  o.add(F.done(), m, false, false).frustumCulled = false;
}

/** `near` keeps the water out of a tube: a picture of the metres to its middle, where that picture lies, and how wide it is. */
export interface Dry { tex: THREE.Texture; at: THREE.Vector4; r: number }
export function waterMaterial(colour: string, uTime: { value: number }, mood: Mood, hole?: THREE.Vector4, dry?: Dry): THREE.Material {
  const m = std({ color: colour, roughness: 0.1, metalness: 0.1, envMapIntensity: 1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime, uHole: { value: hole ?? new THREE.Vector4() }, uNight: { value: mood.lights }, uDry: { value: dry?.tex ?? null }, uDryAt: { value: dry?.at ?? new THREE.Vector4() } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vW; uniform float uTime,uNight; uniform vec4 uHole,uDryAt; uniform sampler2D uDry;\n${NOISE}\nfloat wv(vec2 q){ return fb(q*.11+uTime*vec2(.09,.05))+.5*fb(q*.37-uTime*vec2(.05,.13)); }`)
      .replace("#include <color_fragment>", `${dry ? `if(texture2D(uDry,(vW.xz-uDryAt.xy)*uDryAt.zw).r*40.<${dry.r.toFixed(1)}) discard;\n` : ""}${hole ? "if(vW.x>uHole.x&&vW.x<uHole.z&&vW.z>uHole.y&&vW.z<uHole.w) discard;\n" : ""}diffuseColor.rgb*=.8+.5*fb(vW.xz*.012+uTime*.01);`)
      .replace("#include <normal_fragment_maps>", "{ float far_=smoothstep(900.,60.,length(vViewPosition)); vec2 q=vW.xz; float a=wv(q), b=wv(q+vec2(.6,0.)), c=wv(q+vec2(0.,.6)); normal=normalize(normal+(viewMatrix*vec4(a-b,0.,a-c,0.)).xyz*(.25+.75*far_)*1.15); }");
  };
  return m;
}
/** Harbours, lakes, rivers at their own level, and the sea out to the horizon. */
function waters(p: Place, look: Look, r: THREE.Vector4, o: GroundOptions, clear: (x: number, z: number) => number): void {
  if (!p.water.length) return; const c = p.cover, body = (i: number, j: number): number => { const v = i < 0 || j < 0 || i >= c.nx || j >= c.nz ? 0 : c.data[j * c.nx + i]!; return v >= WATER ? v - WATER : -1; }, reach = c.cell > 10 ? 1 : 2, F = new Faces();
  const wet = (i: number, j: number): number => { const own = body(i, j); if (own >= 0) return own; for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) { const q = body(i + a, j + b); if (q >= 0) return clear(p.near.x0 + (i + 0.5) * c.cell, p.near.z0 + (j + 0.5) * c.cell) > 5 ? q : -1; } return -1; };
  for (let j = 0; j < c.nz; j++) { let from = 0, cur = -1; const z = p.near.z0 + j * c.cell; for (let i = 0; i <= c.nx; i++) { const v = i === c.nx ? -1 : wet(i, j); if (v === cur) continue; if (cur >= 0) { const y = p.water[cur]!, a = p.near.x0 + from * c.cell, b = p.near.x0 + i * c.cell, k = F.corner(a, y, z, 0, 1, 0); F.corner(a, y, z + c.cell, 0, 1, 0); F.corner(b, y, z + c.cell, 0, 1, 0); F.corner(b, y, z, 0, 1, 0); F.quad(k, k + 1, k + 2, k + 3); } cur = v; from = i; } }
  if (F.count) o.add(F.done(), waterMaterial(look.water, o.uTime, o.mood), false, true);
  // In squares, not in one piece: with two triangles of 80 km the depth is so coarse that the sea came out in front of the road.
  if (p.sea >= 0) { const s = o.add(new THREE.PlaneGeometry(80000, 80000, 40, 40).rotateX(-Math.PI / 2).translate((r.x + r.z) / 2, p.water[p.sea]!, (r.y + r.w) / 2), waterMaterial(look.water, o.uTime, o.mood, new THREE.Vector4(p.near.x0, p.near.z0, p.near.x0 + c.nx * c.cell, p.near.z0 + c.nz * c.cell)), false, false); s.frustumCulled = false; }
}
