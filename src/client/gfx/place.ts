/** Where scenery may stand. Free of the browser, so the tests can check every circuit. */
import { GARAGE, pitU } from "../../sim/pit.ts";
import { loopDiff, mod } from "../../sim/math.ts";
import { at, rollingStart, type Track } from "../../sim/track.ts";
import type { Nearest } from "./near.ts";
import { coverAt, GRASS, FIELD, TOWN, WOOD, type Look, type Place } from "./real.ts";

export type Clear = (x: number, z: number, room: number) => boolean;
/** Tells whether a spot is outside every barrier of the lap, and off the garages, by at least `room` metres, also where the lap folds back on itself. */
export function clearance(t: Track): Clear {
  const step = Math.max(1, Math.round(4 / t.ds)), P = t.pit, C = 48, cells = new Map<number, { x: number; z: number; tx: number; tz: number; l: number; r: number }[]>(), key = (x: number, z: number): number => Math.floor(x / C) * 4096 + Math.floor(z / C); let most = 0;
  for (let i = 0; i < t.n; i += step) { let l = 0, r = 0; for (let k = 0; k <= step; k++) { const j = (i + k) % t.n; l = Math.max(l, t.wallL[j]!); r = Math.max(r, t.wallR[j]!); } if (P) { const u = pitU(t, i * t.ds); if (u > P.a - 14 && u < P.c + 20) { const back = t.hw[i]! + P.front + GARAGE + 1.5; if (P.side > 0) r = Math.max(r, back); else l = Math.max(l, back); } } const k = key(t.px[i]!, t.pz[i]!); (cells.get(k) ?? cells.set(k, []).get(k)!).push({ x: t.px[i]!, z: t.pz[i]!, tx: t.tx[i]!, tz: t.tz[i]!, l, r }); most = Math.max(most, l, r); }
  return (x, z, room) => {
    const n = Math.ceil((most + room) / C), cx = Math.floor(x / C), cz = Math.floor(z / C);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const q of cells.get((cx + a) * 4096 + cz + b) ?? []) { const dx = x - q.x, dz = z - q.z, r = (dz * q.tx - dx * q.tz > 0 ? q.r : q.l) + room; if (dx * dx + dz * dz < r * r) return false; }
    return true;
  };
}
/** One block of a grandstand, 24 m wide: its middle and which way it is turned. */
export interface Stand { x: number; y: number; z: number; r: number }
/** Grandstands on the main straight and wherever the outside of a slow corner has room; around a speedway they go on for longer. */
export function standSpots(t: Track, clear: Clear, skip: (i: number, x: number, z: number) => boolean = () => false): Stand[] {
  const out: Stand[] = [], used: number[] = [], P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, bowl = t.bowl, back = Math.round(60 / t.ds);
  const tryAt = (s: number, side: number): void => {
    const j = Math.floor(mod(s, t.length) / t.ds) % t.n; at(t, s, side * ((side > 0 ? t.wallR : t.wallL)[j]! + 13), P);
    if (bowl[j] ? bowl[j] !== side : Math.abs(t.k[j]!) > 0.0025) return; if (!clear(P.x, P.z, 9) || skip(j, P.x, P.z) || used.some((u) => Math.abs(loopDiff(u, s * 1, t.length)) < 23 && u * side > 0)) return;
    used.push(s * side || 0.01 * side); out.push({ x: P.x, y: P.y - (bowl[j] ? 2.2 : 0.2), z: P.z, r: Math.atan2(-P.tz * side, P.tx * side) });
  };
  const span = rollingStart(t) ? 0.18 : Math.min(0.045, 260 / t.length); for (let s = -t.length * span; s < t.length * span; s += 24.5) { tryAt(s, 1); tryAt(s, -1); }
  for (let i = 0; i < t.n; i += Math.round(24.5 / t.ds)) { const k = t.k[mod(i - back, t.n)]!; if (!bowl[i] && Math.abs(k) > 0.012 && out.length < 46) tryAt(i * t.ds, k > 0 ? 1 : -1); }
  return out;
}
/** Tells whether a spot is under the roof of a stand, or within `room` metres of one. */
export const inStand = (list: readonly Stand[], x: number, z: number, room: number): boolean => list.some((q) => { const c = Math.cos(q.r), n = Math.sin(q.r), dx = x - q.x, dz = z - q.z, a = dx * c - dz * n, b = dx * n + dz * c; return Math.abs(a) < 12.3 + room && b > -6 - room && b < 8 + room; });

export interface Tree { x: number; z: number; /** Width of the crown and height, m. */ w: number; h: number; /** 0 broadleaf, 1 conifer, 2 bush, 3 palm. */ kind: number; turn: number; tone: number }
const WANT: Record<string, number> = { forest: 6400, plain: 1900, coast: 900 };
/** Trees for a setting: denser near the barrier, never with a branch over it. `grove` thins them out into clumps. */
export function woods(t: Track, setting: string, rnd: () => number, detail: number, stands: readonly Stand[] = [], grove: (x: number, z: number) => boolean = () => true): Tree[] {
  const want = (WANT[setting] ?? 0) * detail, out: Tree[] = [], clear = clearance(t), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
  for (let i = 0; i < want * 5 && out.length < want; i++) {
    const j = Math.floor(rnd() * t.n), side = rnd() < 0.5 ? -1 : 1, far = rnd() ** 1.6 * 250, kind = setting === "forest" ? (rnd() < 0.55 ? 1 : rnd() < 0.7 ? 0 : 2) : rnd() < 0.6 ? 0 : 2, h = (kind === 1 ? 12 : kind === 2 ? 5.5 : 9.5) * (0.7 + rnd() * 0.7), w = h * (kind === 1 ? 0.6 : 1), turn = rnd() * 3.14, tone = 0.6 + rnd() * 0.6, d = side * ((side > 0 ? t.wallR : t.wallL)[j]! + w / 2 + 3 + far);
    at(t, j * t.ds, d, P); if (Math.min(j, t.n - j) * t.ds < t.length * 0.05 && Math.abs(d) < 60) continue; if (!clear(P.x, P.z, w / 2 + 2) || inStand(stands, P.x, P.z, w / 2 + 1) || !grove(P.x, P.z)) continue;
    out.push({ x: P.x, z: P.z, w, h, kind, turn, tone });
  }
  return out;
}

/** Trees of a real place: woods where the map has woods, thick beside the road and thinner behind, and the single ones it knows by name. */
export function realWoods(t: Track, p: Place, look: Look, rnd: () => number, detail: number, clear: Clear, taken: (x: number, z: number, room: number) => boolean, nearest: Nearest): Tree[] {
  const out: Tree[] = [], S = 9, x0 = p.near.x0, z0 = p.near.z0, nx = Math.floor((p.cover.nx * p.cover.cell) / S), nz = Math.floor((p.cover.nz * p.cover.cell) / S), most = 15000 * detail, wait: [number, () => void][] = [];
  const one = (x: number, z: number, dist: number, kind: number, big: number, room = 0): void => {
    const grow = kind === 1 ? 14 : kind === 2 ? 4.2 : kind === 3 ? 9 : 11, h = grow * big * (0.72 + rnd() * 0.6), w = h * (kind === 1 ? 0.6 : kind === 3 ? 0.62 : 1), turn = rnd() * 3.14, tone = 0.6 + rnd() * 0.6;
    wait.push([dist, () => { if (clear(x, z, w / 2 + 1.2) && !taken(x, z, room)) out.push({ x, z, w, h, kind, turn, tone }); }]);
  };
  for (let i = 0; i < p.trees.length; i += 2) { const x = p.trees[i]!, z = p.trees[i + 1]!, d = nearest(x, z)[1]; one(x, z, d * 0.5, rnd() < look.palms ? 3 : rnd() < look.pines * 0.4 ? 1 : 0, 0.8); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + rnd()) * S, z = z0 + (j + rnd()) * S, c = coverAt(p, x, z), wood = c === WOOD; if (!wood && c !== GRASS && c !== FIELD && c !== TOWN) continue;
    const [k, dist] = nearest(x, z), d = dist - Math.max(t.wallL[k]!, t.wallR[k]!); if (d > 520) continue;
    const share = wood ? (d < 30 ? 1 : d < 70 ? 0.75 : d < 140 ? 0.45 : d < 260 ? 0.2 : 0.09) : (c === TOWN ? 0.012 : c === FIELD ? 0.05 : 0.022) * (d < 160 ? 1 : 0.4); if (rnd() > share) continue;
    const r = rnd(), kind = wood ? (r < look.pines ? 1 : d < 40 && r > 0.86 ? 2 : 0) : c === TOWN && rnd() < look.palms ? 3 : c === FIELD && r < 0.7 ? 2 : r < look.pines * 0.5 ? 1 : r < 0.6 ? 0 : 2; one(x, z, d, kind, wood ? 1 + Math.min(0.35, d / 500) : 0.85, wood ? 1 : 3);
    // A second, lower row right behind the barrier hides the bare trunks.
    if (wood && d < 45 && rnd() < 0.5) one(x + rnd() * 5, z + rnd() * 5, d, 2, 0.9, 1);
  }
  wait.sort((a, b) => a[0] - b[0]); for (const [, put] of wait) { if (out.length >= most) break; put(); } return out;
}
