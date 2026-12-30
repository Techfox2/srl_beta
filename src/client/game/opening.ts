/** What was before the career: a Sunday in front of the television, the last race of seat 21, and how the league came about. Played once, before the kart track. You find it again under Play, Career. */
import * as THREE from "three";
import { newAi } from "../../sim/ai.ts";
import { getTrack } from "../../sim/catalog.ts";
import { clamp, clamp01, lerp, smooth } from "../../sim/math.ts";
import type { Entrant } from "../../sim/race.ts";
import { at as pointAt } from "../../sim/track.ts";
import { FULL_ASSISTS, noControls } from "../../sim/vehicle.ts";
import { audio, type Line, line } from "../audio/audio.ts";
import { win } from "../device.ts";
import { engine } from "../engine.ts";
import { Booth, crest, Inset, newFilm } from "../gfx/booth.ts";
import { loadBodies } from "../gfx/carfile.ts";
import { type Job, Crews } from "../gfx/crew.ts";
import { loadInside } from "../gfx/inside.ts";
import { introduce } from "../gfx/late.ts";
import { aiLook, type Look, teamAds } from "../gfx/looks.ts";
import { Parlour } from "../gfx/parlour.ts";
import { preloadDrivers } from "../gfx/people.ts";
import { loadPlace } from "../gfx/real.ts";
import { speech } from "../gfx/speech.ts";
import { ffb, mode, onNav } from "../input.ts";
import { lean } from "../path.ts";
import { openSession } from "../session.ts";
import { persist, save } from "../store.ts";
import { el, text } from "../ui/dom.ts";
import { button, layer, type Layer, ui } from "../ui/kit.ts";
import { waitForTurn } from "../ui/turn.ts";
import { onPadLost } from "../ui/pad.ts";
import { holds, keyBox, panel, way } from "../ui/panel.ts";
import { clearLens, cover, cutShort, dev, fetched, leaveRooms, type Mouth, narrate, seconds, tween, WHO } from "./app.ts";
import { Burst, Guard } from "./burst.ts";
import { newspaper } from "./edition.ts";
import { bestDevice } from "./play.ts";
import { keysOf } from "./school.ts";
import "../ui/opening.css";
import { settings, touchSteer } from "./settings.ts";
import { ward } from "./ward.ts";

/** Where it happened, how long the race was, and who was in front of her. */
const WHERE = "spielberg", LAPS = 52, VALE = 0, TILDA = 1;
/** The commentator says "almost three hundred kilometres an hour", so the tyre waits for a place where that is true, m/s. */ const FAST = 74;
/** A long straight, for whoever skips the race or isn't quick anywhere, m. */ const LONG = 700;
/** Her car: red, with a white stripe and a 21. The other one is his. */
export const HERS: Look = { a: "#b3150f", b: "#f3efe6", c: "#f3efe6", pattern: 2, num: 21, helmet: "#b3150f", helmet2: "#f3efe6", finish: 0, design: 1, visor: 0, ads: teamAds(21) };
const HIS: Look = { a: "#0f3f8c", b: "#75e8f1", c: "#f0efe9", pattern: 1, num: 1, helmet: "#f0efe9", helmet2: "#0f3f8c", finish: 0, design: 3, visor: 1, ads: teamAds(1) };
const FIELD: [string, number][] = [["Henrik Vale", 1], ["Tilda Marlow", 21], ["Bruno Castell", 7], ["Aino Raske", 34], ["Piet van Dorn", 12], ["Luca Ferrand", 5], ["Oren Whitlock", 48], ["Yara Lindqvist", 16], ["Matteo Brandl", 27], ["Sam Okoro", 63]];

/** Somebody who has seen enough can go on to the next scene, or past all of them. */
export class Reel {
  stop: "" | "scene" | "all" = ""; paused = false; private menu: Layer | null = null; private ends: (() => void)[]; private chip: HTMLElement; /** Told when somebody opens or closes the pause menu. */ onPause: ((on: boolean) => void) | null = null;
  /** Goes up whenever the pause menu cuts somebody off. Whoever was speaking begins again afterwards. */ cuts = 0; /** Which scene it is, counted by those that were skipped. What a scene has left running ends with it. */ part = 0; private shut = false;
  /** Something else that everybody waits for: a phone that is held upright. */ held: () => boolean = () => false; get still(): boolean { return this.paused || this.shut || this.held(); }
  constructor() {
    this.chip = button("Skip", () => this.pause(), { class: "btn quiet op-skip" }); ui().append(this.chip); const p = (): void => this.pause(); /* While nobody drives, Escape means "back", and there is nothing here to go back to but the pause menu. The key that closes the menu must not open it again. */ this.ends = [onNav((n) => { if ((n === "menu" || n === "back") && !this.shut) p(); }), engine.away(p), onPadLost(p)];
  }
  pause(): void {
    if (this.menu || this.stop) return; this.paused = true; this.cuts++; engine.veil = 4; audio.hush(); cutShort(); this.onPause?.(true); const back = (to: "" | "scene" | "all"): void => { this.menu?.close(); this.menu = null; this.shut = true; setTimeout(() => { this.shut = false; }); this.paused = false; engine.wake(); this.stop = to; this.onPause?.(false); if (to) { audio.hush(); cutShort(); } };
    this.menu = layer("pause", el("h2", {}, "Before all that"), el("p", { class: "dim" }, "How it began."), el("nav", { class: "list" }, button("Go on", () => back(""), { class: "item", first: true }), button("Next scene", () => back("scene"), { class: "item" }), button("Skip the whole opening", () => back("all"), { class: "item", note: "You find it later under Play, Career" }), button("Settings", () => void settings(), { class: "item" }))); this.menu.back = () => back("");
  }
  /** Time that stands still behind the pause menu and is over at once when somebody skips. */
  async wait(sec: number): Promise<void> { const n = this.part; while ((sec > 0 || this.still) && !this.over(n)) sec -= await this.beat(); }
  async until(f: () => boolean, most = 1e9): Promise<void> { const n = this.part; while ((this.still || (!f() && most > 0)) && !this.over(n)) most -= await this.beat(); }
  /** Has scene `n` been skipped? */ over(n: number): boolean { return !!this.stop || n !== this.part; }
  /** A moment, and how long it really was: on a slow computer it is longer than it was meant to be. */
  private async beat(): Promise<number> { const a = performance.now(); await seconds(0.05); return this.still ? 0 : Math.min(0.5, (performance.now() - a) / 1000) * dev.speed; }
  /** Somebody says something, and their mouth moves with it. */
  async say(id: Line, who: Mouth | null = null, gap = 0.2): Promise<void> { const n = this.part; for (let c = -1; c !== this.cuts; ) { await this.wait(0); if (this.over(n)) return; c = this.cuts; await narrate(id, "", who); } await this.wait(gap); }
  /** The next scene begins. False: there is none any more. */
  next(): boolean { if (this.stop === "scene") { this.stop = ""; this.part++; } return !this.stop; }
  show(on: boolean): void { this.chip.hidden = !on; }
  /** The clock of the race stands where the button was. */ low(on: boolean): void { this.chip.classList.toggle("low", on); }
  end(): void { for (const f of this.ends) f(); this.chip.remove(); this.menu?.close(); }
}
const fade = (to: number, sec: number): Promise<void> => { const a = engine.post.state.fade; return tween(sec, (k) => { engine.post.state.fade = lerp(a, to, k); }); };

/** The pictures the papers will print, and what there is to write about: how fast she was, in km/h, whether she was in front already, and whether the barrier stopped her. */
export interface Shots { crash: string; field: string; speed: number; led: boolean; wall: boolean }
/** `from`: development, where in the first scene to begin. */
export async function opening(again = false, from: "sofa" | "car" | "tyre" | "air" = "sofa"): Promise<void> {
  /* A film wants a wide screen as well. */ while (waitForTurn(bestDevice() === "touch")) await seconds(0.1);
  audio.score("off"); const reel = new Reel(), pics: Shots = { crash: "", field: "", speed: 290, led: false, wall: true }; try { reel.show(false); await sunday(reel, pics, from); if (reel.next()) await ward(reel); if (reel.next()) await newspaper(reel, pics); } finally { reel.end(); audio.hush(); audio.telly(0); audio.chopper(false); mode.driving = false; /* The hospital blurs the window with every picture it draws. One more, in the dark, and then nobody draws it any longer: otherwise the blur comes back and stays for the whole game. */ engine.post.state.fade = 1; engine.frame?.(0.001, performance.now()); engine.frame = null; document.getElementById("view")!.style.filter = ""; }
  if (!save.career.seen.includes("opening")) save.career.seen.push("opening"); if (!again) persist(true);
}

/** From the sofa into the television, and from there into the car. */
async function sunday(reel: Reel, pics: Shots, from: "sofa" | "car" | "tyre" | "air"): Promise<void> {
  const t = getTrack(WHERE), L = t.length, looks: Look[] = FIELD.map(([, num], i) => (i === VALE ? HIS : i === TILDA ? HERS : { ...aiLook(300 + i, num), ads: teamAds(num) })), entrants: Entrant[] = FIELD.map(([name, num], i) => ({ id: `prl${num}`, name, num, look: 0, ...(i === TILDA ? {} : { ai: { skill: 0.7, nerve: 0.35, steady: 0.9 } }) })); let room!: Parlour, voice!: Booth, gus!: Booth, guard: Guard | null = null;
  const s = await cover("A Sunday in October", async () => {
    await fetched(() => Promise.all([loadBodies("formula", looks), loadInside("formula"), loadPlace(WHERE), preloadDrivers()])); leaveRooms(); engine.frame = null; room = new Parlour(); voice = new Booth("voice"); gus = new Booth("gus"); await fetched(() => Promise.all([room.dad.ready, room.mum.ready, voice.actor.ready, gus.actor.ready]));
    /* The living room and the two booths are shown to the graphics driver before the curtain opens, or each of them stops the picture when it is first seen. */ const end = seconds(6); await introduce(engine.renderer, room.scene, room.cam, () => room.frame(0.001), end); for (const b of [voice, gus]) await introduce(engine.renderer, b.scene, b.cam, () => b.draw(engine.post, 0.001, win.w, win.h, engine.scale), end);
    return openSession({ track: t, cfg: { car: "formula", laps: LAPS, seed: 21, mode: "race", damage: 0.35, wet: false, rolling: false, steward: false, real: true }, entrants, looks, players: [{ car: TILDA, device: bestDevice() }], arrive: 0, real: true, /* The button on a phone, and a pause that lies on another key. */ onPause: () => reel.pause(), onStep: () => guard?.step(),
      /* A race lets a wreck fade away. This one is what everybody looks at. And no crew waits for her. */ onFrame: (q) => { const x = q.race.st[TILDA]!; if (x.out) x.touchedT = q.race.time; q.me.slot.order = 0; } });
  });
  const r = s.race, me = s.me, mine = r.st[TILDA]!, his = r.st[VALE]!, car = r.cars[TILDA]!; let where: "sofa" | "car" | "air" = "sofa", onScreen: "voice" | "race" = "voice", beat = 0, owed = 0, small = newFilm(2), gone = false, inset: Inset | null = null, snap: ((c: HTMLCanvasElement) => void) | null = null; Object.assign(small.state, { bloom: save.settings.bloom, grain: 0.1, blur: 0, vignette: 0.3 });

  // --- The race as it stands on this Sunday ----------------------------------------------------------
  r.start(); for (let i = 0; i < 4000 && r.phase !== "run"; i++) r.step(); r.events.length = 0; s.world.lights(-1); Object.assign(r.assists[TILDA]!, FULL_ASSISTS, { stability: 0.8, auto: save.settings.auto }); me.hud.show(false); s.guide = false; guard = new Guard(r, TILDA); /* She has had fifty laps for a better one than this. Otherwise the line shouts a lap time over whatever the display has to say. */ mine.best = r.line.time;
  /** She drives. As long as `hold` is a function, what the hands do goes nowhere. Without it the session writes them over hers with every picture, and a controller that nobody touches takes her off the road. */ const drive = (): void => { r.ai[TILDA] = newAi(3, 0.8, 0.5, 1); s.hold = () => undefined; };
  /** It is yours, from this moment on, whatever is held down already. */ const yours = (): void => { mode.driving = true; sign(""); if (dev.bot) return; r.ai[TILDA] = null; r.ctl[TILDA] = noControls(); s.hold = false; me.slot.reset(); };
  /** Whose turn it is, in so many words. From the television one falls into a car that somebody else is driving, and then a controller that does nothing looks broken. */ let tag: HTMLElement | null = null; const sign = (how: string): void => { tag?.remove(); tag = how ? el("div", { class: "op-cards op-hers", role: "status" }, el("div", { class: "op-card now" }, el("b", {}, "Watch"), el("span", {}, how))) : null; if (tag) ui().append(tag); };
  /** Everybody on their place: him in front, her behind him, the rest at a distance. */
  const place = (s0: number, lap: number, gap: number, rest: number): void => { FIELD.forEach((_, i) => { const q = i === VALE ? s0 + gap : i === TILDA ? s0 : s0 - rest - (i - 2) * 34, j = ((q % L) + L) % L, k = Math.floor(j / t.ds) % t.n, n = lap - 1 + Math.floor(q / L), x = r.st[i]!; r.put(i, j, r.line.d[k]!, r.line.v[k]! * 0.93); x.prog = q + (lap - 1) * L; x.lap = n + 1; x.lapStart = r.time - j / 62; x.onAt = x.prog; r.cars[i]!.wear = i < 2 ? [0.84, 0.84, 0.86, 0.86] : [0.5, 0.5, 0.5, 0.5]; r.cars[i]!.temp = [96, 96, 98, 98]; if (i !== TILDA) r.ai[i] = newAi(11 + i, 0.75, 0.35, 0.9); }); /* Nobody has overtaken anybody by this. */ const n = r.events.length; r.rank(); r.events.length = n; drive(); me.rig.snap(); };
  place(700, LAPS - 2, 52, 60); s.watching = TILDA; s.slowmo = dev.speed;
  const sheet = (c: CanvasRenderingContext2D): void => { const F = "'Archivo Variable', sans-serif"; crest(c, 116, 74, 50); c.textBaseline = "middle"; c.textAlign = "left"; c.fillStyle = "#c8261c"; c.fillRect(204, 48, 92, 46); c.fillStyle = "#f4f1ea"; c.font = `800 32px ${F}`; c.fillText("LIVE", 218, 73); c.fillText("SPIELBERG", 312, 73); c.textAlign = "right"; c.fillText(`LAP ${Math.max(1, mine.lap)}/${LAPS}`, 976, 73); c.textAlign = "left"; if (onScreen === "voice") return; [[1, "1", "VALE", "#2f6fd0"], [2, "21", "MARLOW", "#c8261c"]].forEach(([p, n, w, k], i) => { const y = 624 + i * 56; c.fillStyle = i ? "rgba(244,241,234,.94)" : "rgba(14,16,22,.82)"; c.fillRect(44, y, 420, 50); c.fillStyle = k as string; c.fillRect(44, y, 12, 50); c.fillStyle = i ? "#101216" : "#f4f1ea"; c.font = `800 32px ${F}`; c.fillText(String(p), 74, y + 27); c.fillText(String(w), 178, y + 27); c.font = `600 26px ${F}`; c.fillText(String(n), 118, y + 27); }); };
  let titled = 0;

  // --- One picture ---------------------------------------------------------------------------------------
  engine.frame = (dt) => {
    if (gone) return; const now = reel.paused ? 0 : dt;
    if (where === "sofa") {
      owed += now; if (guard?.lost) { guard.mend(); place(car.loc.s, Math.max(1, mine.lap), 52, 60); small.cut(); } if (beat++ % 2 === 0) { const big = engine.post, dots = engine.scale; engine.post = small; engine.scale = Math.min(dots, room.in > 0 ? 9 : 0.7); s.paused = reel.paused; if (onScreen === "voice") { voice.draw(small, owed, win.w, win.h, engine.scale); if (!reel.paused) s.tick(true); /* There are no engines in the studio, and nobody else would tell them to be quiet. */ audio.frame(s, 0); } else { small.state.exposure = s.world.mood.exposure; s.frame(owed); } engine.post = big; engine.scale = dots; owed = 0; room.catch(); }
      if ((titled -= now) < 0) { titled = 0.5; room.title(sheet); } if (lean) engine.renderer.shadowMap.needsUpdate = true; room.frame(now); room.over(smooth(0.82, 1, room.in)); return;
    }
    s.paused = reel.paused; s.frame(dt); if (gone) return; if (snap) { snap(engine.renderer.domElement); snap = null; } inset?.draw(now);
  };
  /** What the window shows right now, as a picture for the paper. */
  const shoot = (w = 720, h = 480): Promise<string> => new Promise((res) => { snap = (E) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const k = Math.min(E.width / w, E.height / h); c.getContext("2d")!.drawImage(E, (E.width - w * k) / 2, (E.height - h * k) / 2, w * k, h * k, 0, 0, w, h); res(c.toDataURL("image/jpeg", 0.8)); }; setTimeout(() => res(""), 3000); }), photo = async (k: "crash" | "field"): Promise<void> => { const x = await shoot(); pics[k] ||= x; };

  try {
    // --- The living room ---------------------------------------------------------------------------------
    if (from === "sofa") { await sofa(); if (reel.stop) { if (!reel.next()) return; /* Whoever has seen enough of the sofa sits in the car next. */ await fade(1, 0.3); begin(); void fade(0, 0.5); } } else { begin(); engine.post.state.fade = 0; }
    where = "car"; reel.held = () => s.waiting; s.guide = true; me.hud.show(true); reel.low(true); engine.post.state.exposure = s.world.mood.exposure; engine.post.cut(); audio.telly(0); room.dispose(); small.dispose(); inset = new Inset(gus, frame("gus"));
    if (from !== "air") { const tyre = drives(inset); if (from !== "tyre") { await tyre.race(); if (!reel.next()) return; } await tyre.burst(); if (!reel.next()) return; }
    reel.low(false); await above();
  } finally {
    reel.onPause = null; reel.held = () => false; mode.driving = false; ffb.rest(); cutShort(); reel.show(false); if (reel.stop) await fade(1, 0.35); gone = true; engine.frame = null; engine.post.state.fade = 1; audio.chopper(false); audio.telly(0); audio.faint(0); audio.muffle(false); for (const x of document.querySelectorAll(".op-tv, .op-cards, .op-inset")) x.remove(); ui().classList.remove("op-watch"); if (where === "sofa") { room.dispose(); small.dispose(); } inset?.dispose(); if (!inset) gus.dispose(); voice.dispose(); s.dispose(); engine.post.cut();
  }

  /** Straight into the car, without the way through the television. */
  function begin(): void { reel.show(true); place(3700, LAPS - 2, 82, 190); s.watching = -1; }
  /** Mum, Dad and the race on television. */
  async function sofa(): Promise<void> {
    engine.post.state.fade = 1; audio.telly(1); room.go("behind", 0); room.eyes = { dad: "tv", mum: "tv" }; void clearLens(2.4); reel.show(true); await reel.wait(1.6); room.go("sofa", 7.5); await reel.say("o_com1", voice.actor, 0.1); onScreen = "race"; titled = 0; small.cut(); await reel.wait(1.5);
    room.go("dad", 1.6); await reel.wait(0.7); await reel.say("o_dad1", room.dad, 0.25); room.dad.mood = 0.55; room.eyes.dad = "you"; await reel.say("o_dad2", room.dad, 0.15);
    room.eyes = { dad: "mum", mum: "dad" }; room.go("mum", 0.9); room.mum.mood = 0.75; await reel.wait(0.35); await reel.say("o_mum1", room.mum, 0.1); room.eyes.mum = "you"; room.go("dad", 0.9); await reel.wait(0.3); room.eyes.dad = "you"; await reel.say("o_dad3", room.dad, 0.1); room.eyes = { dad: "tv", mum: "tv" };
    room.go("sofa", 1.4); onScreen = "voice"; titled = 0; small.cut(); await reel.wait(0.5); await reel.say("o_com2", voice.actor, 0);
    // Into the car: what is on television now is what she sees.
    /* From here to the place where time stops it is some eight seconds: long enough to see where one is, and that nobody has to do anything yet. */ place(3330, LAPS - 2, 82, 190); s.watching = -1; small.cut(); onScreen = "race"; titled = 0; await reel.wait(0.4); room.dad.brows = 0.6; if (!reel.stop) void reel.say("o_dad4", room.dad); await reel.wait(1.1); room.enter(2.8); if (!reel.stop) await tween(2.8, (k) => { audio.telly(1 - k); }); await reel.until(() => room.in >= 1, 4);
  }

  /** Two laps with worn tyres, and how they end. */
  function drives(face: Inset): { race(): Promise<void>; burst(): Promise<void> } {
    let until = 0, turn = 0, ahead = false, ready = from === "tyre", burst: Burst | null = null; const near = (): number => his.prog - mine.prog;
    /** Only one line at a time counts. The pause menu cuts it off, and afterwards it begins again, with his picture and his voice. */
    const gusSays = async (id: Line): Promise<void> => { const n = reel.part, mine = ++turn, l = line(id); until = Infinity; for (let c = -1; c !== reel.cuts && mine === turn; ) { await reel.wait(0); if (reel.over(n)) return; c = reel.cuts; if (!s.film) face.show(true); me.hud.say(WHO.gus!, l.text, 30); const sec = await audio.speak(id); if (reel.over(n) || mine !== turn) return; if (c !== reel.cuts) continue; gus.actor.says(speech(l.text, sec)); me.hud.say(WHO.gus!, l.text, sec + 0.8); await reel.until(() => c !== reel.cuts || mine !== turn, sec + 0.15); if (mine === turn) gus.actor.says(null); } if (mine === turn) until = performance.now(); }, off = (sec: number): void => { void seconds(sec).then(() => { if (performance.now() > until) face.show(false); }); };
    reel.onPause = (on) => { audio.muffle(on || s.slowmo === 0); if (on) { mode.driving = false; ffb.rest(); face.show(false); } else { mode.driving = !burst && !r.ai[TILDA]; /* The button that closed the menu was meant for the menu. */ me.slot.back(); } };
    return { race, burst: crash };
    /** Gus explains; the world waits for him, and then it doesn't. */
    async function race(): Promise<void> {
    // He waits for a place where nothing happens for a while.
    ui().classList.add("op-watch"); sign("Tilda is driving. It's yours in a moment"); let hint: HTMLElement | null = null; try {
    while (await reel.until(() => guard!.lost || car.loc.s > 4170 || car.loc.s < 200, 25), guard!.lost && !reel.stop) { await fade(1, 0.2); guard!.mend(); place(3700, LAPS - 2, 82, 190); void fade(0, 0.3); } if (reel.stop) return; await tween(0.7, (k) => { s.slowmo = dev.speed * (1 - k) ** 2; }); s.slowmo = 0; audio.muffle(true); ui().classList.add("op-still");
      await gusSays("o_gus1"); sign(""); if (me.slot.device === "touch" && !dev.bot) await ways(); if (reel.stop) return; /* Only now it is yours. */ ui().classList.remove("op-watch"); yours(); hint = el("div", { class: "op-cards" }); ui().append(hint); const u = () => me.slot.asks, cards = { steer: card("steer", "Steer"), gas: card("gas", "Go"), brake: card("brake", "Slow down") }; hint.append(...Object.values(cards).map((c) => c.root)); for (const [k, id, did] of [["steer", "o_gus2", () => Math.abs(u().steer) > 0.25], ["gas", "o_gus3", () => u().throttle > 0.4], ["brake", "o_gus4", () => u().brake > 0.35]] as const) { let done = false; const w = cards[k]; w.root.classList.add("now"); const talk = gusSays(id); void (async () => { await reel.until(() => did() || dev.bot, 14); done = true; w.root.classList.replace("now", "done"); if (!reel.stop) audio.ui("ok"); })(); await talk; await reel.until(() => done, 9); w.root.classList.replace("now", "done"); await reel.wait(0.3); }
      await gusSays("o_gus5");
    } finally { ui().classList.remove("op-still", "op-watch"); const h = hint; h?.classList.add("gone"); setTimeout(() => h?.remove(), 400); audio.muffle(false); }
    if (reel.stop) return; const n = reel.part; me.hud.shout("Your turn", "go", 1.7); audio.three(0.16); void reel.wait(1.8).then(() => { if (!reel.over(n) && !guard?.lost) me.hud.shout("Overtake Henrik Vale", "yellow", 2.6); }); face.show(false); await tween(1.1, (k) => { s.slowmo = dev.speed * k * k; }); s.slowmo = dev.speed;
    // He is as quick as you are, and a little less every minute.
    let T = 0, base = 0.35, was = r.time, helped = 0, asked = 0; /** Whether somebody has the car in their hands, or the controller on the table. */ const asks = (): boolean => { const u = me.slot.asks; return Math.abs(u.steer) > 0.25 || u.throttle > 0.3 || u.brake > 0.3; }, lead = (): void => {
      /* Once she is past him he stays there: he doesn't drive by again as if nothing had happened. */ if (near() < -4) ahead = true; else if (near() > 25) ahead = false;
      const dt = Math.min(1, r.time - was), v = Math.max(28, car.speed), g = near() / v; T += dt; was = r.time; const want = ahead ? -0.35 : T < 70 ? lerp(1.15, 0.4, T / 70) : lerp(0.4, -0.3, clamp01((T - 70) / 25)); base = clamp(base + (want - g) * dt * 0.22, -2.4, 1.05); if (r.ai[VALE]) r.ai[VALE].skill = clamp(base + (want - g) * 1.1, -4.6, 1.2);
      for (let i = 2; i < FIELD.length; i++) { const back = mine.prog - r.st[i]!.prog; r.cars[i]!.wear.fill(0.5); if (r.ai[i]) r.ai[i]!.skill = back < 170 + i * 26 ? -4.8 : back < 260 + i * 30 ? -1 : 0.7; } for (const i of [VALE, TILDA]) for (let w = 0; w < 4; w++) r.cars[i]!.wear[w] = Math.min(0.93, r.cars[i]!.wear[w]!); if (asks()) asked = T;
    };
    const bend = (m: number): number => Math.abs(r.line.k[Math.floor(((m + L) % L) / t.ds) % t.n]!), straight = (m = car.loc.s): boolean => bend(m) < 0.003 && bend(m + 60) < 0.003, said = new Set<string>(), once = (id: Line): void => { if (said.has(id) || performance.now() < until) return; said.add(id); void gusSays(id).then(() => off(0.6)); };
    /** A straight with nothing to brake for in the next 300 m: a good place to begin again, and no braking board stands before the picture of the crash. */ const calm = (m: number): boolean => { const v = (x: number): number => r.line.v[Math.floor((x % L) / t.ds) % t.n]!; return straight(m) && v(m) > 50 && v(m + 300) >= v(m); };
    /** Whoever hits something or doesn't get away is put back on the road at once, in a whole car that answers straight away, and is told so. She only drives by herself when time is up, or after the third time for somebody who has put the controller down, so that they see the end as well. */
    const rescue = async (): Promise<void> => {
      const hurt = guard!.lost, own = !dev.bot && T <= 175 && (++helped < 3 || T - asked < 5); mode.driving = false; ffb.rest(); await fade(1, 0.25); if (reel.stop) return; guard!.mend(); s.fleet.repair(TILDA); const here = car.loc.s; let m = 0; while (m < 1400 && !calm(here + m)) m += 10; place(here + m, Math.min(LAPS, Math.max(1, mine.lap)), 45, 300); ahead = false; was = r.time; if (own) yours(); else if (!dev.bot) { sign(T > 175 ? "Tilda takes it from here" : "Tilda is driving. Steer or go, and it's yours again"); if (T > 175) ui().classList.add("op-watch"); } if (hurt) me.hud.shout("Back on track", "yellow", 2.2); await fade(0, 0.3);
    };
    while (!reel.stop) {
      await seconds(0.1); if (reel.still) continue; lead(); const gap = near();
      /* What he says has to be true. */ if (T > 13 && gap > 0 && gap < 70 && car.speed > 30) once("o_gus6"); if (mine.lap >= LAPS && car.speed > 20) once("o_gus7"); if (T > 25 && gap > 2 && gap < Math.min(24, car.speed * 0.45) && car.speed > 40 && straight()) once("o_gus8");
      if (gap < 2.5 && car.speed > FAST && T > (ahead ? 14 : 25) && (calm(car.loc.s) || T > 140)) break; if (T > 260 || mine.lap > LAPS || (mine.lap === LAPS && car.loc.s > 4230)) break;
      if (guard!.lost || (T > 175 && !r.ai[TILDA])) await rescue(); else if (r.ai[TILDA] && !dev.bot && T <= 175 && asks()) { yours(); me.hud.shout("Your turn", "go", 1.7); audio.three(0.16); }
    }
    if (!reel.stop) ready = car.speed > 60 && !guard!.lost;
    }

    // --- The tyre --------------------------------------------------------------------------------------
    async function crash(): Promise<void> {
    /** Somebody has had enough of all of it. Who only wants the next scene still needs a wreck for the helicopter and a picture for the paper. */ const quit = (): boolean => reel.stop === "all"; let wall = false; s.slowmo = dev.speed; sign("");
    if (!ready) { /* Skipped, or never quick enough: it goes on behind him on the next long straight. Nothing here looks as if it could be driven. */ await fade(1, 0.2); me.hud.show(false); s.guide = false; mode.driving = false; ahead = false; guard!.mend(); s.fleet.repair(TILDA); place(LONG, clamp(mine.lap, 1, LAPS), 3, 700); /* Flat out. By herself she would brake for him. */ r.ai[TILDA] = null; r.ctl[TILDA] = { ...noControls(), throttle: 1 }; car.v.x *= 1.05; car.v.z *= 1.05; void fade(0, 0.25); await reel.wait(0.6); }
    guard = null; mode.driving = false; s.guide = false; ffb.rest(); r.ai[TILDA] = null; for (let i = 2; i < FIELD.length; i++) { r.put(i, (car.loc.s - 1100 - i * 40 + 2 * L) % L, 0, 20); r.ai[i] = null; r.ctl[i] = { ...noControls(), brake: 1, hand: 1 }; } r.cfg.damage = 1; const v = r.cars[VALE]!, beside = Math.abs(near()) < 14, side: 1 | -1 = (beside ? car.loc.d >= v.loc.d : t.wallR[car.loc.i]! >= t.wallL[car.loc.i]!) ? 1 : -1, b = (burst = new Burst(r, TILDA, side)); s.hold = () => { b.step(); const k = car.loc.i % t.n; wall ||= car.loc.d > t.wallR[k]! - 3.05 || car.loc.d < 3.05 - t.wallL[k]!; }; pics.speed = car.speed * 3.6; pics.led = ahead || near() < -3; me.hud.show(false); audio.boom(0.5); void gusSays("o_gus9"); const s0 = car.loc.s;
    await reel.until(() => b.air >= 0.12 || b.t > 1.7); if (quit()) return; /* Her engine is dead before she lands. */ audio.dead.add(TILDA); /* From the fence, on the other side of the road. */ const P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, lens = new THREE.PerspectiveCamera(30, 1, 0.3, 9000), eye = new THREE.Vector3(), look = new THREE.Vector3(), stand = (m: number, up: number): void => { const j = (m + 2 * L) % L, k = Math.floor(j / t.ds) % t.n; pointAt(t, j, -side * Math.min((side > 0 ? t.wallL : t.wallR)[k]! - 1, t.hw[k]! + 5), P); eye.set(P.x, P.y + up, P.z); engine.post.cut(); look.copy(s.poses[TILDA]!.p); }; stand(s0 + 128, 1.9); let cuts = 0, shown = 0; face.show(false);
    s.film = { cam: lens, update: (dt) => { const p = s.poses[TILDA]!.p, m = (car.loc.s - s0 + 1.5 * L) % L - L / 2; shown += dt; if (cuts < 2 && m > [178, 9e9][cuts]!) { cuts++; stand(car.loc.s + 62, 1.3); } look.lerp(p, 1 - Math.exp(-dt * 11)); const far = eye.distanceTo(look), shake = Math.exp(-shown * 0.7) * 0.012; lens.position.copy(eye); lens.position.y += Math.sin(shown * 41) * shake; lens.fov = clamp((2 * Math.atan(5.4 / far) * 180) / Math.PI, 7, 52); lens.lookAt(look); } };
    if (!reel.stop) { s.slowmo = 0.3 * dev.speed; const n = reel.part; void reel.wait(0.9).then(() => (reel.over(n) ? undefined : photo("crash"))); await reel.wait(2.4); await tween(0.5, (k) => { s.slowmo = dev.speed * lerp(0.3, 0.8, k); }); await reel.until(() => b.still > 0.3, 5.2 / 0.8); if (quit()) return; }
    if (!pics.crash) { for (let i = 0; i < 400 && b.air < 0.35; i++) s.tick(true); s.slowmo = 0.3 * dev.speed; await photo("crash"); }
    // Nothing, for a while.
    engine.post.state.fade = 1; audio.muffle(true); if (!reel.stop) audio.faint(7); for (let i = 0; i < 4800 && b.still < 0.6; i++) s.tick(true); pics.wall = wall; await reel.wait(1.7); if (reel.stop) return; const g = line("o_gus10"); if (g) await reel.say("o_gus10", null, 1.1);
    }
  }

  /** The helicopter was in the air for the race. Now it films something else. */
  async function above(): Promise<void> {
    where = "air"; inset?.dispose(); inset = new Inset(voice, frame("voice")); const wreck = car.loc.s, help = new Crews(1, 1, true), at = new THREE.Vector3(), eye = new THREE.Vector3(), cam = new THREE.PerspectiveCamera(34, 1, 1, 9000), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }; await Promise.race([help.gather(), seconds(4)]); s.scene.add(help.root); s.also.push(help);
    FIELD.forEach((_, i) => { if (i === TILDA) return; const n = i === VALE ? -1.4 : i - 1; r.put(i, (wreck - 34 - n * 15 + 2 * L) % L, i % 2 ? 2.4 : -2.2, 0); r.ai[i] = null; r.ctl[i] = { ...noControls(), brake: 1, hand: 1 }; }); s.hold = true; for (let i = 0; i < 120; i++) s.tick(true); s.world.crowd.cheer.value = 0; /* Under a red flag everybody switches off. */ FIELD.forEach((_, i) => audio.dead.add(i)); audio.muffle(false); audio.chopper(true);
    /* From over the road. The advertising boards stand at the barrier, and from the other side one of them would hide what there is to see. */ pointAt(t, wreck, 0, P); const over = car.loc.d > t.wallR[car.loc.i % t.n]! || car.loc.d < -t.wallL[car.loc.i % t.n]! ? -1 : 1, dx = (P.x - car.p.x) * over, dz = (P.z - car.p.z) * over;
    let a = Math.hypot(dx, dz) > 3 ? Math.atan2(dz, dx) - 0.45 : 2.2, q = 0, smoke = 0; const S = s.fleet.shape.spec; s.film = { cam, update: (dt) => { q += dt; a += dt * 0.055; const p = s.poses[TILDA]!.p, high = lerp(46, 30, smooth(0, 16, q)), far = lerp(64, 40, smooth(0, 16, q)); at.copy(p); at.y += 0.6; eye.set(p.x + Math.cos(a) * far, p.y + high + Math.sin(q * 0.8) * 0.5, p.z + Math.sin(a) * far); cam.position.copy(eye); cam.fov = lerp(40, 27, smooth(1, 15, q)) * (win.h > win.w ? 1.5 : 1); cam.lookAt(at.x + Math.sin(q * 0.9) * 0.35, at.y, at.z + Math.cos(q * 0.7) * 0.35); cam.rotateZ(Math.sin(q * 0.5) * 0.02); smoke += dt * 9; while (smoke > 0) { smoke--; s.fx.plume(p.x, p.y, p.z); } const f = new THREE.Vector3(0, 0, -1).applyQuaternion(s.poses[TILDA]!.q), jobs: Job[] = [{ car: TILDA, look: ORANGE, p: new THREE.Vector3(p.x, car.loc.h, p.z), yaw: Math.atan2(-f.x, -f.z), done: 2, total: 9e3, gone: false, mine: true, step: null }]; help.update(jobs, S, engine.eye, dt, s.time); } };
    engine.post.cut(); const tv = el("div", { class: "op-tv", "aria-hidden": "true" }, el("div", { class: "op-live" }, el("b", {}, "PRL"), el("i", {}, "Live"), el("span", {}, "Spielberg")), el("div", { class: "op-flag" }, "Red flag. The race is stopped"), el("div", { class: "op-name" }, el("b", {}, "21"), el("span", {}, "Tilda Marlow"))); ui().append(tv); s.slowmo = dev.speed; await fade(0, 0.9); inset.show(true); voice.actor.worry = 0.9; await reel.wait(0.7); await reel.say("o_com3", voice.actor, 0.5); inset.show(false); await reel.wait(1.6); if (!reel.stop) await photo("field"); inset.show(true); await reel.say("o_com4", voice.actor, 0.8); inset.show(false); await reel.wait(1); if (reel.stop === "scene" && !pics.field) await photo("field"); if (!reel.stop) await Promise.all([fade(1, 1.6), tween(1.5, () => undefined)]);
  }
  /** With fingers on the glass there are three ways to steer. Time stands still until one of them is chosen. */
  async function ways(): Promise<void> {
    const S = save.settings; let done = false; const card = (v: typeof S.touch, name: string, how: string): HTMLElement => { const { b } = way(v, name, v, () => void touchSteer(v, () => { done = true; }), how); if (v === S.touch) b.dataset.first = ""; return b; };
    const l = panel("op-ways", el("h1", {}, "How do you want to steer?"), holds(card("slide", "A sliding thumb", `Your ${S.lefty ? "right" : "left"} thumb, anywhere on that side`), card("tilt", "Turning the phone", "Like a steering wheel"), card("arrows", "Two arrows", "Left or right, with the same thumb")), el("p", { class: "dim" }, "You can change this at any time under Settings, Controls.")); await reel.until(() => done); l.close();
  }
  /** What to press for one thing. */
  function card(k: "steer" | "gas" | "brake", name: string): { root: HTMLElement } { const keys = keyBox(), root = el("div", { class: `op-card ${k}` }, el("b", {}, name), keys); const d = keysOf(bestDevice())[k]; keys.append(el("span", { class: k }, ...d.map((x) => el("kbd", {}, x)))); return { root }; }
}
const ORANGE: Look = { a: "#d9551a", b: "#f0efe9", c: "#fcf551", pattern: 0, num: 0, helmet: "#f0efe9", helmet2: "#d9551a", finish: 0, plain: true };
/** The window somebody talks in, with their name below. */
function frame(who: "gus" | "voice"): HTMLElement { const f = el("div", { class: `op-inset ${who}`, "aria-hidden": "true" }), n = el("span"); text(n, who === "gus" ? "Gus" : "Live from the booth"); f.append(n); /* The standings beside him are as large as the driver wants them. */ f.style.setProperty("--hud", String(save.settings.textSize)); ui().append(f); return f; }
