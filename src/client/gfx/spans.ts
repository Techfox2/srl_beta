/** What carries the road where there is no ground: decks with cables, arches, piers or hoops, tubes of glass under water, a cave through the ice and the way through a house. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp, lerp, mod } from "../../sim/math.ts";
import { at, type Track } from "../../sim/track.ts";
import { lean } from "../path.ts";
import type { Mood } from "./env.ts";
import { glassMaterial, houseMaterial, type BeyondOptions } from "./beyond.ts";
import type { Terrain } from "./realm.ts";
import { Faces, NOISE, std, type Stage } from "./shade.ts";

type P3 = [number, number, number];
export interface SpanOptions extends Stage { mood: Mood; detail: number; shadows: boolean; rnd: () => number }
/** Pieces of about this many metres, so that only what is in view gets drawn. */
const PIECE = 330;

export function buildSpans(t: Track, T: Terrain, o: SpanOptions): void {
  const S = T.scape, P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, realm = T.realm, L = t.length, idx = (s: number): number => Math.floor(mod(s, L) / t.ds) % t.n, wide = (s: number): number => Math.max(t.wallL[idx(s)]!, t.wallR[idx(s)]!) + 0.55;
  const spot = (s: number, d: number, y: number): P3 => { at(t, mod(s, L), d, P); return [P.x, P.y + y, P.z]; };
  const deck = std({ color: S.deck, roughness: 0.6, metalness: 0.25, envMapIntensity: 0.7 }, !lean), steel = std({ color: new THREE.Color(S.deck).multiplyScalar(0.82), roughness: 0.55, metalness: 0.3, envMapIntensity: 0.8 }, !lean), lamp = o.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(S.light).multiplyScalar(0.8 + 1.9 * Math.max(0.35, o.mood.lights)) })), lamp2 = o.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(S.light2).multiplyScalar(0.8 + 1.7 * Math.max(0.35, o.mood.lights)) }));
  /** Between two points: a square bar. */ const bar = (F: Faces, a: P3, b: P3, r: number): void => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0]!, d[1]!, d[2]!) || 1, k = Math.abs(d[1]! / l) > 0.95 ? [1, 0, 0] : [0, 1, 0], u = [d[1]! * k[2]! - d[2]! * k[1]!, d[2]! * k[0]! - d[0]! * k[2]!, d[0]! * k[1]! - d[1]! * k[0]!], ul = Math.hypot(u[0]!, u[1]!, u[2]!), U = u.map((v) => v / ul), W = [(d[1]! * U[2]! - d[2]! * U[1]!) / l, (d[2]! * U[0]! - d[0]! * U[2]!) / l, (d[0]! * U[1]! - d[1]! * U[0]!) / l]; for (let q = 0; q < 4; q++) { const c = Math.cos(q * 1.5708), s = Math.sin(q * 1.5708), n = [0, 1, 2].map((e) => U[e]! * c + W[e]! * s), m = [0, 1, 2].map((e) => -U[e]! * s + W[e]! * c), pt = (p: P3, f: number): P3 => [p[0] + (n[0]! + m[0]! * f) * r, p[1] + (n[1]! + m[1]! * f) * r, p[2] + (n[2]! + m[2]! * f) * r], v = [pt(a, -1), pt(a, 1), pt(b, 1), pt(b, -1)].map((p) => F.corner(p[0], p[1], p[2], n[0]!, n[1]!, n[2]!)); F.quad(v[0]!, v[1]!, v[2]!, v[3]!); } };
  const flush = (F: Faces, m: THREE.Material, cast = false): void => { if (F.count) o.add(F.done(), m, cast, cast); }, tube = (s: number): boolean => T.tubes.some(([a, b]) => mod(s - a, L) < b - a);
  /** Bends the outline of a cross-section along the road. Points are metres across and up; `out` turns the faces. */
  const sweep = (F: Faces, from: number, to: number, step: number, outline: (s: number) => [number, number][], more: (s: number, k: number, l: number) => (number | number[])[] = () => []): void => { const n = Math.max(1, Math.round((to - from) / step)); let was = -1, count = 0; for (let i = 0; i <= n; i++) { const s = lerp(from, to, i / n), o2 = outline(s), first = F.count; count = o2.length; at(t, mod(s, L), 0, P); const rx = -P.tz, rz = P.tx; for (let k = 0; k < count; k++) { const p = o2[k]!, q = o2[Math.min(count - 1, k + 1)]!, r = o2[Math.max(0, k - 1)]!, dx = q[0] - r[0], dy = q[1] - r[1], l = Math.hypot(dx, dy) || 1, v = spot(s, p[0], p[1]); F.corner(v[0], v[1], v[2], (-dy / l) * rx, dx / l, (-dy / l) * rz, ...more(s - from, k / (count - 1), l)); } if (was >= 0) for (let k = 0; k < count - 1; k++) F.quad(was + k, was + k + 1, first + k + 1, first + k); was = first; } };

  for (const sp of T.spans) {
    const a = sp.a * t.ds, len = sp.n * t.ds; if (len < 12) continue; const lap = 16, under = (s: number): boolean => tube(a + s);
    // --- The deck: a hull below the road, with a line of light along each side. ---
    const depth = realm === "orbit" ? 1.3 : realm === "heights" ? 2.4 : 1.8;
    for (let s0 = -lap; s0 < len + lap; s0 += PIECE) {
      const s1 = Math.min(len + lap, s0 + PIECE), F = new Faces(), G = new Faces(), n = Math.max(1, Math.round((s1 - s0) / 7)); let was = -1;
      for (let i = 0; i <= n; i++) { const s = a + lerp(s0, s1, i / n), w = wide(s), k = F.count; at(t, mod(s, L), 0, P); const rx = -P.tz, rz = P.tx, put = (d: number, y: number, nx: number, ny: number): void => { const v = spot(s, d, y); F.corner(v[0], v[1], v[2], rx * nx, ny, rz * nx); };
        put(-w, 0.1, -1, 0); put(-w, -0.7, -1, 0); put(-w, -0.7, -0.5, -0.86); put(-w * 0.55, -depth, -0.4, -0.9); put(-w * 0.55, -depth, 0, -1); put(w * 0.55, -depth, 0, -1); put(w * 0.55, -depth, 0.4, -0.9); put(w, -0.7, 0.5, -0.86); put(w, -0.7, 1, 0); put(w, 0.1, 1, 0);
        const g = G.count; for (const sd of [-1, 1]) for (const y of [-0.12, -0.36]) { const v = spot(s, sd * (w + 0.06), y); G.corner(v[0], v[1], v[2], rx * sd, 0, rz * sd); }
        if (was >= 0) { const p = k - 10; for (const q of [0, 2, 4, 6, 8]) F.quad(p + q, k + q, k + q + 1, p + q + 1); G.quad(g - 4, g, g + 1, g - 3); G.quad(g - 1, g + 3, g + 2, g - 2); } was = k; }
      flush(F, deck, o.shadows); if (realm !== "abyss" || !under((s0 + s1) / 2)) flush(G, lamp);
    }
    support(a, len);
  }
  /** What holds a deck up. */
  function support(a: number, len: number): void {
    const F = new Faces(), G = new Faces(), R = new Faces();
    if (realm === "fjord" && len > 60) {
      // Two towers, a cable from shore to shore over their tops, ropes down to the road, and a lamp on every rope.
      const s0 = len * 0.17, s1 = len * 0.83, H = clamp(len * 0.13, 22, 66), sag = (s: number): number => { if (s < s0) return lerp(1.2, H, (s / s0) ** 1.35); if (s > s1) return lerp(1.2, H, (/* The last step may land a hair behind the shore. */ Math.max(0, len - s) / (len - s1)) ** 1.35); const f = (s - s0) / (s1 - s0); return H - (H - 3.4) * 4 * f * (1 - f); };
      for (const s of [s0, s1]) { const w = wide(a + s) + 1.3, y = T.level - spot(a + s, 0, 0)[1] - 6; for (const sd of [-1, 1]) { bar(F, spot(a + s, sd * (w + 0.8), y), spot(a + s, sd * w, H + 3), 1.05); bar(G, spot(a + s, sd * (w - 1.1), 3), spot(a + s, sd * (w - 1.1), H * 0.62), 0.1); } for (const h of [-2.6, H * 0.62, H + 1]) bar(F, spot(a + s, -w, h), spot(a + s, w, h), h < 0 ? 1.1 : 0.75); bar(R, spot(a + s, -w, H + 3), spot(a + s, -w, H + 4.2), 0.5); bar(R, spot(a + s, w, H + 3), spot(a + s, w, H + 4.2), 0.5); }
      for (const sd of [-1, 1]) { let was: P3 | null = null; for (let s = 0; s <= len + 0.1; s += len / Math.round(len / 11)) { const w = wide(a + s) + 1.1, p = spot(a + s, sd * w, sag(s)); if (was) bar(F, was, p, 0.17); bar(F, spot(a + s, sd * w, 0), p, 0.045); bar(G, p, [p[0], p[1] + 0.34, p[2]], 0.17); was = p; } }
    } else if ((realm === "islands" || realm === "glacier" || realm === "isles" || realm === "piste") && len > 60) {
      // Two pylons on solid ground, or as many as it takes, with cables fanned out from their tops.
      const n = Math.max(2, Math.ceil(len / 240) + 1), gap = len / (n - 1);
      for (let q = 0; q < n; q++) { const s = a + q * gap, w = wide(s) + 1.7, end = q === 0 || q === n - 1, H = clamp(gap * 0.30, 24, 52), top = spot(s, 0, H), low = end ? -7 : -3;
        for (const sd of [-1, 1]) { const foot = spot(s, sd * w, low), knee = spot(s, sd * w * 0.94, H * 0.42); bar(F, foot, knee, 0.95); bar(F, knee, [top[0], top[1], top[2]], 0.75); const u = spot(s, sd * (w * 0.94 - 0.85), H * 0.42 - 4), v = spot(s, sd * (w - 0.98), 2.4); bar(G, v, u, 0.1); }
        bar(F, spot(s, -w * 0.94, H * 0.42), spot(s, w * 0.94, H * 0.42), 0.55); bar(F, top, [top[0], top[1] + H * 0.18, top[2]], 0.5); bar(R, [top[0], top[1] + H * 0.18, top[2]], [top[0], top[1] + H * 0.18 + 1.3, top[2]], 0.5); if (!end) bar(F, spot(s, -w, -3), spot(s, w, -3), 0.9);
        for (let e = 1; e <= 7; e++) for (const way of [-1, 1]) { const to = s + way * (e / 7.4) * gap * 0.5; if (to < a - 26 || to > a + len + 26) continue; const f = 0.55 + 0.45 * (e / 7), tp: P3 = [top[0], lerp(spot(s, 0, H * 0.42)[1], top[1], f), top[2]]; for (const sd of [-1, 1]) bar(F, tp, spot(to, sd * (wide(to) + 0.05), 0), 0.055); } }
    } else if (realm === "magma" || realm === "lunar") {
      // An arch from wall to wall below the road, with posts on it.
      const n = Math.max(1, Math.round(len / 130)), g = len / n; for (let q = 0; q < n; q++) for (const sd of [-0.62, 0.62]) { let was: P3 | null = null; const m = 14, rise = clamp(g * 0.24, 10, 27); for (let i = 0; i <= m; i++) { const f = i / m, s = a + (q + f) * g, w = wide(s) * sd, y = -2.6 - rise * (2 * f - 1) ** 2, p = spot(s, w, y); if (was) bar(F, was, p, 0.75); if (i && i < m && y < -4) bar(F, p, spot(s, w, -1.5), 0.32); was = p; if (sd > 0 && i % 2 === 0) bar(F, p, spot(s, -w, y), 0.3); } }
      for (let q = 0; q <= n; q++) { const s = a + q * g, y = spot(s, 0, 0)[1], h = y - T.level + 14; if (q === 0 || q === n) continue; for (const sd of [-0.62, 0.62]) { const p = spot(s, wide(s) * sd, -4); bar(F, p, [p[0], y - h, p[2]], 1.7); } }
    } else if (realm === "heights") {
      // Piers all the way down to the streets: one stem with arms.
      for (let s = 26; s < len - 14; s += 62) { const c = spot(a + s, 0, -2.2), w = wide(a + s); bar(F, c, [c[0], T.level, c[2]], 1.9); for (const sd of [-1, 1]) bar(F, [c[0], c[1] - 6.5, c[2]], spot(a + s, sd * w * 0.8, -1.6), 0.7); bar(R, [c[0] + 1.95, c[1] - 9, c[2]], [c[0] + 1.95, c[1] - 24, c[2]], 0.14); }
    } else if (realm === "abyss") {
      for (let s = 20; s < len - 10; s += 44) { if (tube(a + s)) { for (const sd of [-0.55, 0.55]) { const p = spot(a + s, wide(a + s) * sd, -1.4); bar(F, p, [p[0], T.level - 62, p[2]], 0.8); } continue; } for (const sd of [-0.5, 0.5]) { const p = spot(a + s, wide(a + s) * sd, -1.4); bar(F, p, [p[0], T.level - 60, p[2]], 1.1); } }
    } else if (realm === "orbit") {
      // Hoops round the road with a lit inside, and a truss below.
      for (let s = 10; s < len - 4; s += 46) { const w = wide(a + s) + 1.4, n = lean ? 18 : 30; let was: P3 | null = null, wasG: P3 | null = null; for (let i = 0; i <= n; i++) { const e = (i / n) * 2 * Math.PI - Math.PI / 2, x = Math.cos(e) * w, y = Math.sin(e) * (w * 0.56) + w * 0.56 - 4.2, p = spot(a + s, x, y), g = spot(a + s, x * 0.965, (y - (w * 0.56 - 4.2)) * 0.955 + w * 0.56 - 4.2); if (was) bar(F, was, p, 0.45); if (wasG && i > n * 0.2 && i < n * 0.86) bar(Math.floor(s / 46) % 3 ? G : R, wasG, g, 0.13); was = p; wasG = g; } }
      for (const sd of [-0.4, 0.4]) { let was: P3 | null = null; for (let s = 0; s <= len; s += 11) { const p = spot(a + s, wide(a + s) * sd, -4); if (was) { bar(F, was, p, 0.28); bar(F, was, spot(a + s, wide(a + s) * sd, -1.2), 0.18); } bar(F, p, spot(a + s, wide(a + s) * sd, -1.2), 0.18); was = p; } }
    }
    flush(F, steel, o.shadows); flush(G, lamp); flush(R, realm === "islands" || realm === "isles" || realm === "fjord" ? o.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff3020").multiplyScalar(3) })) : lamp2);
  }

  // --- Under water: a tube of glass on steel rings, open at the top of the ramps. ---
  for (const [a, b] of T.tubes) {
    const H = 8.6, arc = (s: number, k = 1): [number, number][] => { const w = wide(s) + 0.45 * k; return Array.from({ length: 19 }, (_, i) => { const e = Math.PI * (i / 18), c = Math.cos(e), q = Math.sin(e); return [-Math.sign(c) * Math.abs(c) ** 0.62 * w, -0.6 + q ** 0.72 * (H + 0.6 * k)] as [number, number]; }); }, glass = glassMaterial(o.uTime, o.mood, S.light), ring = new Faces(), glow = new Faces();
    for (let s = a; s < b; s += PIECE / 2) { const F = new Faces(); sweep(F, s, Math.min(b, s + PIECE / 2), 6, (q) => arc(q)); const m = o.add(F.done(), glass, false, false); m.renderOrder = 5; }
    const every = o.mood.lights > 0.8 ? 2 : 5; for (let s = a, k = 0; s <= b; s += 12, k++) { const p = arc(s); for (let i = 0; i < p.length - 1; i++) { const u = spot(s, ...p[i]!), v = spot(s, ...p[i + 1]!); bar(ring, u, v, k % 5 ? 0.13 : 0.3); if (k % every === 0 && i > 1 && i < p.length - 3) bar(glow, spot(s + 0.5, p[i]![0] * 0.975, p[i]![1] * 0.97), spot(s + 0.5, p[i + 1]![0] * 0.975, p[i + 1]![1] * 0.97), 0.1); } }
    for (const i of [3, 9, 15]) { let was: P3 | null = null; for (let s = a; s <= b; s += 8) { const p = arc(s)[i]!, v = spot(s, ...p); if (was) bar(ring, was, v, 0.1); was = v; } }
    flush(ring, std({ color: "#dfe6ea", roughness: 0.4, metalness: 0.4 }, !lean)); flush(glow, lamp);
  }

  // --- Roofs: ice that lets the light through, or a house with a hole in it. ---
  for (const [a, b] of T.roofs) {
    if (realm === "glacier" || realm === "fjord") {
      const stone = realm === "fjord", H = 8.4, w = Math.max(...[a, (a + b) / 2, b].map(wide)) + 0.8, hole = (s: number, k: number, r: number): [number, number][] => Array.from({ length: 23 }, (_, i) => { const e = Math.PI * (i / 22), c = Math.cos(e), q = Math.sin(e), wob = r ? (T.noise(s * 0.11 + i * 0.7, i * 1.3) - 0.5) * r : 0; return [-Math.sign(c) * Math.abs(c) ** 0.7 * (w + k + wob), -1.4 + q ** 0.8 * (H + 1.4 + k * 0.8 + wob)] as [number, number]; });
      const In = new Faces({ aS: 2 }), Out = new Faces({ aS: 2 }); sweep(In, a, b, 4.5, (s) => hole(s, 0, 1.5).reverse(), (s, k) => [[s, k]]); sweep(Out, a - 3, b + 3, 6, (s) => hole(s, 5.5 + (stone ? 24 : 7) * Math.sin(Math.PI * clamp((s - a) / (b - a), 0, 1)), 7), (s, k) => [[s, k]]);
      // Round the mouths from the inside to the outside.
      for (const [s, s2, f] of [[a, a - 3, 0], [b, b + 3, 1]] as const) { const p = hole(s, 0, 1.5), q = hole(s2, 5.5, 7), k = Out.count; at(t, mod(s, L), 0, P); const n = f ? 1 : -1, nx = P.tx * n, nz = P.tz * n; p.forEach((e, i) => { const u = spot(s, ...e), v = spot(s2, ...q[i]!); Out.corner(u[0], u[1], u[2], nx, 0.2, nz, [s, i / 22]); Out.corner(v[0], v[1], v[2], nx, 0.2, nz, [s2, i / 22]); }); for (let i = 0; i < 22; i++) { const e = k + i * 2; if (f) Out.quad(e, e + 1, e + 3, e + 2); else Out.quad(e, e + 2, e + 3, e + 1); } }
      if (stone) { o.add(In.done(), rockMaterial(S.light), false, false); o.add(Out.done(), T.material, o.shadows, false); continue; }
      o.add(In.done(), caveMaterial(o, b - a, S.light2), false, false); const m = std({ color: "#dcebf4", roughness: 0.7, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW,vG;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW=position; vG=normal;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vW,vG;\n${NOISE}`).replace("#include <color_fragment>", "float st=smoothstep(.75,.35,normalize(vG).y); vec2 iq=vec2(vW.x+vW.z,vW.y*1.7); float ia=fb(iq*.16), ib=fb(iq*.7), ic=smoothstep(.03,.0,abs(fb(iq*.24+7.)-.5)); diffuseColor.rgb=mix(diffuseColor.rgb*(.75+.4*fb(vW.xz*.4)),mix(vec3(.07,.27,.42),vec3(.52,.80,.92),smoothstep(.25,.75,ia*.6+ib*.4))*(.7+.5*ib)+ic*.12,st);").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.02,.16,.24)*smoothstep(.75,.35,normalize(vG).y);"); }; o.add(Out.done(), m, o.shadows, false);
    } else {
      const H = 9.5, w = Math.max(...[a, (a + b) / 2, b].map(wide)) + 1.2, In = new Faces({ aS: 2 }), mid = spot((a + b) / 2, 0, 0), m = houseMaterial(o as unknown as BeyondOptions, "#596074"); at(t, mod((a + b) / 2, L), 0, P); const yaw = Math.atan2(P.tx, P.tz), l = b - a, box = (x: number, y: number, z: number, px: number, py: number): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z).translate(px, py + y / 2, 0).rotateY(yaw).translate(mid[0], mid[1], mid[2]);
      sweep(In, a, b, 6, () => [[w, -0.5], [w, H], [-w, H], [-w, -0.5]], (s, k) => [[s, k]]); o.add(In.done(), hallMaterial(o, b - a, S.light, S.light2), false, false);
      const deep = mid[1] - T.level; o.add(mergeGeometries([box(19, deep + H + 46, l - 1, w + 9.7, -deep), box(19, deep + H + 74, l - 1, -w - 9.7, -deep), box(w * 2 + 0.4, 38, l - 1, 0, H + 0.2)].map((g) => g.toNonIndexed()))!, m, o.shadows, false);
      const rim = new Faces(); for (const s of [a - 0.4, b + 0.4]) { bar(rim, spot(s, -w, 0), spot(s, -w, H), 0.22); bar(rim, spot(s, w, 0), spot(s, w, H), 0.22); bar(rim, spot(s, -w, H), spot(s, w, H), 0.22); } flush(rim, lamp2);
    }
  }
}
/** Ice from inside: light comes through where it is thin. */
function caveMaterial(o: SpanOptions, len: number, light: string): THREE.Material {
  const m = std({ color: "#7fc4e0", roughness: 0.22, envMapIntensity: 0.5, side: THREE.DoubleSide }, true);
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uLen: { value: len }, uL: { value: new THREE.Color(light) }, uNight: { value: o.mood.lights } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aS; varying vec2 vS; varying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvS=aS; vW=position;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vS; varying vec3 vW; uniform float uLen,uNight; uniform vec3 uL;\n${NOISE}`).replace("#include <color_fragment>", "vec2 q=vec2(vS.x*.10,vS.y*5.); float a=fb(q+fb(q*.6)*1.5), b=abs(fb(q*1.3+4.)-.5), vein=smoothstep(.022,.0,b); diffuseColor.rgb=mix(vec3(.05,.24,.36),vec3(.42,.78,.90),a)*(.7+.5*vein);").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{ float up=sin(vS.y*3.14159); totalEmissiveRadiance+=vec3(.05,.46,.66)*(.25+.9*a*a)*(.30+.7*up)*mix(1.,.55,uNight)+uL*vein*.10+uL*smoothstep(.03,.0,abs(vS.y-.10))*1.4*step(.4,fract(vS.x/6.))+uL*smoothstep(.03,.0,abs(vS.y-.90))*1.4*step(.4,fract(vS.x/6.)); }"); }; return m;
}
/** A tunnel blown out of the rock: rough walls, a row of lamps along the top and a white line at the height of the eye. */
function rockMaterial(light: string): THREE.Material {
  const m = std({ color: "#54585c", roughness: 0.9, side: THREE.DoubleSide }, true);
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uL: { value: new THREE.Color(light) } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aS; varying vec2 vS; varying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvS=aS; vW=position;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vS; varying vec3 vW; uniform vec3 uL;\n${NOISE}`)
    .replace("#include <color_fragment>", "float a_=fb(vec2(vS.x*.35,vS.y*.9)), b_=fb(vec2(vS.x*1.7,vS.y*3.1)); diffuseColor.rgb*=(.45+.9*a_)*(.7+.6*b_); float line_=smoothstep(.16,.10,abs(min(vS.y,22.-vS.y)-3.4)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62),line_*.7);")
    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{ float q=abs(fract(vS.x/11.)-.5)*11., top=abs(vS.y-11.); totalEmissiveRadiance+=uL*(step(q,1.6)*step(top,.55)*5.+diffuseColor.rgb*exp(-q*q*.09)*exp(-top*.12)*2.6+diffuseColor.rgb*.25); }"); };
  return m;
}
/** The way through a house: panels of light that run along with the cars. */
function hallMaterial(o: SpanOptions, len: number, a: string, b: string): THREE.Material {
  const m = std({ color: "#20222c", roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }, !lean);
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uLen: { value: len }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uTime: o.uTime }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aS; varying vec2 vS;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvS=aS;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vS; uniform float uLen,uTime; uniform vec3 uA,uB;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{ float r=fract(vS.x/8.), k=smoothstep(.06,.03,abs(r-.5)), run=.35+.9*pow(.5+.5*sin(vS.x*.09-uTime*7.),6.); totalEmissiveRadiance+=mix(uA,uB,smoothstep(0.,uLen,vS.x))*k*run*2.6; }"); }; return m;
}
