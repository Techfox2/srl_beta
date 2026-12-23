/** Ten tin cans on a shelf and a ball, as simply as it can be done without looking wrong. No drawing in here. */
import * as THREE from "three";
import { clamp } from "../../sim/math.ts";

export const R = 0.052, H = 0.122, BALL = 0.037, SHELF = 1.02, SZ = -1.62; const WIDE = 0.4, DEEP = 0.12, G = 9.81;
interface Body { p: THREE.Vector3; q: THREE.Quaternion; v: THREE.Vector3; w: THREE.Vector3; m: number; asleep: boolean; under: number[]; mesh: THREE.Object3D; home: THREE.Vector3; gone: boolean }
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), N = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
/** Turning is as hard round every axis; for a can that tumbles nobody can tell. */
const inertia = (m: number): number => m * 0.0021;
/** Ten cans on a shelf. Free of drawing, so that the tests can throw at them. A can stands still until something hits it or what it stands on is gone. */
export class Pyramid {
  readonly cans: Body[] = []; readonly ball = { p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), live: false, m: 0.16 }; onHit: (strength: number) => void = () => {};
  constructor() { let row = 0, first = 0; for (let n = 4; n > 0; n--) { for (let i = 0; i < n; i++) { const home = new THREE.Vector3((i - (n - 1) / 2) * R * 2.06, SHELF + H * (row + 0.5), SZ); this.cans.push({ p: home.clone(), q: new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3(), m: 0.05, asleep: true, under: row ? [first + i, first + i + 1] : [], mesh: new THREE.Object3D(), home, gone: false }); } if (row) first += n + 1; row++; } }
  reset(): void { for (const c of this.cans) { c.p.copy(c.home); c.q.identity(); c.v.set(0, 0, 0); c.w.set(0, 0, 0); c.asleep = true; c.gone = false; } this.ball.live = false; this.ball.p.set(0, -9, 0); }
  /** Throws so that the ball would be at `to` after `T` seconds. */
  toss(from: THREE.Vector3, to: THREE.Vector3, T: number): void { const b = this.ball; b.p.copy(from); b.v.copy(to).sub(from).divideScalar(T); b.v.y += 0.5 * G * T; b.live = true; }
  get left(): number { return this.cans.filter((c) => !c.gone).length; }
  get still(): boolean { return !this.ball.live && this.cans.every((c) => c.asleep || c.gone || (c.v.lengthSq() < 0.004 && c.w.lengthSq() < 0.3)); }
  private push(c: Body, at: THREE.Vector3, n: THREE.Vector3, j: number): void { c.v.addScaledVector(n, j / c.m); D.copy(at).sub(c.p).cross(n).multiplyScalar(j / inertia(c.m)); c.w.add(D); }
  /** The nearest point of a can's middle line. */
  private near(c: Body, to: THREE.Vector3, out: THREE.Vector3): number { A.copy(UP).applyQuaternion(c.q); const h = H / 2 - R * 0.35, k = clamp(B.copy(to).sub(c.p).dot(A), -h, h); out.copy(c.p).addScaledVector(A, k); return k; }
  step(dt: number): void { const n = Math.max(1, Math.ceil(dt / (1 / 300))); for (let i = 0; i < n; i++) this.tick(dt / n); }
  private tick(dt: number): void {
    const b = this.ball; if (b.live) { b.v.y -= G * dt; b.p.addScaledVector(b.v, dt); if (b.p.z < -2.12) { b.p.z = -2.12; b.v.z = Math.abs(b.v.z) * 0.25; b.v.x *= 0.6; } const on = Math.abs(b.p.x) < WIDE && Math.abs(b.p.z - SZ) < DEEP; if (on && b.p.y < SHELF + BALL && b.p.y > SHELF - 0.06 && b.v.y < 0) { b.p.y = SHELF + BALL; b.v.y *= -0.42; } if (b.p.y < 0.3) b.live = false; }
    for (const c of this.cans) { if (c.gone) continue; if (b.live) { this.near(c, b.p, C); const d = b.p.distanceTo(C); if (d < BALL + R && d > 1e-5) { N.copy(b.p).sub(C).divideScalar(d); const at = C.clone().addScaledVector(N, R), rel = b.v.clone().sub(c.v).sub(new THREE.Vector3().crossVectors(c.w, at.clone().sub(c.p))).dot(N); if (rel < 0) { const arm = new THREE.Vector3().crossVectors(at.clone().sub(c.p), N), j = (-1.32 * rel) / (1 / b.m + 1 / c.m + arm.lengthSq() / inertia(c.m)); b.v.addScaledVector(N, j / b.m); this.push(c, at, N.clone().negate(), j); c.asleep = false; this.onHit(-rel); } b.p.addScaledVector(N, (BALL + R - d) * 0.8); } } }
    for (const c of this.cans) { if (!c.asleep || !c.under.length) continue; const lost = c.under.filter((i) => { const u = this.cans[i]!; return u.gone || (!u.asleep && (u.p.distanceTo(u.home) > R * 0.55 || Math.abs(A.copy(UP).applyQuaternion(u.q).y) < 0.93)); }); if (lost.length) { c.asleep = false; if (lost.length === 1) { const s = this.cans[lost[0]!]!.home.x < c.home.x ? 1 : -1; c.w.z += s * 0.9; c.v.x -= s * 0.05; } } }
    for (const c of this.cans) {
      if (c.asleep || c.gone) continue; c.v.y -= G * dt; c.p.addScaledVector(c.v, dt); const w = c.w.length(); if (w > 45) c.w.multiplyScalar(45 / w); if (w > 1e-4) c.q.premultiply(Q.setFromAxisAngle(D.copy(c.w).normalize(), w * dt)).normalize(); c.w.multiplyScalar(1 - 0.7 * dt);
      // Eight points round the rims against the shelf.
      const over = Math.abs(c.p.x) < WIDE + R && Math.abs(c.p.z - SZ) < DEEP + R; if (over && c.p.y > SHELF - 0.02) for (let i = 0; i < 8; i++) { const a = (i % 4) * 1.5708 + 0.6; B.set(Math.cos(a) * R, i < 4 ? H / 2 : -H / 2, Math.sin(a) * R).applyQuaternion(c.q).add(c.p); if (B.y >= SHELF || Math.abs(B.x) > WIDE || Math.abs(B.z - SZ) > DEEP) continue; const deep = SHELF - B.y, arm = B.clone().sub(c.p), v = c.v.clone().add(new THREE.Vector3().crossVectors(c.w, arm)); if (v.y < 0) { const rn = new THREE.Vector3().crossVectors(arm, UP), j = (-(1 + (v.y < -0.6 ? 0.22 : 0)) * v.y) / (1 / c.m + rn.lengthSq() / inertia(c.m)); this.push(c, B.clone(), UP, j); const t = new THREE.Vector3(v.x, 0, v.z), s = t.length(); if (s > 1e-3) { t.divideScalar(-s); const rt = new THREE.Vector3().crossVectors(arm, t), jt = Math.min(0.42 * j, s / (1 / c.m + rt.lengthSq() / inertia(c.m))); this.push(c, B.clone(), t, jt); } } c.p.y += deep * 0.3; }
      for (const o of this.cans) { if (o === c || o.gone || (!o.asleep && this.cans.indexOf(o) < this.cans.indexOf(c))) continue; if (c.p.distanceToSquared(o.p) > (H + R) ** 2) continue; this.near(o, c.p, C); const mid = C.clone(); this.near(c, mid, C); const mine = C.clone(); this.near(o, mine, C); const d = mine.distanceTo(C); if (d >= R * 2 || d < 1e-5) continue; const n = mine.clone().sub(C).divideScalar(d), at = C.clone().addScaledVector(n, R), rel = c.v.clone().add(new THREE.Vector3().crossVectors(c.w, at.clone().sub(c.p))).sub(o.v).sub(new THREE.Vector3().crossVectors(o.w, at.clone().sub(o.p))).dot(n); const heavy = o.asleep; if (rel < 0) { const ra = new THREE.Vector3().crossVectors(at.clone().sub(c.p), n), j = (-1.15 * rel) / (1 / c.m + (heavy ? 0.6 : 1) / o.m + ra.lengthSq() / inertia(c.m)); this.push(c, at, n, j); if (!heavy || j > 0.009) { o.asleep = false; this.push(o, at, n.clone().negate(), j); if (j > 0.02) this.onHit(-rel * 0.5); } } const gap = R * 2 - d; c.p.addScaledVector(n, gap * (o.asleep ? 0.5 : 0.25)); if (!o.asleep) o.p.addScaledVector(n, -gap * 0.25); }
      if (c.p.z < -2.1) { c.p.z = -2.1; c.v.z = Math.abs(c.v.z) * 0.3; } if (c.p.y < SHELF - 0.12) c.gone = true;
    }
  }
}
