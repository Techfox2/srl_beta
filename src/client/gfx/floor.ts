/** What you walk on at home: oiled boards that somebody has walked on before you, and rugs with a pile. */
import * as THREE from "three";
import { rng } from "../../sim/math.ts";
import { lean } from "../path.ts";
import { drawn } from "./bits.ts";

/** Boards along the depth of the room, `w` by `d` metres. Each has its own tone, its own grain, now and then a knot, and gaps that have collected dust for years. */
export function boards(w: number, d: number, tones: [string, string] = ["#6d4a31", "#8a6240"], seed = 44): THREE.MeshStandardMaterial {
  const px = lean ? 300 : 520, W = Math.round(w * px), H = Math.round(d * px), r = rng(seed), wide = 0.138, a = new THREE.Color(tones[0]), b = new THREE.Color(tones[1]), c = new THREE.Color(); const list: { x: number; y: number; h: number }[] = [];
  for (let x = 0; x < w; x += wide) { let y = -r() * 1.5; while (y < d) { const h = 0.9 + r() * 1.1; list.push({ x, y, h }); y += h; } }
  /** The same boards twice: once in colour, once as heights. */
  const paint = (e: CanvasRenderingContext2D, high: boolean): void => {
    const q = rng(seed + 1); e.fillStyle = high ? "#000" : "#140c07"; e.fillRect(0, 0, W, H);
    for (const B of list) {
      const X = B.x * px, Y = B.y * px, bw = wide * px, h = B.h * px, g = 0.0016 * px, t = q(), shade = 0.82 + q() * 0.3; e.save(); e.beginPath(); e.rect(X + g, Y + g, bw - g * 2, h - g * 2); e.clip();
      if (high) { e.fillStyle = "#b4b4b4"; e.fillRect(X, Y, bw, h); } else { c.copy(a).lerp(b, t).multiplyScalar(shade); e.fillStyle = `#${c.getHexString()}`; e.fillRect(X, Y, bw, h); }
      // Grain: long lines that swerve round the knots.
      const knots = Array.from({ length: q() < 0.32 ? 1 + Math.floor(q() * 2) : 0 }, () => ({ x: X + bw * (0.2 + q() * 0.6), y: Y + h * (0.1 + q() * 0.8), r: bw * (0.06 + q() * 0.07) })), n = lean ? 12 : 24, off = q() * 9, bend = (0.02 + q() * 0.06) * bw;
      for (let i = 0; i < n; i++) { const u = X + ((i + q() * 0.8) / n) * bw, dark = q(); e.beginPath(); for (let k = 0; k <= 14; k++) { const y = Y + (k / 14) * h; let x = u + Math.sin(k * 0.55 + off + (i / n) * 1.4) * bend; for (const K of knots) { const dx = x - K.x, dy = (y - K.y) * 0.32, D = Math.hypot(dx, dy); x += (Math.sign(dx) || 1) * K.r * 1.5 * Math.exp(-((D / (K.r * 2.2)) ** 2)); } e[k ? "lineTo" : "moveTo"](x, y); } e.lineWidth = (0.6 + q() * 1.9) * (px / 520); e.strokeStyle = high ? `rgba(60,60,60,${0.1 + dark * 0.25})` : dark < 0.72 ? `rgba(34,18,8,${0.10 + dark * 0.30})` : `rgba(214,168,116,${0.05 + q() * 0.10})`; e.stroke(); }
      if (!high) for (const K of knots) { const G = e.createRadialGradient(K.x, K.y, 0, K.x, K.y, K.r); G.addColorStop(0, "rgba(24,12,5,.95)"); G.addColorStop(0.55, "rgba(40,20,9,.8)"); G.addColorStop(1, "rgba(40,20,9,0)"); e.fillStyle = G; e.beginPath(); e.ellipse(K.x, K.y, K.r, K.r * 1.5, 0, 0, 7); e.fill(); }
      // Edges are worn round: light on one side, dark on the other.
      e.lineWidth = 2.2 * (px / 520); e.strokeStyle = high ? "rgba(70,70,70,.8)" : "rgba(255,214,164,.10)"; e.strokeRect(X + g + 1, Y + g + 1, bw - g * 2 - 2, h - g * 2 - 2); e.restore();
    }
    // Scratches from a chair, and a path from the door to the bed that has lost its shine.
    if (!high) for (let i = 0; i < 46; i++) { const x = W * (0.55 + q() * 0.3), y = H * (0.08 + q() * 0.26), t = q() * 6.28, l = (0.03 + q() * 0.12) * px; e.strokeStyle = `rgba(226,188,140,${0.04 + q() * 0.09})`; e.lineWidth = 1; e.beginPath(); e.arc(x, y, l * 3, t, t + 0.4 + q() * 0.5); e.stroke(); }
  };
  const map = drawn(W, H, (e) => paint(e, false)); map.anisotropy = lean ? 4 : 12; const o: THREE.MeshStandardMaterialParameters = { color: 0xffffff, roughness: 0.5, map }; if (!lean) { const bump = drawn(W >> 1, H >> 1, (e) => { e.scale(0.5, 0.5); paint(e, true); }); bump.colorSpace = THREE.NoColorSpace; o.bumpMap = bump; o.bumpScale = 1.4; } return new THREE.MeshStandardMaterial(o);
}
/** A round rug, `r` metres across the half, that you could trip over. Its art lies on it as seen from above. */
export function pile(r: number, map: THREE.Texture): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const g = new THREE.LatheGeometry([[0, 0.013], [r * 0.4, 0.0135], [r * 0.8, 0.0135], [r - 0.022, 0.013], [r - 0.008, 0.0105], [r - 0.001, 0.005], [r, 0]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 72), p = g.attributes.position!, uv = g.attributes.uv!; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + (p.getX(i) / r) * 0.5, 0.5 - (p.getZ(i) / r) * 0.5);
  const m = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(g, new THREE.MeshStandardMaterial({ map, roughness: 1 })); m.receiveShadow = true; return m;
}
/** Thousands of threads over a finished picture of a rug. */
export function threads(c: CanvasRenderingContext2D, size: number, seed = 5): void { const r = rng(seed), n = lean ? 5000 : 26000, k = size / 1024; for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * size * 0.5, x = size / 2 + Math.cos(a) * d, y = size / 2 + Math.sin(a) * d, t = r() * 6.28, l = (3 + r() * 5) * k; c.strokeStyle = r() < 0.5 ? `rgba(0,0,0,${0.05 + r() * 0.13})` : `rgba(255,255,255,${0.03 + r() * 0.09})`; c.lineWidth = 1.4 * k; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(t) * l, y + Math.sin(t) * l); c.stroke(); } }
