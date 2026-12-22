/** Surface modelling: skins a smooth body through styling lines, the way a clay modeller works. */
import * as THREE from "three";
import { clamp } from "../../sim/math.ts";

/** A styling line: [z, x, y] keys from nose to tail. */
export type StyleLine = [number, number, number][];

/** Monotone cubic (Fritsch-Carlson): follows the keys without overshooting. */
export function mono(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length, d: number[] = [], m: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1]! - ys[i]!) / (xs[i + 1]! - xs[i]!));
  m[0] = d[0]!; m[n - 1] = d[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1]! * d[i]! <= 0) m[i] = 0;
    else { const h0 = xs[i]! - xs[i - 1]!, h1 = xs[i + 1]! - xs[i]!, w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / d[i - 1]! + w2 / d[i]!); }
  }
  return (x) => {
    if (x <= xs[0]!) return ys[0]!;
    if (x >= xs[n - 1]!) return ys[n - 1]!;
    let i = 0; while (x > xs[i + 1]!) i++;
    const h = xs[i + 1]! - xs[i]!, t = (x - xs[i]!) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i]! + (t3 - 2 * t2 + t) * h * m[i]! + (3 * t2 - 2 * t3) * ys[i + 1]! + (t3 - t2) * h * m[i + 1]!;
  };
}

export interface Skin {
  /** Half section at z: points from the bottom centre round to the top centre. */
  at(z: number): [number, number][];
  z0: number; z1: number;
}
/**
 * Skins lines (bottom centre first, top centre last). `sharp[i]` 0..1 creases line i.
 * `sub` points are placed between neighbouring lines.
 */
export function skin(lines: StyleLine[], sharp: number[], sub: number, warp?: (x: number, y: number, z: number) => [number, number]): Skin {
  const fx = lines.map((l) => mono(l.map((k) => k[0]), l.map((k) => k[1]))), fy = lines.map((l) => mono(l.map((k) => k[0]), l.map((k) => k[2])));
  const z0 = Math.max(...lines.map((l) => l[0]![0])), z1 = Math.min(...lines.map((l) => l[l.length - 1]![0]));
  return {
    z0, z1,
    at(z) {
      const P = lines.map((_, i): [number, number] => [fx[i]!(z), fy[i]!(z)]), n = P.length, out: [number, number][] = [];
      const tan = P.map((p, i): [number, number] => {
        const k = 1 - (sharp[i] ?? 0);
        // Mirror across the centreline so the ends meet smoothly.
        const a = i === 0 ? ([-P[1]![0], P[1]![1]] as const) : P[i - 1]!, b = i === n - 1 ? ([-P[n - 2]![0], P[n - 2]![1]] as const) : P[i + 1]!;
        const la = Math.hypot(p[0] - a[0], p[1] - a[1]) + 1e-5, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) + 1e-5;
        return [k * ((p[0] - a[0]) / la * lb + (b[0] - p[0]) / lb * la) / (la + lb), k * ((p[1] - a[1]) / la * lb + (b[1] - p[1]) / lb * la) / (la + lb)];
      });
      for (let i = 0; i < n - 1; i++) {
        const a = P[i]!, b = P[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 0; s < sub; s++) {
          const t = s / sub, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2;
          out.push([h0 * a[0] + h1 * L * tan[i]![0] + h2 * b[0] + h3 * L * tan[i + 1]![0], h0 * a[1] + h1 * L * tan[i]![1] + h2 * b[1] + h3 * L * tan[i + 1]![1]]);
        }
      }
      out.push(P[n - 1]!);
      return warp ? out.map(([x, y]) => warp(x, y, z)) : out;
    },
  };
}

/** Turns a skin into a closed mesh (both halves, capped ends). Stations bunch towards both ends. */
export function skinMesh(s: Skin, nz: number, opts: { cap0?: number; cap1?: number; offsetX?: number; mirror?: boolean; zs?: number[] } = {}): THREE.BufferGeometry {
  const zs = opts.zs ?? Array.from({ length: nz + 1 }, (_, i) => { const t = i / nz, e = t - Math.sin(t * Math.PI * 2) * 0.09; return s.z0 + (s.z1 - s.z0) * e; });
  const ring = (z: number) => { const h = s.at(z), r: [number, number][] = h.slice(); for (let i = h.length - 2; i > 0; i--) r.push([-h[i]![0], h[i]![1]]); return r; };
  const pos: number[] = [], idx: number[] = [];
  const m = ring(zs[0]!).length, ox = opts.offsetX ?? 0;
  for (const z of zs) for (const [x, y] of ring(z)) pos.push(x + ox, y, z);
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < m; j++) {
    const a = i * m + j, b = i * m + ((j + 1) % m), c = a + m, d = b + m;
    idx.push(a, b, c, b, d, c);
  }
  // Caps: concentric rings pulled to the centre with a slight bulge.
  for (const [end, bulge] of [[0, -(opts.cap0 ?? 0.03)], [zs.length - 1, opts.cap1 ?? 0.03]] as const) {
    const R = ring(zs[end]!), cy = R.reduce((q, p) => q + p[1], 0) / m, RN = 5;
    let prev = end * m;
    for (let r = 1; r <= RN; r++) {
      const f = 1 - r / RN, start = pos.length / 3;
      for (const [x, y] of R) pos.push(x * f + ox, cy + (y - cy) * f, zs[end]! + bulge * (1 - f * f));
      for (let j = 0; j < m; j++) {
        const a = prev + j, b = prev + ((j + 1) % m), c = start + j, d = start + ((j + 1) % m);
        if (end === 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
      }
      prev = start;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Outer x of a skin at (z, y): where a decal, lamp or arch lip should sit. */
export function sideX(s: Skin, z: number, y: number): number {
  const h = s.at(clamp(z, s.z0, s.z1)); let best = 0;
  for (let i = 0; i < h.length - 1; i++) {
    const a = h[i]!, b = h[i + 1]!;
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) best = Math.max(best, a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
  }
  return best;
}
/** Top y of a skin at (z, x). */
export function topY(s: Skin, z: number, x: number): number {
  const h = s.at(clamp(z, s.z0, s.z1)); let best = -1; const ax = Math.abs(x);
  for (let i = 0; i < h.length - 1; i++) {
    const a = h[i]!, b = h[i + 1]!;
    if ((a[0] - ax) * (b[0] - ax) <= 0 && a[0] !== b[0]) best = Math.max(best, a[1] + ((b[1] - a[1]) * (ax - a[0])) / (b[0] - a[0]));
  }
  return best;
}

/** Wing section: a cambered aerofoil of chord 1, thickness t, camber c (positive = downforce). Leading edge at z=0. */
export function foil(t: number, c: number, n = 9): [number, number][] {
  const up: [number, number][] = [], lo: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = (1 - Math.cos((i / n) * Math.PI)) / 2;
    const th = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4), cam = -c * 4 * x * (1 - x);
    up.push([x, cam + th]); lo.push([x, cam - th]);
  }
  return [...up, ...lo.reverse().slice(1, -1)];
}
/** Sweeps an aerofoil across the span. station: x, y, z of the leading edge, chord, incidence (rad, positive = nose down). */
export function wing(profile: [number, number][], stations: { x: number; y: number; z: number; c: number; a: number }[]): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], m = profile.length;
  for (const s of stations) for (const [pz, py] of profile) {
    const cs = Math.cos(s.a), sn = Math.sin(s.a);
    pos.push(s.x, s.y + (py * cs + pz * sn) * s.c, s.z + (pz * cs - py * sn) * s.c);
  }
  for (let i = 0; i < stations.length - 1; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m), c = a + m, d = b + m; idx.push(a, b, c, b, d, c); }
  for (const e of [0, stations.length - 1]) for (let j = 1; j < m - 1; j++) { const o = e * m; if (e === 0) idx.push(o, o + j + 1, o + j); else idx.push(o, o + j, o + j + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // Orientation depends on span direction; make sure the top faces up.
  return g;
}
/** Flat plate from a side outline [z, y], thickness w, at x. */
export function plate(outline: [number, number][], w: number, x: number): THREE.BufferGeometry {
  const sh = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 6 });
  // Shape lies in (z, y): map X->z, depth->x.
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, x - w / 2, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
  flip(g);
  return g;
}
/** Flat plate from a plan outline [z, x], thickness h, with its underside at y. */
export function slab(outline: [number, number][], h: number, y: number): THREE.BufferGeometry {
  const sh = new THREE.Shape(outline.map(([z, x]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 6 });
  g.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, y, 0, 1, 0, 0, 0, 0, 0, 1));
  flip(g);
  return g;
}
function flip(g: THREE.BufferGeometry): void {
  // ExtrudeGeometry is non-indexed: swap two vertices of each triangle after a mirrored transform.
  const p = g.attributes.position!.array as Float32Array;
  for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]!; p[i + 3 + k] = p[i + 6 + k]!; p[i + 6 + k] = t; }
  g.computeVertexNormals();
}
export const tube = (pts: [number, number, number][], r: number, seg = 24, rad = 8, closed = false): THREE.BufferGeometry =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, "centripetal"), seg, r, rad, closed);
/** Streamlined strut between two points. */
export function strut(a: [number, number, number], b: [number, number, number], chord: number, thick: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, 10, 1); const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  g.scale(thick / 2, L, chord / 2);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry => {
  const g = new THREE.BoxGeometry(w, h, d); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g;
};
