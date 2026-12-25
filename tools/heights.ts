/**
 * Gives the league's own circuits their hills and writes them back into src/sim/tracks.data.ts.
 * A profile is a list of metres from the start line and heights; the curve between them never swings past them. Straights get more nodes, because a hill needs some.
 *   node --experimental-strip-types tools/heights.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { mod } from "../src/sim/math.ts";
import { buildTrack, type TrackNode, type TrackSpec } from "../src/sim/track.ts";
import { OWN } from "../src/sim/tracks.data.ts";

const HILLS: Record<string, [s: number, y: number][]> = {
  // Over the brow into the first corner, down to the stream, up through the woods, and twice more.
  "fernhallow-park": [[0, 12], [332, 13], [480, 19.5], [590, 22], [704, 18.5], [860, 8.5], [1000, 1.5], [1100, 0.5], [1190, 3.5], [1295, 17], [1400, 27.5], [1530, 32], [1660, 28], [1800, 14.5], [1890, 11], [2040, 13], [2110, 18.5], [2230, 32.5], [2330, 36], [2400, 35], [2520, 24], [2640, 15], [2740, 12.5], [2900, 9], [3030, 11.5], [3190, 21.5], [3320, 21], [3450, 12.5], [3600, 9.5], [3774, 10.8]],
  // The harbour is level. The old town is not.
  "port-vellamy": [[0, 1], [542, 1], [620, 1.8], [736, 9.5], [830, 13.5], [902, 18], [1010, 27], [1150, 33], [1250, 35], [1400, 34.5], [1600, 27], [1790, 17.5], [1900, 20.5], [1990, 18.5], [2106, 10], [2264, 7], [2330, 6.4], [2490, 4], [2570, 3], [2700, 2], [2960, 1], [3040, 1]],
  // A ridge that deserves the word.
  "copperbeck-ridge": [[0, 1], [510, 1], [650, 0.4], [734, 1], [850, 7], [960, 17], [1090, 30], [1200, 44], [1300, 55], [1410, 61], [1530, 63.5], [1640, 57], [1740, 58], [1880, 65], [2040, 67], [2200, 62.5], [2350, 55.5], [2500, 49], [2640, 50.5], [2760, 43], [2890, 32], [3000, 29.5], [3090, 26], [3210, 15.5], [3330, 8], [3500, 5], [3680, 9], [3840, 4], [3950, 1], [4088, 0.6], [4174, 1]],
  // Two flyovers and the ramps to them.
  "halden-docks": [[0, 0], [408, 0], [480, 1], [590, 4.5], [700, 11], [810, 15], [990, 14.5], [1100, 9], [1200, 4.5], [1294, 2], [1450, 0.6], [1600, 1.6], [1720, 6.5], [1870, 12], [1980, 11], [2090, 5], [2200, 1.8], [2300, 0.4], [2460, 0], [2755, 0]],
  // Eighty metres up to where the lights are, and all of it down again.
  "nordlys-ring": [[0, 0.6], [472, 1], [700, 4], [900, 6], [1060, 12], [1200, 22], [1300, 28], [1440, 38], [1590, 42], [1720, 46], [1870, 59], [1990, 69], [2120, 68], [2260, 76], [2400, 88], [2520, 95], [2650, 96], [2800, 90], [2980, 82], [3150, 66], [3300, 50], [3400, 43.5], [3540, 43], [3670, 40], [3760, 31], [3870, 21], [4000, 17.5], [4090, 17.5], [4240, 27], [4400, 38], [4540, 41], [4690, 36], [4820, 26], [4990, 20], [5130, 23], [5250, 19], [5400, 8.5], [5540, 3.6], [5700, 2], [5850, 1], [6100, 0.4], [6556, 0.4]],
};
/** Slopes that never let the curve swing past its points (Fritsch and Carlson), on a closed lap. */
function curve(P: [number, number][], T: number): (s: number) => number {
  const Q = [...P.slice(-3).map(([s, y]) => [s - T, y]), ...P, ...P.slice(0, 3).map(([s, y]) => [s + T, y])] as [number, number][], n = Q.length, h = Q.slice(1).map((q, i) => q[0] - Q[i]![0]), d = Q.slice(1).map((q, i) => (q[1] - Q[i]![1]) / h[i]!), m = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) if (d[i - 1]! * d[i]! > 0) { const a = 2 * h[i]! + h[i - 1]!, b = h[i]! + 2 * h[i - 1]!; m[i] = (a + b) / (a / d[i - 1]! + b / d[i]!); }
  return (s) => { s = mod(s, T); let i = 0; while (i < n - 2 && Q[i + 1]![0] <= s) i++; const t = (s - Q[i]![0]) / h[i]!, u = t * t * (3 - 2 * t); return Q[i]![1] * (1 - u) + Q[i + 1]![1] * u + h[i]! * (t * (1 - t) ** 2 * m[i]! - t * t * (1 - t) * m[i + 1]!); };
}
const FEW = 46, r = (v: number, k: number): number => Math.round(v * k) / k;
const lines = OWN.map((spec): string => {
  const P = HILLS[spec.id]; if (!P) return JSON.stringify(spec); const t = buildTrack(spec), y = curve(P, t.length), soft = (s: number): number => { let a = 0, w = 0; for (let q = -70; q <= 70; q += 5) { const k = Math.exp(-(q * q) / 1900); a += y(s + q) * k; w += k; } return a / w; };
  // Where each node lies on the lap; the lap itself is even.
  let from = 0; const at = spec.nodes.map((q) => { let b = from, bd = Infinity; for (let i = from; i < Math.min(t.n, from + Math.ceil(420 / t.ds)); i++) { const e = (t.px[i]! - q.x) ** 2 + (t.pz[i]! - q.z) ** 2; if (e < bd) { bd = e; b = i; } } from = b; return b * t.ds; }), nodes: TrackNode[] = [];
  spec.nodes.forEach((q, i) => { const a = at[i]!, b = i + 1 < at.length ? at[i + 1]! : t.length + at[0]!, more = Math.ceil((b - a) / FEW) - 1; nodes.push({ ...q, y: r(soft(a), 100) }); for (let k = 1; k <= more; k++) { const s = a + ((b - a) * k) / (more + 1), j = Math.floor(s / t.ds) % t.n; nodes.push({ x: r(t.px[j]!, 10), z: r(t.pz[j]!, 10), y: r(soft(s), 100), b: r((Math.atan(t.bank[j]!) * 180) / Math.PI, 10), w: r(t.hw[j]! * 2, 10) }); } });
  const next: TrackSpec = { ...spec, nodes }, n = buildTrack(next); let up = 0, dn = 0; for (const g of n.grade) { up = Math.max(up, g); dn = Math.min(dn, g); } console.log(spec.id.padEnd(20), `${spec.nodes.length} to ${nodes.length} nodes, ${t.length.toFixed(0)} to ${n.length.toFixed(0)} m, up ${(up * 100).toFixed(1)}%, down ${(dn * 100).toFixed(1)}%, pit ${n.pit ? "yes" : n.noPit}`); return JSON.stringify(next);
});
const file = new URL("../src/sim/tracks.data.ts", import.meta.url), was = readFileSync(file, "utf8"), a = was.indexOf("= [\n") + 4, b = was.indexOf("\n];", a);
writeFileSync(file, was.slice(0, a) + lines.join(",\n") + "," + was.slice(b));
