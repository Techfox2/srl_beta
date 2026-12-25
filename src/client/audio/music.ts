/**
 * The score. It is played live from a few patterns, so it can follow the race: tension opens the filters,
 * brings in drums and lead, and lets go again. One idea runs through all of it: three rising notes, for three stripes.
 */
import { clamp01 } from "../../sim/math.ts";
import { drum, space } from "./synth.ts";

export type Scene = "off" | "title" | "room" | "beam" | "quali" | "race" | "podium" | "loss" | "ending" | "fair";
interface Song { bpm: number; root: number; /** Semitone offsets of each bar's chord root, and chord quality. */ prog: [number, "min" | "maj" | "sus"][]; floor: number }
const CH = { min: [0, 3, 7, 10, 14], maj: [0, 4, 7, 11, 14], sus: [0, 5, 7, 10, 14] } as const;
const SONGS: Record<Exclude<Scene, "off">, Song> = {
  title: { bpm: 92, root: 38, prog: [[0, "min"], [-4, "maj"], [3, "maj"], [-2, "sus"]], floor: 0.3 }, room: { bpm: 72, root: 41, prog: [[0, "maj"], [-3, "min"], [5, "maj"], [-5, "sus"]], floor: 0 }, beam: { bpm: 120, root: 38, prog: [[0, "sus"], [0, "sus"]], floor: 0.3 },
  quali: { bpm: 126, root: 40, prog: [[0, "min"], [0, "min"], [-4, "maj"], [-2, "sus"]], floor: 0.25 }, race: { bpm: 138, root: 38, prog: [[0, "min"], [-4, "maj"], [-7, "min"], [-2, "maj"], [0, "min"], [3, "maj"], [-4, "maj"], [-5, "sus"]], floor: 0.35 },
  podium: { bpm: 112, root: 45, prog: [[0, "maj"], [5, "maj"], [-3, "min"], [-5, "maj"]], floor: 0.75 }, loss: { bpm: 66, root: 38, prog: [[0, "min"], [-4, "maj"], [-2, "sus"], [0, "min"]], floor: 0 }, ending: { bpm: 84, root: 43, prog: [[0, "maj"], [-5, "maj"], [-3, "min"], [5, "maj"]], floor: 0.45 },
  fair: { bpm: 176, root: 43, prog: [[0, "maj"], [-5, "maj"], [5, "maj"], [0, "maj"], [2, "min"], [0, "maj"], [-5, "maj"], [0, "maj"]], floor: 0.5 },
};
/** What the merry-go-round plays, three beats to a bar; 99 is a breath. */
const TURN = [[7, 12, 16, 14, 12, 11, 12, 9, 12, 7, 99, 7, 9, 14, 17, 16, 14, 12, 11, 14, 19, 12, 99, 99], [16, 19, 24, 23, 19, 14, 21, 17, 12, 16, 99, 12, 14, 17, 21, 19, 16, 12, 14, 11, 7, 12, 99, 99]] as const;
/** Each series has its own key and pace. */
const SERIES: Record<string, [number, number]> = { stock: [124, 40], cup: [132, 38], gt: [138, 41], "formula-oval": [146, 38], formula: [150, 38], volt: [128, 43], proto: [142, 36], zenith: [152, 37] };
const hz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

export class Music {
  private c: AudioContext; readonly out: GainNode; private rev: ConvolverNode; private wet: GainNode; private lp: BiquadFilterNode; private d: Record<string, AudioBuffer> = {}; scene: Scene = "off"; private song: Song = SONGS.title; private next = 0; private step = 0; private level = 0; target = 0; private delay: DelayNode;
  private bus: GainNode; private timer = 0; private car = "stock";
  constructor(c: AudioContext, dest: AudioNode) {
    this.c = c; this.out = c.createGain(); this.lp = c.createBiquadFilter(); this.lp.type = "lowpass"; this.lp.frequency.value = 18000; this.bus = c.createGain(); this.bus.connect(this.lp).connect(this.out).connect(dest);
    this.rev = c.createConvolver(); this.rev.buffer = space(c, 3.2, 0.72); this.wet = c.createGain(); this.wet.gain.value = 0.55; this.rev.connect(this.wet).connect(this.lp); this.delay = c.createDelay(1.5); const fb = c.createGain(); fb.gain.value = 0.36; const dl = c.createBiquadFilter(); dl.type = "lowpass"; dl.frequency.value = 2600; this.delay.connect(dl).connect(fb).connect(this.delay); dl.connect(this.bus); dl.connect(this.rev);
    for (const k of ["kick", "snare", "hat", "tom", "clap"] as const) this.d[k] = drum(c, k); this.timer = window.setInterval(() => this.run(), 40);
  }
  dispose(): void { clearInterval(this.timer); }
  play(scene: Scene, car?: string): void {
    if (car) this.car = car; if (scene === this.scene) return; const old = this.scene; this.scene = scene; if (scene === "off") { this.bus.gain.setTargetAtTime(0, this.c.currentTime, 0.4); return; }
    const s = { ...SONGS[scene] }; if (scene === "race" || scene === "quali") { const [b, r] = SERIES[this.car] ?? [138, 38]; s.bpm = scene === "race" ? b : b - 10; s.root = r; } this.song = s; this.step = 0; this.level = this.target = s.floor; this.next = this.c.currentTime + (old === "off" ? 0.1 : 0.35); this.bus.gain.cancelScheduledValues(this.c.currentTime); this.bus.gain.setTargetAtTime(0, this.c.currentTime, 0.1); this.bus.gain.setTargetAtTime(1, this.next - 0.05, 0.08); this.delay.delayTime.value = (60 / s.bpm) * 0.75;
  }
  /** Muffles everything, as if heard from the next room (pause menu, headset off). */
  muffle(on: boolean): void { this.lp.frequency.setTargetAtTime(on ? 520 : 18000, this.c.currentTime, 0.2); }
  private run(): void {
    if (this.scene === "off" || this.c.state !== "running") return; const now = this.c.currentTime, six = 60 / this.song.bpm / 4; if (this.next < now - 0.5) this.next = now + 0.05;
    this.level += (Math.max(this.song.floor, this.target) - this.level) * 0.02; while (this.next < now + 0.16) { this.beat(this.next, this.step, six); this.step++; this.next += six; }
  }
  private env(at: number, a: number, peak: number, dur: number, rel: number): GainNode { const g = this.c.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + a); g.gain.setTargetAtTime(0.0001, at + Math.max(a, dur), rel); return g; }
  private osc(type: OscillatorType, f: number, at: number, end: number, to: AudioNode, det = 0): void { const o = this.c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(to); o.start(at); o.stop(end); }
  private hit(k: string, at: number, v: number, rate = 1, rev = 0): void { const s = this.c.createBufferSource(); s.buffer = this.d[k]!; s.playbackRate.value = rate; const g = this.c.createGain(); g.gain.value = v; s.connect(g).connect(this.bus); if (rev) { const r = this.c.createGain(); r.gain.value = rev; g.connect(r).connect(this.rev); } s.start(at); }
  private pad(at: number, notes: number[], dur: number, v: number, cut: number): void { const f = this.c.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 0.8; f.frequency.setValueAtTime(cut * 0.5, at); f.frequency.linearRampToValueAtTime(cut, at + dur * 0.5); f.frequency.linearRampToValueAtTime(cut * 0.6, at + dur); const g = this.env(at, dur * 0.22, v, dur * 0.8, dur * 0.16); f.connect(g).connect(this.bus); g.connect(this.rev); for (const n of notes) { this.osc("sawtooth", hz(n), at, at + dur * 1.5, f, -7); this.osc("sawtooth", hz(n), at, at + dur * 1.5, f, 8); } }
  private pluck(at: number, n: number, dur: number, v: number, cut: number, type: OscillatorType = "sawtooth", send = 0.4): void { const f = this.c.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 5; f.frequency.setValueAtTime(Math.min(9000, cut * 3), at); f.frequency.setTargetAtTime(cut * 0.5, at, dur * 0.35); const g = this.env(at, 0.004, v, dur * 0.4, dur * 0.28); f.connect(g).connect(this.bus); if (send) { const s = this.c.createGain(); s.gain.value = send; g.connect(s); s.connect(this.delay); s.connect(this.rev); } this.osc(type, hz(n), at, at + dur * 2.2, f, 4); this.osc("square", hz(n), at, at + dur * 2.2, f, -5); }
  private bell(at: number, n: number, dur: number, v: number): void { const g = this.env(at, 0.012, v, 0.03, dur * 0.42); g.connect(this.bus); g.connect(this.rev); g.connect(this.delay); this.osc("sine", hz(n), at, at + dur * 3, g); const h = this.env(at, 0.003, v * 0.35, 0.02, dur * 0.12); h.connect(g); this.osc("triangle", hz(n + 12), at, at + dur, h, 3); }
  private bass(at: number, n: number, dur: number, v: number, cut: number): void { const f = this.c.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 7; f.frequency.setValueAtTime(cut * 2.4, at); f.frequency.setTargetAtTime(cut * 0.6, at, 0.06); const g = this.env(at, 0.004, v, dur * 0.65, 0.03); f.connect(g).connect(this.bus); this.osc("sawtooth", hz(n), at, at + dur + 0.2, f); this.osc("square", hz(n - 12), at, at + dur + 0.2, f, 3); }

  /** A pipe of a fairground organ, a little out of tune with its neighbour. */
  private pipe(at: number, n: number, dur: number, v: number): void { const g = this.env(at, 0.018, v, dur * 0.8, 0.05); g.connect(this.bus); const w = this.c.createGain(); w.gain.value = 0.5; g.connect(w).connect(this.rev); this.osc("triangle", hz(n), at, at + dur + 0.4, g, -6); this.osc("square", hz(n), at, at + dur + 0.4, (() => { const q = this.c.createGain(); q.gain.value = 0.22; q.connect(g); return q; })(), 7); this.osc("triangle", hz(n + 12), at, at + dur + 0.4, (() => { const q = this.c.createGain(); q.gain.value = 0.35; q.connect(g); return q; })(), 4); }
  private waltz(t: number, i: number, six: number): void { const k = i % 12, bar = Math.floor(i / 12), s = this.song, [off, q] = s.prog[bar % 8]!, C = CH[q], r = s.root + off; if (k % 4) return; const beat = k / 4, tune = TURN[Math.floor(bar / 8) % 4 === 3 ? 1 : Math.floor(bar / 8) % 2]!, n = tune[(bar % 8) * 3 + beat]!; if (!beat) { this.pipe(t, r - 12, six * 3.4, 0.11); this.hit("kick", t, 0.22, 1.1); } else { for (const c of [C[0], C[1], C[2]]) this.pipe(t, r + 12 + c, six * 1.5, 0.028); this.hit("hat", t, 0.13, 1.2); } if (n < 99) this.pipe(t, s.root + 24 + n, six * (tune[(bar % 8) * 3 + beat + 1] === 99 ? 7 : 3.5), 0.075); if (bar % 8 === 7 && beat === 2) this.hit("snare", t, 0.14, 1.2, 0.1); }
  private beat(t: number, i: number, six: number): void {
    if (this.scene === "fair") { this.waltz(t, i, six); return; }
    const s = this.song, L = clamp01(this.level), bar = Math.floor(i / 16), k = i % 16, [off, q] = s.prog[bar % s.prog.length]!, r = s.root + off, C = CH[q], up = r + 24, sc = this.scene, motif = [C[0], C[2], C[4]!] as const, h = (n: number) => ((Math.imul(i + n * 97, 2654435761) >>> 0) % 1000) / 1000;
    if (k === 0) this.pad(t, sc === "room" || sc === "loss" ? [r + 12, r + 12 + C[1], r + 12 + C[2], r + 12 + C[3]!] : [r + 12, r + 12 + C[2], r + 12 + C[3]!, r + 12 + C[4]!], six * 16, sc === "race" ? 0.022 + 0.012 * L : 0.036, 400 + 2300 * L);
    if (sc === "room") { if ([0, 3, 6, 10, 13].includes(k) && h(1) < 0.72) this.bell(t + h(2) * 0.02, up + C[Math.floor(h(3) * 5)]! + (h(4) < 0.2 ? 12 : 0), 1.1, 0.055); if (k === 0) this.bell(t, r + 12, 2.2, 0.07); if (bar % 4 === 3 && k >= 8 && k % 2 === 0 && k < 14) this.bell(t, up + 12 + motif[(k - 8) / 2]!, 1.4, 0.05); return; }
    if (sc === "loss") { if (k === 0 || k === 8) this.bell(t, up + C[Math.floor(h(5) * 4)]!, 2.4, 0.06); if (k === 0) this.bell(t, r, 3, 0.09); return; }
    if (sc === "beam") { this.pluck(t, r + 24 + C[i % 5]! + 12 * Math.floor((i % 20) / 10), six * 1.2, 0.04 + 0.05 * Math.min(1, i / 48), 500 + i * 70, "sawtooth", 0.6); if (k % 4 === 0) this.hit("tom", t, 0.3 + Math.min(0.5, i / 90), 0.8 + (i % 32) / 60, 0.3); return; }
    const driving = sc === "race" || sc === "quali", big = sc === "podium" || sc === "ending";
    // Bass and drums.
    if (driving) { const acc = k % 4 === 0 ? 1 : k % 2 ? 0.55 : 0.8; if (k % 4 !== 0 || L < 0.45) this.bass(t, r + (k === 14 && L > 0.5 ? C[2] : k === 7 && L > 0.7 ? 12 : 0), six * 0.85, 0.2 * acc, 170 + 950 * L * (0.6 + 0.4 * acc)); }
    else if (big) { if (k % 2 === 0) this.bass(t, r + (k === 12 ? C[2] : 0), six * 1.7, 0.17, 300 + 500 * L); } else if (k % 8 === 0) this.bass(t, r, six * 6, 0.16, 200 + 300 * L);
    if (driving || big) { if (k % 4 === 0 && L > 0.22) this.hit("kick", t, 0.55 + 0.25 * L); if ((k === 4 || k === 12) && L > 0.42) { this.hit("snare", t, 0.3 + 0.18 * L, 1, 0.16); if (L > 0.75) this.hit("clap", t, 0.26, 1, 0.2); } if (L > 0.3 && k % 2 === 0) this.hit("hat", t, k % 4 === 2 ? 0.3 * L + 0.08 : 0.12); if (L > 0.62 && k % 2) this.hit("hat", t, 0.11 * L, 1.15); if (bar % 8 === 7 && k >= 10 && L > 0.4) this.hit("tom", t, 0.34, 1.5 - (k - 10) * 0.12, 0.2); }
    else if (sc === "title" && L > 0.25) { if (k === 0) this.hit("kick", t, 0.5, 0.9, 0.2); if (k === 10) this.hit("kick", t, 0.32, 0.9); if (k === 8) this.hit("snare", t, 0.16, 0.8, 0.5); }
    // Arpeggio: opens with tension.
    const arp = [0, 2, 4, 1, 3, 2, 4, 0]; if (driving ? L > 0.3 : sc === "title" || big) { const on = driving ? (L > 0.6 ? true : k % 2 === 0) : k % 2 === 0; if (on) this.pluck(t, up + C[arp[i % 8]!]! + (driving && L > 0.8 && k % 8 > 5 ? 12 : 0), six * 1.1, (driving ? 0.03 : 0.04) * (0.6 + 0.6 * L), 500 + 2800 * L * L, "sawtooth", 0.35); }
    // The three stripes.
    const say = driving ? L > 0.55 && bar % 4 === 2 : bar % 2 === 1; if (say && (k === 0 || k === 3 || k === 6)) { const n = up + 12 + motif[k / 3]!; if (driving) this.pluck(t, n, six * (k === 6 ? 7 : 2.6), 0.075 + 0.04 * L, 2600 + 1600 * L, "square", 0.6); else this.bell(t, n, k === 6 ? 2.6 : 1, 0.1); } if (big && k % 8 === 4 && h(8) < 0.6) this.bell(t, up + 12 + C[Math.floor(h(9) * 4)]!, 1.1, 0.06);
  }
}
