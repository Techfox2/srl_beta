/** The displays in the cars. Every series has its own page: what its driver needs, in the colours its engineers chose. */
import * as THREE from "three";
import type { CarSpec } from "../../sim/cars.ts";
import { clamp, clamp01 } from "../../sim/math.ts";
import { SERVICE } from "../../sim/pit.ts";
import type { Race } from "../../sim/race.ts";
import { flow, VOLT } from "../../sim/special.ts";
import { save } from "../store.ts";
import { time } from "../ui/dom.ts";

const FONT = '"Archivo Variable", sans-serif', MONO = '"Martian Mono Variable", monospace', BACK = "#04060a", DIM = "#7d8597", INK = "#f4f2ec", GOOD = "#53d98a", WARM = "#ffc53d", HOT = "#ff4f43", COLD = "#5cc7ff", BEST = "#c07bff";
type Ctx = CanvasRenderingContext2D;
const write = (x: Ctx, s: string, px: number, py: number, size: number, col = INK, align: CanvasTextAlign = "center", font = FONT, weight = 800): void => { x.font = `${weight} ${size}px ${font}`; x.fillStyle = col; x.textAlign = align; x.textBaseline = "middle"; x.fillText(s, px, py); };
const box = (x: Ctx, px: number, py: number, w: number, h: number, col: string, r = 10): void => { x.fillStyle = col; x.beginPath(); x.roundRect(px, py, w, h, r); x.fill(); };
let idle: THREE.CanvasTexture | null = null;
/** What a screen shows while nobody sits behind it. */
export function idleScreen(): THREE.CanvasTexture { if (!idle) { const c = document.createElement("canvas"); c.width = c.height = 320; const x = c.getContext("2d")!; x.fillStyle = "#05070b"; x.fillRect(0, 0, 320, 320); for (const y of [80, 240]) write(x, "SRL", 160, y, 64, "#3f7f88"); idle = new THREE.CanvasTexture(c); idle.colorSpace = THREE.SRGBColorSpace; idle.anisotropy = 4; } return idle; }

/** Everything a page can show, worked out once per picture. */
interface Now { rev: number; rpm: number; v: number; unit: string; gear: string; lap: number; last: number; best: number; delta: number | null; pos: number; of: number; lapNo: string; ahead: number | null; behind: number | null; race: boolean; temp: readonly number[]; wear: readonly number[]; share: number; active: boolean; count: number; plan: number; /** Kilowatts through the motors, below zero on the way back. */ kw: number; damage: boolean; pit: boolean; limiter: boolean }
const tyre = (T: number): string => (T < 65 ? COLD : T < 112 ? GOOD : T < 128 ? WARM : HOT);
const gap = (g: number | null): string => (g === null ? "–" : g > 99 ? ">99" : g.toFixed(1)), diff = (d: number | null): string => (d === null ? "–.––" : `${d < 0 ? "−" : "+"}${Math.min(99, Math.abs(d)).toFixed(2)}`);

export class Dash {
  readonly tex: THREE.CanvasTexture; private x: Ctx; private t = 9; private H: number; private size: number; private spots = new Map<string, [number, number, number, number]>(); private spec: CarSpec; private gauges: string[]; private heat = [82, 78, 13.6];
  // Times at a hundred points of the lap, to say how this one compares with the best.
  private marks = new Float64Array(100); private bestMarks: Float64Array | null = null; private at = -1; private lapSeen = -1; private bestSeen = Infinity; private d: number | null = null;
  constructor(spec: CarSpec, screens: [name: string, aspect: number][], fine = save.settings.quality !== "low") {
    this.spec = spec; const main = screens.find(([n]) => n === "main")?.[1] ?? 2; this.gauges = screens.filter(([n]) => n !== "main").map(([n]) => n); const W = 1024, H = (this.H = Math.round(W / main)), all = H + (this.gauges.length ? 260 : 0); this.size = !fine ? 0.5 : save.settings.quality === "ultra" ? 1 : 0.75;
    const c = document.createElement("canvas"); c.width = Math.round(W * this.size); c.height = Math.round(all * this.size); this.x = c.getContext("2d")!; this.x.scale(this.size, this.size); this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.spots.set("main", [0, 1 - H / all, 1, 1]); this.gauges.forEach((n, i) => this.spots.set(n, [(i * 260 + 2) / W, 1 - (H + 258) / all, (i * 260 + 258) / W, 1 - (H + 2) / all])); this.x.fillStyle = BACK; this.x.fillRect(0, 0, W, all);
  }
  /** Where a screen's picture is on the sheet: x0, y0, x1, y1. */
  uv(name: string): number[] { return this.spots.get(name) ?? [0, 0, 1, 1]; }
  private compare(R: Race, i: number): void {
    const st = R.st[i]!, k = Math.floor((R.cars[i]!.loc.s / R.track.length) * 100) % 100, t = R.time - st.lapStart; if (st.lap !== this.lapSeen) { if (st.best < this.bestSeen && this.lapSeen > 0) { this.bestMarks = this.marks.slice(); this.bestSeen = st.best; } this.marks.fill(0); this.lapSeen = st.lap; this.at = -1; this.d = null; }
    if (st.lap < 1 || k === this.at) return; this.at = k; this.marks[k] = t; const b = this.bestMarks?.[k]; this.d = b ? t - b : this.d;
  }
  private read(R: Race, i: number): Now {
    const c = R.cars[i]!, st = R.st[i]!, sp = R.sp[i]!, race = R.cfg.mode === "race", volt = sp.kind === "surge", kmh = save.settings.units === "kmh", near = (d: 1 | -1): number | null => { if (!race || R.phase !== "run") return null; const o = R.order[st.pos - 1 - d]; return o === undefined || R.st[o]!.out ? null : R.gap(i, d); };
    return { rev: clamp01((c.rpm / c.spec.redline - 0.45) / 0.53), rpm: c.rpm, v: Math.round(c.speed * (kmh ? 3.6 : 2.23694)), unit: kmh ? "km/h" : "mph", gear: c.gear < 0 ? "R" : c.spec.gears.length === 1 ? "D" : c.gear === 0 ? "N" : String(c.gear), lap: st.lap > 0 && R.phase !== "grid" ? R.time - st.lapStart : 0, last: st.last, best: st.best, delta: this.d, pos: st.pos, of: R.order.length, lapNo: race ? `${Math.max(1, Math.min(st.lap, R.cfg.laps))}/${R.cfg.laps}` : String(Math.max(0, st.lap)), ahead: near(1), behind: near(-1), race, temp: c.temp, wear: c.wear, share: volt && race ? sp.energy : sp.charge, active: sp.active, count: sp.count, plan: volt && race ? R.left(i) : 0, kw: volt ? Math.round(flow(c) / 5) * 5 : 0, damage: c.dmg.engine > 0.4 || c.dmg.susp.some((s) => s > 0.5), pit: st.pit.at !== 0, limiter: R.limited(i) && st.pit.at !== SERVICE };
  }
  /** A dozen pictures a second: the lights for the revs run on their own, and nobody reads faster. */
  update(dt: number, R: Race, i: number): void {
    if (dt > 0) this.compare(R, i); if ((this.t += dt) < (/* a needle has to move, not jump */ this.spec.series === "shadow" ? 0.045 : 0.08)) return; const step = this.t; this.t = 0; const x = this.x, n = this.read(R, i), H = this.H; x.save(); x.beginPath(); x.rect(0, 0, 1024, H); x.clip(); x.fillStyle = BACK; x.fillRect(0, 0, 1024, H);
    const id = this.spec.series; if (id === "stock") this.stock(n, H); else if (id === "cup") this.cup(n, H); else if (id === "gt") this.gt(n, H); else if (id === "formula") this.formula(n, H); else if (id === "volt") this.volt(n, H); else if (id === "zenith") this.zenith(n, H); else if (id === "kart") this.kart(n, H); else if (id === "shadow") this.round(n, H); else this.proto(n, H);
    if (n.limiter) { box(x, 212, H * 0.36, 600, H * 0.28, WARM, 20); write(x, "PIT LIMITER", 512, H * 0.5, 84, "#161004"); } else if (n.damage && Math.floor(R.time * 2) % 2) { box(x, 0, H - 58, 1024, 58, HOT, 0); write(x, "DAMAGE. CHECK THE CAR", 512, H - 27, 38, "#fff"); } x.restore(); if (this.gauges.length) this.dials(n, step); this.tex.needsUpdate = true;
  }
  /** Revs as a row of blocks that grow towards the limiter. */
  private bars(px: number, py: number, w: number, h: number, rev: number, n = 24, cols: readonly [number, string][] = [[0.6, GOOD], [0.85, WARM], [1.1, HOT]]): void { const x = this.x, g = w / n; for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, up = h * (0.45 + 0.55 * k); x.fillStyle = rev > k ? cols.find((c) => k < c[0])![1] : "#1a202c"; x.fillRect(px + i * g, py + h - up, g * 0.74, up); } }
  private cell(px: number, py: number, w: number, h: number, name: string, val: string, col = INK, size = h * 0.52, back = "#10151f"): void { box(this.x, px, py, w, h, back); write(this.x, name, px + 14, py + 20, 22, DIM, "left", FONT, 650); write(this.x, val, px + w / 2, py + h * 0.62, size, col, "center", MONO, 600); }
  private tyres(px: number, py: number, w: number, h: number, n: Now, named = true): void { const x = this.x; for (let i = 0; i < 4; i++) { const qx = px + (i & 1) * (w / 2 + 4), qy = py + (i >> 1) * (h / 2 + 4); box(x, qx, qy, w / 2 - 4, h / 2 - 4, tyre(n.temp[i]!), 12); write(x, String(Math.round(n.temp[i]!)), qx + w / 4 - 2, qy + h / 4 - 2, Math.min(h * 0.24, w * 0.21), "#06130c", "center", MONO, 700); if (named) { x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(qx + 8, qy + h / 2 - 16, (w / 2 - 20) * clamp01(n.wear[i]!), 6); } } }

  private stock(n: Now, H: number): void {
    const x = this.x, A = "#ffb43c", rows = 9; for (let i = 0; i <= rows; i++) { const px = 40 + (944 * i) / rows; write(x, String(i), px, 30, 34, i >= 8 ? HOT : DIM, "center", FONT, 700); } const w = 944 * clamp01(n.rpm / 9000), y = 52, h = 66; box(x, 40, y, 944, h, "#191307", 6); const g = x.createLinearGradient(40, 0, 984, 0); g.addColorStop(0, "#6a3d06"); g.addColorStop(0.75, A); g.addColorStop(0.93, HOT); x.fillStyle = g; x.fillRect(40, y, w, h); x.fillStyle = "#fff6e0"; x.fillRect(36 + w, y - 8, 8, h + 16);
    write(x, String(n.v), 36, H * 0.50, 190, A, "left", FONT, 850); write(x, n.unit, 40, H * 0.70, 34, DIM, "left"); write(x, n.gear, 560, H * 0.52, 230, INK, "center", FONT, 900); write(x, "GEAR", 560, H * 0.76, 26, DIM);
    write(x, "POS", 706, H * 0.36, 28, DIM, "left"); write(x, n.race ? `${n.pos}` : "–", 984, H * 0.38, 92, INK, "right"); write(x, "LAP", 706, H * 0.56, 28, DIM, "left"); write(x, n.lapNo, 984, H * 0.57, 62, INK, "right", MONO, 600); write(x, "AHEAD", 706, H * 0.74, 28, DIM, "left"); write(x, gap(n.ahead), 984, H * 0.75, 58, A, "right", MONO, 600);
    x.fillStyle = "#2a1f0a"; x.fillRect(0, H * 0.83, 1024, 3); write(x, n.lap > 0 ? time(n.lap, 1) : "0:00.0", 36, H * 0.915, 62, INK, "left", MONO, 600); write(x, n.last ? `LAST ${time(n.last)}` : "", 440, H * 0.915, 38, DIM, "left", MONO, 500); const k = clamp01(n.share); box(x, 830, H * 0.875, 154, 34, "#2a1f0a", 6); x.fillStyle = n.active ? "#fff" : k > 0.66 ? GOOD : A; x.fillRect(834, H * 0.875 + 4, 146 * k, 26);
  }
  private cup(n: Now, H: number): void {
    const x = this.x; this.bars(24, 18, 976, 84, n.rev, 30, [[0.62, COLD], [0.86, "#ffffff"], [1.1, HOT]]); box(x, 392, 124, 240, 262, "#0d131d", 18); write(x, n.gear, 512, 262, 260, INK, "center", FONT, 900);
    write(x, String(n.v), 366, 214, 150, INK, "right", FONT, 820); write(x, n.unit, 366, 300, 34, DIM, "right"); write(x, n.lap > 0 ? time(n.lap, 1) : "0:00.0", 366, 352, 62, COLD, "right", MONO, 600);
    write(x, n.race ? `P${n.pos}` : "–", 1000, 190, 104, INK, "right"); write(x, `LAP ${n.lapNo}`, 1000, 268, 40, DIM, "right"); write(x, diff(n.delta), 1000, 344, 80, n.delta === null ? DIM : n.delta < 0 ? GOOD : HOT, "right", MONO, 600);
    const y = H - 104; write(x, "PUSH", 24, y + 26, 28, DIM, "left"); for (let i = 0; i < 6; i++) box(x, 24 + i * 46, y + 48, 38, 40, i < n.count ? (n.active && i === n.count - 1 ? "#fff" : HOT) : "#1a202c", 7); write(x, n.last ? time(n.last) : "–:––.–––", 512, y + 66, 50, DIM, "center", MONO, 500); for (let i = 0; i < 4; i++) { box(x, 712 + i * 74, y + 14, 66, 76, tyre(n.temp[i]!), 9); write(x, String(Math.round(n.temp[i]!)), 745 + i * 74, y + 54, 30, "#06130c", "center", MONO, 700); }
  }
  private gt(n: Now, H: number): void {
    const x = this.x; this.bars(20, 14, 984, 64, n.rev, 36); const y = 92, h = 236; box(x, 384, y, 256, h, n.rev > 0.97 ? HOT : "#142036", 14); write(x, n.gear, 512, y + h / 2 + 8, 240, INK, "center", FONT, 900);
    box(x, 20, y, 348, 142, "#10151f"); write(x, "SPEED", 36, y + 22, 24, DIM, "left", FONT, 650); write(x, String(n.v), 352, y + 88, 118, INK, "right", FONT, 820); box(x, 656, y, 348, 142, n.delta === null ? "#10151f" : n.delta < 0 ? "#0b5a34" : "#7a1c17"); write(x, "DELTA", 672, y + 22, 24, n.delta === null ? DIM : "#e8e6df", "left", FONT, 650); write(x, diff(n.delta), 988, y + 90, 92, INK, "right", MONO, 600);
    this.cell(20, y + 152, 348, 84, "LAP", n.lap > 0 ? time(n.lap, 1) : "0:00.0", WARM, 50); this.cell(656, y + 152, 348, 84, "LAST", n.last ? time(n.last) : "–:––.–––", n.last && n.last <= n.best + 1e-6 ? BEST : INK, 46);
    const z = y + h + 12, q = H - z - 12, S = save.settings; this.cell(20, z, 112, q, "TC", String(Math.round(S.tc * 11)), "#ff8a7e", q * 0.46); this.cell(140, z, 112, q, "ABS", String(Math.round(S.abs * 11)), "#7fb4ff", q * 0.46); this.cell(260, z, 112, q, "POS", n.race ? String(n.pos) : "–", INK, q * 0.46); this.cell(384, z, 256, q, "LAP", n.lapNo, INK, q * 0.40);
    box(x, 656, z, 200, q, "#10151f"); write(x, "BOOST", 670, z + 20, 22, DIM, "left", FONT, 650); const k = clamp01(n.share); x.fillStyle = "#1f2734"; x.fillRect(670, z + q * 0.44, 172, q * 0.36); x.fillStyle = k > 0.8 ? HOT : k > 0.55 ? WARM : COLD; x.fillRect(670, z + q * 0.44, 172 * k, q * 0.36); this.tyres(868, z, 136, q, n, false);
  }
  private formula(n: Now, H: number): void {
    const x = this.x, y = 18, h = H - 36, top = 118; box(x, 16, y, 236, top, "#10151f"); write(x, "P", 36, y + top / 2 + 4, 54, DIM, "left"); write(x, n.race ? String(n.pos) : "–", 236, y + top / 2 + 6, 96, INK, "right"); box(x, 772, y, 236, top, "#10151f"); write(x, "LAP", 788, y + 22, 24, DIM, "left", FONT, 650); write(x, n.lapNo, 992, y + top * 0.64, 62, INK, "right", MONO, 600);
    box(x, 268, y, 488, h * 0.62, n.active ? "#4a1260" : n.rev > 0.97 ? "#2a3cff" : "#0b0f18", 16); write(x, n.gear, 512, y + h * 0.33, h * 0.58, INK, "center", FONT, 900);
    write(x, String(n.v), 250, y + top + 70, 112, INK, "right", FONT, 820); write(x, n.unit, 250, y + top + 134, 30, DIM, "right"); write(x, diff(n.delta), 1004, y + top + 66, 84, n.delta === null ? DIM : n.delta < 0 ? GOOD : HOT, "right", MONO, 600); write(x, n.last ? time(n.last) : "", 1004, y + top + 134, 40, DIM, "right", MONO, 500);
    const z = y + h * 0.65, q = h * 0.35; box(x, 268, z, 488, q * 0.40, "#10151f"); write(x, "ERS", 284, z + q * 0.2, 30, DIM, "left"); const k = clamp01(n.share); x.fillStyle = "#1f2734"; x.fillRect(356, z + 14, 384, q * 0.40 - 28); x.fillStyle = n.active ? BEST : GOOD; x.fillRect(356, z + 14, 384 * k, q * 0.40 - 28); this.cell(268, z + q * 0.46, 238, q * 0.54, "AHEAD", gap(n.ahead), INK, q * 0.28); this.cell(518, z + q * 0.46, 238, q * 0.54, "BEHIND", gap(n.behind), INK, q * 0.28);
    write(x, "TYRES", 20, z - 2, 24, DIM, "left", FONT, 650); this.tyres(16, z + 18, 236, q - 18, n); this.cell(772, z, 236, q * 0.46, "LAP TIME", n.lap > 0 ? time(n.lap, 1) : "0:00.0", WARM, 46); this.cell(772, z + q * 0.52, 236, q * 0.48, "BEST", Number.isFinite(n.best) ? time(n.best) : "–:––.–––", BEST, 38);
  }
  private volt(n: Now, H: number): void {
    const x = this.x, G = "#3dffb0", low = n.race && n.share - n.plan < -0.02, E = low ? HOT : G; const top = n.race ? (n.share * VOLT.battery).toFixed(1) : String(VOLT.surge), level = n.race ? n.share : 1; write(x, top, 384, 148, 168, E, "right", FONT, 880); write(x, n.race ? "kWh" : "kW", 396, 182, 52, DIM, "left"); write(x, n.race ? "BATTERY" : "FULL POWER", 24, 34, 28, DIM, "left", FONT, 650);
    box(x, 20, 276, 984, 60, "#101a19", 12); x.fillStyle = E; x.fillRect(26, 282, 972 * clamp01(level), 48); if (n.race) { x.fillStyle = "#fff"; x.fillRect(24 + 972 * clamp01(n.plan), 266, 7, 80); }
    write(x, String(n.v), 1004, 112, 190, INK, "right", FONT, 850); write(x, n.unit, 1004, 214, 36, DIM, "right"); write(x, n.gear, 556, 112, 118, "#33413f", "center", FONT, 900);
    const mid = 512, p = n.kw / (n.kw > 0 ? VOLT.surge : VOLT.back), y = 362; box(x, 20, y, 984, 54, "#101418", 12); x.fillStyle = p > 0 ? (n.active ? BEST : WARM) : COLD; x.fillRect(Math.min(mid, mid + p * 480), y + 7, Math.abs(p) * 480, 40); x.fillStyle = "#fff"; x.fillRect(mid - 3, y - 4, 6, 62); write(x, `${n.kw} kW`, p > 0 ? 40 : 984, y + 29, 32, INK, p > 0 ? "left" : "right", MONO, 600);
    const z = 436, q = H - z - 14; this.cell(20, z, 184, q, "POS", n.race ? String(n.pos) : "–", INK, q * 0.5); this.cell(214, z, 212, q, "LAP", n.lapNo, INK, q * 0.42); this.cell(436, z, 330, q, "LAP TIME", n.lap > 0 ? time(n.lap, 1) : "0:00.0", G, q * 0.40); box(x, 776, z, 228, q, n.active ? "#4a1260" : "#10151f"); write(x, "SURGE", 790, z + 20, 22, DIM, "left", FONT, 650); for (let i = 0; i < 2; i++) box(x, 800 + i * 98, z + q * 0.40, 84, q * 0.42, i < n.count ? BEST : "#241a2c", 8);
  }
  private proto(n: Now, H: number): void {
    const x = this.x; this.bars(20, 14, 984, 56, n.rev, 32, [[0.55, "#ffffff"], [0.84, WARM], [1.1, HOT]]); const y = 86, h = 224; box(x, 372, y, 280, h, "#0d1119", 14); write(x, n.gear, 512, y + h / 2 + 8, 226, INK, "center", FONT, 900); write(x, String(n.v), 352, y + 74, 150, INK, "right", FONT, 850); write(x, n.unit, 352, y + 156, 32, DIM, "right"); write(x, n.race ? `P${n.pos}` : "–", 24, y + 200, 66, HOT, "left"); write(x, `L ${n.lapNo}`, 352, y + 200, 46, DIM, "right", MONO, 500);
    write(x, n.lap > 0 ? time(n.lap, 1) : "0:00.0", 1000, y + 56, 92, WARM, "right", MONO, 600); write(x, diff(n.delta), 1000, y + 136, 66, n.delta === null ? DIM : n.delta < 0 ? GOOD : HOT, "right", MONO, 600); write(x, n.last ? time(n.last) : "", 1000, y + 200, 42, DIM, "right", MONO, 500);
    const z = y + h + 14, q = H - z - 14; box(x, 20, z, 632, q * 0.40, "#10151f"); write(x, "HYBRID", 36, z + q * 0.2, 30, DIM, "left"); const k = clamp01(n.share); x.fillStyle = "#1f2734"; x.fillRect(160, z + 13, 478, q * 0.40 - 26); x.fillStyle = n.active ? "#fff" : k < 0.15 ? HOT : COLD; x.fillRect(160, z + 13, 478 * k, q * 0.40 - 26);
    this.cell(20, z + q * 0.46, 310, q * 0.54, "AHEAD", gap(n.ahead), INK, q * 0.30); this.cell(342, z + q * 0.46, 310, q * 0.54, "BEHIND", gap(n.behind), INK, q * 0.30); this.tyres(666, z, 338, q, n);
  }
  /** As wide as the bubble: speed on one side, time on the other, and in the middle what the two fans have left. It shrinks towards the centre from both sides. */
  private zenith(n: Now, H: number): void {
    const x = this.x, A = "#3df0ff", k = clamp01(n.share), C = n.active ? "#ffffff" : k < 0.12 ? HOT : A, y = 62, h = H - y - 12; this.bars(16, 10, 992, 38, n.rev, 48, [[0.6, A], [0.9, "#ffffff"], [1.1, HOT]]);
    write(x, String(n.v), 356, y + h * 0.36, h * 0.66, INK, "right", FONT, 880); write(x, n.unit, 20, y + h * 0.56, 30, DIM, "left"); write(x, n.race ? `P${n.pos}` : "–", 20, y + h * 0.86, h * 0.24, HOT, "left"); write(x, n.lapNo, 356, y + h * 0.86, h * 0.20, DIM, "right", MONO, 500);
    box(x, 380, y, 264, h, n.active ? "#0b3a44" : "#0a1119", 20); write(x, n.gear, 512, y + h * 0.34, h * 0.60, INK, "center", FONT, 900); x.fillStyle = "#18222e"; x.fillRect(396, y + h * 0.70, 232, h * 0.20); x.fillStyle = C; x.fillRect(512 - 116 * k, y + h * 0.70, 232 * k, h * 0.20); write(x, "FANS", 512, y + h * 0.805, h * 0.13, n.active || k > 0.3 ? "#06121a" : DIM, "center", FONT, 800);
    write(x, n.lap > 0 ? time(n.lap, 1) : "0:00.0", 1004, y + h * 0.20, h * 0.34, WARM, "right", MONO, 600); write(x, diff(n.delta), 1004, y + h * 0.54, h * 0.27, n.delta === null ? DIM : n.delta < 0 ? GOOD : HOT, "right", MONO, 600); this.tyres(664, y + h * 0.70, 150, h * 0.30, n, false); write(x, gap(n.ahead), 1004, y + h * 0.84, h * 0.20, INK, "right", MONO, 500);
  }
  /** A stopwatch with grey glass, the kind that gets lent out with the kart. */
  private kart(n: Now, H: number): void {
    const x = this.x, D = "#1b2218"; x.fillStyle = "#a9b59a"; x.fillRect(0, 0, 1024, H); x.fillStyle = "rgba(0,0,0,.05)"; for (let y = 0; y < H; y += 8) x.fillRect(0, y, 1024, 3); write(x, n.lap > 0 ? time(n.lap, 2) : "0:00.00", 512, H * 0.36, 210, D, "center", MONO, 700); write(x, `${n.v}`, 40, H * 0.79, 132, D, "left", MONO, 700); write(x, n.unit, 300, H * 0.84, 56, D, "left"); write(x, Number.isFinite(n.best) ? `BEST ${time(n.best, 2)}` : `LAP ${n.lapNo}`, 984, H * 0.81, 74, D, "right", MONO, 600);
  }
  /** Two clocks and a strip of paper, as it was when nobody had thought of screens: revs in the middle, speed beside them, the rest typed. */
  private round(n: Now, H: number): void {
    const x = this.x, CREAM = "#f1e9d2", cy = H / 2, a = (k: number): number => ((-225 + 270 * clamp01(k)) * Math.PI) / 180, clock = (cx: number, r: number, k: number, marks: number, name: (i: number) => string, red: number, what: string, sub: string): void => {
      x.fillStyle = "#c9ccd2"; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.fillStyle = "#0b0c0e"; x.beginPath(); x.arc(cx, cy, r - 8, 0, 7); x.fill(); x.lineWidth = 12; x.strokeStyle = HOT; x.beginPath(); x.arc(cx, cy, r - 20, a(red), a(1)); x.stroke();
      for (let i = 0; i <= marks * 2; i++) { const q = a(i / marks / 2), big = i % 2 === 0; x.strokeStyle = CREAM; x.lineWidth = big ? 6 : 3; x.beginPath(); x.moveTo(cx + Math.cos(q) * (r - 14), cy + Math.sin(q) * (r - 14)); x.lineTo(cx + Math.cos(q) * (r - (big ? 34 : 26)), cy + Math.sin(q) * (r - (big ? 34 : 26))); x.stroke(); if (big) write(x, name(i / 2), cx + Math.cos(q) * (r - 58), cy + Math.sin(q) * (r - 58) + 2, r * 0.17, CREAM, "center", FONT, 750); }
      write(x, what, cx, cy + r * 0.40, r * 0.13, DIM, "center", FONT, 650); write(x, sub, cx, cy + r * 0.64, r * 0.25, CREAM, "center", MONO, 600); const q = a(k); x.lineCap = "round"; x.strokeStyle = "#ff5a26"; x.lineWidth = 10; x.beginPath(); x.moveTo(cx - Math.cos(q) * 26, cy - Math.sin(q) * 26); x.lineTo(cx + Math.cos(q) * (r - 32), cy + Math.sin(q) * (r - 32)); x.stroke(); x.fillStyle = "#24262b"; x.beginPath(); x.arc(cx, cy, r * 0.12, 0, 7); x.fill();
    };
    x.fillStyle = "#15161a"; x.fillRect(0, 0, 1024, H); const top = n.unit === "km/h" ? 360 : 220, R = H / 2 - 6; clock(R * 0.92 + 8, R * 0.92, n.v / top, n.unit === "km/h" ? 9 : 11, (i) => String(n.unit === "km/h" ? i * 40 : i * 20), 1, n.unit, String(n.v)); clock(R * 2.92 + 10, R, n.rpm / 10000, 10, String, 0.95, "× 1000", n.gear);
    const px = R * 4 + 34, w = 1024 - px - 14, line = (y: number, h: number, name: string, v: string, size: number): void => { box(x, px, y, w, h, "#e9dfc3", 5); write(x, name, px + 14, y + h / 2 + 1, 20, "#7a705a", "left", FONT, 750); write(x, v, px + w - 14, y + h / 2 + 3, size, "#17181c", "right", MONO, 700); }, h = (H - 44) / 4;
    line(12, h, "PLACE", n.race ? String(n.pos) : "–", h * 0.62); line(18 + h, h, "LAP", n.lapNo, h * 0.52); line(24 + h * 2, h, "TIME", n.lap > 0 ? time(n.lap, 1) : "0:00.0", h * 0.46); line(30 + h * 3, h, "BEST", Number.isFinite(n.best) ? time(n.best, 1) : "–", h * 0.46);
  }
  /** Round instruments with a needle: oil, water, volts. */
  private dials(n: Now, dt: number): void {
    const x = this.x, want = [84 + n.rev * 34, 80 + n.rev * 24, 13.9 - n.rev * 0.3], D = [["OIL", 40, 160, 130], ["WATER", 40, 140, 115], ["VOLT", 9, 16, 15]] as const; this.gauges.forEach((_, i) => {
      const [name, lo, hi, red] = D[i % 3]!, v = (this.heat[i] = this.heat[i]! + (want[i]! - this.heat[i]!) * Math.min(1, dt * (i === 2 ? 3 : 0.12))), cx = i * 260 + 130, cy = this.H + 130, a = (k: number) => ((-225 + 270 * k) * Math.PI) / 180; x.fillStyle = "#0c0d10"; x.fillRect(i * 260, this.H, 260, 260); x.fillStyle = "#e9e6dc"; x.beginPath(); x.arc(cx, cy, 126, 0, 7); x.fill(); x.fillStyle = "#101216"; x.beginPath(); x.arc(cx, cy, 119, 0, 7); x.fill();
      x.lineWidth = 12; x.strokeStyle = HOT; x.beginPath(); x.arc(cx, cy, 106, a((red - lo) / (hi - lo)), a(1)); x.stroke(); for (let k = 0; k <= 10; k++) { const q = a(k / 10), r = k % 5 ? 96 : 86; x.strokeStyle = "#e9e6dc"; x.lineWidth = k % 5 ? 4 : 7; x.beginPath(); x.moveTo(cx + Math.cos(q) * r, cy + Math.sin(q) * r); x.lineTo(cx + Math.cos(q) * 112, cy + Math.sin(q) * 112); x.stroke(); }
      write(x, name, cx, cy + 62, 30, "#e9e6dc", "center", FONT, 750); write(x, v.toFixed(i === 2 ? 1 : 0), cx, cy + 94, 26, "#e9e6dc", "center", MONO, 500); const q = a(clamp((v - lo) / (hi - lo), 0, 1)); x.strokeStyle = "#ff7a2f"; x.lineWidth = 9; x.lineCap = "round"; x.beginPath(); x.moveTo(cx - Math.cos(q) * 22, cy - Math.sin(q) * 22); x.lineTo(cx + Math.cos(q) * 98, cy + Math.sin(q) * 98); x.stroke(); x.fillStyle = "#2a2d34"; x.beginPath(); x.arc(cx, cy, 15, 0, 7); x.fill();
    });
  }
  dispose(): void { this.tex.dispose(); }
}
