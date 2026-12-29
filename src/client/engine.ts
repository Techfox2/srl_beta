/** The renderer, the picture settings and the main loop. */
import * as THREE from "three";
import { LeanFilm } from "./gfx/film.ts";
import { type Film, Post } from "./gfx/post.ts";
import { repaint } from "./gfx/photo.ts";
import { layers } from "./gfx/shade.ts";
import { Swarm } from "./gfx/swarm.ts";
import { pollMenus } from "./input.ts";
import { phone, win } from "./device.ts";
import { lean } from "./path.ts";
import { allowed, every, Steady } from "./steady.ts";
import { persist, save, type Quality } from "./store.ts";

interface Level { /** Dots of the picture for each unit of the page. */ scale: number; /** Dots of the whole picture at most, in millions. A phone never gets there, a tablet and the window of a slow PC do. */ most?: number; samples: number; shadows: number; detail: number; /** How far away cars keep their detail. */ lod: number }
const FULL: Record<Quality, Level> = { low: { scale: 0.7, samples: 0, shadows: 0, detail: 0.35, lod: 0.5 }, medium: { scale: 0.9, samples: 2, shadows: 1024, detail: 0.6, lod: 0.75 }, high: { scale: 1.25, samples: 4, shadows: 2048, detail: 0.85, lod: 1 }, ultra: { scale: 2, samples: 4, shadows: 4096, detail: 1.2, lod: 1.5 } };
/** On a phone one unit covers three dots, held close to the eyes. Smooth edges cost its chip next to nothing, dots cost a lot. */
const LEAN: Record<Quality, Level> = { low: { scale: 1.1, most: 0.8, samples: 0, shadows: 0, detail: 0.3, lod: 0.3 }, medium: { scale: 1.5, most: 1.3, samples: 4, shadows: 1024, detail: 0.45, lod: 0.45 }, high: { scale: 2, most: 2.4, samples: 4, shadows: 1024, detail: 0.6, lod: 0.7 }, ultra: { scale: 2.6, most: 4.2, samples: 4, shadows: 2048, detail: 0.85, lod: 1 } };
export const LEVELS = lean ? LEAN : FULL;

class Engine {
  renderer!: THREE.WebGLRenderer; post!: Film; readonly eye = new THREE.Vector3(); q: Level = LEVELS.high; scale = 1; fps = 60; frame: ((dt: number, now: number) => void) | null = null; private last = 0; /** Told when the picture had to be made simpler for good. */ onStep: ((q: Quality) => void) | null = null; /** A computer keeps the picture it was asked for, however slow. This is told once instead. */ onHeavy: (() => void) | null = null; /** Told when the graphics are gone and nobody brings them back. */ onDark: (() => void) | null = null; time = 0; readonly each = new Set<(dt: number) => void>();
  /** Something covers most of the picture: this many times fewer pictures will do. Whoever draws says so again with each picture. */ lazy = 1; /** The same, said once by something that lies on top, until it goes. */ veil = 1; private skipped = 0; private owed = 0; private beat = 0; private at0 = 0;
  /** Seconds from one refresh of the screen to the next, found out before there is anything to draw. */ private screen = 1 / 60; private idle: number[] = [];
  /** One car stands in the light and people look at it closely: there is time for more dots. Whoever draws says so again with each picture. */ fine = false;
  /** The particles between two places. */ readonly swarm = new Swarm();
  start(canvas: HTMLCanvasElement): void {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance", antialias: false, alpha: false, stencil: false, depth: false })); /* Asking whether a shader is all right makes the page wait for the driver. That was found out before the game was built. */ r.debug.checkShaderErrors = !!import.meta.env?.DEV; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = true; layers(r);
    /* A phone may take the graphics chip away while the game lies in the background. Three.js puts everything back that came from the page, the rest is painted again. */ canvas.addEventListener("webglcontextrestored", () => { repaint(); r.shadowMap.needsUpdate = true; });
    canvas.addEventListener("webglcontextlost", () => { let n = 0; const id = setInterval(() => { const dark = r.getContext().isContextLost(); if (dark && !document.hidden) n++; if (dark && n < 6) return; clearInterval(id); if (dark) this.onDark?.(); }, 1000); });
    this.apply(); const loop = (now: number) => {
      requestAnimationFrame(loop); const raw = (now - this.at0) / 1000; this.at0 = now; if (!this.frame && raw > 0.002 && raw < 0.05 && this.idle.length < 40 && this.idle.push(raw) > 11) this.screen = [...this.idle].sort((a, b) => a - b)[this.idle.length >> 2]!; if (++this.beat % this.turns) return;
      const dt = Math.min(0.1, Math.max(0.0005, (now - this.last) / 1000)); this.last = now; this.time += dt; this.fps += (1 / dt - this.fps) * 0.05; this.tune(dt); pollMenus(now); for (const f of [...this.each]) f(dt); this.owed += dt; if (++this.skipped < Math.max(this.lazy, this.veil)) return; const all = Math.min(0.12, this.owed); this.skipped = this.owed = 0; this.lazy = 1; if (this.fine !== (this.at === "show")) this.view(this.fine ? "show" : "road"); this.fine = false; this.frame?.(all, now);
    }; requestAnimationFrame((t) => { this.last = this.at0 = t; requestAnimationFrame(loop); }); addEventListener("resize", () => this.resize());
  }
  /** Calls `stop` whenever nobody can see the road: the page was put away, or the graphics are gone. Gives back what ends this. */
  away(stop: () => void): () => void { const hidden = (): void => { if (document.hidden) stop(); }, c = this.renderer.domElement; document.addEventListener("visibilitychange", hidden); c.addEventListener("webglcontextlost", stop); return () => { document.removeEventListener("visibilitychange", hidden); c.removeEventListener("webglcontextlost", stop); }; }
  /** Whatever lay on top is gone. The next picture comes at once, and the time since the last one is nobody's. */
  wake(): void { this.veil = this.lazy = 1; this.owed = this.skipped = 0; }
  /** Every how many refreshes a phone draws. A screen that refreshes 120 times a second would have it draw twice as much for nothing but warmth. */
  private get turns(): number { return every(this.screen, !lean ? null : save.settings.pace === "steady" || this.steady.half ? 30 : 60); }
  /** For the scripts that play the game on a machine without a graphics chip: a part of the dots is enough there. */ dots = 1;
  /** A small screen hides simpler cars sooner. */
  get lod(): number { return this.q.lod * (phone && !lean ? 0.7 : 1); }
  apply(): void { const S = save.settings; this.q = LEVELS[S.quality]; const old = this.post; if (!old || old.samples !== this.q.samples) { this.post = lean ? new LeanFilm(this.renderer, this.q.samples) : new Post(this.renderer, this.q.samples); this.post.over = this.swarm; if (old) { Object.assign(this.post.state, old.state); old.dispose(); } } this.post.state.blur = S.blur * 0.9; this.post.state.bloom = S.bloom; this.post.state.grain = 0.3; this.renderer.shadowMap.enabled = this.q.shadows > 0; this.steady.reset(); this.known.clear(); this.resize(); }
  resize(): void {
    const show = this.at === "show", dpr = devicePixelRatio || 1, most = Math.min(dpr, lean ? 3 : 2), want = show ? Math.max(this.q.scale, lean ? 2.2 : 1.6) : this.q.scale, dots = Math.max(this.q.most ?? 4, show ? 2.6 : 0); this.scale = (lean ? Math.min(most, want, Math.sqrt((dots * 1e6) / (win.w * win.h))) : Math.min(most, Math.max(0.5, want * (dpr > 1 ? 1 : Math.min(1, want))))) * this.steady.adapt * this.dots; const r = this.renderer, c = r.domElement, on = lean ? this.scale : most; /* A phone paints straight at the size of the picture and leaves stretching it to the screen. */
    /* Setting its size empties the canvas, even when it stays the same. */ if (r.getPixelRatio() !== on || c.width !== Math.floor(win.w * on) || c.height !== Math.floor(win.h * on)) { r.setPixelRatio(on); r.setSize(win.w, win.h, false); } this.post?.size(win.w * this.scale, win.h * this.scale);
  }
  private known = new Map<string, number>(); private at = "";
  /** The seat costs more than the view from behind. Each keeps the resolution that worked for it, so that changing places doesn't mean finding it again step by step. */
  view(name: string): void { if (name === this.at) return; const was = this.at; if (this.at) this.known.set(this.at, this.steady.adapt); this.at = name; const a = this.known.get(name) ?? (name === "show" ? 1 : undefined), other = name === "show" || was === "show"; if (this.steady.turn(a) || other) this.resize(); }

  private readonly steady = new Steady(0.6, lean); private told = false;
  /**
   * Gives up resolution when pictures come late, see steady.ts. A phone drops a step of quality when the smallest one is still too much. A computer never does: whoever chose Ultra gets Ultra. Simpler shadows would also
   * have every surface built anew, and that stops the picture in the middle of the race.
   */
  private tune(dt: number): void {
    const T = this.steady; if (!save.settings.autoQuality || document.hidden || this.lazy > 1 || this.veil > 1) { T.skip(); return; } const v = T.step(dt, allowed(this.screen, this.turns)); if (v === "keep") return; if (v === "size") { this.resize(); return; }
    if (!lean) { if (!this.told) { this.told = true; this.onHeavy?.(); } return; }
    const L = Object.keys(LEVELS) as Quality[], i = L.indexOf(save.settings.quality); if (i > 0) { save.settings.quality = L[i - 1]!; this.apply(); persist(); this.onStep?.(L[i - 1]!); } else T.half = true;
  }
}
export const engine = new Engine();
