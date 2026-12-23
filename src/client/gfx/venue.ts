/**
 * What a circuit needs besides a road, and where it goes: banks of grass for people without a seat, marshals at the
 * corners, camps, car parks, screens, a paddock, a fair. Free of the browser, so the tests can check every circuit.
 */
import { GARAGE, pitU } from "../../sim/pit.ts";
import { clamp, loopDiff, mod, smooth } from "../../sim/math.ts";
import { at, type Track } from "../../sim/track.ts";
import type { Clear } from "./place.ts";

export type Side = 1 | -1;
/** A stretch beside the road, in metres round the lap; `b` may lie beyond the end of the lap. */
export interface Span { side: Side; a: number; b: number }
/** One thing on its spot: distance behind the barrier, and which way it looks (yaw, 0 looks along -z like a car). */
export interface Spot { x: number; z: number; s: number; side: Side; over: number; yaw: number }
/** A field: its middle, half its length and depth, turned by yaw. */
export interface Field { x: number; z: number; w: number; d: number; yaw: number; s: number; side: Side }
export interface Venue {
  banks: Span[]; /** People at the fence where the ground is flat. */ rails: Span[]; posts: Spot[]; towers: Spot[]; screens: Spot[]; /** Big advertisements on legs. */ boards: Spot[]; bridges: number[]; /** Strings of pennants over a street. */ strings: number[];
  camps: Field[]; parks: Field[]; fair: Field | null; paddock: Field | null; press: Spot[]; /** Stalls beside a street. */ stalls: Spot[];
}
/** `skip`: water, houses and grandstands of the place itself. */
export interface Ask { free: Clear; skip: (x: number, z: number, room: number) => boolean; street: boolean; covered: (i: number) => boolean; rnd: () => number; height?: (x: number, z: number) => number }

/** Height of the banks above the land, by metres behind the barrier. */
export const CREST = 4.4;
export const rise = (over: number): number => smooth(3.6, 17, over) * (1 - smooth(26, 46, over));
/** The part of a bank where people are: from the fence to the far edge of the level top. */
export const SLOPE = [4.6, 25] as const;
/** How much of a bank there is at a place round the lap: 0 to 1, soft at both ends. */
export function bankAt(banks: readonly Span[], s: number, side: number, len: number): number { let k = 0; for (const q of banks) { if (q.side !== side) continue; const u = mod(s - q.a, len), L = q.b - q.a; if (u < L) k = Math.max(k, smooth(0, 26, u) * smooth(0, 26, L - u)); } return k; }

export function plan(t: Track, o: Ask): Venue {
  const P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, L = t.length, out: Venue = { banks: [], rails: [], posts: [], towers: [], screens: [], boards: [], bridges: [], strings: [], camps: [], parks: [], fair: null, paddock: null, press: [], stalls: [] }, I = (s: number): number => Math.floor(mod(s, L) / t.ds) % t.n, wall = (s: number, side: number): number => (side > 0 ? t.wallR : t.wallL)[I(s)]!;
  const spot = (s: number, side: Side, over: number, look = 0): Spot => { at(t, s, side * (wall(s, side) + over), P); /* looking at the road, then turned by `look` */ return { x: P.x, z: P.z, s: mod(s, L), side, over, yaw: Math.atan2(-P.tz * side, P.tx * side) + look }; };
  const pitted = (s: number, side: number): boolean => { const q = t.pit; if (!q || q.side !== side) return false; const u = pitU(t, mod(s, L)); return u > -30 && u < q.len + 30; }, open = (q: Spot, room: number): boolean => o.free(q.x, q.z, room) && !o.skip(q.x, q.z, room);
  /** Bend of the road within `reach` metres, the strongest. */
  const bend = (s: number, reach: number): number => { let k = 0; for (let q = -reach; q <= reach; q += 10) { const v = t.k[I(s + q)]!; if (Math.abs(v) > Math.abs(k)) k = v; } return k; };
  /** On the inside of a tight bend a wide strip would fold over itself. */
  const folds = (s: number, side: number, wide: number): boolean => { for (let q = -30; q <= 30; q += 10) if (-t.k[I(s + q)]! * side * (wall(s, side) + wide) > 0.7) return true; return false; };
  // --- Banks: wherever the land behind the barrier is free for thirty metres, best outside a corner. ---
  if (!o.street) {
    const step = 12, n = Math.floor(L / step), runs: { side: Side; a: number; n: number; worth: number }[] = [];
    for (const side of [1, -1] as const) {
      const ok = Array.from({ length: n }, (_, i) => { const s = i * step; return !t.bowl[I(s)] && !o.covered(I(s)) && !pitted(s, side) && !folds(s, side, 46) && [7, 15, 24, 33].every((d) => open(spot(s, side, d), 4)); }); if (!ok.some((x) => !x)) ok[0] = false;
      const from = ok.indexOf(false); let a = -1; for (let j = 0; j <= n; j++) { const i = (from + j) % n; if (ok[i] && j < n) { if (a < 0) a = from + j; continue; } if (a >= 0 && from + j - a >= 6) { let q0 = a; const end = from + j; while (q0 < end) { const q1 = Math.min(end, q0 + 22); if (q1 - q0 >= 6) { let w = 0; for (let e = q0; e < q1; e++) w += clamp(t.k[I(e * step)]! * side * 90, -0.5, 1.4) + 0.25; runs.push({ side, a: q0, n: q1 - q0, worth: w / (q1 - q0) + o.rnd() * 0.5 }); } q0 = q1; } } a = -1; }
    }
    runs.sort((x, y) => y.worth - x.worth); let sum = 0; for (const r of runs) { if (sum > L * 0.34 || r.worth < 0.12) break; if (out.banks.some((b) => b.side === -r.side && Math.abs(loopDiff((b.a + b.b) / 2, (r.a + r.n / 2) * step, L)) < 60)) continue; out.banks.push({ side: r.side, a: r.a * step, b: (r.a + r.n) * step }); sum += r.n * step; }
  }
  const banked = (s: number, side: number, room = 0): boolean => out.banks.some((b) => b.side === side && mod(s - b.a + room, L) < b.b - b.a + room * 2);
  // --- Marshals: before every corner, and never far apart. ---
  { let last = -1e9; const near = L < 1200 ? 160 : 250; for (let s = 40; s < L - 60; s += 10) { const ahead = bend(s + 70, 40), must = s - last > 420; if (s - last < near || (!must && Math.abs(ahead) < 0.006)) continue; const side: Side = Math.abs(ahead) > 0.003 ? (ahead > 0 ? 1 : -1) : o.rnd() < 0.5 ? 1 : -1; for (const q of [side, -side] as Side[]) { const c = spot(s, q, o.street ? 1.5 : 2.1); if (t.bowl[I(s)] === q || o.covered(I(s)) || pitted(s, q) || !open(c, 1.1)) continue; out.posts.push(c); last = s; break; } } }
  // --- Television, photographers, screens. ---
  for (let s = 0, last = -1e9; s < L - 100; s += 20) { const k = bend(s, 25); if (Math.abs(k) < 0.009 || s - last < 380) continue; const side: Side = k > 0 ? 1 : -1, c = spot(s, side, 4.6); if (pitted(s, side) || o.covered(I(s)) || t.bowl[I(s)] === side || !open(c, 2.2) || banked(s, side)) continue; out.towers.push(c); last = s; }
  for (let s = 30, last = -1e9; s < L - 30 && out.press.length < 60; s += 15) { const k = bend(s, 20); if (Math.abs(k) < 0.01 || s - last < 200) continue; const side: Side = (o.rnd() < 0.6 ? k > 0 : k < 0) ? 1 : -1; let any = false; for (let q = 0; q < 2 + Math.floor(o.rnd() * 3); q++) { const c = spot(s + q * 1.3 + o.rnd() * 0.6, side, 0.75 + o.rnd() * 0.25); if (!t.bowl[I(s)] && !o.covered(I(s)) && !pitted(s, side) && open(c, 0.3)) { out.press.push(c); any = true; } } if (any) last = s; }
  if (!o.street) for (const b of out.banks) { if (out.screens.length >= 5) break; const s = (b.a + b.b) / 2, side = -b.side as Side, c = spot(s, side, 9); if (pitted(s, side) || banked(s, side, 30) || !open(c, 6.5) || out.screens.some((q) => Math.abs(loopDiff(q.s, s, L)) < 330)) continue; out.screens.push(c); }
  // --- Bridges with a name on them, over straights only. ---
  if (!o.street) for (const f of [0.38, 0.71]) { let best = -1; for (let s = L * (f - 0.12); s < L * (f + 0.12); s += 20) { if (best >= 0) break; if (Math.abs(bend(s, 70)) > 0.0022 || t.bowl[I(s)] || o.covered(I(s)) || pitted(s, 1) || pitted(s, -1) || wall(s, 1) > 26 || wall(s, -1) > 26) continue; if (([1, -1] as const).every((side) => open(spot(s, side, 2.4), 1.8))) best = s; } if (best >= 0 && !out.posts.some((p) => Math.abs(loopDiff(p.s, best, L)) < 14)) out.bridges.push(best); }
  if (o.street) for (let s = 120, last = -1e9; s < L - 120; s += 20) { if (s - last < 520 || Math.abs(bend(s, 50)) > 0.004 || o.covered(I(s)) || pitted(s, 1) || pitted(s, -1) || wall(s, 1) > 16 || wall(s, -1) > 16) continue; if (([1, -1] as const).every((side) => open(spot(s, side, 1.5), 0.9))) { out.bridges.push(s); last = s; } }
  // --- A big advertisement here and there, best at the end of a straight, and pennants over a street. ---
  for (let s = 60, last = -1e9; s < L - 60 && out.boards.length < 14; s += 20) { const k = bend(s, 20), side: Side = k > 0 ? 1 : -1; if (s - last < 260 || Math.abs(k) < 0.006) continue; const c = spot(s, side, o.street ? 5.4 : 6.6); if (t.bowl[I(s)] === side || o.covered(I(s)) || pitted(s, side) || banked(s, side, 12) || !open(c, 4.4) || out.towers.some((q) => q.side === side && Math.abs(loopDiff(q.s, s, L)) < 16)) continue; out.boards.push(c); last = s; }
  if (o.street) for (let s = 90, last = -1e9; s < L - 90; s += 15) { if (s - last < 190 || o.covered(I(s)) || pitted(s, 1) || pitted(s, -1) || wall(s, 1) + wall(s, -1) > 26 || out.bridges.some((b) => Math.abs(loopDiff(b, s, L)) < 60)) continue; if (([1, -1] as const).every((side) => open(spot(s, side, 0.9), 0.4))) { out.strings.push(s); last = s; } }
  // --- People at the fence: where there is room for them but no bank. ---
  { const step = 8, n = Math.floor(L / step), runs: { side: Side; a: number; n: number; worth: number }[] = []; for (const side of [1, -1] as const) { let a = -1; for (let i = 0; i <= n; i++) { const s = i * step, ok = i < n && s > 16 && t.bowl[I(s)] !== side && !o.covered(I(s)) && !pitted(s, side) && !banked(s, side, 6) && !folds(s, side, 6) && open(spot(s, side, 3.2), o.street ? 1.6 : 2.4); if (ok) { if (a < 0) a = i; if (i - a < 9) continue; } if (a >= 0 && i - a >= 2) { let w = 0; for (let e = a; e < i; e++) w += clamp(Math.abs(bend(e * step, 30)) * 60, 0, 1.2); runs.push({ side, a, n: i - a, worth: w / (i - a) + o.rnd() * 0.7 }); } a = ok ? i : -1; } }
    runs.sort((x, y) => y.worth - x.worth); let sum = 0; const most = L * (o.street ? 0.62 : 0.16); for (const r of runs) { if (sum > most) break; out.rails.push({ side: r.side, a: r.a * step, b: (r.a + r.n) * step }); sum += r.n * step; } }
  if (o.street) for (let s = 40, last = -1e9; s < L - 40 && out.stalls.length < 40; s += 12) { if (s - last < 60 + o.rnd() * 90) continue; const side: Side = o.rnd() < 0.5 ? 1 : -1; for (const q of [side, -side] as Side[]) { const c = spot(s, q, 7.6); if (t.bowl[I(s)] === q || o.covered(I(s)) || pitted(s, q) || !open(c, 3.4) || out.boards.some((b) => b.side === q && Math.abs(loopDiff(b.s, s, L)) < 14)) continue; out.stalls.push(c); last = s; break; } }
  // --- Fields: camps behind the banks, car parks further out, the fair near the start, the paddock behind the garages. ---
  const used: Field[] = [], fits = (c: Field, tilt = 5): boolean => {
    const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw); let lo = Infinity, hi = -Infinity; if (used.some((u) => Math.hypot(u.x - c.x, u.z - c.z) < Math.hypot(u.w, u.d) + Math.hypot(c.w, c.d) * 0.92)) return false;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const a = (i / 2) * c.w, b = (j / 2) * c.d, x = c.x + a * cs + b * sn, z = c.z - a * sn + b * cs; if (!o.free(x, z, 5) || o.skip(x, z, 5)) return false; if (o.height) { const h = o.height(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); } } return hi - lo < tilt;
  }, field = (s: number, side: Side, over: number, w: number, d: number): Field => { const q = spot(s, side, over + d); return { x: q.x, z: q.z, w, d, yaw: q.yaw, s: q.s, side }; }, take = (list: Field[], c: Field): void => { list.push(c); used.push(c); };
  if (t.pit) { const q = t.pit, s = q.s0 + (q.a + q.c) / 2, i = I(s), back = t.hw[i]! + q.front + GARAGE, w = Math.min(78, (q.c - q.a) / 2); for (const d of [24, 17, 11]) { const c: Field = { x: t.px[i]! - t.tz[i]! * q.side * (back + 7 + d), z: t.pz[i]! + t.tx[i]! * q.side * (back + 7 + d), w, d, yaw: Math.atan2(-t.tz[i]! * q.side, t.tx[i]! * q.side), s: mod(s, L), side: q.side as Side }; if (fits(c, 7)) { out.paddock = c; used.push(c); break; } } }
  if (!o.street) {
    for (let q = 0; q < 26 && !out.fair; q++) { const s = (q % 2 ? 1 : -1) * (40 + q * 22), c = field(s, (q >> 1) % 2 ? 1 : -1, 26 + (q % 5) * 9, 34, 21); if (fits(c)) { out.fair = c; used.push(c); } }
    for (const b of [...out.banks].sort((x, y) => y.b - y.a - (x.b - x.a))) { if (out.camps.length >= 6) break; const s = (b.a + b.b) / 2 + (o.rnd() - 0.5) * 30, c = field(s, b.side, 40 + o.rnd() * 14, Math.min(46, (b.b - b.a) * 0.42), 15 + o.rnd() * 7); if (fits(c, 8)) take(out.camps, c); }
    for (let q = 0; q < 40 && out.camps.length < (t.bowl.some((b) => b) ? 5 : 3); q++) { const c = field(o.rnd() * L, o.rnd() < 0.5 ? 1 : -1, 16 + o.rnd() * 40, 30 + o.rnd() * 14, 15 + o.rnd() * 8); if (fits(c, 6)) take(out.camps, c); }
    for (let q = 0; q < 60 && out.parks.length < 3; q++) { const c = field(o.rnd() * L, o.rnd() < 0.5 ? 1 : -1, 34 + o.rnd() * 80, 40 + o.rnd() * 16, 22 + o.rnd() * 12); if (fits(c, 6)) take(out.parks, c); }
  }
  return out;
}
/** Tells where nothing may grow: on banks, in fields, round everything that stands there. */
export function occupiedBy(t: Track, v: Venue, near: (x: number, z: number) => readonly [number, number]): (x: number, z: number, room: number) => boolean {
  const fields = [...v.camps, ...v.parks, ...(v.fair ? [v.fair] : []), ...(v.paddock ? [v.paddock] : [])], C = 24, cells = new Map<string, { x: number; z: number; r: number }[]>(); for (const [l, r] of [[v.posts, 3], [v.towers, 4], [v.screens, 8], [v.boards, 6.5], [v.stalls, 5]] as const) for (const q of l) { const k = `${Math.floor(q.x / C)},${Math.floor(q.z / C)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push({ x: q.x, z: q.z, r }); }
  return (x, z, room) => {
    const [i, dist] = near(x, z), side = (z - t.pz[i]!) * t.tx[i]! - (x - t.px[i]!) * t.tz[i]! > 0 ? 1 : -1, over = dist - (side > 0 ? t.wallR : t.wallL)[i]!; if (over < 27 + room && bankAt(v.banks, i * t.ds, side, t.length) > 0.02) return true; if (over < 4 + room && v.rails.some((b) => b.side === side && mod(i * t.ds - b.a, t.length) < b.b - b.a)) return true;
    if (inField(fields, x, z, room + 1.5)) return true; const a = Math.floor(x / C), b = Math.floor(z / C); for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) for (const q of cells.get(`${a + e},${b + f}`) ?? []) if (Math.hypot(q.x - x, q.z - z) < q.r + room) return true; return false;
  };
}
/** Is a spot inside one of the fields, or within `room` metres of it? */
export const inField = (list: readonly Field[], x: number, z: number, room: number): boolean => list.some((c) => { const dx = x - c.x, dz = z - c.z, cs = Math.cos(c.yaw), sn = Math.sin(c.yaw); return Math.abs(dx * cs - dz * sn) < c.w + room && Math.abs(dx * sn + dz * cs) < c.d + room; });
