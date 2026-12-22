/** Where scenery may stand. Free of the browser, so the tests can check every circuit. */
import { GARAGE, pitU } from "../../sim/pit.ts";
import { at, type Track } from "../../sim/track.ts";

/** Tells whether a spot is outside every barrier of the lap, and off the garages, by at least `room` metres, also where the lap folds back on itself. */
export function clearance(t: Track): (x: number, z: number, room: number) => boolean {
  const step = Math.max(1, Math.round(4 / t.ds)), at: { x: number; z: number; tx: number; tz: number; l: number; r: number }[] = [], P = t.pit;
  for (let i = 0; i < t.n; i += step) { let l = 0, r = 0; for (let k = 0; k <= step; k++) { const j = (i + k) % t.n; l = Math.max(l, t.wallL[j]!); r = Math.max(r, t.wallR[j]!); } if (P) { const u = pitU(t, i * t.ds); if (u > P.a - 14 && u < P.c + 20) { const back = t.hw[i]! + P.front + GARAGE + 1.5; if (P.side > 0) r = Math.max(r, back); else l = Math.max(l, back); } } at.push({ x: t.px[i]!, z: t.pz[i]!, tx: t.tx[i]!, tz: t.tz[i]!, l, r }); }
  return (x, z, room) => { for (const q of at) { const dx = x - q.x, dz = z - q.z, r = (dz * q.tx - dx * q.tz > 0 ? q.r : q.l) + room; if (dx * dx + dz * dz < r * r) return false; } return true; };
}
export interface Tree { x: number; z: number; /** Width of the crown and height, m. */ w: number; h: number; /** 0 broadleaf, 1 conifer, 2 bush. */ kind: number; turn: number; tone: number }
const WANT: Record<string, number> = { forest: 2600, plain: 700, coast: 340 };
/** Trees for a setting: denser near the barrier, never with a branch over it. `grove` thins them out into clumps. */
export function woods(t: Track, setting: string, rnd: () => number, detail: number, grove: (x: number, z: number) => boolean = () => true): Tree[] {
  const want = (WANT[setting] ?? 0) * detail, out: Tree[] = [], clear = clearance(t), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
  for (let i = 0; i < want * 5 && out.length < want; i++) {
    const j = Math.floor(rnd() * t.n), side = rnd() < 0.5 ? -1 : 1, far = rnd() ** 1.6 * 250, kind = setting === "forest" ? (rnd() < 0.55 ? 1 : rnd() < 0.7 ? 0 : 2) : rnd() < 0.6 ? 0 : 2, h = (kind === 1 ? 12 : kind === 2 ? 5.5 : 9.5) * (0.7 + rnd() * 0.7), w = h * (kind === 1 ? 0.6 : 1), turn = rnd() * 3.14, tone = 0.6 + rnd() * 0.6, d = side * ((side > 0 ? t.wallR : t.wallL)[j]! + w / 2 + 3 + far);
    at(t, j * t.ds, d, P); if (Math.min(j, t.n - j) * t.ds < t.length * 0.05 && Math.abs(d) < 60) continue; if (!clear(P.x, P.z, w / 2 + 2) || !grove(P.x, P.z)) continue;
    out.push({ x: P.x, z: P.z, w, h, kind, turn, tone });
  }
  return out;
}
