/** Birch Lane: the first hour in a kart, months before the league. It teaches everything the game asks of a driver, and says why this one starts so late. */
import * as THREE from "three";
import { newAi } from "../../sim/ai.ts";
import { getTrack } from "../../sim/catalog.ts";
import { KART_TRACK, skillFor } from "../../sim/kart.ts";
import { clamp } from "../../sim/math.ts";
import type { Entrant } from "../../sim/race.ts";
import { aids, BOX, GATES, LAPS, LESSONS, Pupil, teach, type Task, type Word } from "../../sim/school.ts";
import { DT } from "../../sim/vehicle.ts";
import { audio, line, type Line } from "../audio/audio.ts";
import { touchy } from "../device.ts";
import { engine } from "../engine.ts";
import { loadCar } from "../gfx/carfile.ts";
import { Course } from "../gfx/course.ts";
import { loadInside } from "../gfx/inside.ts";
import { type Person, preloadDrivers } from "../gfx/people.ts";
import { speech } from "../gfx/speech.ts";
import { along, facing, rental, Walk, Yard } from "../gfx/yard.ts";
import { playerLook } from "../gfx/showroom.ts";
import { driver, whoAreYou } from "./driver.ts";
import { Hands } from "../hands.ts";
import { activePad, bestDevice, ffb, isWheel, labelFor, lastDevice, mode, onNav, pads, rigReady, type Device } from "../input.ts";
import { padName } from "../pads.ts";
import { openSession, type Session } from "../session.ts";
import { seats } from "./seat.ts";
import { persist, save } from "../store.ts";
import { clear, el, ordinal, signed, text, time } from "../ui/dom.ts";
import { ask, backButton, button, layer, type Layer } from "../ui/kit.ts";
import { onPadLost } from "../ui/pad.ts";
import { feel, sketch } from "../ui/sketch.ts";
import { clearLens, cover, dev, fetched, leaveRooms, nameOf, narrate, seconds, showroom, tween } from "./app.ts";
import { Radio, run } from "./play.ts";
import { confirm, settings, touchSteer, wheelGuide } from "./settings.ts";

/** Lap times on the board in the hut, seconds. */
export const BOARD: [string, number][] = [["Arno", 38.4], ["Pia, 9", 40.7], ["Mika", 46.5]];
interface Plan { title: string; say: Line; text: string; ok: Line; /** What it is called, and what to remember. */ got: string; no?: Partial<Record<Word, Line>>; part?: Line; feel?: boolean }
const PLAN: Record<Task, Plan> = {
  go: { title: "Off you go", say: "k_go", text: "The green pedal is on the right. Hold it down until the bar is full.", ok: "k_go_ok", got: "That's the gas. The kart has one gear, so there is nothing to change." },
  stop: { title: "Stopping", say: "k_stop", text: "Get up some speed. At the single cone, brake in a straight line, and come to a stop in the white box.", ok: "k_stop_ok", got: "Brake first, in a straight line. Everything else comes after.", no: { far: "k_stop_far" } },
  steer: { title: "Steering", say: "k_steer", text: "The blue signs say which side to pass. Go easy on the gas, then follow the road round the bend.", ok: "k_steer_ok", got: "Look where you want to be next, not at what is in front of you.", no: { cone: "k_steer_cone", missed: "k_steer_missed" } },
  under: { title: "Too fast, on purpose", say: "k_under", text: "Keep your foot down. At the cone, turn right as far as it goes, and see what the kart makes of it.", ok: "k_under_ok", got: "Understeer: the front tyres have given up. More steering won't help. Less speed will.", no: { tidy: "k_under_not" }, feel: true },
  calm: { title: "The same bend, done right", say: "k_calm", text: "Brake at the first cone. Turn at the second. Then wait for the kart, and stay on the road.", ok: "k_calm_ok", got: "Slow in, fast out. It feels wrong and it is quicker.", no: { wide: "k_calm_again" }, feel: true },
  limits: { title: "Where the track ends", say: "k_limits", text: "Put two wheels on the grass, then all four, then come back. The picture shows which of them still count.", ok: "k_limits_ok", got: "Two wheels on the road are enough. With all four outside, the lap is deleted. In a race, time you gain out there costs you more than it was worth.", feel: true },
  slide: { title: "When the back comes round", say: "k_slide", text: "There is water on the bend. Drive in with your foot down. When the back swings out, let go of the gas and steer where you want to go.", ok: "k_slide_ok", got: "Oversteer: the rear tyres have given up. Off the gas, look where you want to go, and your hands will follow.", no: { spun: "k_slide_spun", dry: "k_slide_dry" }, feel: true },
  line: { title: "The line", say: "k_line", text: "Start wide, touch the inside, run out wide. Drive through the three rings.", ok: "k_line_ok", got: "Out, in, out. That makes every bend as wide as it can be, and a wide bend is a fast one.", no: { missed: "k_line_missed" } },
  laps: { title: "Three laps", say: "k_laps", text: `The track is yours, and the clock is running. Mika did ${time(46.5, 1)} this morning.`, ok: "k_laps_ok", got: "" },
};
const MARKS: Partial<Record<Task, Line[]>> = { limits: ["k_two", "k_four"] };

/** What to press, in the words of the thing in your hands. */
export function keysOf(d: Device): Record<"gas" | "brake" | "steer", string[]> {
  if (d === "wheel") return { gas: ["Right pedal"], brake: ["Left pedal"], steer: ["The wheel"] };
  if (d === "touch") { const S = save.settings, far = S.lefty ? "left" : "right"; return { gas: [S.autoGas ? "It goes by itself" : `Big pedal, ${far} thumb`], brake: ["Small pedal beside it"], steer: [S.touch === "tilt" ? "Turn the phone" : S.touch === "arrows" ? "The two arrows" : `Slide your ${S.lefty ? "right" : "left"} thumb`] }; }
  const l = labelFor("steerL", d), r = labelFor("steerR", d); return { gas: [labelFor("throttle", d)], brake: [labelFor("brake", d)], steer: l === r ? [l] : [l, r] };
}
const NEED: Record<Task, ("gas" | "brake" | "steer")[]> = { go: ["gas"], stop: ["gas", "brake"], steer: ["steer", "gas"], under: ["gas", "steer"], calm: ["brake", "steer"], limits: ["steer", "gas"], slide: ["gas", "steer"], line: ["steer", "brake"], laps: ["steer", "gas", "brake"] };
const SAY = { gas: "Go", brake: "Stop", steer: "Steer" } as const;
const keyRow = (id: Task, d: Device): HTMLElement[] => NEED[id].map((k) => el("span", { class: k }, ...keysOf(d)[k].map((x) => el("kbd", {}, x)), SAY[k]));

type Way = "next" | "out" | "leave";
/** How the first hour ended: driven to the end, or not wanted. `join`: whoever drove it to the end would like an account online, a new one or the one they have. */
export async function school(again = false): Promise<{ way: "done" | "skipped"; join: "new" | "in" | "" }> {
  let join: "new" | "in" | "" = ""; const way = await lessons(again); if (way === "race") await sunday(false); else if (way === "done" && !again) { /* Months pass, and there is time to choose. */ showroom(); void clearLens(1); await driver(true, "helmet", "kart", "What do you want to look like?"); join = await sunday(); } const c = save.career; if (!c.seen.includes("school")) c.seen.push("school"); persist(true); return { way: way === "skipped" ? way : "done", join };
}

async function lessons(again: boolean): Promise<"done" | "skipped" | "race"> {
  const t = getTrack(KART_TRACK); audio.score("off"); const queue: Word[] = [], times: number[] = []; let wake = (): void => {}, at = 0, pupil!: Pupil, over = false, quit: Way | null = null, menu: Layer | null = null, demo = false, robot: Hands | null = null, strip: Strip | null = null, driving = false, live = false; const send = (w: Word | null): void => { if (w) queue.push(w); wake(); };
  const session = await cover("Birch Lane Karting", async () => {
    await fetched(() => Promise.all([loadCar("kart"), loadInside("kart"), preloadDrivers()])); leaveRooms();
    return openSession({ track: t, cfg: { car: "kart", laps: 99, seed: 7, mode: "practice", damage: 0, wet: false, rolling: false, steward: true, gentle: true }, entrants: [{ id: "me", name: save.driver.name || "You", num: 7, look: 0 }], looks: [rental(7)], players: [{ car: 0, device: bestDevice() }], real: true, banner: "HAPPY BIRTHDAY MIKA", onPause: () => pause(),
      onStep: (s) => { if (!driving || pupil.lesson.id === "laps") return; send(pupil.step(s.car(0), DT)); },
      onEvent: (e) => { if (!driving || demo || pupil.lesson.id !== "laps" || e.type !== "lap" || e.car !== 0) return; times.push(e.valid ? e.time : Infinity); send(times.length >= LAPS ? "done" : "part"); },
      onFrame: (s, dt) => { if (!live) return; yard.step(dt, s.poses[0]!.p); if (!s.paused) course.step(dt, s.race.cars); strip?.update(dt, s, pupil); } });
  });
  const s = session, me = s.me, q = engine.q, yard = new Yard(t, s.world.sun.position.clone().sub(s.world.sun.target.position), q.shadows > 0, engine.lod), course = new Course(t, q.shadows > 0), radio = new Radio(s); s.scene.add(yard.root, course.root); live = true; pupil = new Pupil(t, s.race.line); course.onHit = () => audio.tock();
  s.hold = true; me.hud.show(false); s.race.put(0, 2, 0, 0); me.rig.snap(); s.world.lights(-2); Object.assign(engine.post.state, { fade: 1, flash: 0, splash: 0 }); engine.frame = (dt) => s.frame(dt); s.slowmo = dev.speed; void clearLens(1.8);
  const off = onNav((n) => { if (n === "menu" && mode.driving) pause(); }), seen = engine.away(() => pause()), lost = onPadLost(() => pause());
  function pause(): void {
    if (over || menu || !driving) return; s.paused = true; mode.driving = false; audio.muffle(true); audio.hush(); ffb.rest(); const back = (w: Way | null) => { menu?.close(); menu = null; s.tuned(false); s.paused = false; audio.muffle(false); if (w) { quit = w; wake(); } else mode.driving = true; };
    menu = layer("pause", el("h2", {}, "Paused"), el("p", { class: "dim" }, PLAN[pupil.lesson.id].title), el("nav", { class: "list" }, button("Drive on", () => back(null), { class: "item", first: true }), button("From the start of this lesson", () => { back(null); put(true); }, { class: "item" }), button("Skip this lesson", () => back("next"), { class: "item" }), button("Settings", () => void settings(), { class: "item" }), button("Leave the kart track", async () => { if (await confirm("Leave Birch Lane?", "Leave", "Stay", again ? "You can come back any time." : "The story goes on in your room. You find the kart track under Play, Career.")) back("leave"); }, { class: "item" })), seats(s)); menu.back = () => back(null);
  }
  /** The kart where the lesson begins, and the road the way the lesson needs it. */
  function put(fresh: boolean, still = false): void {
    const L = LESSONS[at]!; pupil.begin(at, !fresh); s.car(0).spec = s.race.spec; s.race.put(0, L.s, L.d, still ? 0 : L.v); Object.assign(s.race.assists[0]!, aids(L)); s.world.puddle(...(L.puddle ?? [-99, -98])); me.slot.raw = !!L.raw; me.slot.reset(); me.rig.snap(); engine.post.cut(); for (let i = 0; i < 4; i++) s.poses[0]!.spin[i] = 0;
    if (fresh) { course.set(L.id === "line" ? [{ s: GATES[0], d: -4.6, side: 0 }, { s: GATES[1], d: 5.1, side: 0 }, { s: GATES[2], d: -4.7, side: 0 }] : L.cones, L.id === "stop" ? { box: BOX } : L.id === "line" ? { rings: GATES.map((g, i) => [g, pupil.gate(i)] as [number, number]) } : {}); yard.stand(yard.arno, ...(L.s < 200 || L.s > 600 ? ([9, t.hw[0]! + 6.1] as const) : ([L.s + 9, t.hw[0]! + 6.1] as const))); }
    else if (L.cones.length) course.set(L.cones, L.id === "stop" ? { box: BOX } : {}); if (L.id === "line") GATES.forEach((_, i) => course.ring(i, 0));
  }
  const next = async (): Promise<Word | null> => { while (!queue.length && !quit && !over) await new Promise<void>((r) => { wake = r; }); return queue.shift() ?? null; };
  /** Drives one lesson: the player, or Arno if `show`. */
  async function drive(show: boolean): Promise<Way> {
    const L = LESSONS[at]!, p = PLAN[L.id], start = me.rig.mode; quit = null; queue.length = 0; times.length = 0; demo = show; robot = show || dev.bot ? new Hands() : null; put(true); me.hud.show(true); me.hud.root.classList.toggle("lesson", L.id !== "laps"); s.guide = L.id === "line" || L.id === "laps"; strip = new Strip(L.id, p, show, () => { quit = "next"; wake(); }); if (robot) { const h = robot; s.hold = (x) => { const c = x.car(0), u = x.race.ctl[0]!; teach(pupil, c, u); u.steer = h.move(c, "stick", u.steer, u.throttle, u.brake, L.raw ? -1 : 0.8, DT); u.hand = 0; }; } else s.hold = false; driving = true; mode.driving = true;
    if (L.id === "laps") board(0); let good = false; if (show) audio.speak(p.say).catch(() => undefined);
    for (;;) {
      const w = await next(); if (quit || over || !w) break; if (show) { if (w !== "part") { await wait(1.6); break; } continue; }
      if (w === "part") { if (L.id === "laps") { board(times.length); continue; } const k = MARKS[L.id]?.[pupil.stage - 1]; if (k) radio.say(k, 8, 0); if (L.id === "under" || L.id === "slide") me.hud.shout(L.id === "under" ? "Understeer" : "Oversteer", "yellow", 1.5); continue; }
      if (w === "done") { good = true; break; }
      const no = p.no?.[w]; strip.miss(); if (no) radio.say(no, 9, 0); await wait(1.5); if (quit) break; await dip(() => { put(false); strip?.again(); });
    }
    if (good && !quit) { if (L.id === "laps") board(times.length); else { strip.done(p.got); me.hud.shout("Got it", "best", 1.5); } audio.three(0.16); radio.say(L.id === "laps" ? (Math.min(...times) < BOARD[2]![1] ? "k_laps_ok" : "k_laps_slow") : p.ok, 9, 0); await wait(1.2); const read = 1.2 + p.got.length * 0.035, t0 = performance.now(); while (!quit && (radio.left > 0 || s.paused || (performance.now() - t0) * dev.speed < read * 1000)) await seconds(0.05); }
    driving = false; mode.driving = false; ffb.rest(); s.hold = true; strip.root.remove(); strip = null; robot = null; me.hud.show(false); if (me.rig.mode !== start) save.settings.camera = me.rig.mode; me.slot.raw = false; return quit ?? "next";
  }
  const wait = async (sec: number): Promise<void> => { for (let i = 0; i < sec / 0.05 && !quit; ) { await seconds(0.05); if (!s.paused) i++; } };
  async function dip(f: () => void): Promise<void> { await tween(0.16, (k) => { engine.post.state.fade = k; }); f(); await tween(0.26, (k) => { engine.post.state.fade = 1 - k; }); }
  /** The board of times, with yours on it as soon as there is one. */
  function board(n: number): void { const best = Math.min(Infinity, ...times.slice(0, n)), rows: [string, number, boolean][] = [...BOARD.map(([a, b]) => [a, b, false] as [string, number, boolean]), ["You", best, true]]; rows.sort((a, b) => a[1] - b[1]); clear(me.hud.extra); me.hud.extra.append(el("ol", { class: "k-board" }, ...rows.map(([a, b, mine]) => el("li", { class: mine ? "me" : "" }, el("span", {}, a), el("b", {}, b < Infinity ? time(b, 1) : "–"))))); }

  // --- The hour itself ---------------------------------------------------------------------------------
  const spot = new THREE.Vector3(s.car(0).p.x, t.py[0]!, s.car(0).p.z), face = along(t); s.film = new Walk({ at: spot, r: 4.3, h: 1.35, from: face + Math.PI - 0.75, turn: 0.035, look: 0.55, side: 1 }); yard.stand(yard.arno, 1.2, -1.55, [2.2, 0]); yard.stand(yard.mika, 3.9, -3.6, [2, 0]);
  let done = false;
  try {
    if (!again) await narrate({ who: "you", text: "June. Mika's birthday. Eight minutes in a kart each, and you have never sat in one.", sec: 4 }); if (!again) await hello();
    const what = await choose(again); if (what === "skip") return "skipped"; if (what === "race") return "race"; if (typeof what === "number") at = what; else at = dev.lesson; await dip(() => { s.film = null; yard.eye = null; yard.stand(yard.mika, 11.4, t.hw[0]! + 6.3); });
    for (;; at++) {
      if (at >= LESSONS.length) break; put(true, true); let w: Way = "next"; for (;;) { const a = await card(at, again); if (a === "show") { w = await drive(true); if (w === "leave") break; put(true, true); continue; } w = a === "go" ? await drive(false) : a === "leave" ? "leave" : "next"; break; } if (w === "leave") return "skipped"; if (again) { const n = await pickLesson(); if (n === null) return "done"; if (n === "race") return "race"; at = n - 1; }
    }
    done = true; if (!again) await goodbye(); return "done";
  } finally { over = true; void done; off(); lost(); seen(); mode.driving = false; audio.muffle(false); audio.hush(); const st = s.race.st[0]!; if (st.best < Infinity) save.stats.kart = save.stats.kart ? Math.min(save.stats.kart, st.best) : st.best; await tween(0.4, (k) => { engine.post.state.fade = k; }); engine.frame = null; yard.dispose(); course.dispose(); s.dispose(); }

  /** Somebody new stands in front of the hut, and the man with the clipboard wants to know who it is. */
  async function hello(): Promise<void> {
    /* You are not sitting in it yet. */ await dip(() => { s.race.put(0, 90, 0, 0); yard.stand(yard.arno, 1.2, -1.55, [4.2, -3.4]); look(facing(yard.arno, 0, 1.5)); }); yard.arno.mood = 0.6; await narrate("k_name", "", yard.arno); look(facing(yard.arno, 1.1, 1.9)); await whoAreYou(el("p", { class: "k-who" }, el("b", {}, "Arno"), line("k_name").text));
    look(facing(yard.arno, 0, 1.5)); await narrate("k_name2", "", yard.arno); yard.arno.mood = 0.25; look(facing(yard.arno, 1.1, 1.9));
  }
  /** From here on you stand where the camera is, and whoever talks to you looks at you. */
  function look(w: Walk): void { s.film = w; yard.eye = w.cam.position; engine.post.cut(); }
  /** Helmets off. */
  async function goodbye(): Promise<void> {
    await dip(() => { course.clear(); s.world.puddle(-99, -98); s.hold = true; s.race.put(0, 7, -2.2, 0); yard.stand(yard.arno, 6.9, -4.1, [7, -2]); yard.stand(yard.mika, 4.7, -3.5, [7, -2]); s.film = new Walk({ at: new THREE.Vector3(s.car(0).p.x, t.py[0]!, s.car(0).p.z), r: 4.6, h: 1.4, from: face + Math.PI - 0.5, turn: 0.03, look: 0.95, side: 0 }); }); const best = Math.min(...times);
    await narrate({ who: "you", text: best < BOARD[2]![1] ? "You beat Mika by a good second. Your hands won't stop shaking, and you can't stop grinning." : "Your hands won't stop shaking, and you can't stop grinning. You are already thinking about the hairpin.", sec: 4.2 }); await narrate("i_kart", "", yard.mika); await dip(() => look(facing(yard.arno, 0, 1.6))); await narrate("k_back", "", yard.arno); await narrate("k_paint", "", yard.arno);
  }
  /** Nothing moves until you have said what you hold on to. */
  function choose(list: boolean): Promise<"go" | "skip" | "race" | number> {
    return ask<"go" | "skip" | "race" | number>((fin) => {
      const row = el("div", { class: "k-hold" }), note = el("p", { class: "dim" }); let timer = 0; const end = (v: "go" | "skip" | "race" | number) => { clearInterval(timer); removeEventListener("keydown", key); fin(v); }, go = async () => { if (!list) { end("go"); return; } const n = await pickLesson(); if (n !== null) end(n); };
      const cardOf = (id: string, name: string, icon: string, f: () => void) => { const small = el("small"), b = el("button", { type: "button", class: "k-way", "data-id": id, onclick: f }, art(icon), el("b", {}, name), small); row.append(b); return { b, small }; };
      const finger = touchy ? cardOf("touch", "Fingers", "touch", () => { clear(row); for (const [v, n, i] of [["slide", "A sliding thumb", "slide"], ["tilt", "Turning the phone", "tilt"], ["arrows", "Two arrows", "arrows"]] as const) cardOf(v, n, i, () => void touchSteer(v, () => void go())); text(head, "How do you want to steer?"); text(note, "You can change this under Settings, Controls."); (row.firstElementChild as HTMLElement).focus(); }) : null;
      const keys = cardOf("keys", "Keyboard", "keys", () => void go()), pad = cardOf("pad", "Controller", "pad", () => { if (activePad()) void go(); else text(note, "Plug it in or pair it, then press any button on it."); }), rig = cardOf("wheel", "Wheel and pedals", "wheel", async () => { if (rigReady() || (await wheelGuide())) void go(); });
      const d = (["steerL", "steerR"] as const).map((a) => labelFor(a, "keys")); text(keys.small, `${labelFor("throttle", "keys")} ${d[0]} ${labelFor("brake", "keys")} ${d[1]}, or the arrow keys`); if (finger) text(finger.small, "On the screen");
      const key = (e: KeyboardEvent) => { if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) void go(); }; addEventListener("keydown", key); const tell = () => { const g = activePad(), w = pads().some((x) => isWheel(x)); pad.b.classList.toggle("there", !!g); text(pad.small, g ? padName(g.id) : "Press a button on it"); rig.b.classList.toggle("there", w || rigReady()); text(rig.small, rigReady() ? "Ready" : w ? "Found. It needs a minute" : "Set up in a minute"); if (g && lastDevice === "pad" && document.activeElement === keys.b) pad.b.focus(); }; tell(); timer = window.setInterval(tell, 200);
      const head = el("h1", {}, "What are you holding on to?"), l = layer("k-choose", el("div", { class: "k-panel" }, el("p", { class: "k-who" }, el("b", {}, "Arno"), line("k_hello").text), head, row, note, el("nav", { class: "row-nav" }, list ? button("Back to the menu", () => end("skip"), { class: "btn quiet back" }) : button("I know how to drive. Skip the karting", async () => { if (await confirm("Skip the kart track?", "Skip it", "Stay", "It takes about eight minutes and explains braking, track limits and what to do when the car slides. You find it later under Play, Career.")) end("skip"); }, { class: "btn quiet" }))));
      (touchy ? finger! : keys).b.dataset.first = ""; if (list) l.back = () => end("skip"); l.nav = (n) => { if (n === "ok" && lastDevice === "pad" && document.activeElement?.classList.contains("k-way")) { void go(); return true; } return false; }; void audio.speak("k_hello").then((sec) => { if (l.root.isConnected) yard.arno.says(speech(line("k_hello").text, sec)); }); return l;
    });
  }
  function pickLesson(): Promise<number | "race" | null> { return ask<number | "race" | null>((fin) => { const l = layer("sheet left k-list", el("header", {}, el("h1", {}, "Karting"), el("p", { class: "dim" }, save.stats.kart ? `Your best lap: ${time(save.stats.kart)}` : "Any lesson, in any order"), backButton(() => fin(null))), el("nav", { class: "list" }, ...LESSONS.map((L, i) => button(PLAN[L.id].title, () => fin(i), { class: "item", first: i === LESSONS.length - 1, note: L.id === "laps" ? "Against the board in the hut" : "" })), button("Sunday race", () => fin("race"), { class: "item", note: "Four laps, six karts" }))); l.back = () => fin(null); return l; }); }
  /** What comes next, with a picture that moves. */
  function card(i: number, one: boolean): Promise<"go" | "show" | "next" | "leave"> {
    const L = LESSONS[i]!, p = PLAN[L.id], c = el("canvas", { width: 800, height: 800, "aria-hidden": "true" }), x = c.getContext("2d")!; x.scale(2, 2); let T = 0; const step = (dt: number) => { T += dt * dev.speed; sketch(x, L.id, T, { xs: t.px, zs: t.pz }); }; step(0.001); engine.each.add(step); const keys = el("div", { class: "k-keys" }); let had = ""; const label = () => { const d = bestDevice(); if (d === had) return; had = d; clear(keys); keys.append(...keyRow(L.id, d)); }; label(); const poll = window.setInterval(label, 300);
    if (radio.left <= 0) void audio.speak(p.say); const dots = el("ol", { class: "k-dots", "aria-hidden": "true" }, ...LESSONS.map((_, k) => el("li", { class: k < i ? "done" : k === i ? "now" : "" })));
    return ask<"go" | "show" | "next" | "leave">((fin) => { const l = layer("k-card", el("div", { class: "k-sheet" }, c, el("div", { class: "k-words" }, one ? null : el("p", { class: "k-no" }, `Lesson ${i + 1} of ${LESSONS.length}`, dots), el("h1", {}, p.title), el("p", { class: "k-who" }, el("b", {}, "Arno"), line(p.say).text), el("p", {}, p.text), keys, el("nav", { class: "row-nav" }, button(i ? "Drive" : "Start the engine", () => fin("go"), { class: "btn main", first: true }), L.id === "laps" ? null : button("Show me", () => fin("show"), { class: "btn" }), one ? null : button("Skip this one", () => fin("next"), { class: "btn quiet" }))))); return l; }).then((v) => { engine.each.delete(step); clearInterval(poll); audio.hush(); return v; });
  }
}

/** The strip along the top while you drive: what to do, with which keys, how far you are. And the kart from above, with its tyres. */
class Strip {
  readonly root: HTMLElement; private bar = el("i"); private body: HTMLElement; private words = el("span"); private c: HTMLCanvasElement | null = null; private idle = 0; private id: Task; private tries = el("em"); private look: { el: HTMLElement; a: "look" | "camera" | "rescue" }[] = []; private finished = false;
  constructor(id: Task, p: Plan, show: boolean, stop: () => void) {
    this.id = id; const d = bestDevice(); this.body = el("div", { class: "k-strip" }, el("div", { class: "k-top" }, el("b", {}, show ? "Arno shows you" : p.title), this.tries), this.words, el("div", { class: "k-bar" }, this.bar)); text(this.words, id === "laps" ? `Cross the line to start the clock.${d === "touch" ? " On the way, try the buttons called Behind and Camera." : ""}` : p.text); this.root = el("div", { class: "k-hud" }, this.body);
    if (!show) this.body.append(el("div", { class: "k-keys" }, ...keyRow(id, d))); else this.body.append(button("I'll try it myself", stop, { class: "btn" })); if (p.feel) { this.c = el("canvas", { width: 360, height: 440, class: "k-feel", "aria-label": "Your kart from above. Green tyres grip, red ones slide." }); this.root.append(this.c); }
    if (id === "laps") { this.bar.parentElement!.hidden = true; if (d !== "touch") { const list = el("ul", { class: "k-try" }, el("li", { class: "head" }, "Try these on the way")); for (const [a, n] of [["look", "Look back"], ["camera", "Change the camera"], ["rescue", "Back on the track, when you are stuck"]] as const) { const li = el("li", {}, el("kbd", {}, labelFor(a, d)), n); list.append(li); this.look.push({ el: li, a }); } this.root.append(list); } } document.getElementById("ui")!.append(this.root);
    if (show) { const n = onNav((q) => { if (!this.root.isConnected) { n(); return; } if (q === "ok") { n(); stop(); } }), k = (e: KeyboardEvent) => { if (!this.root.isConnected) { removeEventListener("keydown", k); return; } if (e.code === "Enter") { removeEventListener("keydown", k); stop(); } }; addEventListener("keydown", k); }
  }
  miss(): void { this.body.classList.add("miss"); }
  again(): void { this.body.classList.remove("miss"); text(this.tries, "Once more"); this.idle = 0; }
  done(got: string): void { this.finished = true; this.body.classList.remove("miss"); this.body.classList.add("good"); text(this.tries, ""); text(this.words, got); this.bar.style.transform = "scaleX(1)"; }
  update(dt: number, s: Session, p: Pupil): void {
    const c = s.car(0), slot = s.me.slot; for (const k of this.look) if (slot.pressed(k.a)) k.el.classList.add("on"); if (this.finished) return; this.bar.style.transform = `scaleX(${clamp(p.part, 0, 1).toFixed(3)})`; this.idle = c.speed < 0.6 && c.throttle < 0.1 ? this.idle + dt : 0; this.body.classList.toggle("nudge", this.idle > 4 && this.id !== "laps");
    if (this.id === "limits") text(this.words, ["Put two wheels on the grass.", "Good. Now all four.", "And back onto the road."][Math.min(2, p.stage)]!); if (this.id === "stop" && c.speed < 1.2 && p.part > 0.4 && p.part < 0.99 && !p.over) text(this.words, "A bit further. Roll up to the box.");
    if (this.c) { const x = this.c.getContext("2d")!, hw = s.race.track.hw[c.loc.i]!, side = c.loc.d >= 0 ? 1 : -1; x.save(); x.scale(2, 2); feel(x, 180, 220, { steer: c.steer * c.spec.steerMax, front: p.front, rear: p.rear, slide: p.slide, speed: c.speed, off: c.surf.map((q) => q === 2 || q === 3), edge: this.id === "limits" ? side * (hw - Math.abs(c.loc.d)) : null }); x.restore(); }
  }
}
/** Line drawings for the things people hold. */
function art(k: string): SVGSVGElement {
  const D: Record<string, string> = { keys: "M6 26h52v26H6Z M12 32h6v6h-6Z M22 32h6v6h-6Z M32 32h6v6h-6Z M42 32h10v6H42Z M16 43h32", pad: "M20 20c6-3 18-3 24 0 9 1 14 16 14 24 0 6-7 7-11 2l-4-6H21l-4 6c-4 5-11 4-11-2 0-8 5-23 14-24Z M18 27v8 M14 31h8 M43 28h.1 M48 32h.1 M43 36h.1 M38 32h.1", wheel: "M32 8a24 24 0 1 0 .1 0Z M32 26a6 6 0 1 0 .1 0Z M8 32h18 M38 32h18 M32 38v18", touch: "M20 6h24v52H20Z M29 52h6 M27 34c0-6 5-6 5 0v8", slide: "M10 40h44 M16 34l-6 6 6 6 M48 34l6 6-6 6 M32 30a5 5 0 1 0 .1 0Z", tilt: "M14 22l34-8 6 26-34 8Z M8 52c6 4 12 5 18 4", arrows: "M8 20h20v24H8Z M36 20h20v24H36Z M21 26l-6 6 6 6 M43 26l6 6-6 6" };
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 64 64"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", D[k]!); s.append(p); return s as SVGSVGElement;
}

// --- The last Sunday ------------------------------------------------------------------------------------
/** Months later: six karts, four laps, and a question nobody wants to be asked. */
export async function sunday(tale = true): Promise<"new" | "in" | ""> {
  const mineLook = playerLook("kart"); let join: "new" | "in" | "" = "";
  const t = getTrack(KART_TRACK), mine = clamp(save.stats.kart || 45, 38, 62), F: Entrant[] = ([["Mika", 4, 1.045], ["Tess", 18, 1.02], ["Mr Lindqvist", 71, 1.0], ["Jonas", 11, 0.98], ["Pia", 9, 0.955]] as const).map(([name, num, k], i) => ({ id: `kart${i}`, name, num, look: i, ai: { skill: skillFor(mine * k), nerve: 0.25, steady: 0.75 } })), me: Entrant = { id: "me", name: save.driver.name || "You", num: save.driver.num, look: 0 }, looks = [rental(4), rental(18, "#7a2f86"), rental(71, "#33402f"), rental(11, "#b8231a"), rental(9, "#e0b414", "#22252c")]; const AGE: Record<string, number> = { Tess: 12, "Mr Lindqvist": 71, Jonas: 11, Pia: 9 }, aged = (n: string, by: string) => (AGE[n] ? `${n}${by}${AGE[n]}` : n); let yard: Yard | null = null;
  if (tale) await cover("", async () => { await new Promise((r) => setTimeout(r, 200)); });
  for (;;) {
    const R = await run({ track: KART_TRACK, car: "kart", mode: "race", laps: dev.bot ? 2 : 4, entrants: [...F.slice(0, 3), me, ...F.slice(3)], players: [{ car: 3, device: bestDevice(), look: mineLook }], looks: [...looks.slice(0, 3), mineLook, ...looks.slice(3)], time: "dawn", damage: 0, intro: ["k_race"], loading: tale ? "September. The last Sunday of the season" : "Birch Lane Karting. The Sunday race", restart: true, arrive: 0, leave: "The others drive on without you.", quiet: true, real: ["Birch Lane Karting", "Four laps"], banner: "LAST SUNDAY. THANK YOU ALL",
      dress: (s) => { yard = new Yard(t, s.world.sun.position.clone().sub(s.world.sun.target.position), engine.q.shadows > 0, engine.lod); s.scene.add(yard.root); yard.mika.group.visible = false; yard.stand(yard.mika, 600, 60); const y = yard; return { step: (dt, p) => { y.step(dt, p); /* She is out there, in the kart in front of you. */ y.mika.group.visible = !!y.eye; }, dispose: () => y.dispose() }; } });
    const s = R.session; if (R.how === "restart") { engine.frame = null; s.dispose(); continue; } for (const p of s.players) p.hud.show(false);
    if (R.how === "done") { const pos = s.race.st[3]!.pos, first = s.race.order[0]!, base = s.race.st[first]!; await ask<void>((fin) => layer("results k-result", el("header", {}, el("h1", {}, pos === 1 ? "You won" : `${ordinal(pos)} of six`), el("p", { class: "dim" }, pos === 1 ? "Against three children, a pensioner and Mika." : pos <= 3 ? `Beaten by ${aged(s.race.entrants[first]!.name, ", aged ")}.` : `${aged(s.race.entrants[first]!.name, ", aged ")}${AGE[s.race.entrants[first]!.name] ? "," : ""} won it.`)), el("table", { class: "table" }, el("tbody", {}, ...s.race.order.map((c, i) => el("tr", { class: c === 3 ? "me" : "" }, el("td", {}, String(i + 1)), el("td", {}, aged(s.race.entrants[c]!.name, ", ")), el("td", { class: "num" }, i ? (s.race.st[c]!.finished ? signed(s.race.st[c]!.finished - base.finished, 1) : "still driving") : time(base.finished - s.race.startAt, 1)), el("td", { class: "num" }, s.race.st[c]!.best < Infinity ? time(s.race.st[c]!.best, 1) : ""))))), el("nav", { class: "row-nav" }, button(tale ? "Take the helmet off" : "Back", () => fin(), { class: "btn main", first: true })))); if (tale) join = await ending(s, pos); }
    await tween(0.9, (k) => { engine.post.state.fade = k; }); engine.frame = null; s.dispose(); return join;
  }
  /** Why it is too late for everything but this. */
  async function ending(s: Session, pos: number): Promise<"new" | "in" | ""> {
    await tween(0.25, (k) => { engine.post.state.fade = k; }); const y = yard!; s.watching = -1; s.race.cars.forEach((_, i) => s.race.put(i, [16, 19, 22, 7, 25, 28][i]!, i === 3 ? -2.4 : i % 2 ? 2.6 : -2.6, 0)); s.paused = true; y.stand(y.arno, 6.1, -4.1, [7, -2.2]); y.stand(y.mika, 8.2, -4.4, [7, -2.2]); const home = s.car(3); s.film = new Walk({ at: new THREE.Vector3(home.p.x, t.py[0]!, home.p.z), r: 4.4, h: 1.3, from: along(t) + Math.PI - 0.5, turn: 0.028, look: 0.95, side: 0 }); await tween(0.6, (k) => { engine.post.state.fade = 1 - k; });
    y.eye = s.film.cam.position; const look = (who: Person): void => { const w = facing(who, 0, 1.6); s.film = w; y.eye = w.cam.position; engine.post.cut(); }, A = y.arno, M = y.mika; await narrate(pos === 1 ? "k_won" : "k_lost", "", A); look(A); await narrate("k_age", "", A); await narrate({ who: "you", text: "You tell him. He nods the way people nod at a bus that has already left.", sec: 4 }); A.mood = 0.1; await narrate("k_late", "", A); await narrate("k_close", "", A); let join: "new" | "in" | "" = ""; if (import.meta.env.MODE !== "single" && !save.token) { look(M); await narrate("k_online", "", M); s.film = facing(M, 1.1, 1.9); y.eye = s.film.cam.position; join = await ask<"new" | "in" | "">((done) => { const l = layer("k-choose", el("div", { class: "k-panel" }, el("p", { class: "k-who" }, el("b", {}, "Mika"), line("k_online").text), el("h1", {}, "Your profile online"), el("p", { class: "dim" }, "It keeps your driver, your career and your settings, and your friends find you there. It takes a name and a password."), el("nav", { class: "list" }, button("Create it", () => done("new"), { class: "item", first: true }), button("I have one already", () => done("in"), { class: "item" }), button("Maybe later", () => done(""), { class: "item", note: "You find it under Multiplayer" })))); l.back = () => done(""); return l; }); } await narrate({ who: "you", text: "You drive home with the window down. It still smells of petrol a week later.", sec: 4 }); void nameOf; void newAi; return join;
  }
}
