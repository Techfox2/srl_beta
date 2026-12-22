/** Car against car: oriented boxes on the road plane, resolved with real impulses in 3D. */
import { qRotate, v3, type Vec3 } from "./math.ts";
import { impulse, invMass, report, velAt, type Vehicle } from "./vehicle.ts";

const fa = v3(), ra = v3(), fb = v3(), rb = v3(), pr = v3(), qr = v3(), va = v3(), vb = v3();

interface Box { x: number; z: number; fx: number; fz: number; rx: number; rz: number; hx: number; hz: number }
const A: Box = { x: 0, z: 0, fx: 0, fz: 0, rx: 0, rz: 0, hx: 0, hz: 0 }, B: Box = { ...A };

function box(c: Vehicle, o: Box, f: Vec3, r: Vec3): void {
  qRotate(c.q, 0, 0, -1, f); qRotate(c.q, 1, 0, 0, r);
  let l = Math.hypot(f.x, f.z);
  if (l < 0.2) { f.x = r.z; f.z = -r.x; l = Math.hypot(f.x, f.z) || 1; }
  o.fx = f.x / l; o.fz = f.z / l; o.rx = -o.fz; o.rz = o.fx;
  o.x = c.p.x - o.fx * c.spec.boxZ; o.z = c.p.z - o.fz * c.spec.boxZ;
  o.hx = c.spec.hx; o.hz = c.spec.hz;
}

/** Resolves an overlap between two cars. Returns the closing speed of the hit, or 0. */
export function collide(a: Vehicle, b: Vehicle, ia: number, ib: number): number {
  const dx0 = b.p.x - a.p.x, dz0 = b.p.z - a.p.z, reach = a.spec.hz + b.spec.hz + 0.6;
  if (dx0 * dx0 + dz0 * dz0 > reach * reach || Math.abs(a.p.y - b.p.y) > 1.15) return 0;
  box(a, A, fa, ra); box(b, B, fb, rb);
  const dx = B.x - A.x, dz = B.z - A.z;
  let best = Infinity, nx = 0, nz = 0;
  for (const [ux, uz] of [[A.rx, A.rz], [A.fx, A.fz], [B.rx, B.rz], [B.fx, B.fz]] as const) {
    const pa = A.hx * Math.abs(A.rx * ux + A.rz * uz) + A.hz * Math.abs(A.fx * ux + A.fz * uz);
    const pb = B.hx * Math.abs(B.rx * ux + B.rz * uz) + B.hz * Math.abs(B.fx * ux + B.fz * uz);
    const dist = dx * ux + dz * uz, pen = pa + pb - Math.abs(dist);
    if (pen <= 0) return 0;
    if (pen < best) { best = pen; const s = dist < 0 ? -1 : 1; nx = ux * s; nz = uz * s; }
  }
  // Contact point: mean of the corners of each box inside the other.
  let cx = 0, cz = 0, cnt = 0;
  for (const [p, q] of [[A, B], [B, A]] as const) for (let i = 0; i < 4; i++) {
    const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1;
    const x = p.x + p.rx * p.hx * sx + p.fx * p.hz * sz, z = p.z + p.rz * p.hx * sx + p.fz * p.hz * sz;
    const ex = x - q.x, ez = z - q.z;
    if (Math.abs(ex * q.rx + ez * q.rz) <= q.hx + 0.02 && Math.abs(ex * q.fx + ez * q.fz) <= q.hz + 0.02) { cx += x; cz += z; cnt++; }
  }
  if (cnt === 0) { cx = (A.x + B.x) / 2; cz = (A.z + B.z) / 2; cnt = 1; }
  cx /= cnt; cz /= cnt;
  const cy = (a.p.y + b.p.y) / 2 + 0.05;
  pr.x = cx - a.p.x; pr.y = cy - a.p.y; pr.z = cz - a.p.z; qr.x = cx - b.p.x; qr.y = cy - b.p.y; qr.z = cz - b.p.z;
  velAt(a, pr, va); velAt(b, qr, vb);
  const rvx = vb.x - va.x, rvy = vb.y - va.y, rvz = vb.z - va.z, vn = rvx * nx + rvz * nz;
  // Separate them (half each), gently enough not to look like a jump.
  const push = Math.min(best, 0.35) * 0.3;
  a.p.x -= nx * push; a.p.z -= nz * push; b.p.x += nx * push; b.p.z += nz * push;
  if (vn >= 0) return 0;
  const im = invMass(a, pr.x, pr.y, pr.z, nx, 0, nz) + invMass(b, qr.x, qr.y, qr.z, nx, 0, nz);
  const j = (-(1 + (vn < -6 ? 0.1 : 0.22)) * vn) / im;
  impulse(a, pr.x, pr.y, pr.z, -nx * j, 0, -nz * j); impulse(b, qr.x, qr.y, qr.z, nx * j, 0, nz * j);
  // Scraping.
  let tx = rvx - nx * vn, ty = rvy, tz = rvz - nz * vn;
  const vt = Math.hypot(tx, ty, tz);
  if (vt > 0.05) {
    tx /= vt; ty /= vt; tz /= vt;
    const jt = Math.min(0.16 * j, vt / (invMass(a, pr.x, pr.y, pr.z, tx, ty, tz) + invMass(b, qr.x, qr.y, qr.z, tx, ty, tz)));
    impulse(a, pr.x, pr.y, pr.z, tx * jt, ty * jt, tz * jt); impulse(b, qr.x, qr.y, qr.z, -tx * jt, -ty * jt, -tz * jt);
  }
  // Open wheels climb over each other: the car behind is thrown up.
  if (a.spec.openWheel && b.spec.openWheel && -vn > 3.5) {
    const rear = (cx - a.p.x) * A.fx + (cz - a.p.z) * A.fz > 0 ? a : b, r = rear === a ? pr : qr;
    impulse(rear, r.x, r.y, r.z, 0, Math.min(j * 0.3, rear.spec.mass * 5), 0);
  }
  const dv = -vn;
  if (dv > 0.4) {
    // Local contact points for damage: into each car's axes.
    const la = { x: pr.x * A.rx + pr.z * A.rz, z: -(pr.x * A.fx + pr.z * A.fz) }, lb = { x: qr.x * B.rx + qr.z * B.rz, z: -(qr.x * B.fx + qr.z * B.fz) };
    report(a, ib, la.x, 0.1, la.z, -nx, 0, -nz, dv * (b.spec.mass / (a.spec.mass + b.spec.mass)) * 1.25, vt);
    report(b, ia, lb.x, 0.1, lb.z, nx, 0, nz, dv * (a.spec.mass / (a.spec.mass + b.spec.mass)) * 1.25, vt);
  }
  return dv;
}

/** Slipstream: how deep each car sits in the wake of the others. Straight-line reach grows with speed. */
export function wakes(cars: readonly Vehicle[]): void {
  for (const c of cars) { c.tow = 0; c.dirty = 0; }
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i]!;
    if (a.speed < 25) continue;
    qRotate(a.q, 0, 0, -1, fa);
    for (let j = 0; j < cars.length; j++) {
      if (i === j) continue;
      const b = cars[j]!, dx = b.p.x - a.p.x, dz = b.p.z - a.p.z, along = dx * fa.x + dz * fa.z;
      if (along < 2 || along > 60) continue;
      const side = Math.abs(dx * -fa.z + dz * fa.x), width = 1.5 + along * 0.028;
      if (side > width) continue;
      const w = (1 - side / width) ** 0.6 * Math.min(1, (62 - along) / 48) * Math.min(1, b.speed / 45);
      a.tow = Math.max(a.tow, w); a.dirty = Math.max(a.dirty, w * (along < 25 ? 1 : 0.6));
    }
  }
}
