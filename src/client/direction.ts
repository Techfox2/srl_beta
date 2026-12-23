/** Race direction as you see it from the car: what the marshals show, and what runs on the big screens. It only tells what the race already knows. */
import { GREEN as RACING } from "../sim/pace.ts";
import { ROAD } from "../sim/pit.ts";
import { loopDiff } from "../sim/math.ts";
import type { RaceEvent } from "../sim/race.ts";
import { PAL, SPLASH, type Look } from "./gfx/looks.ts";
import { BLUE, DARK, FINISH, GREEN, SAFETY, YELLOW } from "./gfx/signage.ts";
import type { Session } from "./session.ts";
import { time as fmt } from "./ui/dom.ts";

export class Direction {
  private wait = 0; private next = 0; private page = 0; private free = -99; private readonly downSince: number[] = []; private best: { car: number; time: number } | null = null; private readonly looks: readonly Look[]; private readonly place: string;
  constructor(looks: readonly Look[], place: string) { this.looks = looks; this.place = place; }
  event(e: RaceEvent, now: number, s: Session): void { if (e.type === "finish" && e.pos === 1) s.world.air?.rockets(26); if (e.type === "go" || (e.type === "safety" && e.what === "green")) this.free = now; else if (e.type === "out") this.downSince[e.car] = now; else if (e.type === "fastest") this.best = { car: e.car, time: e.time }; if (e.type === "safety" || e.type === "finish" || e.type === "out") this.next = Math.min(this.next, 0.2); }

  /** Several times a second is plenty. */
  update(s: Session, dt: number): void {
    const side = s.world.side; if (!side) return; this.wait -= dt; this.next -= dt; if (this.wait <= 0) { this.wait = 0.2; this.flags(s); this.sky(s); }
    if (this.next <= 0 && side.screen) { this.next = 5.5; this.page++; this.paint(s, side.screen.canvas); side.screen.shown(); }
  }
  private lead = -1; private said = "";
  /** The lights in the sky follow the race: the leader's colours on the big car, his name in the drones. */
  private sky(s: Session): void {
    const r = s.race, w = r.order[0], l = w === undefined ? undefined : this.looks[w]; if (!l || r.cfg.mode !== "race") return; if (w !== this.lead) { this.lead = w!; s.world.tint(l.a, l.b); }
    const t = Math.floor(r.time / 14) % 3, last = (r.entrants[w!]?.name ?? "").split(" ").at(-1)!.toUpperCase().slice(0, 11), text = r.winnerAt > 0 ? last : r.pace.phase !== RACING ? "SC" : r.phase !== "run" ? "SRL" : t === 0 ? "SRL" : t === 1 ? `P1 ${l.num}` : `LAP ${Math.min(r.cfg.laps, Math.max(1, r.st[w!]!.lap))}`; if (text !== this.said) { this.said = text; s.world.air?.write(text); }
  }
  private flags(s: Session): void {
    const r = s.race, sig = s.world.side!.signals, L = r.track.length, slow = r.cfg.mode === "race" && r.pace.phase !== RACING, green = r.time - this.free < 8 || (r.cfg.mode !== "race" && r.time < 12), trouble: number[] = [], chased: number[] = [];
    if (r.phase === "run" && r.time - r.startAt > 7) r.cars.forEach((c, i) => { const q = r.st[i]!; if (q.finished || q.pit.at !== ROAD) return; if (q.out ? r.time - (this.downSince[i] ?? r.time) < 30 : c.speed < 9) trouble.push(c.loc.s); });
    // Blue for somebody about to be lapped.
    if (r.cfg.mode === "race") for (const p of s.players) { const me = r.st[p.car]!; for (const i of r.order) { const q = r.st[i]!; if (q.finished || q.out || i === p.car || q.prog - me.prog < L * 0.6) continue; const d = loopDiff(r.cars[p.car]!.loc.s, r.cars[i]!.loc.s, L); if (d > 0 && d < 90) { chased.push(r.cars[p.car]!.loc.s); break; } } }
    sig.at.forEach((at, i) => { const home = Math.min(at, L - at) < 180; sig.show(i, r.winnerAt > 0 ? (home ? FINISH : DARK) : slow ? SAFETY : trouble.some((q) => { const d = loopDiff(q, at, L); return d > -15 && d < 330; }) ? YELLOW : chased.some((q) => { const d = loopDiff(at, q, L); return d > -10 && d < 260; }) ? BLUE : green ? GREEN : DARK); });
  }

  private paint(s: Session, c: HTMLCanvasElement): void {
    const x = c.getContext("2d")!, r = s.race, W = c.width, H = c.height, race = r.cfg.mode === "race", font = (n: number, w = 900) => { x.font = `italic ${w} ${n}px "Archivo Variable", sans-serif`; }, name = (i: number) => r.entrants[i]?.name ?? "", fit = (t: string, n: number, w: number) => { do font(n--); while (n > 12 && x.measureText(t).width > w); };
    x.textBaseline = "middle"; x.textAlign = "left"; x.fillStyle = "#090a10"; x.fillRect(0, 0, W, H);
    if (race && r.winnerAt > 0) { const w = r.order[0]!, l = this.looks[w]!; x.fillStyle = l.a; x.fillRect(0, 0, W, H); x.fillStyle = l.b; x.fillRect(0, H - 46, W, 46); x.fillStyle = l.c; x.fillRect(0, H - 58, W, 12); x.textAlign = "center"; x.fillStyle = "#0b0c12"; x.fillRect(0, 52, W, 170); x.fillStyle = "#f3f0ea"; fit(name(w).toUpperCase(), 88, W - 70); x.fillText(name(w).toUpperCase(), W / 2, 118); font(44); x.fillText("WINS", W / 2, 186); return; }
    if (race && r.pace.phase !== RACING) { x.fillStyle = "#ffc800"; x.fillRect(0, 0, W, H); x.fillStyle = "#0b0c12"; x.fillRect(22, 22, W - 44, H - 44); x.fillStyle = "#ffc800"; x.textAlign = "center"; font(96); x.fillText("SAFETY CAR", W / 2, H / 2 + 6, W - 90); return; }
    const page = this.page % 3; if (page === 2) {
      SPLASH.slice(0, 3).forEach((q, i) => { x.save(); x.translate(W / 2, H * 0.72); x.rotate(-0.3); x.fillStyle = q; x.fillRect(-W, -20 + i * 40, W * 2, 22); x.restore(); }); x.textAlign = "center"; x.fillStyle = "#f3f0ea";
      if (race && this.best) { font(40); x.fillStyle = PAL.yellow; x.fillText("FASTEST LAP", W / 2, 66); x.fillStyle = "#f3f0ea"; font(92); x.fillText(fmt(this.best.time), W / 2, 144); fit(name(this.best.car).toUpperCase(), 46, W - 80); x.fillText(name(this.best.car).toUpperCase(), W / 2, 214); } else { fit(this.place, 130, W - 70); x.fillText(this.place, W / 2, 130); } return;
    }
    // The running order, or the best times.
    const at = page === 1 && r.order.length > 7 ? Math.max(0, Math.min(r.order.length - 6, (s.players[0] ? r.st[s.players[0].car]!.pos : 7) - 3)) : 0; x.fillStyle = PAL.yellow; x.fillRect(0, 0, W, 50); x.fillStyle = "#0b0c12"; font(34); x.fillText(race ? "LIVE" : "BEST TIMES", 20, 27); x.textAlign = "right"; if (race) x.fillText(`LAP ${Math.min(r.cfg.laps, Math.max(1, r.st[r.order[0]!]!.lap))} / ${r.cfg.laps}`, W - 20, 27);
    r.order.slice(at, at + 6).forEach((i, k) => { const y = 78 + k * 51, l = this.looks[i]; if (!l) return; x.fillStyle = k % 2 ? "#12141c" : "#191c26"; x.fillRect(0, y - 25, W, 49); x.fillStyle = l.a; x.fillRect(74, y - 25, 12, 49); x.fillStyle = l.b; x.fillRect(86, y - 25, 7, 49); x.fillStyle = "#f3f0ea"; x.textAlign = "right"; font(34); x.fillText(String(at + k + 1), 58, y + 1); x.textAlign = "left"; font(32, 800); x.fillText(name(i), 112, y + 1, 330); x.textAlign = "right"; font(28, 700); x.fillStyle = "#aab0bd"; const st = r.st[i]!; x.fillText(st.out ? "OUT" : !race ? (st.best < Infinity ? fmt(st.best) : "") : at + k === 0 ? "" : gap(s, i), W - 20, y + 1); });
  }
}
function gap(s: Session, i: number): string { const r = s.race, a = r.st[r.order[0]!]!.prog, b = r.st[i]!.prog, L = r.track.length; return a - b > L ? `+${Math.floor((a - b) / L)} LAP` : `+${Math.max(0, (a - b) / Math.max(18, r.cars[i]!.speed)).toFixed(1)}`; }
