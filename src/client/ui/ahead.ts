/** What comes next on the road: the corners of a lap, how sharp they are, and which one is due. Free of the browser, for the tests. */
import { bends } from "../../sim/kerbs.ts";
import { clamp, mod } from "../../sim/math.ts";
import type { Track } from "../../sim/track.ts";

export interface Corner {
  /** Metres round the lap: where the road begins to turn, its tightest point, where it is straight again. */ a: number; apex: number; b: number;
  /** 1 to the left, -1 to the right. */ side: 1 | -1; /** Degrees. */ turn: number;
  /** 0: nobody lifts. 1: fast. 2: medium. 3: slow. */ kind: 0 | 1 | 2 | 3;
}
/** v: the speed a good lap has at every sample, m/s. Corners come in the order you meet them. */
export function corners(t: Track, v: Float64Array): Corner[] {
  const top = v.reduce((a, b) => Math.max(a, b), 0), out: Corner[] = [], list: { a: number; b: number; side: 1 | -1; turn: number }[] = [];
  // Two turns the same way with hardly anything between them are one for whoever drives there.
  for (const { a, b, side, turn } of bends(t, 330, 0.07)) { const was = list.at(-1); if (was && was.side === side && (a - was.b) * t.ds < 45) { was.b = b; was.turn += turn; } else list.push({ a, b, side, turn }); }
  for (const q of list) { if (q.turn < 0.14) continue;
    let i = q.a, slow = Infinity; for (let j = q.a; j < q.b; j++) { const w = mod(j, t.n); slow = Math.min(slow, v[w]!); if (Math.abs(t.k[w]!) > Math.abs(t.k[mod(i, t.n)]!)) i = j; } if (t.bowl[mod(i, t.n)]) continue;
    // How much of the speed before it has to go says more than the radius: the same bend is another one for another car.
    let before = 0; for (let j = q.a - Math.round(160 / t.ds); j <= q.a; j++) before = Math.max(before, v[mod(j, t.n)]!);
    out.push({ a: mod(q.a, t.n) * t.ds, apex: mod(i, t.n) * t.ds, b: mod(q.b, t.n) * t.ds, side: q.side, turn: (q.turn * 180) / Math.PI, kind: slow > before * 0.96 && slow > top * 0.5 ? 0 : slow < 33 ? 3 : slow < 52 ? 2 : 1 });
  }
  return out.sort((x, y) => x.a - y.a);
}
/** The next corner that wants something from you, and how many metres are left until it begins. In a corner that is the one after it. */
export function next(list: readonly Corner[], s: number, length: number): { corner: Corner; left: number } | null {
  let best: { corner: Corner; left: number } | null = null; for (const c of list) { if (!c.kind) continue; const left = mod(c.a - s, length); if (!best || left < best.left) best = { corner: c, left }; } return best;
}
/** How much road the map shows, m: more of it the faster you go, and always as far as the next corner if that isn't a kilometre away. */
export const reach = (speed: number, left: number): number => clamp(Math.max(speed * 6.2, left + 110), 230, 950);
/** Long enough that a corner would be a dot on a picture of the whole lap. */
export const follows = (setting: "auto" | "ahead" | "whole" | "off", t: Track, hand: boolean): boolean => setting === "ahead" || (setting === "auto" && t.spec.kind !== "oval" && t.spec.kind !== "kart" && (hand || t.length > 3000));
