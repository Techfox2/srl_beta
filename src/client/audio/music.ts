/**
 * The score. It is played live from a few patterns, so it can follow the race: tension opens the filters,
 * brings in drums and lead, and lets go again. One idea runs through all of it: three rising notes, for three stripes.
 * Nine pieces are programmed here, twelve more are written down in `pieces.ts`. Where a scene has several, they take turns.
 */
import { clamp01 } from "../../sim/math.ts";
import { CH, deep, hand, hard, PIECES, step, struck, tone, type Piece, type Quality, type Written } from "./pieces.ts";
import { drum, noise, space } from "./synth.ts";

export type Scene = "off" | "title" | "room" | "beam" | "quali" | "race" | "podium" | "loss" | "ending" | "fair";
type Old = Exclude<Scene, "off">;
export type Tune = Old | Written;
/** What a race is like. Rain has a piece of its own, which begins; at night there is one more in the row. */
export interface Air { night?: boolean; wet?: boolean; /** How many races there were before this one: it says whose turn it is, so the first of all begins with the first piece, and whoever starts again hears the same. */ turn?: number }
/** The pieces of a scene, in the order they take turns: from one time to the next, and after so many bars. */
export const SETS: Partial<Record<Scene, readonly Tune[]>> = { title: ["title", "dry", "paddock", "parc"], room: ["room", "nine"], quali: ["quali", "limits"], race: ["race", "slip", "brake", "blue"], podium: ["podium", "floor"] };
const LONG: Partial<Record<Tune, number>> = { title: 48, room: 32, quali: 64, race: 80, podium: 64 };
interface Song { bpm: number; root: number; /** Semitone offsets of each bar's chord root, and chord quality. */ prog: readonly (readonly [number, Quality])[]; floor: number }
const SONGS: Record<Old, Song> = {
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
/** A piece that follows a race: key and pace come from the series, and tension decides who plays. */
const races = (p: Piece): boolean => p.pace !== undefined || p.lift !== undefined;

const setOf = (scene: Scene, air: Air): readonly Tune[] => { const s = SETS[scene] ?? (scene === "off" ? [] : [scene]); return scene === "race" && air.night ? [...s, "stint"] : s; };

export class Music {
  private c: AudioContext; readonly out: GainNode; private rev: ConvolverNode; private wet: GainNode; private lp: BiquadFilterNode; private d: Record<string, AudioBuffer> = {}; scene: Scene | "own" = "off"; private song: Song = SONGS.title; private next = 0; private step = 0; private level = 0; target = 0; private delay: DelayNode;
  private bus: GainNode; private timer = 0; private car = "stock"; /** What is playing, and what waits for the end of the bar. */ private tune: Tune = "title"; private piece: Piece | null = null; private due: Tune | null = null; private turns: Partial<Record<Scene, number>> = {}; private sky: Air = {};
  /** Chords go through here, so that they can make room for the kick. */ private duck: GainNode; private to: AudioNode; private air: AudioBuffer; private was = { n: 0, end: -1 };
  constructor(c: AudioContext, dest: AudioNode) {
    this.c = c; this.out = c.createGain(); this.lp = c.createBiquadFilter(); this.lp.type = "lowpass"; this.lp.frequency.value = 18000; this.bus = c.createGain(); this.bus.connect(this.lp).connect(this.out).connect(dest);
    this.rev = c.createConvolver(); this.rev.buffer = space(c, 3.2, 0.72); this.wet = c.createGain(); this.wet.gain.value = 0.55; this.rev.connect(this.wet).connect(this.lp); this.delay = c.createDelay(1.5); const fb = c.createGain(); fb.gain.value = 0.36; const dl = c.createBiquadFilter(); dl.type = "lowpass"; dl.frequency.value = 2600; this.delay.connect(dl).connect(fb).connect(this.delay); dl.connect(this.bus); dl.connect(this.rev);
    this.duck = c.createGain(); this.duck.connect(this.bus); this.to = this.bus; this.air = noise(c, 2.1);
    for (const k of ["kick", "snare", "hat", "tom", "clap"] as const) this.d[k] = drum(c, k); this.timer = window.setInterval(() => this.run(), 40);
  }
  dispose(): void { clearInterval(this.timer); }
  play(scene: Scene, car?: string, air: Air = {}): void {
    if (car) this.car = car; if (scene === this.scene) return; const old = this.scene; this.scene = scene; if (scene === "off") { this.bus.gain.setTargetAtTime(0, this.c.currentTime, 0.4); return; }
    this.sky = air; const set = setOf(scene, air), n = (scene === "title" || scene === "room" ? null : air.turn) ?? this.turns[scene] ?? 0, wet = scene === "race" && !!air.wet; this.turns[scene] = wet ? n : n + 1; this.begin(wet ? "rain" : set[n % set.length]!, old === "off");
  }
  /** One piece and no other, over and over: somebody picked it. The written ones then play with the whole band, as there's no race to tell them when. */
  only(tune: Tune, car?: string): void { if (car) this.car = car; const old = this.scene; this.scene = "own"; this.begin(tune, old === "off"); if (this.piece) this.level = this.target = 0.7; }
  /** The last lap has its own piece. It comes in with the next bar. */
  last(): void { if (this.scene === "race") this.due = "last"; }
  private begin(tune: Tune, silent: boolean): void { this.next = this.c.currentTime + (silent ? 0.1 : 0.35); this.choose(tune); this.level = this.target = this.song.floor; this.bus.gain.cancelScheduledValues(this.c.currentTime); this.bus.gain.setTargetAtTime(0, this.c.currentTime, 0.1); this.bus.gain.setTargetAtTime(1, this.next - 0.05, 0.08); }
  private choose(tune: Tune): void {
    const w: Piece | null = tune in PIECES ? PIECES[tune as Written] : null, [b, r] = SERIES[this.car] ?? [138, 38], s: Song = w ? { bpm: w.bpm, root: w.root, prog: w.prog, floor: races(w) ? 0.35 : 0.5 } : { ...SONGS[tune as Old] };
    if (tune === "race" || tune === "quali") { s.bpm = tune === "race" ? b : b - 10; s.root = r; } else if (w && races(w)) { if (w.pace) s.bpm = Math.round(b * w.pace); s.root = r + (w.lift ?? 0); }
    this.tune = tune; this.piece = w; this.song = s; this.due = null; this.step = 0; this.was.end = -1; this.to = w?.pump ? this.duck : this.bus; this.duck.gain.cancelScheduledValues(this.next); this.duck.gain.setValueAtTime(1, this.next); this.delay.delayTime.setValueAtTime((60 / s.bpm) * 0.75, this.next);
  }
  /** At the end of a bar: is it another one's turn? */
  private follow(): void {
    if (this.due) { this.choose(this.due); this.splash(this.next, 0.16); return; } const scene = this.scene; if (scene === "own" || this.tune === "last") return; const set = setOf(scene, this.sky); if (set.length < 2 || this.step < 16 * (this.piece ? this.piece.form.length * 8 : (LONG[this.tune] ?? 64))) return;
    const at = set.indexOf(this.tune), n = at < 0 ? (this.turns[scene] ?? 0) : at + 1; this.turns[scene] = n + 1; /* A breath in between, but not while somebody is racing. */ if (scene !== "race" && scene !== "quali") this.next += 1.1; this.choose(set[n % set.length]!);
  }
  /** Muffles everything, as if heard from the next room (pause menu, headset off). */
  muffle(on: boolean): void { this.lp.frequency.setTargetAtTime(on ? 520 : 18000, this.c.currentTime, 0.2); }
  private run(): void {
    if (this.scene === "off" || this.c.state !== "running") return; const now = this.c.currentTime; if (this.next < now - 0.5) this.next = now + 0.05;
    this.level += (Math.max(this.song.floor, this.target) - this.level) * 0.02; while (this.next < now + 0.16) { const six = 60 / this.song.bpm / 4; this.beat(this.next, this.step, six); this.step++; this.next += six; if (this.step % 16 === 0) this.follow(); }
  }
  private env(at: number, a: number, peak: number, dur: number, rel: number): GainNode { const g = this.c.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + a); g.gain.setTargetAtTime(0.0001, at + Math.max(a, dur), rel); return g; }
  private osc(type: OscillatorType, f: number, at: number, end: number, to: AudioNode, det = 0): void { const o = this.c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(to); o.start(at); o.stop(end); }
  private hit(k: string, at: number, v: number, rate = 1, rev = 0): void { const s = this.c.createBufferSource(); s.buffer = this.d[k]!; s.playbackRate.value = rate; const g = this.c.createGain(); g.gain.value = v; s.connect(g).connect(this.bus); if (rev) { const r = this.c.createGain(); r.gain.value = rev; g.connect(r).connect(this.rev); } s.start(at); }
  private pad(at: number, notes: number[], dur: number, v: number, cut: number): void { const f = this.c.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 0.8; f.frequency.setValueAtTime(cut * 0.5, at); f.frequency.linearRampToValueAtTime(cut, at + dur * 0.5); f.frequency.linearRampToValueAtTime(cut * 0.6, at + dur); const g = this.env(at, dur * 0.22, v, dur * 0.8, dur * 0.16); f.connect(g).connect(this.to); g.connect(this.rev); for (const n of notes) { this.osc("sawtooth", hz(n), at, at + dur * 1.5, f, -7); this.osc("sawtooth", hz(n), at, at + dur * 1.5, f, 8); } }
  private pluck(at: number, n: number, dur: number, v: number, cut: number, type: OscillatorType = "sawtooth", send = 0.4): void { const f = this.c.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 5; f.frequency.setValueAtTime(Math.min(9000, cut * 3), at); f.frequency.setTargetAtTime(cut * 0.5, at, dur * 0.35); const g = this.env(at, 0.004, v, dur * 0.4, dur * 0.28); f.connect(g).connect(this.to); if (send) { const s = this.c.createGain(); s.gain.value = send; g.connect(s); s.connect(this.delay); s.connect(this.rev); } this.osc(type, hz(n), at, at + dur * 2.2, f, 4); this.osc("square", hz(n), at, at + dur * 2.2, f, -5); }
  private bell(at: number, n: number, dur: number, v: number): void { const g = this.env(at, 0.012, v, 0.03, dur * 0.42); g.connect(this.bus); g.connect(this.rev); g.connect(this.delay); this.osc("sine", hz(n), at, at + dur * 3, g); const h = this.env(at, 0.003, v * 0.35, 0.02, dur * 0.12); h.connect(g); this.osc("triangle", hz(n + 12), at, at + dur, h, 3); }
  private bass(at: number, n: number, dur: number, v: number, cut: number): void { const f = this.c.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 7; f.frequency.setValueAtTime(cut * 2.4, at); f.frequency.setTargetAtTime(cut * 0.6, at, 0.06); const g = this.env(at, 0.004, v, dur * 0.65, 0.03); f.connect(g).connect(this.bus); this.osc("sawtooth", hz(n), at, at + dur + 0.2, f); this.osc("square", hz(n - 12), at, at + dur + 0.2, f, 3); }

  /** An electric piano: one bar of metal shakes the other, most of all right after the hammer. */
  private tine(at: number, n: number, dur: number, v: number, send = 0.3): void { const c = this.c, f = hz(n), g = c.createGain(), o = c.createOscillator(), m = c.createOscillator(), d = c.createGain(), end = at + dur + 0.8; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(v, at + 0.004); g.gain.setTargetAtTime(v * 0.3, at + 0.01, 0.3); g.gain.setTargetAtTime(0.0001, at + Math.max(0.05, dur), 0.14); d.gain.setValueAtTime(f * (0.7 + 7 * v), at); d.gain.setTargetAtTime(f * 0.1, at, 0.17); o.frequency.value = m.frequency.value = f; m.connect(d).connect(o.frequency); o.connect(g).connect(this.to); if (send) { const s = c.createGain(); s.gain.value = send; g.connect(s).connect(this.rev); } o.start(at); m.start(at); o.stop(end); m.stop(end); const h = this.env(at, 0.002, v * 0.12, 0.01, 0.035); h.connect(g); this.osc("sine", f * 7 < 9000 ? hz(n + 34) : f, at, at + 0.4, h); }
  /** A whole chord, struck and damped. */
  private stab(at: number, notes: number[], dur: number, v: number, cut: number): void { const f = this.c.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 2; f.frequency.setValueAtTime(Math.min(8000, cut * 2.4), at); f.frequency.setTargetAtTime(cut * 0.6, at, 0.09); const g = this.env(at, 0.004, v, dur * 0.8, 0.05), s = this.c.createGain(); s.gain.value = 0.32; f.connect(g).connect(this.to); g.connect(s); s.connect(this.delay); s.connect(this.rev); notes.forEach((n, i) => { this.osc("sawtooth", hz(n), at, at + dur + 0.3, f, i % 2 ? 9 : -8); if (!i) this.osc("sawtooth", hz(n), at, at + dur + 0.3, f, 8); }); }
  /** A voice that sings: slides from one note into the next, and trembles on the long ones. */
  private horn(at: number, n: number, dur: number, v: number, cut: number, from: number): void { const c = this.c, f = c.createBiquadFilter(), g = this.env(at, 0.018, v, dur * 0.92, 0.07), s = c.createGain(), lfo = c.createOscillator(), far = c.createGain(), end = at + dur + 0.5; f.type = "lowpass"; f.Q.value = 1.4; f.frequency.setValueAtTime(cut * 0.45, at); f.frequency.linearRampToValueAtTime(cut, at + 0.06); f.frequency.setTargetAtTime(cut * 0.65, at + 0.1, 0.35); s.gain.value = 0.38; f.connect(g).connect(this.to); g.connect(s); s.connect(this.delay); s.connect(this.rev); lfo.frequency.value = 5.3; far.gain.setValueAtTime(0, at); far.gain.setTargetAtTime(13, at + 0.22, 0.16); lfo.connect(far); lfo.start(at); lfo.stop(end); for (const [type, det] of [["sawtooth", -6], ["square", 6]] as const) { const o = c.createOscillator(); o.type = type; o.detune.value = det; o.frequency.setValueAtTime(hz(from), at); o.frequency.exponentialRampToValueAtTime(hz(n), at + 0.045); far.connect(o.detune); o.connect(f); o.start(at); o.stop(end); } }
  private sub(at: number, n: number, dur: number, v: number): void { const g = this.env(at, 0.008, v, dur * 0.9, 0.05), h = this.c.createGain(); h.gain.value = 0.3; h.connect(g); g.connect(this.bus); this.osc("sine", hz(n), at, at + dur + 0.4, g); this.osc("triangle", hz(n + 12), at, at + dur + 0.4, h); }
  /** Three saws that never quite agree, behind a filter that opens and closes once a note. */
  private growl(at: number, n: number, dur: number, v: number, cut: number): void { const f = this.c.createBiquadFilter(), g = this.env(at, 0.008, v, dur * 0.92, 0.04), h = this.c.createGain(); f.type = "lowpass"; f.Q.value = 4; f.frequency.setValueAtTime(cut * 0.55, at); f.frequency.linearRampToValueAtTime(cut * 1.5, at + dur * 0.45); f.frequency.linearRampToValueAtTime(cut * 0.6, at + dur); f.connect(g).connect(this.bus); h.gain.value = 0.9; h.connect(g); for (const d of [-17, 1, 15]) this.osc("sawtooth", hz(n), at, at + dur + 0.3, f, d); this.osc("sine", hz(n), at, at + dur + 0.3, h); }
  /** Air: an open hat, a cymbal, the breath before a new part. */
  private wind(at: number, dur: number, v: number, from: number, to: number, swell: boolean): void { const s = this.c.createBufferSource(), f = this.c.createBiquadFilter(), g = this.c.createGain(); s.buffer = this.air; s.loop = true; f.type = swell ? "bandpass" : "highpass"; f.Q.value = swell ? 1.2 : 0.5; f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + dur); g.gain.setValueAtTime(0.0001, at); if (swell) g.gain.exponentialRampToValueAtTime(v, at + dur); else { g.gain.linearRampToValueAtTime(v, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + dur); } s.connect(f).connect(g).connect(this.bus); g.connect(this.rev); s.start(at, (at * 7.3) % 1.5); s.stop(at + dur + 0.02); }
  private splash(at: number, v: number): void { this.wind(at, 1.9, v, 5200, 7600, false); }

  /** Plays what is written in `pieces.ts`. The form says who is in the band; in a race tension has a word in it too, and when it gets close nobody rests. */
  private read(p: Piece, at: number, i: number, six: number): void {
    const s = this.song, L = clamp01(this.level), race = races(p), bar = Math.floor(i / 16), k = i % 16, t = at + (k % 2 ? (p.swing ?? 0) * six : 0), no = Math.floor(bar / 8), part = p.form[no % p.form.length]!, next = p.form[(no + 1) % p.form.length]!, hot = race && L > 0.74, plays = (x: string, need: number): boolean => (part.includes(x) || (hot && "bd".includes(x))) && (!race || L > need), V = p.vol;
    const [off, q] = p.prog[bar % p.prog.length]!, r = s.root + off, chord = (): number[] => hand(r, q, 62), high = r + (off > 4 ? 12 : 24), h = (n: number) => ((Math.imul(i + n * 97, 2654435761) >>> 0) % 1000) / 1000, line = (l: readonly string[]): string => l[bar % l.length]!, open = 420 + 2300 * L;
    if (k === 0 && plays("p", 0)) this.pad(t, chord(), six * 16, (race ? 0.018 + 0.010 * L : 0.030) * V, open);
    const c = struck(line(p.keys), k); if (c && plays("k", 0.2)) { if (p.touch === "tine") chord().forEach((n, j) => this.tine(t + j * 0.009, n, c.long * six, (0.040 + 0.012 * h(j)) * V)); else this.stab(t, chord(), c.long * six * 0.9, 0.046 * V, 700 + 2200 * L); }
    const b = struck(line(p.bass), k); if (b && plays("b", 0)) { const n = r + deep(q, b.sign), d = b.long * six * 0.88; const w = (p.weight ?? 1) * V; if (p.low === "sub") this.sub(t, n, d, (0.26 - 0.1 * Math.min(1, d / 0.8)) * w); else if (p.low === "growl") this.growl(t, n, d, 0.095 * w, 190 + 900 * L); else this.bass(t, n, d, (k % 4 ? 0.15 : 0.18) * w, race ? 170 + 900 * L : 420); }
    if (plays("d", 0.2)) {
      const K = hard(p.kick, bar, k), S = hard(p.snare, bar, k), P = hard(p.clap, bar, k), H = hard(p.hat, bar, k), O = hard(p.open, bar, k), fill = bar % 8 === 7 && k >= 10, busy = !race || L > 0.42;
      if (K) { this.hit("kick", t, K * (0.52 + 0.24 * L) * V); if (p.pump && K === 1) { this.duck.gain.setTargetAtTime(1 - p.pump, t, 0.008); this.duck.gain.setTargetAtTime(1, t + 0.06, six * 0.9); } }
      if (S && busy) this.hit("snare", t, S * (0.30 + 0.14 * L) * V, 1, 0.16); if (P && busy) this.hit("clap", t, P * (0.20 + 0.10 * L) * V, 1, 0.2); if (H) this.hit("hat", t, H * (0.15 + 0.14 * L) * V, 0.97 + 0.08 * h(3)); if (O && (!race || L > 0.5)) this.wind(t, six * 1.7, O * 0.045 * V, 7000, 8200, false);
      if (fill && busy) { if (no % 2) this.hit("tom", t, 0.34 * V, 1.5 - (k - 10) * 0.12, 0.2); else if (k >= 12) this.hit("snare", t, (0.12 + (k - 12) * 0.07) * V, 1.04, 0.12); } if (k === 0 && bar % 8 === 0 && bar) this.splash(t, 0.07 * V);
    } else if (k === 0 && bar % 8 === 6 && next.includes("d")) this.wind(t, six * 32, 0.05 * V, 500, 6000, true);
    const a = line(p.arp)[k]!; if (a !== "." && plays("a", 0.28)) { const n = high + tone(q, a), v = (0.75 + 0.35 * h(5)) * V; if (p.pick === "tine") this.tine(t, n, six * 2.4, 0.062 * v, 0.5); else if (p.pick === "bell") this.bell(t, n, 0.8, 0.050 * v); else this.pluck(t, n, six * 1.1, (race ? 0.034 + 0.022 * L : 0.048) * v, race ? 500 + 2600 * L * L : 1100, "sawtooth", 0.32); }
    const m = struck(line(p.tune), k); if (m && plays("m", 0.5)) { const n = s.root + 24 + step(p.scale, m.sign), d = m.long * six; if (p.lead === "horn") this.horn(t, n, d, (race ? 0.05 + 0.02 * L : 0.056) * V, race ? 1700 + 1800 * L : 2300, this.was.end === i ? this.was.n : n); else if (p.lead === "bell") this.bell(t, n, Math.max(0.9, d * 0.8), 0.085 * V); else if (p.lead === "tine") this.tine(t, n, d, 0.15 * V, 0.6); else this.pluck(t, n, d * 1.3, 0.07 * V, 1500 + 1700 * L, "square", 0.4); this.was = { n, end: i + m.long }; }
  }

  /** A pipe of a fairground organ, a little out of tune with its neighbour. */
  private pipe(at: number, n: number, dur: number, v: number): void { const g = this.env(at, 0.018, v, dur * 0.8, 0.05); g.connect(this.bus); const w = this.c.createGain(); w.gain.value = 0.5; g.connect(w).connect(this.rev); this.osc("triangle", hz(n), at, at + dur + 0.4, g, -6); this.osc("square", hz(n), at, at + dur + 0.4, (() => { const q = this.c.createGain(); q.gain.value = 0.22; q.connect(g); return q; })(), 7); this.osc("triangle", hz(n + 12), at, at + dur + 0.4, (() => { const q = this.c.createGain(); q.gain.value = 0.35; q.connect(g); return q; })(), 4); }
  private waltz(t: number, i: number, six: number): void { const k = i % 12, bar = Math.floor(i / 12), s = this.song, [off, q] = s.prog[bar % 8]!, C = CH[q], r = s.root + off; if (k % 4) return; const beat = k / 4, tune = TURN[Math.floor(bar / 8) % 4 === 3 ? 1 : Math.floor(bar / 8) % 2]!, n = tune[(bar % 8) * 3 + beat]!; if (!beat) { this.pipe(t, r - 12, six * 3.4, 0.11); this.hit("kick", t, 0.22, 1.1); } else { for (const c of [C[0], C[1], C[2]]) this.pipe(t, r + 12 + c, six * 1.5, 0.028); this.hit("hat", t, 0.13, 1.2); } if (n < 99) this.pipe(t, s.root + 24 + n, six * (tune[(bar % 8) * 3 + beat + 1] === 99 ? 7 : 3.5), 0.075); if (bar % 8 === 7 && beat === 2) this.hit("snare", t, 0.14, 1.2, 0.1); }
  private beat(t: number, i: number, six: number): void {
    if (this.piece) { this.read(this.piece, t, i, six); return; } if (this.tune === "fair") { this.waltz(t, i, six); return; }
    const s = this.song, L = clamp01(this.level), bar = Math.floor(i / 16), k = i % 16, [off, q] = s.prog[bar % s.prog.length]!, r = s.root + off, C = CH[q], up = r + 24, sc = this.tune, motif = [C[0], C[2], C[4]!] as const, h = (n: number) => ((Math.imul(i + n * 97, 2654435761) >>> 0) % 1000) / 1000;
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
