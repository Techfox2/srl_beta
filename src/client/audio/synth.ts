/** Sounds made from arithmetic at load time. No samples: engines are rendered cylinder by cylinder. */
import { rng } from "../../sim/math.ts";

export const SR = 32000;
/** Says once that something is new, up or down: the gear, for the click of the lever. */
export class Change<T> { private now: T; constructor(now: T) { this.now = now; } to(x: T): boolean { if (x === this.now) return false; this.now = x; return true; } }
interface Voice { cyl: number; /** Uneven firing gives the V8 its burble. */ uneven: number; res: [number, number, number][]; crack: number; hiss: number; low: number; top: number; whine: number; drive: number }
/** Exhaust and intake resonances: [frequency Hz, decay ms, level]. */
export const ENGINES: Record<string, Voice> = {
  stock: { cyl: 8, uneven: 0.42, res: [[72, 26, 1], [148, 16, 0.8], [310, 8, 0.5], [820, 3, 0.35]], crack: 0.5, hiss: 0.06, low: 1100, top: 9200, whine: 0, drive: 2.6 },
  cup: { cyl: 6, uneven: 0.12, res: [[118, 15, 0.9], [265, 9, 1], [640, 5, 0.6], [1500, 2, 0.4]], crack: 0.42, hiss: 0.08, low: 1100, top: 8700, whine: 0.05, drive: 2.2 },
  gt: { cyl: 8, uneven: 0.16, res: [[88, 20, 1], [190, 12, 0.9], [430, 6, 0.55], [1100, 2.4, 0.3]], crack: 0.34, hiss: 0.1, low: 1200, top: 7700, whine: 0.16, drive: 2.2 },
  formula: { cyl: 6, uneven: 0.03, res: [[210, 9, 0.8], [460, 6, 1], [980, 3.4, 0.7], [2300, 1.5, 0.45]], crack: 0.5, hiss: 0.07, low: 3500, top: 12800, whine: 0.2, drive: 2 },
  proto: { cyl: 4, uneven: 0.26, res: [[128, 13, 0.9], [285, 8, 1], [640, 4.6, 0.65], [1550, 2, 0.4]], crack: 0.46, hiss: 0.12, low: 1600, top: 9200, whine: 0.34, drive: 2.3 },
  shadow: { cyl: 12, uneven: 0.02, res: [[165, 11, 0.85], [350, 7, 1], [790, 4, 0.75], [1950, 1.7, 0.5]], crack: 0.44, hiss: 0.05, low: 1100, top: 9500, whine: 0.03, drive: 2.1 },
  // A turbine: no bangs to count any more, a howl with a storm behind it.
  zenith: { cyl: 5, uneven: 0, res: [[340, 9, 0.5], [770, 6, 0.9], [1480, 3.6, 1], [2900, 1.8, 0.6]], crack: 0.12, hiss: 0.62, low: 2600, top: 15000, whine: 0.95, drive: 1.5 },
  kart: { cyl: 1, uneven: 0, res: [[92, 26, 1], [205, 13, 0.75], [470, 6, 0.45], [1250, 2.2, 0.3]], crack: 0.55, hiss: 0.05, low: 1700, top: 6300, whine: 0, drive: 2.4 },
};
ENGINES["formula-oval"] = ENGINES.formula!;

/** One seamless loop at a fixed crank speed. */
export function engineLoop(ctx: BaseAudioContext, e: Voice, rpm: number, load: boolean): AudioBuffer {
  const cycle = 120 / rpm, cycles = Math.max(6, Math.round(0.75 / cycle)), n = Math.round(cycles * cycle * SR), out = new Float32Array(n), r = rng(Math.round(rpm) + e.cyl), per = n / cycles;
  const irN = Math.min(Math.round(SR * 0.05), n), ir = new Float32Array(irN); for (const [f, d, a] of e.res) for (let i = 0; i < irN; i++) ir[i]! += a * Math.exp(-i / SR / (d / 1000)) * Math.sin((2 * Math.PI * f * i) / SR); for (let i = 0; i < 90; i++) ir[i]! += (r() - 0.5) * e.crack * (1 - i / 90) * (load ? 2 : 0.8);
  // Each cylinder has its own strength and pipe length; every bang differs a little from the last.
  const cy = Array.from({ length: e.cyl }, (_, i) => ({ t: (i + (i % 4 === 1 || i % 4 === 2 ? e.uneven * 0.5 : 0) + (r() - 0.5) * 0.04) / e.cyl, a: 1 + (r() - 0.5) * 0.5 * (e.uneven + 0.1) }));
  for (let c = 0; c < cycles; c++) for (const q of cy) { const at = Math.floor((c + q.t) * per + (r() - 0.5) * per * 0.003), a = q.a * (0.86 + r() * 0.28) * (load ? 1 : 0.55 + (r() < 0.06 ? 1.1 : 0)); for (let i = 0; i < irN; i++) out[(at + i) % n]! += ir[i]! * a; }
  let h = 0, peak = 0; for (let i = 0; i < n; i++) { h += (r() - 0.5 - h) * 0.45; out[i]! += h * e.hiss * (load ? 4 : 2); } let dc = 0; for (const v of out) dc += v / n; for (let i = 0; i < n; i++) { out[i] = Math.tanh((out[i]! - dc) * e.drive * 0.34); peak = Math.max(peak, Math.abs(out[i]!)); }
  const b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0); for (let i = 0; i < n; i++) o[i] = (out[i]! / peak) * 0.8; return b;
}
/** The electric car: gear mesh and inverter tones, rendered at full motor speed and pitched down. */
export function motorLoop(ctx: BaseAudioContext): AudioBuffer { const n = SR, b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0), t: [number, number][] = [[380, 0.5], [760, 0.4], [1140, 0.7], [1530, 0.35], [2280, 0.6], [3420, 0.25], [4560, 0.32], [6080, 0.12]]; for (let i = 0; i < n; i++) { let v = 0; const w = 1 + 0.12 * Math.sin((2 * Math.PI * 7 * i) / n); for (const [f, a] of t) v += a * Math.sin((2 * Math.PI * f * i) / n) * w; o[i] = Math.tanh(v * 0.55) * 0.7; } return b; }
export function noise(ctx: BaseAudioContext, sec: number, colour = 0): AudioBuffer { const n = Math.round(sec * SR), b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0), r = rng(9); let l = 0; for (let i = 0; i < n; i++) { const w = r() * 2 - 1; l += (w - l) * (colour ? 0.02 + 0.2 * (1 - colour) : 1); o[i] = colour ? l * (2 + colour * 4) : w; } const f = Math.round(0.05 * SR); for (let i = 0; i < f; i++) { const k = i / f; o[i] = o[i]! * k + o[n - f + i]! * (1 - k); } return b; }
/** Metal: a thump, a burst, and a cluster of ringing panels. */
export function crash(ctx: BaseAudioContext, seed: number, heavy: number): AudioBuffer {
  const sec = 0.35 + heavy * 1.1, n = Math.round(sec * SR), b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0), r = rng(seed), m = Array.from({ length: 16 }, () => [160 + r() ** 1.6 * 4200, 0.02 + r() * 0.16 * heavy, r() * 0.4, r() * 6.28] as const), late = Array.from({ length: Math.round(heavy * 14) }, () => [0.04 + r() * sec * 0.7, 800 + r() * 5200, r() * 0.3] as const);
  let l = 0; for (let i = 0; i < n; i++) { const t = i / SR; l += ((r() * 2 - 1) - l) * (0.12 + 0.6 * Math.exp(-t * 18)); let v = l * Math.exp(-t * (9 - heavy * 5)) * 1.6 + Math.sin(2 * Math.PI * (48 + 70 * Math.exp(-t * 30)) * t) * Math.exp(-t * 11) * 1.4 * heavy; for (const [f, d, a, p] of m) v += Math.sin(2 * Math.PI * f * t + p) * Math.exp(-t / d) * a; for (const [s, f, a] of late) if (t > s) v += Math.sin(2 * Math.PI * f * (t - s)) * Math.exp(-(t - s) * 60) * a; o[i] = Math.tanh(v * 1.2) * 0.9; } return b;
}
/** A wheel gun: the air motor winds up, the hammer bites. Loosening ends in a free spin, tightening in slower, heavier blows. */
export function wheelGun(ctx: BaseAudioContext, seed: number, tight: boolean): AudioBuffer {
  const sec = tight ? 0.62 : 0.46, n = Math.round(sec * SR), b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0), r = rng(seed), ring = [1850, 2710, 3980, 5230].map((f) => f * (0.94 + r() * 0.12)), from = tight ? 0.13 : 0.04, to = tight ? 0.52 : 0.27; let ph = 0, l = 0, beat = 0, hit = -1, k = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, w = r() * 2 - 1, spin = tight ? 520 * Math.min(1, t / 0.09) * (t < from ? 1 : 0.62) : 380 + 420 * Math.min(1, t / 0.3); ph += spin / SR; l += (w - l) * 0.45; if (t >= from && t < to) { beat += (tight ? 34 - 12 * ((t - from) / (to - from)) : 40) / SR; if (beat >= 1) { beat -= 1; hit = t; k++; } }
    const env = Math.min(1, t / 0.012) * Math.min(1, (sec - t) / 0.07); let v = ((ph % 1) - 0.5) * 0.30 + (w - l) * 0.34; if (hit >= 0) { const q = t - hit; v += l * Math.exp(-q * 190) * 1.5; ring.forEach((f, j) => { v += Math.sin(2 * Math.PI * f * q + k * 1.7) * Math.exp(-q * (95 + j * 40)) * (0.42 - j * 0.07); }); v += Math.sin(2 * Math.PI * 135 * q) * Math.exp(-q * 70) * 0.7; } o[i] = Math.tanh(v * 1.15) * env * 0.85;
  } return b;
}
/** Air into the jacks, and the car going up; or let out, and the car coming down on four tyres. */
export function airJack(ctx: BaseAudioContext, down: boolean): AudioBuffer {
  const sec = down ? 0.55 : 0.5, n = Math.round(sec * SR), b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0), r = rng(down ? 41 : 43); let l = 0, h = 0; for (let i = 0; i < n; i++) { const t = i / SR, w = r() * 2 - 1; l += (w - l) * 0.5; h += (w - h) * 0.06; const land = t - (down ? 0.2 : 0.13), air = (w - l) * (down ? Math.exp(-t * 7) : Math.min(1, t / 0.02) * Math.exp(-Math.max(0, t - 0.12) * 16)) * 0.55; let v = air; if (land > 0) v += Math.sin(2 * Math.PI * (down ? 58 + 40 * Math.exp(-land * 30) : 96) * land) * Math.exp(-land * (down ? 15 : 30)) * (down ? 1.5 : 0.8) + h * 6 * Math.exp(-land * 32) * (down ? 1 : 0.4) + Math.sin(2 * Math.PI * 1240 * land) * Math.exp(-land * 60) * 0.25; o[i] = Math.tanh(v) * 0.9 * Math.min(1, (sec - t) / 0.03); } return b;
}
/** A starter motor turning over an engine that does not want to yet: a whine with every compression in it. */
export function starterMotor(ctx: BaseAudioContext): AudioBuffer {
  const sec = 0.62, n = Math.round(sec * SR), b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0), r = rng(77); let ph = 0, l = 0, beat = 0; for (let i = 0; i < n; i++) { const t = i / SR, up = Math.min(1, t / 0.12); beat += (7 + 5 * up) / SR; const k = 0.5 + 0.5 * Math.cos(2 * Math.PI * beat), f = (150 + 190 * up) * (1 - 0.24 * k); ph += f / SR; l += (r() * 2 - 1 - l) * 0.22; const saw = (ph % 1) - 0.5, mesh = Math.sin(2 * Math.PI * ph * 7.3) * 0.22; o[i] = Math.tanh((saw * 0.8 + mesh + l * (0.5 + 1.1 * k)) * (0.45 + 0.75 * k)) * 0.75 * Math.min(1, t / 0.01) * Math.min(1, (sec - t) / 0.05); } return b;
}
export function space(ctx: BaseAudioContext, sec: number, dark: number): AudioBuffer { const n = Math.round(sec * ctx.sampleRate), b = ctx.createBuffer(2, n, ctx.sampleRate), r = rng(31); for (let c = 0; c < 2; c++) { const o = b.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += ((r() * 2 - 1) - l) * (1 - dark * (0.4 + 0.6 * t)); o[i] = l * (1 - t) ** 2.6; } } return b; }
export function drum(ctx: BaseAudioContext, kind: "kick" | "snare" | "hat" | "tom" | "clap"): AudioBuffer {
  const len = { kick: 0.42, snare: 0.26, hat: 0.07, tom: 0.4, clap: 0.24 }[kind], n = Math.round(len * SR), b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0), r = rng(kind.length * 7); let ph = 0, l = 0, hp = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, w = r() * 2 - 1; let v = 0; if (kind === "kick") { ph += (2 * Math.PI * (44 + 150 * Math.exp(-t * 42))) / SR; v = Math.sin(ph) * Math.exp(-t * 8.5) * 1.25 + w * Math.exp(-t * 260) * 0.35; } else if (kind === "tom") { ph += (2 * Math.PI * (88 + 90 * Math.exp(-t * 20))) / SR; v = Math.sin(ph) * Math.exp(-t * 9) + w * 0.1 * Math.exp(-t * 40); } else if (kind === "snare") { ph += (2 * Math.PI * (178 + 80 * Math.exp(-t * 40))) / SR; l += (w - l) * 0.75; v = Math.sin(ph) * Math.exp(-t * 26) * 0.7 + (w - l * 0.4) * Math.exp(-t * 17) * 0.62; } else if (kind === "clap") { const e = Math.exp(-t * 24) + (t < 0.03 ? Math.exp(-((t * 100) % 1) * 5) : 0); l += (w - l) * 0.5; v = (w - l) * e * 0.8; } else { hp = w - l; l = w; v = hp * Math.exp(-t * 75) * 0.5; } o[i] = Math.tanh(v * 1.15); } return b;
}

/** Voices recorded once (tools/crowd.ts) as an endless loop: the end is laid over the beginning, so that nobody hears where it starts again. */
export function endless(ctx: BaseAudioContext, b: AudioBuffer, sec = 0.6): AudioBuffer {
  const d = b.getChannelData(0), tail = Math.round(sec * b.sampleRate), n = d.length - tail, q = ctx.createBuffer(1, n, b.sampleRate), o = q.getChannelData(0); for (let i = 0; i < n; i++) { const k = i < tail ? i / tail : 1; o[i] = d[i]! * Math.sqrt(k) + (i < tail ? d[n + i]! * Math.sqrt(1 - k) : 0); } return q;
}
/** A can of gas with a trumpet on it. */
export function airHorn(ctx: BaseAudioContext): AudioBuffer { const n = Math.round(1.15 * SR), b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0); let l = 0; const p = [0, 0, 0]; for (let i = 0; i < n; i++) { const t = i / SR, env = Math.min(1, t / 0.03) * Math.min(1, (1.15 - t) / 0.12), bend = 1 - 0.05 * Math.exp(-t * 30); let v = 0; [466, 554, 470].forEach((f, k) => { p[k] = (p[k]! + (f * bend) / SR) % 1; v += p[k]! < 0.3 ? 1 : -0.43; }); l += (v - l) * 0.5; o[i] = Math.tanh(l * 0.9) * env * 0.6; } return b; }
/** Four blades and a small turbine, one turn after the other. */
export function rotorLoop(ctx: BaseAudioContext): AudioBuffer { const beats = 18, per = Math.round(SR / 14.5), n = beats * per, b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0), r = rng(12); let l = 0, m = 0; for (let i = 0; i < n; i++) { const t = (i % per) / SR, w = r() * 2 - 1; l += (w - l) * 0.10; m += (w - m) * 0.4; const e = Math.exp(-t * 46); o[i] = Math.tanh(Math.sin(2 * Math.PI * (46 + 60 * Math.exp(-t * 60)) * t) * e * 1.5 + l * e * 5 + l * 0.7 + (m - l) * 0.05 + Math.sin((2 * Math.PI * 640 * i) / SR) * 0.035) * 0.6; } return b; }
