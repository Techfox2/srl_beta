/** Things you do with your hands: search a drawer, plug in the internet, sort the bins, all while twenty others sit on the grid. And on a free Saturday, throw balls at cans. */
import { win } from "../device.ts";
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { BINS, BinYard } from "../gfx/bins.ts";
import { Cables, ENDS } from "../gfx/cables.ts";
import { Drawers, type Find } from "../gfx/drawers.ts";
import { Fair } from "../gfx/fair.ts";
import { padAxis } from "../input.ts";
import { save } from "../store.ts";
import { el, text } from "../ui/dom.ts";
import { button, layer, type Layer } from "../ui/kit.ts";
import { type Pin, pins } from "../ui/pins.ts";
import { clearLens, cover, dev, narrate, seconds, stage, tween } from "./app.ts";
import { gift } from "./post.ts";

export const mmss = (s: number): string => { const q = Math.max(0, Math.ceil(s)); return `${Math.floor(q / 60)}:${String(q % 60).padStart(2, "0")}`; };
/** The race clock in the corner. It doesn't stop for anything in this house. */
export interface Clock { left: number; /** How fast it runs. */ rate: number; end(): void }
export function raceClock(sec: number, label = "Lights out in"): Clock {
  const at = el("b", {}, mmss(sec)), box = el("div", { class: "k-clock" }, el("span", {}, label), at), c: Clock = { left: sec, rate: 1, end() { engine.each.delete(tick); box.remove(); } }, tick = (dt: number): void => { c.left -= dt * dev.speed * c.rate; text(at, mmss(c.left)); box.classList.toggle("hurry", c.left < 25); }; engine.each.add(tick); document.getElementById("ui")!.append(box); return c;
}
/** Out of the kitchen, or wherever you were. */
export const away = (): Promise<void> => tween(0.5, (k) => { engine.post.state.fade = k; });
type How = "done" | "no" | "late";
/** Runs until `over` gives an answer or the clock does. */
const until = async (c: Clock, over: () => How | null): Promise<How> => { for (;;) { const a = over(); if (a) return a; if (c.left <= 0) return "late"; await seconds(0.05); } };

// --- The screwdriver -----------------------------------------------------------------------------------
export async function searchDrawers(sec = 110): Promise<How> {
  audio.score("off"); const S = await cover("", () => stage(() => new Drawers(save.career.seed + save.career.totalNights))); void clearLens(0.8); const c = raceClock(sec); c.rate = 0.35; let how: How | null = null, L!: Layer, busy = false; const P = pins(); void narrate("d_drawer").then(() => { c.rate = 1; });
  const paint = (focus?: string | boolean): void => {
    const l: Pin[] = S.all.map((d, i): Pin => ({ id: `d${i}`, name: S.now === i ? "Close it" : "Open it", bare: true, cls: S.now < 0 ? "big-pin" : "", at: () => S.spot(d.at.clone().setZ(0.13 + d.open * 0.37)), over: (on) => { d.hot = on; }, use: () => void open(S.now === i ? -1 : i) })), f = S.loose().map((q, i): Pin => ({ id: `${q.id}${i}`, name: q.name, at: () => S.spot(S.place(q)), over: (on) => { q.hot = on; }, use: () => void take(q) })); P.set([...f, ...l], focus);
  };
  const open = async (i: number): Promise<void> => { if (busy) return; busy = true; audio.slide(i >= 0); P.set([]); S.pull(i); await seconds(0.55); busy = false; if (!how) paint(i < 0 ? "d0" : true); };
  const take = async (q: Find): Promise<void> => { if (busy || how) return; audio.ui("type"); if (q.id === "screw") { how = "done"; P.set([]); q.hot = true; return; } S.take(q); void narrate({ who: "you", text: q.says, sec: 0.9 + q.says.length * 0.042 }); if (S.loose().length) paint(true); else { /* Nothing left in here. */ await seconds(0.5); await open(-1); } };
  L = layer("chore", P.root, el("nav", { class: "row-nav" }, button("It's not here, Dad", () => { how = "no"; }, { class: "btn quiet back" }))); L.back = () => { if (S.now >= 0) void open(-1); }; paint("d2"); const end = await until(c, () => how); L.close(); P.stop(); c.rate = end === "done" ? 0.4 : 1; if (end === "done") audio.three(0.1); await narrate(end === "done" ? "d_found" : "d_nofind"); const late = c.left <= 0; c.end(); await away(); return late ? "late" : end;
}

// --- The router ----------------------------------------------------------------------------------------
export async function plugCables(sec = 130): Promise<How> {
  audio.score("off"); const S = await cover("", () => stage(() => new Cables(save.career.seed + save.career.totalNights))); void clearLens(0.8); const c = raceClock(sec); c.rate = 0.35; let how: How | null = null, L!: Layer; const P = pins(); void narrate("d_cable").then(() => { c.rate = 1; if (!how && S.plugs.every((p) => p.in < 0)) void narrate({ who: "you", text: "Follow each cable down from its picture. Then plug it in under the same one.", sec: 4 }); });
  const paint = (focus?: string | boolean): void => { P.set([...S.plugs.map((p, i): Pin => ({ id: `p${i}`, name: p.in >= 0 ? "Pull it out" : S.held === i ? "In your hand" : "Take this one", bare: true, at: () => S.spot(p.at), over: (on) => { p.hot = on; }, use: () => { audio.ui("type"); S.hold(S.held === i ? -1 : i); paint(S.held < 0 ? `p${i}` : "s2"); } })).filter((_, i) => S.held < 0 || S.held === i || S.plugs[i]!.in < 0), ...(S.held < 0 ? [] : S.sockets.map((q, e): Pin => ({ id: `s${e}`, name: ENDS[e]!, at: () => S.spot(q.at), over: (on) => { q.hot = on; }, use: () => void plug(e) })))], focus); };
  const plug = async (e: number): Promise<void> => { const i = S.held; if (i < 0 || how) return; for (const q of S.sockets) q.hot = false; S.put(i, e); audio.tock(); const next = S.plugs.findIndex((p) => p.in < 0); paint(next < 0 ? false : `p${next}`); if (!S.full) return; P.set([]); await seconds(0.9); if (how || !L.root.isConnected) return; if (S.test()) { how = "done"; return; } audio.ding(1); await narrate("d_cable3"); if (!how) paint(`p${S.plugs.findIndex((p) => p.in < 0)}`); };
  L = layer("chore", P.root, el("nav", { class: "row-nav" }, button("Leave it unplugged", () => { how = "no"; }, { class: "btn quiet back" }))); L.back = () => { if (S.held >= 0) { S.hold(-1); paint(true); } }; paint("p0"); const end = await until(c, () => how); L.close(); P.stop(); if (end === "done") { c.rate = 0.4; audio.three(0.1); await narrate("d_cable2"); } else await seconds(0.4); const late = c.left <= 0; c.end(); await away(); return late ? "late" : end;
}

// --- The bins ------------------------------------------------------------------------------------------
/** What you say to yourself when it comes back out. */
const NOPE = ["It comes straight back out.", "The bin disagrees.", "Not that one. The cat shakes its head.", "Dad would have seen that. From inside. Through a wall."];
export async function sortBins(sec = 95): Promise<How> {
  audio.score("off"); const S = await cover("", () => stage(() => new BinYard(save.career.seed + save.career.totalNights))); void clearLens(0.8); const c = raceClock(sec); c.rate = 0.35; let how: How | null = null, L!: Layer, busy = false, wrong = 0; const total = S.queue.length, P = pins(), what = el("p", { class: "chore-now", "aria-live": "polite" }), count = el("small", {}); void narrate("d_bins").then(() => { c.rate = 1; });
  const next = (): void => { const J = S.next(); text(count, `${total - S.queue.length} of ${total}`); if (!J) { how = "done"; text(what, ""); return; } text(what, J.name); };
  const toss = (i: number): void => { if (busy || how || !S.now) return; busy = true; S.toss(i, (ok) => { busy = false; if (ok) audio.tock(); else { audio.ui("bad"); c.left -= 6; void narrate({ who: "you", text: NOPE[wrong++ % NOPE.length]!, sec: 1.7 }); } next(); }); audio.ui("move"); };
  P.set(BINS.map((n, i): Pin => ({ id: `b${i}`, name: n, bare: true, cls: "bin-pin", at: () => S.spotOf(i), over: (on) => { S.bins[i]!.hot = on; }, use: () => toss(i) })), "b1"); L = layer("chore", P.root, el("div", { class: "chore-hand" }, what, count), el("nav", { class: "row-nav" }, button("The bins can wait", () => { how = "no"; }, { class: "btn quiet back" }))); next(); const end = await until(c, () => how); L.close(); P.stop(); if (end === "done") { c.rate = 0.4; await narrate("d_bins2"); } else await seconds(0.4); const late = c.left <= 0; c.end(); await away(); return late ? "late" : end;
}

// --- The fair ------------------------------------------------------------------------------------------
/** Saturday, main hall. Mika has been practising on the recycling. You go home with a pigeon either way. */
export async function throwCans(): Promise<void> {
  audio.score("fair"); const S = await cover("Saturday. Main hall.", () => stage(() => new Fair(save.career.seed))); void clearLens(1); const held = new Set<string>(), left = el("p", { class: "chore-now" }), small = el("small", {}, "Aim, then throw"); let go: (() => void) | null = null, free = false; S.game.onHit = (v) => { if (v > 0.8) audio.clank(Math.min(1, v / 9)); };
  const L = await new Promise<Layer>((r) => { const area = el("button", { type: "button", class: "ball-area", "aria-label": "Throw" }), at = (e: PointerEvent): void => { const h = S.ray(e.clientX / win.w, e.clientY / win.h); if (h) S.aim.set(Math.max(-1.1, Math.min(1.1, h.x / 0.62)), Math.max(-0.7, Math.min(1.1, (h.y - 1.27) / 0.42))); }; area.addEventListener("pointermove", at); area.addEventListener("pointerdown", (e) => { e.preventDefault(); at(e); S.aiming = true; if (e.pointerType === "mouse") go?.(); else area.setPointerCapture(e.pointerId); }); area.addEventListener("pointerup", (e) => { S.aiming = false; if (e.pointerType !== "mouse") go?.(); }); area.addEventListener("click", (e) => { if ((e as PointerEvent).detail === 0) go?.(); }); const l = layer("chore fair", area, el("div", { class: "chore-hand" }, left, small)); l.nav = (n) => ["left", "right", "up", "down"].includes(n); requestAnimationFrame(() => area.focus({ preventScroll: true })); r(l); });
  const WAY: Record<string, [number, number]> = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1] }, down = (e: KeyboardEvent): void => { if (WAY[e.code]) held.add(e.code); }, up = (e: KeyboardEvent): void => { held.delete(e.code); }, move = (dt: number): void => { let x = padAxis(0), y = -padAxis(1); for (const k of held) { x += WAY[k]![0]; y += WAY[k]![1]; } S.aim.x = Math.max(-1.1, Math.min(1.1, S.aim.x + x * dt * 1.15)); S.aim.y = Math.max(-0.7, Math.min(1.1, S.aim.y + y * dt * 1.5)); text(left, S.balls === 3 ? "Three balls" : S.balls === 2 ? "Two balls" : S.balls ? "One ball" : ""); }; addEventListener("keydown", down); addEventListener("keyup", up); engine.each.add(move);
  await narrate("i_fair1"); let won = false; for (let round = 1; round <= 3 && !won; round++) {
    if (round > 1) { S.refill(); await seconds(0.5); } text(small, round === 3 ? "Mika has found a heavier ball" : "Aim, then throw");
    while (S.balls && S.game.left) { free = true; await new Promise<void>((r) => { go = () => { if (!free || !S.toss(round === 3 ? 3.4 : round === 2 ? 1.5 : 1)) return; free = false; go = null; audio.ui("move"); r(); }; }); await seconds(0.5); for (let i = 0; i < 70 && !S.game.still; i++) await seconds(0.05); }
    await seconds(0.35); won = S.game.left === 0; if (won) { audio.three(0.12); await narrate("i_fair2"); } else if (round < 3) await narrate("i_fair3"); }
  S.balls = 0; text(small, ""); S.won = 0; S.to({ p: [0, 1.46, 1.32], l: [0.02, 1.37, 0.4], fov: 32 }, 1.5); await narrate("i_fair4"); await seconds(0.9); gift("gerald"); removeEventListener("keydown", down); removeEventListener("keyup", up); engine.each.delete(move); L.close(); await away();
}
