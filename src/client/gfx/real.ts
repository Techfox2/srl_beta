/**
 * Real places: ground heights, what covers the ground, building outlines and trees around the real circuits, as open maps
 * and surveys know them (see CREDITS.md). The files are made by tools/places and fetched when a circuit is opened.
 */
import { bytesOf } from "../bytes.ts";
import { inflate } from "./carfile.ts";
import type { Realm } from "../../sim/track.ts";
import type { Mood } from "./env.ts";
import { airOver } from "./realm.ts";
import { loadPictures } from "./pictures.ts";

/** What a patch of ground is. From WATER on, the number tells which body of water. */
export const GRASS = 0, WOOD = 1, TOWN = 2, SAND = 3, FIELD = 4, PAVED = 5, ROCK = 6, WATER = 8;
/** How a building looks. BALL is a globe, STAND a grandstand. */
export const ANY = 0, FLATS = 1, HOUSE = 2, HOTEL = 3, OFFICE = 4, HALL = 5, CHURCH = 6, BALL = 7, STAND = 8;
export interface Building { /** Corners in turn, x and z. */ p: Float32Array; /** Metres. */ h: number; style: number; /** Height it floats at, over a tunnel; 0 for all that stand on the ground. */ lift: number }
export interface Grid { cell: number; nx: number; nz: number; x0: number; z0: number; h: Float32Array }
export interface Place {
  near: Grid; /** The country round about, coarse. */ far: Grid; cover: { cell: number; nx: number; nz: number; data: Uint8Array };
  /** Level of each body of water, and which of them is the sea (-1: none). */ water: number[]; sea: number;
  buildings: Building[]; /** x and z in turn. */ trees: Float32Array; /** Stretches under a roof, metres round the lap, for each circuit here. */ tunnels: Record<string, [number, number][]>;
}
interface Head { near: number[]; far: number[]; cover: number[]; water: number[]; sea: number; buildings: [number, number]; trees: number; tunnels: Record<string, [number, number][]> }

/** What a place is made of, in colours, and what grows and floats there. */
export interface Look {
  walls: string[]; roofs: string[]; /** Share of small houses with a pitched roof, of towers all in glass, of windows with shutters. */ pitched: number; glass: number; shutters: number;
  grass: string; wood: string; town: string; sand: string; field: string; paved: string; rock: string; /** The country beyond: low land, high land, and how much of it is built over. */ far: [string, string]; sprawl: number;
  /** Share of conifers in the woods, and of palms among the trees of the town. */ pines: number; palms: number; boats: number; /** Signs and lights on the hotels, 0 to 1. */ neon: number; water: string;
  /** Wall tops and signs, and the second colour beside it. */ accent: string; accent2: string;
  /** Colours of the kerbs, one block after the other. Left out: accent and white. */ kerb?: string[]; /** Length of a block, m. */ block?: number; /** 0: all blocks alike. Up to 0.5: some long, some short. */ uneven?: number; /** The painted or artificial ground behind them. */ rim?: string; /** The long stripes on painted run-off. */ run?: [string, string, string];
}
/** What nearly every circuit in the world has. */
const RED = ["#c4241c", "#ece8dd"];
const PLAIN: Look = { walls: ["#d6d0c2", "#c7b89c", "#b4b0a6", "#d9c8a6", "#a89a88", "#cfcac0"], roofs: ["#5a463c", "#4a4c52", "#7c4a38"], pitched: 0.9, glass: 0.3, shutters: 0, grass: "#3a4c20", wood: "#1c2a12", town: "#4b4a46", sand: "#94805a", field: "#5d5a30", paved: "#505156", rock: "#5d574e", far: ["#3a4a24", "#2f4020"], sprawl: 0.15, pines: 0.3, palms: 0, boats: 0, neon: 0, water: "#0a2530", accent: "#c4241c", accent2: "#e8e4da" };
const LOOKS: Record<string, Partial<Look>> = {
  monaco: { kerb: RED, walls: ["#d9c7a4", "#e3d6bd", "#d8b08c", "#cfae7c", "#e8e0d0", "#c98f72"], roofs: ["#9a5b40", "#8a8378", "#a66a4a"], pitched: 0.5, glass: 0.2, shutters: 0.55, field: "#5a5c34", far: ["#5d6246", "#7a776c"], sprawl: 0.6, palms: 0.45, pines: 0.35, boats: 130, water: "#0b3a4e", rock: "#8a8272" },
  macau: { kerb: RED, accent: "#12803c", accent2: "#e8b820", walls: ["#c9c4b8", "#b8b2a4", "#d6cdb6", "#a9b2b0", "#c7a98f", "#d9d9d2"], roofs: ["#6a6d70", "#75706a"], pitched: 0, glass: 0.5, wood: "#1e3018", far: ["#3a4a34", "#33442c"], sprawl: 0.6, palms: 0.15, boats: 14, neon: 0.5, water: "#2a3a34" },
  baku: { kerb: RED, accent: "#1486b8", accent2: "#c4241c", walls: ["#cdb58c", "#d8c39c", "#bfa780", "#c9b79a", "#e0d3b8", "#c2ab88"], roofs: ["#8d8678", "#7c6a58"], pitched: 0.1, glass: 0.4, grass: "#4a5628", field: "#857850", far: ["#857a5c", "#94866a"], sprawl: 0.8, palms: 0.12, boats: 8, neon: 0.25, water: "#123440" },
  singapore: { kerb: RED, accent: "#d02a22", accent2: "#e8e4da", walls: ["#dcdcd8", "#c8ced2", "#b9c4cb", "#e4e0d6", "#cfc7b8", "#d2d8da"], roofs: ["#7a7c7e", "#8a8680"], pitched: 0.05, glass: 0.65, grass: "#34501f", wood: "#1a3014", far: ["#26402a", "#2c4630"], sprawl: 0.8, palms: 0.45, pines: 0, neon: 0.35, water: "#0c2a30" },
  lasvegas: { kerb: RED, accent: "#e0308c", accent2: "#38c8e8", walls: ["#cbb48f", "#d8c7a8", "#b99a74", "#c7c7c2", "#a8835f", "#d2bfa4"], roofs: ["#8a8274", "#9a8c78"], pitched: 0.15, glass: 0.55, grass: "#48602a", town: "#5a544c", sand: "#a58a62", field: "#8c7650", far: ["#8c7354", "#75543f"], sprawl: 0.85, palms: 0.6, pines: 0, neon: 1, water: "#0c3a44" },
  longbeach: { kerb: RED, accent: "#1c62b8", accent2: "#e8e4da", walls: ["#dcd6c8", "#c9c0ae", "#b8c0c4", "#cfae8e", "#e2ddd2", "#a8b2b6"], roofs: ["#7c7a74", "#8a6a54"], pitched: 0.3, glass: 0.55, grass: "#465a28", field: "#7a7048", far: ["#6a6a4e", "#7c7458"], sprawl: 0.9, palms: 0.85, boats: 90, neon: 0.1, water: "#0c3442" },
  pau: { kerb: RED, accent: "#1a7a44", accent2: "#e8e4da", walls: ["#d9d2c2", "#c8bda6", "#e2dccf", "#bfae92", "#d6c8ae"], roofs: ["#3e4249", "#4a4f57", "#7d4b38"], pitched: 0.85, shutters: 0.65, sprawl: 0.4, palms: 0.12, far: ["#42562c", "#34472a"] },
  nuremberg: { kerb: RED, walls: ["#c9b99a", "#b99f7a", "#d8cfbd", "#a98a68", "#d2c6b0"], roofs: ["#8a4a34", "#75402f"], sprawl: 0.6, pines: 0.4 },
  francorchamps: { accent: "#c4241c", accent2: "#e8b820", kerb: ["#c8201a", "#f2c81e"], run: ["#c4212a", "#e6e0d6", "#efc018"], field: "#4c6428", walls: ["#8c8175", "#d8d4c8", "#7a6c60", "#b9ad9c"], roofs: ["#33373d", "#3d4147"], pitched: 1, grass: "#3b5422", wood: "#16240f", far: ["#2f4420", "#21331a"], pines: 0.65, sprawl: 0.03 },
  monza: { kerb: RED, accent: "#c4241c", accent2: "#12803c", walls: ["#d8c49c", "#cfa97c", "#e0d4ba", "#c98e68"], roofs: ["#94573c", "#a0623f"], shutters: 0.4, wood: "#1f3014", pines: 0.05, sprawl: 0.6, far: ["#485a2c", "#40522a"] },
  suzuka: { kerb: RED, walls: ["#d6d6d2", "#b9b5ac", "#8d8a86", "#c7c2b4"], roofs: ["#4a4f58", "#3a4a5a", "#5c4a42"], far: ["#42522c", "#2a3e22"], pines: 0.5, sprawl: 0.35, field: "#5a6230" },
  silverstone: { kerb: RED, accent: "#1f4fa8", accent2: "#c4241c", walls: ["#a5694c", "#c7b08c", "#d9d3c6"], roofs: ["#5a463c", "#4a4c52"], grass: "#42561f", field: "#6a6a34", far: ["#4c5c2a", "#475728"], pines: 0.12, sprawl: 0.06 },
  zandvoort: { kerb: ["#c8241c", "#ece8dd"], uneven: 0.42, accent: "#e8701a", accent2: "#1f4fa8", walls: ["#9c5f45", "#d8d4ca", "#b98a6a"], roofs: ["#8a4a34", "#4a4c52"], grass: "#4a5a2a", field: "#77744a", sand: "#b39d72", far: ["#4c5a2c", "#5e643a"], pines: 0.35, sprawl: 0.25, water: "#22383c" },
  saopaulo: { kerb: ["#1f7a3a", "#ece8dd", "#f0c81c", "#ece8dd"], accent: "#e0b414", accent2: "#12803c", walls: ["#cfc8ba", "#b9a58e", "#d99a74", "#a8b4b8", "#d8cf9c", "#c98e74"], roofs: ["#9a5a3e", "#8a8a86", "#b0663f"], pitched: 0.6, grass: "#3e5a22", palms: 0.15, pines: 0, sprawl: 1, far: ["#4c5a34", "#3c4e2a"] },
  bathurst: { kerb: RED, accent: "#1f56a0", accent2: "#c4241c", walls: ["#d8d2c4", "#b08a6a", "#a9b0aa"], roofs: ["#5a6a5a", "#7a4a3a", "#8a8c8c"], pitched: 1, grass: "#625f31", wood: "#2a3420", field: "#7a6d3c", far: ["#686437", "#495030"], pines: 0, sprawl: 0.12 },
  monterey: { kerb: RED, accent: "#1f6fb0", accent2: "#e8b820", walls: ["#d8d0be", "#b9a88c"], grass: "#857440", field: "#8f7d48", wood: "#2f3a1e", far: ["#897847", "#6a683c"], pines: 0.05, sprawl: 0.02, sand: "#a08a5c" },
  spielberg: { kerb: RED, accent: "#b8201c", accent2: "#1c2c5c", walls: ["#e2ddd2", "#8a6a4c", "#cfc4b0"], roofs: ["#4a3a30", "#3e4249", "#7c4a38"], pitched: 1, grass: "#42622a", wood: "#142210", far: ["#35502a", "#3c4a3c"], pines: 0.9, sprawl: 0.06 },
  imola: { kerb: RED, walls: ["#d6bf94", "#c99a70", "#dccdb0", "#cf8f6a"], roofs: ["#96583c", "#a0623f"], shutters: 0.4, far: ["#5c6636", "#4c5a30"], pines: 0.05, sprawl: 0.35 },
  daytona: { kerb: RED, accent: "#1c4c9c", accent2: "#c4241c", walls: ["#d8d4c8", "#c7b89c", "#b4bcc0"], roofs: ["#7c7a74", "#8a6a54"], pitched: 0.4, grass: "#4a5c28", far: ["#34482a", "#2f4226"], palms: 0.6, pines: 0.3, sprawl: 0.4 },
  speedway: { kerb: RED, accent: "#b8901c", accent2: "#1a1c22", walls: ["#a56a50", "#d6d2c8", "#8f8a82"], roofs: ["#4a4c52", "#5c4a42"], sprawl: 0.6, pines: 0.1, far: ["#46562c", "#425228"] },
  concord: { kerb: ["#b8201c", "#ece8dd", "#1f479c", "#ece8dd"], accent: "#c4241c", accent2: "#1c4c9c", walls: ["#a56a50", "#d6d2c8"], field: "#7c6240", sand: "#a06a48", pines: 0.55, far: ["#34482a", "#2d4024"], sprawl: 0.2 },
  klettwitz: { kerb: RED, accent: "#1a7a44", accent2: "#e8b820", roofs: ["#8a4a34", "#4a4c52"], sand: "#a8946a", field: "#6d6a3c", pines: 0.85, far: ["#3c4c28", "#2c3e20"], sprawl: 0.06 },
  loudon: { kerb: RED, accent: "#1a7a44", accent2: "#c4241c", walls: ["#d8d4c8", "#a8a49a"], pines: 0.45, wood: "#1b2a14", far: ["#2c4022", "#26381e"], sprawl: 0.03 },
  lemans: { kerb: ["#1f479c", "#ece8dd", "#c4241c", "#ece8dd"], accent: "#1f479c", accent2: "#c4241c", walls: ["#d8cfba", "#cbbd9e", "#e0d8c6", "#b9a888"], roofs: ["#3e4249", "#4a4f57", "#6a4436"], pitched: 0.95, shutters: 0.35, grass: "#46591f", wood: "#1c2c12", field: "#75703a", far: ["#4c5c2a", "#3a4c22"], pines: 0.4, sprawl: 0.35 },
  nurburg: { kerb: RED, accent: "#c4241c", accent2: "#1c4c9c", walls: ["#d8d4c8", "#b9ad9c", "#e0dacb"], roofs: ["#33373d", "#3d4147"], pitched: 1, grass: "#3a5222", wood: "#17250f", far: ["#30441f", "#23351a"], pines: 0.55, sprawl: 0.05 },
  hockenheim: { kerb: RED, accent: "#c4241c", accent2: "#e8b820", walls: ["#d9cfba", "#c9b99a", "#e2ddd2"], roofs: ["#8a4a34", "#75402f"], grass: "#44581f", wood: "#1a2a12", field: "#6d6a34", far: ["#46562a", "#36481f"], pines: 0.6, sprawl: 0.4 },
  austin: { kerb: ["#b8201c", "#ece8dd", "#1f479c", "#ece8dd"], run: ["#b8201c", "#ece8dd", "#1f479c"], accent: "#c4241c", accent2: "#1f479c", walls: ["#cfc0a4", "#b98f6c", "#d9d2c2"], roofs: ["#7c7a74", "#6a5a4a"], grass: "#6a6a34", field: "#8a7a48", wood: "#37441f", town: "#5a554b", sand: "#a58a5c", far: ["#74703e", "#5a6030"], pines: 0.1, sprawl: 0.12 },
  montreal: { kerb: RED, accent: "#c4241c", accent2: "#1f56a0", walls: ["#9a8f84", "#b4aca0", "#8a6a58", "#c4c0b8"], roofs: ["#4a4c52", "#5a5c60"], pitched: 0.1, glass: 0.5, grass: "#3c5820", wood: "#1c3012", far: ["#3a4a2c", "#334426"], pines: 0.2, boats: 24, sprawl: 0.8, water: "#12303c" },
  melbourne: { kerb: ["#1f479c", "#ece8dd"], accent: "#1f479c", accent2: "#e8b820", walls: ["#c9b9a0", "#a56a50", "#d9d4c8", "#b8b4aa"], roofs: ["#7a4a3a", "#6a6d70"], pitched: 0.6, glass: 0.55, grass: "#4c6024", wood: "#26381a", field: "#6e6c38", far: ["#4e5a30", "#56603a"], pines: 0.05, palms: 0.2, boats: 60, sprawl: 0.9, water: "#143c48" },
  mugello: { kerb: ["#c8241c", "#e8d020"], run: ["#c4241c", "#ece8dd", "#12803c"], accent: "#c4241c", accent2: "#12803c", walls: ["#d6bf94", "#c99a70", "#dccdb0"], roofs: ["#96583c", "#a0623f"], shutters: 0.5, grass: "#5a6a2a", wood: "#22341a", field: "#8a7f42", far: ["#5c6636", "#3c4e26"], pines: 0.25, sprawl: 0.08 },
  portimao: { kerb: ["#c4241c", "#ece8dd"], run: ["#1f56a0", "#ece8dd", "#c4241c"], accent: "#1f6fb0", accent2: "#e8701a", walls: ["#ece6da", "#e0d6c2", "#d9c8a6"], roofs: ["#a5603c", "#b0663f"], grass: "#6c6630", wood: "#36441e", field: "#8f7e48", sand: "#a8764c", town: "#6a5c4a", far: ["#6c6838", "#58602f"], pines: 0.3, palms: 0.15, sprawl: 0.06 },
  brandshatch: { kerb: RED, accent: "#c4241c", accent2: "#1f479c", walls: ["#a5694c", "#c7b08c", "#d9d3c6"], roofs: ["#5a463c", "#4a4c52"], grass: "#44591f", wood: "#1b2c11", field: "#6a6a34", far: ["#4c5c2a", "#3c4e22"], pines: 0.1, sprawl: 0.2 },
  kyalami: { kerb: ["#1f479c", "#ece8dd"], run: ["#1f479c", "#ece8dd", "#1f479c"], accent: "#1f479c", accent2: "#c4241c", walls: ["#d9c7a4", "#c9a98a", "#e2d8c6"], roofs: ["#8a4a34", "#6a5a4a"], pitched: 0.7, grass: "#7a703a", wood: "#3a4a20", field: "#8f7d48", sand: "#a87850", town: "#6a5c4a", far: ["#7c7040", "#6a6638"], pines: 0.1, palms: 0.05, sprawl: 0.8 },
  sebring: { kerb: ["#c4241c", "#ece8dd"], accent: "#1c4c9c", accent2: "#e8701a", walls: ["#d8d4c8", "#c7b89c", "#b4bcc0"], roofs: ["#7c7a74", "#8a6a54"], pitched: 0.4, grass: "#5a642a", field: "#7a7440", far: ["#4c5a2e", "#3c4e26"], palms: 0.6, pines: 0.3, sprawl: 0.08 },
  watkins: { kerb: ["#1f56a0", "#e8c81c"], accent: "#1f56a0", accent2: "#e8c81c", walls: ["#d8d4c8", "#a56a50", "#b9b4a8"], pines: 0.25, wood: "#1c2c13", far: ["#34482a", "#2a3e20"], sprawl: 0.03 },
  elkhart: { kerb: ["#c4241c", "#ece8dd"], accent: "#c4241c", accent2: "#e8b820", walls: ["#d8d4c8", "#a56a50", "#cfc4b0"], pines: 0.3, wood: "#1b2c12", grass: "#3f5a20", field: "#6e7034", far: ["#3f5226", "#2f4420"], sprawl: 0.04 },
  braselton: { kerb: ["#c4241c", "#ece8dd"], accent: "#c4241c", accent2: "#1c4c9c", walls: ["#a56a50", "#d6d2c8", "#c7b89c"], pines: 0.6, wood: "#1f2f14", sand: "#a0603c", field: "#7c6a3c", town: "#6a4a38", far: ["#34482a", "#2d4024"], sprawl: 0.1 },
  jeddah: { kerb: ["#12803c", "#ece8dd"], accent: "#12a05a", accent2: "#e8e4da", walls: ["#e2d8c4", "#d0c0a2", "#ece6da", "#b8c0c4"], roofs: ["#a89a80", "#8d8678"], pitched: 0, glass: 0.6, grass: "#4a5c2a", town: "#6a5f4e", sand: "#b09468", field: "#8c7a54", far: ["#94805a", "#7c6a4c"], palms: 0.85, pines: 0, boats: 60, neon: 0.6, sprawl: 0.6, water: "#0c3a48" },
  abudhabi: { kerb: ["#1f6fb0", "#ece8dd"], run: ["#1c6fc0", "#e6e8ea", "#1ca0c8"], accent: "#1c86c8", accent2: "#e8e4da", walls: ["#e6e2d8", "#d2c8b4", "#c2ccd2", "#ece6da"], roofs: ["#a89a80", "#8d8678"], pitched: 0, glass: 0.7, grass: "#4c602a", town: "#6e6350", sand: "#b89c70", field: "#a08a60", far: ["#a48e64", "#94805a"], palms: 0.9, pines: 0, boats: 90, neon: 0.7, sprawl: 0.3, water: "#0c4450" },
  // The league's own towns: harbours with a lot of light in them.
  "port-vellamy": { walls: ["#b9b2a6", "#8f98a4", "#a88f86", "#c9c2b4", "#7d8694", "#9a8478"], roofs: ["#4a4c52", "#3c3f47"], pitched: 0, glass: 0.6, neon: 1, town: "#33353c" },
  "halden-docks": { walls: ["#8d9096", "#7a8088", "#a08a76", "#9a9ea4", "#6f757e", "#8a7468"], roofs: ["#4a4c52", "#3c3f47"], pitched: 0, glass: 0.45, neon: 0.7, town: "#33353c" },
  nordschleife: { kerb: RED, walls: ["#d8d4c8", "#b9ad9c", "#e0dacb"], roofs: ["#33373d", "#3d4147"], pitched: 1, grass: "#3a5222", wood: "#17250f", far: ["#30441f", "#23351a"], pines: 0.55, sprawl: 0.05 },
};
export const lookOf = (id: string): Look => ({ ...PLAIN, ...LOOKS[areaOf(id)] });

/** Circuits that share a place with another one. */
const AREA: Record<string, string> = { monza10: "monza", daytonaoval: "daytona", speedwayoval: "speedway" };
export function areaOf(id: string): string { return AREA[id] ?? id; }

/** Reads the unpacked stream. 16-bit numbers are stored as differences, low bytes first, then high bytes; see planes() in tools/places/place.py. */
export function unpackPlace(h: Head, d: Uint8Array): Place {
  let o = 0; const words = (n: number, signed = true): Int32Array => { const v = new Int32Array(n); for (let i = 0; i < n; i++) { const z = d[o + i]! | (d[o + n + i]! << 8); v[i] = signed ? (z >>> 1) ^ -(z & 1) : z; } o += n * 2; return v; };
  const run = (v: Int32Array): Int32Array => { for (let i = 1; i < v.length; i++) v[i]! += v[i - 1]!; return v; };
  const grid = ([cell, nx, nz, x0, z0]: number[]): Grid => { const v = words(nx! * nz!), f = new Float32Array(v.length); for (let j = 0; j < nz!; j++) { let s = 0; for (let i = 0; i < nx!; i++) { const k = j * nx! + i; s += v[k]!; v[k] = s + (j ? v[k - nx!]! : 0); f[k] = v[k]! / 10; } } return { cell: cell!, nx: nx!, nz: nz!, x0: x0!, z0: z0!, h: f }; };
  const near = grid(h.near), far = grid(h.far), [cc, cx, cz] = h.cover as [number, number, number], data = d.slice(o, o + cx * cz); o += cx * cz;
  const [n, m] = h.buildings, count = d.slice(o, o + n); o += n; const style = d.slice(o, o + n); o += n; const hs = words(n, false), lift = words(n, false), fx = run(words(n)), fz = run(words(n)), rx = words(m), rz = words(m), buildings: Building[] = [];
  for (let i = 0, q = 0; i < n; i++) { const p = new Float32Array(count[i]! * 2); let x = fx[i]!, z = fz[i]!; p[0] = x / 4; p[1] = z / 4; for (let k = 1; k < count[i]!; k++, q++) { x += rx[q]!; z += rz[q]!; p[k * 2] = x / 4; p[k * 2 + 1] = z / 4; } buildings.push({ p, h: hs[i]! / 10, style: style[i]!, lift: lift[i]! / 10 }); }
  const tx = run(words(h.trees)), tz = run(words(h.trees)), trees = new Float32Array(h.trees * 2); for (let i = 0; i < h.trees; i++) { trees[i * 2] = tx[i]! / 4; trees[i * 2 + 1] = tz[i]! / 4; }
  return { near, far, cover: { cell: cc, nx: cx, nz: cz, data }, water: h.water, sea: h.sea, buildings, trees, tunnels: h.tunnels };
}

/** Height of a grid at a point: a smooth surface through its corners. */
export function heightAt(g: Grid, x: number, z: number): number {
  const u = Math.min(g.nx - 1.001, Math.max(0, (x - g.x0) / g.cell)), v = Math.min(g.nz - 1.001, Math.max(0, (z - g.z0) / g.cell)), i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
  const w = (f: number): [number, number, number, number] => { const a = f * f, b = a * f; return [(-b + 2 * a - f) / 2, (3 * b - 5 * a + 2) / 2, (-3 * b + 4 * a + f) / 2, (b - a) / 2]; }, wx = w(fx), wz = w(fz); let s = 0;
  for (let b = 0; b < 4; b++) { const J = Math.min(g.nz - 1, Math.max(0, j - 1 + b)) * g.nx; for (let a = 0; a < 4; a++) s += g.h[J + Math.min(g.nx - 1, Math.max(0, i - 1 + a))]! * wx[a]! * wz[b]!; }
  return s;
}
/** What covers the ground at a point. */
export function coverAt(p: Place, x: number, z: number): number { const c = p.cover, i = Math.floor((x - p.near.x0) / c.cell), j = Math.floor((z - p.near.z0) / c.cell); return i < 0 || j < 0 || i >= c.nx || j >= c.nz ? GRASS : c.data[j * c.nx + i]!; }

/** Marks every spot that a building stands on, 4 m fine. */
export function built(p: Place): (x: number, z: number, room: number) => boolean {
  const C = 4, W = Math.ceil(((p.near.nx - 1) * p.near.cell) / C), H = Math.ceil(((p.near.nz - 1) * p.near.cell) / C), m = new Uint8Array(W * H), { x0, z0 } = p.near;
  for (const b of p.buildings) {
    if (b.style === BALL) { const r = b.p[2]! - b.p[0]!; for (let z = b.p[1]! - r; z <= b.p[1]! + r; z += C) for (let x = b.p[0]! - r; x <= b.p[0]! + r; x += C) { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); if (i >= 0 && j >= 0 && i < W && j < H) m[j * W + i] = 1; } continue; }
    let a = Infinity, c = -Infinity; const n = b.p.length / 2; for (let i = 0; i < n; i++) { a = Math.min(a, b.p[i * 2 + 1]!); c = Math.max(c, b.p[i * 2 + 1]!); }
    for (let j = Math.max(0, Math.floor((a - z0) / C)); j <= Math.min(H - 1, Math.floor((c - z0) / C)); j++) {
      const z = z0 + (j + 0.5) * C, xs: number[] = []; for (let i = 0; i < n; i++) { const k = (i + 1) % n, z1 = b.p[i * 2 + 1]!, z2 = b.p[k * 2 + 1]!; if (z1 > z !== z2 > z) xs.push(b.p[i * 2]! + ((z - z1) / (z2 - z1)) * (b.p[k * 2]! - b.p[i * 2]!)); } xs.sort((q, r) => q - r);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let q = Math.max(0, Math.floor((xs[i]! - x0) / C)); q <= Math.min(W - 1, Math.floor((xs[i + 1]! - x0) / C)); q++) m[j * W + q] = 1;
    }
  }
  return (x, z, room) => { const r = Math.ceil(room / C), i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const q = i + a, w = j + b; if (q >= 0 && w >= 0 && q < W && w < H && m[w * W + q]) return true; } return false; };
}

/** The air of a real place: clearer than in the simulation, and at night a town lights its own haze. */
export function airOf(m: Mood, id: string, realm?: Realm): Mood {
  if (realm) return airOver(m, realm);
  // The kart track lies in good weather, or at least in warmer light.
  if (id === "karting") return m.wet ? m : { ...m, exposure: m.exposure * (m.keyEl > 0.5 ? 1.08 : 1.05), key: "#ffecc8", horizon: m.keyEl > 0.5 ? "#c9dfe8" : m.horizon, clouds: m.clouds * 0.75, fogD: m.fogD * 1.3, lights: 0 };
  if (!placeOf(id)) return m; const k = lookOf(id).sprawl * m.lights, mix = (a: string, b: string, f: number): string => { const p = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16); return `#${[0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * f).toString(16).padStart(2, "0")).join("")}`; };
  return { ...m, fogD: m.fogD * (m.wet ? 0.85 : 0.6), fog: mix(m.fog, "#4a3a34", 0.45 * k), horizon: mix(m.horizon, "#7a5a48", 0.5 * k), exposure: m.exposure * (m.lights ? 1.08 : m.keyEl > 0.5 ? 1.08 : 1.06) };
}

const files = import.meta.glob("../assets/places/*.bin", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const places = new Map<string, Place>(), pending = new Map<string, Promise<void>>();
/** The place of a circuit, once loaded; null for circuits that are not anywhere. */
export const placeOf = (id: string): Place | null => places.get(areaOf(id)) ?? null;
/** Fetches what stands around a circuit. Without it the circuit still works, only emptier, so a failed download stops nobody. */
/** Everything a circuit needs from outside before it can be built: the people and the green, and for a real place what the map knows. */
export const loadPlace = (id: string): Promise<void> => Promise.all([loadPictures(), loadMap(id)]).then(() => undefined);
function loadMap(id: string): Promise<void> {
  const a = areaOf(id), url = files[`../assets/places/${a}.bin`]; if (!url) return Promise.resolve(); let p = pending.get(a);
  if (!p) { p = bytesOf(url).then(async (raw) => { const n = new DataView(raw.buffer).getUint32(4, true); places.set(a, unpackPlace(JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + n))) as Head, await inflate(raw.slice(8 + n)))); }).catch((e: unknown) => { console.warn("place", a, e); pending.delete(a); }); pending.set(a, p); }
  return p;
}
