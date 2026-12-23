/** The renderer, the picture settings and the main loop. */
import * as THREE from "three";
import { Post } from "./gfx/post.ts";
import { pollMenus } from "./input.ts";
import { phone, touchy } from "./device.ts";
import { persist, save, type Quality } from "./store.ts";

interface Level { scale: number; samples: number; shadows: number; detail: number; /** How far away cars keep their detail. */ lod: number }
export const LEVELS: Record<Quality, Level> = { low: { scale: 0.7, samples: 0, shadows: 0, detail: 0.35, lod: 0.5 }, medium: { scale: 0.9, samples: 2, shadows: 1024, detail: 0.6, lod: 0.75 }, high: { scale: 1.25, samples: 4, shadows: 2048, detail: 0.85, lod: 1 }, ultra: { scale: 2, samples: 4, shadows: 4096, detail: 1.2, lod: 1.5 } };

class Engine {
  renderer!: THREE.WebGLRenderer; post!: Post; readonly eye = new THREE.Vector3(); q: Level = LEVELS.high; scale = 1; private adapt = 1; fps = 60; frame: ((dt: number, now: number) => void) | null = null; private last = 0; private slow = 0; private floor = 0; /** Told when the picture had to be made simpler for good. */ onStep: ((q: Quality) => void) | null = null; time = 0; readonly each = new Set<(dt: number) => void>();
  start(canvas: HTMLCanvasElement): void {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance", antialias: false, alpha: false })); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = true;
    this.apply(); const loop = (now: number) => { requestAnimationFrame(loop); const dt = Math.min(0.1, Math.max(0.0005, (now - this.last) / 1000)); this.last = now; this.time += dt; this.fps += (1 / dt - this.fps) * 0.05; this.tune(dt); pollMenus(now); for (const f of [...this.each]) f(dt); this.frame?.(dt, now); }; requestAnimationFrame((t) => { this.last = t; requestAnimationFrame(loop); }); addEventListener("resize", () => this.resize());
  }
  /** A small screen hides simpler cars sooner. */
  get lod(): number { return this.q.lod * (phone ? 0.7 : 1); }
  apply(): void { const S = save.settings; this.q = LEVELS[S.quality]; const old = this.post; if (!old || old.samples !== this.q.samples) { this.post = new Post(this.renderer, this.q.samples); if (old) { Object.assign(this.post.state, old.state); old.dispose(); } } this.post.state.blur = S.blur * 0.9; this.post.state.bloom = S.bloom; this.post.state.grain = 0.3; this.renderer.shadowMap.enabled = this.q.shadows > 0; this.adapt = 1; this.known.clear(); this.resize(); }
  resize(): void { const dpr = Math.min(devicePixelRatio || 1, touchy ? 2.5 : 2), want = this.q.scale * (touchy ? 1.7 : 1); /* one unit on a phone covers two or three dots, held close to the eyes */ this.scale = Math.min(dpr, Math.max(0.5, want * (dpr > 1 ? 1 : Math.min(1, want)))) * this.adapt; const r = this.renderer, c = r.domElement; /* Setting its size empties the canvas, even when it stays the same. */ if (r.getPixelRatio() !== dpr || c.width !== Math.floor(innerWidth * dpr) || c.height !== Math.floor(innerHeight * dpr)) { r.setPixelRatio(dpr); r.setSize(innerWidth, innerHeight, false); } this.post?.size(innerWidth * this.scale, innerHeight * this.scale); }
  private known = new Map<string, number>(); private at = "";
  /** The seat costs more than the view from behind. Each keeps the resolution that worked for it, so that changing places doesn't mean finding it again step by step. */
  view(name: string): void { if (name === this.at) return; if (this.at) this.known.set(this.at, this.adapt); this.at = name; this.slow = 0; const a = this.known.get(name); if (a !== undefined && a !== this.adapt) { this.adapt = a; this.resize(); } }
  /** Drops the internal resolution when frames run long, and creeps back up when there is room. If the lowest is still too much, the quality goes down a step. */
  private tune(dt: number): void { if (!save.settings.autoQuality || document.hidden) return; this.slow += ((dt > 1 / 52 ? 1 : dt < 1 / 58 ? -0.25 : 0) - this.slow) * Math.min(1, dt * 1.2); if (this.slow > 0.6 && this.adapt > 0.5) { this.adapt = Math.max(0.5, this.adapt * 0.88); this.slow = 0; this.resize(); } else if (this.adapt <= 0.5 && dt > 1 / 45 && dt < 0.1 && (this.floor += dt) > 8) { this.floor = 0; const L = Object.keys(LEVELS) as Quality[], i = L.indexOf(save.settings.quality); if (i > 0) { save.settings.quality = L[i - 1]!; this.apply(); persist(); this.onStep?.(L[i - 1]!); } } else if (this.slow < -0.24 && this.adapt < 1) { this.adapt = Math.min(1, this.adapt * 1.05); this.slow = 0; this.resize(); } }
}
export const engine = new Engine();
