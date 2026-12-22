/** Turns a list of corners into track nodes: straights joined by eased arcs. Used to draft built-in circuits. Prints JSON.
 * Usage: node --experimental-strip-types tools/layout.ts <halden|nordlys> */
import { trackProblems, buildTrack, type TrackNode, type TrackSpec } from "../src/sim/track.ts";
import { makeLine } from "../src/sim/line.ts";
import { CARS } from "../src/sim/cars.ts";
/** [x, z, corner radius, elevation, banking°, width] */
type P = [number, number, number, number, number, number];
export function layout(pts: P[], gap = 55): TrackNode[] {
  const n = pts.length, out: TrackNode[] = [];
  const seg = pts.map((p, i) => { const a = pts[(i + n - 1) % n]!, b = pts[(i + 1) % n]!; const ux = a[0] - p[0], uz = a[1] - p[1], vx = b[0] - p[0], vz = b[1] - p[1], lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz), cos = (ux * vx + uz * vz) / (lu * lv), half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2, cut = Math.min(p[2] / Math.tan(half), lu * 0.49, lv * 0.49), r = cut * Math.tan(half); return { p, in: [p[0] + (ux / lu) * cut, p[1] + (uz / lu) * cut], out: [p[0] + (vx / lv) * cut, p[1] + (vz / lv) * cut], r, half, turn: Math.PI - 2 * half, left: ux * vz - uz * vx > 0 }; });
  const N = (x: number, z: number, y: number, b: number, w: number) => out.push({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, y: Math.round(y * 100) / 100, b: Math.round(b * 10) / 10, w: Math.round(w * 10) / 10 });
  for (let i = 0; i < n; i++) {
    const s = seg[i]!, q = seg[(i + 1) % n]!, p = s.p, len = s.r * s.turn, k = Math.max(2, Math.ceil(len / 16)), b = s.left ? p[4] : -p[4];
    // Circle centre lies along the bisector.
    const mx = (s.in[0]! + s.out[0]!) / 2 - p[0], mz = (s.in[1]! + s.out[1]!) / 2 - p[1], ml = Math.hypot(mx, mz) || 1, dc = s.r / Math.sin(s.half), cx = p[0] + (mx / ml) * dc, cz = p[1] + (mz / ml) * dc;
    const a0 = Math.atan2(s.in[1]! - cz, s.in[0]! - cx); let da = Math.atan2(s.out[1]! - cz, s.out[0]! - cx) - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    for (let j = 0; j <= k; j++) { const a = a0 + (da * j) / k; N(cx + Math.cos(a) * s.r, cz + Math.sin(a) * s.r, p[3], b * Math.sin((Math.PI * (j + 0.5)) / (k + 1)) ** 0.5, p[5]); }
    const dx = q.in[0]! - s.out[0]!, dz = q.in[1]! - s.out[1]!, L = Math.hypot(dx, dz), m = Math.floor(L / gap); for (let j = 1; j < m; j++) { const t = j / m, e = t * t * (3 - 2 * t); N(s.out[0]! + dx * t, s.out[1]! + dz * t, p[3] + (q.p[3] - p[3]) * e, 0, p[5] + (q.p[5] - p[5]) * t); }
  }
  return out;
}
/** Rolls the list so the lap starts `back` nodes after node `from`. */
const from = (a: TrackNode[], i: number): TrackNode[] => [...a.slice(i), ...a.slice(0, i)];
export const DRAFTS: Record<string, () => TrackSpec> = {
  halden: () => ({ v: 1, id: "halden-docks", name: "Halden Docks", author: "SRL", kind: "street", margin: 1.6, runoff: "tarmac", theme: { time: "rain", setting: "city" }, nodes: from(layout([
    [-420, 300, 26, 0, 0, 12.5], [300, 300, 17, 0, 0, 12.5], [300, 175, 14, 0.5, 0, 11.5], [440, 160, 30, 2, 0, 11.5], [470, -60, 60, 4.5, 2, 12], [360, -230, 45, 4, 2, 12], [150, -190, 22, 2, 0, 11.5], [120, -20, 15, 0, 0, 11], [20, -10, 13, 0, 0, 11], [-10, -200, 38, 1, 0, 11.5], [-230, -260, 70, 2, 3, 12], [-430, -140, 34, 1, 0, 12], [-300, 40, 24, 0, 0, 11.5], [-470, 120, 20, 0, 0, 12]]), 9) }),
  nordlys: () => ({ v: 1, id: "nordlys-ring", name: "Nordlys Ring", author: "SRL", kind: "road", margin: 13, runoff: "gravel", theme: { time: "night", setting: "forest" }, nodes: from(layout([
    [-900, 520, 95, 0, 3, 14], [420, 560, 46, 2, 2, 14], [520, 380, 60, 6, 0, 13.5], [820, 420, 85, 12, 3, 13.5], [1040, 160, 130, 20, 4, 13.5], [900, -240, 170, 30, 5, 13.5], [1080, -520, 60, 36, 3, 13.5], [820, -760, 75, 34, 4, 13.5], [500, -560, 110, 26, 2, 13.5], [240, -640, 90, 24, 2, 13.5], [120, -380, 32, 18, 0, 13], [-60, -420, 28, 16, 0, 13], [-220, -760, 95, 22, 4, 13.5], [-640, -700, 140, 16, 5, 13.5], [-760, -300, 120, 8, 2, 13.5], [-520, -60, 42, 4, 2, 13.5], [-700, 160, 55, 1, 2, 13.5], [-1080, 180, 90, 0, 3, 14]]), 10) }),
};
if (process.argv[1]?.endsWith("layout.ts")) {
  const s = DRAFTS[process.argv[2] ?? "halden"]!(), t = buildTrack(s); console.error(s.name, t.length.toFixed(0), "m", s.nodes.length, "nodes", trackProblems(s), "tightest", (1 / Math.max(...[...t.k].map(Math.abs))).toFixed(1), "m, steepest", (Math.max(...[...t.grade].map(Math.abs)) * 100).toFixed(1), "%"); for (const c of ["gt", "volt", "formula", "proto"]) { const l = makeLine(t, CARS[c]!); console.error(c, l.time.toFixed(1), "s", "min", (Math.min(...l.v) * 3.6).toFixed(0), "max", (Math.max(...l.v) * 3.6).toFixed(0)); } console.log(JSON.stringify(s));
}
