/** All sound: buses, cars, impacts, interface, voices. Starts on the first click, as browsers require. */
import * as THREE from "three";
import { clamp, clamp01, lerp } from "../../sim/math.ts";
import { specOf } from "../../sim/cars.ts";
import { SERVICE } from "../../sim/pit.ts";
import type { Race, RaceEvent } from "../../sim/race.ts";
import { engine } from "../engine.ts";
import type { Session } from "../session.ts";
import { save } from "../store.ts";
import LINES from "./lines.json";
import { Music } from "./music.ts";
import { airJack, crash, engineLoop, ENGINES, motorLoop, noise, space, SR, starterMotor, wheelGun } from "./synth.ts";

export type Line = keyof typeof LINES;
/** Some lines exist in several wordings: "e_win", "e_win~2" and so on. Never the same one twice in a row. */
const last = new Map<Line, Line>();
export function pick(id: Line): Line { const all = [id]; for (let i = 2; `${id}~${i}` in LINES; i++) all.push(`${id}~${i}` as Line); if (all.length < 2) return id; const left = all.filter((x) => x !== last.get(id)), one = last.has(id) ? left[Math.floor(Math.random() * left.length)]! : id; last.set(id, one); return one; }
export const line = (id: Line): { who: string; text: string } => ({ who: LINES[id][0]!, text: LINES[id][1]! });
const files = import.meta.glob("./voice/*.mp3", { query: "?url", import: "default", eager: true }) as Record<string, string>;
interface Bank { rpm: number[]; on: AudioBuffer[]; off: AudioBuffer[] }
interface EngineVoice { id: string; src: AudioBufferSourceNode[]; g: GainNode[]; out: GainNode; lp: BiquadFilterNode; pan: PannerNode | null; bank: Bank; whine: OscillatorNode | null; wg: GainNode | null; car: number; rpm: number; dist: number }
const V = new THREE.Vector3(), F = new THREE.Vector3(), U = new THREE.Vector3();

class Audio {
  ctx: AudioContext | null = null; music: Music | null = null; private master!: GainNode; private bEng!: GainNode; private bFx!: GainNode; private bVoice!: GainNode; private bMus!: GainNode; private bUi!: GainNode; private room!: ConvolverNode;
  private banks = new Map<string, Bank>(); private me: EngineVoice[] = []; private others: EngineVoice[] = []; private loops: Record<string, { g: GainNode; f: BiquadFilterNode; s: AudioBufferSourceNode }> = {}; private hits: AudioBuffer[] = []; private scene = "off" as Parameters<Music["play"]>[0]; private car = "stock"; private voices = new Map<string, AudioBuffer>(); private talking: AudioBufferSourceNode | null = null; private lastHit = 0; private shiftAt = 0; private gear = 1; private race: Race | null = null; private players: number[] = []; private tension = 0; private lastPos = 0; private excite = 0; private wn!: AudioBuffer; private crew: { up: AudioBuffer; down: AudioBuffer; off: AudioBuffer[]; on: AudioBuffer[] } | null = null; private work = new Map<number, number>();

  /** Call from a click or key press. */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state !== "running") void this.ctx.resume().catch(() => undefined); return; } let c: AudioContext; try { c = new AudioContext({ latencyHint: "interactive" }); } catch { return; } this.ctx = c;
    this.master = c.createGain(); const comp = c.createDynamicsCompressor(); comp.threshold.value = -11; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.16; this.master.connect(comp).connect(c.destination); const bus = () => { const g = c.createGain(); g.connect(this.master); return g; }; this.bEng = bus(); this.bFx = bus(); this.bVoice = bus(); this.bMus = bus(); this.bUi = bus();
    this.room = c.createConvolver(); this.room.buffer = space(c, 1.1, 0.5); const rg = c.createGain(); rg.gain.value = 0.22; this.room.connect(rg).connect(this.master); this.music = new Music(c, this.bMus); this.music.play(this.scene, this.car); this.volumes();
    this.hits = [crash(c, 1, 0.12), crash(c, 2, 0.35), crash(c, 3, 0.7), crash(c, 4, 1)]; this.wn = noise(c, 2.3); const brown = noise(c, 2.9, 1);
    const loop = (k: string, b: AudioBuffer, type: BiquadFilterType, f: number, q: number, rate = 1) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; const bf = c.createBiquadFilter(); bf.type = type; bf.frequency.value = f; bf.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(bf).connect(g).connect(this.bFx); s.start(0, Math.random()); this.loops[k] = { g, f: bf, s }; };
    loop("wind", this.wn, "bandpass", 500, 0.5); loop("rush", brown, "lowpass", 300, 0.6); loop("squeal", this.wn, "bandpass", 950, 9); loop("scrub", this.wn, "bandpass", 420, 1.6); loop("kerb", brown, "lowpass", 180, 4); loop("dirt", brown, "bandpass", 420, 0.7, 1.4); loop("scrape", this.wn, "bandpass", 2300, 2.2, 0.8); loop("rain", this.wn, "highpass", 2400, 0.4, 0.9); loop("crowd", this.wn, "bandpass", 720, 0.9, 0.55); loop("beam", this.wn, "bandpass", 1200, 7);
    document.addEventListener("visibilitychange", () => { if (document.hidden) void c.suspend(); else void c.resume(); });
    if (this.race) this.enter(this.race, this.players);
  }
  volumes(): void { if (!this.ctx) return; const S = save.settings, t = this.ctx.currentTime, set = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, t, 0.05); set(this.master, S.master); set(this.bEng, S.engine * 0.62); set(this.bFx, S.effects * 0.7); set(this.bVoice, S.voice * 1.25); set(this.bMus, S.music * 0.62); set(this.bUi, S.effects * 0.5); }
  score(scene: Parameters<Music["play"]>[0], car?: string): void { this.scene = scene; if (car) this.car = car; this.music?.play(scene, car); }
  muffle(on: boolean): void { this.music?.muffle(on); if (this.ctx) this.bEng.gain.setTargetAtTime(on ? 0.05 : save.settings.engine * 0.62, this.ctx.currentTime, 0.1); }

  private bank(id: string): Bank {
    const known = this.banks.get(id); if (known) return known; const c = this.ctx!; if (id === "volt") { const b = { rpm: [23000], on: [motorLoop(c)], off: [] }; this.banks.set(id, b); return b; }
    const e = ENGINES[id]!, rpm = [0, 0.16, 0.34, 0.54, 0.76, 1].map((k) => lerp(e.low, e.top, k)), b = { rpm, on: rpm.map((r) => engineLoop(c, e, r, true)), off: rpm.filter((_, i) => i % 2 === 1).map((r) => engineLoop(c, e, r, false)) }; this.banks.set(id, b); return b;
  }
  /** A car near you gets one loop with a place in space; your own gets every loop there is. `rich` gives a car both. */
  private voice(id: string, car: number, spatial: boolean, rich = !spatial): EngineVoice {
    const c = this.ctx!, bank = this.bank(id), out = c.createGain(), lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 9000; out.gain.value = 0; let pan: PannerNode | null = null;
    if (spatial) { pan = c.createPanner(); pan.panningModel = "equalpower"; pan.distanceModel = "inverse"; pan.refDistance = 7; pan.rolloffFactor = 1.15; lp.connect(out).connect(pan).connect(this.bEng); } else { lp.connect(out).connect(this.bEng); const s = c.createGain(); s.gain.value = 0.25; out.connect(s).connect(this.room); }
    const bufs = !rich ? [bank.on[Math.min(2, bank.on.length - 1)]!] : [...bank.on, ...bank.off], src = bufs.map((b) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.start(0, Math.random() * b.duration); return s; }), g = src.map((s) => { const q = c.createGain(); q.gain.value = rich ? 0 : 1; s.connect(q).connect(lp); return q; }); let whine: OscillatorNode | null = null, wg: GainNode | null = null;
    if (!spatial && (ENGINES[id]?.whine ?? 0) > 0) { whine = c.createOscillator(); whine.type = "sine"; wg = c.createGain(); wg.gain.value = 0; whine.connect(wg).connect(out); whine.start(); } return { id, src, g, out, lp, pan, bank, whine, wg, car, rpm: 0, dist: 0 };
  }
  private kill(v: EngineVoice): void { const t = this.ctx!.currentTime; v.out.gain.setTargetAtTime(0, t, 0.06); for (const s of v.src) s.stop(t + 0.5); v.whine?.stop(t + 0.5); setTimeout(() => { v.out.disconnect(); v.pan?.disconnect(); }, 700); }
  enter(r: Race, me: number[]): void { this.race = r; this.players = me; this.gear = 1; this.tension = 0; this.lastPos = 0; this.excite = 0; if (!this.ctx) return; for (const v of [...this.me, ...this.others]) this.kill(v); this.me = me.map((i) => this.voice(r.cfg.car, i, false)); this.others = Array.from({ length: Math.min(6, r.cars.length - me.length) }, () => this.voice(r.cfg.car, -1, true)); }
  leave(): void { this.race = null; if (!this.ctx) return; for (const v of [...this.me, ...this.others]) this.kill(v); this.me = []; this.others = []; const t = this.ctx.currentTime; for (const l of Object.values(this.loops)) l.g.gain.setTargetAtTime(0, t, 0.1); }
  private rev(v: EngineVoice, rpm: number, thr: number, level: number, t: number, spec: { redline: number }): void {
    const B = v.bank; v.lp.frequency.setTargetAtTime(700 + 9500 * (0.12 + 0.88 * thr) * clamp(rpm / spec.redline + 0.15, 0.3, 1), t, 0.03);
    if (B.off.length === 0) { v.src[0]!.playbackRate.setTargetAtTime(clamp(rpm / B.rpm[0]!, 0.01, 1.2) * 1.3, t, 0.02); v.g[0]!.gain.setTargetAtTime(0.1 + 0.55 * clamp01(rpm / 9000) * (0.5 + 0.5 * thr), t, 0.03); v.out.gain.setTargetAtTime(level * 0.55, t, 0.04); return; }
    if (v.src.length === 1) { const b = B.rpm[Math.min(2, B.rpm.length - 1)]!; v.src[0]!.playbackRate.setTargetAtTime(clamp(rpm / b, 0.3, 3), t, 0.03); }
    else B.rpm.forEach((r, i) => { const lo = B.rpm[i - 1] ?? -1, hi = B.rpm[i + 1] ?? 1e9; let k = rpm <= r ? (lo < 0 ? 1 : clamp01((rpm - lo) / (r - lo))) : hi > 9e8 ? 1 : clamp01((hi - rpm) / (hi - r)); k = Math.sin((k * Math.PI) / 2); v.g[i]!.gain.setTargetAtTime(k * (0.18 + 0.82 * thr), t, 0.025); v.src[i]!.playbackRate.setTargetAtTime(clamp(rpm / r, 0.4, 2.2), t, 0.02); if (i % 2) { const j = B.rpm.length + (i >> 1); v.g[j]!.gain.setTargetAtTime(k * (1 - thr) * 0.55, t, 0.03); v.src[j]!.playbackRate.setTargetAtTime(clamp(rpm / r, 0.4, 2.2), t, 0.02); } });
    if (v.whine && v.wg) { v.whine.frequency.setTargetAtTime(900 + rpm * 0.62, t, 0.05); v.wg.gain.setTargetAtTime((ENGINES[v.id]?.whine ?? 0) * 0.13 * (0.3 + 0.7 * thr), t, 0.08); } v.out.gain.setTargetAtTime(level, t, 0.03);
  }
  frame(s: Session, dt: number): void {
    const c = this.ctx; if (!c || c.state !== "running" || !this.race) return; const t = c.currentTime, r = s.race, i0 = this.players[0] ?? 0, me = s.car(s.watching >= 0 ? s.watching : i0), solid = s.arrive >= 1, off = s.paused ? 0 : 1;
    this.me.forEach((v, k) => { const q = s.car(v.car); if (k === 0 && q.gear !== this.gear) { if (q.gear > this.gear) this.shiftAt = t; this.gear = q.gear; this.click(q.gear > 1 ? 0.2 : 0.1); } const held = r.limited(v.car) && q.speed > 21.4 && s.race.st[v.car]!.pit.at !== SERVICE, cut = q.shift > 0 && q.spec.gears.length > 1 ? 0.35 : 1, stutter = held ? (Math.floor(t * 27) % 2 ? 1.05 : 0.22) : 1; this.rev(v, q.rpm, clamp01(q.throttle) * cut, (solid ? 0.8 : 0.8 * clamp01(s.arrive * 2 - 1)) * off * (s.players[k]?.rig.mode === "cockpit" ? 1.1 : 0.9) * (this.me.length > 1 ? 0.7 : 1) * (q.wreck ? 0 : 1) * stutter, t, q.spec); }); if (off) this.pits(s);
    const cam = engine.eye; this.listen(s.watching >= 0 ? null : s.players[0]?.rig.cam ?? null, cam); const near = r.cars.map((q, i) => ({ i, d: Math.hypot(q.p.x - cam.x, q.p.z - cam.z) })).filter((x) => !this.players.includes(x.i) && !r.st[x.i]!.out).sort((a, b) => a.d - b.d).slice(0, this.others.length); const used = new Set(near.map((x) => x.i));
    for (const v of this.others) if (!used.has(v.car)) v.car = -1; for (const n of near) if (!this.others.some((v) => v.car === n.i)) { const v = this.others.find((x) => x.car < 0); if (v) { v.car = n.i; v.dist = n.d; } }
    for (const v of this.others) { if (v.car < 0) { v.out.gain.setTargetAtTime(0, t, 0.05); continue; } const q = s.car(v.car), d = Math.hypot(q.p.x - cam.x, q.p.z - cam.z), rate = dt > 0 ? (d - v.dist) / dt : 0; v.dist = d; const dop = clamp(340 / (340 + clamp(rate, -110, 110)), 0.74, 1.4); this.place(v.pan!, q.p.x, q.p.y, q.p.z, t); this.rev(v, q.rpm * dop, clamp01(q.throttle * 0.7 + 0.3), 0.75 * off * (solid ? 1 : 0), t, q.spec); }
    const L = this.loops, set = (k: string, v: number, f?: number) => { const l = L[k]!; l.g.gain.setTargetAtTime(v * off, t, 0.05); if (f) l.f.frequency.setTargetAtTime(f, t, 0.06); }, sp = me.speed / 90, slip = Math.max(...me.slip.map((x, i) => (me.load[i]! > 200 && me.surf[i]! !== 2 && me.surf[i]! !== 3 ? x : 0))), dirt = me.surf.filter((x) => x === 2 || x === 3).length / 4, kerb = me.surf.filter((x) => x === 1).length / 4, wet = r.cfg.wet ? 1 : 0;
    set("wind", clamp01(sp * sp) * 0.34 * (1 - me.tow * 0.45), 300 + 1100 * sp); set("rush", clamp01(sp) * 0.55, 110 + 340 * sp); const sq = clamp01((slip - 0.92) * 1.5) * clamp01(me.speed / 9) * (1 - wet * 0.75); set("squeal", sq * 0.75, 760 + 260 * Math.min(2, slip) + me.speed * 3); set("scrub", clamp01(slip - 0.6) * clamp01(me.speed / 20) * 0.35, 340 + me.speed * 4); set("kerb", kerb * clamp01(me.speed / 20) * 1.3, 90 + me.speed * 2.6); set("dirt", dirt * clamp01(me.speed / 18) * 1.2, 260 + me.speed * 6); set("rain", wet * 0.16 + wet * sp * 0.2); L.scrape!.g.gain.setTargetAtTime(0, t, 0.07);
    const home = Math.min(me.loc.s, r.track.length - me.loc.s); this.excite = Math.max(0, this.excite - dt * 0.25); set("crowd", (0.03 + 0.2 * clamp01(1 - home / 330)) * (0.5 + this.excite), 680 + 260 * this.excite); set("beam", s.arrive < 1 ? 0.5 * clamp01(s.arrive * 6) * clamp01((1 - s.arrive) * 3) : 0, 500 + 2600 * s.arrive); this.tighten(s, dt);
  }
  /** The sounds of every stop within earshot, in step with the work. */
  private pits(s: Session): void {
    const c = this.ctx!, r = s.race; r.cars.forEach((q, i) => {
      const p = r.st[i]!.pit; if (p.at !== SERVICE) { this.work.delete(i); return; } const done = p.total - p.t, was = this.work.get(i) ?? -1; this.work.set(i, done); const x = q.p.x - engine.eye.x, z = q.p.z - engine.eye.z, d = Math.hypot(x, z), me = this.players.includes(i); if (d > 80) return; this.crew ??= { up: airJack(c, false), down: airJack(c, true), off: [1, 2, 3, 4].map((k) => wheelGun(c, k, false)), on: [5, 6, 7, 8].map((k) => wheelGun(c, k, true)) }; const K = this.crew, v = me ? 1 : clamp(8 / (d + 5), 0, 0.55), at = (w: number) => was < w && done >= w;
      const shot = (b: AudioBuffer, g: number, rate = 1, wait = 0, side = 0) => { const n = c.createBufferSource(), a = c.createGain(), pan = c.createStereoPanner(); n.buffer = b; n.playbackRate.value = rate; a.gain.value = g * v; pan.pan.value = me ? side : clamp((x * F.z - z * F.x) / -(d + 4), -0.9, 0.9); n.connect(a).connect(pan).connect(this.bFx); const e = c.createGain(); e.gain.value = 0.5; pan.connect(e).connect(this.room); n.start(c.currentTime + wait); };
      if (at(0.01)) shot(K.up, 0.9); if (at(0.2)) K.off.forEach((b, k) => shot(b, 0.62, 0.95 + 0.04 * k, 0.012 + 0.031 * ((k * 5 + i) % 4), k & 1 ? 0.6 : -0.6)); if (at(p.total - 0.98)) K.on.forEach((b, k) => shot(b, 0.62, 0.94 + 0.04 * k, 0.034 * ((k * 3 + i) % 4), k & 1 ? 0.6 : -0.6)); if (at(p.total - 0.3)) shot(K.down, 1.05);
    });
  }
  /** How much is at stake right now, 0..1: closeness of rivals, a place that matters, the end approaching. */
  private tighten(s: Session, dt: number): void { const r = s.race, i = this.players[0] ?? 0, st = r.st[i]!; let k = 0.35; if (r.cfg.mode === "race") { const a = Math.min(4, r.gap(i, 1)), b = Math.min(4, r.gap(i, -1)); k = r.phase !== "run" ? 0.3 : 0.38 + 0.3 * clamp01(1 - a / 2) + 0.14 * clamp01(1 - b / 1.5) + (st.pos <= 4 ? 0.1 : 0) + (st.lap >= r.cfg.laps ? 0.28 : 0); if (st.finished || st.out) k = 0.2; } else { const left = (r.cfg.duration ?? 300) - r.elapsed; k = 0.3 + (left < 70 ? 0.4 : 0) + 0.3 * clamp01(s.car(i).speed / 90) * (st.lap > 0 && st.valid ? 1 : 0.4); } this.tension += (clamp01(k) - this.tension) * Math.min(1, dt * 0.8); if (this.music) this.music.target = this.tension; }
  private listen(cam: THREE.Camera | null, p: THREE.Vector3): void { const l = this.ctx!.listener, c = cam ?? null; if (c) c.getWorldDirection(F); else F.set(0, 0, -1); U.set(0, 1, 0); if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = F.x; l.forwardY.value = F.y; l.forwardZ.value = F.z; l.upX.value = U.x; l.upY.value = U.y; l.upZ.value = U.z; } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(F.x, F.y, F.z, 0, 1, 0); } }
  private place(n: PannerNode, x: number, y: number, z: number, t: number): void { n.positionX.setTargetAtTime(x, t, 0.02); n.positionY.setTargetAtTime(y, t, 0.02); n.positionZ.setTargetAtTime(z, t, 0.02); }
  replay(v: number, p: THREE.Vector3, dt: number): void { const c = this.ctx, o = this.me[0]; if (!c || !o || !this.race) return; const t = c.currentTime, d = engine.eye.distanceTo(p), rate = dt > 0 ? (d - o.dist) / dt : 0; o.dist = d; const S = this.race.spec, top = S.redline, band = v / 95, frac = S.gears.length === 1 ? band : 0.62 + 0.36 * ((band * S.gears.length) % 1); this.rev(o, top * frac * clamp(340 / (340 + clamp(rate, -110, 110)), 0.74, 1.4), 0.85, clamp(9 / (d + 6), 0.05, 0.9), t, S); for (const x of this.others) x.out.gain.setTargetAtTime(0, t, 0.05); this.loops.wind!.g.gain.setTargetAtTime(0.03, t, 0.1); this.loops.squeal!.g.gain.setTargetAtTime(0, t, 0.05); }
  impact(dv: number, slide: number, car: boolean, p: THREE.Vector3, me: boolean): void {
    const c = this.ctx; if (!c || c.state !== "running") return; const t = c.currentTime; if (slide > 6 && this.loops.scrape) this.loops.scrape.g.gain.setTargetAtTime(clamp01(slide / 60) * (me ? 0.5 : 0.12), t, 0.02); if (dv < 0.7 || t - this.lastHit < 0.05) return; this.lastHit = t; const k = dv < 2 ? 0 : dv < 5 ? 1 : dv < 11 ? 2 : 3, s = c.createBufferSource(); s.buffer = this.hits[k]!; s.playbackRate.value = (car ? 1.05 : 0.85) * (0.88 + Math.random() * 0.24); const g = c.createGain(); g.gain.value = clamp(0.18 + dv * 0.07, 0.1, 1.1) * (me ? 1 : clamp(14 / (V.copy(p).distanceTo(engine.eye) + 10), 0.05, 0.7)); s.connect(g).connect(this.bFx); g.connect(this.room); s.start(); if (me && dv > 6 && this.music) { this.music.muffle(true); setTimeout(() => this.music?.muffle(false), 250 + dv * 60); }
  }
  private click(v: number): void { this.blip(90, 0.03, "square", v); }
  private blip(f: number, d: number, type: OscillatorType, v: number, to = f, bus = this.bFx, at = 0): void { const c = this.ctx; if (!c || c.state !== "running") return; const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(bus); o.start(t); o.stop(t + d + 0.05); }
  event(e: RaceEvent, s: Session): void {
    if (e.type === "lights" && e.n > 0) this.blip(520, 0.28, "square", 0.16); if (e.type === "go") { this.blip(1040, 0.7, "square", 0.2); this.excite = 1; } const me = "car" in e && this.players.includes(e.car); if (!me) return; if (e.type === "pass") { this.excite = Math.min(1, this.excite + 0.5); this.three(0.1); } if (e.type === "lap" && e.best) this.three(0.14); if (e.type === "finish") this.excite = 1; if (e.type === "penalty" || e.type === "warning" || e.type === "dq") this.blip(196, 0.6, "sawtooth", 0.16, 98); if (e.type === "limits") this.blip(300, 0.2, "square", 0.08, 220); if (e.type === "pit") { if (e.what === "in") { this.blip(740, 0.07, "square", 0.09); this.blip(740, 0.07, "square", 0.09, 740, this.bFx, 0.11); } if (e.what === "go") this.three(0.18); } void s;
  }
  // --- The opening: engines on a stage instead of in a race. ---
  private stage: (EngineVoice | undefined)[] = []; private cranks: AudioBuffer | null = null;
  /** Every frame: where each engine is and what it does. Null takes them all away. */
  perform(cars: readonly { id: string; p: THREE.Vector3; rpm: number; thr: number; level: number }[] | null, cam: THREE.Camera | null, dt: number): void {
    const c = this.ctx; if (!c || c.state !== "running") return; if (!cars) { for (const v of this.stage) if (v) this.kill(v); this.stage = []; return; } const t = c.currentTime; this.listen(cam, engine.eye);
    cars.forEach((q, i) => { if (q.rpm <= 0) return; let v = this.stage[i]; if (!v) { v = this.stage[i] = this.voice(q.id, i, true, true); v.pan!.refDistance = 17; v.dist = engine.eye.distanceTo(q.p); const s = c.createGain(); s.gain.value = 0.3; v.out.connect(s).connect(this.room); } const d = engine.eye.distanceTo(q.p), rate = dt > 0 ? (d - v.dist) / dt : 0; v.dist = d; this.place(v.pan!, q.p.x, q.p.y, q.p.z, t); this.rev(v, q.rpm * clamp(340 / (340 + clamp(rate, -110, 110)), 0.74, 1.4), q.thr, q.level, t, specOf(q.id)!); });
  }
  /** A starter motor somewhere in the dark; `rate` makes it a smaller or a bigger one. */
  crank(p: THREE.Vector3, rate: number): void { const c = this.ctx; if (!c || c.state !== "running") return; const s = c.createBufferSource(), g = c.createGain(), n = c.createPanner(); s.buffer = this.cranks ??= starterMotor(c); s.playbackRate.value = rate; g.gain.value = 0.85; n.panningModel = "equalpower"; n.refDistance = 17; s.connect(g).connect(n).connect(this.bEng); n.positionX.value = p.x; n.positionY.value = p.y; n.positionZ.value = p.z; g.connect(this.room); s.start(); }
  /** Something very large is switched on: the floor drops, and three notes stand where it was. */
  boom(): void { const c = this.ctx; if (!c || c.state !== "running") return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(), s = c.createBufferSource(), f = c.createBiquadFilter(), a = c.createGain(); o.frequency.setValueAtTime(104, t); o.frequency.exponentialRampToValueAtTime(31, t + 1.1); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 2); o.connect(g).connect(this.bFx); o.start(t); o.stop(t + 2.1); s.buffer = this.wn; f.type = "lowpass"; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(90, t + 1.4); a.gain.setValueAtTime(0.5, t); a.gain.exponentialRampToValueAtTime(0.0001, t + 1.5); s.connect(f).connect(a).connect(this.bFx); a.connect(this.room); s.start(t); s.stop(t + 1.6); [587, 880, 1319].forEach((q, i) => this.blip(q, 1.1, "triangle", 0.1, q, this.bUi, 0.05 + i * 0.13)); }
  /** An engine nobody has driven yet wakes up: it catches, two blips on the throttle, and it goes quiet again. */
  ignite(id: string): void {
    const c = this.ctx, S = specOf(id); if (!c || c.state !== "running" || this.race || !S) return; const v = this.voice(id, 0, false), t0 = c.currentTime, idle = Math.max(S.idle, S.redline * 0.1), K: [number, number, number, number][] = [[0, 0.02, 0, 0], [0.35, 0.16, 0.5, 0.5], [0.7, 0, 0.1, 0.45], [1.1, 0, 0.1, 0.45], [1.45, 0.72, 1, 0.85], [1.9, 0.1, 0, 0.5], [2.3, 0, 0.1, 0.45], [2.65, 0.95, 1, 0.95], [3.3, 0.2, 0, 0.55], [4, 0, 0.1, 0.4], [5.6, 0, 0.1, 0.22], [6.6, 0, 0, 0]];
    const step = window.setInterval(() => { const t = c.currentTime - t0, j = K.findIndex((k) => k[0] > t); if (j < 1 || this.race) { clearInterval(step); this.kill(v); return; } const a = K[j - 1]!, b = K[j]!, f = (t - a[0]) / (b[0] - a[0]), m = (q: 1 | 2 | 3) => a[q] + (b[q] - a[q]) * f; this.rev(v, idle + (S.redline - idle) * m(1), m(2), m(3), c.currentTime, S); }, 25);
  }
  /** Three rising notes: the sign that something went right. */
  three(v = 0.12): void { [587, 880, 1319].forEach((f, i) => this.blip(f, 0.32, "triangle", v, f, this.bUi, i * 0.07)); }
  ui(k: "move" | "ok" | "back" | "type" | "bad" | "beam" | "swoop"): void {
    if (k === "move") this.blip(1250, 0.035, "sine", 0.1, 1500, this.bUi); if (k === "ok") { this.blip(660, 0.09, "triangle", 0.2, 990, this.bUi); this.blip(1320, 0.14, "sine", 0.1, 1320, this.bUi, 0.05); } if (k === "back") this.blip(520, 0.1, "triangle", 0.16, 330, this.bUi); if (k === "type") this.blip(1900 + Math.random() * 300, 0.018, "square", 0.025, 1700, this.bUi); if (k === "bad") this.blip(180, 0.25, "sawtooth", 0.12, 120, this.bUi);
    if (k === "beam" || k === "swoop") { const c = this.ctx; if (!c || c.state !== "running") return; const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), d = k === "beam" ? 2.6 : 0.9; s.buffer = this.wn; s.loop = true; f.type = "bandpass"; f.Q.value = 3; f.frequency.setValueAtTime(240, t); f.frequency.exponentialRampToValueAtTime(k === "beam" ? 7000 : 3000, t + d * 0.8); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(k === "beam" ? 0.9 : 0.4, t + d * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(f).connect(g).connect(this.bUi); g.connect(this.room); s.start(t); s.stop(t + d); if (k === "beam") for (let i = 0; i < 14; i++) this.blip(300 * 2 ** ((i * 5) / 12 % 3), 0.5, "sine", 0.06, 300 * 2 ** (((i * 5) / 12 % 3) + 0.5), this.bUi, i * 0.15); }
  }
  /** The microwave: a transformer, a fan, and nothing else in the house. */
  private hum: { stop(): void } | null = null;
  oven(on: boolean): void {
    this.hum?.stop(); this.hum = null; const c = this.ctx; if (!on || !c || c.state !== "running") return; const t = c.currentTime, g = c.createGain(), src: AudioScheduledSourceNode[] = []; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 0.15); g.connect(this.bFx);
    for (const [f, v] of [[100, 0.09], [200, 0.045], [301, 0.022], [50, 0.05]] as const) { const o = c.createOscillator(), q = c.createGain(); o.type = "triangle"; o.frequency.value = f; q.gain.value = v; o.connect(q).connect(g); o.start(t); src.push(o); } const n = c.createBufferSource(), lp = c.createBiquadFilter(), ng = c.createGain(); n.buffer = this.wn; n.loop = true; lp.type = "lowpass"; lp.frequency.value = 620; ng.gain.value = 0.05; n.connect(lp).connect(ng).connect(g); n.start(t); src.push(n);
    this.hum = { stop: () => { const e = c.currentTime; g.gain.cancelScheduledValues(e); g.gain.setTargetAtTime(0.0001, e, 0.05); for (const x of src) x.stop(e + 0.4); } };
  }
  /** It is done, and it wants the whole street to know. */
  ding(times = 3): void { this.blip(140, 0.05, "square", 0.12); for (let i = 0; i < times; i++) this.blip(2050, 0.38, "sine", 0.17, 2045, this.bFx, 0.2 + i * 0.55); }
  /** A traffic cone being hit: hollow plastic. */
  tock(): void { this.blip(210, 0.12, "triangle", 0.34, 120); this.blip(520, 0.05, "square", 0.05, 260); }
  /** Two knocks on a bedroom door. */
  knock(): void { for (const t of [0, 0.19]) { this.blip(150, 0.09, "sine", 0.5, 62, this.bFx, t); this.blip(420, 0.03, "triangle", 0.16, 180, this.bFx, t); } }
  /** Loads a spoken line and plays it over ducked music. Resolves with its length, or an estimate when silent. */
  async speak(id: Line, clean = false): Promise<number> {
    const text = LINES[id][1]!, guess = 0.9 + text.length * 0.058, c = this.ctx; if (!c || c.state !== "running" || save.settings.voice <= 0) return guess;
    try {
      let b = this.voices.get(id); if (!b) { const url = files[`./voice/${id}.mp3`]; if (!url) return guess; let raw: ArrayBuffer; if (url.startsWith("data:")) { const s = atob(url.slice(url.indexOf(",") + 1)); raw = Uint8Array.from(s, (x) => x.charCodeAt(0)).buffer; } else raw = await (await fetch(url)).arrayBuffer(); b = await c.decodeAudioData(raw); this.voices.set(id, b); }
      this.hush(); const s = c.createBufferSource(); s.buffer = b; s.connect(this.bVoice); this.talking = s; const t = c.currentTime; if (!clean) { this.bMus.gain.setTargetAtTime(save.settings.music * 0.26, t, 0.12); this.bEng.gain.setTargetAtTime(save.settings.engine * 0.36, t, 0.12); } s.onended = () => { if (this.talking === s) { this.talking = null; this.volumes(); } }; s.start(); return b.duration;
    } catch { return guess; }
  }
  hush(): void { const s = this.talking; this.talking = null; if (s) { s.onended = null; try { s.stop(); } catch { /* already over */ } this.volumes(); } }
}
export const audio = new Audio(); void SR;
