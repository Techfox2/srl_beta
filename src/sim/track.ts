/**
 * Tracks. A track is a closed loop of nodes (what the track builder edits); everything else is
 * derived: a curvature-continuous centreline, banking, kerbs, run-off and barriers.
 * World axes: x east, y up, z south. "Lateral" d is metres to the RIGHT of the direction of travel.
 */
import { clamp, len2, len3, lerp, loopDiff, mod, smooth } from "./math.ts";
import { layKerbs } from "./kerbs.ts";
import { depths, layRunoff } from "./runoff.ts";
import { buildPit, findPit, type PitLane } from "./pit.ts";

export interface TrackNode {
  x: number; z: number;
  /** Elevation, m. */ y: number;
  /** Banking, degrees. Positive lifts the right-hand edge (for left turns), negative the left. */ b: number;
  /** Full width of the racing surface, m. */ w: number;
  /** Speedway section: the wall stands right at the road on this side (1 right, -1 left), with a wide apron on the other. */ o?: 1 | -1;
  /** Room to the barrier here, m, where it differs from the rest of the circuit. */ m?: number;
}
export type Runoff = "grass" | "gravel" | "tarmac";
export type TimeOfDay = "night" | "dusk" | "dawn" | "day" | "rain";
export interface TrackTheme {
  time: TimeOfDay;
  /** What stands around the circuit. */ setting: "forest" | "desert" | "coast" | "city" | "plain" | "void";
  /** A place that exists nowhere: it brings its own ground, sky and light. */ realm?: Realm;
}
/** Islands in the sky, a volcano, the sea and what is under it, a city without a ground floor, a glacier, the moon, a ring above everything, islands in the sea, a fjord, a ski slope. New ones go to the end: track codes count them. */
export const REALM = ["islands", "magma", "abyss", "heights", "glacier", "lunar", "orbit", "isles", "fjord", "piste"] as const;
export type Realm = (typeof REALM)[number];
export interface TrackSpec {
  v: 1;
  id: string;
  name: string;
  author: string;
  /** A kart track is one for learning: tyres instead of steel, a hut instead of grandstands. */ kind: "oval" | "road" | "street" | "kart";
  /** Metres from the racing surface to the barrier. */ margin: number;
  runoff: Runoff;
  theme: TrackTheme;
  /** Side of the pit lane. Left out: wherever it fits best. */ pit?: "left" | "right" | "none";
  /** Width of the kerbs at an apex, m. Left out: what is usual. 0: none. */ kerb?: number;
  nodes: TrackNode[];
}

export interface Track {
  spec: TrackSpec;
  n: number; ds: number; length: number;
  px: Float64Array; py: Float64Array; pz: Float64Array;
  /** Unit horizontal tangent. */ tx: Float64Array; tz: Float64Array;
  /** Rise per horizontal metre along the track. */ grade: Float64Array;
  /** tan(banking), positive = right edge higher. */ bank: Float64Array;
  hw: Float64Array;
  /** Signed curvature 1/m, positive = left turn. */ k: Float64Array;
  /** Lateral distance (positive number) to the barrier on each side. */ wallL: Float64Array; wallR: Float64Array;
  /** Speedway sections: 1 where the wall stands at the road on the right, -1 on the left, 0 on ordinary road. */ bowl: Int8Array;
  /** Kerb strength 0..1 on each side. */ kerbL: Float64Array; kerbR: Float64Array; /** How wide it is there, m, and how much of that again is painted or artificial ground behind it. */ wideL: Float64Array; wideR: Float64Array; rim: number; /** Metres of tarmac beside the road, and what lies beyond them, see runoff.ts. */ runL: Float64Array; runR: Float64Array; soilL: Uint8Array; soilR: Uint8Array;
  /** The pit lane, or why there is none. */ pit: PitLane | null; noPit: string;
  /** Metres of tarmac beside the road on the pit side. */ pave: Float64Array;
  /** Where dry races have left their rubber, as metres from the middle. Worked out when it first rains here (`groove` in line.ts). */ rubber: Float64Array | null;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number };
}

/** Speedways start rolling, also the ones with a road course inside. */
export const rollingStart = (t: Track): boolean => t.bowl[0] !== 0;
/** What a circuit may be made of. */
export const LIMITS = { nodes: 700, reach: 6000, lap: 25000, /** Rise per metre. The steepest race track there is has a little less. */ steep: 0.25 } as const;
/** So often a piece of road is held against another one while a track is built. The longest lap there can be, folded as tightly as it may lie, needs less than half of it. Only a scribble on one spot gets there, and it would take seconds. */
const LOOKS = 8e6;
export const SURFACE = { road: 0, kerb: 1, grass: 2, gravel: 3, tarmac: 4, /** Painted concrete or artificial grass behind a kerb. */ turf: 5 } as const;
/** Grip in the rain, against the average of a wet road. The rubber and oil of dry days make the usual line slippery, the rough tarmac beside it lets the water go, and wet paint is like soap. */
export function damp(t: Track, i: number, d: number, surface: number): number {
  if (surface === SURFACE.kerb) return 0.84; if (surface === SURFACE.turf) return 0.78; if (surface > SURFACE.kerb || !t.rubber) return 1; const g = d - t.rubber[i]!; return 1.12 - 0.3 * Math.exp(-(g * g) / 1.9);
}

/** Second derivatives of a closed (periodic) cubic spline through ys at knots with spacing h. */
function periodicSpline(y: readonly number[], h: readonly number[]): Float64Array {
  const n = y.length;
  // Gauss-Seidel: the system is strictly diagonally dominant, so it converges quickly.
  const m = new Float64Array(n);
  for (let it = 0; it < 60; it++) {
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n, q = (i + 1) % n;
      const rhs = 6 * ((y[q]! - y[i]!) / h[i]! - (y[i]! - y[p]!) / h[p]!);
      m[i] = (rhs - h[p]! * m[p]! - h[i]! * m[q]!) / (2 * (h[p]! + h[i]!));
    }
  }
  return m;
}
const splineAt = (y0: number, y1: number, m0: number, m1: number, h: number, t: number): number => {
  const a = (1 - t) * h, b = t * h;
  return (m0 * a * a * a + m1 * b * b * b) / (6 * h) + (y0 / h - (m0 * h) / 6) * a + (y1 / h - (m1 * h) / 6) * b;
};
/** Slopes for a closed curve that never swings past its points, for banking, width and room. */
function steady(y: readonly number[], h: readonly number[]): Float64Array {
  const n = y.length, m = new Float64Array(n);
  for (let i = 0; i < n; i++) { const p = (i + n - 1) % n, a = (y[i]! - y[p]!) / h[p]!, b = (y[(i + 1) % n]! - y[i]!) / h[i]!; if (a * b > 0) { const u = 2 * h[i]! + h[p]!, v = h[i]! + 2 * h[p]!; m[i] = (u + v) / (u / a + v / b); } }
  return m;
}
const steadyAt = (y0: number, y1: number, m0: number, m1: number, h: number, t: number): number => { const e = t * t * (3 - 2 * t); return y0 + (y1 - y0) * e + h * t * (1 - t) * (m0 * (1 - t) - m1 * t); };

export function smoothLoop(a: Float64Array, passes: number, radius = 1): void {
  const n = a.length, t = new Float64Array(n);
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < n; i++) t[i] = 0.25 * a[mod(i - radius, n)]! + 0.5 * a[i]! + 0.25 * a[mod(i + radius, n)]!;
    a.set(t);
  }
}

export function buildTrack(spec: TrackSpec, targetDs = 2): Track {
  const N = spec.nodes, c = N.length;
  if (c < 4) throw new Error("A track needs at least 4 nodes");
  const h = N.map((a, i) => { const b = N[(i + 1) % c]!; return Math.max(0.5, len2(b.x - a.x, b.z - a.z)); });
  const xs = N.map((q) => q.x), zs = N.map((q) => q.z), ys = N.map((q) => q.y);
  const mx = periodicSpline(xs, h), mz = periodicSpline(zs, h), my = periodicSpline(ys, h);
  const bs = N.map((q) => q.b), ws = N.map((q) => q.w), rs = N.map((q) => q.m ?? spec.margin), mb = steady(bs, h), mw = steady(ws, h), mr = steady(rs, h);
  // Dense pass, then resample to even spacing.
  const dense: number[][] = [];
  let len = 0;
  for (let i = 0; i < c; i++) {
    const j = (i + 1) % c, steps = Math.max(4, Math.ceil(h[i]! / 0.5));
    for (let q = 0; q < steps; q++) {
      const t = q / steps, a = N[i]!, b = N[j]!;
      const x = splineAt(xs[i]!, xs[j]!, mx[i]!, mx[j]!, h[i]!, t), z = splineAt(zs[i]!, zs[j]!, mz[i]!, mz[j]!, h[i]!, t);
      const last = dense[dense.length - 1];
      if (last) len += len2(x - last[0]!, z - last[1]!);
      dense.push([x, z, splineAt(ys[i]!, ys[j]!, my[i]!, my[j]!, h[i]!, t), steadyAt(bs[i]!, bs[j]!, mb[i]!, mb[j]!, h[i]!, t), steadyAt(ws[i]!, ws[j]!, mw[i]!, mw[j]!, h[i]!, t), len, steadyAt(rs[i]!, rs[j]!, mr[i]!, mr[j]!, h[i]!, t), (t < 0.5 ? a.o : b.o) ?? 0]);
    }
  }
  const f0 = dense[0]!, l0 = dense[dense.length - 1]!;
  len += len2(f0[0]! - l0[0]!, f0[1]! - l0[1]!);
  dense.push([...f0.slice(0, 5), len, ...f0.slice(6)]);
  // Samples without a distance between them would keep every search below going for ever.
  if (!(len >= 1)) throw new Error("All nodes lie on one spot. Pull them apart.");
  const n = Math.max(32, Math.round(len / targetDs)), ds = len / n;
  const F = () => new Float64Array(n);
  const px = F(), py = F(), pz = F(), tx = F(), tz = F(), grade = F(), bank = F(), hw = F(), k = F(), room = F(), bowl = new Int8Array(n);
  let q = 0;
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    while (dense[q + 1]![5]! < s) q++;
    const a = dense[q]!, b = dense[q + 1]!, t = (s - a[5]!) / Math.max(1e-9, b[5]! - a[5]!);
    px[i] = lerp(a[0]!, b[0]!, t); pz[i] = lerp(a[1]!, b[1]!, t); py[i] = lerp(a[2]!, b[2]!, t);
    bank[i] = Math.tan((lerp(a[3]!, b[3]!, t) * Math.PI) / 180); hw[i] = lerp(a[4]!, b[4]!, t) / 2;
    room[i] = lerp(a[6]!, b[6]!, t); bowl[i] = (t < 0.5 ? a : b)[7]!;
  }
  smoothLoop(py, 6); smoothLoop(bank, 8);
  for (let i = 0; i < n; i++) {
    const a = mod(i - 1, n), b = (i + 1) % n;
    const dx = px[b]! - px[a]!, dz = pz[b]! - pz[a]!, l = len2(dx, dz) || 1;
    tx[i] = dx / l; tz[i] = dz / l; grade[i] = (py[b]! - py[a]!) / l;
  }
  for (let i = 0; i < n; i++) {
    const a = mod(i - 1, n), b = (i + 1) % n;
    // Heading change; left turn positive. right = (-tz, tx)
    const cross = tx[a]! * tz[b]! - tz[a]! * tx[b]!;
    k[i] = -Math.asin(clamp(cross, -1, 1)) / (2 * ds);
  }
  smoothLoop(k, 6);
  // Barriers: the margin, pulled in on the inside of tight bends and where two parts of the lap run close.
  const wallL = F(), wallR = F();
  const oval = spec.kind === "oval", far = depths(spec, len, n);
  const cell = 24, grid = new Map<string, number[]>(), over: number[] = [];
  let looks = 0;
  for (let i = 0; i < n; i += 2) {
    const key = `${Math.floor(px[i]! / cell)},${Math.floor(pz[i]! / cell)}`;
    (grid.get(key) ?? grid.set(key, []).get(key)!).push(i);
  }
  for (let i = 0; i < n; i++) {
    const w = hw[i]!, m = room[i]!;
    if (oval) bowl[i] = k[i]! < -0.001 ? -1 : 1;
    const o = bowl[i]!;
    let l = w + (o > 0 ? 26 : o < 0 ? 0.6 : m), r = w + (o < 0 ? 26 : o > 0 ? 0.6 : m);
    if (!o) {
      // More room on the outside of corners, where cars leave the road.
      const out = clamp(Math.abs(k[i]!) * 60, 0, 1) * m * (spec.kind === "street" ? 0.4 : 0.9);
      if (k[i]! > 0) r += out; else l += out;
      if (far) { l = Math.max(l, w + far[0][i]!); r = Math.max(r, w + far[1][i]!); }
    }
    const kk = k[i]!;
    if (kk > 1e-4) l = Math.min(l, Math.max(w + 1.2, 0.72 / kk));
    if (kk < -1e-4) r = Math.min(r, Math.max(w + 1.2, 0.72 / -kk));
    const cx = Math.floor(px[i]! / cell), cz = Math.floor(pz[i]! / cell);
    for (let gx = cx - 2; gx <= cx + 2; gx++) for (let gz = cz - 2; gz <= cz + 2; gz++) {
      const near = grid.get(`${gx},${gz}`); if (!near) continue; if ((looks += near.length) > LOOKS) throw new Error("Too much road lies on one spot. Spread it out.");
      for (const j of near) {
        if (Math.abs(loopDiff(i, j, n)) * ds < 70) continue;
        const dx = px[j]! - px[i]!, dz = pz[j]! - pz[i]!, d = -tz[i]! * dx + tx[i]! * dz;
        if (o && over.at(-1) !== i && py[i]! - py[j]! > 5 && len2(dx, dz) < 7) over.push(i);
        if (Math.abs(dx * tx[i]! + dz * tz[i]!) > 6 || Math.abs(py[j]! - py[i]!) > 5) continue;
        const room = Math.max(w + 1, (Math.abs(d) - 1.5) / 2);
        if (d > 0) r = Math.min(r, room); else l = Math.min(l, room);
      }
    }
    wallL[i] = l; wallR[i] = r;
  }
  // A banking that passes over another piece of the lap ends at a wall there. Its apron would hang down to the roofs of the cars below.
  for (const c of over) for (let q = -Math.round(90 / ds); q * ds <= 90; q++) { const i = mod(c + q, n), W = bowl[i]! < 0 ? wallR : wallL; if (bowl[i]) W[i] = Math.min(W[i]!, hw[i]! + 2 + Math.max(0, Math.abs(q) * ds - 42) * 0.6); }
  for (const wall of [wallL, wallR]) {
    // Spread narrow places, then smooth, never cutting into the road.
    const t = wall.slice();
    for (let i = 0; i < n; i++) for (let j = -5; j <= 5; j++) t[i] = Math.min(t[i]!, wall[mod(i + j, n)]!);
    smoothLoop(t, 24);
    for (let i = 0; i < n; i++) wall[i] = Math.max(hw[i]! + 0.6, t[i]!);
  }
  const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, minY: Infinity, maxY: -Infinity };
  for (let i = 0; i < n; i++) {
    bounds.minX = Math.min(bounds.minX, px[i]!); bounds.maxX = Math.max(bounds.maxX, px[i]!);
    bounds.minZ = Math.min(bounds.minZ, pz[i]!); bounds.maxZ = Math.max(bounds.maxZ, pz[i]!);
    bounds.minY = Math.min(bounds.minY, py[i]!); bounds.maxY = Math.max(bounds.maxY, py[i]!);
  }
  const t: Track = { spec, n, ds, length: len, px, py, pz, tx, tz, grade, bank, hw, k, wallL, wallR, bowl, kerbL: F(), kerbR: F(), wideL: F(), wideR: F(), rim: 0, runL: F(), runR: F(), soilL: new Uint8Array(n), soilR: new Uint8Array(n), pit: null, noPit: "", pave: F(), rubber: null, bounds }, lane = findPit(t); layKerbs(t); layRunoff(t);
  if (typeof lane === "string") t.noPit = lane; else { t.pit = lane; buildPit(t, lane); }
  return t;
}

/** What the list of run-off areas says about a spot so far from the edge of the road. Their edges run at a slant, not straight across. */
export const soilAt = (t: Track, i: number, over: number, right: boolean): number => (right ? t.soilR : t.soilL)[mod(i - Math.round((over * 0.9) / t.ds), t.n)]!;

/** Where a point is on the track, and the ground under it. Reused between calls to avoid garbage. */
export interface Loc {
  /** Sample index (also the search hint for the next call). */ i: number;
  s: number; d: number;
  h: number; nx: number; ny: number; nz: number;
  surface: number;
  /** Horizontal right vector and tangent at the point. */ tx: number; tz: number;
}
export const newLoc = (i = 0): Loc => ({ i, s: 0, d: 0, h: 0, nx: 0, ny: 1, nz: 0, surface: 0, tx: 0, tz: -1 });

/** Full search: nearest sample to a point (used at spawn and after teleports). */
export function nearestIndex(t: Track, x: number, z: number): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < t.n; i++) {
    const d = (t.px[i]! - x) ** 2 + (t.pz[i]! - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** Height offset from the centreline at lateral d: banked across the road, easing to level beyond it. */
function crossHeight(d: number, hw: number, tanB: number, out: { h: number; g: number }): void {
  const a = Math.abs(d);
  if (a <= hw) { out.h = d * tanB; out.g = tanB; return; }
  const e = Math.exp(-(a - hw) / 5);
  out.h = Math.sign(d) * (hw + 5 * (1 - e)) * tanB; out.g = tanB * e;
}
const ch = { h: 0, g: 0 };

export function locate(t: Track, x: number, z: number, loc: Loc): Loc {
  const { px, pz, n } = t;
  // Walk to the two samples whose cross lines have the point between them.
  let i = loc.i, j = i, a = (x - px[i]!) * t.tx[i]! + (z - pz[i]!) * t.tz[i]!, b = a;
  const dir = a >= 0 ? 1 : -1;
  for (let it = 0; it < 40; it++) {
    j = i + dir; if (j === n) j = 0; else if (j < 0) j = n - 1;
    b = (x - px[j]!) * t.tx[j]! + (z - pz[j]!) * t.tz[j]!;
    if (b * dir <= 0) break;
    i = j; a = b;
  }
  // Share of the way from one to the other, measured at the point's own distance from the centreline. On the inside of a bend
  // the samples lie closer together; going by their spacing on the centreline would put a step into every slope.
  const f = a === b ? 0 : clamp(a / (a - b), 0, 1);
  // Interpolated frame, for a smooth ride over the samples.
  let tx = lerp(t.tx[i]!, t.tx[j]!, f), tz = lerp(t.tz[i]!, t.tz[j]!, f);
  const l = 1 / len2(tx, tz); tx *= l; tz *= l;
  const cx = lerp(px[i]!, px[j]!, f), cz = lerp(pz[i]!, pz[j]!, f);
  const d = (x - cx) * -tz + (z - cz) * tx;
  const hw = lerp(t.hw[i]!, t.hw[j]!, f), tanB = lerp(t.bank[i]!, t.bank[j]!, f), grade = lerp(t.grade[i]!, t.grade[j]!, f);
  crossHeight(d, hw, tanB, ch);
  // A cubic between the samples: straight pieces would knock on the suspension over every crest and dip.
  let h = steadyAt(t.py[i]!, t.py[j]!, t.grade[i]!, t.grade[j]!, dir * t.ds, f) + ch.h, gd = ch.g;
  loc.i = f < 0.5 ? i : j; loc.s = mod((i + dir * f) * t.ds, t.length); loc.d = d; loc.tx = tx; loc.tz = tz;
  const over = Math.abs(d) - hw;
  if (over <= 0) loc.surface = SURFACE.road;
  else {
    const kerb = d > 0 ? lerp(t.kerbR[i]!, t.kerbR[j]!, f) : lerp(t.kerbL[i]!, t.kerbL[j]!, f), wide = d > 0 ? lerp(t.wideR[i]!, t.wideR[j]!, f) : lerp(t.wideL[i]!, t.wideL[j]!, f);
    if (t.pit && over < t.pave[i]! && d > 0 === t.pit.side > 0) loc.surface = SURFACE.tarmac;
    else if (over < wide && kerb > 0.3) {
      loc.surface = SURFACE.kerb;
      // Sloped kerb with ribs you can feel through the wheel.
      h += kerb * (0.045 * Math.sin((over / wide) * Math.PI * 0.75) + 0.009 * Math.sin(loc.s * 9));
      gd += Math.sign(d) * kerb * (0.039 / Math.max(0.6, wide));
    } else if (over < wide * (1 + t.rim) && kerb > 0.3) loc.surface = SURFACE.turf; else if (over < (d > 0 ? t.runR : t.runL)[i]!) loc.surface = SURFACE.tarmac; else { const soil = soilAt(t, i, over, d > 0); loc.surface = soil ? (soil === 1 && over > 1.6 ? SURFACE.gravel : SURFACE.grass) : t.spec.runoff === "grass" ? SURFACE.grass : t.spec.runoff === "gravel" ? (Math.abs(t.k[i]!) > 0.004 ? SURFACE.gravel : SURFACE.grass) : SURFACE.tarmac; }
    if (loc.surface === SURFACE.grass || loc.surface === SURFACE.gravel) h += 0.018 * Math.sin(x * 1.7) * Math.sin(z * 1.3) - 0.02 * smooth(0, 2, over);
  }
  // Normal from the two slopes: along the tangent (grade) and across it (gd).
  let nx = -grade * tx + gd * tz, nz = -grade * tz - gd * tx;
  const nl = 1 / len3(nx, 1, nz);
  loc.h = h; loc.nx = nx * nl; loc.ny = nl; loc.nz = nz * nl;
  return loc;
}

/** World position (and frame) of track coordinates (s, d). */
export function at(t: Track, s: number, d: number, out: { x: number; y: number; z: number; tx: number; tz: number }): typeof out {
  const u = mod(s, t.length) / t.ds, i = Math.floor(u) % t.n, j = (i + 1) % t.n, f = u - Math.floor(u);
  let tx = lerp(t.tx[i]!, t.tx[j]!, f), tz = lerp(t.tz[i]!, t.tz[j]!, f);
  const l = 1 / len2(tx, tz); tx *= l; tz *= l;
  crossHeight(d, lerp(t.hw[i]!, t.hw[j]!, f), lerp(t.bank[i]!, t.bank[j]!, f), ch);
  out.x = lerp(t.px[i]!, t.px[j]!, f) - tz * d; out.z = lerp(t.pz[i]!, t.pz[j]!, f) + tx * d;
  out.y = lerp(t.py[i]!, t.py[j]!, f) + ch.h; out.tx = tx; out.tz = tz;
  return out;
}
export const sample = (t: Track, a: Float64Array, s: number): number => {
  const u = mod(s, t.length) / t.ds, i = Math.floor(u) % t.n;
  return lerp(a[i]!, a[(i + 1) % t.n]!, u - Math.floor(u));
};

/** Problems a player should fix before racing on a track (shown in the builder, checked by the server). */
export function trackProblems(spec: TrackSpec): string[] {
  const out: string[] = [];
  if (spec.nodes.length < 4) return ["Add at least four nodes."];
  if (spec.nodes.length > LIMITS.nodes) return [`Use ${LIMITS.nodes} nodes or fewer.`];
  if (spec.nodes.some((q) => ![q.x, q.y, q.z, q.b, q.w].every(Number.isFinite) || Math.abs(q.x) > LIMITS.reach || Math.abs(q.z) > LIMITS.reach)) return ["A node is outside the map."];
  // The road is never shorter than the straight way from node to node. Building one many times too long would take the server seconds, or its memory.
  if (spec.nodes.reduce((way, a, i) => { const b = spec.nodes[(i + 1) % spec.nodes.length]!; return way + len2(b.x - a.x, b.z - a.z); }, 0) > LIMITS.lap) return [`The lap is longer than ${LIMITS.lap / 1000} km.`];
  let t: Track; try { t = buildTrack(spec); } catch (e) { return [(e as Error).message]; }
  if (t.length < 600) out.push(`The lap is ${t.length.toFixed(0)} m. Make it at least 600 m.`);
  if (t.length > LIMITS.lap) out.push(`The lap is longer than ${LIMITS.lap / 1000} km.`);
  let tight = 0, steep = 0, bank = 0, cross = false;
  for (let i = 0; i < t.n; i++) {
    tight = Math.max(tight, Math.abs(t.k[i]!)); steep = Math.max(steep, Math.abs(t.grade[i]!)); bank = Math.max(bank, Math.abs(t.bank[i]!));
  }
  if (tight > 1 / 9) out.push(`A corner has a ${(1 / tight).toFixed(0)} m radius. Open it to 9 m or more.`);
  if (steep > LIMITS.steep) out.push(`A slope climbs ${(steep * 100).toFixed(0)}%. Keep it under ${LIMITS.steep * 100}%.`);
  if (bank > Math.tan(0.62)) out.push("Banking is over 35°.");
  if (spec.nodes.some((q) => q.w < 8 || q.w > 32)) out.push("Keep the road between 8 and 32 m wide.");
  const step = Math.max(1, Math.round(8 / t.ds));
  for (let i = 0; i < t.n && !cross; i += step) for (let j = i + step; j < t.n; j += step) {
    if (Math.abs(loopDiff(i, j, t.n)) * t.ds < 60) continue;
    const dist = len2(t.px[i]! - t.px[j]!, t.pz[i]! - t.pz[j]!);
    if (dist < t.hw[i]! + t.hw[j]! + 3 && Math.abs(t.py[i]! - t.py[j]!) < 6) { cross = true; break; }
  }
  if (cross) out.push("Two parts of the track touch. Move them apart, or lift one 6 m to make a bridge.");
  return out;
}
