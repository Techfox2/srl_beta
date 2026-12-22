/** The six SRL cars, modelled in code. Metres; origin on the ground under the centre of mass; nose at -z. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CARS, type CarSpec } from "../../sim/cars.ts";
import type { ArchSpec, DecalSpec } from "./carmat.ts";
import { box, foil, plate, sideX, skin, skinMesh, slab, strut, topY, tube, wing, type Skin, type StyleLine } from "./loft.ts";
import { PanelMap, type Pt } from "./panels.ts";

export interface CarShape {
  spec: CarSpec;
  body: THREE.BufferGeometry; bodyLow: THREE.BufferGeometry;
  trim: THREE.BufferGeometry; trimLow: THREE.BufferGeometry;
  panel: THREE.Texture; arch: ArchSpec | null; decals: DecalSpec;
  wheelF: THREE.BufferGeometry; wheelR: THREE.BufferGeometry;
  /** Driver's eye, and the bonnet camera. */ eye: THREE.Vector3; hood: THREE.Vector3;
  /** Tail lamps and headlamps, for glows and beams. */ lamps: THREE.Vector3[]; heads: THREE.Vector3[]; exhaust: THREE.Vector3[];
}

type Mat = [r: number, g: number, b: number, a: number, rough: number, metal: number, glow: number];
const C = (hex: number, rough = 0.5, metal = 0, glow = 0): Mat => { const c = new THREE.Color(hex); return [c.r, c.g, c.b, 0, rough, metal, glow]; };
const M = {
  carbon: C(0x101114, 0.42, 0.1), black: C(0x08090b, 0.8), rubber: C(0x0c0c0d, 0.9), metal: C(0x9a9da3, 0.3, 1), dark: C(0x2a2c31, 0.45, 0.8), titan: C(0x6b6258, 0.35, 1),
  a: [0, 0, 0, 0.6, 0.35, 0.1, 0] as Mat, b: [0, 0, 0, 0.8, 0.35, 0.1, 0] as Mat, c: [0, 0, 0, 1, 0.35, 0.1, 0] as Mat,
  tail: C(0x300404, 0.25, 0, 1), head: C(0xffffff, 0.2, 0, 2), rain: C(0x300404, 0.3, 0, 3), glass: C(0x050607, 0.05), gold: C(0xb8862e, 0.3, 1), red: C(0xa01310, 0.4, 0.2), seat: C(0x17181c, 0.9), screen: C(0x2a86a0, 0.3, 0, 4), white: C(0xd8d6d0, 0.5),
};

class Trim {
  parts: { g: THREE.BufferGeometry; low: boolean }[] = [];
  /** part: 0 fixed, 1 front wing or splitter, 2 rear wing, 3 mirrors, 4 moving flap. */
  add(g: THREE.BufferGeometry, m: Mat, part = 0, low = true): this {
    const n = g.attributes.position!.count, col = new Float32Array(n * 4), mat = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { col.set(m.slice(0, 4), i * 4); mat.set([m[4], m[5], m[6], part], i * 4); }
    g.setAttribute("aCol", new THREE.BufferAttribute(col, 4)); g.setAttribute("aMat", new THREE.BufferAttribute(mat, 4));
    g.deleteAttribute("uv");
    const q = g.index ? g.toNonIndexed() : g; if (!q.attributes.normal) q.computeVertexNormals();
    this.parts.push({ g: q, low });
    return this;
  }
  /** Adds a part and its mirror image. */
  both(make: (s: 1 | -1) => THREE.BufferGeometry, m: Mat, part = 0, low = true): this { this.add(make(1), m, part, low); return this.add(make(-1), m, part, low); }
  build(low = false): THREE.BufferGeometry { return mergeGeometries(this.parts.filter((p) => !low || p.low).map((p) => p.g))!; }
}

/** Wheel, axle along x with the outside at +x. aMat.w: 1 = spokes (hidden when spinning fast), 2 = the blur that replaces them. */
function wheel(r: number, w: number, style: { spokes: number; twin?: boolean; cover?: boolean; band: number; rim: number; rimHex: number; caliper: number }): THREE.BufferGeometry {
  const T = new Trim(), rr = r * style.rim, h = w / 2, turn = (g: THREE.BufferGeometry) => (g.rotateZ(-Math.PI / 2), g);
  const lathe = (pts: Pt[], seg = 40) => turn(new THREE.LatheGeometry(pts.map(([a, q]) => new THREE.Vector2(q, a)), seg));
  // Tyre: a squared shoulder and a bulged sidewall.
  T.add(lathe([[-h * 0.86, rr], [-h * 0.98, rr + (r - rr) * 0.35], [-h, rr + (r - rr) * 0.62], [-h * 0.95, r * 0.965], [-h * 0.8, r * 0.995], [-h * 0.3, r], [h * 0.3, r], [h * 0.8, r * 0.995], [h * 0.95, r * 0.965], [h, rr + (r - rr) * 0.62], [h * 0.98, rr + (r - rr) * 0.35], [h * 0.86, rr]]), M.rubber);
  // Compound band on the sidewall.
  const bandR = rr + (r - rr) * 0.52;
  T.add(lathe([[h * 0.996, bandR - 0.006], [h * 1.006, bandR], [h * 0.998, bandR + 0.007]]), C(style.band, 0.7), 0, false);
  // Barrel and lip.
  T.add(lathe([[-h * 0.86, rr], [-h * 0.8, rr * 0.93], [h * 0.45, rr * 0.9], [h * 0.8, rr * 0.95], [h * 0.9, rr * 1.015], [h * 0.86, rr * 1.02]]), C(style.rimHex, 0.3, 0.9));
  T.add(lathe([[-h * 0.3, 0.02], [-h * 0.3, rr * 0.9]], 24), M.black);
  // Disc glows when worked hard.
  T.add(lathe([[0.004, rr * 0.36], [0.004, rr * 0.8], [-0.022, rr * 0.8], [-0.022, rr * 0.36], [0.004, rr * 0.36]], 28), C(0x55504a, 0.45, 0.7, 5));
  const hub = rr * 0.24;
  if (style.cover) {
    T.add(lathe([[h * 0.62, 0.0], [h * 0.68, hub], [h * 0.84, rr * 0.55], [h * 0.86, rr * 0.99]], 36), C(style.rimHex, 0.42, 0.55));
    for (let i = 0; i < style.spokes; i++) { const g = box(0.006, rr * 0.5, 0.02, h * 0.855, rr * 0.68, 0); g.rotateX((i / style.spokes) * Math.PI * 2); T.add(g, M.black, 1, false); }
  } else {
    for (let i = 0; i < style.spokes; i++) {
      for (const off of style.twin ? [-0.1, 0.1] : [0]) {
        const sh = new THREE.Shape(); const w0 = style.twin ? 0.013 : 0.02, w1 = style.twin ? 0.009 : 0.014;
        sh.moveTo(-w0, hub * 0.7); sh.lineTo(w0, hub * 0.7); sh.lineTo(w1, rr * 0.96); sh.lineTo(-w1, rr * 0.96);
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.024, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.005, bevelSegments: 1 });
        // Shape plane is (z, y); push outwards along x, dished towards the hub.
        g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, h * 0.5, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1));
        const p = g.attributes.position!; for (let k = 0; k < p.count; k++) { const q = Math.hypot(p.getY(k), p.getZ(k)) / rr; p.setX(k, p.getX(k) + h * 0.3 * q * q); p.setZ(k, p.getZ(k) + off * p.getY(k)); }
        g.rotateX((i / style.spokes) * Math.PI * 2); g.computeVertexNormals();
        T.add(g, C(style.rimHex, 0.28, 0.95), 1);
      }
    }
    T.add(lathe([[h * 0.6, hub], [h * 0.8, rr * 0.93]], 36), C(style.rimHex, 0.5, 0.6), 2, false);
  }
  const nut = turn(new THREE.CylinderGeometry(hub * 0.42, hub * 0.5, 0.05, 6)); nut.translate(h * 0.66, 0, 0); T.add(nut, C(style.caliper, 0.35, 0.8));
  const hb = turn(new THREE.CylinderGeometry(hub, hub * 1.1, 0.03, 20)); hb.translate(h * 0.55, 0, 0); T.add(hb, C(style.rimHex, 0.35, 0.9));
  return T.build();
}

/** Black liner behind a wheel arch, and a rolled lip around the opening. */
function arches(T: Trim, s: Skin, A: ArchSpec, lip: Mat, flare: number): void {
  for (const [z, R, y] of [[A.zf, A.rf, A.yf], [A.zr, A.rr, A.yr]] as const) for (const side of [1, -1] as const) {
    const pos: number[] = [], idx: number[] = [], lp: number[] = [], li: number[] = [], N = 28;
    for (let i = 0; i <= N; i++) {
      const a = -0.28 + ((Math.PI + 0.56) * i) / N, cy = y + Math.sin(a) * R, cz = z + Math.cos(a) * R, x = sideX(s, cz, Math.max(cy, 0.13));
      const px = Math.max(x, A.xIn + 0.05);
      pos.push(side * (px - 0.004), cy, cz, side * A.xIn, cy, cz, side * A.xIn, y * 0.6, z);
      const o = R + 0.018, oy = y + Math.sin(a) * o, oz = z + Math.cos(a) * o, ox = Math.max(sideX(s, oz, Math.max(oy, 0.13)), A.xIn + 0.05);
      lp.push(side * (ox - 0.002), oy, oz, side * (px + flare), y + Math.sin(a) * (R + 0.006), z + Math.cos(a) * (R + 0.006), side * (px - 0.03), y + Math.sin(a) * (R - 0.004), z + Math.cos(a) * (R - 0.004));
      if (i < N) { const b = i * 3; idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4); li.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); T.add(g, M.black);
    const l = new THREE.BufferGeometry(); l.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3)); l.setIndex(li); l.computeVertexNormals(); T.add(l, lip, 0, false);
  }
}
const Z = (zs: number[], xs: number[], ys: number[]): StyleLine => zs.map((z, i) => [z, xs[i]!, ys[i]!]);
const flat = (zs: number[], y: number) => zs.map(() => y);

function mirrors(T: Trim, x: number, y: number, z: number, lip = 0.12): void {
  T.both((s) => { const g = new THREE.SphereGeometry(1, 14, 10); g.scale(0.085, 0.052, 0.075); g.translate(s * (x + lip), y + 0.05, z); return g; }, M.b, 3);
  T.both((s) => strut([s * (x - 0.03), y - 0.02, z + 0.02], [s * (x + lip - 0.03), y + 0.03, z], 0.05, 0.016), M.carbon, 3);
  T.both((s) => box(0.13, 0.07, 0.006, s * (x + lip), y + 0.05, z + 0.07), M.metal, 3, false);
}
/** What you see through the glass and from the driver's eye: cage, seat, dash, wheel. */
function cockpit(T: Trim, y: number, z: number, w: number, roof: number): void {
  T.both((s) => tube([[s * w, y - 0.35, z - 0.75], [s * w * 0.94, y + 0.05, z - 0.55], [s * w * 0.78, roof - 0.07, z - 0.05], [s * w * 0.76, roof - 0.07, z + 0.75]], 0.02, 24, 6), M.dark, 0, false);
}

function stock(): CarShape {
  const S = CARS.stock!, zs = [-2.42, -2.34, -2.1, -1.36, -0.8, -0.66, -0.02, 0.62, 1.32, 1.5, 2.1, 2.46];
  const lines: StyleLine[] = [
    Z(zs, flat(zs, 0), flat(zs, 0.1)),
    Z(zs, [0.66, 0.8, 0.88, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.9, 0.82], flat(zs, 0.09)),
    Z(zs, [0.72, 0.87, 0.955, 0.985, 0.985, 0.985, 0.985, 0.985, 0.985, 0.985, 0.965, 0.9], [0.15, 0.14, 0.14, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.17, 0.22]),
    Z(zs, [0.74, 0.89, 0.965, 0.995, 0.965, 0.96, 0.955, 0.965, 0.995, 1.0, 0.97, 0.91], [0.4, 0.42, 0.44, 0.46, 0.45, 0.45, 0.45, 0.46, 0.48, 0.48, 0.5, 0.52]),
    Z(zs, [0.72, 0.87, 0.95, 0.985, 0.955, 0.95, 0.945, 0.955, 0.985, 0.985, 0.955, 0.895], [0.58, 0.62, 0.67, 0.74, 0.77, 0.77, 0.775, 0.79, 0.82, 0.83, 0.86, 0.87]),
    Z(zs, [0.64, 0.8, 0.88, 0.915, 0.895, 0.89, 0.885, 0.89, 0.91, 0.91, 0.885, 0.84], [0.63, 0.67, 0.73, 0.82, 0.86, 0.865, 0.875, 0.89, 0.91, 0.915, 0.935, 0.94]),
    Z(zs, [0.5, 0.6, 0.68, 0.74, 0.75, 0.76, 0.735, 0.74, 0.77, 0.77, 0.74, 0.7], [0.65, 0.695, 0.765, 0.865, 0.905, 0.93, 1.14, 1.145, 0.955, 0.945, 0.955, 0.96]),
    Z(zs, [0.3, 0.36, 0.42, 0.5, 0.6, 0.64, 0.56, 0.56, 0.56, 0.52, 0.48, 0.46], [0.655, 0.705, 0.785, 0.895, 0.94, 0.965, 1.305, 1.3, 0.98, 0.965, 0.965, 0.965]),
    Z(zs, flat(zs, 0), [0.66, 0.71, 0.795, 0.915, 0.965, 1.0, 1.345, 1.335, 0.995, 0.975, 0.972, 0.968]),
  ];
  const sharp = [0, 0.9, 0.7, 0, 0.75, 0.35, 0.55, 0.2, 0];
  const A: ArchSpec = { zf: -S.a, zr: S.b, rf: 0.425, rr: 0.425, yf: 0.36, yr: 0.36, xIn: 0.6 };
  const s = skin(lines, sharp, 7), low = skin(lines, sharp, 3), P = new PanelMap(), T = new Trim();
  P.fill("glass", "top", [[-0.74, -0.79], [-0.74, 0.79], [-0.08, 0.62], [-0.08, -0.62]], 0.05, 1, false).fill("glass", "top", [[0.7, -0.6], [0.7, 0.6], [1.28, 0.7], [1.28, -0.7]], 0.05, 1, false);
  P.fill("glass", "side", [[-0.5, 0.925], [-0.04, 1.235], [0.6, 1.235], [0.6, 0.94]], 0.03).fill("glass", "side", [[0.68, 0.95], [0.68, 1.22], [1.16, 0.985], [1.16, 0.96]], 0.02);
  P.line("side", [[-0.52, 0.86], [-0.5, 0.3], [0.62, 0.3], [0.66, 0.9]], 0.006).line("top", [[-0.86, 0.78], [-2.1, 0.64], [-2.16, 0]], 0.007).line("top", [[1.42, 0.72], [2.34, 0.66]], 0.007).line("top", [[1.42, 0], [1.42, 0.72]], 0.007).line("side", [[-1.95, 0.12], [-1.92, 0.72]], 0.006).line("side", [[1.98, 0.15], [2.0, 0.88]], 0.006);
  P.fill("black", "front", [[0.02, 0.17], [0.6, 0.18], [0.56, 0.38], [0.02, 0.38]], 0.03).fill("black", "front", [[0.02, 0.47], [0.36, 0.48], [0.34, 0.56], [0.02, 0.56]], 0.02).bars("gap", "front", [0, 0.2], [0.55, 0.36], 5, 0.006, 0);
  P.fill("lamp", "front", [[0.44, 0.49], [0.7, 0.53], [0.7, 0.6], [0.46, 0.57]], 0.02).fill("lamp", "side", [[-2.36, 0.53], [-2.12, 0.6], [-2.14, 0.65], [-2.36, 0.6]], 0.02, 0.8);
  P.fill("black", "rear", [[0, 0.64], [0.86, 0.66], [0.85, 0.82], [0, 0.82]], 0.02).fill("lamp", "rear", [[0.42, 0.68], [0.83, 0.695], [0.82, 0.78], [0.42, 0.78]], 0.02).fill("black", "rear", [[0, 0.12], [0.86, 0.14], [0.84, 0.36], [0, 0.34]], 0.04);
  P.fill("black", "top", [[-1.15, 0.3], [-1.15, 0.52], [-0.95, 0.52], [-0.95, 0.3]], 0.02).bars("gap", "top", [-1.13, 0.32], [-0.97, 0.5], 4, 0.012, 0);
  P.line("side", [[2.05, 0.6], [2.42, 0.62]], 0.004);
  arches(T, s, A, M.a, 0.012);
  // Splitter with stays, side skirts, exhausts out of the right-hand side, rear spoiler blade, window net.
  T.add(slab([[-2.52, 0], [-2.49, 0.5], [-2.36, 0.86], [-2.0, 0.93], [-2.0, -0.93], [-2.36, -0.86], [-2.49, -0.5]], 0.014, 0.075), M.carbon, 1);
  T.both((q) => box(0.02, 0.05, 1.9, q * 0.975, 0.105, 0.04), M.black);
  T.add(box(1.52, 0.115, 0.012, 0, 1.02, 2.4, -0.32), M.carbon, 2).both((q) => box(0.012, 0.1, 0.12, q * 0.755, 1.0, 2.36, -0.32), M.carbon, 2);
  for (const dx of [0, 0.13]) T.add(tube([[0.8, 0.13, 0.35 + dx], [0.95, 0.125, 0.4 + dx], [1.0, 0.125, 0.42 + dx]], 0.035, 8, 10), M.titan);
  for (let i = 0; i < 5; i++) T.add(box(0.004, 0.012, 0.56, -sideX(s, 0, 1.0 + i * 0.045) - 0.004, 1.0 + i * 0.045, 0.24), M.black, 0, false);
  T.add(box(0.02, 0.03, 0.4, 0.0, 1.35, 0.35), M.black, 0, false).add(box(0.24, 0.02, 0.05, 0, 1.338, 0.1), M.carbon, 0, false);
  mirrors(T, 0.85, 0.93, -0.42, 0.07); cockpit(T, 0.9, 0, 0.72, 1.33);
  return finish(S, s, low, T, P, A, { door: [0.05, 0.56, 0.8], roof: [0.3, 1.0], hood: [-1.62, 0.9], side: [1.98, 0.66, 0.62], tail: [-0.96, 0.66, 0.0001] }, { spokes: 5, band: 0xfcf551, rim: 0.62, rimHex: 0x1b1c20, caliper: 0xb02318 }, [-0.38, 1.1, 0.02], [0, 1.0, -0.9], [[0.62, 0.73, 2.47]], [[0.58, 0.55, -2.42]], [[1.0, 0.125, 0.47]]);
}

function cup(): CarShape {
  const S = CARS.cup!, zs = [-2.07, -2.0, -1.8, -1.5, -1.0, -0.72, -0.05, 0.4, 1.0, 1.6, 2.1, 2.4, 2.47];
  const lines: StyleLine[] = [
    Z(zs, flat(zs, 0), flat(zs, 0.09)),
    Z(zs, [0.6, 0.72, 0.84, 0.9, 0.92, 0.92, 0.92, 0.92, 0.92, 0.9, 0.88, 0.8, 0.76], flat(zs, 0.085)),
    Z(zs, [0.66, 0.79, 0.91, 0.965, 0.95, 0.94, 0.935, 0.945, 0.985, 0.985, 0.95, 0.86, 0.82], [0.14, 0.13, 0.13, 0.14, 0.14, 0.14, 0.14, 0.14, 0.14, 0.15, 0.18, 0.24, 0.26]),
    Z(zs, [0.68, 0.81, 0.925, 0.985, 0.94, 0.915, 0.905, 0.925, 1.0, 1.0, 0.955, 0.87, 0.83], [0.36, 0.38, 0.41, 0.44, 0.44, 0.44, 0.45, 0.47, 0.5, 0.52, 0.52, 0.52, 0.52]),
    Z(zs, [0.65, 0.78, 0.9, 0.965, 0.925, 0.905, 0.895, 0.915, 0.985, 0.985, 0.92, 0.82, 0.78], [0.5, 0.54, 0.6, 0.67, 0.68, 0.685, 0.7, 0.72, 0.76, 0.77, 0.74, 0.7, 0.69]),
    Z(zs, [0.56, 0.69, 0.8, 0.86, 0.855, 0.85, 0.85, 0.86, 0.9, 0.88, 0.81, 0.72, 0.68], [0.56, 0.62, 0.71, 0.785, 0.79, 0.8, 0.82, 0.84, 0.87, 0.87, 0.82, 0.77, 0.76]),
    Z(zs, [0.42, 0.5, 0.58, 0.64, 0.69, 0.725, 0.7, 0.7, 0.7, 0.66, 0.6, 0.52, 0.49], [0.575, 0.635, 0.715, 0.785, 0.835, 0.87, 1.08, 1.11, 1.02, 0.91, 0.84, 0.785, 0.775]),
    Z(zs, [0.24, 0.29, 0.34, 0.38, 0.46, 0.58, 0.51, 0.5, 0.48, 0.44, 0.38, 0.32, 0.3], [0.58, 0.64, 0.7, 0.755, 0.835, 0.905, 1.235, 1.235, 1.125, 0.95, 0.855, 0.79, 0.78]),
    Z(zs, flat(zs, 0), [0.582, 0.642, 0.7, 0.755, 0.84, 0.925, 1.275, 1.275, 1.165, 0.975, 0.865, 0.793, 0.782]),
  ];
  const sharp = [0, 0.9, 0.7, 0, 0.1, 0.05, 0.15, 0, 0];
  const A: ArchSpec = { zf: -S.a, zr: S.b, rf: 0.395, rr: 0.415, yf: 0.345, yr: 0.36, xIn: 0.6 };
  const s = skin(lines, sharp, 7), low = skin(lines, sharp, 3), P = new PanelMap(), T = new Trim();
  P.fill("glass", "top", [[-0.8, -0.72], [-0.8, 0.72], [-0.1, 0.56], [-0.1, -0.56]], 0.08, 1, false).fill("glass", "top", [[0.52, -0.52], [0.52, 0.52], [1.3, 0.46], [1.3, -0.46]], 0.1, 1, false);
  P.fill("glass", "side", [[-0.6, 0.865], [-0.08, 1.17], [0.4, 1.18], [0.92, 1.03], [1.04, 0.93]], 0.05);
  P.line("side", [[0.28, 0.87], [0.31, 1.18]], 0.03).line("side", [[-0.7, 0.8], [-0.66, 0.26], [0.34, 0.26], [0.42, 0.5], [0.34, 0.84]], 0.006).line("top", [[-0.86, 0], [-0.84, 0.6], [-1.72, 0.44], [-1.9, 0.2], [-1.93, 0]], 0.006).line("top", [[1.36, 0], [1.36, 0.52], [2.1, 0.44], [2.2, 0]], 0.006);
  // Round lamps set into the wings.
  const oval = (cz: number, cy: number, a: number, b: number): Pt[] => Array.from({ length: 24 }, (_, i): Pt => [cz + Math.cos((i / 24) * 6.283) * a, cy + Math.sin((i / 24) * 6.283) * b]);
  P.fill("black", "front", oval(0.62, 0.57, 0.135, 0.115), 0).fill("lamp", "front", oval(0.58, 0.58, 0.035, 0.032), 0).fill("lamp", "front", oval(0.665, 0.58, 0.035, 0.032), 0).fill("lamp", "front", oval(0.58, 0.525, 0.03, 0.022), 0, 0.7).fill("lamp", "front", oval(0.665, 0.525, 0.03, 0.022), 0, 0.7);
  P.fill("black", "top", oval(-1.86, 0.63, 0.13, 0.13), 0).fill("lamp", "top", oval(-1.89, 0.6, 0.04, 0.035), 0).fill("lamp", "top", oval(-1.89, 0.68, 0.04, 0.035), 0).line("top", oval(-1.86, 0.63, 0.14, 0.14), 0.007, true, 0);
  P.fill("black", "front", [[0.04, 0.16], [0.62, 0.17], [0.58, 0.36], [0.04, 0.34]], 0.04).bars("gap", "front", [0.02, 0.18], [0.6, 0.34], 4, 0.006, 0).line("front", [[0, 0.44], [0.7, 0.45]], 0.004);
  P.fill("lamp", "rear", [[0, 0.655], [0.74, 0.665], [0.74, 0.69], [0, 0.685]], 0.01, 1).fill("black", "rear", [[0, 0.15], [0.76, 0.2], [0.74, 0.42], [0, 0.4]], 0.04).bars("gap", "rear", [0.3, 0.45], [0.7, 0.6], 4, 0.008, 0.2);
  P.fill("black", "top", [[-1.42, 0.12], [-1.42, 0.36], [-1.2, 0.33], [-1.2, 0.12]], 0.03).bars("black", "top", [1.5, 0.05], [2.0, 0.36], 6, 0.028).fill("black", "side", [[0.6, 0.6], [0.72, 0.78], [0.78, 0.78], [0.68, 0.58]], 0.02);
  arches(T, s, A, M.a, 0.01);
  T.add(slab([[-2.17, 0], [-2.13, 0.5], [-1.98, 0.8], [-1.7, 0.92], [-1.7, -0.92], [-1.98, -0.8], [-2.13, -0.5]], 0.014, 0.07), M.carbon, 1);
  T.both((q) => box(0.03, 0.05, 1.5, q * 0.95, 0.11, -0.26), M.carbon);
  rearWing(T, 0.92, 1.17, 2.12, 0.3, 0.2, 1.78, 0.42, 0.86);
  diffuser(T, 2.05, 2.5, 0.7, 5);
  T.both((q) => tube([[q * 0.09, 0.3, 2.35], [q * 0.09, 0.3, 2.52]], 0.045, 4, 14), M.titan);
  mirrors(T, 0.84, 0.86, -0.5); cockpit(T, 0.86, 0.05, 0.68, 1.26);
  T.add(box(0.012, 0.09, 0.1, 0, 1.3, 0.35, 0.3), M.black, 0, false).add(box(0.5, 0.012, 0.03, -0.1, topY(s, -0.78, 0.1) + 0.02, -0.76, 0, 0.1), M.black, 0, false);
  return finish(S, s, low, T, P, A, { door: [-0.12, 0.56, 0.62], roof: [0.18, 0.66], hood: [-1.12, 0.5], side: [1.76, 0.63, 0.56], tail: [0.1, 0.2, 0.66] }, { spokes: 5, twin: true, band: 0x75e8f1, rim: 0.7, rimHex: 0xc9ccd2, caliper: 0xfcf551 }, [-0.34, 1.05, 0.12], [0, 0.95, -0.85], [[0.6, 0.67, 2.48]], [[0.62, 0.57, -2.02]], [[0.09, 0.3, 2.55], [-0.09, 0.3, 2.55]]);
}

function rearWing(T: Trim, half: number, y: number, z: number, chord: number, ang: number, zBase: number, xs: number, yBase: number, sw = false): void {
  const f = foil(0.11, 0.07);
  T.add(wing(f, [-1, -0.5, 0, 0.5, 1].map((u) => ({ x: u * half, y: y - Math.abs(u) ** 3 * 0.03, z, c: chord, a: ang }))), M.carbon, 2);
  T.both((q) => plate([[z - 0.05, y - 0.17], [z + chord + 0.05, y - 0.15], [z + chord + 0.07, y + 0.1], [z - 0.02, y + 0.03]], 0.012, q * half), M.b, 2);
  // Swan-neck pylons hold the wing from above, leaving its underside clean.
  T.both((q) => plate(sw ? [[zBase, yBase], [zBase + 0.16, yBase], [z + 0.16, y - 0.02], [z + 0.18, y + 0.055], [z + 0.03, y + 0.05]] : [[zBase, yBase], [zBase + 0.18, yBase], [z + chord * 0.75, y], [z + chord * 0.72, y + 0.085], [z + 0.03, y + 0.06], [z - 0.08, y - 0.05]], 0.014, q * xs), M.carbon, 2);
}
function diffuser(T: Trim, z0: number, z1: number, w: number, fins: number): void {
  const g = new THREE.PlaneGeometry(w * 2, 1, 1, 6); const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5; p.setXYZ(i, p.getX(i), 0.07 + 0.2 * t * t, z0 + (z1 - z0) * t); }
  g.computeVertexNormals(); T.add(g, M.carbon);
  for (let i = 0; i < fins; i++) T.add(plate([[z0 + 0.05, 0.065], [z1 - 0.03, 0.1], [z1 + 0.03, 0.27], [z0 + 0.1, 0.09]], 0.01, ((i + 0.5) / fins - 0.5) * 2 * w * 0.92), M.carbon, 0, false);
}

function gt(): CarShape {
  const S = CARS.gt!, zs = [-2.36, -2.29, -2.05, -1.36, -0.75, -0.42, 0.22, 0.7, 1.32, 1.75, 2.2, 2.36];
  const lines: StyleLine[] = [
    Z(zs, flat(zs, 0), flat(zs, 0.085)),
    Z(zs, [0.68, 0.82, 0.9, 0.94, 0.94, 0.94, 0.94, 0.94, 0.94, 0.94, 0.9, 0.84], flat(zs, 0.08)),
    Z(zs, [0.74, 0.88, 0.96, 1.0, 0.96, 0.95, 0.95, 0.965, 1.0, 1.0, 0.95, 0.9], [0.13, 0.12, 0.12, 0.13, 0.13, 0.13, 0.13, 0.13, 0.13, 0.15, 0.2, 0.24]),
    Z(zs, [0.75, 0.895, 0.975, 1.015, 0.935, 0.905, 0.905, 0.945, 1.015, 1.01, 0.95, 0.9], [0.32, 0.34, 0.38, 0.43, 0.4, 0.4, 0.4, 0.43, 0.47, 0.5, 0.52, 0.52]),
    Z(zs, [0.72, 0.87, 0.955, 1.0, 0.94, 0.92, 0.92, 0.95, 1.005, 1.0, 0.93, 0.88], [0.47, 0.51, 0.57, 0.67, 0.68, 0.69, 0.71, 0.73, 0.77, 0.79, 0.79, 0.77]),
    Z(zs, [0.6, 0.75, 0.84, 0.89, 0.87, 0.865, 0.865, 0.875, 0.905, 0.895, 0.83, 0.78], [0.54, 0.59, 0.67, 0.785, 0.79, 0.8, 0.825, 0.845, 0.89, 0.9, 0.875, 0.85]),
    Z(zs, [0.44, 0.54, 0.62, 0.68, 0.7, 0.73, 0.7, 0.7, 0.72, 0.69, 0.64, 0.6], [0.56, 0.61, 0.685, 0.79, 0.835, 0.87, 1.075, 1.085, 0.96, 0.91, 0.885, 0.86]),
    Z(zs, [0.24, 0.3, 0.36, 0.42, 0.5, 0.6, 0.52, 0.5, 0.46, 0.42, 0.38, 0.36], [0.565, 0.615, 0.685, 0.8, 0.865, 0.915, 1.225, 1.22, 1.03, 0.925, 0.89, 0.865]),
    Z(zs, flat(zs, 0), [0.567, 0.617, 0.685, 0.805, 0.875, 0.935, 1.265, 1.26, 1.06, 0.935, 0.893, 0.867]),
  ];
  const sharp = [0, 0.9, 0.75, 0.2, 0.7, 0.35, 0.4, 0.1, 0];
  const A: ArchSpec = { zf: -S.a, zr: S.b, rf: 0.415, rr: 0.425, yf: 0.355, yr: 0.365, xIn: 0.6 };
  const s = skin(lines, sharp, 7), low = skin(lines, sharp, 3), P = new PanelMap(), T = new Trim();
  P.fill("glass", "top", [[-0.52, -0.74], [-0.52, 0.74], [0.16, 0.57], [0.16, -0.57]], 0.07, 1, false).fill("glass", "top", [[0.86, -0.5], [0.86, 0.5], [1.5, 0.44], [1.5, -0.44]], 0.06, 1, false);
  P.fill("glass", "side", [[-0.3, 0.87], [0.2, 1.165], [0.62, 1.165], [0.62, 0.9]], 0.03).fill("glass", "side", [[0.69, 0.91], [0.69, 1.15], [1.05, 1.04], [1.12, 0.95]], 0.03);
  P.line("side", [[-0.5, 0.79], [-0.44, 0.24], [0.62, 0.24], [0.72, 0.5], [0.66, 0.88]], 0.006).line("top", [[-0.58, 0], [-0.6, 0.7], [-1.95, 0.52], [-2.08, 0.24], [-2.1, 0]], 0.006).line("top", [[1.58, 0], [1.58, 0.6], [2.26, 0.54]], 0.006).line("side", [[-1.88, 0.12], [-1.85, 0.6]], 0.006).line("side", [[1.92, 0.15], [1.95, 0.84]], 0.006);
  P.fill("black", "front", [[0, 0.15], [0.5, 0.16], [0.42, 0.44], [0.12, 0.49], [0, 0.49]], 0.05).fill("black", "front", [[0.58, 0.16], [0.8, 0.2], [0.76, 0.38], [0.6, 0.33]], 0.04).bars("gap", "front", [0, 0.18], [0.44, 0.44], 7, 0.006, 0);
  P.fill("black", "side", [[-2.32, 0.44], [-1.95, 0.56], [-1.93, 0.63], [-2.3, 0.55]], 0.02).fill("lamp", "side", [[-2.3, 0.5], [-1.98, 0.6], [-1.98, 0.62], [-2.3, 0.53]], 0.006).fill("black", "front", [[0.44, 0.45], [0.75, 0.47], [0.75, 0.56], [0.5, 0.54]], 0.02).fill("lamp", "front", [[0.48, 0.505], [0.74, 0.52], [0.74, 0.54], [0.5, 0.525]], 0.004).fill("lamp", "front", [[0.6, 0.465], [0.72, 0.475], [0.72, 0.5], [0.6, 0.492]], 0.004);
  P.fill("black", "top", [[-1.32, 0.1], [-1.32, 0.44], [-0.98, 0.4], [-0.98, 0.1]], 0.04).bars("gap", "top", [-1.3, 0.12], [-1.0, 0.4], 5, 0.02, 0).fill("black", "top", [[-1.62, 0.74], [-1.62, 0.84], [-1.1, 0.86], [-1.1, 0.76]], 0.01).bars("gap", "top", [-1.6, 0.75], [-1.12, 0.85], 3, 0.012, 0);
  P.fill("black", "side", [[-0.92, 0.3], [-0.92, 0.62], [-0.72, 0.6], [-0.6, 0.36]], 0.03).fill("black", "side", [[0.72, 0.52], [0.86, 0.76], [0.94, 0.76], [0.86, 0.46]], 0.02).fill("black", "side", [[-0.9, 0.11], [0.84, 0.11], [0.84, 0.2], [-0.9, 0.2]], 0.01);
  P.fill("lamp", "rear", [[0.34, 0.7], [0.86, 0.72], [0.86, 0.755], [0.34, 0.735]], 0.01).fill("lamp", "rear", [[0.62, 0.62], [0.86, 0.63], [0.86, 0.65], [0.62, 0.64]], 0.004).fill("black", "rear", [[0, 0.15], [0.84, 0.2], [0.82, 0.42], [0, 0.42]], 0.03).fill("black", "rear", [[0, 0.52], [0.56, 0.53], [0.54, 0.62], [0, 0.62]], 0.02);
  arches(T, s, A, M.a, 0.014);
  T.add(slab([[-2.5, 0], [-2.47, 0.55], [-2.32, 0.92], [-1.92, 1.0], [-1.92, -1.0], [-2.32, -0.92], [-2.47, -0.55]], 0.016, 0.062), M.carbon, 1);
  T.both((q) => plate([[-2.38, 0.07], [-1.96, 0.07], [-1.94, 0.24], [-2.2, 0.2]], 0.01, q * 0.985), M.carbon, 1);
  T.both((q) => wing(foil(0.09, 0.05), (q > 0 ? [0.86, 1.0] : [-1.0, -0.86]).map((x) => ({ x, y: 0.42, z: -2.26, c: 0.22, a: 0.42 }))), M.carbon, 1, false);
  T.both((q) => box(0.05, 0.03, 1.7, q * 0.97, 0.08, 0), M.carbon);
  rearWing(T, 0.93, 1.2, 2.06, 0.34, 0.2, 1.72, 0.34, 0.9, true);
  diffuser(T, 1.9, 2.46, 0.78, 6);
  for (const dx of [0, 0.1]) T.both((q) => tube([[q * 0.8, 0.16, 0.62 + dx], [q * 0.955, 0.155, 0.67 + dx], [q * 0.985, 0.155, 0.69 + dx]], 0.03, 6, 10), M.titan, 0, false);
  mirrors(T, 0.86, 0.87, -0.2); cockpit(T, 0.88, 0.36, 0.7, 1.25);
  T.add(box(0.012, 0.08, 0.1, 0.1, 1.3, 0.7, 0.3), M.black, 0, false).add(box(0.36, 0.05, 0.34, 0, 1.275, 0.42), M.b, 0, false).add(box(0.32, 0.03, 0.01, 0, 1.28, 0.248), M.black, 0, false).add(box(0.62, 0.012, 0.03, 0, topY(s, -0.5, 0.1) + 0.02, -0.47, 0, 0.08), M.black, 0, false);
  return finish(S, s, low, T, P, A, { door: [0.12, 0.54, 0.62], roof: [0.5, 0.0001], hood: [-1.74, 0.62], side: [1.68, 0.64, 0.5], tail: [-0.05, 0.155, 0.6] }, { spokes: 10, band: 0xd35faa, rim: 0.7, rimHex: 0x24262b, caliper: 0x75e8f1 }, [-0.33, 1.03, 0.42], [0, 0.95, -0.55], [[0.64, 0.74, 2.38]], [[0.64, 0.53, -2.32]], [[0.99, 0.155, 0.74], [-0.99, 0.155, 0.74]]);
}

function proto(): CarShape {
  const S = CARS.proto!, zs = [-2.5, -2.43, -2.15, -1.62, -1.1, -0.6, 0.2, 0.9, 1.52, 2.1, 2.42, 2.5];
  // The hull: tall wings over the wheels, a deep valley between them and the canopy.
  const lines: StyleLine[] = [
    Z(zs, flat(zs, 0), flat(zs, 0.07)),
    Z(zs, [0.74, 0.86, 0.93, 0.96, 0.96, 0.96, 0.96, 0.96, 0.96, 0.94, 0.9, 0.88], flat(zs, 0.065)),
    Z(zs, [0.78, 0.92, 0.98, 1.0, 0.985, 0.98, 0.98, 0.985, 1.0, 0.99, 0.96, 0.94], [0.1, 0.1, 0.1, 0.11, 0.11, 0.11, 0.11, 0.11, 0.12, 0.16, 0.22, 0.24]),
    Z(zs, [0.78, 0.92, 0.985, 1.005, 0.985, 0.975, 0.975, 0.985, 1.005, 0.995, 0.965, 0.945], [0.2, 0.23, 0.32, 0.42, 0.38, 0.33, 0.34, 0.4, 0.48, 0.5, 0.48, 0.46]),
    Z(zs, [0.77, 0.91, 0.97, 0.985, 0.97, 0.955, 0.955, 0.97, 0.985, 0.975, 0.95, 0.93], [0.27, 0.33, 0.51, 0.69, 0.58, 0.5, 0.52, 0.64, 0.74, 0.71, 0.64, 0.61]),
    Z(zs, [0.66, 0.8, 0.84, 0.85, 0.84, 0.82, 0.8, 0.82, 0.85, 0.84, 0.82, 0.81], [0.31, 0.385, 0.6, 0.81, 0.68, 0.565, 0.59, 0.74, 0.845, 0.8, 0.71, 0.67]),
    Z(zs, [0.5, 0.6, 0.62, 0.63, 0.63, 0.62, 0.6, 0.6, 0.62, 0.62, 0.62, 0.62], [0.32, 0.38, 0.54, 0.72, 0.62, 0.54, 0.57, 0.69, 0.785, 0.75, 0.68, 0.645]),
    Z(zs, [0.28, 0.36, 0.42, 0.44, 0.45, 0.45, 0.42, 0.42, 0.42, 0.42, 0.42, 0.42], [0.325, 0.37, 0.44, 0.51, 0.54, 0.55, 0.58, 0.62, 0.64, 0.65, 0.63, 0.61]),
    Z(zs, flat(zs, 0), [0.33, 0.38, 0.455, 0.545, 0.6, 0.64, 0.68, 0.7, 0.7, 0.68, 0.64, 0.62]),
  ];
  const sharp = [0, 0.9, 0.8, 0.2, 0.55, 0.1, 0.25, 0.1, 0];
  const A: ArchSpec = { zf: -S.a, zr: S.b, rf: 0.385, rr: 0.395, yf: 0.355, yr: 0.36, xIn: 0.6 };
  const s = skin(lines, sharp, 7), low = skin(lines, sharp, 3), P = new PanelMap(), T = new Trim();
  // Canopy: a teardrop that runs back into the engine cover.
  const cz = [-1.02, -0.9, -0.45, 0.05, 0.5, 1.1, 1.8, 2.36];
  const can: StyleLine[] = [
    Z(cz, flat(cz, 0), flat(cz, 0.45)),
    Z(cz, [0.12, 0.3, 0.5, 0.55, 0.53, 0.44, 0.26, 0.1], [0.5, 0.5, 0.5, 0.5, 0.5, 0.55, 0.6, 0.6]),
    Z(cz, [0.11, 0.29, 0.49, 0.535, 0.515, 0.41, 0.22, 0.08], [0.58, 0.61, 0.72, 0.77, 0.8, 0.8, 0.74, 0.68]),
    Z(cz, [0.08, 0.22, 0.4, 0.42, 0.4, 0.3, 0.14, 0.05], [0.6, 0.655, 0.89, 1.0, 1.0, 0.93, 0.8, 0.7]),
    Z(cz, flat(cz, 0), [0.605, 0.67, 0.935, 1.065, 1.06, 0.98, 0.83, 0.71]),
  ];
  const cs = skin(can, [0, 0, 0.1, 0, 0], 8), csl = skin(can, [0, 0, 0.1, 0, 0], 3);
  const cg = skinMesh(cs, 40, { cap0: 0, cap1: 0 }), cgl = skinMesh(csl, 18, { cap0: 0, cap1: 0 });
  P.fill("glass", "top", [[-0.86, -0.2], [-0.86, 0.2], [-0.5, 0.47], [-0.02, 0.4], [-0.02, -0.4], [-0.5, -0.47]], 0.05, 1, false).fill("glass", "side", [[-0.72, 0.7], [-0.1, 0.96], [0.38, 0.96], [0.42, 0.79], [-0.5, 0.735]], 0.04);
  P.line("side", [[-0.5, 0.5], [-0.42, 0.98]], 0.005).line("side", [[0.44, 0.5], [0.42, 0.99]], 0.005).line("top", [[-0.98, 0.95], [-0.98, 0.55]], 0.007).line("top", [[0.72, 0.4], [0.72, 0.96]], 0.007).line("top", [[-2.05, 0.4], [-0.95, 0.42]], 0.006).line("side", [[-0.98, 0.1], [-0.98, 0.6]], 0.007).line("side", [[0.72, 0.1], [0.72, 0.66]], 0.007).line("side", [[2.0, 0.2], [2.02, 0.75]], 0.006);
  P.bars("black", "top", [-1.85, 0.72], [-1.35, 0.92], 5, 0.018).bars("black", "top", [1.28, 0.72], [1.8, 0.94], 5, 0.018);
  P.fill("lamp", "top", [[-2.36, 0.68], [-2.12, 0.7], [-2.12, 0.725], [-2.36, 0.705]], 0.004).fill("lamp", "top", [[-2.34, 0.76], [-2.08, 0.78], [-2.08, 0.805], [-2.34, 0.785]], 0.004).fill("black", "side", [[-0.9, 0.14], [-0.9, 0.42], [-0.66, 0.4], [-0.5, 0.14]], 0.03).fill("black", "side", [[0.2, 0.3], [0.5, 0.52], [0.66, 0.52], [0.66, 0.26]], 0.04).fill("black", "side", [[-1.0, 0.08], [1.0, 0.08], [1.0, 0.13], [-1.0, 0.13]], 0);
  P.fill("black", "front", [[0, 0.11], [0.4, 0.11], [0.38, 0.24], [0, 0.26]], 0.03).fill("lamp", "front", [[0.6, 0.22], [0.74, 0.23], [0.74, 0.255], [0.6, 0.245]], 0.004);
  P.fill("black", "rear", [[0, 0.2], [0.9, 0.22], [0.88, 0.5], [0, 0.48]], 0.03).fill("lamp", "rear", [[0.62, 0.52], [0.9, 0.52], [0.9, 0.545], [0.62, 0.545]], 0.004).fill("lamp", "rear", [[0.86, 0.3], [0.885, 0.3], [0.9, 0.52], [0.87, 0.52]], 0.004);
  arches(T, s, A, M.a, 0.004);
  T.add(slab([[-2.62, 0], [-2.6, 0.6], [-2.45, 0.93], [-2.05, 1.0], [-2.05, -1.0], [-2.45, -0.93], [-2.6, -0.6]], 0.014, 0.05), M.carbon, 1);
  T.both((q) => plate([[-2.5, 0.06], [-2.06, 0.06], [-2.06, 0.22], [-2.3, 0.18]], 0.01, q * 0.985), M.carbon, 1);
  // Shark fin, snorkel, wing, diffuser.
  T.add(plate([[0.55, 1.05], [1.35, 0.86], [2.42, 0.64], [2.46, 0.93], [1.5, 1.05]], 0.016, 0), M.b, 0);
  T.add(box(0.2, 0.09, 0.4, 0, 1.09, 0.34), M.b).add(box(0.17, 0.065, 0.01, 0, 1.09, 0.137), M.black, 0, false);
  rearWing(T, 0.96, 0.98, 2.2, 0.32, 0.22, 1.98, 0.42, 0.68, true);
  diffuser(T, 1.95, 2.56, 0.82, 7);
  T.both((q) => box(0.012, 0.012, 0.5, q * 0.9, 0.9, 2.35), M.tail, 2, false);
  mirrors(T, 0.6, 0.86, -0.62, 0.16);
  T.add(box(0.1, 0.05, 0.03, 0, 0.3, 2.53), M.rain);
  const out = finish(S, s, low, T, P, A, { door: [1.02, 0.36, 0.0001], roof: [1.52, 0.0001], hood: [-1.62, 0.62], side: [0.02, 0.33, 0.66], tail: [1.98, 0.9, 0.0001] }, { spokes: 6, twin: true, band: 0x9082f7, rim: 0.68, rimHex: 0x15161a, caliper: 0xfcf551 }, [-0.18, 0.9, -0.05], [0, 0.98, -0.7], [[0.76, 0.53, 2.53]], [[0.72, 0.42, -2.33]], [[0.98, 0.3, 0.9]]);
  out.decals.door = [1.98, 0.88, 0.0001]; out.decals.tail = [1.05, 0.36, 0.44]; out.decals.door = [0.28, 0.42, 0.0001]; out.decals.door = [-0.3, 0.3, 0.42]; out.decals.side = [0.98, 0.34, 0.42];
  out.body = mergeGeometries([out.body, cg])!; out.bodyLow = mergeGeometries([out.bodyLow, cgl])!;
  return out;
}

/** Open-wheel cars share a kit: tub, pods, floor, wings, arms, halo. */
function openWheel(volt: boolean): CarShape {
  const S = CARS[volt ? "volt" : "formula"]!, P = new PanelMap(), T = new Trim(), zf = -S.a, zr = S.b;
  const nose = volt ? -2.52 : -2.62;
  const tz = [nose, nose + 0.12, -1.9, -1.2, -0.75, -0.3, 0.12, 0.5, 1.0, 1.6, 2.05];
  const hw = volt ? [0.05, 0.12, 0.2, 0.29, 0.34, 0.37, 0.37, 0.33, 0.27, 0.17, 0.1] : [0.08, 0.11, 0.155, 0.23, 0.3, 0.35, 0.36, 0.3, 0.23, 0.14, 0.08];
  const lo = volt ? [0.2, 0.17, 0.15, 0.13, 0.1, 0.08, 0.08, 0.08, 0.1, 0.15, 0.2] : [0.17, 0.16, 0.17, 0.16, 0.12, 0.08, 0.08, 0.08, 0.1, 0.16, 0.22];
  const top = volt ? [0.27, 0.32, 0.42, 0.54, 0.61, 0.63, 0.66, 0.86, 0.84, 0.66, 0.5] : [0.24, 0.27, 0.4, 0.545, 0.61, 0.63, 0.65, 0.9, 0.86, 0.62, 0.44];
  const mid = lo.map((l, i) => l + (Math.min(top[i]!, 0.66) - l) * 0.5);
  const cover = top.map((t, i) => (tz[i]! >= 0.4 ? 0.36 : 0.62));
  const body: StyleLine[] = [
    Z(tz, flat(tz, 0), lo), Z(tz, hw.map((w) => w * 0.8), lo), Z(tz, hw, mid.map((m, i) => m - (m - lo[i]!) * 0.35)), Z(tz, hw.map((w) => w * 1.0), mid.map((m, i) => m + (Math.min(top[i]!, 0.64) - m) * 0.5)),
    Z(tz, hw.map((w, i) => w * cover[i]! * 1.35), top.map((t, i) => (tz[i]! >= 0.4 ? Math.min(t, 0.66) + (t - Math.min(t, 0.66)) * 0.45 : t - 0.025))), Z(tz, hw.map((w, i) => w * cover[i]! * 0.62), top.map((t, i) => t - (tz[i]! >= 0.4 ? 0.03 : 0.004))), Z(tz, flat(tz, 0), top),
  ];
  const sh = volt ? [0, 0.6, 0.35, 0.65, 0.4, 0.2, 0] : [0, 0.5, 0.1, 0.35, 0.2, 0.05, 0];
  const s = skin(body, sh, 6), low = skin(body, sh, 3);
  const bodies = [skinMesh(s, 90, { cap0: 0.03, cap1: 0.02 })], lows = [skinMesh(low, 30)];
  // Sidepods: undercut, swept down towards the back.
  const pz = volt ? [-0.62, -0.5, -0.1, 0.5, 1.1, 1.62] : [-0.5, -0.4, 0.0, 0.6, 1.2, 1.7];
  const pIn = volt ? [0.33, 0.32, 0.3, 0.28, 0.24, 0.16] : [0.3, 0.28, 0.26, 0.22, 0.18, 0.12];
  const pOut = volt ? [0.66, 0.74, 0.78, 0.74, 0.55, 0.3] : [0.68, 0.735, 0.76, 0.7, 0.46, 0.22];
  const pTop = volt ? [0.46, 0.5, 0.53, 0.5, 0.42, 0.34] : [0.55, 0.575, 0.58, 0.52, 0.4, 0.3], pBot = volt ? [0.2, 0.14, 0.1, 0.1, 0.12, 0.16] : [0.34, 0.26, 0.16, 0.12, 0.12, 0.16];
  for (const side of [1, -1]) {
    // Built as a half skin whose "centre" is the mid of the pod.
    const cx = pIn.map((a, i) => (a + pOut[i]!) / 2), hx = pIn.map((a, i) => (pOut[i]! - a) / 2);
    const pod: StyleLine[] = [Z(pz, flat(pz, 0), pBot), Z(pz, hx.map((h) => h * 0.7), pBot), Z(pz, hx.map((h) => h * 0.93), pBot.map((b, i) => b + (pTop[i]! - b) * 0.3)), Z(pz, hx, pBot.map((b, i) => b + (pTop[i]! - b) * 0.72)), Z(pz, hx.map((h) => h * 0.72), pTop.map((t) => t - 0.012)), Z(pz, flat(pz, 0), pTop)];
    for (const [list, sub, nz] of [[bodies, 5, 34], [lows, 2, 12]] as const) {
      const g = skinMesh(skin(pod, [0, 0.5, 0.1, 0.2, 0.3, 0], sub), nz, { cap0: 0.0, cap1: 0.01 }), p = g.attributes.position!;
      for (let i = 0; i < p.count; i++) { const z = p.getZ(i); let k = 0; while (k < pz.length - 2 && z > pz[k + 1]!) k++; const t = Math.min(1, Math.max(0, (z - pz[k]!) / (pz[k + 1]! - pz[k]!))), e = t * t * (3 - 2 * t); p.setX(i, side * (p.getX(i) + cx[k]! + (cx[k + 1]! - cx[k]!) * e)); }
      if (side < 0) { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } }
      g.computeVertexNormals(); list.push(g);
    }
    // Radiator mouth.
    const iw = (pOut[0]! - pIn[0]!) * 0.8, ih = (pTop[0]! - pBot[0]!) * 0.66;
    T.add(box(iw, ih, 0.012, side * cx[0]!, (pTop[0]! + pBot[0]!) / 2 + 0.01, pz[0]! - 0.006), M.black);
    T.add(strut([side * (cx[0]! - iw / 2), pBot[0]! + 0.02, pz[0]! - 0.012], [side * (cx[0]! + iw / 2), pBot[0]! + 0.05, pz[0]! - 0.012], 0.02, 0.012), M.carbon, 0, false);
  }
  // Cockpit opening, headrest, airbox.
  const open: Pt[] = [[-0.62, 0.12], [-0.52, 0.2], [-0.1, 0.235], [0.2, 0.2], [0.3, 0.1]];
  P.fill("black", "top", [...open, ...open.map(([a, b]): Pt => [a, -b]).reverse()], 0.03, 1, false);
  P.line("top", [[-1.18, 0.2], [-1.18, -0.2]], 0.006).line("side", [[-1.18, 0.1], [-1.18, 0.6]], 0.006).line("top", [[0.62, 0.34], [0.62, 0.74]], 0.006).line("side", [[0.62, 0.55], [1.5, 0.42]], 0.005).bars("black", "top", [0.7, 0.42], [1.2, 0.62], 6, 0.02);
  T.add(new THREE.SphereGeometry(0.001), M.black);
  T.add(box(0.2, 0.13, 0.02, 0, volt ? 0.79 : 0.815, 0.4, 0.1), M.black).add(tube([[-0.12, volt ? 0.73 : 0.74, 0.385], [-0.11, volt ? 0.85 : 0.885, 0.4], [0, volt ? 0.885 : 0.925, 0.41], [0.11, volt ? 0.85 : 0.885, 0.4], [0.12, volt ? 0.73 : 0.74, 0.385]], 0.022, 24, 8), M.c);
  // Halo.
  T.add(tube([[0.3, 0.66, 0.36], [0.33, 0.82, 0.12], [0.25, 0.885, -0.28], [0.0, 0.88, -0.52], [-0.25, 0.885, -0.28], [-0.33, 0.82, 0.12], [-0.3, 0.66, 0.36]], 0.03, 44, 10), M.carbon).add(strut([0, 0.875, -0.52], [0, 0.59, -0.74], 0.07, 0.035), M.carbon);
  // Driver and wheel.
  // Floor and plank.
  const fl: Pt[] = volt ? [[-0.95, 0.2], [-0.72, 0.66], [-0.4, 0.8], [0.7, 0.84], [1.02, 0.62], [2.0, 0.46]] : [[-0.86, 0.24], [-0.7, 0.7], [-0.3, 0.78], [0.85, 0.79], [1.05, 0.62], [2.02, 0.48]];
  T.add(slab([...fl, ...fl.map(([a, b]): Pt => [a, -b]).reverse()], 0.02, 0.05), M.carbon);
  T.both((q) => plate([[-0.7, 0.06], [0.8, 0.06], [0.82, 0.1], [-0.4, 0.13], [-0.68, 0.17]], 0.008, q * 0.76), M.carbon, 0, false);
  for (let i = 0; i < 3; i++) T.both((q) => plate([[-0.95 + i * 0.03, 0.07], [-0.55, 0.07], [-0.52, 0.2], [-0.78, 0.26 - i * 0.03]], 0.006, q * (0.4 + i * 0.13)), M.carbon, 0, false);
  // Front wing: stacked elements that droop to the endplates.
  const nEl = volt ? 2 : 4, fy = 0.115, fzz = nose - (volt ? -0.02 : 0.02), half = volt ? 0.8 : 0.93;
  for (let e = 0; e < nEl; e++) {
    const st = [-1, -0.75, -0.45, -0.16, 0, 0.16, 0.45, 0.75, 1].map((u) => {
      const a = Math.abs(u), inner = e === 0 ? 0 : Math.max(0, 1 - a / 0.3);
      return { x: u * half, y: fy + e * 0.042 * (0.55 + a * 0.55) + (e === 0 ? 0.02 * (1 - a) : 0) + inner * -0.03, z: fzz + e * 0.105 + a * a * 0.16, c: (e === 0 ? 0.26 : 0.13) * (1 - 0.16 * a) * (e > 0 ? 1 - inner * 0.6 : 1), a: 0.05 + e * 0.17 * (0.5 + a * 0.6) };
    });
    T.add(wing(foil(0.09, 0.06, 6), st), e === nEl - 1 ? M.b : e === 1 ? M.c : M.carbon, 1);
  }
  T.both((q) => plate([[fzz + 0.08, 0.06], [fzz + 0.66, 0.06], [fzz + 0.68, 0.25], [fzz + 0.4, 0.27], [fzz + 0.1, 0.16]], 0.012, q * half), M.b, 1);
  // Rear wing.
  const ry = volt ? 0.78 : 0.84, rz = volt ? 1.92 : 1.98, rh = volt ? 0.62 : 0.48, rw = volt ? 0.62 : 0.5; void rh;
  const span = volt ? 0.66 : 0.5;
  T.add(wing(foil(0.1, 0.1), [-1, -0.5, 0, 0.5, 1].map((u) => ({ x: u * span, y: ry - Math.abs(u) ** 2 * 0.03, z: rz, c: 0.32, a: 0.16 }))), M.a, 2);
  T.add(wing(foil(0.09, 0.09), [-1, -0.5, 0, 0.5, 1].map((u) => ({ x: u * span, y: ry + 0.085, z: rz + 0.29, c: 0.2, a: 0.52 }))), M.c, 4);
  T.both((q) => plate(volt ? [[rz - 0.12, 0.42], [rz + 0.34, 0.42], [rz + 0.56, 0.7], [rz + 0.56, 0.96], [rz + 0.1, 0.98], [rz - 0.14, 0.78]] : [[rz - 0.06, 0.3], [rz + 0.34, 0.3], [rz + 0.4, 0.56], [rz + 0.56, 0.66], [rz + 0.56, 0.98], [rz + 0.02, 0.98], [rz - 0.06, 0.7]], 0.014, q * rw * (volt ? 1.06 : 1)), M.a, 2);
  T.add(wing(foil(0.1, 0.1, 6), [-1, 0, 1].map((u) => ({ x: u * span, y: 0.42, z: rz - 0.02, c: 0.2, a: 0.3 }))), M.carbon, 2, false);
  T.add(plate([[1.7, 0.4], [1.95, 0.36], [rz + 0.2, ry - 0.02], [rz + 0.04, ry - 0.02]], 0.018, 0), M.carbon, 2);
  if (volt) T.add(plate([[0.62, 0.84], [1.95, 0.52], [1.98, 0.78], [1.5, 0.88]], 0.014, 0), M.b); else T.add(plate([[0.75, 0.88], [1.7, 0.56], [1.76, 0.68], [1.3, 0.84]], 0.012, 0), M.c);
  diffuser(T, 1.55, 2.12, 0.5, 5);
  T.add(box(0.07, 0.11, 0.03, 0, 0.36, 2.14), M.rain).both((q) => box(0.012, 0.2, 0.02, q * (volt ? 0.665 : 0.507), 0.84, rz + 0.565), M.rain, 2, false);
  // Suspension.
  const arm = (z: number, tw: number, inX: number, yHub: number) => T.both((q) => {
    const h: [number, number, number] = [q * (tw - 0.12), 0, z]; const mk = (y: number, y2: number, dz: number) => strut([q * inX, y, z + dz], [h[0], y2, z + dz * 0.1], 0.055, 0.016);
    return mergeGeometries([mk(yHub + 0.16, yHub + 0.12, -0.26), mk(yHub + 0.16, yHub + 0.12, 0.26), mk(yHub - 0.15, yHub - 0.13, -0.3), mk(yHub - 0.13, yHub - 0.13, 0.3), strut([q * inX, yHub + 0.2, z + 0.02], [h[0], yHub - 0.1, z], 0.03, 0.018), strut([q * inX, yHub + 0.02, z - 0.16], [h[0], yHub, z - 0.13], 0.04, 0.014)])!;
  }, M.carbon);
  arm(zf, S.tf, 0.15, S.rf); arm(zr, S.tr, 0.14, S.rr);
  // Brake ducts; Volt has wheel fairings.
  T.both((q) => box(0.1, 0.24, 0.2, q * (S.tf - 0.2), S.rf, zf), M.carbon).both((q) => box(0.1, 0.24, 0.2, q * (S.tr - 0.22), S.rr, zr), M.carbon);
  if (volt) T.both((q) => plate([[zf - 0.3, S.rf + 0.3], [zf + 0.1, S.rf + 0.42], [zf + 0.42, S.rf + 0.24], [zf + 0.36, S.rf + 0.2], [zf + 0.08, S.rf + 0.385], [zf - 0.26, S.rf + 0.27]], 0.24, q * S.tf), M.b, 0);
  else T.both((q) => plate([[zf - 0.2, S.rf + 0.39], [zf + 0.05, S.rf + 0.4], [zf + 0.28, S.rf + 0.31], [zf + 0.26, S.rf + 0.29], [zf + 0.04, S.rf + 0.38]], 0.012, q * (S.tf - 0.13)), M.carbon, 0, false);
  // Mirrors, antenna, camera pod.
  T.both((q) => { const g = new THREE.SphereGeometry(1, 12, 8); g.scale(0.085, 0.036, 0.05); g.translate(q * 0.56, 0.69, -0.42); return g; }, M.b, 3).both((q) => strut([q * 0.34, 0.6, -0.36], [q * 0.5, 0.685, -0.4], 0.03, 0.01), M.carbon, 3, false);
  T.add(box(0.05, 0.03, 0.1, 0, volt ? 0.92 : 0.96, 0.45), M.c, 0, false).add(box(0.16, 0.022, 0.05, 0, volt ? 0.925 : 0.965, 0.42), M.black, 0, false);
  if (!volt) T.add(tube([[0, 0.36, 1.95], [0, 0.37, 2.16]], 0.05, 4, 14), M.titan);
  if (volt) { T.both((q) => box(0.12, 0.012, 0.015, q * 0.13, 0.31, nose + 0.1, 0, q * -0.35), M.head, 0); P.fill("lamp", "side", [[-0.4, 0.44], [0.4, 0.47], [0.4, 0.485], [-0.4, 0.455]], 0); }
  const st = { spokes: volt ? 8 : 12, cover: true, band: volt ? 0x5cc2b0 : 0xe23a2e, rim: volt ? 0.62 : 0.64, rimHex: volt ? 0x2b2e35 : 0x17181c, caliper: volt ? 0x75e8f1 : 0xd35faa };
  const body0 = mergeGeometries(bodies)!, low0 = mergeGeometries(lows)!;
  return {
    spec: S, body: body0, bodyLow: low0, trim: T.build(), trimLow: T.build(true), panel: P.texture(), arch: null,
    decals: { door: [volt ? 0.12 : 0.2, volt ? 0.33 : 0.38, volt ? 0.4 : 0.4], roof: [0.9, 0.0001], hood: [-1.62, 0.26], side: [0.95, volt ? 0.7 : 0.72, 0.5], tail: [-1.0, 0.36, 0.42] },
    wheelF: wheel(S.rf, S.wf, st), wheelR: wheel(S.rr, S.wr, st), eye: new THREE.Vector3(0, 0.78, 0.02), hood: new THREE.Vector3(0, 1.02, 0.5),
    lamps: [new THREE.Vector3(0, 0.36, 2.16)], heads: [], exhaust: volt ? [] : [new THREE.Vector3(0, 0.37, 2.2)],
  };
}

function finish(S: CarSpec, s: Skin, low: Skin, T: Trim, P: PanelMap, A: ArchSpec, decals: DecalSpec, w: Parameters<typeof wheel>[2], eye: number[], hood: number[], lamps: number[][], heads: number[][], ex: number[][]): CarShape {
  const two = (a: number[][]) => a.flatMap(([x, y, z]) => (x! < 0.3 ? [new THREE.Vector3(x, y, z)] : [new THREE.Vector3(x, y, z), new THREE.Vector3(-x!, y, z)]));
  return {
    spec: S, body: skinMesh(s, 130), bodyLow: skinMesh(low, 34), trim: T.build(), trimLow: T.build(true), panel: P.texture(), arch: A, decals,
    wheelF: wheel(S.rf, S.wf, w), wheelR: wheel(S.rr, S.wr, w), eye: new THREE.Vector3(...eye), hood: new THREE.Vector3(...hood), lamps: two(lamps), heads: two(heads), exhaust: ex.map((e) => new THREE.Vector3(...e)),
  };
}

const cache = new Map<string, CarShape>();
export function carShape(id: string): CarShape {
  const key = id === "formula-oval" ? "formula" : id;
  let c = cache.get(key);
  if (!c) { c = key === "stock" ? stock() : key === "cup" ? cup() : key === "gt" ? gt() : key === "proto" ? proto() : openWheel(key === "volt"); cache.set(key, c); }
  return c;
}
/** Racing helmet and shoulders: used in open cockpits, the paddock and the driver editor. */
export function helmetGeometry(): { shell: THREE.BufferGeometry; visor: THREE.BufferGeometry } {
  const g = new THREE.SphereGeometry(0.15, 36, 26), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (z < 0 && y < 0.02) { const f = Math.min(1, (0.02 - y) / 0.1) * Math.min(1, -z / 0.1); z -= 0.045 * f; x *= 1 - 0.16 * f; }
    if (y < -0.1) { y = -0.1 - (y + 0.1) * 0.15; }
    p.setXYZ(i, x * 0.9, y * 1.04, z * 1.08);
  }
  g.computeVertexNormals();
  const v = new THREE.SphereGeometry(0.1535, 30, 8, Math.PI * 1.5 - 1.05, 2.1, 1.28, 0.52), q = v.attributes.position!;
  for (let i = 0; i < q.count; i++) q.setXYZ(i, q.getX(i) * 0.9, q.getY(i) * 1.04, q.getZ(i) * 1.08);
  v.computeVertexNormals();
  return { shell: g, visor: v };
}
