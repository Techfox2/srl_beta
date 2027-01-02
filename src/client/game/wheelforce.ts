/** What the force in a wheel needs from a person: one press, so that the browser lets the game speak to it, a careful test that shows whether it pulls and which way, and one hint for whoever doesn't know that there is such a thing. The force itself comes from wheel/force.ts. */
import { audio } from "../audio/audio.ts";
import { isWheel, mode, pads, readSource, rigReady } from "../input.ts";
import { persist, save } from "../store.ts";
import { clear, el, text, wait } from "../ui/dom.ts";
import { ask, button, corner, layer, toast, top } from "../ui/kit.ts";
import { ffb, type WheelState } from "../wheel/force.ts";

/** What this page needs from `ffb`, so that tests can hand in a pretend one. */
export interface Force {
  readonly state: WheelState; /** As the browser calls the wheel. */ readonly name: string; /** Why it is as it is, and what helps. */ readonly words: string;
  /** The wheel turns the other way round from what we tell it. */ reversed: boolean; /** This wheel has passed the test. Until then it stays weak on the road. */ tried: boolean; /** On the road it ran the other way than it was told, so it gets no force until the test is done. */ readonly astray?: boolean;
  ask(range: number): Promise<void>; wake(range: number): Promise<void>; /** False if something has cut it short. */ nudge(dir: 1 | -1, strength: number, ms: number): Promise<boolean>; rest(): void; readonly onChange: Set<() => void>;
}

// --- What to say and what to do, without a page, so that tests can ask --------------------------------
/** One line on how things are, one that helps, and the button that makes sense now. `fox`: somebody should tell the makers of the game. */
export interface Say { line: string; help: string; press: "ask" | "test" | null; label: string; fox: boolean }
/** `strength`: the slider below. `safe`: browsers only let pages with a safe address speak to devices. */
export function says(w: Pick<Force, "state" | "name" | "words" | "tried" | "astray">, strength = 1, safe = true): Say {
  const say = (line: string, help: string, press: Say["press"] = null, label = "", fox = false): Say => ({ line, help, press, label, fox }), name = w.name || "Your wheel";
  if (w.state === "unsupported") return safe ? say("This browser can't make a wheel pull.", "Chrome and Edge on a computer can. Steering and pedals work here all the same.") : say("The wheel can't pull at this address.", "Browsers only allow it where the address begins with https. Steering and pedals work here all the same.");
  if (w.state === "barred") return say("The page this game sits in keeps your wheel to itself.", "Open the game in a window of its own, in Chrome or Edge, and it can pull.");
  if (w.state === "opening") return say("Talking to your wheel.", "That takes a moment.");
  if (w.state === "mute") return say(`${name} doesn't pull yet.`, /full mode/.test(w.words) ? w.words : `${w.words} Some wheels stand in the list twice: try the other one, or tell us which wheel it is.`.trim(), "ask", "Choose again", true);
  if (w.state === "none") return say("Your wheel doesn't pull yet.", w.words || "Choose it in the browser's list.", "ask", "Let the wheel pull");
  if (w.astray) return say(`${name} seems to turn the wrong way.`, "So the game keeps it still. A short test puts that right.", "test", "Try it");
  if (!w.tried) return say(`${name} is connected.`, "Try it once. Until then it stays weak on the road.", "test", "Try it");
  return say(`${name} pulls.`, strength > 0 ? "How strong it is on the road, you choose below." : "But the strength below is at 0, so you feel nothing on the road.", "test", "Try it again");
}
/** How hard the test pulls, as a share of all the wheel can do. It begins where a strong one is only just felt, and ends where a weak one has to be. */
export const STEPS = [0.04, 0.06, 0.09, 0.13, 0.18, 0.24] as const;
/** One pull, and how far the rim went to the right meanwhile: 1 is all the way. */
export interface Pull { dir: 1 | -1; rim: number }
/** Less than this can be a hand that isn't quite still. */
const CLEAR = 0.015;
/** What the rim says about a few pulls: 1 it goes where it should, -1 the other way round, 0 nobody can tell. It has to turn both ways, or it was the driver who turned it. */
export function rimSays(p: readonly Pull[]): 1 | 0 | -1 {
  const way = (k: 1 | -1): boolean => ([1, -1] as const).every((d) => p.some((x) => x.dir === d && x.rim * d * k > CLEAR)) && !p.some((x) => x.rim * x.dir * k < -CLEAR); return way(1) ? 1 : way(-1) ? -1 : 0;
}
/** Pulls right and left, a little harder each time, until somebody feels it, the rim turns by itself, or that's enough. Null if the wheel let go of its own accord: somebody has gone to another window, or it was unplugged. */
export async function climb(w: Pick<Force, "nudge">, rim: () => number, on: () => boolean, see: (step: number) => void = () => undefined, rest: (ms: number) => Promise<void> = wait): Promise<{ step: number; rim: 1 | 0 | -1 } | null> {
  const pulls: Pull[] = []; for (let step = 0; ; step++) {
    see(step); for (const dir of [1, -1] as const) { if (!on()) return { step, rim: 0 }; const from = rim(), whole = await w.nudge(dir, STEPS[step]!, 450); if (!on()) return { step, rim: 0 }; if (!whole) return null; pulls.push({ dir, rim: rim() - from }); await rest(260); }
    const r = rimSays(pulls); if (r || step === STEPS.length - 1) return { step, rim: r };
  }
}
/** The strength the road begins with after a first test. Whoever feels the first or the second step has a wheel that is many times stronger than the small ones we know by name, and gets less. */
export const begins = (now: number, step: number, name: string): number => (step > 1 || /G2[579]\b|G92[03]|Driving Force|MOMO/i.test(name) ? now : Math.min(now, 0.35));
/** What follows from the answer to a pull to the right. Somebody who has turned it round twice and still says "left" needs other help. */
export const follows = (said: "right" | "left" | "nothing", turned: number): "good" | "turn" | "help" => (said === "right" ? "good" : said === "left" && turned < 2 ? "turn" : "help");
/** Whether to point to it: there is a wheel, it could pull, and it doesn't. Once, and never to somebody who has turned the force off. */
export const offers = (state: WheelState, o: { /** A wheel is set up, */ rig: boolean; /** and it isn't a controller with a stick. */ stick: boolean; strength: number; asked: boolean }): boolean => state === "none" && o.rig && !o.stick && o.strength > 0 && !o.asked;

// --- On the page --------------------------------------------------------------------------------------
/** Where the rim is: -1 all the way left, 1 all the way right. Always 0 if nobody has set the wheel up, and then nothing can be read from it. */
const rim = (): number => { const { rig, rigStick } = save.settings; return rigStick || !rigReady() ? 0 : readSource(rig.steerR) - readSource(rig.steerL); };
/** Buttons that are down on any wheel. Whoever holds one has no hand free for the mouse. */
const pressed = (): string[] => pads().filter(isWheel).flatMap((g) => g.buttons.flatMap((b, i) => (b.pressed ? [`${g.index}/${i}`] : [])));
/** The fox of TFX Labs, as in every pause menu. */
const tellUs = (): HTMLElement | null => (corner.pause ? button("Tell TFX Labs", () => corner.pause?.().click()) : null);
const range = (): number => save.settings.wheelRange;

let painted: (() => void) | null = null;
/** The state of the force for the wheel page in Settings. It keeps itself up to date. `again` paints the page anew. */
export function forcePanel(again: () => void, w: Force = ffb): HTMLElement[] {
  const line = el("span", { role: "status" }), help = el("small"), say = el("span", {}, line, help), nav = el("div", { class: "row-nav" }), box = el("div", { class: "row force" }, say, nav); let shown: string | null = null, seen = false, busy = false;
  const go = async (test: boolean): Promise<void> => { if (busy) return; busy = true; if (!test) await w.ask(range()); if (test || (w.state === "ready" && !w.tried)) await forceTest(w); busy = false; if (!box.isConnected) return; again(); /* The page is new, and so is the button. */ document.querySelector<HTMLElement>(".force button")?.focus({ preventScroll: true }); };
  const look = (): void => {
    if (box.isConnected) seen = true; else if (seen) { w.onChange.delete(look); return; } const s = says(w, save.settings.ffb, isSecureContext); text(line, s.line); text(help, s.help); if (s.label === shown || (w.state === "opening" && shown) /* The button stays for that moment, or the focus would be gone. */) return; shown = s.label; const had = nav.contains(document.activeElement); clear(nav);
    if (s.press) nav.append(button(s.label, () => void go(s.press === "test"))); if (s.fox) nav.append(tellUs() ?? ""); if (had) nav.querySelector("button")?.focus({ preventScroll: true });
    /* Without a button the words have the whole row. */ nav.hidden = !s.press; say.style.gridColumn = s.press ? "" : "1 / -1";
  };
  /* A page that was painted over hears of nothing any more. */ if (painted) w.onChange.delete(painted); painted = look; w.onChange.add(look); look(); return [box];
}

/** The test. True once the wheel pulls, and the right way round. Closing it at any moment lets go of the wheel. */
export function forceTest(w: Force = ffb): Promise<boolean> {
  const first = !w.tried;
  return ask<boolean>((done) => {
    const title = el("h2", { "aria-live": "polite" }), sub = el("p", { class: "dim" }), bar = el("i"), track = el("div", { class: "track" }, bar), nav = el("nav", { class: "row-nav" }), quit = el("nav", { class: "row-nav" }), l = layer("dialog guide", title, sub, track, nav, quit);
    /** Counts the pages. Whatever still runs for an older one sees that it is over. */ let page = 0, turned = 0, works = false, timer = 0, /** The step at which the wheel was felt. */ noticed = STEPS.length as number, /** What a change of the wheel means just now: it may go while it is tried, and come while somebody waits for it. */ watching: "try" | "wait" | "" = "";
    const end = (): void => { page++; clearInterval(timer); w.onChange.delete(watch); w.rest(); done(works); }; l.back = end;
    /** The next page. Nothing pulls when it opens, and the first of the marked buttons gets the focus. */
    const show = (watches: typeof watching, head: string, words: string, buttons: (HTMLElement | null)[], out = "Stop"): number => { page++; clearInterval(timer); w.rest(); watching = watches; track.hidden = true; text(title, head); text(sub, words); clear(nav); clear(quit); nav.append(...buttons.filter((b) => b !== null)); if (out) quit.append(button(out, end, { class: "btn quiet back" })); const all = [...l.root.querySelectorAll<HTMLElement>("button")]; (all.find((b) => b.dataset.first !== undefined) ?? all[0])!.focus({ preventScroll: true }); return page; };
    const choose = async (): Promise<void> => { const on = show("", "Talking to your wheel", "Choose it in the browser's list.", []); await w.ask(range()); if (on === page) begin(); };
    /** Only a wheel that is ready can be tried. For all others there is what the page in Settings says. */
    const begin = (): void => {
      if (w.state !== "ready") { const s = says(w, 1, isSecureContext); show("wait", s.line.replace(/\.$/, ""), s.help, [s.press ? button(s.fox ? s.label : "Choose it", () => void choose(), { class: "btn main", first: true }) : null, s.fox ? tellUs() : null], "Close"); return; }
      show("try", "Hold the wheel loosely", "Both hands, thumbs out. It pulls gently to one side and to the other, a little more each time. If yours is a strong one, set it to a low strength in its own software first.", [button("I'm ready", () => void feel(), { class: "btn main", first: true })]);
    };
    const feel = async (): Promise<void> => {
      let felt = false; turned = 0; const yes = (): void => { felt = true; w.rest(); }, on = show("try", "Do you feel it?", "Press as soon as you do. Any button on the wheel will do as well.", [button("I feel it", yes, { class: "btn main", first: true })]), held = new Set(pressed()); track.hidden = false;
      timer = window.setInterval(() => { const now = pressed(); if (now.some((b) => !held.has(b))) yes(); for (const b of held) if (!now.includes(b)) held.delete(b); }, 40);
      /* The hand comes back from the mouse. */ await wait(1000); if (on !== page) return; const r = await climb(w, rim, () => on === page && !felt, (i) => { bar.style.transform = `scaleX(${(i + 1) / STEPS.length})`; }); if (on !== page) return; if (!r) { begin(); return; }
      noticed = r.step; /* The rim has shown that it goes the wrong way. The driver is asked all the same. */ if (r.rim < 0) turn(); void which(felt ? r.step + 1 : r.step);
    };
    const turn = (): void => { w.reversed = !w.reversed; w.tried = false; };
    /** One pull to the right, without saying so. The answers wait for its end, and the focus is on the button between them, so that nobody answers by mistake. */
    const which = async (step: number, words = "Now it pulls to one side only."): Promise<void> => {
      const at = Math.min(step, STEPS.length - 1), said = (a: "right" | "left" | "nothing") => (): void => { const f = follows(a, turned); if (f === "good") good(); else if (f === "help") lost(); else { turned++; turn(); void which(at, "The game has turned it round. Once more."); } };
      let pulls = true; const answers = [button("Left", said("left")), button("Right", said("right")), button("I felt nothing", said("nothing"))], on = show("try", "Which way does it pull?", words, [answers[0]!, button("Pull again", () => { if (!pulls) void which(at + 1, "Once more, a little harder."); }, { first: true }), answers[1]!, answers[2]!]); for (const b of answers) b.disabled = true;
      await wait(1200); if (on !== page) return; const whole = await w.nudge(1, STEPS[at]!, 700); if (on !== page) return; if (!whole) { begin(); return; } pulls = false; for (const b of answers) b.disabled = false;
    };
    const good = (): void => { works = w.tried = true; audio.three(0.08); const S = save.settings, k = first ? begins(S.ffb, noticed, w.name) : S.ffb, less = k < S.ffb; if (less) { S.ffb = k; persist(); } show("", "Your wheel pulls", less ? `It is a strong one, so the game begins with a strength of ${Math.round(k * 100)}%. Keep both hands on it. You change that under Settings, Controls.` : S.ffb > 0 ? "On the road it is stronger than this, so keep both hands on it. You set the strength under Settings, Controls." : "But the strength is at 0, so you feel nothing on the road yet. You set it under Settings, Controls.", [button("Done", end, { class: "btn main", first: true })], ""); };
    const lost = (): void => void show("try", "Let's find out why", `Is the wheel's own power supply plugged in? Over USB alone it steers, but it can't pull. Is the maker's software open, G HUB for example? Close it and try again, or open it if it was closed. Still nothing? Tell us which wheel it is${w.name ? `. The browser calls it ${w.name}` : ""}.`, [button("Try again", () => void feel(), { class: "btn main", first: true }), button("Choose another one", () => void choose()), tellUs()], "Close");
    const watch = (): void => { if (watching === "wait" || (watching === "try" && w.state !== "ready")) begin(); }; w.onChange.add(watch); begin(); return l;
  });
}

/** Whether this device has been told about it. That belongs to no career and to no account. */
const KEY = "srl.wheelforce"; let told = false;
const knows = (): boolean => { try { return told || !!localStorage.getItem(KEY); } catch { return told; } }, learnt = (): void => { told = true; try { localStorage.setItem(KEY, "1"); } catch { /* then it says so again next time */ } };
/** Says once that the wheel could pull, if there is one and it doesn't. True if it does from now on. */
export async function offerForce(w: Force = ffb): Promise<boolean> {
  const S = save.settings, over = top(); if (w.astray) { toast(w.words, 7000); return false; } /* It may be waking just now. */ await w.wake(range()); /* That can take seconds, and somebody may have gone somewhere else meanwhile. */ if (mode.driving || top() !== over || !offers(w.state, { rig: rigReady(), stick: S.rigStick, strength: S.ffb, asked: knows() })) return false; learnt();
  const later = (): void => toast("You find it under Settings, Controls, Wheel and pedals.", 5000);
  if (!(await ask<boolean>((done) => { const l = layer("dialog", el("h2", {}, "Your wheel can pull"), el("p", { class: "dim" }, "In corners, over kerbs and when the tyres let go. The browser asks you which one it is, and a short test shows whether it works with yours."), el("nav", { class: "row-nav" }, button("Not now", () => done(false)), button("Try it", () => { /* Browsers only show their list right after a press. */ void w.ask(range()).then(() => done(true), () => done(true)); }, { class: "btn main", first: true }))); l.back = () => done(false); return l; }))) { later(); return false; }
  if (w.state === "none") { later(); return false; } return forceTest(w);
}
