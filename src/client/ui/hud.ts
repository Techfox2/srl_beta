/** The race display. One per local player. Reads the race; never changes it. */
import { win } from "../device.ts";
import { clamp, clamp01, loopDiff, mod, smooth } from "../../sim/math.ts";
import { boxU, fixTime, LANE_IN, PIT_LIMIT, pitU, ROAD, SERVICE, tyreName } from "../../sim/pit.ts";
import type { RaceEvent } from "../../sim/race.ts";
import { CALLED, HOME, LEADING } from "../../sim/pace.ts";
import { flow, VOLT } from "../../sim/special.ts";
import type { Track } from "../../sim/track.ts";
import { labelFor } from "../input.ts";
import { Touch } from "./touch.ts";
import type { Session } from "../session.ts";
import { save } from "../store.ts";
import { clear, cls, el, move, signed, text, time } from "./dom.ts";

export const SPECIAL: Record<string, { name: string; how: string }> = {
  none: { name: "", how: "" },
  slingshot: { name: "Slingshot", how: "Sit in the tow to charge it. Pull out, then release." }, push: { name: "Push", how: "Six shots of extra power per race. Eight seconds each." }, redline: { name: "Redline", how: "Hold for more boost. Heat builds. Past the line, the engine pays." },
  drs: { name: "DRS", how: "Within a second of the car ahead, on a marked straight, your flaps open." }, override: { name: "Override", how: "Cross the line within a second of the car ahead to earn extra power for the lap." }, surge: { name: "Surge", how: "In a race, drive over the lit zone off the racing line: 600 instead of 450 kilowatts for 24 seconds. Watch the battery. Braking fills it, lifting early saves it. In practice and qualifying you have the 600 all the time." }, hybrid: { name: "Hybrid", how: "440 horsepower on the front wheels, for twelve seconds. Braking fills the battery, and full throttle does a little. Hold to spend it, best out of a slow corner." },
};
const FAULT: Record<string, string> = { contact: "causing a collision", limits: "track limits", "wrong-way": "driving against the race", ramming: "driving into another car on purpose", jump: "jumping the start", speeding: "speeding in the pit lane", "no-stop": "leaving out a pit stop" };
const abbr = (n: string): string => { const w = n.trim().split(/\s+/); return (w.length > 1 ? w[w.length - 1]! : w[0] || "???").replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase(); };

export class Hud {
  readonly root: HTMLElement; private s: Session; private car: number; private t = 1; private slow = 1;
  private pos = el("b"); private of = el("span"); private lap = el("div", { class: "h-lap" }); private tower = el("ol", { class: "h-tower" }); private rows: { li: HTMLLIElement; p: HTMLElement; n: HTMLElement; g: HTMLElement; car: number }[] = [];
  private cur = el("div", { class: "h-cur" }); private last = el("div", { class: "h-row" }); private best = el("div", { class: "h-row" }); private delta = el("div", { class: "h-delta" });
  private gear = el("div", { class: "h-gear" }); private speed = el("div", { class: "h-speed" }); private revs: HTMLElement[] = []; private pedT = el("i", { class: "t" }); private pedB = el("i", { class: "b" }); private sp = el("div", { class: "h-special" }); private spN = el("span"); private spK = el("kbd"); private spBar = el("i"); private spC = el("em"); /** The Volt's battery, and a mark where it should be by now. */ private en: { bar: HTMLElement; plan: HTMLElement; text: HTMLElement; box: HTMLElement } | null = null;
  private map = el("canvas", { class: "h-map", width: 420, height: 420 }); private mapPath: Path2D | null = null; private mt = { k: 1, x: 0, z: 0 }; private tyres: HTMLElement[] = []; private body: HTMLElement[] = [];
  private flash = el("div", { class: "h-flash" }); private steward = el("div", { class: "h-steward", role: "status" }); private radio = el("div", { class: "h-radio", role: "status" }); private lights = el("div", { class: "h-lights" }); private near = [el("div", { class: "h-near l" }), el("div", { class: "h-near r" })]; private lit = -1; private tq = 0; private sq = 0; private rq = 0;
  private bestTrace: Float32Array | null = null; private trace: Float32Array; private lapSeen = 0; private bestTime = Infinity; private wrong = el("div", { class: "h-wrong" }, "Wrong way");
  private pit = el("div", { class: "h-pit" }); private pitH = el("b"); private pitS = el("span"); private pitB = el("i"); private owe = el("div", { class: "h-owe" }); private oweT = el("span"); private oweK = el("kbd"); private fixing = false; private lane: Path2D | null = null;
  private rear = el("div", { class: "h-rear" }); private rearN = el("b"); private rearG = el("span");
  extra = el("div", { class: "h-extra" }); private br = el("div", { class: "h-br" }); /** The buttons for thumbs, while a touchscreen is steering. */ thumbs: Touch | null = null;
  /** On a phone you see the one ahead and the one behind. Everybody else, and the map, for a few seconds after a tap on your position. */ private duel = el("div", { class: "h-duel" }); private foes = [0, 1].map(() => { const n = el("b"), g = el("em"), p = el("p", { hidden: "" }, n, g); this.duel.append(p); return { p, n, g }; }); private open = 0; private odd = false; private ring = -1; private line = el("i");

  constructor(s: Session, car: number, index: number, of: number) {
    this.s = s; this.car = car; const race = s.race.cfg.mode === "race", S = save.settings; this.trace = new Float32Array(Math.ceil(s.race.track.length / 10) + 2).fill(-1);
    this.root = el("div", { class: `hud ${race ? "race" : "clocked"} ${of > 1 ? `split s${index}` : ""} hud-${S.hud}`, style: { "--hud": String(S.textSize) } });
    const rev = el("div", { class: "h-revs" }); for (let i = 0; i < 15; i++) { const q = el("i"); this.revs.push(q); rev.append(q); }
    const car2 = el("div", { class: "h-car" }); for (const c of ["fl", "fr", "rl", "rr"]) { const q = el("i", { class: `ty ${c}` }); this.tyres.push(q); car2.append(q); } for (const c of ["front", "rear", "left", "right"]) { const q = el("i", { class: `bd ${c}` }); this.body.push(q); car2.append(q); }
    this.sp.append(el("div", { class: "h-sp-top" }, this.spN, this.spC, this.spK), el("div", { class: "h-bar" }, this.spBar)); for (let i = 0; i < 5; i++) this.lights.append(el("i"));
    this.root.append(el("div", { class: "h-tl" }, race ? el("div", { class: "h-pos" }, this.pos, this.of) : null, this.lap, this.owe, race && of < 2 ? this.duel : null, race && of < 2 ? this.tower : null), el("div", { class: "h-tr" }, this.cur, this.delta, this.last, this.best, this.extra), el("div", { class: "h-bl" }, this.map, this.radio), this.br, this.lights, this.steward, this.flash, this.pit, this.wrong, this.rear, ...this.near); this.rear.append(this.rearN, this.rearG); this.br.append(el("div", { class: "h-dash" }, car2, el("div", { class: "h-main" }, rev, el("div", { class: "h-line" }, this.line), el("div", { class: "h-num" }, this.gear, this.speed, el("div", { class: "h-ped" }, this.pedB, this.pedT)))), this.sp); this.owe.append(this.oweT, this.oweK); this.pit.append(this.pitH, this.pitS, el("div", { class: "h-bar" }, this.pitB));
    document.getElementById("ui")!.append(this.root); text(this.of, `/${s.race.entrants.length}`); const kind = s.race.sp[car]!.kind; text(this.spN, kind === "surge" && !race ? "Full power" : SPECIAL[kind]!.name); this.sp.hidden = kind === "none"; if (s.race.cfg.car === "kart") this.root.classList.add("kart"); this.drawMap(s.race.track); this.buildTower(); if (kind === "surge" && race) { const bar = el("i"), plan = el("b"), t = el("em"), box = el("div", { class: "h-en" }, el("span", {}, "Battery"), t, el("div", { class: "h-bar" }, bar, plan)); this.en = { bar, plan, text: t, box }; this.sp.append(box); } this.lights.hidden = true; this.wrong.hidden = true;
  }
  show(on: boolean): void { this.root.style.visibility = on ? "" : "hidden"; }
  /** Swaps between the display for a desk and the one with thumbs on it. */
  touch(on: boolean): void { if (on === !!this.thumbs) return; if (on) { this.thumbs = new Touch(this.sp, !!this.s.race.track.pit && this.s.race.cfg.mode !== "quali", () => this.board()); this.root.append(this.thumbs.root); } else { this.thumbs!.free(); this.thumbs!.root.remove(); this.thumbs = null; this.br.append(this.sp); } this.root.classList.toggle("thumbs", on); this.ring = -1; }
  /** Shows everybody and the map, or puts them away again. */
  private board(): void { this.open = this.open > 0 ? 0 : 7; this.root.classList.toggle("h-all", this.open > 0); if (this.open) { this.fits = 0; if (this.s.race.cfg.mode === "race") this.towerUpdate(); this.paintMap(); } }
  private foe(k: number, car: number | undefined, gap: number, on: boolean): void { const f = this.foes[k]!, there = car !== undefined && !this.s.race.st[car]!.out; if (f.p.hidden === there) f.p.hidden = !there; if (!there) return; text(f.n, abbr(this.s.race.entrants[car]!.name)); const c = this.s.o.looks[car]?.b ?? "#fff"; if (f.p.dataset.c !== c) { f.p.dataset.c = c; f.p.style.setProperty("--c", c); } text(f.g, this.s.race.st[car]!.pit.at !== ROAD ? "PIT" : !on ? "" : gap > 90 ? "lap" : gap.toFixed(1)); }
  dispose(): void { this.thumbs?.free(); this.root.remove(); }
  private buildTower(): void { const n = this.s.race.entrants.length; for (let i = 0; i < Math.min(n, 21); i++) { const p = el("span"), nn = el("b"), g = el("em"), li = el("li", {}, p, nn, g); this.rows.push({ li, p, n: nn, g, car: -1 }); this.tower.append(li); } }
  private drawMap(t: Track): void { const b = t.bounds, w = Math.max(b.maxX - b.minX, b.maxZ - b.minZ), k = 360 / w; this.mt = { k, x: 210 - ((b.minX + b.maxX) / 2) * k, z: 210 - ((b.minZ + b.maxZ) / 2) * k }; const p = new Path2D(); for (let i = 0; i <= t.n; i += 2) { const j = i % t.n; p.lineTo(t.px[j]! * k + this.mt.x, t.pz[j]! * k + this.mt.z); } p.closePath(); this.mapPath = p; if (t.pit) { const P = t.pit, l = (this.lane = new Path2D()), o = 11 / k; for (let u = P.a - 60; u <= P.c + 60; u += 10) { const i = mod(Math.round((P.s0 + u) / t.ds), t.n), d = P.side * o * smooth(P.a - 60, P.a - 10, u) * (1 - smooth(P.c + 10, P.c + 60, u)); l.lineTo((t.px[i]! - t.tz[i]! * d) * k + this.mt.x, (t.pz[i]! + t.tx[i]! * d) * k + this.mt.z); } } }
  private paintMap(): void {
    const c = this.map.getContext("2d")!, R = this.s.race; c.clearRect(0, 0, 420, 420); c.lineJoin = "round"; c.strokeStyle = "rgba(8,9,14,.75)"; c.lineWidth = 15; c.stroke(this.mapPath!); c.strokeStyle = "#e9e6df"; c.lineWidth = 5; c.stroke(this.mapPath!); if (this.lane) { c.lineWidth = 2.5; c.strokeStyle = R.st[this.car]!.pit.want ? "#fcf551" : "#9aa0b4"; c.stroke(this.lane); } const t = R.track; c.fillStyle = "#fcf551"; c.fillRect(t.px[0]! * this.mt.k + this.mt.x - 3, t.pz[0]! * this.mt.k + this.mt.z - 9, 6, 18);
    for (let q = R.order.length - 1; q >= 0; q--) { const i = R.order[q]!; if (R.st[i]!.out || i === this.car) continue; const v = R.cars[i]!; c.beginPath(); c.arc(v.p.x * this.mt.k + this.mt.x, v.p.z * this.mt.k + this.mt.z, 8, 0, 7); c.fillStyle = q === 0 ? "#fcf551" : R.entrants[i]!.ai ? "#9aa0b4" : "#75e8f1"; c.fill(); } if (R.pace.phase && R.safety) { const q = R.safety.p; c.beginPath(); c.arc(q.x * this.mt.k + this.mt.x, q.z * this.mt.k + this.mt.z, 11, 0, 7); c.fillStyle = "#ff9a1f"; c.fill(); c.lineWidth = 3; c.strokeStyle = "#101219"; c.stroke(); } const v = R.cars[this.car]!; c.beginPath(); c.arc(v.p.x * this.mt.k + this.mt.x, v.p.z * this.mt.k + this.mt.z, 13, 0, 7); c.fillStyle = "#d35faa"; c.fill(); c.lineWidth = 4; c.strokeStyle = "#fff"; c.stroke();
  }
  /** From the seat the car's own displays say how fast it is, and the picture stays free. */
  aboard(on: boolean): void { this.root.classList.toggle("aboard", on); }
  /** The driver looks over the shoulder. */
  behind(on: boolean): void { this.root.classList.toggle("looking", on); if (on) this.follower(); }
  private follower(): void { const R = this.s.race, st = R.st[this.car]!, o = R.cfg.mode === "race" ? R.order[st.pos] : undefined; const there = o !== undefined && !R.st[o]!.out; text(this.rearN, there ? R.entrants[o]!.name : "Nobody behind you"); text(this.rearG, there && R.phase === "run" ? `+${Math.min(99, R.gap(this.car, -1)).toFixed(1)}` : ""); }
  /** Big word in the middle for a moment. */
  shout(s: string, cls = "", sec = 1.6): void { this.flash.className = `h-flash on ${cls}`; text(this.flash, s); this.flash.style.animation = "none"; void this.flash.offsetWidth; this.flash.style.animation = ""; this.tq = sec; }
  /** The Steward speaks. */
  watch(s: string, bad = false, sec = 5): void { const real = this.s.o.real; clear(this.steward); this.steward.append(real ? el("b", {}, "Race control") : el("i", { class: "eye" }), el("span", {}, s)); this.steward.className = `h-steward on${bad ? " bad" : ""}${real ? " real" : ""}`; this.sq = sec; this.root.classList.add("stern"); }
  say(who: string, s: string, sec: number): void { if (!save.settings.captions) return; clear(this.radio); this.radio.append(el("b", {}, who), el("span", {}, s)); this.radio.className = "h-radio on"; this.rq = sec; }

  event(e: RaceEvent): void {
    if (e.type === "lights") { this.lights.hidden = false; [...this.lights.children].forEach((x, i) => x.classList.toggle("on", i < e.n)); }
    if (e.type === "safety" && e.what === "green" && !this.s.race.st[this.car]!.out) this.shout("Green", "go", 1.8);
    if (e.type === "go") { this.lights.classList.add("go"); setTimeout(() => { this.lights.hidden = true; this.lights.classList.remove("go"); }, 900); }
    if (!("car" in e) || e.car !== this.car) return; const nm = save.driver.name || "Driver";
    if (e.type === "lap") { if (e.valid && e.time < this.bestTime) { this.bestTime = e.time; this.bestTrace = this.trace.slice(); } if (this.s.race.cfg.mode === "race" && e.lap === this.s.race.cfg.laps - 1) this.shout("Final lap", "yellow"); else if (e.best) this.shout(time(e.time), "best"); }
    if (e.type === "pass" && e.pos <= 3) this.shout(`P${e.pos}`, "best", 1.2);
    if (e.type === "limits") this.watch(e.n ? `Track limits. ${e.n % 4 === 0 ? "That is four." : `${e.n % 4} of 4.`}` : "Lap deleted. Track limits.", true, 3);
    if (this.s.o.real) { const n = `Car ${this.s.race.entrants[this.car]!.num}`; if (e.type === "warning") this.watch(`${n}, warning for contact`, true); if (e.type === "penalty") this.watch(`${n}, ${e.sec} seconds for ${FAULT[e.why]}`, true, 6); }
    else { if (e.type === "warning") this.watch(`${nm}. I saw that. One more and it costs you.`, true); if (e.type === "penalty") this.watch(`${nm}. ${e.sec} seconds for ${FAULT[e.why]}.`, true, 6); if (e.type === "dq") this.watch(`${nm}. You are removed from this session for ${FAULT[e.why]}.`, true, 9); }
    if (e.type === "finish") this.shout(`P${e.pos}`, e.pos <= 3 ? "best" : "", 4); if (e.type === "out") this.shout("Out", "bad", 4); if (e.type === "pit" && e.what === "box") this.fixing = fixTime(this.s.race.cars[this.car]!.dmg) > 0.3; if (e.type === "pit" && e.what === "go") this.shout("Go", "best", 0.8);
  }
  update(dt: number): void {
    const s = this.s, R = s.race, c = R.cars[this.car]!, st = R.st[this.car]!, S = save.settings, race = R.cfg.mode === "race", now = R.time, sp = R.sp[this.car]!;
    if (this.tq > 0 && (this.tq -= dt) <= 0) this.flash.className = "h-flash"; if (this.sq > 0 && (this.sq -= dt) <= 0) { this.steward.className = "h-steward"; this.root.classList.remove("stern"); } if (this.rq > 0 && (this.rq -= dt) <= 0) this.radio.className = "h-radio"; if (this.open > 0 && (this.open -= dt) <= 0) this.root.classList.remove("h-all");
    // Thirty times a second is plenty for numbers, and half the work for a phone.
    const T = this.thumbs; if (!T || (this.odd = !this.odd)) {
      const v = c.speed * (S.units === "kmh" ? 3.6 : 2.23694), rf = clamp01((c.rpm / c.spec.redline - 0.45) / 0.53); text(this.speed, String(Math.round(v))); text(this.gear, st.pit.at === SERVICE ? "N" : c.gear < 0 ? "R" : c.spec.gears.length === 1 ? "D" : String(c.gear)); this.gear.classList.toggle("shift", rf > 0.95 && c.spec.gears.length > 1);
      const charge = sp.kind === "surge" && !race ? clamp01(Math.abs(flow(c)) / VOLT.surge) : clamp(T && this.en ? sp.energy : sp.charge, 0, 1); cls(this.sp, `h-special ${sp.active ? "active" : sp.ready ? "ready" : ""} ${sp.kind === "redline" && sp.charge > 0.98 ? "hot" : ""}${T?.special ? " on" : ""}`);
      if (T) { move(this.line, `scaleX(${(1 - rf).toFixed(2)})`); const k = Math.round(charge * 72) / 72; if (k !== this.ring) { this.ring = k; this.sp.style.setProperty("--k", k.toFixed(3)); } }
      else { const lit = Math.round(rf * 15); if (lit !== this.lit) { this.lit = lit; this.revs.forEach((r, i) => r.classList.toggle("on", i < lit)); } move(this.pedT, `scaleY(${c.throttle.toFixed(2)})`); move(this.pedB, `scaleY(${c.brake.toFixed(2)})`); move(this.spBar, `scaleX(${charge.toFixed(3)})`); }
    }
    if (T) { const o = s.players.find((p) => p.car === this.car)!, due = R.stops > st.pit.stops && st.lap > 1; T.update(dt, c, { running: R.phase === "run" && !o.auto && !st.finished && !st.out, wrong: st.wrongT > 1.6, order: o.slot.order, pit: st.pit, need: due || o.slot.order > 0 || st.pit.at !== ROAD || Math.max(c.wear[0]!, c.wear[1]!, c.wear[2]!, c.wear[3]!) > 0.55 || fixTime(c.dmg) > 2 }); }
    // Delta to the best lap, sampled every 10 m.
    const lapT = st.lap > 0 && R.phase !== "grid" ? now - st.lapStart : 0; if (st.lap !== this.lapSeen) { this.lapSeen = st.lap; this.trace = new Float32Array(this.trace.length).fill(-1); } const b = Math.floor(c.loc.s / 10); if (st.lap > 0) this.trace[b] = lapT;
    this.t += dt; if (this.t < 0.066) return; this.slow += this.t; this.t = 0;
    text(this.cur, R.phase === "done" ? "" : lapT > 0 ? time(lapT, 1) : "0:00.0"); const ref = this.bestTrace?.[b] ?? -1; const d = ref >= 0 && lapT > 1 ? lapT - ref : NaN; text(this.delta, Number.isNaN(d) ? "" : signed(d, 2)); cls(this.delta, `h-delta ${d < 0 ? "up" : "down"}`);
    if (this.slow > 0.24) {
      if (this.en) { const left = R.left(this.car), more = sp.energy - left; this.en.bar.style.transform = `scaleX(${sp.energy.toFixed(3)})`; this.en.plan.style.left = `${(left * 100).toFixed(1)}%`; text(this.en.text, `${(sp.energy * VOLT.battery).toFixed(1)} kWh`); cls(this.en.box, `h-en ${more < -0.02 ? "low" : more > 0.02 ? "high" : ""}`); }
      this.slow = 0; text(this.pos, String(st.pos)); const left = R.cfg.duration ? Math.max(0, R.cfg.duration - R.elapsed) : 0; text(this.lap, race ? `Lap ${clamp(st.lap, 1, R.cfg.laps)}/${R.cfg.laps}` : R.cfg.duration ? time(Math.max(0.01, left), 0) : "Practice"); this.lap.classList.toggle("urgent", !race && !!R.cfg.duration && left < 60);
      text(this.last, st.last ? `Last ${time(st.last)}` : ""); text(this.best, st.best < Infinity ? `Best ${time(st.best)}` : ""); this.spK.hidden = sp.kind === "surge"; text(this.spK, labelFor("boost", s.players.find((p) => p.car === this.car)!.slot.device)); const shut = race && ["push", "drs", "override", "surge"].includes(sp.kind) && !sp.active ? (R.cfg.wet ? "not in the rain" : st.lap < 2 ? "from lap 2" : "") : ""; text(this.spC, sp.kind === "surge" && !race ? `${VOLT.surge} kW` : shut ? shut : sp.kind === "surge" && sp.active ? `${VOLT.surge} kW` : sp.kind === "push" || sp.kind === "surge" ? `${sp.count} left` : sp.kind === "redline" && sp.charge > 0.98 ? "too hot" : sp.active ? "on" : sp.ready ? "ready" : "");
      this.tyres.forEach((x, i) => { const t = c.temp[i]!; x.style.background = c.dmg.susp[i]! >= 1 ? "#0b0c12" : t < 70 ? "#75e8f1" : t < 112 ? "#5cc2b0" : t < 128 ? "#fcf551" : "#e5352b"; x.style.opacity = String(1 - c.wear[i]! * 0.5); }); const D = c.dmg; [D.front, D.rear, D.left, D.right].forEach((x, i) => { this.body[i]!.style.background = x < 0.06 ? "rgba(233,230,223,.28)" : x < 0.4 ? "#fcf551" : "#e5352b"; }); if (race && (T ? this.open > 0 : S.hud === "full")) this.towerUpdate(); if (race && T) { const o = R.order, on = R.phase === "run" && R.elapsed > 5; this.foe(0, st.pos > 1 ? o[st.pos - 2] : undefined, R.gap(this.car, 1), on); this.foe(1, o[st.pos], R.gap(this.car, -1), on); } if (T) this.root.classList.toggle("hurt", D.front + D.rear + D.left + D.right > 0.12 || Math.max(...c.wear) > 0.6); this.wrong.hidden = !(st.wrongT > 1.2);
    }
    if (T ? this.open > 0 : S.hud === "full") this.paintMap(); this.sides(); this.pitUpdate(); if (this.root.classList.contains("looking")) this.follower();
  }
  /** The stop: what is owed, what the crew knows, how far to the entry and the box, how long the work takes. */
  private pitUpdate(): void {
    const R = this.s.race, t = R.track, P = t.pit, c = R.cars[this.car]!, st = R.st[this.car]!, q = st.pit, m = (d: number) => `${Math.max(0, Math.round(d / 5) * 5)} m`; let kind = "", head = "", sub = "", bar = -1; const key = labelFor("pit", this.s.players.find((p) => p.car === this.car)!.slot.device), due = R.stops - q.stops;
    this.owe.hidden = !R.stops || !!st.finished || st.out; text(this.oweT, due > 0 ? `${due === 1 ? "One stop" : `${due} stops`} to make` : "Stops done"); text(this.oweK, key); this.oweK.hidden = due <= 0 || q.want > 0 || q.at !== ROAD; cls(this.owe, `h-owe ${due > 0 && !q.want && st.lap >= R.cfg.laps - 1 ? "now" : due > 0 ? "" : "done"}`);
    if (P && !st.out && !st.finished && R.cfg.mode !== "quali") {
      const u = pitU(t, c.loc.s), side = P.side > 0 ? "right" : "left", rubber = q.want ? tyreName(R.cfg.car, q.want - 1) : "";
      if (q.at === SERVICE) { kind = "work"; head = Math.max(0, q.t).toFixed(1); sub = [`${rubber} tyres`, this.fixing ? "repairs" : "", R.cfg.car === "volt" ? "charging" : ""].filter(Boolean).join(", "); bar = 1 - q.t / Math.max(0.1, q.total); }
      else if (q.at === LANE_IN) { const d = boxU(P, this.car) - u; kind = "lane"; head = d < -4 ? "You passed your box" : d < 42 ? "Brake for your box" : "Pit limiter"; sub = d < -4 ? "Drive on and come round again" : `Your box in ${Math.max(0, Math.round(d))} m`; if (d >= -4) bar = clamp01(1 - d / 160); }
      else if (q.at !== ROAD) { kind = "lane"; head = u < P.c ? "Pit limiter" : "Rejoining"; sub = u < P.c ? `Free in ${m(P.c - u)}` : `Track on your ${side === "left" ? "right" : "left"}`; }
      else if (q.want && u > 0 && u < P.a) { kind = "lane"; head = `${Math.round(PIT_LIMIT * (save.settings.units === "mph" ? 2.23694 : 3.6))} at the line`; sub = `${m(P.a - u)} to go`; bar = clamp01(u / P.a); }
      else if (q.want) { const d = u < 0 ? -u : t.length - u; kind = d < 420 ? "near" : "call"; head = d < 420 ? `Pit entry ${side}` : c.loc.s > P.s0 ? "Box next lap" : "Box this lap"; sub = d < 420 ? m(d) : `${rubber} tyres, about ${Math.round(R.pitLoss + fixTime(c.dmg))} s${this.thumbs ? "" : `. ${R.cfg.wet ? `${key} cancels` : `${key} changes it`}`}`; if (d < 420) bar = 1 - d / 420; }
    }
    // The safety car talks in the same place, unless the pits have something to say.
    const C = R.pace, slow = C.phase >= CALLED && !kind && !st.out && !st.finished; if (slow) { kind = "safety"; if (C.phase === HOME) { const i = R.order.find((q2) => !R.st[q2]!.out && R.st[q2]!.pit.at === ROAD) ?? this.car, d = mod(C.gate - R.cars[i]!.loc.s, t.length); head = "Safety car in"; sub = d > t.length * 0.9 ? "Now" : `Green in ${m(d)}`; bar = 1 - d / 900; } else { head = "Safety car"; sub = C.phase === LEADING ? "Stay in line. The car keeps its distance" : "Slow down. Nobody overtakes"; } }
    cls(this.pit, `h-pit ${kind ? "on" : ""} ${kind}`); this.root.classList.toggle("pitting", !!kind && !slow); if (!kind) return; text(this.pitH, head); text(this.pitS, sub); this.pitB.parentElement!.style.visibility = bar < 0 ? "hidden" : ""; move(this.pitB, `scaleX(${clamp01(bar).toFixed(3)})`);
  }
  private fits = 0; private fitAt = 0;
  /** How many rows of the board there is room for, down to the map. Under thumbs it lies over the picture, with everybody on it. */
  private fit(n: number): number {
    if (this.thumbs) return n; if (this.fits && this.s.time < this.fitAt) return this.fits; this.fitAt = this.s.time + 1.5; const row = this.rows.find((r) => !r.li.hidden)?.li.getBoundingClientRect(), top = this.tower.getBoundingClientRect().top; if (!row?.height) return n;
    const end = this.map.getBoundingClientRect().top || win.h; return (this.fits = Math.min(n, Math.max(8, Math.floor((end - 10 - top) / (row.height + 1)))));
  }
  private towerUpdate(): void {
    // The first three always, and the rest as a window round the player.
    const R = this.s.race, me = R.st[this.car]!.pos - 1, n = R.order.length, fit = this.fit(n), lead = fit < 8 ? 1 : 3, from = clamp(me - ((fit - lead) >> 1), lead, Math.max(lead, n - fit + lead)); R.order.forEach((car, p) => {
      const r = this.rows[p]; if (!r) return; const st = R.st[car]!, e = R.entrants[car]!; if (r.car !== car) { if (r.car >= 0) { r.li.classList.remove("moved"); void r.li.offsetWidth; r.li.classList.add("moved"); } r.car = car; text(r.n, abbr(e.name)); r.li.style.setProperty("--c", this.s.o.looks[car]?.b ?? "#fff"); }
      text(r.p, String(p + 1)); const g = p === 0 ? "" : st.dq ? "DQ" : st.out ? "OUT" : st.pit.at !== ROAD ? "PIT" : R.phase === "run" && R.elapsed > 5 ? (R.gap(car, 1) > 90 ? "lap" : `+${R.gap(car, 1).toFixed(1)}`) : ""; text(r.g, st.penalty ? `${g} ⚑${st.penalty}` : g); r.li.dataset.t = R.stops ? `${R.cars[car]!.tyre}${st.pit.stops < R.stops ? "o" : ""}` : ""; r.li.className = `${car === this.car ? "me" : ""} ${st.out ? "out" : ""} ${!R.entrants[car]!.ai && car !== this.car ? "human" : ""} ${r.li.classList.contains("moved") ? "moved" : ""}`; r.li.hidden = p >= lead && (p < from || p >= from + fit - lead); r.li.classList.toggle("gap", p === from && from > lead);
    });
  }
  /** A bar at the edge of the screen when someone is alongside. */
  private sides(): void { const R = this.s.race, c = R.cars[this.car]!; let l = 0, r = 0; const lane = R.st[this.car]!.pit.at === SERVICE; R.cars.forEach((o, i) => { if (lane || i === this.car || R.st[i]!.out) return; const g = loopDiff(o.loc.s, c.loc.s, R.track.length), d = o.loc.d - c.loc.d; if (Math.abs(g) < 6.5 && Math.abs(d) < 7) { const k = 1 - Math.abs(g) / 7; if (d < 0) l = Math.max(l, k); else r = Math.max(r, k); } }); [l, r].forEach((v, i) => { const q = Math.round(v * 20) / 20; if (q !== this.beside[i]) { this.beside[i] = q; this.near[i]!.style.opacity = String(q); } }); }
  private beside = [0, 0];
}
export { abbr, mod };
