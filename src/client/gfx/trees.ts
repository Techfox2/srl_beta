/**
 * Trees. Near the camera each one has a trunk, limbs and clusters of leaves that stir in the wind; further off it is a
 * picture of the very same tree, drawn here from its own leaves. The leaves come from tools/scenery/leaves.py.
 */
import * as THREE from "three";
import { clamp, lerp, rng } from "../../sim/math.ts";
import { lean } from "../path.ts";
import { picture } from "./pictures.ts";
import { NOISE, std, type Stage } from "./shade.ts";

type V3 = [number, number, number];
/** One cluster of leaves: its middle, two half axes across the picture, where its shade points, how dark it is, how far it swings. */
interface Card { c: V3; a: V3; b: V3; n: V3; cell: number; tone: number; sway: number }
interface Limb { p: V3[]; r: number[] }
interface Model { cards: Card[]; limbs: Limb[]; bark: V3 }
/** Everything that grows, by number. Each is one metre high and as wide as it is high; the instance gives it its size. */
export const OAK = 0, LIME = 1, BIRCH = 2, PINE = 3, SPRUCE = 4, BUSH = 5, PALM = 6, POPLAR = 7;
const KINDS = 8, VARIANTS = 2;
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], len = (a: V3): number => Math.hypot(...a) || 1e-6, norm = (a: V3): V3 => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

function grow(kind: number, seed: number): Model {
  const r = rng(seed * 101 + kind * 7 + 3), out: Model = { cards: [], limbs: [], bark: [0.62, 0.55, 0.47] }, any = (): V3 => norm([r() - 0.5, r() - 0.5, r() - 0.5]);
  /** A cluster at c that looks along n, lit as part of a ball round `mid`. */
  const card = (c: V3, n: V3, size: number, mid: V3, cell: number, tone: number, sway: number): void => { let u = cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]); u = norm(u); const v = cross(u, n), q = r() * 6.28, a = add(mul(u, Math.cos(q)), v, Math.sin(q)), b = add(mul(v, Math.cos(q)), u, -Math.sin(q)); out.cards.push({ c, a: mul(a, size), b: mul(b, size), n: norm(add(add(c, mid, -1), [0, 0.12, 0])), cell, tone, sway }); };
  /** A ball of leaves on a branch: most of them near its skin, looking outwards. */
  const puff = (mid: V3, R: V3, n: number, size: number, cell: number, all: V3): void => { for (let i = 0; i < n; i++) { const d = any(), k = 0.45 + 0.55 * r() ** 0.5, c: V3 = [mid[0] + d[0] * R[0] * k, mid[1] + d[1] * R[1] * k, mid[2] + d[2] * R[2] * k], look = norm(add(add(d, any(), 0.7), [0, 0.35, 0])), under = clamp(0.5 + d[1] * 0.5, 0, 1); card(c, look, size * (0.82 + r() * 0.36), add(mul(mid, 0.55), all, 0.45), cell, (0.46 + 0.68 * k) * (0.58 + 0.50 * under) * (0.84 + r() * 0.36), 0.5 + c[1] * 0.5); } };
  const limb = (from: V3, to: V3, r0: number, r1: number, sag = 0.06): void => { const p: V3[] = [], w: number[] = [], bend: V3 = [(r() - 0.5) * sag, sag * 0.5, (r() - 0.5) * sag]; for (let i = 0; i <= 3; i++) { const f = i / 3; p.push(add([lerp(from[0], to[0], f), lerp(from[1], to[1], f), lerp(from[2], to[2], f)], bend, Math.sin(f * Math.PI))); w.push(lerp(r0, r1, f)); } out.limbs.push({ p, r: w }); };
  if (kind === OAK || kind === LIME || kind === BIRCH) {
    const slim = kind === BIRCH, cell = kind, n = slim ? 9 : kind === OAK ? 7 : 8, top = slim ? 0.93 : 0.86, all: V3 = [0, slim ? 0.60 : 0.58, 0]; if (slim) out.bark = [2.1, 2.05, 1.95];
    limb([0, -0.03, 0], [(r() - 0.5) * 0.05, 0.56, (r() - 0.5) * 0.05], slim ? 0.022 : 0.040, slim ? 0.012 : 0.020, 0.03); limb([0, 0.52, 0], [(r() - 0.5) * 0.06, top - 0.12, (r() - 0.5) * 0.06], slim ? 0.013 : 0.022, 0.006, 0.03);
    puff([0, top - 0.11, 0], [0.18, 0.14, 0.18], slim ? 13 : lean ? 19 : 22, slim ? 0.095 : 0.108, cell, all);
    for (let i = 0; i < n; i++) { const a = i * 2.39996 + r() * 0.7, f = (i + 0.5) / n, y = slim ? lerp(0.30, 0.80, f) : lerp(0.38, 0.72, f), R = (slim ? 0.24 : 0.31) * Math.sin(Math.PI * clamp((y - 0.12) / 0.92, 0, 1)) ** 0.7 * (0.85 + r() * 0.3), c: V3 = [Math.cos(a) * R, y + (r() - 0.5) * 0.05, Math.sin(a) * R]; limb([0, y - 0.13 - r() * 0.05, 0], c, slim ? 0.007 : 0.015, 0.004); puff(c, slim ? [0.15, 0.13, 0.15] : [0.20, 0.155, 0.20], slim ? 11 : lean ? 18 : 20, slim ? 0.092 : 0.107, cell, all); }
    if (!slim) puff([0, 0.55, 0], [0.24, 0.19, 0.24], 12, 0.13, cell, all);
  } else if (kind === POPLAR) { limb([0, -0.03, 0], [0, 0.9, 0], 0.024, 0.005, 0.01); for (let i = 0; i < 78; i++) { const f = (i + r()) / 78, y = lerp(0.09, 0.985, f), R = 0.27 * Math.sin(Math.PI * clamp(0.10 + f * 0.88, 0, 1)) ** 0.6, a = i * 2.39996; card([Math.cos(a) * R * 0.62, y, Math.sin(a) * R * 0.62], norm([Math.cos(a), 0.5, Math.sin(a)]), 0.088 * (1.1 - f * 0.45), [0, y - 0.06, 0], LIME, (0.62 + 0.38 * r()) * (0.75 + 0.25 * f), 0.4 + f * 0.6); } }
  else if (kind === PINE) {
    out.bark = [1.0, 0.70, 0.50]; const lean = (r() - 0.5) * 0.09; limb([0, -0.03, 0], [lean, 0.9, 0], 0.026, 0.008, 0.02); const all: V3 = [lean, 0.72, 0];
    for (let i = 0; i < 9; i++) { const f = i / 8, a = i * 2.39996 + r(), y = lerp(0.56, 0.93, f), R = 0.27 * (1 - f * 0.72) * (0.8 + r() * 0.4), c: V3 = [lean * y + Math.cos(a) * R, y, Math.sin(a) * R]; limb([lean * y, y - 0.05, 0], c, 0.009, 0.004); puff(c, [0.16, 0.07, 0.16], 9, 0.095, 3, all); }
  } else if (kind === SPRUCE) {
    limb([0, -0.03, 0], [0, 0.97, 0], 0.022, 0.003, 0.004); const tiers = lean ? 14 : 17;
    for (let k = 0; k < tiers; k++) { const f = k / (tiers - 1), y = lerp(0.10, 0.93, f ** 0.94), L = (0.50 * (1 - f) ** 0.86 + 0.045) * (0.78 + r() * 0.36), n = Math.round(lerp(lean ? 8 : 9, 4, f)), a0 = r() * 6.28; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.28 + (r() - 0.5) * 0.3, drop = lerp(-0.34, 0.30, f) + (r() - 0.5) * 0.12, d = norm([Math.cos(a), drop, Math.sin(a)]), side = norm(cross(d, [0, 1, 0])), roll = (r() - 0.5) * 0.7, w = add(mul(side, Math.cos(roll)), [0, 1, 0], Math.sin(roll) * 0.8), l = L * (0.88 + r() * 0.24), c = add([0, y, 0], d, l * 0.5); out.cards.push({ c, a: mul(w, l * 0.56), b: mul(d, l * 0.52), n: norm([Math.cos(a) * 0.8, 0.62, Math.sin(a) * 0.8]), cell: 4, tone: (0.62 + 0.52 * f) * (0.78 + r() * 0.44), sway: 0.25 + f * 0.6 }); /* A second, shorter one inside: that is where a spruce is black. */ if (!lean && i % 3 === 0) out.cards.push({ c: add([0, y - 0.012, 0], d, l * 0.27), a: mul(w, l * 0.34), b: mul(d, l * 0.30), n: norm([Math.cos(a) * 0.5, 0.3, Math.sin(a) * 0.5]), cell: 4, tone: 0.30 + 0.2 * f, sway: 0.2 }); } }
    for (const q of [0, 1.57]) out.cards.push({ c: [0, 0.93, 0], a: [Math.cos(q) * 0.06, 0, Math.sin(q) * 0.06], b: [0, 0.075, 0], n: [0, 1, 0], cell: 4, tone: 1, sway: 1 });
  } else if (kind === BUSH) { for (let k = 0; k < 4; k++) { const a = k * 1.7 + r(), c: V3 = [Math.cos(a) * 0.21, 0.30 + r() * 0.12, Math.sin(a) * 0.21]; puff(c, [0.25, 0.29, 0.25], 13, 0.175, 5, [0, 0.12, 0]); } puff([0, 0.56, 0], [0.22, 0.24, 0.22], 11, 0.175, 5, [0, 0.12, 0]); }
  else {
    out.bark = [0.95, 0.86, 0.72]; const lean = (r() - 0.5) * 0.16, head: V3 = [lean, 0.80, 0]; out.limbs.push({ p: [[0, -0.03, 0], [lean * 0.15, 0.27, 0], [lean * 0.5, 0.55, 0], head], r: [0.026, 0.017, 0.0145, 0.016] });
    for (let i = 0; i < 17; i++) { const a = i * 2.39996, up = lerp(0.95, -0.45, (i / 16) ** 1.2) + (r() - 0.5) * 0.15, L = 0.40 * (0.85 + r() * 0.3); let p: V3 = head, e = up; const side = norm([-Math.sin(a), 0, Math.cos(a)]); for (let q = 0; q < 3; q++) { const d = norm([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]), l = L * 0.36, c = add(p, d, l / 2); out.cards.push({ c, a: mul(side, L * 0.21), b: mul(d, l / 2), n: norm(add(cross(side, d), [0, 0.7, 0])), cell: 6 + (q + 1) / 10, tone: (up < 0 ? 0.62 : 0.95) * (0.88 + r() * 0.24), sway: 0.7 + q * 0.2 }); p = add(p, d, l * 0.97); e -= 0.42 + 0.16 * q; } }
  }
  return out;
}

/** Corner of a cluster's picture on the sheet: u and v from 0 to 1 inside its cell. A palm leaf is cut into three. */
function onSheet(cell: number, u: number, v: number): [number, number] { const k = Math.floor(cell), part = Math.round((cell - k) * 10); if (part) v = (part - 1 + v) / 3; const e = 0.006; return [(k % 4 + lerp(e, 1 - e, u)) / 4, 1 - (Math.floor(k / 4) + 1 - lerp(e, 1 - e, v)) / 2]; }
function mesh(m: Model): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], sway: number[] = [], idx: number[] = [];
  for (const L of m.limbs) {
    const N = 6, base = pos.length / 3; L.p.forEach((p, k) => { const d = norm(add(L.p[Math.min(k + 1, L.p.length - 1)]!, L.p[Math.max(0, k - 1)]!, -1)), u = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), v = cross(d, u); for (let i = 0; i <= N; i++) { const a = (i / N) * 6.28318, n = add(mul(u, Math.cos(a)), v, Math.sin(a)); pos.push(...add(p, n, L.r[k]!)); nor.push(...n); uv.push((3 + 0.02 + 0.96 * (i / N)) / 4, 0.01 + 0.23 * (k / (L.p.length - 1))); const t = 0.55 + 0.45 * Math.min(1, Math.abs(p[1]) * 2.5); col.push(m.bark[0] * t, m.bark[1] * t, m.bark[2] * t); sway.push(Math.max(0, p[1]) * 0.35); } });
    for (let k = 0; k + 1 < L.p.length; k++) for (let i = 0; i < N; i++) { const a = base + k * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
  }
  for (const c of m.cards) { const b = pos.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) { const p = add(add(c.c, c.a, u * 2 - 1), c.b, v * 2 - 1); pos.push(...p); nor.push(...norm(add(c.n, norm(add(p, [0, 0.45, 0], -1)), 0.35))); uv.push(...onSheet(c.cell, u, v)); col.push(c.tone, c.tone, c.tone); sway.push(c.sway * (0.8 + 0.4 * v)); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setAttribute("aS", new THREE.Float32BufferAttribute(sway, 1)); g.setIndex(idx); return g;
}

const PX = 256;
/** Draws every tree once from the side, leaf cluster by leaf cluster from back to front: the picture that stands for it in the distance. */
function portraits(models: Model[], sheet: CanvasImageSource): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = PX * 4; c.height = PX * 4; const x = c.getContext("2d")!, SH = 7, shades = Array.from({ length: SH }, (_, k) => { const q = document.createElement("canvas"); q.width = 1024; q.height = 512; const y = q.getContext("2d")!; y.drawImage(sheet, 0, 0, 1024, 512); y.globalCompositeOperation = "source-atop"; const t = (k + 0.5) / SH; y.fillStyle = `rgba(6,10,6,${(1 - t) * 0.92})`; y.fillRect(0, 0, 1024, 512); return q; });
  models.forEach((m, i) => {
    const X = (i % 4) * PX, Y = Math.floor(i / 4) * PX, at = (p: V3): [number, number] => [X + (p[0] * 0.97 + 0.5) * PX, Y + (1.0 - p[1] * 0.985) * PX]; x.save(); x.beginPath(); x.rect(X + 1, Y + 1, PX - 2, PX - 2); x.clip();
    const parts: { z: number; draw: () => void }[] = m.limbs.map((L) => ({ z: L.p[L.p.length - 1]![2] - 0.02, draw: () => { const k = m.bark; x.lineCap = "round"; for (let q = 0; q + 1 < L.p.length; q++) { /* Up in the crown it is shady. */ const d = L.p[q + 1]![1] > 0.34 ? 0.34 : 1; x.strokeStyle = `rgb(${Math.min(255, k[0] * 74 * d)},${Math.min(255, k[1] * 66 * d)},${Math.min(255, k[2] * 58 * d)})`; x.lineWidth = Math.max(1, (L.r[q]! + L.r[q + 1]!) * PX); x.beginPath(); x.moveTo(...at(L.p[q]!)); x.lineTo(...at(L.p[q + 1]!)); x.stroke(); } } }));
    for (const k of m.cards) parts.push({ z: k.c[2], draw: () => { const o = at(add(add(k.c, k.a, -1), k.b, 1)), u = at(add(add(k.c, k.a, 1), k.b, 1)), v = at(add(add(k.c, k.a, -1), k.b, -1)), cell = Math.floor(k.cell), part = Math.round((k.cell - cell) * 10), h = part ? 256 / 3 : 256, sy = Math.floor(cell / 4) * 256 + (part ? (3 - part) * h : 0), light = clamp(k.tone * (0.70 + 0.30 * k.c[1]) * (0.86 + 0.28 * Math.max(-0.4, k.n[2] * 0.4 + k.n[1] * 0.6)), 0, 1); x.setTransform((u[0] - o[0]) / 256, (u[1] - o[1]) / 256, (v[0] - o[0]) / h, (v[1] - o[1]) / h, o[0], o[1]); x.drawImage(shades[Math.min(SH - 1, Math.floor(light * SH))]!, (cell % 4) * 256, sy, 256, h, 0, 0, 256, h); x.setTransform(1, 0, 0, 1, 0, 0); } });
    // The inside of a crown is dark and closed. Without it the sky shows between the leaves, and pale branches with it.
    const kind = i % KINDS; if (kind !== PALM && kind !== SPRUCE) for (const k of m.cards) { const c = at([k.c[0] * 0.9, k.c[1] - 0.012, k.c[2]]), r = Math.hypot(...k.a) * PX * 0.4; x.fillStyle = "rgba(13,19,9,.9)"; x.beginPath(); x.arc(c[0], c[1], r, 0, 7); x.fill(); }
    parts.sort((a, b) => a.z - b.z); for (const p of parts) p.draw(); x.restore();
  }); return c;
}

/** The edge of a wood from far away, twice: trees with leaves below, conifers above. It joins up with itself, and the foot of it is closed. */
export function hedgerow(): HTMLCanvasElement {
  const W = 2048, H = 256, c = document.createElement("canvas"); c.width = W; c.height = H * 2; const x = c.getContext("2d")!, r = rng(31), sheet = picture("leaves"); if (!sheet) return c; if (!stock) { const models = Array.from({ length: KINDS * VARIANTS }, (_, i) => grow(i % KINDS, Math.floor(i / KINDS) + 1)); stock = { near: models.map(mesh), far: portraits(models, sheet) }; }
  for (const row of [0, 1]) { /* The upper half of the picture is what a texture calls 0.5 to 1. */ const Y = row ? 0 : H; x.save(); x.beginPath(); x.rect(0, Y, W, H); x.clip();
    for (let k = 0; k < 3; k++) { const n = row ? 70 : 34; for (let i = 0; i < n; i++) { const kind = row ? (r() < 0.8 ? SPRUCE : PINE) : [OAK, LIME, OAK, BIRCH][Math.floor(r() * 4)]!, cell = kind + KINDS * Math.floor(r() * VARIANTS), h = H * lerp(1.12, 0.62, k / 2.4) * (0.72 + r() * 0.3), w = h * (row ? 0.62 : 1.05), px = ((i + r()) / n) * W, dim = lerp(0.62, 1, k / 2) * (0.86 + r() * 0.28); x.filter = `brightness(${dim.toFixed(2)})`; for (const q of [px, px - W, px + W]) if (q > -w && q < W + w) x.drawImage(stock.far, (cell % 4) * PX, Math.floor(cell / 4) * PX, PX, PX, q - w / 2, Y + H - h * 0.96, w, h); } }
    x.filter = "none"; x.globalCompositeOperation = "destination-over"; const g = x.createLinearGradient(0, Y + H * 0.42, 0, Y + H * 0.6); g.addColorStop(0, "rgba(24,36,16,0)"); g.addColorStop(1, "rgba(24,36,16,1)"); x.fillStyle = g; x.fillRect(0, Y + H * 0.42, W, H * 0.58); x.restore(); }
  return c;
}

/** Places whose conifers are pines rather than spruces. */
const PINEY = new Set(["zandvoort", "daytona", "daytonaoval", "concord", "klettwitz", "loudon", "suzuka", "macau", "monza", "monza10", "imola", "monaco"]);
export const hasTrees = (): boolean => !!picture("leaves");
/** Which tree stands there: `n` is noise that changes slowly from place to place, so that like grows with like. */
export function species(q: { kind: number; w: number; h: number; tone: number; turn: number }, place: string, n: number): { kind: number; w: number; h: number } {
  const own = (q.tone * 97.3 + q.turn * 41.7) % 1, m = n * 0.72 + own * 0.28; if (q.kind === 3) return { kind: PALM, w: q.h * 0.95, h: q.h }; if (q.kind === 2) return { kind: BUSH, w: q.h * (0.95 + own * 0.5), h: q.h * 0.72 };
  if (place === "piste") return { kind: SPRUCE, w: q.h * (0.44 + own * 0.12), h: q.h * 1.25 }; if (place === "fjord") return own < 0.72 ? { kind: SPRUCE, w: q.h * (0.46 + own * 0.14), h: q.h * 1.12 } : { kind: BIRCH, w: q.h * 0.8, h: q.h }; if (place === "isles") return own < 0.6 ? { kind: PINE, w: q.h * 0.95, h: q.h * 0.92 } : own < 0.85 ? { kind: BIRCH, w: q.h * 0.88, h: q.h * 0.9 } : { kind: SPRUCE, w: q.h * 0.55, h: q.h * 0.95 };
  if (q.kind === 1) return PINEY.has(place) ? (own < 0.88 ? { kind: PINE, w: q.h * 0.95, h: q.h * 1.12 } : { kind: SPRUCE, w: q.h * 0.62, h: q.h }) : m > 0.70 ? { kind: PINE, w: q.h * 0.95, h: q.h * 1.12 } : { kind: SPRUCE, w: q.h * (0.52 + own * 0.14), h: q.h * 1.08 };
  if (own > 0.965) return { kind: POPLAR, w: q.h * 0.62, h: q.h * 1.7 }; return m < 0.40 ? { kind: OAK, w: q.w * 1.22, h: q.h * 1.15 } : m < 0.62 ? { kind: LIME, w: q.w * 1.02, h: q.h * 1.25 } : { kind: BIRCH, w: q.h * 0.88, h: q.h * 1.2 };
}

export interface Planted { x: number; y: number; z: number; /** Width of the crown and height, m. */ w: number; h: number; kind: number; turn: number; /** Brightness, and a push towards yellow. */ tone: number; dry?: number; /** Metres to the road, for its shadow. */ road?: number }
export interface Grove { update(cam: THREE.Vector3): void }
let stock: { near: THREE.BufferGeometry[]; far: HTMLCanvasElement } | null = null;

export function plant(list: readonly Planted[], o: Stage & { detail: number; shadows: boolean; lights: number; /** Colour of whole woods, over the green of the leaves. */ tint?: string; /** How much snow lies on them, 0 to 1. */ snow?: number }): Grove | null {
  const sheet = picture("leaves"); if (!sheet || !list.length) return null;
  if (!stock) { const models = Array.from({ length: KINDS * VARIANTS }, (_, i) => grow(i % KINDS, Math.floor(i / KINDS) + 1)); stock = { near: models.map(mesh), far: portraits(models, sheet) }; }
  const R = o.detail < 0.5 ? 0 : o.detail < 0.7 ? 62 : o.detail < 1 ? 115 : 175, leaves = o.keep(new THREE.Texture(sheet)), far = o.keep(new THREE.CanvasTexture(stock.far)); for (const t of [leaves, far]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; }
  const uR = { value: new THREE.Vector2(R, 0.18 * R + 1) }, tint = new THREE.Color(o.tint ?? "#ffffff"), flat = "vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal; float faceDirection=1.;", sharp = (w: number, h: number) => `{ vec2 dq=fwidth(vMapUv*vec2(${w}.,${h}.)); float up=1.+.25*clamp(log2(max(max(dq.x,dq.y),1.)),0.,4.); if(texture2D(map,vMapUv).a*up<.45) discard; }`;
  const green = `{ float leaf=step(diffuseColor.r*.98,diffuseColor.g); ${o.snow ? `float lie_=smoothstep(.020,.10,diffuseColor.g);` : ""} diffuseColor.rgb*=mix(vec3(1.),uTint,leaf); ${o.snow ? `diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.70,.78,.88),lie_*leaf*${o.snow.toFixed(2)});` : ""} }`, glow = `reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.9,1.05,.5)*.05; /* Leaves let light through: against the sun a crown glows from inside. */ reflectedLight.directDiffuse*=1.18;\n#include <lights_fragment_end>`;
  const N = std({ map: leaves, vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.75, alphaTest: 0.45 }), F = std({ map: far, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.75, alphaTest: 0.4 });
  N.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: o.uTime, uR, uTint: { value: tint } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aS; uniform float uTime; uniform vec2 uR; varying float vFade;").replace("#include <begin_vertex>", `#include <begin_vertex>
{ vec3 c=instanceMatrix[3].xyz; vFade=1.-smoothstep(uR.x-uR.y,uR.x,distance(cameraPosition,c)); float g=.6+.4*sin(uTime*.37+c.x*.013+c.z*.017); vec2 w=vec2(sin(uTime*1.25+c.x*.21+c.z*.13),cos(uTime*1.02+c.z*.23))*.011*g+vec2(sin(uTime*4.3+position.y*21.+c.x),cos(uTime*3.7+position.x*23.+c.z))*.0042*g; transformed.xz+=w*aS*aS*1.6; transformed.y+=w.x*aS*.35; if(vFade<=0.) transformed*=0.; }`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vFade; uniform vec3 uTint;\n${NOISE}`).replace("#include <map_fragment>", `if(vFade<1.&&h21(gl_FragCoord.xy)>vFade) discard;\n${sharp(2048, 1024)}\n#include <map_fragment>\ndiffuseColor.a=1.;`).replace("#include <color_fragment>", `#include <color_fragment>\n${green}`).replace("#include <normal_fragment_begin>", flat).replace("#include <lights_fragment_end>", glow);
  };
  F.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: o.uTime, uR, uTint: { value: tint } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aK; uniform float uTime; uniform vec2 uR; varying float vFade;")
      .replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv=vec2((mod(aK,4.)+uv.x)/4.,1.-(floor(aK/4.)+1.-uv.y)/4.);`)
      .replace("#include <beginnormal_vertex>", `vec3 c_=instanceMatrix[3].xyz; vec2 f_=normalize(cameraPosition.xz-c_.xz+1e-4); vec3 r_=vec3(f_.y,0.,-f_.x); vec3 objectNormal=normalize(r_*(uv.x-.5)*1.5+vec3(0.,.25+uv.y*.7,0.)+vec3(f_.x,0.,f_.y)*.55);`)
      .replace("#include <begin_vertex>", `vec3 transformed=vec3(0.); vFade=uR.x>0.?1.-smoothstep(uR.x-uR.y,uR.x,distance(cameraPosition,c_)):0.; { float w=length(instanceMatrix[0].xyz), h=length(instanceMatrix[1].xyz); float sw=sin(uTime*1.25+c_.x*.21+c_.z*.13)*.012*uv.y*uv.y; transformed=r_*((uv.x-.5+sw)*w)+vec3(0.,(uv.y-.012)*h,0.); if(vFade>=1.) transformed*=0.; }`)
      .replace("#include <defaultnormal_vertex>", "vec3 transformedNormal=normalMatrix*objectNormal;").replace("#include <project_vertex>", "vec4 mvPosition=modelViewMatrix*vec4(transformed+c_,1.); gl_Position=projectionMatrix*mvPosition;").replace("#include <worldpos_vertex>", "#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0\nvec4 worldPosition=modelMatrix*vec4(transformed+c_,1.);\n#endif");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vFade; uniform vec3 uTint;\n${NOISE}`).replace("#include <map_fragment>", `if(vFade>0.&&h21(gl_FragCoord.xy)<=vFade) discard;\n${sharp(1024, 1024)}\n#include <map_fragment>\ndiffuseColor.a=1.;`).replace("#include <color_fragment>", `#include <color_fragment>\n${green.replace("smoothstep(.020,.10,", "smoothstep(.006,.055,")}`).replace("#include <normal_fragment_begin>", flat).replace("#include <lights_fragment_end>", glow);
  };
  o.keep(N); o.keep(F);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color(), which = (q: Planted): number => q.kind + KINDS * (Math.floor(Math.abs(q.x * 7.3 + q.z * 3.1)) % VARIANTS);
  const seat = (q: Planted): THREE.Matrix4 => M.compose(P.set(q.x, q.y, q.z), Q.setFromAxisAngle(UP, q.turn * 2), Z.set(q.w, q.h, q.w)), tone = (q: Planted): THREE.Color => { const d = q.dry ?? 0; return C.setRGB(q.tone * (1 + d * 0.5), q.tone, q.tone * (1 - d * 0.35)); };
  // The full models: one mesh for each kind, filled anew with whatever stands round the camera. In a thick wood only the nearest get one.
  const CELL = 40, cap = o.detail < 0.7 ? 150 : o.detail < 1 ? 300 : 520, cells = new Map<number, number[]>(), key = (a: number, b: number): number => a * 8192 + b, mats = new Float32Array(R > 0 ? list.length * 16 : 0), cols = new Float32Array(R > 0 ? list.length * 3 : 0), kinds = Uint8Array.from(list, which), models: THREE.InstancedMesh[] = [];
  if (R > 0) { list.forEach((q, i) => { if ((q.road ?? 0) > R + 30) return; seat(q).toArray(mats, i * 16); tone(q).toArray(cols, i * 3); const k = key(Math.floor(q.x / CELL) + 4096, Math.floor(q.z / CELL) + 4096); (cells.get(k) ?? cells.set(k, []).get(k)!).push(i); }); for (let k = 0; k < KINDS * VARIANTS; k++) { const n = Math.min(cap, kinds.reduce((a, x) => a + (x === k ? 1 : 0), 0)); const im = new THREE.InstancedMesh(stock.near[k]!, N, Math.max(1, n)); im.setColorAt(0, C.set(1, 1, 1)); im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor!.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = o.shadows; im.receiveShadow = true; if (n) o.put(im); models.push(im); } }
  const last = new THREE.Vector3(1e9, 0, 0), found: { i: number; d: number }[] = []; let room = R;
  const gather = (cam: THREE.Vector3): void => {
    last.copy(cam); found.length = 0; const n = Math.ceil((R + 8) / CELL), cx = Math.floor(cam.x / CELL) + 4096, cz = Math.floor(cam.z / CELL) + 4096, far2 = (R + 8) ** 2; for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const i of cells.get(key(cx + a, cz + b)) ?? []) { const q = list[i]!, d = (q.x - cam.x) ** 2 + (q.y - cam.y) ** 2 + (q.z - cam.z) ** 2; if (d < far2) found.push({ i, d }); }
    if (found.length > cap) { found.sort((x, y) => x.d - y.d); room = Math.max(20, Math.sqrt(found[cap]!.d) - 8); found.length = cap; } else room = R;
    for (const m of models) m.count = 0; for (const { i } of found) { const m = models[kinds[i]!]!, k = m.count; if (k >= m.instanceMatrix.count) continue; (m.instanceMatrix.array as Float32Array).set(mats.subarray(i * 16, i * 16 + 16), k * 16); (m.instanceColor!.array as Float32Array).set(cols.subarray(i * 3, i * 3 + 3), k * 3); m.count = k + 1; } for (const m of models) if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
  };
  const tiles = new Map<string, Planted[]>(); for (const q of list) { const k = `${Math.floor(q.x / 300)},${Math.floor(q.z / 300)}`; (tiles.get(k) ?? tiles.set(k, []).get(k)!).push(q); }
  const board = o.keep(new THREE.PlaneGeometry(1, 1)); board.translate(0, 0.5, 0); for (const l of tiles.values()) { const g = o.keep(board.clone()); g.setAttribute("aK", new THREE.InstancedBufferAttribute(Float32Array.from(l, which), 1)); const im = new THREE.InstancedMesh(g, F, l.length); l.forEach((q, i) => { im.setMatrixAt(i, seat(q)); im.setColorAt(i, tone(q)); }); im.computeBoundingSphere(); im.boundingSphere!.radius += 14; im.receiveShadow = true; o.put(im); }
  /** The circle in which trees are models widens slowly and narrows at once, so that nowhere a tree is missing. */
  return { update(cam) { if (R <= 0) return; if (last.distanceToSquared(cam) > 49) gather(cam); const r = Math.min(room, uR.value.x + 0.6); uR.value.set(r, 0.18 * r + 1); } };
}
