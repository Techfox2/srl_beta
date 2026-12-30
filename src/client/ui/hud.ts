/** The race display. One per local player. Reads the race; never changes it. */
import { win } from "../device.ts";
import { clamp, clamp01, loopDiff, mod } from "../../sim/math.ts";
import { boxU, fixTime, LANE_IN, PIT_LIMIT, pitU, ROAD, SERVICE, tyreName } from "../../sim/pit.ts";
import type { RaceEvent } from "../../sim/race.ts";
import { CALLED, HOME, LEADING } from "../../sim/pace.ts";
import { sketch } from "../gfx/plan.ts";
import { flow, VOLT } from "../../sim/special.ts";
import { doing } from "../gfx/stop.ts";
import { labelFor } from "../input.ts";
import { follows } from "./ahead.ts";
import { Brakes, CarData, wearColour } from "./cardata.ts";
import { RoadMap } from "./map.ts";
import { trade } from "./swap.ts";
import { Touch } from "./touch.ts";
import type { Session } from "../session.ts";
import { save } from "../store.ts";
import { clear, cls, el, move, signed, text, time } from "./dom.ts";

export const SPECIAL: Record<string, { name: string; how: string }> = {
  none: { name: "", how: "" },
  slingshot: { name: "Slingshot", how: "Sit in the tow to charge it. Pull out, then release." }, push: { name: "Push", how: "Six shots of extra power per race. Eight seconds each." }, redline: { name: "Redline", how: "Hold for more boost. Heat builds. Past the line, the engine pays." },
  drs: { name: "DRS", how: "Within a second of the car ahead, on a marked straight, your flaps open." }, override: { name: "Override", how: "Cross the line within a second of the car ahead to earn extra power for the lap." }, surge: { name: "Surge", how: "In a race, drive over the lit zone off the racing line: 600 instead of 450 kilowatts for 24 seconds. Watch the battery. Braking fills it, lifting early saves it. In practice and qualifying you have the 600 all the time." }, hybrid: { name: "Hybrid", how: "440 horsepower on the front wheels, for twelve seconds. Braking fills the battery, and full throttle does a little. Hold to spend it, best out of a slow corner." },
  vortex: { name: "Vortex", how: "Two fans under the floor suck the car onto the road for five seconds. Speed winds them up again. Hold it through a corner, let go on the straight." },
};
const FAULT: Record<string, string> = { contact: "causing a collision", limits: "gaining time off the road", "wrong-way": "driving against the race", ramming: "driving into another car on purpose", jump: "jumping the start", speeding: "speeding in the pit lane", "no-stop": "leaving out a pit stop" };
const abbr = (n: string): string => { const w = n.trim().split(/\s+/); return (w.length > 1 ? w[w.length - 1]! : w[0] || "???").replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase(); };

export class Hud {
  readonly root: HTMLElement; private s: Session; private car: number; private t = 1; private slow = 1;
  private pos = el("b"); private of = el("span"); private lap = el("div", { class: "h-lap" }); private tower = el("ol", { class: "h-tower" }); private rows: { li: HTMLLIElement; p: HTMLElement; n: HTMLElement; g: HTMLElement; car: number }[] = [];
  private cur = el("div", { class: "h-cur" }); private last = el("div", { class: "h-row" }); private best = el("div", { class: "h-row" }); private delta = el("div", { class: "h-delta" });
  private gear = el("div", { class: "h-gear" }); private speed = el("div", { class: "h-speed" }); private revs: HTMLElement[] = []; private pedT = el("i", { class: "t" }); private pedB = el("i", { class: "b" }); private sp = el("div", { class: "h-special" }); private spN = el("span"); private spK = el("kbd"); private spBar = el("i"); private spC = el("em"); /** The Volt's battery, and a mark where it should be by now. */ private en: { bar: HTMLElement; plan: HTMLElement; text: HTMLElement; box: HTMLElement } | null = null;
  private map: RoadMap; /** The map shows the road ahead, not the whole lap. */ private follow = false; private since = 1; private tyres: HTMLElement[] = []; private body: HTMLElement[] = [];
  private flash = el("div", { class: "h-flash" }); private steward = el("div", { class: "h-steward", role: "status" }); private radio = el("div", { class: "h-radio", role: "status" }); private lights = el("div", { class: "h-lights" }); private near = [el("div", { class: "h-near l" }), el("div", { class: "h-near r" })]; private lit = -1; private tq = 0; private sq = 0; private rq = 0;
  private bestTrace: Float32Array | null = null; private trace: Float32Array; private lapSeen = 0; private bestTime = Infinity; private wrong = el("div", { class: "h-wrong" }, "Wrong way");
  private pit = el("div", { class: "h-pit" }); private pitH = el("b"); private pitS = el("span"); private pitB = el("i"); private owe = el("div", { class: "h-owe" }); private oweT = el("span"); private oweK = el("kbd"); private cuts = "";
  private rear = el("div", { class: "h-rear" }); private rearN = el("b"); private rearG = el("span");
  extra = el("div", { class: "h-extra" }); private br = el("div", { class: "h-br" }); /** The buttons for thumbs, while a touchscreen is steering. */ thumbs: Touch | null = null;
  /** On a phone you see the one ahead and the one behind. Everybody else, and the map, for a few seconds after a tap on your position. */ private duel = el("div", { class: "h-duel" }); private foes = [0, 1].map(() => { const n = el("b"), g = el("em"), p = el("p", { hidden: "" }, n, g); this.duel.append(p); return { p, n, g, li: p, car: -1 }; }); private open = 0; private odd = false; private ring = -1; private line = el("i");

  constructor(s: Session, car: number, index: number, of: number) {
    this.s = s; this.car = car; const race = s.race.cfg.mode === "race"; this.trace = new Float32Array(Math.ceil(s.race.track.length / 10) + 2).fill(-1);
    this.root = el("div", { class: `hud ${race ? "race" : "clocked"} ${of > 1 ? `split s${index}` : ""}` }); this.tuned();
    const rev = el("div", { class: "h-revs" }); for (let i = 0; i < 15; i++) { const q = el("i"); this.revs.push(q); rev.append(q); }
    const car2 = el("div", { class: "h-car" }); for (const c of ["fl", "fr", "rl", "rr"]) { const q = el("i", { class: `ty ${c}` }); this.tyres.push(q); car2.append(q); } for (const c of ["front", "rear", "left", "right"]) { const q = el("i", { class: `bd ${c}` }); this.body.push(q); car2.append(q); }
    this.sp.append(el("div", { class: "h-sp-top" }, this.spN, this.spC, this.spK), el("div", { class: "h-bar" }, this.spBar)); for (let i = 0; i < 5; i++) this.lights.append(el("i"));
    this.map = new RoadMap(s.race.track, s.race.line.v); this.root.append(el("div", { class: "h-tl" }, race ? el("div", { class: "h-pos" }, this.pos, this.of) : null, this.lap, this.owe, race && of < 2 ? this.duel : null, race && of < 2 ? this.tower : null), el("div", { class: "h-tr" }, this.cur, this.delta, this.last, this.best, this.extra), el("div", { class: "h-bl" }, this.map.root, this.radio), this.br, this.lights, this.steward, this.flash, this.pit, this.wrong, this.rear, ...this.near); this.rear.append(this.rearN, this.rearG); this.br.append(el("div", { class: "h-dash" }, car2, el("div", { class: "h-main" }, rev, el("div", { class: "h-line" }, this.line), el("div", { class: "h-num" }, this.gear, this.speed, el("div", { class: "h-ped" }, this.pedB, this.pedT)))), this.sp); this.owe.append(this.oweT, this.oweK); this.pit.append(this.pitH, this.pitS, el("div", { class: "h-bar" }, this.pitB));
    document.getElementById("ui")!.append(this.root); text(this.of, `/${s.race.entrants.length}`); const kind = s.race.sp[car]!.kind; text(this.spN, kind === "surge" && !race ? "Full power" : SPECIAL[kind]!.name); this.sp.hidden = kind === "none"; if (s.race.cfg.car === "kart") this.root.classList.add("kart"); this.track(); this.buildTower(); if (kind === "surge" && race) { const bar = el("i"), plan = el("b"), t = el("em"), box = el("div", { class: "h-en" }, el("span", {}, "Battery"), t, el("div", { class: "h-bar" }, bar, plan)); this.en = { bar, plan, text: t, box }; this.sp.append(box); } this.lights.hidden = true; this.wrong.hidden = true;
  }
  /** How much of it there is, and how large. */
  tuned(): void { const S = save.settings, c = this.root.classList; for (const k of ["full", "race", "none"]) c.toggle(`hud-${k}`, k === S.hud); this.root.style.setProperty("--hud", String(S.textSize)); this.fits = 0; }
  show(on: boolean): void { this.root.style.visibility = on ? "" : "hidden"; }
  /** Swaps between the display for a desk and the one with thumbs on it. */
  touch(on: boolean): void { if (on === !!this.thumbs) return; if (on) { this.thumbs = new Touch(this.sp, this.s.race.sp[this.car]!, !!this.s.race.track.pit && this.s.race.cfg.mode !== "quali", () => this.board(), () => this.data()); this.root.append(this.thumbs.root); } else { this.thumbs!.free(); this.thumbs!.root.remove(); this.thumbs = null; this.br.append(this.sp); } this.root.classList.toggle("thumbs", on); this.ring = -1; this.track(); }
  /** A lap from another day to drive against, until you drive a better one. `trace` says when it came past every ten metres. */
  against(time: number, trace: Float32Array): void { this.bestTime = time; this.bestTrace = trace; }
  /** Tab, F3 or a tap on the speed: what the tyres, the brakes and every part are doing. Under thumbs it goes away by itself, like the board. */ private heat = new Brakes(); private info: CarData | null = null; private shown = 0;
  data(): void { this.shown = this.shown > 0 ? 0 : this.thumbs ? 9 : Infinity; const c = this.s.race.cars[this.car]!; if (this.shown) { if (!this.info) this.root.append((this.info = new CarData(c, sketch(this.s.fleet.views[this.car]!, this.s.o.looks[this.car]!))).root); this.info.update(c, this.heat); } this.root.classList.toggle("with-data", this.shown > 0); this.lay(); }
  /** Between the speed and the lap times there has to be room for it. Where there is none, because the window is low or the display is set large, it lies flat at the top instead. */ private layAt = 0;
  private lay(): void { const c = this.root.classList; this.layAt = 0; c.remove("cd-flat"); if (this.shown > 0 && !this.thumbs) c.toggle("cd-flat", this.info!.root.getBoundingClientRect().top < this.cur.parentElement!.getBoundingClientRect().bottom + 4); }
  /** Shows everybody and the map, or puts them away again. */
  private board(): void { this.open = this.open > 0 ? 0 : 7; this.root.classList.toggle("h-all", this.open > 0); if (this.open) { this.fits = 0; if (this.s.race.cfg.mode === "race") this.towerUpdate(); this.paintMap(); } }
  private foe(k: number, car: number | undefined, gap: number, on: boolean): void { const f = this.foes[k]!, there = car !== undefined && !this.s.race.st[car]!.out; f.car = there ? car : -1; if (f.p.hidden === there) f.p.hidden = !there; if (!there) return; text(f.n, abbr(this.s.race.entrants[car]!.name)); const c = this.s.o.looks[car]?.b ?? "#fff"; if (f.p.dataset.c !== c) { f.p.dataset.c = c; f.p.style.setProperty("--c", c); } text(f.g, this.s.race.st[car]!.pit.at !== ROAD ? "PIT" : !on ? "" : gap > 90 ? "lap" : gap.toFixed(1)); }
  dispose(): void { this.info?.dispose(); this.thumbs?.free(); this.root.remove(); }
  private buildTower(): void { const n = this.s.race.entrants.length; for (let i = 0; i < Math.min(n, 21); i++) { const p = el("span"), nn = el("b"), g = el("em"), li = el("li", {}, p, nn, g); this.rows.push({ li, p, n: nn, g, car: -1 }); this.tower.append(li); } }
  /** Which map it is. Asked again and again, because the setting can change in the pause. */
  private track(): void { const S = save.settings, on = follows(S.map, this.s.race.track, !!this.thumbs) && this.s.race.cfg.car !== "kart"; if (on !== this.follow) { this.follow = on; this.since = 9; } this.root.classList.toggle("h-follow", on); this.map.root.hidden = S.map === "off" && !this.thumbs; }
  private paintMap(): void { this.map.whole(this.s.race, this.car); }
  /** From the seat the car's own displays say how fast it is, and the picture stays free. */
  aboard(on: boolean): void { this.root.classList.toggle("aboard", on); }
  /** The driver looks over the shoulder. */
  behind(on: boolean): void { this.root.classList.toggle("looking", on); if (on) this.follower(); }
  private follower(): void { const R = this.s.race, st = R.st[this.car]!, o = R.cfg.mode === "race" ? R.order[st.pos] : undefined; const there = o !== undefined && !R.st[o]!.out; text(this.rearN, there ? R.entrants[o]!.name : "Nobody behind you"); text(this.rearG, there && R.phase === "run" ? `+${Math.min(99, R.gap(this.car, -1)).toFixed(1)}` : ""); }
  /** Big word in the middle for a moment. */
  shout(s: string, cls = "", sec = 1.6): void { this.flash.className = `h-flash on ${cls}`; text(this.flash, s); this.flash.style.animation = "none"; void this.flash.offsetWidth; this.flash.style.animation = ""; this.tq = sec; }
  /** The Steward speaks. */
  watch(s: string, bad = false, sec = 5): void { const real = this.s.o.real; clear(this.steward); this.steward.append(real ? el("b", {}, "Race control") : el("i", { class: "eye" }), el("span", {}, s)); this.steward.className = `h-steward on${bad ? " bad" : ""}${real ? " real" : ""}`; this.sq = sec; this.root.classList.add("stern"); }
  /** Asked to be put back without a reason. */
  driveOn(): void { this.watch("Only cars that are stuck, off the road, facing the wrong way or wrecked are put back.", false, 4); }
  say(who: string, s: string, sec: number): void { if (!save.settings.captions) return; clear(this.radio); this.radio.append(el("b", {}, who), el("span", {}, s)); this.radio.className = "h-radio on"; this.rq = sec; }
  /** Whoever skips what is being said doesn't want to read it either. */
  hush(): void { this.rq = Math.min(this.rq, 1e-9); this.sq = Math.min(this.sq, 1e-9); }

  event(e: RaceEvent): void {
    if (e.type === "lights") { this.lights.hidden = false; [...this.lights.children].forEach((x, i) => x.classList.toggle("on", i < e.n)); }
    if (e.type === "safety" && e.what === "green" && !this.s.race.st[this.car]!.out) this.shout("Green", "go", 1.8);
    if (e.type === "go") { this.lights.classList.add("go"); setTimeout(() => { this.lights.hidden = true; this.lights.classList.remove("go"); }, 900); }
    if (!("car" in e) || e.car !== this.car) return; const nm = save.driver.name || "Driver";
    if (e.type === "lap") { if (e.valid && e.time < this.bestTime) { this.bestTime = e.time; this.bestTrace = this.trace.slice(); } if (this.s.race.cfg.mode === "race" && e.lap === this.s.race.cfg.laps - 1) this.shout("Final lap", "yellow"); else if (e.best) this.shout(time(e.time), "best"); }
    if (e.type === "pass" && e.pos <= 3) this.shout(`P${e.pos}`, "best", 1.2);
    if (e.type === "limits") { const s = `${Math.max(0.1, e.sec).toFixed(1)} s`; if (e.what === "even") this.watch("Given back. No penalty.", false, 3); else this.watch(e.what === "gain" ? `You gained ${s} off the road. Give it back, or it costs you more.` : e.what === "small" ? `Track limits. That was worth ${s}. It adds up.` : "Lap deleted. Track limits.", true, e.what === "gain" ? 5 : 3); }
    if (this.s.o.real) { const n = `Car ${this.s.race.entrants[this.car]!.num}`; if (e.type === "warning") this.watch(`${n}, warning for contact`, true); if (e.type === "penalty") this.watch(`${n}, ${e.sec} seconds for ${FAULT[e.why]}`, true, 6); if (e.type === "dq") this.watch(`${n}, disqualified for ${FAULT[e.why]}`, true, 9); }
    else { if (e.type === "warning") this.watch(`${nm}. I saw that. One more and it costs you.`, true); if (e.type === "penalty") this.watch(`${nm}. ${e.sec} seconds for ${FAULT[e.why]}.`, true, 6); if (e.type === "dq") this.watch(`${nm}. You are removed from this session for ${FAULT[e.why]}.`, true, 9); }
    if (e.type === "finish") this.shout(`P${e.pos}`, e.pos <= 3 ? "best" : "", 4); if (e.type === "out") this.shout("Out", "bad", 4); if (e.type === "pit" && e.what === "go") this.shout("Go", "best", 0.8);
  }
  update(dt: number): void {
    const s = this.s, R = s.race, c = R.cars[this.car]!, st = R.st[this.car]!, S = save.settings, race = R.cfg.mode === "race", now = R.time, sp = R.sp[this.car]!;
    if (this.tq > 0 && (this.tq -= dt) <= 0) this.flash.className = "h-flash"; if (this.sq > 0 && (this.sq -= dt) <= 0) { this.steward.className = "h-steward"; this.root.classList.remove("stern"); } if (this.rq > 0 && (this.rq -= dt) <= 0) this.radio.className = "h-radio"; if (this.open > 0 && (this.open -= dt) <= 0) this.root.classList.remove("h-all"); if (this.shown > 0 && (this.shown -= dt) <= 0) { this.shown = 1; this.data(); }
    // Thirty times a second is plenty for numbers, and half the work for a phone.
    const T = this.thumbs; if (!T || (this.odd = !this.odd)) {
      const v = c.speed * (S.units === "kmh" ? 3.6 : 2.23694), rf = clamp01((c.rpm / c.spec.redline - 0.45) / 0.53); text(this.speed, String(Math.round(v))); text(this.gear, st.pit.at === SERVICE ? "N" : c.gear < 0 ? "R" : c.spec.gears.length === 1 ? "D" : String(c.gear)); this.gear.classList.toggle("shift", rf > 0.95 && c.spec.gears.length > 1);
      const charge = sp.kind === "surge" && !race ? clamp01(Math.abs(flow(c)) / VOLT.surge) : clamp(T && this.en ? sp.energy : sp.charge, 0, 1); cls(this.sp, `h-special ${sp.active ? "active" : sp.ready ? "ready" : ""} ${sp.kind === "redline" && sp.charge > 0.98 ? "hot" : ""}${T?.special ? " on" : ""}`);
      if (T) { move(this.line, `scaleX(${(1 - rf).toFixed(2)})`); const k = Math.round(charge * 72) / 72; if (k !== this.ring) { this.ring = k; this.sp.style.setProperty("--k", k.toFixed(3)); } }
      else { const lit = Math.round(rf * 15); if (lit !== this.lit) { this.lit = lit; this.revs.forEach((r, i) => r.classList.toggle("on", i < lit)); } move(this.pedT, `scaleY(${c.throttle.toFixed(2)})`); move(this.pedB, `scaleY(${c.brake.toFixed(2)})`); move(this.spBar, `scaleX(${charge.toFixed(3)})`); }
    }
    if (T) { const o = s.players.find((p) => p.car === this.car)!, due = R.stops > st.pit.stops && st.lap > 1; T.update(dt, c, { still: this.s.slowmo === 0, theirs: !!R.ai[this.car], running: R.phase === "run" && !o.auto && !st.finished && !st.out, lost: R.stranded(this.car), order: o.slot.order, pit: st.pit, need: due || o.slot.order > 0 || st.pit.at !== ROAD || Math.max(c.wear[0]!, c.wear[1]!, c.wear[2]!, c.wear[3]!) > 0.55 || fixTime(c.dmg) > 2 }); }
    // Delta to the best lap, sampled every 10 m.
    const lapT = st.lap > 0 && R.phase !== "grid" ? now - st.lapStart : 0; if (st.lap !== this.lapSeen) { this.lapSeen = st.lap; this.trace = new Float32Array(this.trace.length).fill(-1); } const b = Math.floor(c.loc.s / 10); if (st.lap > 0) this.trace[b] = lapT;
    // The road ahead turns with the car, so it is drawn more often than anything else up here.
    const all = !!T && this.open > 0; if (this.follow && !all && (T || S.hud === "full") && (this.since += dt) > (T ? 0.055 : 0.03)) { this.map.ahead(R, this.car, this.since); this.since = 0; }
    this.t += dt; if (this.t < 0.066) return; this.slow += this.t; this.t = 0; this.heat.step(c, now); if (this.shown > 0) { this.info!.update(c, this.heat); if ((this.layAt += 0.066) > 1.5) this.lay(); }
    text(this.cur, R.phase === "done" ? "" : lapT > 0 ? time(lapT, 1) : "0:00.0"); const ref = this.bestTrace?.[b] ?? -1; const d = ref >= 0 && lapT > 1 ? lapT - ref : NaN; text(this.delta, Number.isNaN(d) ? "" : signed(d, 2)); cls(this.delta, `h-delta ${d < 0 ? "up" : "down"}`);
    if (this.slow > 0.24) {
      if (this.en) { const left = R.left(this.car), more = sp.energy - left; this.en.bar.style.transform = `scaleX(${sp.energy.toFixed(3)})`; this.en.plan.style.left = `${(left * 100).toFixed(1)}%`; text(this.en.text, `${(sp.energy * VOLT.battery).toFixed(1)} kWh`); cls(this.en.box, `h-en ${more < -0.02 ? "low" : more > 0.02 ? "high" : ""}`); }
      this.slow = 0; this.track(); text(this.pos, String(st.pos)); const left = R.cfg.duration ? Math.max(0, R.cfg.duration - R.elapsed) : 0; text(this.lap, race ? `Lap ${clamp(st.lap, 1, R.cfg.laps)}/${R.cfg.laps}` : R.cfg.duration ? time(Math.max(0.01, left), 0) : (s.o.call ?? "Practice")); this.lap.classList.toggle("urgent", !race && !!R.cfg.duration && left < 60);
      text(this.last, st.last ? `Last ${time(st.last)}` : ""); text(this.best, st.best < Infinity ? `Best ${time(st.best)}` : ""); this.spK.hidden = sp.kind === "surge"; text(this.spK, labelFor("boost", s.players.find((p) => p.car === this.car)!.slot.device)); const shut = race && ["push", "drs", "override", "surge"].includes(sp.kind) && !sp.active ? (R.cfg.wet ? "not in the rain" : st.lap < 2 ? "from lap 2" : "") : ""; text(this.spC, sp.kind === "surge" && !race ? `${VOLT.surge} kW` : shut ? shut : sp.kind === "surge" && sp.active ? `${VOLT.surge} kW` : sp.kind === "push" || sp.kind === "surge" ? `${sp.count} left` : sp.kind === "redline" && sp.charge > 0.98 ? "too hot" : sp.active ? "on" : sp.ready ? "ready" : "");
      this.tyres.forEach((x, i) => { x.style.background = c.dmg.susp[i]! >= 1 ? "#0b0c12" : wearColour(c.wear[i]!); }); const D = c.dmg; [D.front, D.rear, D.left, D.right].forEach((x, i) => { this.body[i]!.style.background = x < 0.06 ? "rgba(233,230,223,.28)" : x < 0.4 ? "#fcf551" : "#e5352b"; }); if (race && (T ? this.open > 0 : S.hud === "full")) this.towerUpdate(); if (race && T) { const o = R.order, on = R.phase === "run" && R.elapsed > 5, a = st.pos > 1 ? o[st.pos - 2] : undefined, b = o[st.pos], F = this.foes, write = (): void => { this.foe(0, a, R.gap(this.car, 1), on); this.foe(1, b, R.gap(this.car, -1), on); }; /* The one you have passed goes from the upper line to the lower one, or the other way round. */ if (on && ((a !== undefined && a === F[1]!.car) || (b !== undefined && b === F[0]!.car)) && !this.open) trade(F, write); else write(); } if (T) this.root.classList.toggle("hurt", D.front + D.rear + D.left + D.right > 0.12 || Math.max(...c.wear) > 0.6); this.wrong.hidden = !(st.wrongT > 1.2);
    }
    if (T ? all : S.hud === "full" && !this.follow && S.map !== "off") this.paintMap(); this.sides(); this.pitUpdate(); if (this.root.classList.contains("looking")) this.follower();
  }
  /** The stop: what is owed, what the crew knows, how far to the entry and the box, how long the work takes. */
  private pitUpdate(): void {
    const R = this.s.race, t = R.track, P = t.pit, c = R.cars[this.car]!, st = R.st[this.car]!, q = st.pit, m = (d: number) => `${Math.max(0, Math.round(d / 5) * 5)} m`; let kind = "", head = "", sub = "", bar = -1; const key = labelFor("pit", this.s.players.find((p) => p.car === this.car)!.slot.device), due = R.stops - q.stops;
    this.owe.hidden = !R.stops || !!st.finished || st.out; text(this.oweT, due > 0 ? `${due === 1 ? "One stop" : `${due} stops`} to make` : "Stops done"); text(this.oweK, key); this.oweK.hidden = due <= 0 || q.want > 0 || q.at !== ROAD; cls(this.owe, `h-owe ${due > 0 && !q.want && st.lap >= R.cfg.laps - 1 ? "now" : due > 0 ? "" : "done"}`);
    if (P && !st.out && !st.finished && R.cfg.mode !== "quali") {
      const u = pitU(t, c.loc.s), side = P.side > 0 ? "right" : "left", rubber = q.want ? tyreName(R.cfg.car, q.want - 1) : "";
      if (q.at === SERVICE) { kind = "work"; head = Math.max(0, q.t).toFixed(1); const L = this.s.plans.get(this.car)?.steps ?? [], e = q.total - q.t; sub = `${doing(L, e, q.total, rubber)}${R.cfg.car === "volt" ? ", charging" : ""}`; bar = 1 - q.t / Math.max(0.1, q.total); /* The bar has a notch where one part ends and the next begins. */ const cuts = [0.78, ...L.map((x) => x.to)].filter((x) => x < q.total - 0.5).map((x) => `${((x / q.total) * 100).toFixed(1)}%`).join(","); if (cuts !== this.cuts) { this.cuts = cuts; this.pitB.parentElement!.style.setProperty("--cuts", cuts.split(",").map((x) => `linear-gradient(90deg, transparent calc(${x} - 1px), #0b0c12 calc(${x} - 1px), #0b0c12 calc(${x} + 1px), transparent calc(${x} + 1px))`).join(",")); } }
      else if (q.at === LANE_IN) { const d = boxU(P, this.car) - u; kind = "lane"; head = d < -4 ? "You passed your box" : d < 42 ? "Brake for your box" : "Pit limiter"; sub = d < -4 ? "Drive on and come round again" : `Your box in ${Math.max(0, Math.round(d))} m`; if (d >= -4) bar = clamp01(1 - d / 160); }
      else if (q.at !== ROAD) { kind = "lane"; head = u < P.c ? "Pit limiter" : "Rejoining"; sub = u < P.c ? `Free in ${m(P.c - u)}` : `Track on your ${side === "left" ? "right" : "left"}`; }
      else if (q.want && u > 0 && u < P.a) { kind = "lane"; head = `${Math.round(PIT_LIMIT * (save.settings.units === "mph" ? 2.23694 : 3.6))} at the line`; sub = `${m(P.a - u)} to go`; bar = clamp01(u / P.a); }
      else if (q.want) { const d = u < 0 ? -u : t.length - u; kind = d < 420 ? "near" : "call"; head = d < 420 ? `Pit entry ${side}` : c.loc.s > P.s0 ? "Box next lap" : "Box this lap"; sub = d < 420 ? m(d) : `${rubber} tyres, about ${Math.round(R.pitLoss + fixTime(c.dmg))} s${this.thumbs ? "" : `. ${R.cfg.wet ? `${key} cancels` : `${key} changes it`}`}`; if (d < 420) bar = 1 - d / 420; }
    }
    // Put back on the road: a bar without a word, and when it is full the car may drive.
    const wait = R.held(this.car); if (wait > 0 && !st.out && !st.finished) { if (wait > this.stood) this.stood = wait; kind = "reset"; bar = 1 - wait / this.stood; } else this.stood = 0;
    // The safety car talks in the same place, unless the pits have something to say.
    const C = R.pace, slow = C.phase >= CALLED && !kind && !st.out && !st.finished; if (slow) { kind = "safety"; if (C.phase === HOME) { const i = R.order.find((q2) => !R.st[q2]!.out && R.st[q2]!.pit.at === ROAD) ?? this.car, d = mod(C.gate - R.cars[i]!.loc.s, t.length); head = "Safety car in"; sub = d > t.length * 0.9 ? "Now" : `Green in ${m(d)}`; bar = 1 - d / 900; } else { head = "Safety car"; sub = C.phase === LEADING ? "Stay in line. The car keeps its distance" : "Slow down. Nobody overtakes"; } }
    cls(this.pit, `h-pit ${kind ? "on" : ""} ${kind}`); this.root.classList.toggle("pitting", !!kind && !slow); if (!kind) return; text(this.pitH, head); text(this.pitS, sub); this.pitB.parentElement!.style.visibility = bar < 0 ? "hidden" : ""; move(this.pitB, `scaleX(${clamp01(bar).toFixed(3)})`);
  }
  private stood = 0; private fits = 0; private fitAt = 0;
  /** How many rows of the board there is room for, down to the map. Under thumbs it lies over the picture, with everybody on it. */
  private fit(n: number): number {
    if (this.thumbs) return n; if (this.fits && this.s.time < this.fitAt) return this.fits; this.fitAt = this.s.time + 1.5; const row = this.rows.find((r) => !r.li.hidden)?.li.getBoundingClientRect(), top = this.tower.getBoundingClientRect().top; if (!row?.height) return n;
    const end = this.map.root.getBoundingClientRect().top || win.h; return (this.fits = Math.min(n, Math.max(8, Math.floor((end - 10 - top) / (row.height + 1)))));
  }
  private towerUpdate(): void {
    // The first three always, and the rest as a window round the player.
    const R = this.s.race, me = R.st[this.car]!.pos - 1, n = R.order.length, fit = this.fit(n), lead = fit < 8 ? 1 : 3, from = clamp(me - ((fit - lead) >> 1), lead, Math.max(lead, n - fit + lead)); const write = (): void => R.order.forEach((car, p) => {
      const r = this.rows[p]; if (!r) return; const st = R.st[car]!, e = R.entrants[car]!; if (r.car !== car) { r.car = car; text(r.n, abbr(e.name)); r.li.style.setProperty("--c", this.s.o.looks[car]?.b ?? "#fff"); }
      text(r.p, String(p + 1)); const g = p === 0 ? "" : st.dq ? "DQ" : st.out ? "OUT" : st.pit.at !== ROAD ? "PIT" : R.phase === "run" && R.elapsed > 5 ? (R.gap(car, 1) > 90 ? "lap" : `+${R.gap(car, 1).toFixed(1)}`) : ""; text(r.g, st.penalty ? `${g} ⚑${st.penalty}` : g); r.li.dataset.t = R.stops ? `${R.cars[car]!.tyre}${st.pit.stops < R.stops ? "o" : ""}` : ""; r.li.className = `${car === this.car ? "me" : ""} ${st.out ? "out" : ""} ${!R.entrants[car]!.ai && car !== this.car ? "human" : ""}`; r.li.hidden = p >= lead && (p < from || p >= from + fit - lead); r.li.classList.toggle("gap", p === from && from > lead);
    });
    if (R.phase === "run" && R.elapsed > 0.5 && R.order.some((car, p) => this.rows[p] && this.rows[p]!.car !== car)) trade(this.rows, write); else write();
  }
  /** A bar at the edge of the screen when someone is alongside. */
  private sides(): void { const R = this.s.race, c = R.cars[this.car]!; let l = 0, r = 0; const lane = R.st[this.car]!.pit.at === SERVICE; R.cars.forEach((o, i) => { if (lane || i === this.car || R.st[i]!.out) return; const g = loopDiff(o.loc.s, c.loc.s, R.track.length), d = o.loc.d - c.loc.d; if (Math.abs(g) < 6.5 && Math.abs(d) < 7) { const k = 1 - Math.abs(g) / 7; if (d < 0) l = Math.max(l, k); else r = Math.max(r, k); } }); [l, r].forEach((v, i) => { const q = Math.round(v * 20) / 20; if (q !== this.beside[i]) { this.beside[i] = q; this.near[i]!.style.opacity = String(q); } }); }
  private beside = [0, 0];
}
export { abbr, mod };
