/**
 * Panel maps: everything that is drawn onto a body rather than modelled (shut lines, glass, vents, lamps).
 * One 2048² map per car model, four projections (side, top, front, rear), one job per channel:
 * R shut lines and soft shading (white = clean), G glass, B black trim / carbon, A lamps.
 */
import * as THREE from "three";

export type Pt = [number, number];
export const PZ = 2.9, PY = 1.6, PX = 1.15;
/** Projection rectangles in the map: x, y, w, h in pixels, and the metres they cover. */
const RECT = { side: [0, 0, 2048, 565], top: [0, 565, 2048, 812], front: [0, 1377, 964, 671], rear: [964, 1377, 964, 671] } as const;
export type View = keyof typeof RECT;
type Chan = "gap" | "glass" | "black" | "lamp";

export class PanelMap {
  private c: Record<Chan, CanvasRenderingContext2D>;
  constructor() {
    const mk = (fill: string) => { const e = document.createElement("canvas"); e.width = e.height = 2048; const x = e.getContext("2d", { willReadFrequently: true })!; x.fillStyle = fill; x.fillRect(0, 0, 2048, 2048); x.lineJoin = "round"; x.lineCap = "round"; return x; };
    this.c = { gap: mk("#fff"), glass: mk("#000"), black: mk("#000"), lamp: mk("#000") };
  }
  private px(v: View, p: Pt): Pt {
    const [x, y, w, h] = RECT[v];
    if (v === "side") return [x + ((p[0] + PZ) / (2 * PZ)) * w, y + (1 - p[1] / PY) * h];
    if (v === "top") return [x + ((p[0] + PZ) / (2 * PZ)) * w, y + ((p[1] + PX) / (2 * PX)) * h];
    return [x + ((p[0] + PX) / (2 * PX)) * w, y + (1 - p[1] / PY) * h];
  }
  private path(x: CanvasRenderingContext2D, v: View, pts: Pt[], close: boolean, round: number): void {
    const q = pts.map((p) => this.px(v, p)); x.beginPath();
    if (!close || round === 0) { q.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); if (close) x.closePath(); return; }
    const n = q.length, r = round * (2048 / (2 * PZ));
    const m = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s = m(q[n - 1]!, q[0]!);
    x.moveTo(...s);
    for (let i = 0; i < n; i++) x.arcTo(q[i]![0], q[i]![1], q[(i + 1) % n]![0], q[(i + 1) % n]![1], r);
    x.closePath();
  }
  fill(ch: Chan, v: View, pts: Pt[], round = 0.03, level = 1, mirror = v !== "side"): this {
    const x = this.c[ch], g = Math.round(level * 255);
    x.fillStyle = `rgb(${g},${g},${g})`; this.path(x, v, pts, true, round); x.fill();
    if (mirror) this.fill(ch, v, pts.map(([a, b]): Pt => (v === "top" ? [a, -b] : [-a, b])).reverse(), round, level, false);
    return this;
  }
  line(v: View, pts: Pt[], w = 0.007, close = false, round = 0.02, mirror = v !== "side"): this {
    const x = this.c.gap, k = 2048 / (2 * PZ);
    this.path(x, v, pts, close, close ? round : 0);
    // A soft shoulder, then the dark gap itself.
    x.strokeStyle = "rgba(90,90,90,.35)"; x.lineWidth = Math.max(2, w * k * 3); x.stroke();
    x.strokeStyle = "rgba(8,8,8,.95)"; x.lineWidth = Math.max(1.4, w * k); x.stroke();
    if (mirror) this.line(v, pts.map(([a, b]): Pt => (v === "top" ? [a, -b] : [-a, b])), w, close, round, false);
    return this;
  }
  /** Bars across an area: a grille or louvres. */
  bars(ch: Chan, v: View, a: Pt, b: Pt, n: number, w: number, level = 1, mirror = v !== "side"): this {
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, y = a[1] + (b[1] - a[1]) * t; this.fill(ch, v, [[a[0], y - w / 2], [b[0], y - w / 2], [b[0], y + w / 2], [a[0], y + w / 2]], 0, level, mirror); }
    return this;
  }
  texture(): THREE.DataTexture {
    const out = new Uint8Array(2048 * 2048 * 4), ch = [this.c.gap, this.c.glass, this.c.black, this.c.lamp];
    ch.forEach((x, k) => { const d = x.getImageData(0, 0, 2048, 2048).data; for (let i = 0; i < 2048 * 2048; i++) out[i * 4 + k] = d[i * 4]!; });
    const t = new THREE.DataTexture(out, 2048, 2048, THREE.RGBAFormat);
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  }
}
/** GLSL that reads the map from an object-space position and normal. */
export const PANEL_GLSL = /* glsl */ `
vec4 panel(vec3 p, vec3 n){
  vec2 uv; float ax=abs(n.x), ay=abs(n.y), az=abs(n.z);
  if(az>0.72 && az>ax && az>ay){
    uv = vec2((clamp(p.x,-${PX}, ${PX})+${PX})/${2 * PX}*964., 1377.+(1.-clamp(p.y,0.,${PY})/${PY})*671.);
    if(n.z>0.) uv.x+=964.;
  } else if(ax>ay*0.92) uv = vec2((p.z+${PZ})/${2 * PZ}*2048., (1.-clamp(p.y,0.,${PY})/${PY})*565.);
  else uv = vec2((p.z+${PZ})/${2 * PZ}*2048., 565.+(clamp(p.x,-${PX}, ${PX})+${PX})/${2 * PX}*812.);
  return texture2D(uPanel, uv/2048.);
}`.replace(/\$\{PX\}/g, String(PX));
