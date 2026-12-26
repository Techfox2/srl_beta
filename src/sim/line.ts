/** The racing line and the speed each point of it can carry, per track and car. */
import { G } from "./vehicle.ts";
import type { CarSpec } from "./cars.ts";
import { clamp, curve, len2, mod } from "./math.ts";
import { damp, SURFACE, type Track } from "./track.ts";

export interface Line {
  n: number; ds: number;
  /** Lateral offset of the line. */ d: Float64Array;
  /** Curvature along the line, positive left. */ k: Float64Array;
  /** Target speed at full skill, m/s. */ v: Float64Array;
  /** The same with an engine that never runs out: what the corners and the brakes allow. For cars with a boost or a tow. */ m: Float64Array;
  /** Lap time the profile adds up to, s. */ time: number;
}

/** Where the rubber lies. The same for every car, and kept with the track. */
export const groove = (t: Track): Float64Array => (t.rubber ??= racingLine(t, 0.98));

/**
 * Shortest-curvature line: each point relaxes towards the average curvature of its neighbours, inside the road.
 * shy: the way round in the rain. For every point it says how many metres the line keeps off the rubber, on the outside of the bend. It also stays clear of the painted kerbs.
 */
export function racingLine(t: Track, halfCar: number, shy: ((i: number) => number) | null = null): Float64Array {
  const step = 4 / t.ds > 1 ? Math.round(4 / t.ds) : 1, n = Math.floor(t.n / step);
  const X = new Float64Array(n), Z = new Float64Array(n), NX = new Float64Array(n), NZ = new Float64Array(n), lo = new Float64Array(n), hi = new Float64Array(n), d = new Float64Array(n), to = new Float64Array(n), pull = new Float64Array(n), dry = shy ? groove(t) : null;
  // From one bend to the next the distance changes gradually, or there would be a kink on the straight.
  let away = Float64Array.from({ length: n }, (_, i) => shy?.(i * step) ?? 0); for (const w of [8, 5]) { const c = away; let sum = 0; for (let q = -w; q <= w; q++) sum += c[mod(q, n)]!; away = c.map((_, i) => { const v = sum / (2 * w + 1); sum += c[(i + w + 1) % n]! - c[mod(i - w, n)]!; return v; }); }
  for (let i = 0; i < n; i++) {
    const j = i * step;
    X[i] = t.px[j]!; Z[i] = t.pz[j]!; NX[i] = -t.tz[j]!; NZ[i] = t.tx[j]!;
    const m = halfCar + (t.bowl[j] ? 0.7 : t.spec.kind === "street" ? 0.7 : 0.1 + 0.4 * Math.min(1, away[i]!));
    lo[i] = -(t.hw[j]! - m); hi[i] = t.hw[j]! - m;
  }
  if (dry) for (let i = 0; i < n; i++) {
    const j = i * step, off = away[i]!, w = 4, a = mod(i - w, n), b = (i + w) % n, x = (q: number) => X[q]! + NX[q]! * dry[q * step]!, z = (q: number) => Z[q]! + NZ[q]! * dry[q * step]!, x1 = x(i) - x(a), z1 = z(i) - z(a), x2 = x(b) - x(i), z2 = z(b) - z(i), k = (-2 * (x1 * z2 - z1 * x2)) / (len2(x1, z1) * len2(x2, z2) * len2(x(b) - x(a), z(b) - z(a)) || 1);
    d[i] = clamp(dry[j]!, lo[i]!, hi[i]!); to[i] = clamp(dry[j]! + Math.sign(k) * off, lo[i]!, hi[i]!); pull[i] = 0.6 + (0.3 * clamp((Math.abs(k) - 0.0015) / 0.008, 0, 1) - 0.6) * Math.min(1, off);
  }
  // Coarse to fine: long wavelengths first, or the line never finds the wide arcs.
  for (const stride of dry ? [6, 3, 2, 1] : [24, 12, 6, 3, 2, 1]) {
    const its = dry ? 45 : stride > 3 ? 160 : 90;
    for (let it = 0; it < its; it++) {
      for (let i = 0; i < n; i++) {
        const p = mod(i - stride, n), q = (i + stride) % n;
        const px = X[p]! + NX[p]! * d[p]!, pz = Z[p]! + NZ[p]! * d[p]!, qx = X[q]! + NX[q]! * d[q]!, qz = Z[q]! + NZ[q]! * d[q]!;
        const pp = mod(p - stride, n), qq = (q + stride) % n;
        const ppx = X[pp]! + NX[pp]! * d[pp]!, ppz = Z[pp]! + NZ[pp]! * d[pp]!, qqx = X[qq]! + NX[qq]! * d[qq]!, qqz = Z[qq]! + NZ[qq]! * d[qq]!;
        // Fourth-difference smoothing: x_i = (-x_{i-2} + 4x_{i-1} + 4x_{i+1} - x_{i+2}) / 6
        const tx = (-ppx + 4 * px + 4 * qx - qqx) / 6, tz = (-ppz + 4 * pz + 4 * qz - qqz) / 6;
        const free = (tx - X[i]!) * NX[i]! + (tz - Z[i]!) * NZ[i]!, want = free + (to[i]! - free) * pull[i]!;
        d[i] = clamp(d[i]! + (want - d[i]!) * 0.6, lo[i]!, hi[i]!);
      }
    }
  }
  const out = new Float64Array(t.n);
  for (let i = 0; i < t.n; i++) {
    const u = i / step, a = Math.floor(u) % n, b = (a + 1) % n, f = u - Math.floor(u);
    out[i] = d[a]! + (d[b]! - d[a]!) * f;
  }
  for (let p = 0; p < 4; p++) { const c = out.slice(); for (let i = 0; i < t.n; i++) out[i] = (c[mod(i - 1, t.n)]! + 2 * c[i]! + c[(i + 1) % t.n]!) / 4; }
  return out;
}

/** Best tractive force at a speed over all gears, N. */
export function engineForce(S: CarSpec, v: number): number {
  let best = 0;
  for (const g of S.gears) {
    const rpm = ((v / S.rr) * g * S.final * 60) / (2 * Math.PI);
    if (rpm > S.redline) continue;
    best = Math.max(best, (curve(S.torque, Math.max(rpm, S.redline * 0.35 * (g === S.gears[0] ? 1 : 0))) * S.peakTq * g * S.final * 0.93) / S.rr);
  }
  return best;
}

/** `foot`: how much of the grip is left to the brakes on a straight, and how fast that goes away as the car turns (1: as the tyres have it). */
export function speedProfile(t: Track, S: CarSpec, d: Float64Array, use: number, wet = 1, foot: readonly [hard: number, early: number] = [0.86, 1]): Line {
  if (wet < 1) groove(t); const /** In the rain it matters where on the road the wheels are, on both sides of the car. */ at = wet < 1 ? Float64Array.from(d, (o, i) => (damp(t, i, o - S.tf, SURFACE.road) + damp(t, i, o + S.tf, SURFACE.road)) / 2) : null, n = t.n, k = new Float64Array(n), v = new Float64Array(n), seg = new Float64Array(n);
  const x = (i: number) => t.px[i]! - t.tz[i]! * d[i]!, z = (i: number) => t.pz[i]! + t.tx[i]! * d[i]!;
  const w = 3;
  for (let i = 0; i < n; i++) {
    const a = mod(i - w, n), b = (i + w) % n;
    const x1 = x(i) - x(a), z1 = z(i) - z(a), x2 = x(b) - x(i), z2 = z(b) - z(i);
    const l1 = len2(x1, z1), l2 = len2(x2, z2);
    k[i] = (-2 * (x1 * z2 - z1 * x2)) / (l1 * l2 * len2(x(b) - x(a), z(b) - z(a)) || 1);
    const j = (i + 1) % n; seg[i] = len2(x(j) - x(i), z(j) - z(i));
  }
  for (let p = 0; p < 3; p++) { const c = k.slice(); for (let i = 0; i < n; i++) k[i] = (c[mod(i - 1, n)]! + 2 * c[i]! + c[(i + 1) % n]!) / 4; }
  const base = Math.min(S.muF, S.muR) * use * wet, mu = (i: number): number => (at ? base * at[i]! : base), df = (0.6 * (S.clF + S.clR)) / S.mass, dr = (0.6 * S.cdA) / S.mass;
  // Vertical curvature unloads the car over crests.
  const kv = (i: number) => (t.grade[(i + 4) % n]! - t.grade[mod(i - 4, n)]!) / (8 * t.ds);
  // Tyres gain less from each extra newton of load (same rule as the contact patch in vehicle.ts).
  const sens = (load: number) => clamp(1 - 0.055 * (load / G - 1) * 1.25, 0.72, 1.05);
  const latMax = (i: number, vv: number): number => {
    const th = Math.atan(t.bank[i]! * Math.sign(k[i]! || 1));
    const load = G * Math.cos(th) + vv * (df * 0.94 + kv(i) + Math.abs(k[i]!) * Math.max(0, Math.sin(th)));
    return mu(i) * sens(load) * load + G * Math.sin(th);
  };
  for (let i = 0; i < n; i++) {
    const kk = Math.abs(k[i]!);
    const th = Math.atan(t.bank[i]! * Math.sign(k[i]! || 1));
    // Highest speed whose cornering demand the tyres can meet (bisection: grip itself depends on speed).
    let a = 3, b = 112; const holds = (q: number): boolean => kk * Math.cos(th) * q * q <= latMax(i, q * q);
    /* Only the fastest cars get there. Whoever stops at 112 tells them to brake on a straight. */ if (holds(b)) { a = b; b = TOP; if (holds(b)) a = b; else for (let it = 0; it < 14; it++) { const q = (a + b) / 2; if (holds(q)) a = q; else b = q; } }
    else for (let it = 0; it < 18; it++) { const q = (a + b) / 2; if (kk * Math.cos(th) * q * q <= latMax(i, q * q)) a = q; else b = q; }
    v[i] = a;
  }
  /** What the brakes themselves can do. */ const bite = S.brake / (S.rf * S.mass), cap = v.slice(); let m = v;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const j = (i + 1) % n, vv = v[j]! * v[j]!;
      const lat = Math.abs(k[i]!) * vv, share = Math.sqrt(Math.max(0.04, 1 - Math.min(1, lat / Math.max(1, latMax(i, vv))) ** 2));
      const dec = Math.min(bite, mu(i) * Math.max(2, G + (df * 0.9 + kv(i)) * vv) * foot[0] * share ** foot[1]) + dr * vv + G * t.grade[i]!;
      v[i] = Math.min(v[i]!, Math.sqrt(vv + 2 * dec * seg[i]!));
    }
    if (!pass) m = v.slice();
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, vv = v[i]! * v[i]!;
      const lat = Math.abs(k[i]!) * vv, share = Math.sqrt(Math.max(0.05, 1 - Math.min(1, lat / Math.max(1, latMax(i, vv))) ** 2));
      const trac = mu(i) * Math.max(2, G * (S.driveF > 0 ? 1 : 0.62) + (df * 0.6 + kv(i) * 0.62) * vv) * share;
      const acc = Math.min(trac, engineForce(S, v[i]!) / S.mass) - dr * vv - G * t.grade[i]!;
      v[j] = Math.min(cap[j]!, v[j]!, Math.sqrt(Math.max(9, vv + 2 * acc * seg[i]!)));
    }
  }
  let time = 0;
  for (let i = 0; i < n; i++) time += seg[i]! / Math.max(3, (v[i]! + v[(i + 1) % n]!) / 2);
  return { n, ds: t.ds, d, k, v, m, time };
}
/** Nothing here gets faster than this, m/s. */
const TOP = 150;
/** How far off the rubber a bend may be driven, m. Nought is the dry line. */
const SHY = [0, 2, 3, 4.2];
/** In the rain several ways round are tried, from the dry line to far outside. Every bend, from the fastest point before it to the fastest after it, takes the one that suits it best. When it hardly matters it stays off the rubber: the car is calmer there. */
export function makeLine(t: Track, S: CarSpec, use = S.aiGrip, wet = 1): Line {
  if (wet >= 1) return speedProfile(t, S, racingLine(t, S.hx), use, wet); const run = (shy: ((i: number) => number) | null) => speedProfile(t, S, racingLine(t, S.hx, shy), use, wet), L = SHY.map((s) => run(s ? () => s : null)), v = L[0]!.v, n = t.n, w = Math.max(1, Math.round(25 / t.ds)), tops: number[] = [];
  for (let i = 0; i < n; i++) { let top = true; for (let q = 1; q <= w && top; q++) if (v[mod(i - q, n)]! > v[i]! || v[(i + q) % n]! >= v[i]!) top = false; if (top) tops.push(i); }
  const all = L.reduce((a, b) => (b.time < a.time ? b : a)); if (tops.length < 2) return all;
  const pick = new Float64Array(n); tops.forEach((a, q) => { const len = mod(tops[(q + 1) % tops.length]! - a, n); let least = Infinity, k = 0; L.forEach((l, s) => { let time = 0; for (let j = 0; j < len; j++) time += 1 / l.v[(a + j) % n]!; if (!s) time *= 1.02; if (time < least) { least = time; k = s; } }); for (let j = 0; j < len; j++) pick[(a + j) % n] = SHY[k]!; });
  const own = run((i) => pick[i]!); return own.time < all.time * 1.008 ? own : all;
}
