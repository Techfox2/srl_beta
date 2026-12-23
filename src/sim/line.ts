/** The racing line and the speed each point of it can carry, per track and car. */
import { G } from "./vehicle.ts";
import type { CarSpec } from "./cars.ts";
import { clamp, curve, mod } from "./math.ts";
import type { Track } from "./track.ts";

export interface Line {
  n: number; ds: number;
  /** Lateral offset of the line. */ d: Float64Array;
  /** Curvature along the line, positive left. */ k: Float64Array;
  /** Target speed at full skill, m/s. */ v: Float64Array;
  /** The same with an engine that never runs out: what the corners and the brakes allow. For cars with a boost or a tow. */ m: Float64Array;
  /** Lap time the profile adds up to, s. */ time: number;
}

/** Shortest-curvature line: each point relaxes towards the average curvature of its neighbours, inside the road. */
export function racingLine(t: Track, halfCar: number): Float64Array {
  const step = 4 / t.ds > 1 ? Math.round(4 / t.ds) : 1, n = Math.floor(t.n / step);
  const X = new Float64Array(n), Z = new Float64Array(n), NX = new Float64Array(n), NZ = new Float64Array(n), lo = new Float64Array(n), hi = new Float64Array(n), d = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const j = i * step;
    X[i] = t.px[j]!; Z[i] = t.pz[j]!; NX[i] = -t.tz[j]!; NZ[i] = t.tx[j]!;
    const m = halfCar + (t.bowl[j] ? 0.7 : t.spec.kind === "street" ? 0.7 : 0.1);
    lo[i] = -(t.hw[j]! - m); hi[i] = t.hw[j]! - m;
  }
  // Coarse to fine: long wavelengths first, or the line never finds the wide arcs.
  for (const stride of [24, 12, 6, 3, 2, 1]) {
    const its = stride > 3 ? 160 : 90;
    for (let it = 0; it < its; it++) {
      for (let i = 0; i < n; i++) {
        const p = mod(i - stride, n), q = (i + stride) % n;
        const px = X[p]! + NX[p]! * d[p]!, pz = Z[p]! + NZ[p]! * d[p]!, qx = X[q]! + NX[q]! * d[q]!, qz = Z[q]! + NZ[q]! * d[q]!;
        const pp = mod(p - stride, n), qq = (q + stride) % n;
        const ppx = X[pp]! + NX[pp]! * d[pp]!, ppz = Z[pp]! + NZ[pp]! * d[pp]!, qqx = X[qq]! + NX[qq]! * d[qq]!, qqz = Z[qq]! + NZ[qq]! * d[qq]!;
        // Fourth-difference smoothing: x_i = (-x_{i-2} + 4x_{i-1} + 4x_{i+1} - x_{i+2}) / 6
        const tx = (-ppx + 4 * px + 4 * qx - qqx) / 6, tz = (-ppz + 4 * pz + 4 * qz - qqz) / 6;
        const want = (tx - X[i]!) * NX[i]! + (tz - Z[i]!) * NZ[i]!;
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

export function speedProfile(t: Track, S: CarSpec, d: Float64Array, use: number, wet = 1): Line {
  const n = t.n, k = new Float64Array(n), v = new Float64Array(n), seg = new Float64Array(n);
  const x = (i: number) => t.px[i]! - t.tz[i]! * d[i]!, z = (i: number) => t.pz[i]! + t.tx[i]! * d[i]!;
  const w = 3;
  for (let i = 0; i < n; i++) {
    const a = mod(i - w, n), b = (i + w) % n;
    const x1 = x(i) - x(a), z1 = z(i) - z(a), x2 = x(b) - x(i), z2 = z(b) - z(i);
    const l1 = Math.hypot(x1, z1), l2 = Math.hypot(x2, z2);
    k[i] = (-2 * (x1 * z2 - z1 * x2)) / (l1 * l2 * Math.hypot(x(b) - x(a), z(b) - z(a)) || 1);
    const j = (i + 1) % n; seg[i] = Math.hypot(x(j) - x(i), z(j) - z(i));
  }
  for (let p = 0; p < 3; p++) { const c = k.slice(); for (let i = 0; i < n; i++) k[i] = (c[mod(i - 1, n)]! + 2 * c[i]! + c[(i + 1) % n]!) / 4; }
  const mu = Math.min(S.muF, S.muR) * use * wet, df = (0.6 * (S.clF + S.clR)) / S.mass, dr = (0.6 * S.cdA) / S.mass;
  // Vertical curvature unloads the car over crests.
  const kv = (i: number) => (t.grade[(i + 4) % n]! - t.grade[mod(i - 4, n)]!) / (8 * t.ds);
  // Tyres gain less from each extra newton of load (same rule as the contact patch in vehicle.ts).
  const sens = (load: number) => clamp(1 - 0.055 * (load / G - 1) * 1.25, 0.72, 1.05);
  const latMax = (i: number, vv: number): number => {
    const th = Math.atan(t.bank[i]! * Math.sign(k[i]! || 1));
    const load = G * Math.cos(th) + vv * (df * 0.94 + kv(i) + Math.abs(k[i]!) * Math.max(0, Math.sin(th)));
    return mu * sens(load) * load + G * Math.sin(th);
  };
  for (let i = 0; i < n; i++) {
    const kk = Math.abs(k[i]!);
    const th = Math.atan(t.bank[i]! * Math.sign(k[i]! || 1));
    // Highest speed whose cornering demand the tyres can meet (bisection: grip itself depends on speed).
    let a = 3, b = 112;
    if (kk * Math.cos(th) * b * b <= latMax(i, b * b)) a = b;
    else for (let it = 0; it < 18; it++) { const q = (a + b) / 2; if (kk * Math.cos(th) * q * q <= latMax(i, q * q)) a = q; else b = q; }
    v[i] = a;
  }
  /** What the brakes themselves can do. */ const bite = S.brake / (S.rf * S.mass), cap = v.slice(); let m = v;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const j = (i + 1) % n, vv = v[j]! * v[j]!;
      const lat = Math.abs(k[i]!) * vv, share = Math.sqrt(Math.max(0.04, 1 - Math.min(1, lat / Math.max(1, latMax(i, vv))) ** 2));
      const dec = Math.min(bite, mu * Math.max(2, G + (df * 0.9 + kv(i)) * vv) * 0.86 * share) + dr * vv + G * t.grade[i]!;
      v[i] = Math.min(v[i]!, Math.sqrt(vv + 2 * dec * seg[i]!));
    }
    if (!pass) m = v.slice();
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, vv = v[i]! * v[i]!;
      const lat = Math.abs(k[i]!) * vv, share = Math.sqrt(Math.max(0.05, 1 - Math.min(1, lat / Math.max(1, latMax(i, vv))) ** 2));
      const trac = mu * Math.max(2, G * (S.driveF > 0 ? 1 : 0.62) + (df * 0.6 + kv(i) * 0.62) * vv) * share;
      const acc = Math.min(trac, engineForce(S, v[i]!) / S.mass) - dr * vv - G * t.grade[i]!;
      v[j] = Math.min(cap[j]!, v[j]!, Math.sqrt(Math.max(9, vv + 2 * acc * seg[i]!)));
    }
  }
  let time = 0;
  for (let i = 0; i < n; i++) time += seg[i]! / Math.max(3, (v[i]! + v[(i + 1) % n]!) / 2);
  return { n, ds: t.ds, d, k, v, m, time };
}
export const makeLine = (t: Track, S: CarSpec, use = S.aiGrip, wet = 1): Line => speedProfile(t, S, racingLine(t, S.hx), use, wet);
