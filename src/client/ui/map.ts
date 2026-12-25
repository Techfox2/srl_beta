/** The map on the display. Either the whole circuit, or the road ahead: large, turned the way you go, with the next corner named and the lap as a small picture beside it. */
import { clamp, mod, smooth } from "../../sim/math.ts";
import type { Race } from "../../sim/race.ts";
import type { Track } from "../../sim/track.ts";
import { corners, next, reach, type Corner } from "./ahead.ts";
import { el } from "./dom.ts";

/** The road ahead has a strip above it for the sign. */
const SIZE = 420, TOP = 84, TALL = SIZE + TOP, CX = 210, CY = 338 + TOP, INK = "rgba(8,9,14,.75)", ROAD = "#e9e6df", TINT = ["#e9e6df", "#5cc2b0", "#fcf551", "#ff5a47"] as const, FONT = '"Archivo Variable", sans-serif';
export class RoadMap {
  readonly root = el("canvas", { class: "h-map", width: SIZE, height: SIZE }); private readonly t: Track; private readonly c: CanvasRenderingContext2D;
  /** The lap in world metres, in pieces of 128 samples with the middle and size of each. */ private readonly bits: { p: Path2D; x: number; z: number; r: number }[] = [];
  private readonly list: Corner[]; private readonly arcs: Path2D[]; private lane: Path2D | null = null; private lap = new Path2D(); private readonly fit: { k: number; x: number; z: number }; private readonly small: { p: Path2D; k: number; x: number; z: number };
  /** Direction of the map and metres it shows, both a little behind the truth, so that nothing jumps. */ private dir = NaN; private far = 420; private readonly fade: CanvasGradient;

  constructor(t: Track, v: Float64Array) {
    this.t = t; const c = (this.c = this.root.getContext("2d")!), b = t.bounds, w = Math.max(b.maxX - b.minX, b.maxZ - b.minZ), box = (size: number, room: number): { k: number; x: number; z: number } => { const k = room / w; return { k, x: size / 2 - ((b.minX + b.maxX) / 2) * k, z: size / 2 - ((b.minZ + b.maxZ) / 2) * k }; };
    const way = (from: number, to: number, step: number, at: (x: number, z: number) => [number, number] = (x, z) => [x, z]): Path2D => { const p = new Path2D(); for (let i = from; i < to + step; i += step) { const j = mod(Math.min(i, to), t.n); p.lineTo(...at(t.px[j]!, t.pz[j]!)); } return p; };
    this.fit = box(SIZE, 360); this.lap = way(0, t.n, 2, (x, z) => [x * this.fit.k + this.fit.x, z * this.fit.k + this.fit.z]); this.lap.closePath(); const s = box(112, 96); this.small = { ...s, p: way(0, t.n, 4, (x, z) => [x * s.k + s.x, z * s.k + s.z]) }; this.small.p.closePath();
    for (let i = 0; i < t.n; i += 128) { const e = Math.min(t.n, i + 128); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let q = i; q <= e; q++) { const j = q % t.n; x0 = Math.min(x0, t.px[j]!); x1 = Math.max(x1, t.px[j]!); z0 = Math.min(z0, t.pz[j]!); z1 = Math.max(z1, t.pz[j]!); } this.bits.push({ p: way(i, e, 2), x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 }); }
    this.list = corners(t, v); this.arcs = this.list.map((q) => way(Math.round(q.a / t.ds), Math.round((q.a + mod(q.b - q.a, t.length)) / t.ds), 1));
    if (t.pit) { const P = t.pit, l = (this.lane = new Path2D()); for (let u = P.a - 60; u <= P.c + 60; u += 10) { const i = mod(Math.round((P.s0 + u) / t.ds), t.n), d = P.side * smooth(P.a - 60, P.a - 10, u) * (1 - smooth(P.c + 10, P.c + 60, u)); this.off.push([i, d]); l.lineTo(t.px[i]! - t.tz[i]! * d * 24, t.pz[i]! + t.tx[i]! * d * 24); } }
    // Towards its edges the road runs out, so that nothing ends in a straight cut.
    const f = (this.fade = c.createRadialGradient(CX, 232 + TOP, 120, CX, 232 + TOP, 226)); f.addColorStop(0, "#000"); f.addColorStop(0.72, "#000"); f.addColorStop(1, "rgba(0,0,0,0)");
  }
  private readonly off: [number, number][] = [];
  private tall(h: number): void { if (this.root.height !== h) this.root.height = h; }

  /** The lap as a whole, north at the top. */
  whole(R: Race, me: number): void {
    this.tall(SIZE);
    const c = this.c, t = this.t, f = this.fit, x = (v: number) => v * f.k + f.x, z = (v: number) => v * f.k + f.z, dot = (a: number, b: number, r: number, fill: string, edge = ""): void => { c.beginPath(); c.arc(a, b, r, 0, 7); c.fillStyle = fill; c.fill(); if (edge) { c.strokeStyle = edge; c.stroke(); } };
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; c.clearRect(0, 0, SIZE, SIZE); c.lineJoin = "round"; c.lineCap = "butt"; c.strokeStyle = INK; c.lineWidth = 15; c.stroke(this.lap); c.strokeStyle = ROAD; c.lineWidth = 5; c.stroke(this.lap);
    if (this.off.length) { c.beginPath(); for (const [i, d] of this.off) c.lineTo(x(t.px[i]!) - t.tz[i]! * d * 11, z(t.pz[i]!) + t.tx[i]! * d * 11); c.lineWidth = 2.5; c.strokeStyle = R.st[me]!.pit.want ? "#fcf551" : "#9aa0b4"; c.stroke(); }
    c.fillStyle = "#fcf551"; c.fillRect(x(t.px[0]!) - 3, z(t.pz[0]!) - 9, 6, 18); for (const [i, q] of this.others(R, me)) dot(x(R.cars[i]!.p.x), z(R.cars[i]!.p.z), 8, q); c.lineWidth = 3; if (R.pace.phase && R.safety) dot(x(R.safety.p.x), z(R.safety.p.z), 11, "#ff9a1f", "#101219"); c.lineWidth = 4; dot(x(R.cars[me]!.p.x), z(R.cars[me]!.p.z), 13, "#d35faa", "#fff");
  }
  /** Who else is on the road, the leader last and in yellow. */
  private others(R: Race, me: number): [number, string][] { const out: [number, string][] = []; for (let q = R.order.length - 1; q >= 0; q--) { const i = R.order[q]!; if (R.st[i]!.out || i === me) continue; out.push([i, q === 0 ? "#fcf551" : R.entrants[i]!.ai ? "#9aa0b4" : "#75e8f1"]); } return out; }

  /** The road ahead. dt: seconds since the last picture. */
  ahead(R: Race, me: number, dt: number): void {
    this.tall(TALL);
    const c = this.c, t = this.t, v = R.cars[me]!, i = v.loc.i, n = next(this.list, v.loc.s, t.length), look = mod(i + Math.round((10 + v.speed * 0.35) / t.ds), t.n), want = Math.atan2(t.px[look]! - t.px[i]!, -(t.pz[look]! - t.pz[i]!)), fresh = Number.isNaN(this.dir) || dt > 1;
    if (fresh) this.dir = want; else this.dir += Math.atan2(Math.sin(want - this.dir), Math.cos(want - this.dir)) * (1 - Math.exp(-dt * 4)); const far = reach(v.speed, n?.left ?? 0); this.far = fresh ? far : this.far + (far - this.far) * (1 - Math.exp(-dt * 1.6));
    const k = (CY - TOP - 16) / this.far, si = Math.sin(this.dir), co = Math.cos(this.dir), { x: px, z: pz } = v.p, world = (): void => c.setTransform(co * k, -si * k, si * k, co * k, CX - (px * co + pz * si) * k, CY - (-px * si + pz * co) * k), to = (x: number, z: number): [number, number] => [CX + ((x - px) * co + (z - pz) * si) * k, CY + (-(x - px) * si + (z - pz) * co) * k];
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; c.clearRect(0, 0, SIZE, TALL); c.lineJoin = c.lineCap = "round"; world();
    // Everything near is there, quietly. The part that comes next lies on top of it.
    const wide = Math.max(9, 13 * k) / k, near = this.bits.filter((q) => Math.hypot(q.x - px, q.z - pz) < q.r + 330 / k); c.strokeStyle = INK; c.lineWidth = wide + 9 / k; for (const q of near) c.stroke(q.p); c.strokeStyle = "rgba(154,160,180,.5)"; c.lineWidth = wide * 0.72; for (const q of near) c.stroke(q.p);
    if (this.lane) { c.lineWidth = 4 / k; c.strokeStyle = R.st[me]!.pit.want ? "#fcf551" : "rgba(154,160,180,.8)"; c.stroke(this.lane); }
    c.beginPath(); c.moveTo(px, pz); for (let q = 4, m = Math.ceil((this.far * 1.5) / t.ds); q < m; q += 2) { const j = (i + q) % t.n; c.lineTo(t.px[j]!, t.pz[j]!); } c.strokeStyle = ROAD; c.lineWidth = wide; c.stroke();
    this.list.forEach((q, j) => { if (!q.kind) return; const d = mod(q.b - v.loc.s, t.length); if (d > this.far * 1.6) return; c.strokeStyle = TINT[q.kind]; c.stroke(this.arcs[j]!); });
    c.setTransform(1, 0, 0, 1, 0, 0); { const [x, z] = to(t.px[0]!, t.pz[0]!), a = Math.atan2(t.tz[0]!, t.tx[0]!) - this.dir; if (x > 0 && x < SIZE && z > TOP && z < TALL) { c.save(); c.translate(x, z); c.rotate(a); c.fillStyle = "#fcf551"; c.fillRect(-3, -(wide * k) / 2 - 5, 6, wide * k + 10); c.restore(); } }
    for (const [o, colour] of this.others(R, me)) { const [x, z] = to(R.cars[o]!.p.x, R.cars[o]!.p.z); if (x < 0 || z < TOP || x > SIZE || z > TALL) continue; c.beginPath(); c.arc(x, z, 9, 0, 7); c.fillStyle = colour; c.fill(); c.lineWidth = 3; c.strokeStyle = "#101219"; c.stroke(); }
    if (R.pace.phase && R.safety) { const [x, z] = to(R.safety.p.x, R.safety.p.z); c.beginPath(); c.arc(x, z, 12, 0, 7); c.fillStyle = "#ff9a1f"; c.fill(); c.lineWidth = 3; c.strokeStyle = "#101219"; c.stroke(); }
    c.globalCompositeOperation = "destination-in"; c.fillStyle = this.fade; c.fillRect(0, 0, SIZE, TALL); c.globalCompositeOperation = "source-over";
    // You: an arrow that points where the car points.
    { const q = v.q, fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)), a = Math.atan2(fx, -fz) - this.dir; c.save(); c.translate(CX, CY); c.rotate(a); c.beginPath(); c.moveTo(0, -23); c.lineTo(15, 16); c.lineTo(0, 8); c.lineTo(-15, 16); c.closePath(); c.lineWidth = 7; c.strokeStyle = "#fff"; c.lineJoin = "round"; c.stroke(); c.fillStyle = "#d35faa"; c.fill(); c.restore(); }
    // The lap in small, with you on it.
    { const s = this.small; c.save(); c.translate(SIZE - 114, TALL - 114); c.globalCompositeOperation = "destination-out"; c.beginPath(); c.arc(56, 56, 60, 0, 7); c.fillStyle = "rgba(0,0,0,.9)"; c.fill(); c.globalCompositeOperation = "source-over"; c.lineWidth = 9; c.strokeStyle = INK; c.stroke(s.p); c.lineWidth = 3; c.strokeStyle = "rgba(233,230,223,.85)"; c.stroke(s.p); c.beginPath(); c.arc(px * s.k + s.x, pz * s.k + s.z, 8, 0, 7); c.fillStyle = "#d35faa"; c.fill(); c.lineWidth = 3; c.strokeStyle = "#fff"; c.stroke(); c.restore(); }
    if (n) this.sign(n.corner, n.left);
  }
  /** Which way the next corner goes, how far round, and how far away it is. */
  private sign(q: Corner, left: number): void {
    const c = this.c, a = (clamp(q.turn, 28, 170) * Math.PI) / 180, r = 25, colour = TINT[q.kind], x0 = 40, y0 = 54; c.lineCap = "butt"; c.lineJoin = "round";
    // A bent arrow: up, round by as much as the road turns, and on.
    const dir = -q.side, up = 26, path = (): [number, number, number] => { c.beginPath(); c.moveTo(0, up); c.lineTo(0, 0); let x = 0, y = 0, h = 0; const steps = 14; for (let i = 1; i <= steps; i++) { h = (a * i) / steps; x = r * (1 - Math.cos(h)); y = -r * Math.sin(h); c.lineTo(dir * x, y); } x += Math.sin(h) * 6; y -= Math.cos(h) * 6; c.lineTo(dir * x, y); return [dir * x, y, h]; };
    c.save(); c.translate(dir > 0 ? x0 : x0 + 34, y0); c.lineWidth = 20; c.strokeStyle = INK; const [x, y, h] = path(); c.stroke(); c.lineWidth = 9; c.strokeStyle = colour; c.stroke(); c.translate(x, y); c.rotate(dir * h); c.beginPath(); c.moveTo(0, -17); c.lineTo(15, 5); c.lineTo(-15, 5); c.closePath(); c.lineWidth = 9; c.strokeStyle = INK; c.stroke(); c.fillStyle = colour; c.fill(); c.restore();
    const say = left < 1000 ? `${Math.max(0, Math.round(left / 10) * 10)}` : (left / 1000).toFixed(1), unit = left < 1000 ? "m" : "km"; c.textBaseline = "alphabetic"; c.textAlign = "left"; c.lineWidth = 9; c.strokeStyle = INK; c.font = `italic 850 46px ${FONT}`; const w = c.measureText(say).width; c.strokeText(say, 118, 62); c.fillStyle = "#f4f1ea"; c.fillText(say, 118, 62); c.font = `650 26px ${FONT}`; c.strokeText(unit, 126 + w, 62); c.fillText(unit, 126 + w, 62);
  }
}
