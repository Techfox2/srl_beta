/** Where scenery may stand. Free of the browser, so the tests can check every circuit. */
import { at, type Track } from "../../sim/track.ts";

/** Tells whether a spot is outside every barrier of the lap by at least `room` metres, also where the lap folds back on itself. */
export function clearance(t: Track): (x: number, z: number, room: number) => boolean {
  const step = Math.max(1, Math.round(4 / t.ds)), xs: number[] = [], zs: number[] = [], ws: number[] = [];
  for (let i = 0; i < t.n; i += step) { let w = 0; for (let k = 0; k <= step; k++) { const j = (i + k) % t.n; w = Math.max(w, t.wallL[j]!, t.wallR[j]!); } xs.push(t.px[i]!); zs.push(t.pz[i]!); ws.push(w); }
  return (x, z, room) => { for (let i = 0; i < xs.length; i++) { const dx = x - xs[i]!, dz = z - zs[i]!, r = ws[i]! + room; if (dx * dx + dz * dz < r * r) return false; } return true; };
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
