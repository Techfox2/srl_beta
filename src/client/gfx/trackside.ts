/** What stands right beside the road: marshals with flags and lamps, cameras that follow the cars, screens, bridges, big boards, stalls in the streets. */
import * as THREE from "three";
import { mod } from "../../sim/math.ts";
import { at, type Track } from "../../sim/track.ts";
import { at0, cloth, type Dressing } from "./banks.ts";
import { FLAGGERS } from "./crowd.ts";
import { Shape } from "./props.ts";
import { buildSignals, type Post, type Signals } from "./signage.ts";
import type { Spot, Venue } from "./venue.ts";

/** Hands of the three who hold something, metres from the middle of their feet. */
const HANDS: Record<number, readonly [number, number]> = { 85: [-0.35, 2.0], 87: [-0.56, 1.26], 89: [-0.3, 1.9] };
export interface Trackside { signals: Signals; /** Turns the cameras on their towers towards a spot. */ follow(to: THREE.Vector3): void; /** The picture on the big screens; call `shown` after painting. */ screen: { canvas: HTMLCanvasElement; tex: THREE.Texture; shown(): void } | null }

export function buildTrackside(t: Track, v: Venue, o: Dressing & { accent: string }): Trackside {
  const P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, L = t.length, { shapes: S, crowd, rnd } = o, street = t.spec.kind === "street", wall = (s: number, side: number): number => (side > 0 ? t.wallR : t.wallL)[Math.floor(mod(s, L) / t.ds) % t.n]!, foot = (q: { s: number; side: number }): number => at0(t, q.s, q.side, wall(q.s, q.side)) - (street ? 0.05 : 0.42);
  /** The ground a thing stands on: beside the barrier it is the barrier's own foot. */
  const floor = (q: Spot): number => (q.over < 5 || street ? foot(q) : o.ground.drawn(q.x, q.z));

  // --- Marshals ---
  const posts: Post[] = v.posts.map((q) => {
    const y = foot(q), out = q.yaw; o.heap(q.x, q.z).stamp(S.post!, q.x, y, q.z, out + Math.PI); const c = Math.cos(out), w = Math.sin(out), spot = (a: number, b: number): readonly [number, number, number] => [q.x + a * c + b * w, y + 0.58, q.z - a * w + b * c], cell = FLAGGERS[rnd() < 0.5 ? 0 : 2], man = spot(0.55 * q.side, -0.15), other = spot(-0.7 * q.side, 0.35);
    crowd.put(...man, "marshal", { cell, far: true, tall: 1 }); crowd.put(...other, "marshal", { cell: 84 + [0, 2, 4, 6, 7][Math.floor(rnd() * 5)]!, far: true }); if (rnd() < 0.6) crowd.put(...spot(0.1, 0.75), "marshal", { cell: 90, far: true });
    // The lamps look back along the road, at whoever comes.
    at(t, q.s - 3.2, q.side * (wall(q.s - 3.2, q.side) + 0.75), P); const back = Math.atan2(-P.tx - q.side * -P.tz * 0.28, -P.tz - q.side * P.tx * 0.28); o.heap(P.x, P.z).stamp(S.lamppost!, P.x, y, P.z, back); return { s: q.s, man, hand: HANDS[cell!]!, lamp: [P.x, y + 2.62, P.z], yaw: back };
  }), signals = buildSignals(posts, o);

  // --- Cameras on towers, and the people behind lenses at the barrier ---
  const heads: { p: THREE.Vector3; y: number }[] = []; for (const q of v.towers) { const y = floor(q); o.heap(q.x, q.z).stamp(S.tower!, q.x, y, q.z, q.yaw + Math.PI, { paint: [o.colours[0]!] }); const n = new THREE.Vector3(Math.sin(q.yaw + Math.PI), 0, Math.cos(q.yaw + Math.PI)); heads.push({ p: new THREE.Vector3(q.x + n.x * 0.55, y + 6.62, q.z + n.z * 0.55), y: q.yaw }); crowd.put(q.x - n.x * 0.35, y + 5.05, q.z - n.z * 0.35, "press", { cell: 94, far: true }); }
  const camera = new Shape().box(0.26, 0.3, 0.62, 0, 0, 0.05, "#1b1d22").tube(0.13, 0.4, 2, 0, 0.0, -0.42, "#101114", {}, 10, 0.15).box(0.2, 0.18, 0.12, 0, 0.22, 0.2, "#24262c").box(0.05, 0.05, 0.04, 0.1, 0.24, 0.27, "#ff2a18", { glow: 6 }), rig = heads.length ? o.move(camera, heads.length) : null, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), aim = new THREE.Vector3();
  heads.forEach((h, i) => rig!.setMatrixAt(i, M.compose(h.p, Q.setFromAxisAngle(UP, h.y), ONE)));
  for (const q of v.press) crowd.put(q.x, foot(q), q.z, "press", { far: true });

  // --- Screens ---
  let screen: Trackside["screen"] = null;
  {
    const canvas = document.createElement("canvas"); canvas.width = 640; canvas.height = 360; const tex = o.keep(new THREE.CanvasTexture(canvas)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; const g = new THREE.PlaneGeometry(11.4, 6.4), m = o.keep(new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1, 1, 1).multiplyScalar(1.15 + 0.5 * o.lights) })), im = new THREE.InstancedMesh(o.keep(g), m, Math.max(1, v.screens.length)); im.count = v.screens.length;
    v.screens.forEach((q, i) => { const y = o.ground.drawn(q.x, q.z); o.heap(q.x, q.z).stamp(S.screen!, q.x, y, q.z, q.yaw + Math.PI, { paint: [o.accent] }); im.setMatrixAt(i, M.compose(new THREE.Vector3(q.x + Math.sin(q.yaw + Math.PI) * 0.47, y + 6.5, q.z + Math.cos(q.yaw + Math.PI) * 0.47), Q.setFromAxisAngle(UP, q.yaw + Math.PI), ONE)); }); if (v.screens.length) { im.computeBoundingSphere(); o.put(im); }
    screen = { canvas, tex, shown: () => { tex.needsUpdate = true; } };
  }

  // --- Big boards, best seen from far away ---
  v.boards.forEach((q, i) => { const y = floor(q), yaw = q.yaw + Math.PI + q.side * 0.55, c = Math.cos(yaw), w = Math.sin(yaw); o.heap(q.x, q.z).stamp(S.board!, q.x, y, q.z, yaw, { paint: [o.accent] }); const h = 0.17, a = [q.x - 4.4 * c + h * w, y + 2.35, q.z + 4.4 * w + h * c] as const, b = [q.x + 4.4 * c + h * w, y + 2.35, q.z - 4.4 * w + h * c] as const; o.ads.hang(a, b, 3.3, (i * 5 + 2) % 16); });

  // --- Bridges with a name on them ---
  v.bridges.forEach((s, i) => {
    const e = street ? 1.4 : 2.4, a = -(wall(s, -1) + e), b = wall(s, 1) + e, end = (d: number, up = 0): [number, number, number] => { at(t, s, d, P); return [P.x, P.y + up, P.z]; }, A = end(a), B = end(b), top = Math.max(A[1], B[1], end(0)[1]) + 6.5, k = new Shape(), H = 1.75; at(t, s, 0, P); const tx = P.tx * 0.55, tz = P.tz * 0.55, col = o.accent;
    for (const q of [-1, 1]) { const x = tx * q, z = tz * q, l = (y: number): readonly [number, number, number] => [A[0] + x, y, A[2] + z], r = (y: number): readonly [number, number, number] => [B[0] + x, y, B[2] + z];
      k.bar(l(A[1] - 1.2), l(top + H), 0.11, "#c9ccd2", 6).bar(r(B[1] - 1.2), r(top + H), 0.11, "#c9ccd2", 6).bar(l(top), r(top), 0.07, "#c9ccd2", 5).bar(l(top + H), r(top + H), 0.07, "#c9ccd2", 5); const n = Math.max(6, Math.round((b - a) / 2.6)); for (let j = 0; j < n; j++) { const f = (u: number, y: number): readonly [number, number, number] => [A[0] + (B[0] - A[0]) * u + x, y, A[2] + (B[2] - A[2]) * u + z]; k.bar(f(j / n, j % 2 ? top : top + H), f((j + 1) / n, j % 2 ? top + H : top), 0.035, "#a7abb2", 3); } }
    for (const [p, y0] of [[A, A[1]], [B, B[1]]] as const) for (let y = y0; y < top + H - 0.4; y += 1.3) k.bar([p[0] - tx, y, p[2] - tz], [p[0] + tx, y + 1.3, p[2] + tz], 0.03, "#a7abb2", 3); k.bar([A[0], top + H + 0.12, A[2]], [B[0], top + H + 0.12, B[2]], 0.12, col, 4, { glow: 1.2 }); o.heap(P.x, P.z).stamp(k, 0, 0, 0);
    const w = Math.min(8.4, (b - a) * 0.36), W = (b - a) / 2, mid = [(A[0] + B[0]) / 2, (A[2] + B[2]) / 2] as const, nx = -P.tz, nz = P.tx; for (const q of [-1, 1]) for (const c of W > w + 1 ? [-1, 1] : [0]) { const m = c * (w / 2 + 0.6), x = mid[0] + tx * q * 1.18, z = mid[1] + tz * q * 1.18, l = m + (q * w) / 2, r = m - (q * w) / 2; o.ads.hang([x + nx * l * 1, top - 0.12, z + nz * l], [x + nx * r, top - 0.12, z + nz * r], H + 0.24, (i * 7 + (c > 0 ? 3 : 9)) % 16); }
  });

  // --- Pennants from side to side ---
  for (const s of v.strings) { const ends = ([-1, 1] as const).map((side) => { at(t, s, side * (wall(s, side) + 0.9), P); return [P.x, P.y, P.z] as const; }), [A, B] = ends as [readonly [number, number, number], readonly [number, number, number]], k = new Shape(), up = 7.6, sag = 1.1, D = Math.hypot(B[0] - A[0], B[2] - A[2]), n = Math.max(8, Math.round(D / 0.75)), f = (u: number): [number, number, number] => [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u + up - sag * 4 * u * (1 - u), A[2] + (B[2] - A[2]) * u], c1 = cloth(rnd), c2 = cloth(rnd); for (const e of [A, B]) k.bar([e[0], e[1] - 0.6, e[2]], [e[0], e[1] + up + 0.1, e[2]], 0.05, "#8d9299", 5); for (let i = 0; i < 8; i++) k.bar(f(i / 8), f((i + 1) / 8), 0.012, "#d8d4c8", 3); for (let i = 0; i < n; i++) { const a = f((i + 0.12) / n), b = f((i + 0.88) / n), c = f((i + 0.5) / n); k.face([a, b, [c[0], c[1] - 0.62, c[2]]], [c1, "#f1efe8", c2, "#f1efe8"][i % 4]!, { sway: () => 0.4 }); } o.heap(A[0], A[2]).stamp(k, 0, 0, 0); }

  // --- Stalls in the streets, and people round them ---
  for (const q of v.stalls) { const y = floor(q), k = rnd(), what = k < 0.4 ? S.stall! : k < 0.6 ? S.truck! : S.gazebo!, turn = q.yaw + (k < 0.6 ? 0 : rnd() * 3); o.heap(q.x, q.z).stamp(what, q.x, y, q.z, turn, { paint: [cloth(rnd), rnd() < 0.6 ? "#f1efe8" : cloth(rnd)] }); const c = Math.cos(q.yaw), w = Math.sin(q.yaw); for (let i = 0; i < 6; i++) { const a = (rnd() - 0.5) * 6, b = 2.4 + rnd() * 1.6; crowd.put(q.x + a * c + b * w, y, q.z - a * w + b * c, "walker", { far: true }); } if (k > 0.6) for (let i = 0; i < 3; i++) { const a = -4 + i * 2.6 + rnd(), b = -2.6; o.heap(q.x, q.z).stamp(S.parasol!, q.x + a * c + b * w, y, q.z - a * w + b * c, 0, { paint: [o.colours[0]!, "#f1efe8"] }).stamp(S.table!, q.x + a * c + b * w, y, q.z - a * w + b * c, rnd() * 3); } }

  return { signals, screen, follow(to) { if (!rig) return; let near = false; heads.forEach((h, i) => { if (h.p.distanceToSquared(to) > 90000) return; near = true; aim.copy(to).sub(h.p); const yaw = Math.atan2(-aim.x, -aim.z), pitch = Math.atan2(aim.y, Math.hypot(aim.x, aim.z)); rig.setMatrixAt(i, M.compose(h.p, Q.setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ")), ONE)); }); if (near) rig.instanceMatrix.needsUpdate = true; } };
}
