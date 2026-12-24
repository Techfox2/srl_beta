/**
 * Paint for the moments in between: strokes of a dry brush, flat colours, torn ends, and light where it is hottest. The way from the room to the road (swarm.ts) and the arrival of a car (arrival.ts) are
 * both painted with it. Everything comes out of one small picture of bristles that is worked out when the game starts.
 */
import * as THREE from "three";
import { rng } from "../../sim/math.ts";

const W = 512, H = 128;
/** Every value turned into its place in the queue, 0..1. Whatever is above 0.7 then covers exactly three tenths of the picture. */
function even(a: Float32Array): Float32Array { const by = Array.from(a.keys()).sort((p, q) => a[p]! - a[q]!), out = new Float32Array(a.length); by.forEach((i, k) => { out[i] = k / (a.length - 1); }); return out; }
/** Soft noise that carries on over every edge. cx, cy: how many cells there are across and up. */
function cloth(cx: number, cy: number, seed: number): (x: number, y: number) => number {
  const r = rng(seed), g = Float32Array.from({ length: cx * cy }, r), s = (t: number): number => t * t * (3 - 2 * t); return (x, y) => { const u = (x / W) * cx, v = (y / H) * cy, i = Math.floor(u), j = Math.floor(v), a = s(u - i), b = s(v - j), at = (p: number, q: number): number => g[((q + cy) % cy) * cx + ((p + cx) % cx)]!; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };
}
let made: THREE.DataTexture | null = null;
/** Red: bristles, long along the stroke. Green: blots, a little longer than they are high. */
export function bristles(): THREE.DataTexture {
  if (made) return made; const long = [cloth(5, 64, 1), cloth(11, 128, 2), cloth(3, 22, 3)], blot = [cloth(14, 9, 4), cloth(34, 20, 5), cloth(80, 46, 6)], a = new Float32Array(W * H), b = new Float32Array(W * H), px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; a[i] = long[0]!(x, y) + long[1]!(x, y) * 0.55 + long[2]!(x, y) * 0.8; b[i] = blot[0]!(x, y) + blot[1]!(x, y) * 0.6 + blot[2]!(x, y) * 0.3; }
  const p = even(a), q = even(b); for (let i = 0; i < W * H; i++) { px[i * 4] = Math.round(p[i]! * 255); px[i * 4 + 1] = Math.round(q[i]! * 255); px[i * 4 + 3] = 255; }
  made = new THREE.DataTexture(px, W, H, THREE.RGBAFormat); made.wrapS = made.wrapT = THREE.RepeatWrapping; made.magFilter = THREE.LinearFilter; made.minFilter = THREE.LinearMipmapLinearFilter; made.generateMipmaps = true; made.anisotropy = 4; made.needsUpdate = true; return made;
}
/** The colours in the pots, as light. 0 pink, 1 blue, 2 cyan, 3 orange, 4 yellow, 5 violet, 6 red, 7 teal. */
export const POTS = /* glsl */ `vec3 pot(float k){ k=mod(floor(k+.5),8.); return k<.5?vec3(.90,.030,.40):k<1.5?vec3(.030,.090,.98):k<2.5?vec3(.020,.58,.90):k<3.5?vec3(1.,.17,.016):k<4.5?vec3(1.,.72,.030):k<5.5?vec3(.27,.045,.95):k<6.5?vec3(.98,.035,.07):vec3(.03,.62,.40); }`;
/** Which two colours run into each other on one stroke. */
export const PAIRS: readonly (readonly [number, number])[] = [[0, 1], [3, 6], [2, 1], [5, 0], [4, 7], [3, 0], [1, 5], [4, 3], [0, 5], [2, 7]];
/**
 * One stroke. uv.x: along it, in widths; uv.y: -1..1 across. `full` is 1 where the brush was wet and falls to 0 towards its ends, `dry` takes the paint away again. Gives back how much paint there is, and in `b` the
 * bristle it came from. `coat` is what the paint looks like there: flat colour, a darker and a lighter streak, and one torn step from the first pot into the second.
 */
export const BRUSH = /* glsl */ `uniform sampler2D tBrush;
float stroke(vec2 uv, float seed, float full, float dry, out vec3 b){ vec2 q=vec2(uv.x*.052+seed*7.31,uv.y*.098+seed*3.77); b.xy=texture2D(tBrush,q).rg; b.z=texture2D(tBrush,q*vec2(.41,1.9)+.31).r;
  float f=(1.-uv.y*uv.y)*1.5*full+(b.x-.5)*.90+(b.y-.5)*.50-dry*2.3-.40; b.z=b.z*.6+b.y*.4; float w=clamp(fwidth(f),.02,.4); return smoothstep(0.,w,f); }
vec3 coat(vec3 a, vec3 c, float along, vec3 b){ float s=(b.x-.5)*.85+(b.y-.5)*.35, w=clamp(fwidth(along+s)*1.2,.015,.3); vec3 p=mix(a,c,smoothstep(-w,w,along+s)); p*=mix(.50,1.,smoothstep(.14,.17,b.z)); return p+(p*.55+.07)*smoothstep(.84,.87,b.z); }`;
/** Light with four long arms and four short ones. q: -1..1, a: how it is turned. */
export const FLARE = /* glsl */ `float flare(vec2 q, float a){ vec2 p=mat2(cos(a),-sin(a),sin(a),cos(a))*q, d=vec2(p.x+p.y,p.x-p.y)*.7071; vec2 m=abs(p), n=abs(d); float r=length(q), out_=max(0.,1.-r); out_*=out_;
  return out_*(.030/(r*r+.012)*.55 + exp(-m.y*(30.+90.*m.x))*1.5 + exp(-m.x*(38.+130.*m.y))*1.1*smoothstep(.95,.1,m.y) + (exp(-n.y*(60.+160.*n.x))+exp(-n.x*(60.+160.*n.y)))*.42*smoothstep(.6,.05,r)); }`;
