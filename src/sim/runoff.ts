/** Run-off: where a circuit has tarmac beside the road instead of grass or stones, and how far away the barrier stands there. */
import { bends } from "./kerbs.ts";
import { clamp, mod, smooth } from "./math.ts";
import type { Track, TrackSpec } from "./track.ts";

/** Metres round the lap from a to b, on the left or the right, `deep` metres from the road to the barrier. Paint: long stripes in the circuit's colours. */
type Area = readonly [side: "L" | "R", a: number, b: number, deep: number, what?: "stones" | "paint" | "grass"];
/** The well-known ones of the real circuits, judged by photos and maps. Metres are those of the lap in the game. */
const AREAS: Record<string, readonly Area[]> = {
  francorchamps: [["L", 205, 430, 22], ["L", 860, 978, 12, "grass"], ["L", 975, 1235, 27, "paint"], ["R", 985, 1150, 14, "grass"], ["R", 1185, 1345, 17, "stones"], ["L", 2215, 2350, 24], ["R", 2345, 2480, 17], ["L", 2470, 2620, 18, "stones"], ["L", 2860, 3100, 20, "stones"], ["R", 3630, 4090, 25], ["L", 4300, 4490, 19], ["R", 4495, 4660, 17], ["L", 4750, 4930, 19, "stones"], ["L", 4970, 5170, 17], ["R", 5985, 6215, 21], ["L", 6545, 6650, 22]],
  monza: [["L", 545, 655, 24], ["R", 640, 760, 15], ["L", 1050, 1360, 18, "stones"], ["R", 1775, 1872, 21], ["L", 1862, 1960, 13], ["L", 2150, 2370, 20, "stones"], ["L", 2520, 2660, 20, "stones"], ["R", 3590, 3700, 21, "stones"], ["L", 3690, 3815, 17], ["R", 3805, 3980, 15], ["L", 4760, 5230, 25]],
  silverstone: [["L", 225, 430, 24], ["R", 440, 600, 18], ["L", 700, 860, 20], ["R", 850, 1030, 20], ["R", 1055, 1210, 17], ["R", 1740, 1965, 25], ["L", 1950, 2215, 22, "stones"], ["L", 2300, 2560, 18], ["L", 2880, 3110, 28], ["R", 3455, 3565, 20], ["L", 3550, 3690, 20], ["R", 3685, 3840, 20], ["L", 3825, 4020, 24], ["R", 4020, 4170, 20], ["L", 4805, 5085, 26], ["R", 5330, 5445, 20], ["L", 5430, 5720, 24]],
  spielberg: [["L", 280, 440, 26], ["L", 1200, 1345, 28], ["L", 2000, 2400, 23], ["R", 2490, 2760, 18, "stones"], ["R", 2815, 3040, 18, "stones"], ["L", 3575, 3780, 21], ["L", 3815, 3980, 22]],
  suzuka: [["L", 340, 690, 19, "stones"], ["R", 770, 900, 14], ["R", 1030, 1190, 16, "stones"], ["L", 1185, 1400, 18, "stones"], ["L", 1970, 2060, 14], ["L", 2125, 2250, 17, "stones"], ["R", 2560, 2710, 19], ["R", 3455, 3860, 19, "stones"], ["R", 4635, 4870, 22], ["L", 5030, 5150, 22]],
  zandvoort: [["L", 215, 440, 20, "stones"], ["L", 595, 725, 14, "stones"], ["L", 1525, 1810, 18, "stones"], ["L", 1920, 2330, 18, "stones"], ["R", 2345, 2590, 15], ["L", 2990, 3090, 20], ["R", 3070, 3215, 14], ["L", 3390, 3560, 17, "stones"]],
  saopaulo: [["R", 215, 395, 22], ["L", 385, 480, 16], ["R", 470, 770, 14], ["R", 1290, 1470, 23], ["R", 1490, 1680, 15], ["L", 1930, 2215, 18], ["L", 2240, 2375, 16], ["R", 2360, 2550, 15], ["L", 2560, 2810, 15], ["R", 2830, 3090, 15], ["R", 3170, 3310, 17]],
  imola: [["R", 385, 500, 22], ["L", 485, 590, 16, "stones"], ["L", 1115, 1250, 18, "stones"], ["R", 1385, 1570, 19, "stones"], ["R", 2020, 2180, 18, "stones"], ["L", 2570, 2660, 16, "stones"], ["L", 3060, 3130, 19], ["R", 3835, 3965, 20], ["R", 3960, 4100, 18, "stones"]],
};
/** Circuits as they were, or on old roads: no strip of tarmac beside the corners. */
const OLD = new Set(["nordschleife", "monza10", "bathurst"]);
const code = { stones: 1, grass: 2, paint: 3 } as const;
/** Before the barriers are settled: how far out they stand where the list says so. Returns null where it says nothing. */
export function depths(spec: TrackSpec, length: number, n: number): [Float64Array, Float64Array] | null {
  const A = AREAS[spec.id]; if (!A) return null; const L = new Float64Array(n), R = new Float64Array(n), ds = length / n;
  for (const [side, a, b, deep] of A) { const w = side === "L" ? L : R, m = Math.min(45, (b - a) * 0.35); for (let s = a; s <= b; s += ds) { const j = mod(Math.round(s / ds), n); w[j] = Math.max(w[j]!, deep * smooth(-m * 0.6, m, s - a) * smooth(-m * 0.6, m, b - s)); } }
  return [L, R];
}
/** Then what lies there. `runL` and `runR` say how many metres from the road are tarmac, `soilL` and `soilR` what comes otherwise: 0 as usual, 1 stones, 2 grass, 3 painted tarmac. */
export function layRunoff(t: Track): void {
  const { n, ds, spec } = t; if (spec.kind !== "road") return;
  // Where cars run wide there is a strip of tarmac first, on every circuit of today.
  if (!OLD.has(spec.id)) for (const c of bends(t, 160, 0.5)) { const run = c.side > 0 ? t.runR : t.runL, wide = 6.5 * clamp((c.turn - 0.3) / 0.6, 0.55, 1), a = c.a - 25 / ds, b = c.b + clamp(30 + c.r * 0.3, 35, 70) / ds; for (let i = Math.floor(a); i <= b; i++) { const j = mod(i, n); run[j] = Math.max(run[j]!, wide * smooth(0, 14 / ds, i - a) * smooth(0, 22 / ds, b - i)); } }
  for (const [side, a, b, deep, what] of AREAS[spec.id] ?? []) { const L = side === "L", run = L ? t.runL : t.runR, soil = L ? t.soilL : t.soilR, wall = L ? t.wallL : t.wallR; for (let s = a; s <= b; s += ds) { const j = mod(Math.round(s / ds), n), full = wall[j]! - t.hw[j]! + 1; if (what === "stones" || what === "grass") { if (soil[j]! !== 3) soil[j] = code[what]; continue; } /* Its edges run in at a slant, like laid tarmac does. */ run[j] = Math.max(run[j]!, full * smooth(0, deep * 0.9, s - a) * smooth(0, deep * 1.4, b - s)); if (what) soil[j] = code[what]; } }
}
