/** Colours, liveries, numbers and trackside brands. All fictional. Palette carried over from CFT Academy. */
import * as THREE from "three";
import { lean } from "../path.ts";
import { rng } from "../../sim/math.ts";

export const PAL = { ink: "#0b0c12", panel: "#272931", red: "#671109", yellow: "#fcf551", teal: "#5cc2b0", cyan: "#75e8f1", peri: "#9082f7", pink: "#d35faa", purple: "#ba32c6", grey: "#cfc5c1" } as const;
export const SPLASH = [PAL.yellow, PAL.cyan, PAL.pink, PAL.teal, PAL.peri, PAL.purple];

/** pattern: car and suit. design: helmet. finish: 0 gloss, 1 matt, 2 metallic. */
export interface Look { /** Somebody the computer drives. */ hired?: boolean; a: string; b: string; c: string; pattern: number; num: number; helmet: string; helmet2: string; finish: number; design?: number; visor?: number; /** Paid names instead of the team's own boards: atlas cells for the three places on the car. */ ads?: [number, number, number]; /** Borrowed kit: no names, no numbers, no belts. */ plain?: boolean; /** Which of the bodies of its class the car wears. */ body?: number }
export const PATTERNS = ["Plain", "Sweep", "Three lines", "Split", "Chevron", "Halftone", "Shards", "Hoops"];
export const DESIGNS = ["Plain", "Stripes", "Flash", "Halo", "Halves", "Arrows", "Splash", "Wings"]; export const FINISHES = ["Gloss", "Matt", "Metallic"]; export const VISORS = ["Smoke", "Blue", "Gold", "Ruby", "Green"];
/** Paints that hold up under floodlights: deep bases, one bright partner. */
const BASES = ["#101219", "#e9e6df", "#8c1410", "#10285a", "#0f4a43", "#2b2d36", "#d9d23a", "#40249a", "#7e1d6d", "#b9b4ae", "#0c6e86", "#c8541a", "#17171c", "#1e5f2f", "#f0efe9"];
const BRIGHT = ["#fcf551", "#75e8f1", "#d35faa", "#5cc2b0", "#9082f7", "#f0efe9", "#ff6a2b", "#ba32c6", "#e23a2e", "#101219"];
export function aiLook(seed: number, num: number): Look {
  const r = rng(seed * 7919 + 17), pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const a = pick(BASES); let b = pick(BRIGHT), c = pick(BRIGHT);
  while (b === a) b = pick(BRIGHT);
  while (c === b) c = pick(BRIGHT);
  return { hired: true, a, b, c, pattern: 1 + Math.floor(r() * 7), num, helmet: pick(BRIGHT), helmet2: pick(BASES), finish: r() < 0.25 ? 1 : 0, design: 1 + Math.floor(r() * 7), visor: Math.floor(r() * 5), body: Math.floor(r() * 3) };
}

export const BRANDS = ["HALDEN", "Kestrel Oil", "VANTRY", "Quillon", "OSTVALD", "Pell & Marsh", "NORRLYS", "Brennvik", "ILVANE", "Tarn Tyres", "MERIDIAN", "Copperbeck", "SRL", "Fennimore", "AUREL", "CFT RACING"];
/** Names that only ever appear on a car, for the drivers they pay. */
/** The last of the number cells belongs to one car alone. */
export const SAFETY_CELL = 40;
const PAID = ["HALFTIME", "FUTUREPATH", "PIGEON POST", "GRAN'S VESTS", "LUMBRA", "DINGLEY"], NUMBERS = 41;
/** Atlas cell for a sponsor's name; without one, a cell that stays empty. */
/** Who pays for a rival out in the world, where no league stands on the windscreen. */
export const teamAds = (num: number): [number, number, number] => [48 + (num * 7) % 12, 48 + (num * 7 + 5) % 12, 48 + (num * 7 + 10) % 12];
export const adCell = (mark?: string): number => { const p = mark ? PAID.indexOf(mark) : -1, b = mark ? BRANDS.indexOf(mark) : -1; return p >= 0 ? NUMBERS + 1 + p : b >= 0 ? 48 + b : NUMBERS; };
/** For a phone at half the size: a quarter of the work, and nobody gets that close. */ const HALF = lean ? 0.5 : 1;
export const CELL_W = 256 * HALF, CELL_H = 128 * HALF; const REACH = 14 * HALF;
let atlas: { tex: THREE.DataTexture; data: Uint8Array; pen: CanvasRenderingContext2D } | null = null;
/** 8 x 8 cells holding distances to the outline of each word, so that edges stay sharp however close you get. 0-39 numbers, 40 the safety car, 41 stays empty, 42-47 paid names, 48-63 brands. */
export function decalAtlas(): NonNullable<typeof atlas> {
  if (atlas) return atlas;
  const c = document.createElement("canvas"); c.width = CELL_W; c.height = CELL_H; const pen = c.getContext("2d", { willReadFrequently: true })!, data = new Uint8Array(CELL_W * CELL_H * 64);
  const tex = new THREE.DataTexture(data, CELL_W * 8, CELL_H * 8, THREE.RedFormat); tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.unpackAlignment = 1; atlas = { tex, data, pen };
  BRANDS.forEach((b, i) => stamp(48 + i, b, i % 2 ? 700 : 900, 82)); PAID.forEach((b, i) => stamp(NUMBERS + 1 + i, b, 900, 82)); stamp(SAFETY_CELL, "SAFETY CAR", 900, 82); return atlas;
}
function stamp(cell: number, text: string, weight: number, size: number): void {
  const { pen: x, data, tex } = atlas!; x.clearRect(0, 0, CELL_W, CELL_H); x.textAlign = "center"; x.textBaseline = "alphabetic"; x.fillStyle = "#fff"; let s = size * HALF;
  const set = () => { x.font = `italic ${weight} ${s}px "Archivo Variable", "Archivo", "Arial Black", sans-serif`; (x as unknown as { fontStretch: string }).fontStretch = "expanded"; }; set(); while (s > 12 && x.measureText(text).width > CELL_W - REACH * 2) { s -= 2; set(); }
  const m = x.measureText(text); x.fillText(text, CELL_W / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, CELL_H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const a = x.getImageData(0, 0, CELL_W, CELL_H).data, d = distances(a, CELL_W, CELL_H, REACH), ox = (cell % 8) * CELL_W, oy = (7 - (cell >> 3)) * CELL_H; for (let y = 0; y < CELL_H; y++) data.set(d.subarray(y * CELL_W, (y + 1) * CELL_W), (oy + CELL_H - 1 - y) * CELL_W * 8 + ox); tex.needsUpdate = true;
}
/** Signed distance to the outline of an anti-aliased mask (alpha channel of RGBA). 128 is the edge, brighter is inside. */
export function distances(rgba: ArrayLike<number>, w: number, h: number, reach: number): Uint8Array {
  const n = w * h, far = 1e6, o = new Float64Array(n), q = new Float64Array(n), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const a = rgba[i * 4 + 3]! / 255; o[i] = a >= 1 ? 0 : a <= 0 ? far : Math.max(0, 0.5 - a) ** 2; q[i] = a >= 1 ? far : a <= 0 ? 0 : Math.max(0, a - 0.5) ** 2; }
  edt(o, w, h); edt(q, w, h); for (let i = 0; i < n; i++) out[i] = Math.max(0, Math.min(255, 128 - ((Math.sqrt(o[i]!) - Math.sqrt(q[i]!)) / reach) * 127)); return out;
}
/** Exact squared distance transform (Felzenszwalb and Huttenlocher), columns then rows. */
function edt(g: Float64Array, w: number, h: number): void {
  const m = Math.max(w, h), f = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  const line = (at: number, step: number, n: number) => {
    for (let i = 0; i < n; i++) f[i] = g[at + i * step]!; let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let i = 1; i < n; i++) { let s = 0; do { const r = v[k]!; s = (f[i]! - f[r]! + i * i - r * r) / (i - r) / 2; } while (s <= z[k]! && --k > -1); k++; v[k] = i; z[k] = s; z[k + 1] = Infinity; }
    k = 0; for (let i = 0; i < n; i++) { while (z[k + 1]! < i) k++; const r = v[k]!; g[at + i * step] = f[r]! + (i - r) * (i - r); }
  };
  for (let x = 0; x < w; x++) line(x, w, h); for (let y = 0; y < h; y++) line(y * w, 1, w);
}
const cells = new Map<number, number>();
/** The number nobody has asked for the longest makes room for a new one, so a car on the grid never loses its own. */
export function numberCell(num: number): number {
  const known = cells.get(num); if (known !== undefined) { cells.delete(num); cells.set(num, known); return known; }
  decalAtlas(); let i = cells.size; if (i >= SAFETY_CELL) { const [old, cell] = cells.entries().next().value!; cells.delete(old); i = cell; }
  cells.set(num, i); stamp(i, String(num), 900, 130); return i;
}
