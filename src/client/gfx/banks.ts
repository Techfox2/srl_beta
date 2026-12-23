/** Banks of grass beside the road, and everybody on them: at the fence, on blankets, in folding chairs, under umbrellas. */
import * as THREE from "three";
import { clamp, mod, smooth } from "../../sim/math.ts";
import { at, type Track } from "../../sim/track.ts";
import type { Crowd } from "./crowd.ts";
import type { Ground } from "./ground.ts";
import type { Heap, Shape } from "./props.ts";
import type { Stage } from "./shade.ts";
import type { Hangings } from "./signage.ts";
import { bankAt, CREST, rise, SLOPE, type Venue } from "./venue.ts";

export interface Dressing extends Stage {
  ground: Ground; crowd: Crowd; shapes: Record<string, Shape>; rnd: () => number; detail: number; lights: number; shadows: boolean;
  /** Mesh for the things at a spot; near ones share it. */ heap(x: number, z: number): Heap;
  /** Cloth people bring: loyal colours first. */ colours: string[]; sheets: Hangings; ads: Hangings; /** Something that moves by itself, `n` of it; the caller sets the matrices. */ move(s: Shape, n: number, paint?: string[][]): THREE.InstancedMesh; /** The same for a mesh that is ready. */ solid(g: THREE.BufferGeometry, n: number): THREE.InstancedMesh;
}
const OVER = [0.36, 2.4, 3.6, 6, 9, 12.5, 17, 21.5, 26, 32, 39, 47] as const, STEP = 6;
const TENTS = ["#d8622a", "#2c62a8", "#3a8a4a", "#c9a53a", "#c22a20", "#e6e1d3", "#6f7f92", "#1f8a8f", "#8e3b7a", "#5a6b2f"];
export const cloth = (r: () => number): string => TENTS[Math.floor(r() * TENTS.length)]!;

export function buildBanks(t: Track, v: Venue, o: Dressing): void {
  const { ground: G, crowd, rnd, shapes: S } = o, P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, L = t.length, wall = (s: number, side: number): number => (side > 0 ? t.wallR : t.wallL)[Math.floor(mod(s, L) / t.ds) % t.n]!, many = clamp(0.35 + o.detail * 0.75, 0.4, 1.15);
  for (const b of v.banks) {
    // The surface: a strip along the barrier that rises, runs level and falls back to the land.
    const n = Math.max(2, Math.round((b.b - b.a) / STEP)), W = OVER.length, pos = new Float32Array((n + 1) * W * 3), far = new Float32Array((n + 1) * W), idx: number[] = [], ds = (b.b - b.a) / n;
    for (let i = 0; i <= n; i++) {
      const s = b.a + i * ds, k = bankAt(v.banks, i === n ? s - 0.01 : s, b.side, L), w = wall(s, b.side); at(t, s, b.side * w, P); const edge = P.y - 0.42;
      for (let j = 0; j < W; j++) { const over = OVER[j]!, q = (i * W + j) * 3; at(t, s, b.side * (w + over), P); const low = over < 5 ? edge : Math.max(G.land(P.x, P.z).y, G.drawn(P.x, P.z)), y = low + CREST * k * rise(over); pos[q] = P.x; pos[q + 1] = j === W - 1 || ((i === 0 || i === n) && over > 5) ? Math.min(y, G.drawn(P.x, P.z)) - 0.35 : over < 5 ? y : y + 0.07; pos[q + 2] = P.z; far[i * W + j] = over; }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j + 1 < W; j++) { const a = i * W + j, c = a + W; if (b.side > 0) idx.push(a, c, a + 1, a + 1, c, c + 1); else idx.push(a, a + 1, c, a + 1, c + 1, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aF", new THREE.BufferAttribute(far, 1)); g.setAttribute("aG", new THREE.BufferAttribute(far.map((v) => (v < 40 ? 1 : 0)), 1)); g.setIndex(idx); g.computeVertexNormals(); const N = g.attributes.normal!; if (N.getY(W + 4) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1]!, idx[i]!]; g.setIndex(idx); g.computeVertexNormals(); } g.computeBoundingSphere(); o.add(g, G.material, false, true);
    /** A spot on the strip: where, how high, which way is out. */
    const on = (s: number, over: number): { x: number; y: number; z: number; yaw: number } => {
      const u = clamp((s - b.a) / ds, 0, n - 0.001), i = Math.floor(u), f = u - i; let j = 0; while (j + 2 < W && OVER[j + 1]! < over) j++; const e = clamp((over - OVER[j]!) / (OVER[j + 1]! - OVER[j]!), 0, 1), y = (a: number, c: number): number => pos[(a * W + c) * 3 + 1]!; at(t, s, b.side * (wall(s, b.side) + over), P);
      return { x: P.x, y: (y(i, j) * (1 - e) + y(i, j + 1) * e) * (1 - f) + (y(i + 1, j) * (1 - e) + y(i + 1, j + 1) * e) * f, z: P.z, yaw: Math.atan2(-P.tz * b.side, P.tx * b.side) };
    };
    const mid = (b.a + b.b) / 2, half = (b.b - b.a) / 2, seed = rnd() * 50;
    // People: three deep at the fence, then in groups up the slope, a few along the top.
    for (let over = SLOPE[0], row = 0; over < SLOPE[1]; row++) {
      const full = row < 1 ? 0.8 : row < 3 ? 0.55 : over < 18 ? 0.42 : 0.2;
      for (let s = b.a + 7 + rnd(); s < b.b - 7; s += 0.62 + rnd() * 0.3) { const edge = 1 - ((s - mid) / half) ** 6, group = row < 2 ? 1 : smooth(0.28, 0.62, G.noise(s / 6.5 + seed, over / 3.4)); if (rnd() > full * edge * group * many) continue; const q = on(s, over + (rnd() - 0.5) * 0.7); if (row > 1 && over < 18 && rnd() < 0.24) crowd.put(q.x, q.y - 0.02, q.z, "seated", { far: true }); else crowd.put(q.x, q.y, q.z, over > 19 && rnd() < 0.4 ? "walker" : "fan", { far: true, live: row < 2 ? 1 : 0.8 }); }
      over += row < 2 ? 0.8 : 1.25 + rnd() * 0.25;
    }
    // The fence in front of them, with bed sheets on it.
    for (let s = b.a + 3; s + 5.4 < b.b - 3; s += 5.4) { const p = on(s, 3.75), q = on(s + 5.4, 3.75), yaw = Math.atan2(-(q.z - p.z), q.x - p.x); o.heap(p.x, p.z).stamp(S.fence!, p.x, p.y, p.z, yaw, { tilt: 0 }); }
    for (let s = b.a + 14 + rnd() * 12; s < b.b - 14; ) { const w = 3.2 + rnd() * 2, p = on(s, 3.68), q = on(s + w, 3.68), [a, c] = b.side > 0 ? [q, p] : [p, q]; o.sheets.hang([a.x, a.y + 0.2, a.z], [c.x, c.y + 0.2, c.z], w / 4.4, Math.floor(rnd() * 16), { sway: 0.05 }); s += w + 5 + rnd() ** 2 * 34; }
    // What they brought.
    const area = (b.b - b.a) * many, H = (x: number, z: number): Heap => o.heap(x, z), spot = (lo: number, hi: number) => on(b.a + 10 + rnd() * (b.b - b.a - 20), lo + rnd() * (hi - lo));
    for (let i = 0; i < area / 9; i++) { const s = b.a + 10 + rnd() * (b.b - b.a - 20), over = 7 + rnd() * 12, q = on(s, over), lo = on(s, over - 1), hi = on(s, over + 1), slope = Math.atan2(hi.y - lo.y, 2); H(q.x, q.z).stamp(S.blanket!, q.x, q.y + 0.03, q.z, q.yaw, { tilt: -slope, paint: [cloth(rnd), cloth(rnd)] }); }
    for (let i = 0; i < area / 16; i++) { const q = spot(10, 23); H(q.x, q.z).stamp(S.parasol!, q.x, q.y - 0.1, q.z, rnd() * 3, { size: 0.9 + rnd() * 0.35, roll: (rnd() - 0.5) * 0.3, paint: [cloth(rnd), rnd() < 0.5 ? "#f1efe8" : cloth(rnd)] }); }
    for (let i = 0; i < area / 22; i++) { const q = spot(9, 22); H(q.x, q.z).stamp(S.cooler!, q.x, q.y, q.z, rnd() * 6, { paint: [cloth(rnd)] }); }
    for (let i = 0; i < area / 24; i++) { const q = spot(19, 25); H(q.x, q.z).stamp(rnd() < 0.5 ? S.gazebo! : rnd() < 0.5 ? S.dome! : S.igloo!, q.x, q.y - 0.08, q.z, q.yaw + rnd() * 0.5, { paint: [cloth(rnd), cloth(rnd)] }); }
    for (let i = 0; i < area / 13; i++) { const q = spot(5, 22), c = o.colours[Math.floor(rnd() * o.colours.length)]!, c2 = o.colours[Math.floor(rnd() * o.colours.length)]!; H(q.x, q.z).stamp(S.flag!, q.x, q.y, q.z, rnd() * 0.8 + q.yaw - 0.4, { size: rnd() < 0.7 ? 0.42 + rnd() * 0.16 : 0.75 + rnd() * 0.35, paint: [c, c2] }); }
    for (let s = b.a + 20 + rnd() * 20; s < b.b - 20; s += 38 + rnd() * 30) { const q = on(s, 23); H(q.x, q.z).stamp(rnd() < 0.55 ? S.stall! : S.truck!, q.x, q.y - 0.05, q.z, q.yaw + Math.PI + (rnd() - 0.5) * 0.2, { paint: [cloth(rnd), "#f1efe8"] }); for (let i = 0; i < 5; i++) { const e = on(s - 2 + rnd() * 4, 20.6 - rnd() * 1.6); crowd.put(e.x, e.y, e.z, "walker", { far: true }); } }
    if (o.lights > 0.2) for (let s = b.a + 16; s < b.b - 16; s += 8 + (rnd() < 0.3 ? 14 : 0)) { const q = on(s, 21.2); H(q.x, q.z).stamp(S.lamps!, q.x, q.y - 0.1, q.z, q.yaw); }
  }
  // Where it is flat they stand two or three deep, with a rail in front of them.
  for (const b of v.rails) {
    const street = t.spec.kind === "street", first = street ? 1.0 : 1.5;
    for (let s = b.a; s < b.b; s += 0.6 + rnd() * 0.35) for (let r = 0; r < 3; r++) { if (rnd() > [0.72, 0.42, 0.16][r]! * many * (0.5 + 0.8 * G.noise(s / 9, 40 + b.side))) continue; const over = first + r * 0.75 + rnd() * 0.4; at(t, s, b.side * (wall(s, b.side) + over), P); const y = street ? P.y - 0.06 : at0(t, s, b.side, wall(s, b.side)) - 0.4; crowd.put(P.x, y, P.z, r === 2 ? "walker" : "fan", { far: true }); }
    for (let s = b.a + 4 + rnd() * 14; s < b.b - 5; s += 16 + rnd() * 26) { at(t, s, b.side * (wall(s, b.side) + first - 0.35), P); const y = at0(t, s, b.side, wall(s, b.side)) - 0.4; if (rnd() < 0.55) o.heap(P.x, P.z).stamp(S.feather!, P.x, y, P.z, Math.atan2(-P.tz, P.tx) + (rnd() - 0.5), { size: 1.05 + rnd() * 0.25, paint: [o.colours[Math.floor(rnd() * o.colours.length)]!] }); else o.heap(P.x, P.z).stamp(S.flag!, P.x, y, P.z, rnd() * 6, { size: 0.42 + rnd() * 0.12, paint: [o.colours[Math.floor(rnd() * o.colours.length)]!, cloth(rnd)] }); }
  }
}
const Q = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
/** Height of the foot of the barrier. */
export const at0 = (t: Track, s: number, side: number, wall: number): number => { at(t, s, side * wall, Q); return Q.y; };
