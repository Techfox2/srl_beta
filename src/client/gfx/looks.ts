/** Colours, liveries, numbers and trackside brands. All fictional. Palette carried over from CFT Academy. */
import * as THREE from "three";
import { rng } from "../../sim/math.ts";

export const PAL = { ink: "#0b0c12", panel: "#272931", red: "#671109", yellow: "#fcf551", teal: "#5cc2b0", cyan: "#75e8f1", peri: "#9082f7", pink: "#d35faa", purple: "#ba32c6", grey: "#cfc5c1" } as const;
export const SPLASH = [PAL.yellow, PAL.cyan, PAL.pink, PAL.teal, PAL.peri, PAL.purple];

export interface Look { a: string; b: string; c: string; pattern: number; num: number; helmet: string; helmet2: string; finish: number }
export const PATTERNS = ["Plain", "Sweep", "Three lines", "Split", "Chevron", "Halftone", "Shards", "Hoops"];
/** Paints that hold up under floodlights: deep bases, one bright partner. */
const BASES = ["#101219", "#e9e6df", "#8c1410", "#10285a", "#0f4a43", "#2b2d36", "#d9d23a", "#40249a", "#7e1d6d", "#b9b4ae", "#0c6e86", "#c8541a", "#17171c", "#1e5f2f", "#f0efe9"];
const BRIGHT = ["#fcf551", "#75e8f1", "#d35faa", "#5cc2b0", "#9082f7", "#f0efe9", "#ff6a2b", "#ba32c6", "#e23a2e", "#101219"];
export function aiLook(seed: number, num: number): Look {
  const r = rng(seed * 7919 + 17), pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const a = pick(BASES); let b = pick(BRIGHT), c = pick(BRIGHT);
  while (b === a) b = pick(BRIGHT);
  while (c === b) c = pick(BRIGHT);
  return { a, b, c, pattern: 1 + Math.floor(r() * 7), num, helmet: pick(BRIGHT), helmet2: pick(BASES), finish: r() < 0.25 ? 1 : 0 };
}

export const BRANDS = ["HALDEN", "Kestrel Oil", "VANTRY", "Quillon", "OSTVALD", "Pell & Marsh", "NORRLYS", "Brennvik", "ILVANE", "Tarn Tyres", "MERIDIAN", "Copperbeck", "SRL", "Fennimore", "AUREL", "CFT RACING"];
const font = (w: number, px: number, stretch = "125%") => `italic ${w} ${stretch === "125%" ? "" : ""}${px}px "Archivo Variable", "Archivo", "Arial Black", sans-serif`;

let atlas: { tex: THREE.CanvasTexture; ctx: CanvasRenderingContext2D } | null = null;
/** 8 x 8 cells of 256 x 128: numbers 0-47 are assigned on demand, brands fill the last two rows. White on transparent. */
export function decalAtlas(): NonNullable<typeof atlas> {
  if (atlas) return atlas;
  const c = document.createElement("canvas"); c.width = 2048; c.height = 1024; const x = c.getContext("2d")!;
  x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff";
  BRANDS.forEach((b, i) => {
    const cx = (i % 8) * 256 + 128, cy = 768 + Math.floor(i / 8) * 128 + 64;
    let s = 74; do { x.font = font(i % 2 ? 700 : 900, s--); } while (x.measureText(b).width > 236);
    x.fillText(b, cx, cy + 3);
  });
  const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8; tex.colorSpace = THREE.NoColorSpace;
  return (atlas = { tex, ctx: x });
}
const cells = new Map<number, number>();
export function numberCell(num: number): number {
  const known = cells.get(num); if (known !== undefined) return known;
  const { ctx: x, tex } = decalAtlas(), i = cells.size % 48; for (const [k, v] of cells) if (v === i) cells.delete(k);
  cells.set(num, i);
  const px = (i % 8) * 256, py = Math.floor(i / 8) * 128;
  x.clearRect(px, py, 256, 128); x.font = font(900, 132); x.save(); x.beginPath(); x.rect(px, py, 256, 128); x.clip();
  x.fillText(String(num), px + 124, py + 73); x.restore(); tex.needsUpdate = true;
  return i;
}
