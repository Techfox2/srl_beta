/** Finds the piece of road next to any point of the land, fast enough to ask for every corner of the ground, and where the lap crosses over itself. */
import { loopDiff, mod } from "../../sim/math.ts";
import { at, locate, newLoc, type Track } from "../../sim/track.ts";

export type Nearest = (x: number, z: number) => [index: number, distance: number];
/** Squares of 64 m, each with every piece of road that can be the nearest to a point in it. `skip` leaves out bridges: the land belongs to the road below. */
export function nearestTo(t: Track, pad: number, skip?: (i: number) => boolean): Nearest {
  const step = Math.max(1, Math.round(6 / t.ds)), C = 64, half = (C / 2) * Math.SQRT2, B = t.bounds, x0 = B.minX - pad, z0 = B.minZ - pad, nx = Math.ceil((B.maxX - B.minX + 2 * pad) / C) + 1, nz = Math.ceil((B.maxZ - B.minZ + 2 * pad) / C) + 1, lists: (Int32Array | null)[] = new Array(nx * nz).fill(null), all: number[] = [];
  for (let i = 0; i < t.n; i += step) if (!skip?.(i)) all.push(i);
  const list = (i: number, j: number): Int32Array => {
    const k = j * nx + i, had = lists[k]; if (had) return had; const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C, d = new Float32Array(all.length); let m = Infinity;
    for (let q = 0; q < all.length; q++) { const s = all[q]!; d[q] = Math.hypot(t.px[s]! - x, t.pz[s]! - z); m = Math.min(m, d[q]!); }
    return (lists[k] = Int32Array.from(all.filter((_, q) => d[q]! <= m + 2 * half)));
  };
  return (x, z) => {
    const i = Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / C))), j = Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / C))); let b = 0, bd = Infinity;
    for (const s of list(i, j)) { const d = (t.px[s]! - x) ** 2 + (t.pz[s]! - z) ** 2; if (d < bd) { bd = d; b = s; } }
    return [b, Math.sqrt(bd)];
  };
}

export interface Crossing { /** The bridge: its first sample and how many. */ a: number; n: number; /** The road below. */ low: number }
/** Where the lap passes over itself. The bridge reaches far enough past the barriers below for the ground to come up. */
export function crossings(t: Track): Crossing[] {
  const step = Math.max(1, Math.round(8 / t.ds)), found: { up: number; low: number; d: number }[] = [];
  for (let i = 0; i < t.n; i += step) for (let j = i + step; j < t.n; j += step) {
    const d = Math.hypot(t.px[i]! - t.px[j]!, t.pz[i]! - t.pz[j]!); if (d > 7 || Math.abs(t.py[i]! - t.py[j]!) < 5 || Math.abs(loopDiff(i, j, t.n)) * t.ds < 60) continue;
    const up = t.py[i]! > t.py[j]! ? i : j, low = up === i ? j : i, had = found.find((q) => Math.abs(loopDiff(q.up, up, t.n)) * t.ds < 60); if (!had) found.push({ up, low, d }); else if (d < had.d) Object.assign(had, { up, low, d });
  }
  const P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, loc = newLoc();
  return found.map(({ up, low }) => {
    const over = (i: number): boolean => [-t.wallL[i]!, 0, t.wallR[i]!].some((d) => { at(t, i * t.ds, d, P); loc.i = low; locate(t, P.x, P.z, loc); return Math.abs(loc.d) < (loc.d > 0 ? t.wallR : t.wallL)[loc.i]! + 14; });
    let a = 0, b = 0; while (a < 60 && over(mod(up - a - 1, t.n))) a++; while (b < 60 && over(mod(up + b + 1, t.n))) b++; return { a: mod(up - a, t.n), n: a + b, low };
  });
}
export const onBridge = (t: Track, c: Crossing[], i: number): boolean => c.some((q) => mod(i - q.a, t.n) <= q.n);
