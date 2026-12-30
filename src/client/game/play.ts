/** One session from beam to flag: builds it, runs it, talks the driver through it, and gives back what happened. */
import type * as THREE from "three";
import { newAi } from "../../sim/ai.ts";
import { getTrack } from "../../sim/catalog.ts";
import { type Examiner, show } from "../../sim/licence.ts";
import { fixTime, ROAD } from "../../sim/pit.ts";
import type { Entrant, Race, RaceEvent } from "../../sim/race.ts";
import { rollingStart, type TimeOfDay, type TrackSpec } from "../../sim/track.ts";
import { condition, noControls, type Condition, type Controls } from "../../sim/vehicle.ts";
import { audio, line, pick, type Line } from "../audio/audio.ts";
import { worn } from "../audio/said.ts";
import { engine } from "../engine.ts";
import { loadBodies, loadCar } from "../gfx/carfile.ts";
import { loadInside } from "../gfx/inside.ts";
import { loadPlace } from "../gfx/real.ts";
import { preloadDrivers } from "../gfx/people.ts";
import { book as keepLap, type Lap, lapKey, LapLog, passing } from "../laps.ts";
import { aiLook, type Look, teamAds } from "../gfx/looks.ts";
import { playerLook } from "../gfx/showroom.ts";
import { bestDevice, ffb, labelFor, mode, onNav, padButton, type Device } from "../input.ts";
import { seats } from "./seat.ts";
import { openSession, type Session, type SessionOptions } from "../session.ts";
import { persist, save } from "../store.ts";
import { clear, el, ordinal, signed, text, time } from "../ui/dom.ts";
import { SPECIAL } from "../ui/hud.ts";
import { onPadLost } from "../ui/pad.ts";
import { button, layer, type Layer } from "../ui/kit.ts";
import { clearLens, cover, dev, fetched, leaveRooms, nameOf, seconds, WHO, within } from "./app.ts";
import { Hands } from "../hands.ts";
import { CHATTER, PEACE, Watch } from "./tilda.ts";
import { levelCheck } from "./level.ts";
import { confirm, settings } from "./settings.ts";

/** Out in the real world race control says what the Steward says in the league. */
const REAL: Partial<Record<Line, Line>> = { w_warn: "r_warn", w_pen: "r_pen", w_dq: "r_dq", w_sc: "r_sc" };
/** Lines spoken in the car, one at a time. A line that matters more cuts in; others wait or are dropped. */
export class Radio {
  private s: Session; private until = 0; private rank = 0; private said = new Map<Line, number>(); private turn = 0; on = true;
  constructor(s: Session) { this.s = s; }
  get left(): number { return Math.max(0, this.until - performance.now()) / 1000; }
  say(id: Line, rank = 1, again = 1e9): boolean {
    const now = performance.now(), t = this.said.get(id); if (!this.on || this.s.players.length !== 1 || (t !== undefined && now - t < again * 1000) || (now < this.until && rank <= this.rank) || (CHATTER.has(id) && now < this.until + PEACE[save.settings.chat] * 1000)) return false; this.said.set(id, now); this.rank = rank; const real = !!this.s.o.real, take = pick((real && REAL[id]) || id), l = line(take); this.until = now + 9000;
    if (l.who === "stw") this.s.me.hud.watch(l.text, false, 7); else if (l.who !== "rc") this.s.me.hud.say(WHO[l.who] ?? l.who, l.text, 1.5 + l.text.length * 0.062); const n = ++this.turn; /* A line that was cut off while it was still loading says nothing about how long this one takes. */ void audio.speak(take).then((d) => { if (n === this.turn) this.until = performance.now() + (d * 1000 + 400) / dev.speed; }); return true;
  }
  async wait(): Promise<void> { while ((this.left > 0 || this.s.paused) && !this.s.disposed) await new Promise((r) => setTimeout(r, 60)); }
}

const WORSE: Condition[] = ["fine", "scratched", "bent", "bad", "wheel", "dead"];
/** After a knock the engineer looks at the car before she says anything, and then says what she sees. */
export class Knocks {
  private wait = 0; private worst = 0; private last = -1e9; private shaken = false;
  hit(dv: number, real = false): void { if (dv > 7) { this.wait = 1; if (real && dv > 17) this.shaken = true; } }
  tend(dt: number, s: Session, me: number, radio: Radio): void {
    if (this.wait <= 0) return; this.wait -= dt; if (this.wait > 0) return; const r = s.race, c = r.cars[me]!, now = r.time, how = condition(c), k = WORSE.indexOf(how); if (r.st[me]!.out || how === "dead") return;
    if (this.shaken) { this.shaken = false; if (radio.say("h_care", 7, 200)) { this.wait = 5; return; } } if (k <= this.worst && now - this.last < 40) return;
    const pit = !!r.track.pit && r.cfg.mode === "race", race = r.cfg.mode === "race", id: Line = how === "wheel" ? (!race ? (s.o.real ? "h_garage" : "h_reset") : pit ? "h_wheel" : r.cfg.real || !r.cfg.gentle ? "h_wheelreal" : "h_wheelno") : how === "bad" ? (!race ? (s.o.real ? "h_garage" : "h_reset") : pit ? "h_bad" : "h_badno") : how === "bent" ? "h_bent" : "h_ok"; if (radio.say(id, 6, 6)) { this.worst = Math.max(k, k <= 1 ? 0 : k); this.last = now; }
  }
  /** The crew has put things right. */
  mended(): void { this.worst = 0; }
}

/** Something from outside that reaches into the race. at: share of the distance. */
export interface Scene { at: number; run: (s: Session, radio: Radio) => void }
export interface RunOptions {
  track: TrackSpec | string; car: string; mode: "race" | "quali" | "practice"; laps?: number; stops?: number; /** No safety car, whatever happens. */ calm?: boolean; entrants: Entrant[]; players: { car: number; device: Device; look?: Look }[]; target?: number; wet?: boolean; time?: TimeOfDay; seed?: number; damage?: number;
  /** Spoken before the lights or before the clock starts. */ intro?: Line[]; tutorial?: boolean; loading?: string; /** A night of the league, where the first three go up. */ league?: boolean; /** Offers to start again while paused, in these words or the usual ones. */ restart?: boolean | string; arrive?: number; /** What leaving a race means, for the question before it. */ leave?: string;
  /** Colours of every car, if they are not the league's. */ looks?: Look[]; /** Nobody talks on the radio once it has started. */ quiet?: boolean; /** What hangs on the hut of the kart track. */ banner?: string; /** Puts things and people round the track. */ dress?: (s: Session) => { step(dt: number, me: THREE.Vector3): void; dispose(): void };
  /** Time attack: your best lap here, 0 as long as there is none, and how it went if that is still known. */ attack?: { best: number; lap?: Lap };
  /** Racing in reality, with what the television writes under the first picture. */ real?: [string, string]; scenes?: Scene[]; /** Called now and then with the best lap so far, for a board of times. */ board?: (best: number, elapsed: number) => HTMLElement | null; /** Length of a qualifying session, seconds. */ length?: number; /** The player has hit something, metres per second. */ hit?: (dv: number, radio: Radio) => void;
}
/** What the engineer has to say about stopping while the car is on the road. */
export function pitTalk(s: Session, me: number, radio: Radio): void {
  const r = s.race, st = r.st[me]!, q = st.pit, c = r.cars[me]!, left = r.cfg.laps - st.lap, owed = r.stops - q.stops; if (!r.track.pit || r.cfg.mode !== "race" || r.phase !== "run" || st.finished || st.out || q.at !== ROAD || q.want) return;
  /* Not every time: after a few races everybody knows. */ if (owed === 1 && r.stops === 1 && r.elapsed > 14 && left > 0 && worn("e_stop", save.heard) < 0.55) radio.say("e_stop", 2); if (left < 1) return; if (fixTime(c.dmg) > 2.5 && (owed > 0 || left > 2)) radio.say("e_fix", 3, 100); if (Math.max(...c.wear) > 0.58 && (owed > 0 || left > 2)) radio.say("e_worn", 3, 110); if (owed > 0 && st.lap >= Math.ceil(r.cfg.laps * 0.6)) radio.say("e_owe", 3, 75);
}
/** And during the stop itself. */
export function pitCall(e: RaceEvent, me: number, radio: Radio): void { if (e.type === "penalty" && e.car === me && e.why === "speeding") radio.say("e_speeding", 8, 5); if (e.type !== "pit" || e.car !== me) return; if (e.what === "in") radio.say("e_limit", 6, 20); if (e.what === "go") radio.say(e.sec > 9 ? "e_pitslow" : "e_pitgo", 8, 5); }
/** What people say about the safety car: whoever sends it first, then the engineer, and what it means for a stop. */
export function safetyCall(e: RaceEvent, s: Session, me: number, radio: Radio): void {
  if (e.type !== "safety" || s.race.st[me]!.out || s.race.st[me]!.finished) return; if (e.what === "in") { radio.say("e_scin", 6, 10); return; } if (e.what === "green") { radio.say("e_scgo", 7, 10); return; }
  radio.say("w_sc", 8, 10); void (async () => { await seconds(0.4); await radio.wait(); if (s.disposed || !radio.say("e_sc", 7, 10)) return; await radio.wait(); const r = s.race, st = r.st[me]!; if (s.disposed || !r.track.pit || !r.pace.phase || st.pit.at !== ROAD || st.pit.want || (r.stops <= st.pit.stops && fixTime(r.cars[me]!.dmg) < 2.5)) return; radio.say("e_scpit", 5, 60); })();
}
export const crewCall = (order: number, radio: Radio): void => { if (order === 1 || order === 3) radio.say("e_box", 7, 6); if (!order) radio.say("e_boxno", 7, 6); };
export interface Run { how: "done" | "quit" | "restart"; session: Session; race: Race; best: number; }

/**
 * `openSession`, with the view from the seat made ready as well. `Session.prime` draws it while the curtain is closed, but as long as the car is still coming down the beam nobody sits in it, and the cockpit stayed out of those
 * pictures: it was built in the middle of the race, when somebody first pressed the camera key, or at the moment of landing. So for these few pictures everybody has arrived. After them it begins from the start.
 */
export async function openSeated(o: SessionOptions, furnish?: (s: Session) => void): Promise<Session> {
  const w = engine.swarm, form = w.form, gone = w.gone; let at = 1;
  const s = await openSession(o, (q) => { furnish?.(q); if (!q.players.length) return; at = q.arrive; q.arrive = 1; /* The rival made of light keeps its own. */ q.race.cars.forEach((_, i) => { q.fleet.views[i]!.U.uReveal!.value = 2; }); /* From inside the skins of the car are seen from behind, which is another shader. This way it is built beside the others. */ for (const p of q.players) if (p.cockpit) q.fleet.setInside(p.car, true, true); });
  if (!s.players.length || s.disposed) return s; /* One more from outside, whatever the camera is set to: the driver other people see is in the car again then, and his shadow has a shader of its own. */
  const was = s.players.map((p) => p.rig.mode); for (const p of s.players) { p.rig.mode = "chase"; s.fleet.setInside(p.car, false); } s.frame(0); s.players.forEach((p, i) => { p.rig.mode = was[i]!; p.rig.snap(); }); s.arrive = at; w.form = form; w.gone = gone; s.frame(0); return s;
}
const lookOf = (e: Entrant): Look => aiLook(e.look, e.num);
export async function run(o: RunOptions): Promise<Run> {
  const t = getTrack(o.track), me = o.players[0]!.car, solo = o.players.length === 1; const knocks = new Knocks(), eyes = new Watch((id, rank, again) => radio.say(id, rank, again), !!o.league, o.entrants.length), scenes = (o.scenes ?? []).slice().sort((a, b) => a.at - b.at), LEN = o.length ?? 300; let boardT = 0, rained = false; let menu: Layer | null = null, session!: Session, radio!: Radio, over = false, resolve!: (r: Run) => void, told = false, ending = false, wreckT = 0, started = false, /** Somebody asked for a pause while the cars were still arriving. */ wish = false, dressed: { step(dt: number, me: THREE.Vector3): void; dispose(): void } | null = null; const result = new Promise<Run>((r) => { resolve = r; }), log = new LapLog(t.length);
  /** Time attack: the lap to beat, 0 for none yet. */ let mark = o.attack?.best ?? 0;
  const finish = (how: Run["how"]) => { if (over) return; over = true; engine.wake(); off(); menu?.close(); audio.muffle(false); mode.driving = false; ffb.rest(); hint?.remove(); book(session, me); resolve({ how, session, race: session.race, best: session.race.st[me]!.best }); };
  const pause = () => { if (over || menu || session?.replaying) return; if (!started) { wish = true; return; } session.paused = true; /* Nothing moves behind the menu. To draw it sixty times a second would only make a phone warm. */ engine.veil = 4; mode.driving = false; audio.muffle(true); audio.hush(); ffb.rest(); const back = () => { menu?.close(); menu = null; session.tuned(); session.paused = false; engine.wake(); mode.driving = true; audio.muffle(false); }; const inTime = o.mode === "quali" && session.race.st[me]!.best < (o.target ?? (o.board ? 1e9 : 0)); menu = layer("pause", el("h2", {}, "Paused"), el("p", { class: "dim" }, `${t.spec.name}`), el("nav", { class: "list" }, button("Drive on", back, { class: "item", first: true }), inTime ? button("Take the time and stop", () => finish("done"), { class: "item" }) : null, o.restart ? button(typeof o.restart === "string" ? o.restart : "Start again", () => finish("restart"), { class: "item" }) : null, button("Settings", () => void settings(), { class: "item" }), button(o.mode === "race" ? "Retire" : "Leave the car", async () => { /* Whoever is over the line has a result, and keeps it. */ if (o.mode === "race" && session.race.st[me]!.finished) finish("done"); else if (o.mode !== "race" || (await confirm("Retire from this race?", "Retire", "Drive on", o.leave ?? "You are scored as out."))) finish("quit"); }, { class: "item" })), seats(session)); menu.back = back; };
  const off = onNav((n) => { if (n === "menu" && (mode.driving || !started)) pause(); }); const seen = engine.away(pause), lost = onPadLost(pause);
  const opts: SessionOptions = {
    track: t, cfg: { car: o.car, laps: o.laps ?? 5, seed: o.seed ?? Math.floor(Math.random() * 1e9), mode: o.mode, ...(o.mode === "quali" ? { duration: LEN } : {}), damage: o.mode === "quali" ? 0 : (o.damage ?? save.settings.damage), wet: !!o.wet, rolling: rollingStart(t), steward: true, gentle: true, real: !!o.real, stops: o.stops ?? 0, safety: o.mode === "race" && o.car !== "kart" && !o.calm }, entrants: o.entrants, looks: o.looks ?? o.entrants.map((e, i) => { const p = o.players.find((x) => x.car === i); return p ? (p.look ?? playerLook(o.car)) : o.real ? { ...lookOf(e), ads: teamAds(e.num) } : lookOf(e); }), players: o.players.map((p) => ({ car: p.car, device: p.device })), arrive: o.arrive ?? (o.real ? 5.6 : 4.8), real: !!o.real, ...(o.banner ? { banner: o.banner } : {}), ...(o.time ? { time: o.time } : {}), ...(o.target || mark ? { target: o.target || mark } : {}), ...(o.attack ? { call: "Time attack" } : {}),
    onCall: (n) => crewCall(n, radio), onPause: pause, onEvent: (e, s) => { if (e.type === "lap" && e.car === me && solo) { const l = log.end(e.time); if (l && e.valid) keepLap(save.stats.laps, lapKey(t.spec.id, o.car, !!o.wet), l); } if (solo) { coach(e, s); pitCall(e, me, radio); safetyCall(e, s, me, radio); } if (e.type === "finish" && e.car === me && solo) void flag(s); if (e.type === "end" && !ending) finish("done"); if (e.type === "out" && e.car === me && solo && !ending) { ending = true; radio.say("e_out", 9); void within(s, 5.5).then(() => finish("done")); } if (e.type === "dq" && e.car === me && solo) radio.say("w_dq", 10); if (e.type === "pit" && e.car === me && e.what === "go") knocks.mended(); },
    onFrame: (s, dt) => { dressed?.step(dt, s.poses[me]!.p); if (dt > 0) { follow(s, dt); const c = s.race.cars[me]!; if (solo && s.race.phase === "run") log.add(c.loc.s, c.speed, c.throttle, c.brake); } },
  };
  audio.score("off"); const build = async () => { if (opts.cfg.safety) void loadCar("safety"); await fetched(() => Promise.all([loadBodies(opts.cfg.car, opts.looks), loadInside(opts.cfg.car), loadPlace(t.spec.id), preloadDrivers()])); leaveRooms(); return openSeated(opts, (s) => { dressed = o.dress?.(s) ?? null; if (dressed) s.also.push(dressed); }); }; session = await cover(o.loading ?? t.spec.name, build, !o.real); radio = new Radio(session); Object.assign(engine.post.state, { fade: o.real || save.settings.calm ? 1 : 0, flash: 0, splash: 0 }); /* The arrival takes the particles away by itself. */ if (o.real) void clearLens(1.4); engine.frame = (dt) => session.frame(dt);
  if (o.attack?.lap) session.me.hud.against(o.attack.lap.t, passing(o.attack.lap, t.length, 10));
  const cap = o.real ? el("div", { class: "tv-cap" }, el("b", {}, o.real[0]), el("span", {}, o.real[1])) : null; if (cap) { document.getElementById("ui")!.append(cap); for (const p of session.players) p.hud.show(false); } session.slowmo = dev.speed; mode.driving = true; audio.score(o.mode === "race" ? "race" : "quali", o.car);
  /* Your best lap here goes to Tilda, who looks at it under Data. */ let hint: HTMLElement | null = null; const tip = (s: string, sec: number) => { hint?.remove(); const h = (hint = el("div", { class: "hint" }, s)); document.getElementById("ui")!.append(h); void seconds(sec).then(() => { h.classList.add("gone"); setTimeout(() => h.remove(), 400); }); };
  const d = o.players[0]!.device, zone = session.race.spec.special === "surge", keys = d === "touch" ? (zone ? "More power: drive over the lit zone on the road, from lap 2" : session.race.spec.special === "none" ? "No button for more power in this one. Easy on the gas out of the corners" : `${SPECIAL[session.race.sp[me]!.kind]!.name}: tap the round button${save.settings.autoGas ? "" : " with the thumb that is not on the gas"}`) : `${labelFor("throttle", d)} accelerate   ${labelFor("brake", d)} brake   ${labelFor("steerL", d)} ${labelFor("steerR", d) === labelFor("steerL", d) ? "" : labelFor("steerR", d)} steer   ${zone || session.race.spec.special === "none" ? "" : `${labelFor("boost", d)} ${session.race.spec.special}   `}${session.race.track.pit && o.mode !== "quali" ? `${labelFor("pit", d)} pit stop   ` : ""}${labelFor("look", d)} look back   ${d.startsWith("pad") ? `${save.settings.padStick === "right" ? "Left" : "Right"} stick look around   ` : ""}${labelFor("rescue", d)} back on track   ${labelFor("camera", d)} camera   ${labelFor("data", d)} car data`;
  void (async () => {
    const hurry = (): void => { if (!o.real) session.rush = 4; }, offHurry = onNav((n) => { if (n === "ok") hurry(); }); addEventListener("pointerdown", hurry); while (session.arrive < 1 && !over) await seconds(0.05); offHurry(); removeEventListener("pointerdown", hurry); started = true; if (cap) { cap.classList.add("gone"); setTimeout(() => cap.remove(), 500); for (const p of session.players) p.hud.show(true); } if (wish) pause(); let skip = false; const sk = onNav((n) => { if (n === "ok") skip = true; }); const kd = (e: KeyboardEvent) => { if (e.code === "Enter") skip = true; }; addEventListener("keydown", kd);
    const chip = o.intro?.length ? button("Skip", () => { skip = true; }, { class: "btn skip" }) : null; if (chip) { if (d !== "touch") chip.append(el("kbd", {}, d.startsWith("pad") ? padButton(0) : "Enter")); document.getElementById("ui")!.append(chip); }
    for (const id of o.intro ?? []) { while (session.paused && !over) await seconds(0.1); if (ending) break; if (over || skip) break; radio.say(id, 8, 0); await seconds(0.1); while (radio.left > 0 && !skip && !over && !(o.mode === "quali" && !session.me.auto)) await seconds(0.05); } sk(); removeEventListener("keydown", kd); chip?.remove(); if (over) return; if (skip) { audio.hush(); session.me.hud.hush(); } if (o.quiet) { await radio.wait(); radio.on = false; }
    if (solo) tip(keys, 9);
    while (session.paused && !over) await seconds(0.1); if (over) return;
    if (o.mode === "race") session.race.start(); else { session.release(); radio.say("e_go", 9, 0); }
    if (dev.bot) for (const p of o.players) session.race.ai[p.car] = newAi(3, 0.95, 0.6, 1);
  })();
  /** While the car drives itself in, it goes only as fast as the engineer talks. */
  function follow(s: Session, dt: number): void {
    const r = s.race, c = r.cars[me]!, st = r.st[me]!;
    if (s.me?.auto && started) { const togo = r.track.length - c.loc.s; s.autoCap = Math.max(13, Math.min(60, (togo - 70) / (radio.left + 1.2))); if (togo < 60 || c.loc.s < 200) { s.release(); } }
    if (!solo || s.paused) return; const w = r.phase === "run";
    if (o.mode !== "race" && c.wreck) { wreckT += dt; if (wreckT > 1.8) { wreckT = 0; r.repair(me); s.players[0]!.rig.snap(); st.finished = 0; r.rescue(me); engine.post.state.splash = save.settings.calm ? 0 : 0.7; void clearLens(0.8); if (!o.real) s.me.hud.watch(`${nameOf()}. In here, I can put you back together.`, false, 4); knocks.mended(); } }
    if (!w || s.me.auto) return; const el2 = r.elapsed; /* The line on the road is another one tonight, and somebody has to say why. */ if (r.cfg.wet && !rained && el2 > 6 && c.speed > 20) { rained = true; if (worn("e_wet", save.heard) < 0.8) radio.say("e_wet", 4, 0); } knocks.tend(dt, s, me, radio); while (scenes.length && !st.finished && !st.out && st.prog > scenes[0]!.at * r.cfg.laps * r.track.length) scenes.shift()!.run(s, radio);
    if (o.mode === "quali") { if (o.tutorial) { if (el2 > 4) radio.say("e_brake"); if (el2 > 24) radio.say("e_exit"); if (el2 > 48) radio.say("e_weight"); } if (el2 > LEN - 62 && el2 < LEN - 50) radio.say("e_min", 3); if (el2 > LEN && st.lapStart > r.startAt + LEN && !ending) { ending = true; const ok = st.best < (o.target ?? 1e9); if (!ok && !o.real) radio.say("e_fail", 9); void within(s, ok ? 1 : 4.5).then(() => finish("done")); } if (o.board) { boardT -= dt; if (boardT <= 0) { boardT = 0.5; clear(s.me.hud.extra); const b = o.board(st.best, el2); if (b) s.me.hud.extra.append(b); } return; } if (st.best < o.target! && !told) { told = true; radio.say("e_in", 9); s.me.hud.shout("You're in", "best", 3.4); audio.three(0.2); tip(`Keep going for a better place on the grid, or pause and take the time.`, 9); } const gap = st.best < Infinity ? st.best - o.target! : NaN; clear(s.me.hud.extra); s.me.hud.extra.append(el("div", {}, "To beat"), el("b", {}, time(o.target!)), Number.isNaN(gap) ? "" : el("div", {}, signed(gap, 2))); }
    if (o.attack) { boardT -= dt; if (boardT <= 0) { boardT = 0.5; const x = s.me.hud.extra; clear(x); if (mark) x.append(el("div", {}, "To beat"), el("b", {}, time(mark))); } }
    if (o.mode === "race" && !st.finished && !st.out) { if (!r.pace.phase) eyes.step(dt, { t: el2, pos: st.pos, of: r.st.reduce((n, x) => n + (x.out ? 0 : 1), 0), ahead: r.gap(me, 1), behind: r.gap(me, -1) }); if (el2 > 22 && Math.max(c.temp[0]!, c.temp[1]!) > 124) radio.say("e_tyre", 2, 120); if (c.dmg.front > 0.35 && !r.track.pit) radio.say("e_front", 3); pitTalk(s, me, radio); }
  }
  function coach(e: RaceEvent, s: Session): void {
    const r = s.race, st = r.st[me]!;
    if (o.mode === "race" && !st.finished) { if (e.type === "pass" && (e.car === me || e.other === me)) eyes.passed(r.elapsed, st.pos, e.car === me, o.entrants[e.car === me ? e.other : e.car]!.name); if (e.type === "out" && e.car !== me) eyes.gone(r.elapsed); if (e.type === "fastest" && e.car === me) eyes.lap("fast"); if (e.type === "lap" && e.car === me && e.best && e.valid && e.lap > 2) eyes.lap("best"); }
    if (e.type === "lap" && e.car === me) { if (o.mode === "race") { if (e.lap === r.cfg.laps - 1) radio.say("e_final", 5); else if (e.lap === Math.ceil(r.cfg.laps / 2)) radio.say("e_half", 1); } else if (o.target && e.valid) { if (told && e.best && e.time < o.target) radio.say("e_faster", 3, 40); else if (e.time > o.target && e.time < o.target * 1.006) radio.say("e_close", 3, 40); } }
    if (o.attack && e.type === "lap" && e.car === me && e.valid) { if (!mark) mark = e.time; else if (e.time < mark) { mark = e.time; s.chase(mark); s.me.hud.shout("New record", "best", 2.6); audio.three(0.2); radio.say("e_best", 3, 40); } else if (e.time < mark * 1.006) radio.say("e_close", 3, 40); }
    if (e.type === "limits" && e.car === me && e.what === "lap") radio.say("e_limits", 3, 60); if (e.type === "hit" && e.car === me) { if (!st.out) knocks.hit(e.dv, !!o.real); o.hit?.(e.dv, radio); } if (e.type === "warning" && e.car === me) { save.stats.warnings++; radio.say("w_warn", 7, 30); } if (e.type === "penalty" && e.car === me && !["limits", "speeding", "no-stop"].includes(e.why)) radio.say("w_pen", 7, 20);
  }
  /** Across the line: the car looks after itself, the cameras take over. */
  async function flag(s: Session): Promise<void> { ending = true; const pos = s.race.st[me]!.pos; radio.say(pos === 1 ? "e_win" : pos <= 3 ? "e_pod" : pos <= 12 ? "e_ok" : "e_bad", 9); ffb.rest(); audio.score(pos <= 3 ? "podium" : "quali"); await within(s, 2.6); if (over) return; s.watching = me; engine.post.cut(); await within(s, 3.4); finish("done"); }
  const r = await result; lost(); seen(); return r;
}
/** Hands that know how a test is driven. For development. */
export function robot(x: Examiner): (dt: number) => Controls { const H = new Hands(), u = noControls(), ai = newAi(5, 0.5, 0.4, 1); return (dt) => { show(x, u, 16, ai); if (x.course) u.steer = H.move(x.race.cars[x.me]!, "stick", u.steer, u.throttle, u.brake, 0.8, dt); return u; }; }
/** Adds a finished drive to the driver's record. */
function book(s: Session, me: number): void {
  const r = s.race; if (r.cfg.car === "kart") return; const c = r.st[me]!, S = save.stats;
  S.seconds += r.elapsed; S.metres += Math.max(0, c.prog); S.topSpeed = Math.max(S.topSpeed, c.top); if (r.cfg.mode === "race") { S.races++; if (c.finished && c.pos === 1) S.wins++; if (c.out) S.crashes++; } if (c.best < Infinity) { const k = `${r.track.spec.id}/${r.cfg.car}`; if (!(S.bests[k]! < c.best)) S.bests[k] = c.best; } persist();
}

/** Lets the rest of the field finish, in slices so the picture keeps moving. */
export async function runOut(s: Session): Promise<void> { const r = s.race; let n = 0; while (r.phase !== "done" && n < 240 * 150) { const t0 = performance.now(); while (performance.now() - t0 < 22 && (r.phase as string) !== "done") { r.step(); n++; } await new Promise((q) => setTimeout(q, 0)); } r.end(); }

export function table(r: Race, me: number[], pts?: (pos: number, i: number) => number): HTMLElement {
  const first = r.order[0]!, rows = r.order.map((i, k) => { const st = r.st[i]!, lapsDown = Math.max(0, r.cfg.laps + 1 - st.lap); const gap = st.dq ? "Disqualified" : st.out ? "Out" : k === 0 ? time(r.total(i), 1) : !st.finished ? "–" : lapsDown > 0 && r.st[first]!.finished ? `+${lapsDown} lap${lapsDown > 1 ? "s" : ""}` : `+${(r.total(i) - r.total(first)).toFixed(1)}`; return el("tr", { class: `${me.includes(i) ? "me" : ""} ${st.out ? "out" : ""}` }, el("td", {}, String(k + 1)), el("th", { scope: "row" }, r.entrants[i]!.name), el("td", { class: "num" }, gap, st.penalty ? el("small", {}, ` incl. ${st.penalty}s penalty`) : null), el("td", { class: "num opt" }, st.best < Infinity ? time(st.best) : ""), pts ? el("td", { class: "num pts" }, st.out ? "0" : String(pts(k + 1, i))) : null); });
  return el("table", { class: "table" }, el("thead", {}, el("tr", {}, el("th", {}, el("span", { class: "sr" }, "Position")), el("th", {}, "Driver"), el("th", { class: "num" }, "Time"), el("th", { class: "num opt" }, "Best lap"), pts ? el("th", { class: "num" }, "Points") : null)), el("tbody", {}, ...rows));
}
/** Split screen: who had the better of it. */
function duel(r: Race, me: number[]): string { const [a, b] = r.order.filter((i) => me.includes(i)) as [number, number], n = (i: number) => r.entrants[i]!.name; return r.st[a]!.out ? "Neither of you finished" : r.order[0] === a ? `${n(a)} wins` : `${n(a)} beats ${n(b)}`; }
/** Classification over the still-running cameras. */
export async function results(R: Run, me: number[], o: { pts?: (pos: number, i: number) => number; /** Offers to drive it again, in these words or the usual ones. */ again?: boolean | string; next?: string; note?: string } = {}): Promise<"next" | "again"> {
  const s = R.session, r = R.race; for (const p of s.players) p.hud.show(false); s.watching = r.order.find((i) => !r.st[i]!.out) ?? 0; engine.post.cut(); if (r.phase !== "done") { const wait = el("div", { class: "hint" }, "The rest of the field is coming in"); document.getElementById("ui")!.append(wait); await runOut(s); wait.remove(); } s.watching = -1; s.watching = r.order[0]!;
  const st = r.st[me[0]!]!, head = me.length > 1 ? duel(r, me) : st.dq ? "Disqualified" : st.out ? "Out of the race" : st.pos === 1 ? "You won" : `You finished ${ordinal(st.pos)}`;
  for (;;) { const c = await new Promise<"next" | "again" | "clips">((res) => { const l = layer("results", el("header", {}, el("h1", {}, head), el("p", { class: "dim" }, o.note ?? `${r.track.spec.name}, ${r.cfg.laps} lap${r.cfg.laps > 1 ? "s" : ""}`)), el("div", { class: "scroll", tabindex: "0" }, table(r, me, o.pts)), el("nav", { class: "row-nav" }, typeof o.again === "string" ? button(o.again, () => { l.close(); res("again"); }, { class: "btn main", first: true }) : null, button(o.next ?? "Continue", () => { l.close(); res("next"); }, typeof o.again === "string" ? {} : { class: "btn main", first: true }), o.again === true ? button("Race again", () => { l.close(); res("again"); }) : null, button("Watch highlights", () => { l.close(); res("clips"); }))); l.root.querySelector(".me")?.scrollIntoView({ block: "center" }); }); if (c !== "clips") { if (me.length === 1) await levelCheck(r, me[0]!); return c; } await highlights(s, me[0]!); s.watching = r.order[0]!; }
}
/** The night, cut down to its best moments, in a player window. */
export function highlights(s: Session, me: number, max = 5): Promise<void> {
  const clips = s.rec.highlights(me, s.race.entrants.map((e) => e.name), max); if (!clips.length) return Promise.resolve();
  return new Promise((res) => { const cap = el("p", { class: "clip" }), bar = el("i"), l = layer("player", el("div", { class: "player-top" }, el("span", { class: "rec" }, "SRL highlights"), cap), el("div", { class: "player-bot" }, el("div", { class: "track" }, bar), el("nav", { class: "row-nav" }, button("Next clip", () => s.skipClip()), button("Skip all", () => s.stopReplay(), { class: "btn", first: true })))); let i = 0; l.back = () => s.stopReplay(); audio.score("title"); s.play(clips, (c) => { if (c) { text(cap, c.title); i++; bar.style.transform = `scaleX(${i / clips.length})`; } }, () => { l.close(); res(); }); });
}
export { bestDevice };
