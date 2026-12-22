/** The renderer, the picture settings and the main loop. */
import * as THREE from "three";
import { Post } from "./gfx/post.ts";
import { pollMenus } from "./input.ts";
import { save, type Quality } from "./store.ts";

interface Level { scale: number; samples: number; shadows: number; detail: number }
export const LEVELS: Record<Quality, Level> = { low: { scale: 0.7, samples: 0, shadows: 0, detail: 0.35 }, medium: { scale: 0.9, samples: 2, shadows: 1024, detail: 0.6 }, high: { scale: 1.25, samples: 4, shadows: 2048, detail: 0.85 }, ultra: { scale: 2, samples: 4, shadows: 4096, detail: 1.2 } };

class Engine {
  renderer!: THREE.WebGLRenderer; post!: Post; readonly eye = new THREE.Vector3(); q: Level = LEVELS.high; scale = 1; private adapt = 1; fps = 60; frame: ((dt: number, now: number) => void) | null = null; private last = 0; private slow = 0; time = 0; readonly each = new Set<(dt: number) => void>();
  start(canvas: HTMLCanvasElement): void {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance", antialias: false, alpha: false })); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = true;
    this.apply(); const loop = (now: number) => { requestAnimationFrame(loop); const dt = Math.min(0.1, Math.max(0.0005, (now - this.last) / 1000)); this.last = now; this.time += dt; this.fps += (1 / dt - this.fps) * 0.05; this.tune(dt); pollMenus(now); for (const f of [...this.each]) f(dt); this.frame?.(dt, now); }; requestAnimationFrame((t) => { this.last = t; requestAnimationFrame(loop); }); addEventListener("resize", () => this.resize());
  }
  apply(): void { const S = save.settings; this.q = LEVELS[S.quality]; const old = this.post; if (!old || old.samples !== this.q.samples) { this.post = new Post(this.renderer, this.q.samples); if (old) { Object.assign(this.post.state, old.state); old.dispose(); } } this.post.state.blur = S.blur * 0.9; this.post.state.bloom = S.bloom; this.post.state.grain = 0.3; this.renderer.shadowMap.enabled = this.q.shadows > 0; this.adapt = 1; this.resize(); }
  resize(): void { const dpr = Math.min(devicePixelRatio || 1, 2); this.scale = Math.min(dpr, Math.max(0.5, this.q.scale * (dpr > 1 ? 1 : Math.min(1, this.q.scale)))) * this.adapt; this.renderer.setPixelRatio(dpr); this.renderer.setSize(innerWidth, innerHeight, false); this.post?.size(innerWidth * this.scale, innerHeight * this.scale); }
  /** Drops the internal resolution when frames run long, and creeps back up when there is room. */
  private tune(dt: number): void { if (!save.settings.autoQuality || document.hidden) return; this.slow += ((dt > 1 / 52 ? 1 : dt < 1 / 58 ? -0.25 : 0) - this.slow) * Math.min(1, dt * 1.2); if (this.slow > 0.6 && this.adapt > 0.5) { this.adapt = Math.max(0.5, this.adapt * 0.88); this.slow = 0; this.resize(); } else if (this.slow < -0.24 && this.adapt < 1) { this.adapt = Math.min(1, this.adapt * 1.05); this.slow = 0; this.resize(); } }
}
export const engine = new Engine();
