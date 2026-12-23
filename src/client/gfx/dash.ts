/** The screens in the cars: a canvas with two pictures, the one on the steering wheel above, the one on the dashboard below. */
import * as THREE from "three";
import { clamp01 } from "../../sim/math.ts";
import type { Race } from "../../sim/race.ts";
import { save } from "../store.ts";
import { time } from "../ui/dom.ts";

const W = 320, H = 160, INK = "#f2efe8", DIM = "#6f7687", LIT = "#75e8f1", HOT = "#ff5a4d", GO = "#fcf551", FONT = '"Archivo Variable", sans-serif', MONO = '"Martian Mono Variable", monospace';
const canvas = (): [CanvasRenderingContext2D, THREE.CanvasTexture] => { const c = document.createElement("canvas"); c.width = W; c.height = H * 2; const x = c.getContext("2d")!, t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return [x, t]; };
const write = (x: CanvasRenderingContext2D, s: string, px: number, py: number, size: number, col = INK, align: CanvasTextAlign = "center", font = FONT, weight = 800): void => { x.font = `${weight} ${size}px ${font}`; x.fillStyle = col; x.textAlign = align; x.textBaseline = "middle"; x.fillText(s, px, py); };
let idle: THREE.CanvasTexture | null = null;
/** What the screens show while nobody races: the league's name on black. */
export function idleScreen(): THREE.CanvasTexture { if (!idle) { const [x, t] = canvas(); x.fillStyle = "#05070b"; x.fillRect(0, 0, W, H * 2); for (const y of [H / 2, H * 1.5]) write(x, "SRL", W / 2, y, 64, "#3f7f88"); idle = t; } return idle; }

export class Dash {
  readonly tex: THREE.CanvasTexture; private x: CanvasRenderingContext2D; private t = 1;
  constructor() { [this.x, this.tex] = canvas(); }
  /** Ten pictures a second are enough for a screen of this size. */
  update(dt: number, R: Race, car: number): void {
    if ((this.t += dt) < 0.1) return; this.t = 0;
    const x = this.x, c = R.cars[car]!, st = R.st[car]!, sp = R.sp[car]!, volt = sp.kind === "surge", race = R.cfg.mode === "race", rev = clamp01((c.rpm / c.spec.redline - 0.45) / 0.53), v = Math.round(c.speed * (save.settings.units === "kmh" ? 3.6 : 2.23694));
    x.fillStyle = "#05070b"; x.fillRect(0, 0, W, H * 2);
    // On the wheel: lights, gear, speed, and what the button does.
    for (let i = 0; i < 12; i++) { x.fillStyle = rev * 12 > i + 0.5 ? (i < 6 ? LIT : i < 10 ? GO : HOT) : "#1c212c"; x.fillRect(12 + i * 25, 8, 21, 13); }
    write(x, c.gear < 0 ? "R" : c.spec.gears.length === 1 ? "D" : String(c.gear), W / 2, 84, 104); write(x, String(v), 60, 74, 46, INK, "center", MONO, 600); write(x, save.settings.units === "kmh" ? "km/h" : "mph", 60, 106, 18, DIM);
    const share = volt && race ? sp.energy : sp.charge, more = volt && race ? sp.energy - R.left(car) : 0; write(x, `${Math.round(share * 100)}`, 260, 74, 46, volt && race ? (more < -0.02 ? HOT : more > 0.02 ? LIT : INK) : sp.active ? GO : INK, "center", MONO, 600); write(x, volt && race ? "battery" : "boost", 260, 106, 18, DIM);
    x.fillStyle = "#1c212c"; x.fillRect(12, 138, W - 24, 12); x.fillStyle = sp.active ? GO : volt && race ? "#5cc2b0" : LIT; x.fillRect(12, 138, (W - 24) * clamp01(share), 12);
    // On the dashboard: place, lap, times and the tyres.
    const lap = st.lap > 0 && R.phase !== "grid" ? R.time - st.lapStart : 0; x.save(); x.translate(0, H);
    write(x, race ? `P${st.pos}` : "–", 18, 30, 44, INK, "left"); write(x, race ? `Lap ${Math.max(1, Math.min(st.lap, R.cfg.laps))}/${R.cfg.laps}` : "Practice", W - 18, 30, 26, DIM, "right"); write(x, lap > 0 ? time(lap, 1) : "0:00.0", 18, 82, 48, GO, "left", MONO, 600);
    write(x, st.last ? `Last ${time(st.last)}` : "", 18, 132, 22, DIM, "left", MONO, 500); for (let i = 0; i < 4; i++) { const T = c.temp[i]!; x.fillStyle = T < 70 ? LIT : T < 112 ? "#5cc2b0" : T < 128 ? GO : HOT; x.fillRect(W - 58 + (i % 2) * 24, 64 + (i >> 1) * 38, 16, 30); }
    x.restore(); this.tex.needsUpdate = true;
  }
  dispose(): void { this.tex.dispose(); }
}
