/** Grandstands where the real ones are. The map gives their outline; rows, people and roof follow the bend of the road in front of them. */
import * as THREE from "three";
import { clamp, loopDiff, mod, rng } from "../../sim/math.ts";
import { type Track } from "../../sim/track.ts";
import type { Crowd } from "./crowd.ts";
import type { Nearest } from "./near.ts";
import { STAND, type Place } from "./real.ts";
import { Faces, std, type Stage } from "./shade.ts";

/** A place at the fence with people behind it: samples a to a + n, on side 1 (right) or -1. */
export interface Front { a: number; n: number; side: 1 | -1 }
interface Cut { x: number; z: number; nx: number; nz: number; d0: number; d1: number; s: number; /** Ground in front and behind. */ gf: number; gb: number }

export function buildStands(t: Track, p: Place, nearest: Nearest, ground: (x: number, z: number) => number, crowd: THREE.Material, o: Stage & { crowd: Crowd; /** Height of a row of people. */ tall: number; accent: string; shadows: boolean; detail: number }): Front[] {
  const solid = new Faces({ color: 3 }), people = new Faces({ uv: 2 }), fronts: Front[] = [], tint = [new THREE.Color("#5d6169"), new THREE.Color(o.accent).multiplyScalar(0.42), new THREE.Color("#70747c"), new THREE.Color("#3c4048")], conc = new THREE.Color("#6a6c70"), seat = rng(911), dark = new THREE.Color("#33363c");
  p.buildings.forEach((b, id) => {
    if (b.style !== STAND) return; const c = b.p.length / 2, near: number[] = []; let mx = 0, mz = 0;
    for (let i = 0; i < c; i++) { const k = (i + 1) % c, L = Math.hypot(b.p[k * 2]! - b.p[i * 2]!, b.p[k * 2 + 1]! - b.p[i * 2 + 1]!), n = Math.max(1, Math.round(L / 12)); mx += b.p[i * 2]! / c; mz += b.p[i * 2 + 1]! / c; for (let q = 0; q < n; q++) near.push(nearest(b.p[i * 2]! + ((b.p[k * 2]! - b.p[i * 2]!) * q) / n, b.p[i * 2 + 1]! + ((b.p[k * 2 + 1]! - b.p[i * 2 + 1]!) * q) / n)[0]); }
    const [mid] = nearest(mx, mz), side = (mx - t.px[mid]!) * -t.tz[mid]! + (mz - t.pz[mid]!) * t.tx[mid]! > 0 ? 1 : -1; let lo = 0, hi = 0; for (const i of near) { const q = loopDiff(i, mid, t.n); lo = Math.min(lo, q); hi = Math.max(hi, q); }
    if ((hi - lo) * t.ds > 1900 || hi === lo) return; const every = Math.max(2, Math.round(Math.max(6, ((hi - lo) * t.ds) / 110) / t.ds)), cuts: (Cut | null)[] = [], floor = (side > 0 ? t.wallR : t.wallL);
    for (let q = lo - every; q <= hi + every; q += every) {
      const i = mod(mid + q, t.n), nx = -t.tz[i]! * side, nz = t.tx[i]! * side, hit: number[] = [];
      for (let e = 0; e < c; e++) { const k = (e + 1) % c, ax = b.p[e * 2]! - t.px[i]!, az = b.p[e * 2 + 1]! - t.pz[i]!, bx = b.p[k * 2]! - t.px[i]!, bz = b.p[k * 2 + 1]! - t.pz[i]!, ca = nx * az - nz * ax, cb = nx * bz - nz * bx; if (ca > 0 === cb > 0) continue; const f = ca / (ca - cb), d = (ax + (bx - ax) * f) * nx + (az + (bz - az) * f) * nz; if (d > 0) hit.push(d); }
      hit.sort((x, y) => x - y); const d0 = Math.max(floor[i]! + 1.6, hit[0] ?? 0), d1 = hit[1] ?? 0; cuts.push(d1 - d0 > 2.6 && d0 < 190 ? { x: t.px[i]!, z: t.pz[i]!, nx, nz, d0, d1, s: q * t.ds, gf: ground(t.px[i]! + nx * d0, t.pz[i]! + nz * d0), gb: ground(t.px[i]! + nx * d1, t.pz[i]! + nz * d1) } : null);
    }
    let gy = Infinity, deep = 0; for (const q of cuts) if (q) { gy = Math.min(gy, q.gf); deep = Math.max(deep, q.d1 - q.d0); } if (!deep) return;
    const rows = clamp(Math.round(deep / 0.95), 4, Math.round((deep > 34 ? 30 : 20) * (o.detail > 0.6 ? 1 : 0.6))), roofed = deep < 34 && b.h > 7 && (id * 7 + 3) % 5 < 3, base = gy + (deep > 14 ? 1.7 : 0.7), peak = Math.max(base + rows * 0.3, gy + (roofed ? b.h - 3.2 : b.h - 1)), rise = (peak - base) / rows;
    // On a slope it stands in level blocks, each a step higher than the one before, and never deeper in the hill than its lower rows.
    const block = Math.max(1, Math.round(22 / (every * t.ds))), lift = cuts.map((_, q) => { const b = q - (q % block); let g = Infinity, back = -Infinity; for (let e = b; e <= Math.min(cuts.length - 1, b + block); e++) { const c = cuts[e]; if (c) { g = Math.min(g, c.gf); back = Math.max(back, c.gb); } } return g === Infinity ? 0 : Math.max(g, back - (peak - base) * 0.55) - gy; });
    for (let q = 0; q + 1 < cuts.length; q++) {
      const A = cuts[q], B = cuts[q + 1]; if (!A || !B || Math.abs(A.d0 - B.d0) > 9) continue; const up_ = lift[q]!, P = (k: Cut, f: number, y: number): [number, number, number] => { const d = k.d0 + (k.d1 - k.d0) * f; return [k.x + k.nx * d, y + up_, k.z + k.nz * d]; };
      const n: [number, number, number] = [-(A.nx + B.nx) / 2, 0, -(A.nz + B.nz) / 2], up: [number, number, number] = [0, 1, 0], flip = side > 0, T = tint[Math.floor((A.s + 4000) / 26) % 4]!;
      const face = (F: Faces, a: number[], b2: number[], c2: number[], d: number[], N: number[], more: number[][]): void => { const v = [a, b2, c2, d].map((e, i) => F.corner(e[0]!, e[1]!, e[2]!, N[0]!, N[1]!, N[2]!, more[i]!)); if (flip) F.quad(v[1]!, v[0]!, v[3]!, v[2]!); else F.quad(v[0]!, v[1]!, v[2]!, v[3]!); }, paint = (k: THREE.Color) => [0, 1, 2, 3].map(() => [k.r, k.g, k.b]);
      face(solid, P(A, 0, gy - 1.5 - up_), P(B, 0, gy - 1.5 - up_), P(B, 0, base + 0.5), P(A, 0, base + 0.5), n, paint(conc));
      for (let r = 0; r < rows; r++) {
        const y = base + rise * (r + 1), f0 = r / rows, f1 = (r + 1) / rows; face(solid, P(A, f0, y - rise), P(B, f0, y - rise), P(B, f0, y), P(A, f0, y), n, paint(conc)); face(solid, P(A, f0, y), P(B, f0, y), P(B, f1, y), P(A, f1, y), up, paint(T));
        const u0 = A.s * 0.0325 + r * 0.37, u1 = B.s * 0.0325 + r * 0.37, v0 = (Math.floor((r * 7) % 4)) / 4, fm = f0 + 0.35 / rows; face(people, P(A, fm, y - 0.05), P(B, fm, y - 0.05), P(B, fm, y + o.tall - 0.05), P(A, fm, y + o.tall - 0.05), n, [[u0, v0], [u1, v0], [u1, v0 + 0.25], [u0, v0 + 0.25]]);
        const w0 = P(A, fm, y), w1 = P(B, fm, y), wide = Math.hypot(w1[0] - w0[0], w1[2] - w0[2]); for (let e = 0.3; e < wide; e += 0.6 * (o.detail > 0.6 ? 1 : 1.5)) { const f = (e + (seat() - 0.5) * 0.25) / wide; if (seat() < 0.82) o.crowd.put(w0[0] + (w1[0] - w0[0]) * f, y + up_, w0[2] + (w1[2] - w0[2]) * f, "fan"); }
      }
      const back = [-n[0], 0, -n[2]]; { const e = 1 + 0.5 / Math.min(A.d1 - A.d0, B.d1 - B.d0), a = P(A, e, gy - 2 - up_), b2 = P(B, e, gy - 2 - up_), c2 = P(B, e, peak + 1.1), d = P(A, e, peak + 1.1), v = [a, b2, c2, d].map((e) => solid.corner(e[0], e[1], e[2], back[0]!, 0, back[2]!, [conc.r, conc.g, conc.b])); if (flip) solid.quad(v[0]!, v[1]!, v[2]!, v[3]!); else solid.quad(v[1]!, v[0]!, v[3]!, v[2]!); }
      if (roofed) { const h = gy + b.h; for (const [y, N] of [[h, 1], [h - 0.35, -1]] as const) { const v = [P(A, -0.06, y - 0.9), P(B, -0.06, y - 0.9), P(B, 1, y), P(A, 1, y)].map((e) => solid.corner(e[0], e[1], e[2], 0, N, 0, [dark.r, dark.g, dark.b])); if (flip === N > 0) solid.quad(v[1]!, v[0]!, v[3]!, v[2]!); else solid.quad(v[0]!, v[1]!, v[2]!, v[3]!); } face(solid, P(A, -0.06, h - 1.25), P(B, -0.06, h - 1.25), P(B, -0.06, h - 0.55), P(A, -0.06, h - 0.55), n, paint(tint[1]!)); }
      // Side walls where the row of seats ends.
      for (const [k, near_, s] of [[A, lift[q - 1] === up_ && cuts[q - 1], -1], [B, lift[q + 1] === up_ && cuts[q + 2], 1]] as const) if (!near_) { const N = [t.tx[mid]! * s, 0, t.tz[mid]! * s], v = [P(k, 0, gy - 1.5 - up_), P(k, 1, gy - 1.5 - up_), P(k, 1, peak + 0.4), P(k, 0, base + 0.5)].map((e) => solid.corner(e[0], e[1], e[2], N[0]!, 0, N[2]!, [conc.r, conc.g, conc.b])); solid.quad(v[0]!, v[1]!, v[2]!, v[3]!); solid.quad(v[3]!, v[2]!, v[1]!, v[0]!); }
    }
    let a = -1; cuts.forEach((q, i) => { if (q && q.d0 - floor[mod(mid + lo - every + i * every, t.n)]! < 26 && a < 0) a = i; if ((!q || i === cuts.length - 1) && a >= 0) { fronts.push({ a: mod(mid + lo - every + a * every, t.n), n: (i - a) * every, side }); a = -1; } });
  });
  if (solid.count) { o.add(solid.done(), std({ vertexColors: true, roughness: 0.88, envMapIntensity: 0.6 }), o.shadows, true); o.add(people.done(), crowd, false, false); }
  return fronts;
}
