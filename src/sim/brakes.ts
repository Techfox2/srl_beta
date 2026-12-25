/** Where the boards before a corner stand. They count the metres to the point where the road begins to turn, whatever car goes by. */
import { clamp, mod } from "./math.ts";
import type { Track } from "./track.ts";

export interface Mark { /** Metres round the lap. */ s: number; /** 200, 150, 100 or 50 metres to go. */ m: number; /** The corner turns this way: 1 left, -1 right. */ turn: 1 | -1 }
/** v is the speed the road allows at every sample. Boards stand wherever at least 45 km/h have to go. */
export function brakingMarks(t: Track, v: Float64Array): Mark[] {
  const { n, ds, k } = t, out: Mark[] = [], far = Math.round(420 / ds); let from = 0; for (let i = 1; i < n; i++) if (v[i]! < v[from]!) from = i;
  for (let q = 0; q < n; ) {
    const i = (from + q) % n; if (v[(i + 1) % n]! >= v[i]!) { q++; continue; }
    // Down to the slowest point of this braking; a short breath in between does not end it.
    let low = q, w = q; while (w - low < 14 / ds && w - q < far && w < n + 20) { w++; if (v[(from + w) % n]! < v[(from + low) % n]!) low = w; }
    const top = v[i]!, drop = top - v[(from + low) % n]!; if (drop < 12.5 || t.bowl[(from + low) % n]) { q = Math.max(q + 1, low); continue; }
    const bend = Math.abs(k[(from + low) % n]!), lim = clamp(bend * 0.4, 0.0035, 0.012), side = Math.sign(k[(from + low) % n]!) || 1; let a = low; while (a > q && Math.abs(k[(from + a) % n]!) > lim && Math.sign(k[(from + a) % n]!) === side) a--;
    const turnIn = from + a, room = (a - q) * ds;
    for (const m of [200, 150, 100, 50]) { if (m === 200 ? drop < 48 : m === 150 ? drop < 34 : m === 100 ? drop < 18 && room < 45 : false) continue; const j = mod(turnIn - Math.round(m / ds), n); /* Not in the middle of the corner before. */ if (t.bowl[j] || (Math.abs(k[j]!) > 0.011 && m > 50)) continue; out.push({ s: j * ds, m, turn: side as 1 | -1 }); }
    q = Math.max(q + 1, low);
  }
  return out;
}
