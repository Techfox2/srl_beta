/** Small, allocation-light maths used by the simulation. No dependencies: runs in browser and server. */
export interface Vec3 { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mod = (a: number, n: number): number => ((a % n) + n) % n;
/** Signed shortest difference a-b on a loop of length n. */
export const loopDiff = (a: number, b: number, n: number): number => {
  let d = (a - b) % n;
  if (d > n / 2) d -= n;
  if (d < -n / 2) d += n;
  return d;
};
/** Moves a towards b by at most step. */
export const approach = (a: number, b: number, step: number): number => (a < b ? Math.min(a + step, b) : Math.max(a - step, b));

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Piecewise-linear lookup in [[x, y], ...]. */
export function curve(points: readonly (readonly [number, number])[], x: number): number {
  const first = points[0]!;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < points.length; i++) {
    const b = points[i]!;
    if (x <= b[0]) {
      const a = points[i - 1]!;
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
    }
  }
  return points[points.length - 1]![1];
}

/**
 * How long a vector is. These take the same steps as Math.hypot in Chrome and Node and end at the same bit, so nothing drives any differently.
 * But they need no list for what they are given, which was the larger half of what a race left behind for the garbage collector, and they give the same answer in every browser.
 */
export const len2 = (x: number, y: number): number => { const a = Math.abs(x), b = Math.abs(y), m = a > b ? a : b; if (m === 0) return 0; const p = a / m, q = b / m; return Math.sqrt(p * p + q * q) * m; };
export const len3 = (x: number, y: number, z: number): number => {
  const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z), n = a > b ? a : b, m = n > c ? n : c; if (m === 0) return 0;
  const p = a / m, q = b / m, r = c / m, v = q * q, u = p * p, s = u + v; return Math.sqrt(s + (r * r - (s - u - v))) * m;
};
export const len4 = (x: number, y: number, z: number, w: number): number => {
  const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z), d = Math.abs(w), n = a > b ? a : b, o = n > c ? n : c, m = o > d ? o : d; if (m === 0) return 0;
  const p = a / m, q = b / m, r = c / m, t = d / m, u = p * p, v = q * q, s = u + v, k = r * r - (s - u - v), e = s + k; return Math.sqrt(e + (t * t - (e - s - k))) * m;
};

export function qNormalize(q: Quat): void {
  const l = 1 / len4(q.x, q.y, q.z, q.w);
  q.x *= l; q.y *= l; q.z *= l; q.w *= l;
}
/** Rotates v by q into out. */
export function qRotate(q: Quat, x: number, y: number, z: number, out: Vec3): Vec3 {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  out.x = x + q.w * tx + q.y * tz - q.z * ty;
  out.y = y + q.w * ty + q.z * tx - q.x * tz;
  out.z = z + q.w * tz + q.x * ty - q.y * tx;
  return out;
}
/** Rotates v by the inverse of q into out. */
export function qUnrotate(q: Quat, x: number, y: number, z: number, out: Vec3): Vec3 {
  const qx = -q.x, qy = -q.y, qz = -q.z;
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  out.x = x + q.w * tx + qy * tz - qz * ty;
  out.y = y + q.w * ty + qz * tx - qx * tz;
  out.z = z + q.w * tz + qx * ty - qy * tx;
  return out;
}
/** Quaternion whose local -Z points along f and local +Y close to u. f and u must be unit length. */
export function qFromForwardUp(f: Vec3, u: Vec3, out: Quat): Quat {
  // right = f x u, back = -f, up = right x f
  let rx = f.y * u.z - f.z * u.y, ry = f.z * u.x - f.x * u.z, rz = f.x * u.y - f.y * u.x;
  const l = 1 / len3(rx, ry, rz);
  rx *= l; ry *= l; rz *= l;
  const ux = ry * f.z - rz * f.y, uy = rz * f.x - rx * f.z, uz = rx * f.y - ry * f.x;
  const m00 = rx, m10 = ry, m20 = rz, m01 = ux, m11 = uy, m21 = uz, m02 = -f.x, m12 = -f.y, m22 = -f.z;
  const t = m00 + m11 + m22;
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    out.w = 0.25 / s; out.x = (m21 - m12) * s; out.y = (m02 - m20) * s; out.z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    out.w = (m21 - m12) / s; out.x = 0.25 * s; out.y = (m01 + m10) / s; out.z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    out.w = (m02 - m20) / s; out.x = (m01 + m10) / s; out.y = 0.25 * s; out.z = (m12 + m21) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    out.w = (m10 - m01) / s; out.x = (m02 + m20) / s; out.y = (m12 + m21) / s; out.z = 0.25 * s;
  }
  qNormalize(out);
  return out;
}
