/** Where the lap crosses itself or runs under a roof: the slab and pillars of a bridge, and a tunnel with its lamps. */
import * as THREE from "three";
import { lerp, mod } from "../../sim/math.ts";
import { at, locate, newLoc, type Track } from "../../sim/track.ts";
import type { Crossing } from "./near.ts";
import { Faces, grain, NOISE, std, type Stage } from "./shade.ts";

/** How far below the road the outside of a barrier reaches on a bridge. */
export const SLAB = 1.5;
export function buildBridges(t: Track, list: Crossing[], o: Stage): void {
  if (!list.length) return; const F = new Faces(), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, loc = newLoc();
  const spot = (i: number, d: number, y: number): [number, number, number] => { at(t, mod(i, t.n) * t.ds, d, P); return [P.x, P.y + y, P.z]; }, flat = (a: number[], b: number[], c: number[], d: number[]): void => { const e = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!], f = [d[0]! - a[0]!, d[1]! - a[1]!, d[2]! - a[2]!], n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!], l = 1 / (Math.hypot(n[0]!, n[1]!, n[2]!) || 1); for (const s of [1, -1]) { const v = [a, b, c, d].map((q) => F.corner(q[0]!, q[1]!, q[2]!, n[0]! * l * s, n[1]! * l * s, n[2]! * l * s)); if (s > 0) F.quad(v[0]!, v[1]!, v[2]!, v[3]!); else F.quad(v[3]!, v[2]!, v[1]!, v[0]!); } };
  for (const c of list) {
    const wide = (i: number): [number, number] => [-t.wallL[mod(i, t.n)]! - 0.5, t.wallR[mod(i, t.n)]! + 0.5], step = Math.max(1, Math.round(4 / t.ds));
    /* A banked road is no plate but a bowl. One plate from edge to edge would come up through the middle of it. */ const C = Array.from({ length: c.n + 1 }, (_, q) => t.bowl[mod(c.a + q, t.n)]).some((b) => b) ? 12 : 1;
    for (let q = -step; q < c.n + step; q += step) { const i = c.a + q, j = i + step, [l, r] = wide(i), [l2, r2] = wide(j); for (let e = 0; e < C; e++) flat(spot(i, lerp(l, r, e / C), -SLAB), spot(j, lerp(l2, r2, e / C), -SLAB), spot(j, lerp(l2, r2, (e + 1) / C), -SLAB), spot(i, lerp(l, r, (e + 1) / C), -SLAB)); }
    // Walls that hold the ground at both ends, and pillars beside the road below.
    for (const i of [c.a, c.a + c.n]) { const [l, r] = wide(i); for (let e = 0; e < C; e++) flat(spot(i, lerp(l, r, e / C), -SLAB), spot(i, lerp(l, r, (e + 1) / C), -SLAB), spot(i, lerp(l, r, (e + 1) / C), -9), spot(i, lerp(l, r, e / C), -9)); }
    let was = 9; for (let q = 0; q <= c.n; q++) {
      const i = c.a + q, [l, r] = wide(i); spot(i, 0, 0); loc.i = c.low; locate(t, P.x, P.z, loc); const out = Math.abs(loc.d) - (loc.d > 0 ? t.wallR : t.wallL)[loc.i]! - 1.6, now = out > 0 ? 1 : 0;
      if (was !== 9 && now !== was) for (const f of [0.12, 0.5, 0.88]) { const d = l + (r - l) * f, [x, y, z] = spot(i, d, -SLAB), w = 0.55; for (let e = 0; e < 4; e++) { const a = (e * Math.PI) / 2 + Math.PI / 4, b = a + Math.PI / 2; flat([x + Math.cos(a) * w, y, z + Math.sin(a) * w], [x + Math.cos(b) * w, y, z + Math.sin(b) * w], [x + Math.cos(b) * w, y - 12, z + Math.sin(b) * w], [x + Math.cos(a) * w, y - 12, z + Math.sin(a) * w]); } } was = now;
    }
  }
  o.add(F.done(), concrete("#7d7b76"), true, true);
}
function concrete(colour: string): THREE.MeshStandardMaterial {
  const m = std({ color: colour, roughness: 0.92, envMapIntensity: 0.5 }); m.onBeforeCompile = (s) => { s.uniforms.uGrain = { value: grain() }; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW,vG;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW=position; vG=normal;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vW,vG; uniform sampler2D uGrain;\n${NOISE}`).replace("#include <color_fragment>", "vec2 q=abs(vG.y)>.5?vW.xz:vec2(vW.x+vW.z,vW.y); diffuseColor.rgb*=(.62+.5*fb(q*vec2(.7,.25)))*(.8+.35*texture2D(uGrain,q*.3).r);"); };
  return m;
}

/** Metres round the lap where a roof begins and ends. */
export type Roofs = [number, number][];
/** 1 deep inside a tunnel, 0 outside, soft at both mouths. */
export function under(roofs: Roofs, s: number): number { let k = 0; for (const [a, b] of roofs) if (s > a - 6 && s < b + 6) k = Math.max(k, Math.min(1, Math.max(0, (s - a + 6) / 40), Math.max(0, (b + 6 - s) / 40))); return k; }
export const LAMP = 14;
/** Walls and ceiling. The side towards the water opens between pillars on the second half. */
export function buildTunnels(t: Track, roofs: Roofs, o: Stage, built: (x: number, z: number, room: number) => boolean): void {
  const H = 5.9; for (const [a, b] of roofs) {
    const F = new Faces({ aT: 3 }), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, n = Math.round((b - a) / 4), ds = (b - a) / n, L = (s: number): number => t.wallL[Math.floor(s / t.ds) % t.n]! + 0.15, R = (s: number): number => t.wallR[Math.floor(s / t.ds) % t.n]! + 0.15;
    const quad = (s: number, e: number, d0: [number, number], d1: [number, number], y0: number, y1: number, nn: (tx: number, tz: number) => [number, number, number], kind: number, flip: boolean): void => { const v: number[] = []; for (const [q, d, y, u] of [[s, d0[0], y0, 0], [e, d1[0], y0, 0], [e, d1[1], y1, 1], [s, d0[1], y1, 1]] as const) { at(t, q, d, P); const [x, w, z] = nn(P.tx, P.tz); v.push(F.corner(P.x, P.y + y, P.z, x, w, z, [q - a, u, kind])); } if (flip) F.quad(v[3]!, v[2]!, v[1]!, v[0]!); else F.quad(v[0]!, v[1]!, v[2]!, v[3]!); };
    for (let i = 0; i < n; i++) {
      const s = a + i * ds, e = s + ds; at(t, s + ds / 2, -L(s) - 9, P); const open = i > 6 && i < n - 3 && i % 3 !== 0 && !built(P.x, P.z, 8);
      quad(s, e, [R(s), R(s)], [R(e), R(e)], -0.5, H, (tx, tz) => [tz, 0, -tx], 0, false); quad(s, e, [-L(s), R(s)], [-L(e), R(e)], H, H, () => [0, -1, 0], 1, true); quad(s, e, [-L(s) - 2, R(s) + 2], [-L(e) - 2, R(e) + 2], H + 0.9, H + 0.9, () => [0, 1, 0], 2, false);
      quad(s, e, [-L(s), -L(s)], [-L(e), -L(e)], open ? 4.6 : -0.5, H, (tx, tz) => [-tz, 0, tx], 0, true); if (open) quad(s, e, [-L(s), -L(s)], [-L(e), -L(e)], -0.5, 1.15, (tx, tz) => [-tz, 0, tx], 0, true);
    }
    // The mouths: a heavy lintel at both ends.
    for (const [s, k] of [[a, -1], [b, 1]] as const) { const v = [[-L(s) - 4, H], [R(s) + 4, H], [R(s) + 4, H + 3.4], [-L(s) - 4, H + 3.4]].map(([d, y]) => { at(t, s, d!, P); return F.corner(P.x + P.tx * k * 0.05, P.y + y!, P.z + P.tz * k * 0.05, P.tx * k, 0, P.tz * k, [0, 0, 2]); }); if (k < 0) F.quad(v[1]!, v[0]!, v[3]!, v[2]!); else F.quad(v[0]!, v[1]!, v[2]!, v[3]!); }
    const m = std({ roughness: 0.8, envMapIntensity: 0.25, side: THREE.DoubleSide });
    m.onBeforeCompile = (q) => {
      q.uniforms.uGrain = { value: grain() }; q.vertexShader = q.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aT; varying vec3 vT,vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvT=aT; vW=position;");
      q.fragmentShader = q.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vT,vW; uniform sampler2D uGrain;\n${NOISE}`).replace("#include <color_fragment>", /* glsl */ `float lamp=exp(-pow(abs(fract(vT.x/${LAMP.toFixed(1)})-.5)*${LAMP.toFixed(1)}*.2,2.)); vec3 c=vec3(.34,.33,.31)*(.55+.6*fb(vec2(vT.x*.35,vW.y*.8+vT.y*4.))); bool roof_=vT.z>.5&&vT.z<1.5, wall_=vT.z<.5;
if(wall_){ c=mix(c,vec3(.50,.49,.46)*(.75+.3*fb(vec2(vT.x*.9,vW.y*2.))),step(vT.y,.98)*.55); c*=1.-.3*step(.96,fract(vT.x/8.)); } diffuseColor.rgb=c;`)
        .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
if(roof_){ float x=abs(fract(vT.y*2.)-.5), l=abs(fract(vT.x/${LAMP.toFixed(1)})-.5)*${LAMP.toFixed(1)}; float on=step(x,.035)*step(l,2.6); totalEmissiveRadiance+=vec3(1.,.80,.52)*on*7.+c*vec3(1.,.8,.55)*(.12+.35*lamp*exp(-x*6.)); }
else if(wall_) totalEmissiveRadiance+=c*vec3(1.,.80,.54)*(.16+.75*lamp*smoothstep(-.2,.9,vT.y));`);
    };
    o.add(F.done(), m, true, true);
  }
}
