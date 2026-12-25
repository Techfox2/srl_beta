/** The land of places that exist nowhere: islands that hang in the sky, a crater, platforms in the sea, roofs of a city, ice, the moon, a station. And of three that could: islands in the sea, a fjord, a ski slope. What lies below and beyond is in beyond.ts, what carries the road in spans.ts. */
import * as THREE from "three";
import { clamp, lerp, mod, smooth } from "../../sim/math.ts";
import { at, locate, newLoc, type Realm, type Track } from "../../sim/track.ts";
import { lean } from "../path.ts";
import type { Mood } from "./env.ts";
import type { Ground } from "./ground.ts";
import { nearestTo } from "./near.ts";
import { DULL, Faces, NOISE, std, type Stage } from "./shade.ts";
import { PATCH, TILE_GLSL, TILES } from "./tiles.ts";

export interface Scape {
  /** Hangs in the air and has an underside, is built and has straight sides, or goes on to the horizon. */ kind: "float" | "plate" | "field";
  /** How far the land reaches behind the barrier, least and most, m. */ shelf: [number, number]; /** How deep a built platform is. */ thick: number;
  /** The other thing down there: metres below the lowest solid ground. */ below: number;
  /** Which trees grow, as a setting of the league's circuits; none. */ trees: "forest" | null;
  /** What lies beside the road, if it isn't grass. */ verge?: string; c1: string; c2: string; rock: string; /** What glows, on the bridges and at the edges. */ light: string; light2: string; deck: string;
}
export const SCAPES: Record<Realm, Scape> = {
  islands: { kind: "float", shelf: [44, 94], thick: 0, below: 150, trees: "forest", c1: "#3c5a1e", c2: "#6c7f2e", rock: "#7d6a58", light: "#8fe8ff", light2: "#ffd38a", deck: "#d6dbe2" },
  magma: { kind: "field", shelf: [14, 30], thick: 0, below: 30, trees: null, c1: "#2b2420", c2: "#4a3d36", rock: "#2c2420", light: "#ff7a1c", light2: "#ffd060", deck: "#3a3634" },
  abyss: { kind: "plate", shelf: [15, 15], thick: 6, below: 7, trees: null, c1: "#c4cbd0", c2: "#aab4bc", rock: "#5a6a70", light: "#38f0d8", light2: "#58a8ff", deck: "#e2e8ec" },
  heights: { kind: "plate", shelf: [11, 11], thick: 230, below: 210, trees: null, c1: "#24262e", c2: "#30333d", rock: "#1a1c24", light: "#ff3fa8", light2: "#38d8ff", deck: "#343844" },
  glacier: { kind: "field", shelf: [18, 46], thick: 0, below: 46, trees: null, verge: "#dfe9f2", c1: "#c9dcea", c2: "#eef6fb", rock: "#4f9cc4", light: "#ff8a2a", light2: "#7ff0ff", deck: "#b8442a" },
  lunar: { kind: "field", shelf: [26, 60], thick: 0, below: 60, trees: null, c1: "#6f6d6a", c2: "#8f8c87", rock: "#5a5855", light: "#ffffff", light2: "#ffb020", deck: "#c8ccd2" },
  orbit: { kind: "plate", shelf: [11, 11], thick: 5, below: 60, trees: null, c1: "#d8dce2", c2: "#b4bac4", rock: "#6a707c", light: "#4fb8ff", light2: "#ff9a3c", deck: "#eceff3" },
  isles: { kind: "field", shelf: [20, 62], thick: 0, below: 5.5, trees: "forest", c1: "#3b5026", c2: "#77743c", rock: "#665f57", light: "#ffd9a0", light2: "#ff5a40", deck: "#d3dade" },
  fjord: { kind: "field", shelf: [20, 44], thick: 0, below: 5, trees: "forest", c1: "#2c4220", c2: "#5a602e", rock: "#4d5256", light: "#ffe0ac", light2: "#58f0b8", deck: "#aeb6bb" },
  piste: { kind: "field", shelf: [24, 60], thick: 0, below: 42, trees: "forest", verge: "#e4ecf5", c1: "#cbd8e6", c2: "#f4f8fc", rock: "#5d6068", light: "#a8dcff", light2: "#ff4a38", deck: "#c6cdd4" },
};

/** Their own sky and light, over whatever hour was chosen. */
export function airOver(m: Mood, realm: Realm): Mood {
  const night = m.lights > 0.8;
  switch (realm) {
    case "islands": return night ? { ...m, fogD: m.fogD * 0.42, stars: 1, horizon: "#24305c", fog: "#24305c", clouds: Math.min(m.clouds, 0.4) } : { ...m, zenith: "#2f78c4", horizon: m.keyEl < 0.6 ? "#eedad4" : "#c4dff0", glow: "#ffe4b8", fog: m.keyEl < 0.6 ? "#e6dde2" : "#c4dff0", key: m.keyEl < 0.6 ? "#ffdfb4" : m.key, cloud: "#ffffff", ground: "#8d9cb0", ambient: 1.15, fogD: 0.00036, exposure: 1.12, clouds: m.wet ? 0.9 : 0.42 };
    case "magma": return { ...m, zenith: "#1a1418", horizon: "#6a2a18", glow: "#ff6a20", glowSize: 0.9, ground: "#3a1408", key: "#ffb488", keyI: Math.min(m.keyI, 5.4), keyEl: Math.max(0.42, m.keyEl), ambient: 2.5, fog: "#4a2018", fogD: 0.0007, stars: 0, clouds: 0.86, cloud: "#4a2a24", exposure: 1.34, lights: Math.max(0.45, m.lights) };
    case "abyss": return { ...m, fog: m.horizon, fogD: m.fogD * 0.75, exposure: m.exposure * 0.94 };
    /* It is always night up here when it rains: that is when the lamps lie on the road. */
    case "heights": if (m.wet) return { ...m, zenith: "#0b0c1c", horizon: "#3a2a54", glow: "#b83a78", glowSize: 0.6, ground: "#2a1838", key: "#cfd8ff", keyI: 3.4, ambient: 1.25, fog: "#2a1f42", fogD: 0.00125, cloud: "#33294a", exposure: 1.24, lights: 1 }; return { ...m, zenith: night ? "#090a1c" : m.zenith, horizon: night ? "#33244e" : m.horizon, glow: night ? "#b83a78" : m.glow, glowSize: 0.6, ground: "#2a1838", fog: night ? "#2a1f42" : m.fog, fogD: 0.00095, ambient: m.ambient * 1.15, stars: night ? 0.25 : m.stars };
    case "glacier": return { ...m, zenith: night ? "#050d22" : m.zenith, horizon: night ? "#1a4256" : m.horizon, glow: night ? "#1f7a70" : m.glow, ground: "#4a6a80", fog: night ? "#16384a" : m.fog, fogD: m.fogD * 0.7, ambient: m.ambient * (night ? 1.7 : 1.05), exposure: m.exposure * (night ? 1.08 : 0.86) };
    case "lunar": return { ...m, zenith: "#000002", horizon: "#020204", glow: "#fff6e6", glowSize: 0.2, ground: "#5a5855", key: "#fffaf0", keyI: 8.4, keyEl: 0.5, keyAz: -0.95, ambient: 0.55, fog: "#050506", fogD: 0.00002, stars: 1, clouds: 0, exposure: 1.02, lights: 0, wet: m.wet, space: 1 };
    case "orbit": return { ...m, zenith: "#000004", horizon: "#04060e", glow: "#ffe9c8", glowSize: 0.25, ground: "#2c5a92", key: "#fff4e2", keyI: 6.6, keyEl: 0.42, keyAz: 0.9, ambient: 1.05, fog: "#0a1426", fogD: 0.00005, stars: 1, clouds: 0, exposure: 1.12, lights: 0.5, wet: m.wet, space: 1 };
    /* Three nights that are not black: a moon over the sea, green light over the mountains, and snow that gives back whatever falls on it. */
    case "isles": return night ? { ...m, zenith: "#050a20", horizon: "#1e3564", glow: "#5a78b8", glowAt: m.keyAz, glowSize: 0.45, ground: "#0c1a2c", key: "#c6d6ff", keyEl: 0.5, ambient: 1.35, fog: "#182a52", fogD: 0.00024, stars: 1, clouds: 0.38, cloud: "#26365e", exposure: 1.2 } : { ...m, fogD: m.fogD * 0.6 };
    case "fjord": return night ? { ...m, zenith: "#04101e", horizon: "#17434a", glow: "#2a8a70", glowSize: 0.7, ground: "#10201e", key: "#c2e4e6", keyEl: 0.62, ambient: 1.4, fog: "#12323c", fogD: 0.00026, stars: 1, clouds: 0.12, cloud: "#183038", exposure: 1.2 } : { ...m, fogD: m.fogD * 0.6 };
    case "piste": return night ? { ...m, zenith: "#060b20", horizon: "#2c3e6c", glow: "#7a70b0", glowSize: 0.5, ground: "#6d7c98", key: "#d8e4ff", keyEl: 0.55, ambient: 1.25, fog: "#24345e", fogD: 0.00032, stars: 1, clouds: 0.18, cloud: "#2c3a62", exposure: 1.02 } : { ...m, ground: "#8a97a8", exposure: m.exposure * 0.86 };
  }
}

/** Which pieces of the lap are bridges: the barrier stands right beside the road there. */
export function spansOf(t: Track): Uint8Array { const out = new Uint8Array(t.n); if (!t.spec.theme.realm) return out; for (let i = 0; i < t.n; i++) out[i] = Math.max(t.wallL[i]!, t.wallR[i]!) - t.hw[i]! < 2.6 ? 1 : 0; return out; }
/** A bridge: its first sample, how many, and whether it dives below the water. */
export interface Span { a: number; n: number }
export function runs(on: Uint8Array): Span[] { const n = on.length, out: Span[] = []; let from = on.indexOf(0); if (from < 0) return [{ a: 0, n }]; for (let q = 0; q < n; q++) { const i = (from + q) % n; if (!on[i]) continue; const last = out.at(-1); if (last && (last.a + last.n) % n === i) last.n++; else out.push({ a: i, n: 1 }); } return out; }

export interface Terrain extends Ground {
  scape: Scape; realm: Realm; spans: Span[]; on: Uint8Array; /** Height of what lies below: clouds, lava, water, streets. */ level: number;
  /** Metres from the edge of the solid land, more than 0 on it. */ inside(x: number, z: number): number;
  /** Metres round the lap under a roof: a cave in the ice, the way through a house. */ roofs: [number, number][]; /** And in a tube of glass under water. */ tubes: [number, number][];
}
export interface TerrainOptions extends Stage { mood: Mood; detail: number; rnd: () => number }

export function buildRealm(t: Track, realm: Realm, o: TerrainOptions): Terrain {
  const S = SCAPES[realm], seed = o.rnd() * 90, on = spansOf(t), spans = runs(on), B = t.bounds, loc = newLoc(), G = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, field = S.kind === "field", /* Water all round, or down the middle. */ sea = realm === "isles" || realm === "fjord", PAD = field ? 900 : S.shelf[1] + 60, F0 = PAD + 60;
  const noise = (x: number, z: number): number => { const f = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + seed) * 43758.5453; return q - Math.floor(q); }; const ix = Math.floor(x), iz = Math.floor(z), u = smooth(0, 1, x - ix), v = smooth(0, 1, z - iz); return lerp(lerp(f(ix, iz), f(ix + 1, iz), u), lerp(f(ix, iz + 1), f(ix + 1, iz + 1), u), v); };
  const rough = (x: number, z: number): number => noise(x, z) * 0.55 + noise(x * 2.1 + 5, z * 2.1) * 0.29 + noise(x * 4.3, z * 4.3 + 9) * 0.16;
  const nearest = nearestTo(t, F0), solid = spans.length ? nearestTo(t, F0, (i) => on[i] === 1) : nearest, gaps = spans.length ? nearestTo(t, F0, (i) => on[i] === 0) : null;
  // The height of the country follows the road, wherever it has solid ground, and gets softer with the distance.
  const pegs: [number, number, number][] = []; for (let s = 0; s < t.length; s += 42) { const i = Math.floor(s / t.ds) % t.n; if (!on[i]) pegs.push([t.px[i]!, t.pz[i]!, t.py[i]!]); }
  const country = (x: number, z: number): number => { let a = 0, w = 0; for (const [px, pz, py] of pegs) { const d = (px - x) ** 2 + (pz - z) ** 2 + 60, k = 1 / (d * Math.sqrt(d)); a += py * k; w += k; } return a / w; };
  let low = Infinity; for (let i = 0; i < t.n; i++) if (!on[i]) low = Math.min(low, t.py[i]!); const level = low - S.below;
  const pit = t.pit, wide = (x: number, z: number, i: number): number => { const [a, b] = S.shelf; let q = a === b ? a : lerp(a, b, smooth(0.2, 0.85, noise(x / 150 + 3, z / 150))); /* The paddock needs room. */ if (pit) { const s = mod(i * t.ds - pit.s0 + 40, t.length); if (s < pit.len + 80) q = Math.max(q, lerp(q, 74, smooth(0, 60, Math.min(s, pit.len + 80 - s)))); } return q; };
  const inside = (x: number, z: number): number => { const [j, d] = solid(x, z), w = Math.max(t.wallL[j]!, t.wallR[j]!); if (d > w + S.shelf[1] + 100) return -99; /* Where a bridge begins the coast draws back, so that there is something to cross. */ return w + wide(x, z, j) - d - (S.kind === "float" && gaps ? 38 * smooth(78, 14, gaps(x, z)[1]) : 0) + (S.kind === "plate" ? 0 : (noise(x / 34, z / 34) - 0.5) * 17 + (noise(x / 13, z / 13 + 4) - 0.5) * 5); };
  // Craters of the moon, large ones first.
  const holes: { x: number; z: number; r: number }[] = []; if (realm === "lunar") for (let i = 0; i < 900 && holes.length < 74; i++) { const x = lerp(B.minX - 800, B.maxX + 800, o.rnd()), z = lerp(B.minZ - 800, B.maxZ + 800, o.rnd()), r = i < 200 ? 60 + o.rnd() * 150 : 12 + o.rnd() * 42, [j, d] = nearest(x, z); if (d < r * 1.5 + Math.max(t.wallL[j]!, t.wallR[j]!) + 8 || holes.some((q) => Math.hypot(q.x - x, q.z - z) < (q.r + r) * 1.1)) continue; holes.push({ x, z, r }); }
  const crater = (x: number, z: number): number => { let y = 0; for (const q of holes) { const u = Math.hypot(q.x - x, q.z - z) / q.r; if (u < 2.2) y += q.r * (u < 1 ? 0.34 * u * u * u - 0.2 : 0.14 * Math.exp(-(u - 1) * 3.4)); } return y; };
  const cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2, rim = new Float32Array(72); if (realm === "magma") { for (let i = 0; i < t.n; i++) { const k = Math.floor(((Math.atan2(t.pz[i]! - cz, t.px[i]! - cx) / 6.28319 + 1) % 1) * 72); rim[k] = Math.max(rim[k]!, Math.hypot(t.px[i]! - cx, t.pz[i]! - cz)); } for (let i = 0; i < 72; i++) if (!rim[i]) rim[i] = rim[(i + 71) % 72]!; }
  /** Metres behind the shore of the fjord, less than 0 on the water. It lies along the long side of the circuit and goes on beyond both ends. */ const shore = (x: number, z: number): number => { const q = (x - cx) / Math.max(400, B.maxX - B.minX); return Math.abs(z - cz - 70 * Math.sin(q * 4.4) - (B.maxZ - B.minZ) * 0.04) - (B.maxZ - B.minZ) * 0.335 - 60 * (noise(x / 240, z / 700 + 3) - 0.5) - 26 * (noise(x / 70, z / 70 + 8) - 0.5); };
  /** How high the slope is without any wood or road on it: a plane through everything there is of the road. */ const lie = ((): [number, number, number] => { let n = 0, mx = 0, mz = 0, my = 0, xx = 1, zz = 1, xz = 0, xy = 0, zy = 0; for (const [x, z, y] of pegs) { n++; mx += x; mz += z; my += y; } mx /= n || 1; mz /= n || 1; my /= n || 1; for (const [x, z, y] of pegs) { const a = x - mx, b = z - mz, h = y - my; xx += a * a; zz += b * b; xz += a * b; xy += a * h; zy += b * h; } const D = xx * zz - xz * xz || 1, gx = (xy * zz - zy * xz) / D, gz = (zy * xx - xy * xz) / D; return [gx, gz, my - gx * mx - gz * mz]; })(), tilt = (x: number, z: number): number => Math.max(low - 4, lie[0] * x + lie[1] * z + lie[2]);
  /** The wild land without a road in it, `over` metres from the barrier. */
  const wild = (x: number, z: number, over: number, y0: number): number => {
    const out = Math.max(0, B.minX - x, x - B.maxX, B.minZ - z, z - B.maxZ);
    if (realm === "islands") return y0 + (rough(x / 62, z / 62) - 0.42) * 17;
    if (realm === "lunar") return y0 + (rough(x / 210, z / 210) - 0.45) * 26 + crater(x, z) + smooth(330, 900, out) * 210 * rough(x / 300, z / 300) ** 1.4;
    /* Islands: a hill in the middle, a beach or a cliff at the edge, and from there on only sea floor. */
    if (realm === "isles") { const c = inside(x, z); return lerp(level - 16, Math.max(level + 2.6, y0 - 1) + (rough(x / 74, z / 74) - 0.36) * 24 * smooth(8, 60, c), smooth(-30, 15 + 20 * noise(x / 90, z / 90), c)); }
    /* A valley full of water. The walls go up at once, and the further away the higher. */
    if (realm === "fjord") { const u = shore(x, z), r = 1 - Math.abs(rough(x / 330, z / 330) * 2 - 1); return u < 0 ? level - 2 - smooth(0, -50, u) * 26 : level + 2.4 + smooth(0, 60, u) * 9 + (rough(x / 60, z / 60) - 0.4) * 9 * smooth(10, 50, u) + smooth(30, 900, u) * (230 + 560 * r * r) + smooth(24, 150, u) * 70 * r; }
    /* One slope from the peak down to the village, the wood on both sides of it, and higher ground all round. */
    if (realm === "piste") { const r = 1 - Math.abs(rough(x / 300, z / 300) * 2 - 1), aside = smooth(60, 700, out); return lerp(y0, tilt(x, z), smooth(90, 420, over)) + (rough(x / 66, z / 66) - 0.45) * 13 * smooth(8, 60, over) + aside * (60 + 380 * r * r) * smooth(-250, 500, tilt(x, z)); }
    if (realm === "glacier") { const r = 1 - Math.abs(rough(x / 230, z / 230) * 2 - 1); return y0 + (rough(x / 80, z / 80) - 0.4) * 15 + smooth(90, 520, over) * 150 * r * r + smooth(200, 800, out) * 230 * r; }
    if (realm === "magma") { const a = ((Math.atan2(z - cz, x - cx) / 6.28319 + 1) % 1) * 72, i = Math.floor(a), R = lerp(rim[i % 72]!, rim[(i + 1) % 72]!, a - i), q = Math.hypot(x - cx, z - cz); const r = 1 - Math.abs(rough(x / 170, z / 170) * 2 - 1); return q < R ? lerp(y0 + (rough(x / 45, z / 45) - 0.4) * 9, level - 9, smooth(26, 120, over)) : y0 + (rough(x / 55, z / 55) - 0.35) * 14 + smooth(70, 620, q - R) * (90 + 330 * r); }
    return y0;
  };
  /** Under a bridge the ground falls away: how much of the chasm is at a point, 0 to 1. */
  const chasm = (x: number, z: number): number => { if (!field || !gaps) return 0; const ice = realm === "glacier", [g, dg] = gaps(x, z); if (dg > 300) return 0; const [j, dl] = solid(x, z), closer = dl - Math.max(t.wallL[j]!, t.wallR[j]!) - (dg - t.wallL[g]!), wob = (noise(x / 40, z / 40 + 7) - 0.5) * 26; return smooth(6, ice ? 32 : 62, closer + wob) * smooth(ice ? 260 : 190, ice ? 90 : 60, dg + wob); };
  const land = (x: number, z: number): { y: number; far: number } => {
    const [i, dist] = nearest(x, z); loc.i = i; locate(t, x, z, loc);
    const d = loc.d, R = t.wallR[loc.i]!, L = t.wallL[loc.i]!, w = d > 0 ? R : L, over = Math.abs(d) < dist * 0.7 ? dist - w : Math.abs(d) - w, bridge = on[loc.i] === 1, y0 = country(x, z);
    if (S.kind === "plate") { at(t, loc.s, d > 0 ? R : -L, G); const edge = G.y; at(t, loc.s, d > 0 ? -L : R, G); const y = lerp(over < 4 ? Math.min(edge, G.y, t.py[loc.i]!) - 1.3 : edge - 0.45, y0 - 0.45, smooth(4, 26, over)); return { y: bridge ? Math.min(y, t.py[loc.i]! - 2.2 - 0.05 * Math.max(0, 30 - over)) : y, far: over }; }
    let y = wild(x, z, over, y0);
    if (!bridge) { at(t, loc.s, d > 0 ? R : -L, G); const edge = G.y; at(t, loc.s, d > 0 ? -L : R, G); y = lerp(over < 5 ? Math.min(edge, G.y, t.py[loc.i]!) - 1.3 : edge - 0.45, y, smooth(7, realm === "islands" ? 46 : 80, over)); }
    // Where the bridge begins the ground stays below the deck.
    const gap = chasm(x, z); if (gap > 0) y = lerp(y, level - (sea ? 14 : 8) + (rough(x / 40, z / 40) - 0.5) * (realm === "magma" || sea ? 4 : 16), gap);
    if (bridge) y = Math.min(y, t.py[loc.i]! - 4.4 - smooth(0, 30, over) * 1.5 + Math.max(0, over - 24) * 0.6);
    if (S.kind === "float") { const f = inside(x, z); y -= (1 - smooth(0, 22, f)) ** 2 * 7; }
    return { y, far: over };
  };

  // --- The mesh: small squares near the road, big ones out in the country, with an apron where they meet. ---
  const cell = field ? (o.detail > 0.6 ? 12 : 16) : 11, Q = 8, side = cell * Q, x0 = B.minX - PAD, z0 = B.minZ - PAD, tx = Math.ceil((B.maxX - B.minX + PAD * 2) / side), tz = Math.ceil((B.maxZ - B.minZ + PAD * 2) / side), W = tx * Q + 1, H = tz * Q + 1;
  const hs = new Float32Array(W * H).fill(NaN), fs = new Float32Array(W * H), es = new Float32Array(W * H).fill(1e3), raw = (i: number, j: number): number => { i = clamp(i, 0, W - 1); j = clamp(j, 0, H - 1); const k = j * W + i; if (Number.isNaN(hs[k]!)) { const h = land(x0 + i * cell, z0 + j * cell); hs[k] = h.y; fs[k] = h.far; if (!field) es[k] = inside(x0 + i * cell, z0 + j * cell); } return hs[k]!; };
  const reach = field ? 190 : S.shelf[1] + 60, fine = new Uint8Array(tx * tz); for (let j = 0; j < tz; j++) for (let i = 0; i < tx; i++) { const [k, d] = (field ? nearest : solid)(x0 + (i + 0.5) * side, z0 + (j + 0.5) * side), near = d < reach + side * 0.71 + Math.max(t.wallL[k]!, t.wallR[k]!); fine[j * tx + i] = near ? 1 : field ? 0 : 2; }
  const top = landMaterial(realm, S, level, o), base = field ? null : S.kind === "float" ? rockMaterial(S, o) : wallMaterial(realm, S, o), T = 5;
  const root = (x: number, z: number, y: number, f: number): number => { const n = noise(x / 38 + 11, z / 38); return y - (Math.max(0, f) ** 0.72 * 3.1 * (0.6 + 0.9 * n) + smooth(14, 80, f) * 62 * noise(x / 57, z / 57 + 5) ** 2 + smooth(0, 9, f) * (3 + 6 * noise(x / 15, z / 15))); };
  type V = { x: number; y: number; z: number; f: number; e: number; nx: number; ny: number; nz: number };
  for (let tj = 0; tj < tz; tj += T) for (let ti = 0; ti < tx; ti += T) {
    const F = new Faces({ aF: 1, aE: 1 }), U = new Faces({ aF: 1, aE: 1 });
    for (let j = tj; j < Math.min(tz, tj + T); j++) for (let i = ti; i < Math.min(tx, ti + T); i++) {
      const kind = fine[j * tx + i]!; if (kind === 2) continue; const s = kind === 1 ? 1 : 4, n = Q / s, vs: V[] = []; /* Nobody sees the bottom of the sea. */ if (sea && ((): boolean => { for (let b = 0; b <= Q; b += 4) for (let a = 0; a <= Q; a += 4) if (raw(i * Q + a, j * Q + b) > level - 4) return false; return true; })()) continue;
      for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) { const u = i * Q + a * s, v = j * Q + b * s, y = raw(u, v), dx = (raw(u - s, v) - raw(u + s, v)) / (2 * s * cell), dz = (raw(u, v - s) - raw(u, v + s)) / (2 * s * cell), l = 1 / Math.hypot(dx, 1, dz), k = v * W + u; vs.push({ x: x0 + u * cell, y, z: z0 + v * cell, f: fs[k]!, e: es[k]!, nx: dx * l, ny: l, nz: dz * l }); }
      const put = (q: V): number => F.corner(q.x, q.y, q.z, q.nx, q.ny, q.nz, q.f, q.e);
      if (field) {
        const first = F.count; vs.forEach(put); for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = first + b * (n + 1) + a; F.tri(k, k + n + 1, k + 1); F.tri(k + 1, k + n + 1, k + n + 2); }
        if (s > 1) for (const [a, b, da, db] of [[0, 0, 1, 0], [0, n, 1, 0], [0, 0, 0, 1], [n, 0, 0, 1]] as const) for (let q = 0; q < n; q++) { const A = vs[(b + db * q) * (n + 1) + a + da * q]!, C = vs[(b + db * (q + 1)) * (n + 1) + a + da * (q + 1)]!, k = put(A); put(C); put({ ...C, y: C.y - 26 }); put({ ...A, y: A.y - 26 }); F.quad(k, k + 1, k + 2, k + 3); F.quad(k + 3, k + 2, k + 1, k); }
        continue;
      }
      // Cut along the edge, so that the coast is a line and not a staircase.
      const mix = (p: V, q: V): V => { const k = p.e / (p.e - q.e), m = (a: number, b: number): number => a + (b - a) * k; return { x: m(p.x, q.x), y: m(p.y, q.y), z: m(p.z, q.z), f: m(p.f, q.f), e: 0, nx: m(p.nx, q.nx), ny: m(p.ny, q.ny), nz: m(p.nz, q.nz) }; };
      const tri = (a: V, b: V, c: V): void => {
        const P = [a, b, c]; if (P.every((q) => q.e <= 0)) return; const poly: V[] = [], cut: V[] = []; for (let q = 0; q < 3; q++) { const p = P[q]!, r = P[(q + 1) % 3]!; if (p.e > 0) poly.push(p); if (p.e > 0 !== r.e > 0) { const m = mix(p, r); poly.push(m); cut.push(m); if (cut.length === 1 && p.e <= 0) cut.reverse(); } }
        const k = F.count; poly.forEach(put); for (let q = 1; q + 1 < poly.length; q++) F.tri(k, k + q, k + q + 1);
        const deep = (q: V): number => (S.kind === "float" ? root(q.x, q.z, q.y, q.e) : q.y - S.thick), u = U.count;
        poly.forEach((q) => { if (S.kind === "plate") { U.corner(q.x, deep(q), q.z, 0, -1, 0, q.f, 99); return; } const y = deep(q), h = 3, ex = (deep({ ...q, x: q.x + h, e: inside(q.x + h, q.z) }) - y) / h, ez = (deep({ ...q, z: q.z + h, e: inside(q.x, q.z + h) }) - y) / h, cx_ = clamp(ex, -3, 3), cz_ = clamp(ez, -3, 3), l = 1 / Math.hypot(cx_, 1, cz_); U.corner(q.x, y, q.z, cx_ * l, -l, cz_ * l, q.f, q.y - y); }); for (let q = 1; q + 1 < poly.length; q++) U.tri(u, u + q + 1, u + q);
        // Straight sides of what was built.
        if (S.kind === "plate" && cut.length === 2) { const [p, r] = cut as [V, V], [, dp] = solid(p.x, p.z), ex = r.x - p.x, ez = r.z - p.z, l = 1 / (Math.hypot(ex, ez) || 1), g = 2, sx = (solid(p.x + g, p.z)[1] - dp) / g, sz = (solid(p.x, p.z + g)[1] - dp) / g, flip = ez * sx - ex * sz < 0 ? -1 : 1, nx = ez * l * flip, nz = -ex * l * flip, a0 = U.corner(p.x, p.y, p.z, nx, 0, nz, 0, 0); U.corner(r.x, r.y, r.z, nx, 0, nz, 0, 0); U.corner(r.x, r.y - S.thick, r.z, nx, 0, nz, 0, S.thick); U.corner(p.x, p.y - S.thick, p.z, nx, 0, nz, 0, S.thick); if (flip > 0) U.quad(a0, a0 + 1, a0 + 2, a0 + 3); else U.quad(a0 + 3, a0 + 2, a0 + 1, a0); }
      };
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = b * (n + 1) + a, p = vs[k]!, q = vs[k + 1]!, r = vs[k + n + 1]!, w = vs[k + n + 2]!; tri(p, r, q); tri(q, r, w); }
    }
    if (F.count) o.add(F.done(), top, false, true); if (U.count && base) o.add(U.done(), base, false, false);
  }
  const drawn = (x: number, z: number): number => { const s = field && !fine[clamp(Math.floor((z - z0) / side), 0, tz - 1) * tx + clamp(Math.floor((x - x0) / side), 0, tx - 1)] ? 4 : 1, u = clamp((x - x0) / cell, 0, W - 1.001), v = clamp((z - z0) / cell, 0, H - 1.001), i = Math.floor(u / s) * s, j = Math.floor(v / s) * s, a = (u - i) / s, b = (v - j) / s, h = (e: number, f: number): number => raw(i + e * s, j + f * s); return a + b <= 1 ? h(0, 0) + (h(1, 0) - h(0, 0)) * a + (h(0, 1) - h(0, 0)) * b : h(1, 1) + (h(0, 1) - h(1, 1)) * (1 - a) + (h(1, 0) - h(1, 1)) * (1 - b); };
  /** Nothing is put where there is no ground, or none that anybody would want to stand on. */
  const taken = (x: number, z: number, room: number): boolean => { if (!field) return inside(x, z) < room + 3; const y = drawn(x, z); if ((realm === "magma" && y < level + 5) || (sea && y < level + 1.6) || chasm(x, z) > 0.12) return true; const r = Math.max(4, room), a = drawn(x + r, z), b = drawn(x - r, z), c = drawn(x, z + r), d = drawn(x, z - r); return Math.max(a, b, c, d, y) - Math.min(a, b, c, d, y) > 3 + r * 0.55; };

  // Roofs: one straight piece of solid road in the ice, one through a house in the city. Tubes: whatever lies below the water.
  const roofs: [number, number][] = [], tubes: [number, number][] = [];
  if (realm === "abyss") for (const sp of spans) { let a = -1, b = -1; for (let q = 0; q < sp.n; q++) { const i = (sp.a + q) % t.n; if (t.py[i]! < level + 3) { if (a < 0) a = q; b = q; } } if (a >= 0) tubes.push([(sp.a + a) * t.ds, (sp.a + b) * t.ds]); }
  if (realm === "glacier" || realm === "heights" || realm === "fjord") { const want = realm === "fjord" ? 230 : realm === "glacier" ? 150 : 96, rock = realm !== "heights"; let best = -1, soft = Infinity; for (let s = 500; s < t.length - 500; s += 12) { let k = 0, ok = true; for (let q = -20; q <= want + 20 && ok; q += 6) { const i = Math.floor((s + q) / t.ds) % t.n; ok = (rock ? !on[i] : !!on[i]) && (realm !== "fjord" || t.py[i]! > level + 30) && Math.abs(t.wallL[i]! - t.wallR[i]!) < 3; k = Math.max(k, Math.abs(t.k[i]!)); } if (ok && k < soft - 1e-4) { soft = k; best = s; } } if (best >= 0) roofs.push([best, best + want]); }
  return { land, nearest, crossings: [], built: () => false, taken, noise, drawn, material: top, scape: S, realm, spans, on, level, inside, roofs, tubes };
}

const C = (v: string): { value: THREE.Color } => ({ value: new THREE.Color(v) });
const HEAD = `varying vec3 vW,vG; varying float vF,vE; uniform float uTime,uNight,uLevel; uniform vec3 uC1,uC2,uRock,uL1,uL2;\n${NOISE}\n${TILE_GLSL}`;
function dress(m: THREE.MeshStandardMaterial, S: Scape, level: number, o: TerrainOptions, colour: string, glow = "", light = ""): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: o.uTime, uNight: { value: o.mood.lights }, uLevel: { value: level }, uC1: C(S.c1), uC2: C(S.c2), uRock: C(S.rock), uL1: C(S.light), uL2: C(S.light2) }, TILES);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aF,aE; varying float vF,vE; varying vec3 vW,vG;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvF=aF; vE=aE; vW=position; vG=normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${HEAD}`).replace("#include <color_fragment>", `float far_=length(vViewPosition), rough=.95; vec2 gX=dFdx(vW.xz), gY=dFdy(vW.xz); vec3 N_=normalize(vG); ${colour}`).replace("#include <roughnessmap_fragment>", "float roughnessFactor=rough;").replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${glow}`).replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${light}`);
  }; return m;
}
const photo = (name: string, size: number, near = lean ? 45 : 80): string => `vec4 pt=vec4(1.); if(far_<${near}.) pt=near_(patchOf(${name},vW.xz,gX,gY,${size.toFixed(2)}),far_,${near}.);`;
/** The top of it: grass, black rock with fire in the cracks, deck plates, snow or dust. */
function landMaterial(realm: Realm, S: Scape, level: number, o: TerrainOptions): THREE.Material {
  const m = std({ roughness: 0.95, envMapIntensity: realm === "glacier" ? 0.7 : 0.4 }, S.kind === "plate" && !lean);
  /* Floodlights stand at the road, further off it is dark. */ const dim = `${S.trees ? DULL("1.") : ""} reflectedLight.directDiffuse*=mix(1.,.10+.90*exp(-max(0.,vF)/60.),uNight);`;
  if (realm === "islands") return dress(m, S, level, o, `${photo("uGrassT", PATCH.grass)} float n1=fb(vW.xz*.02), n2=fb(vW.xz*.31); vec3 c=mix(uC1,uC2,smoothstep(.3,.7,n1))*(.62+.62*n2)*pt.rgb; float cliff=smoothstep(.80,.62,N_.y+.12*(n2-.5))+smoothstep(3.2,.2,vE-n2*2.); c=mix(c,uRock*(.55+.7*n2)*(.8+.3*sin(vW.y*1.3+n1*8.)),clamp(cliff,0.,1.)); diffuseColor.rgb=c;`, "", dim);
  if (realm === "magma") return dress(m, S, level, o, `${photo("uStoneT", PATCH.stones)} float n1=fb(vW.xz*.018), n2=fb(vW.xz*.23), ash=smoothstep(.45,.7,n1)*smoothstep(.75,.95,N_.y); vec3 c=mix(mix(uC1,uC2,n2),vec3(.13,.12,.115),ash*.7)*(.7+.6*n2)*pt.rgb; diffuseColor.rgb=c;`,
    /* Cracks: thin where it is high, wide open at the lake. */ `{ float up=clamp((vW.y-uLevel)/46.,0.,1.); vec2 q=vW.xz*.052+vec2(vn(vW.zx*.13),vn(vW.xz*.13))*.8; float a=${lean ? "abs(fb(q)-.5)" : "min(abs(fb(q)-.5),abs(fb(q*2.7+5.)-.5)*1.7)"}, w=mix(.024,.005,up), fw=fwidth(q.x)+fwidth(q.y), cr=${lean ? "far_>420.?0.:" : ""}smoothstep(w+fw*.35,w*.2,a)*clamp(w/(fw*.6+w*.5),0.,1.)*smoothstep(.35,.62,fb(vW.xz*.006)+(1.-up)*.35); float beat=.75+.35*sin(uTime*.7+vW.x*.02+vW.z*.013); totalEmissiveRadiance+=mix(vec3(1.,.16,.02),vec3(1.,.55,.12),cr)*cr*beat*mix(5.,1.3,up)*smoothstep(1.5,7.,vF); totalEmissiveRadiance+=vec3(1.,.22,.04)*(exp(-max(0.,vW.y-uLevel)/9.)*.55+.035*exp(-max(0.,vW.y-uLevel)/60.)); }`, dim);
  if (realm === "glacier") return dress(m, S, level, o, `float n1=fb(vW.xz*.03), n2=fb(vW.xz*.4), st=smoothstep(.90,.66,N_.y+.1*(n1-.5)); vec3 snow=mix(uC1,uC2,.35+.65*n2)*(.86+.2*n1); float band=mix(.5+.5*sin(vW.y*.9+n1*9.),.5,smoothstep(90.,320.,far_)); vec3 ice=mix(uRock,vec3(.55,.83,.95),band*.5*n2+.12)*(.6+.5*n2); diffuseColor.rgb=mix(snow,ice,st)*.86; rough=mix(.92,.58,st);`,
    `{ float st=smoothstep(.90,.66,N_.y), deep=smoothstep(uLevel+44.,uLevel-4.,vW.y); totalEmissiveRadiance+=vec3(.03,.32,.46)*st*(.18+.9*deep)*(.6+.8*fb(vW.xz*.05+vW.y*.04)); if(st<.5&&far_<60.) totalEmissiveRadiance+=vec3(.8,.95,1.)*step(.9965,h21(floor(vW.xz*9.)))*(.4+uNight)*(1.-far_/60.); }`, "reflectedLight.directDiffuse*=mix(1.,.16+.84*exp(-max(0.,vF)/60.),uNight);");
  const slab = `float n1=fb(vW.xz*.02), n2=fb(vW.xz*.31), st=smoothstep(.86,.62,N_.y+.14*(n2-.5)); vec3 stone=uRock*(.34+.60*n2+.75*fb(vec2((vW.x+vW.z)*.35,vW.y*1.3+n1*30.)*.09)); float wet=smoothstep(uLevel+2.2,uLevel+.6,vW.y+n2);`, wave = "{ float w_=vW.y-uLevel-.22-.20*sin(uTime*.7+fb(vW.xz*.09)*9.); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.80,.84),smoothstep(.22,.02,abs(w_))*step(uLevel-.4,vW.y)*.8); }";
  if (realm === "isles") return dress(m, S, level, o, `${photo("uGrassT", PATCH.grass)} ${slab} vec3 c=mix(uC1,uC2,smoothstep(.3,.7,n1))*(.62+.62*n2)*pt.rgb*mix(1.,.55+.95*fb(vW.xz*1.35),smoothstep(10.,50.,far_)*smoothstep(600.,200.,far_)); c=mix(c,vec3(.20,.17,.085)*(.6+.7*n2),.55*smoothstep(.52,.70,fb(vW.zx*.055+4.))); float sand=smoothstep(uLevel+3.4,uLevel+1.9,vW.y+n2*1.6); c=mix(c,vec3(.42,.36,.26)*(.75+.4*n2),sand*(1.-st)); c=mix(c,stone,st); diffuseColor.rgb=c*mix(1.,.45,wet); rough=mix(.95,.5,wet); ${wave}`, "", dim);
  if (realm === "fjord") return dress(m, S, level, o, `${photo("uGrassT", PATCH.grass)} ${slab} vec3 c=mix(uC1,uC2,smoothstep(.3,.7,n1))*(.62+.62*n2)*pt.rgb*mix(1.,.55+.95*fb(vW.xz*1.35),smoothstep(10.,50.,far_)*smoothstep(600.,200.,far_)); c=mix(c,vec3(.20,.17,.085)*(.6+.7*n2),.55*smoothstep(.52,.70,fb(vW.zx*.055+4.))); c=mix(c,vec3(.16,.16,.10)*(.6+.8*n2),smoothstep(uLevel+120.,uLevel+260.,vW.y)); c=mix(c,stone,st); float snow=smoothstep(uLevel+190.,uLevel+330.,vW.y+90.*(n1-.5)+30.*n2)*smoothstep(.55,.78,N_.y+.1*n2); c=mix(c,vec3(.74,.82,.90)*(.8+.3*n2),snow); diffuseColor.rgb=c*mix(1.,.42,wet); rough=mix(.95,.5,wet); ${wave}`,
    /* What the lights in the sky leave on the slopes. */ "totalEmissiveRadiance+=diffuseColor.rgb*vec3(.10,.75,.45)*uNight*.10*(.4+.6*N_.y)*(.7+.6*sin(uTime*.21+vW.x*.0021+vW.z*.0013));", dim);
  if (realm === "piste") return dress(m, S, level, o, `float n1=fb(vW.xz*.03), n2=fb(vW.xz*.4), st=smoothstep(.72,.50,N_.y+.1*(n1-.5)); vec3 c=mix(uC1,uC2,.35+.65*n2)*(.84+.24*n1); /* Fresh from the machine: a rib every hand's breadth, a seam every five metres. */ float run=smoothstep(46.,30.,vF)*smoothstep(1.5,4.,vF); vec2 q=vec2(dot(vW.xz,vec2(.94,.34)),vW.y); float fw=fwidth(q.x); c*=1.-run*(.20*smoothstep(.2,.8,abs(fract(q.x*4.)-.5)*2.)*smoothstep(.12,.03,fw)+.16*smoothstep(.06+fw,.0,abs(fract(q.x/5.)-.5)*5.)); c=mix(c,uRock*(.5+.7*n2),st*.85); diffuseColor.rgb=c*.80; rough=.86;`,
    "if(far_<50.) totalEmissiveRadiance+=vec3(.8,.92,1.)*step(.9972,h21(floor(vW.xz*11.)))*(.25+.6*uNight)*(1.-far_/50.);", "reflectedLight.directDiffuse*=mix(1.,.20+.80*exp(-max(0.,vF)/75.),uNight);");
  if (realm === "lunar") return dress(m, S, level, o, `${photo("uStoneT", PATCH.stones)} float n1=fb(vW.xz*.011), n2=fb(vW.xz*.29), n3=fb(vW.xz*1.9); vec3 c=mix(uC1,uC2,smoothstep(.32,.68,n1))*(.55+.5*n2+.25*n3)*mix(vec3(1.),pt.rgb,.6); /* wheel tracks of whoever built this */ float tr=smoothstep(.34,.2,abs(abs(vF-9.5-1.6*vn(vW.xz*.02))-.9)); c*=1.-.25*tr*step(.4,vn(vec2(vF,vW.x+vW.z)*2.1)); diffuseColor.rgb=c*.62;`);
  // Plates with seams, a painted edge and a line of light where it ends.
  return dress(m, S, level, o, `vec2 p=vW.xz/${realm === "heights" ? "5.2" : "7.5"}; p.x+=.5*step(.5,fract(p.y*.5)); vec2 w=fwidth(p)+1e-4, q=abs(fract(p)-.5); float seam=max(smoothstep(.5-.012-w.x,.5-.004,q.x),smoothstep(.5-.012-w.y,.5-.004,q.y))*(1.-smoothstep(.12,.5,max(w.x,w.y))), n2=fb(vW.xz*.31); vec3 c=mix(uC1,uC2,h21(floor(p)))*(.80+.22*n2)*(1.-.55*seam); float haz=smoothstep(3.1,2.9,vE)*smoothstep(1.3,1.5,vE); c=mix(c,mix(vec3(.02),uL2,step(.5,fract((vW.x+vW.z)*.32)))*.8,haz*.85); diffuseColor.rgb=c*.75; rough=.55+.25*n2;`,
    `{ float e=smoothstep(1.1,.7,vE)*smoothstep(.15,.4,vE); totalEmissiveRadiance+=uL1*e*(1.2+2.4*uNight); }`, dim);
}
/** The underside of an island: layers of rock, dark and damp at the bottom, roots and moss below the edge. */
function rockMaterial(S: Scape, o: TerrainOptions): THREE.Material {
  return dress(std({ roughness: 1, envMapIntensity: 0.55 }), S, 0, o, `float n1=fb(vec2(vW.x+vW.z,vW.y*2.)*.05), n2=fb(vec2(vW.x-vW.z,vW.y)*.21); float lay=.5+.5*sin(vW.y*.75+n1*7.); vec3 c=mix(uRock*.62,uRock*1.05,lay)*(.55+.75*n2); c=mix(c,vec3(.09,.13,.05),smoothstep(9.,0.,vE)*smoothstep(.35,.6,n2)); c*=mix(1.,.55,smoothstep(20.,90.,vE)); diffuseColor.rgb=c;`);
}
/** Sides and bottom of what was built. In the city they are the fronts of houses. */
function wallMaterial(realm: Realm, S: Scape, o: TerrainOptions): THREE.Material {
  const m = std({ roughness: 0.6, metalness: 0.25, envMapIntensity: 0.6 }, !lean);
  if (realm === "heights") return dress(m, S, 0, o, `float u=(vW.x*(-N_.z)+vW.z*N_.x), fl=vW.y/3.6, down=step(.5,-N_.y); vec2 id=floor(vec2(u/2.6,fl)); vec2 q=fract(vec2(u/2.6,fl)); float win=step(.12,q.x)*step(q.x,.88)*step(.2,q.y)*step(q.y,.82)*(1.-down); diffuseColor.rgb=mix(uC1*.8,vec3(.02,.025,.04),win); rough=mix(.8,.2,win);`,
    `{ float lit=step(.52,h21(id))*win, on=.35+1.1*h21(id+3.); vec3 wc=mix(vec3(1.,.72,.42),vec3(.6,.85,1.),step(.7,h21(id+7.))); float w=max(fwidth(u),fwidth(vW.y)), k=1.-smoothstep(1.2,4.,w); totalEmissiveRadiance+=wc*mix(.16,lit*on,k)*(1.-down)*(.12+uNight*.85); float e=smoothstep(1.4,1.,vE)*smoothstep(.2,.6,vE)+smoothstep(.5,.2,abs(fract(vE/36.)-.5)*36.)*.6; totalEmissiveRadiance+=mix(uL1,uL2,step(.5,h21(vec2(floor(vE/36.),1.))))*e*(1.-down)*(.8+2.*uNight); }`);
  return dress(m, S, 0, o, `float n2=fb(vec2(vW.x+vW.z,vW.y)*.4), down=step(.5,-N_.y); vec2 p=vW.xz/6.; vec2 q=abs(fract(p)-.5); float rib=max(smoothstep(.42,.46,q.x),smoothstep(.42,.46,q.y))*down; diffuseColor.rgb=mix(uRock,uC1,rib+.35*(1.-down))*(.55+.5*n2)*.7;`, `{ float e=smoothstep(1.3,1.,vE)*smoothstep(.4,.7,vE)*(1.-step(.5,-N_.y)); totalEmissiveRadiance+=uL1*e*(1.4+2.2*uNight); }`);
}
