/** Somebody else's race, from your desk. Another league is always on while you wait for yours. */
import { LEAGUES, leagueField, nightOf, STAGES } from "../../sim/career.ts";
import { getTrack } from "../../sim/catalog.ts";
import { clamp, rng } from "../../sim/math.ts";
import { type Entrant, type RaceEvent } from "../../sim/race.ts";
import { type TimeOfDay, rollingStart } from "../../sim/track.ts";
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { loadBodies, loadCar } from "../gfx/carfile.ts";
import { aiLook } from "../gfx/looks.ts";
import { preloadDrivers } from "../gfx/people.ts";
import { loadPlace } from "../gfx/real.ts";
import { mode, onNav } from "../input.ts";
import { openSession, type Session } from "../session.ts";
import { save } from "../store.ts";
import { el, text } from "../ui/dom.ts";
import { ask, button, layer, type Layer } from "../ui/kit.ts";
import { clearLens, cover, dev, fetched, leaveRooms, seconds } from "./app.ts";
import { Tower } from "./online.ts";
import { highlights, runOut, table } from "./play.ts";

export interface OnAir { league: number; track: string; car: string; laps: number; wet: boolean; time?: TimeOfDay | undefined; F: Entrant[]; seed: number }
/** Which league is driving right now. It changes with every race of yours. */
export function nowOn(): OnAir {
  const c = save.career, R = STAGES[c.stage]!.rounds, n = c.totalNights + c.attempt * 3, league = 1 + ((c.league + 2 + ((n * 3) % (LEAGUES - 1))) % LEAGUES), l = league === c.league ? 1 + (league % LEAGUES) : league, r = R[(c.round + 1 + (n % (R.length - 1))) % R.length] ?? nightOf(c.stage, 0, false, 1), seed = c.seed + n * 977 + l * 31;
  return { league: l, track: r.track, car: r.car, laps: Math.max(2, Math.min(5, r.laps - 1)), wet: !!r.wet, time: r.time, F: leagueField(seed, c.stage, l, c.attempt, { name: "", num: 0 }, save.settings.difficulty).slice(3), seed };
}
/** What the people on television say. They have been awake for a while. */
const SAY: Record<"go" | "pass" | "lead" | "hit" | "out" | "final" | "win" | "quiet", ((a: string, b: string) => string)[]> = {
  go: [() => "And they're off. All of them, which isn't always the case."], pass: [(a, b) => `${a} goes past ${b}. Very politely.`, (a, b) => `That's ${a} through. ${b} would like a word.`, (a) => `${a} on the inside. There was no inside. There is now.`, (a, b) => `${b} leaves a door open, and ${a} comes in and sits down.`, (a, b) => `${a} takes the place. ${b} takes it badly.`],
  lead: [(a) => `New leader! ${a}! Our graphics people are running.`, (a, b) => `${a} takes the lead from ${b}, who had only just unpacked there.`, (a) => `${a} in front. You can hear the crisps being put down.`], hit: [(a) => `Contact! ${a} has a new shape.`, (a) => `Ooh. ${a} has met somebody.`, () => "That will buff out. That will not buff out."],
  out: [(a) => `${a} is out. The car is over there. And over there.`, (a) => `And that's the evening over for ${a}.`], final: [() => "Last lap. Nobody in this room is breathing.", () => "One to go. If you were going to get something from the fridge: too late."], win: [(a) => `${a} wins it! I have to say, I had somebody else.`, (a) => `It's ${a}! Somewhere a kitchen is very loud right now.`],
  quiet: [() => "My colleague has brought cake. It's a good evening.", () => "A word about lamp 14. It's flickering again.", () => "We're told the pigeons on turn four are the same as last week.", () => "For those just joining us: they're going round.", () => "Somebody in section 14 is waving a flag from another sport.", () => "I once drove a kart. That's the story.", () => "Every one of them is sitting in a bedroom somewhere. I always have to think of that."],
};
export async function watchLive(): Promise<void> {
  const N = nowOn(), t = getTrack(N.track), rand = rng(N.seed), looks = N.F.map((e) => aiLook(e.look, e.num)); let over = false, end!: () => void, menu: Layer | null = null, tower: Tower | null = null, picked = 0, hold = 0, quiet = 0, done = false; const ended = new Promise<void>((r) => { end = r; }), used = new Set<string>(), name = (i: number): string => N.F[i]!.name.split(" ").at(-1)!;
  audio.score("off"); const s = await cover(`League ${N.league}. ${t.spec.name}`, async () => { void loadCar("safety"); await fetched(() => Promise.all([loadBodies(N.car, looks), loadPlace(t.spec.id), preloadDrivers()])); leaveRooms(); return openSession({ track: t, ...(N.time ? { time: N.time } : {}), cfg: { car: N.car, laps: N.laps, seed: N.seed, mode: "race", damage: 1, wet: N.wet, rolling: rollingStart(t), steward: true, gentle: false, safety: true }, entrants: N.F, looks, players: [], arrive: 3.2, spectate: true, onEvent: heard, /* The session draws its first frame while it is still being built. */ onFrame: (_, dt) => { if (!tower) return; tower.update(dt); direct(dt); } }); });
  const words = el("p", { class: "on-say", "aria-live": "polite" }), strap = el("div", { class: "on-top" }, el("b", {}, "Live"), el("span", {}, `League ${N.league}`)), out = button("Back to your room", () => end(), { class: "btn on-out" }); document.getElementById("ui")!.append(words, strap, out); tower = new Tower(s, t.spec.name, "Left and right change car.");
  Object.assign(engine.post.state, { fade: 0, flash: 0, splash: save.settings.calm ? 0 : 0.5 }); void clearLens(1.1); engine.frame = (dt) => s.frame(dt); s.slowmo = dev.speed; mode.driving = false; audio.score("race", N.car); s.watching = Math.floor(rand() * 3);
  const say = (k: keyof typeof SAY, a = "", b = "", top = false): void => { if (!top && hold > 0) return; const l = SAY[k].filter((_, i) => !used.has(`${k}${i}`)), f = l[Math.floor(rand() * l.length)] ?? SAY[k][Math.floor(rand() * SAY[k].length)]!; used.add(`${k}${SAY[k].indexOf(f)}`); text(words, f(a, b)); words.classList.remove("on"); void words.offsetWidth; words.classList.add("on"); hold = 4.2; quiet = 0; };
  /** The camera goes where something is about to happen, unless you hold it yourself. */
  function direct(dt: number): void {
    const r = s.race; hold -= dt; quiet += dt; picked -= dt; if (r.phase !== "run") return; if (quiet > 11) say("quiet"); if (picked > 0) return; let best = -1, score = -1; const run = r.order.filter((i) => !r.st[i]!.out && !r.st[i]!.finished);
    run.forEach((i, k) => { const g = k ? r.gap(i, 1) : 2, v = 1.4 / (0.25 + clamp(g, 0, 4)) + 1.6 / (k + 2) + (i === s.watching ? 0.5 : 0) + rand() * 0.5; if (v > score) { score = v; best = i; } }); picked = 6 + rand() * 4; if (best >= 0 && best !== s.watching) { s.watching = best; engine.post.cut(); }
  }
  function heard(e: RaceEvent, q: Session): void {
    const r = q.race; if (e.type === "go") { say("go", "", "", true); picked = 5; } if (e.type === "pass" && r.elapsed > 9 && !r.st[e.car]!.finished) { if (e.pos === 1) { say("lead", name(e.car), name(e.other), true); if (picked < 90) { q.watching = e.car; picked = 6; } } else if (e.pos < 9) say("pass", name(e.car), name(e.other)); }
    if (e.type === "hit" && e.dv > 9) say("hit", name(e.car)); if (e.type === "out") { say("out", name(e.car), "", true); if (picked < 90) { q.watching = e.car; picked = 5; engine.post.cut(); } } if (e.type === "lap" && e.lap === N.laps - 1 && r.order[0] === e.car) say("final", "", "", true); if (e.type === "finish" && e.pos === 1) { say("win", name(e.car), "", true); q.watching = e.car; picked = 99; audio.score("podium"); void seconds(7).then(() => { if (!over) { done = true; end(); } }); }
  }
  const off = onNav((n) => { if (over || menu) return; if (n === "left" || n === "right") { const o = s.race.order.filter((i) => !s.race.st[i]!.out), k = o.indexOf(s.watching); s.watching = o[(k + (n === "left" ? -1 : 1) + o.length) % o.length] ?? 0; picked = 20; engine.post.cut(); } if (n === "menu" || n === "back") end(); });
  void (async () => { while (s.arrive < 1 && !over) await seconds(0.05); if (!over) s.race.start(); })(); out.focus({ preventScroll: true }); await ended; over = true; off(); (menu as Layer | null)?.close(); words.remove(); strap.remove(); out.remove();
  if (done) { await runOut(s); tower.dispose(); tower = null; for (;;) { const what = await ask<"home" | "clips">((ok) => { const l = layer("results", el("header", {}, el("h1", {}, `${N.F[s.race.order[0]!]!.name} wins`), el("p", { class: "dim" }, `League ${N.league}, ${t.spec.name}. ${name(s.race.order[1]!)} second, ${name(s.race.order[2]!)} third.`)), el("div", { class: "scroll", tabindex: "0" }, table(s.race, [])), el("nav", { class: "row-nav" }, button("Back to your room", () => ok("home"), { class: "btn main", first: true }), button("Watch highlights", () => ok("clips")))); return l; }); if (what === "home") break; await highlights(s, s.race.order[0]!); s.watching = s.race.order[0]!; } }
  tower?.dispose(); await clearLens(0.01); engine.frame = null; s.dispose();
}
