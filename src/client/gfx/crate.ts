/** What the league sends: one long black box with your number on it, and later small ones. The walls fall open like petals. */
import * as THREE from "three";
import { clamp01, smooth } from "../../sim/math.ts";
import { drawn, into, std, box as solid } from "./bits.ts";
import { PAL } from "./looks.ts";

const LINES = [PAL.yellow, PAL.cyan, PAL.pink], face = (c: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, col: string, w = "italic 900"): void => { c.fillStyle = col; c.font = `${w} ${px}px "Archivo Variable", sans-serif`; c.fillText(s, x, y); };
/** The outside of a wall, `w` by `h` metres. */
function print(w: number, h: number, big: string, small: string): THREE.CanvasTexture {
  const K = 520 / h; return drawn(Math.round(w * K), 520, (c) => {
    const W = c.canvas.width; c.fillStyle = "#121319"; c.fillRect(0, 0, W, 520); for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(255,255,255,${0.006 + (i % 4) * 0.003})`; c.fillRect((i * 97) % W, (i * 57) % 520, 30 + ((i * 31) % 160), 1); }
    LINES.forEach((q, i) => { c.strokeStyle = q; c.lineWidth = 13; c.beginPath(); c.moveTo(-20, 392 + i * 26); c.bezierCurveTo(W * 0.3, 402 + i * 26, W * 0.55, 330 + i * 22, W + 20, 360 + i * 26); c.stroke(); });
    face(c, big, 38, 190, W > 900 ? 178 : 130, "#f3f0ea"); face(c, small, 42, 262, W > 900 ? 46 : 34, "#a9adb8", "650"); if (W > 900) { c.save(); c.translate(W - 250, 60); c.fillStyle = "#e9e6df"; c.fillRect(0, 0, 210, 150); c.fillStyle = "#121319"; for (let i = 0, x = 16; x < 194; i++) { const q = 2 + ((i * 7) % 5); c.fillRect(x, 14, q, 78); x += q + 3 + ((i * 3) % 4); } face(c, "TO SEAT 21", 16, 126, 26, "#121319", "800"); c.restore(); for (const x of [W - 420, W - 340]) { c.strokeStyle = "#e9e6df"; c.lineWidth = 9; c.beginPath(); c.moveTo(x, 150); c.lineTo(x, 72); c.moveTo(x - 24, 98); c.lineTo(x, 70); c.lineTo(x + 24, 98); c.moveTo(x - 30, 168); c.lineTo(x + 30, 168); c.stroke(); } }
  });
}
/** Foam with hollows for the parts, numbered like the pictures in the manual. */
const foam = (w: number, h: number, nums: string[], over = false): THREE.CanvasTexture => drawn(Math.round((w / h) * 420), 420, (c) => { const W = c.canvas.width; c.fillStyle = "#30323c"; c.fillRect(0, 0, W, 420); for (let i = 0; i < 1400; i++) { c.fillStyle = `rgba(${i % 2 ? "0,0,0" : "255,255,255"},.045)`; c.fillRect((i * 89.7) % W, (i * 53.3) % 420, 3, 3); } nums.forEach((s, i) => { const x = (W * (i + 0.5)) / nums.length; c.fillStyle = "#1d1f26"; c.beginPath(); c.roundRect(x - W / nums.length / 2 + 26, 44, W / nums.length - 52, 332, 46); c.fill(); c.save(); c.translate(x, 210); if (over) c.rotate(Math.PI); face(c, s, -22, 28, 78, "#7b8090"); c.restore(); }); });

export class Crate {
  readonly root = new THREE.Group(); /** 0 shut .. 1 open. */ open = 0; private walls: { g: THREE.Group; ax: "x" | "z"; s: number; wait: number }[] = []; private lid = new THREE.Group(); private h: number; private d: number;
  constructor(w: number, h: number, d: number, big: string, small: string, nums = true) {
    this.h = h; this.d = d; const T = Math.min(0.012, w * 0.03), shell = std(0x14151b, 0.55), edge = std(0x777c88, 0.35, { metalness: 0.85 }), R = this.root;
    const wall = (len: number, ax: "x" | "z", s: number, tex: THREE.Texture, inner: string[]): void => {
      const g = new THREE.Group(); g.position.set(ax === "z" ? (s * w) / 2 : 0, T, ax === "x" ? (s * d) / 2 : 0); const m = new THREE.Group(); m.rotation.y = ax === "z" ? (s > 0 ? Math.PI / 2 : -Math.PI / 2) : s > 0 ? 0 : Math.PI; g.add(m); into(m, solid(len, h, T, 0.003), shell, 0, h / 2, -T / 2); const out = into(m, new THREE.PlaneGeometry(len - 0.01, h - 0.01), std(0xffffff, 0.6, { map: tex }), 0, h / 2, 0.0012); out.castShadow = false; const foamy = into(m, new THREE.PlaneGeometry(len - 0.04, h - 0.04).rotateY(Math.PI), std(0xffffff, 1, { map: foam(len, h, inner, ax === "x" && s < 0) }), 0, h / 2, -T - 0.0012); foamy.castShadow = false;
      for (const x of [-1, 1]) for (const y of [0.02, h - 0.02]) into(m, solid(0.03, 0.03, T + 0.006, 0.004), edge, x * (len / 2 - 0.015), y, -T / 2); R.add(g); this.walls.push({ g, ax, s, wait: this.walls.length * 0.09 });
    };
    into(R, solid(w, T, d, 0.003), shell, 0, T / 2, 0); wall(d, "z", -1, print(d, h, big, small), nums ? ["1", "2", "3", "4"] : [""]); wall(d, "z", 1, print(d, h, big, small), nums ? ["5"] : [""]); wall(w, "x", -1, print(w, h, "SRL", "this way up"), nums ? ["6", "7"] : [""]); wall(w, "x", 1, print(w, h, "SRL", "this way up"), [""]);
    into(this.lid, solid(w + 0.008, T, d + 0.008, 0.003), shell, 0, T / 2, 0); const top = into(this.lid, new THREE.PlaneGeometry(d, w).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), std(0xffffff, 0.6, { map: print(d, w, big, small) }), 0, T + 0.0012, 0); top.castShadow = false; this.lid.position.y = h + T; R.add(this.lid);
  }
  /** Moves everything to where `open` says. The lid goes first and is gone, then the walls fall one after the other. */
  frame(): void {
    const u = this.open * 1.9, up = clamp01(u / 0.55); this.lid.visible = up < 1; this.lid.position.y = this.h + 0.012 + smooth(0, 1, up) * 0.55; this.lid.rotation.x = -up * 0.5; this.lid.position.z = up * up * this.d * 0.35;
    for (const q of this.walls) { let k = clamp01((u - 0.5 - q.wait) / 0.85); k = k < 0.82 ? (k / 0.82) ** 2.4 : 1 - 0.035 * Math.sin(((k - 0.82) / 0.18) * Math.PI); q.g.rotation[q.ax] = q.ax === "z" ? -q.s * k * (Math.PI / 2) : q.s * k * (Math.PI / 2); }
  }
}
