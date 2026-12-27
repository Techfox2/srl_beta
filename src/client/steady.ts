/**
 * Holds the frame rate. Every three quarters of a second it looks how many pictures came late, and then gives up some resolution, as much as the delay suggests. If two steps bring nothing, the dots are not to blame, and
 * it takes them back. When all is well for a while it creeps back up. Changing the size makes the graphics chip clear its desk, and that is a small jolt of its own. So whatever has failed is tried again less and less often.
 */
export type Verdict = "keep" | "size" | "simpler";
/** Windows of 0.75 s. */ const CALM = 8, REST = 26, MOST = 200;
export class Steady {
  /** Share of the resolution that is left. */ adapt = 1; /** Half the pace, because the full one could not be held. */ half = false;
  private sum = 0; private n = 0; private late = 0; private rest = 0; private tried = 0; private vain = 0; /** The last step was large enough to tell something. */ private moved = false; private good = 1; private well = 0; private floor = 0; private patience = CALM; private pause = REST; private sinceUp = 1e9; private readonly least: number; private readonly halves: boolean;
  /** least: the smallest share. halves: may go to half the pace, as a phone does. */
  constructor(least: number, halves: boolean) { this.least = least; this.halves = halves; }
  /** Forgets everything, after somebody has changed the settings. */
  reset(): void { this.adapt = 1; this.half = false; this.vain = this.tried = this.rest = this.floor = this.well = 0; this.moved = false; this.patience = CALM; this.pause = REST; this.sinceUp = 1e9; this.skip(); }
  /** What was counted so far says nothing about what comes now. */
  skip(): void { this.sum = this.n = this.late = 0; }
  /** Another view, with what worked for it before. True if the size changes. */
  turn(a: number | undefined): boolean { this.skip(); this.rest = 1; this.tried = this.vain = 0; this.moved = false; this.sinceUp = 1e9; if (a === undefined || a === this.adapt) return false; this.adapt = a; return true; }
  /** One picture. want: seconds it may take. */
  step(dt: number, want: number): Verdict {
    this.sum += dt; this.n++; if (dt > want * 1.35) this.late++; if (this.sum < 0.75 || this.n < 10) return "keep"; const mean = this.sum / this.n, late = this.late / this.n; this.skip(); this.sinceUp++; if (this.rest > 0) { this.rest--; return "keep"; }
    if (late > 0.3) {
      this.well = 0; if (this.moved) this.vain = mean > this.tried * 0.95 ? this.vain + 1 : 0; this.moved = false;
      if (this.vain >= 2) { this.adapt = this.good; this.vain = this.tried = 0; this.rest = this.pause; this.pause = Math.min(MOST, this.pause * 2); if (this.halves && !this.half && mean > 1 / 50) this.half = true; return "size"; }
      if (this.adapt > this.least) { /* The last step up was one too many. */ if (this.sinceUp < 12) this.patience = Math.min(MOST, this.patience * 2); this.sinceUp = 1e9; if (!this.tried || !this.vain) this.good = this.adapt; this.tried = mean; const was = this.adapt; this.adapt = Math.max(this.least, was * Math.min(0.94, Math.max(0.78, Math.sqrt(want / mean)))); this.moved = this.adapt < was * 0.96; this.rest = 1; return "size"; }
      if ((this.floor += 0.75) > 8) { this.floor = 0; return "simpler"; } return "keep";
    }
    this.tried = this.vain = 0; this.moved = false; if (late >= 0.06) { this.well = 0; return "keep"; } this.floor = 0;
    if (this.adapt < 1 && ++this.well >= this.patience) { this.well = 0; this.sinceUp = 0; this.adapt = Math.min(1, this.adapt * 1.06); this.rest = 1; return "size"; } return "keep";
  }
}
/** Every how many refreshes of the screen a picture is drawn. `rate`: pictures a second at most, or none for as many as the screen shows. */
export const every = (screen: number, rate: number | null): number => (rate === null ? 1 : Math.max(1, Math.round(1 / rate / screen - 0.17)));
/** How long a picture may take before resolution is given up. A fast screen is no reason to: sixty sharp pictures look better than 144 blurred ones. */
export const allowed = (screen: number, turns: number): number => Math.max(screen * turns, 1 / 60);
