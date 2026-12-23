/** The rig from the league: how it gets into your room, how you put it together, and how you get into the simulation with it and out again. */
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import type { Room } from "../gfx/room.ts";
import type { Part } from "../gfx/simrig.ts";
import { onNav } from "../input.ts";
import { persist, save } from "../store.ts";
import { el, svg, text } from "../ui/dom.ts";
import { ask, button, layer, type Layer } from "../ui/kit.ts";
import { type Pin, pins } from "../ui/pins.ts";
import { send } from "./life.ts";
import { once } from "./tonight.ts";
import { bedroom, clearLens, cover, dev, dissolve, nameOf, narrate, seconds, tween } from "./app.ts";
import { built, extra, label, nextStep, NOPE, ready, type Step, STEPS, wheelOf, wheelSays, WHOLE } from "../kit.ts";

export { WHOLE };
const C = () => save.career, you = (s: string, sec = 1.1 + s.length * 0.046): Promise<void> => narrate({ who: "you", text: s, sec });
/** Movements that any press makes five times as fast. */
async function hasty(run: (go: (sec: number, f: (k: number) => void) => Promise<void>) => Promise<void>): Promise<void> {
  let fast = 1; const press = (): void => { fast = 5; }, off = onNav(press); addEventListener("pointerdown", press); addEventListener("keydown", press);
  try { await run((sec, f) => new Promise((res) => { let t = 0; const step = (dt: number): void => { t += dt * dev.speed * fast; const k = Math.min(1, t / sec); f(k); if (k >= 1) { engine.each.delete(step); res(); } }; engine.each.add(step); })); } finally { off(); removeEventListener("pointerdown", press); removeEventListener("keydown", press); }
}

// --- In and out ------------------------------------------------------------------------------------------
/** The helmet comes down, shuts, and lights up. */
async function helmetOn(room: Room, slow: number, after = 0): Promise<void> {
  const H = room.helm, hat = room.rig!.parts.get("helmet")!.root; await hasty(async (go) => { if (after) await go(after, () => undefined); audio.servo(0.95 * slow); await go(1.05 * slow, (k) => { H.down = k; hat.visible = k < 0.3; }); await go(0.18, () => undefined); audio.servo(0.42 * slow); await go(0.5 * slow, (k) => { H.shut = k; }); audio.ui("ok"); await go(0.75 * slow, (k) => { H.light = k; }); }); audio.drone(false); await dissolve();
}
/** You sit down, and the room is gone. The first nights you see all of it, later it takes a moment. */
export async function board(room: Room): Promise<void> { if (!room.rig) { await dissolve(); return; } if (once("sat")) { await firstSeat(room); return; } const n = C().totalNights, slow = n < 2 ? 1.2 : n < 6 ? 1 : 0.8; room.light = false; room.rig.power = 1; audio.drone(true); const there = room.view === "ride"; if (!there) void room.go("ride", 1.5 * slow); await helmetOn(room, slow, there ? 0 : 1.3 * slow); }
/** The helmet lifts, and the room is where you left it. */
export async function wake(room: Room): Promise<void> {
  const H = room.helm, hat = room.rig!.parts.get("helmet")!.root; room.rig!.power = 1; hat.visible = false; Object.assign(H, { down: 1, shut: 1, light: 0 }); void room.go("ride", 0); void clearLens(0.7); await hasty(async (go) => { await go(0.55, () => undefined); audio.servo(0.42, true); await go(0.5, (k) => { H.shut = 1 - k; }); audio.servo(0.8, true); await go(0.9, (k) => { H.down = 1 - k; hat.visible = k > 0.7; }); H.down = 0; hat.visible = true; await go(0.5, () => undefined); }); room.rig!.power = 0.35;
}

// --- Putting it together -----------------------------------------------------------------------------------
/** The pictures of the manual, as lines on a sheet 96 by 64. */
const PICS: Record<string, string> = {
  core: "M28 20a20 7 0 1 0 40 0a20 7 0 1 0-40 0M28 20v24a20 7 0 0 0 40 0v-24M28 28a20 7 0 0 0 40 0M28 36a20 7 0 0 0 40 0", seat: "M16 42q16 7 28 2q8-3 12-15l8-20q2-5 6-3t1 7l-8 26q-3 10-12 13q-18 5-34-2q-5-5-1-8z", column: "M54 57C22 60 14 34 30 23M27 12l22 8l-5 13l-22-8zM52 21l8 3", pedals: "M14 54h68M27 54l-5-24h12l3 24M45 54l-2-28h11l1 28M64 54l-2-26h11l3 26",
  tail: "M26 57q18 4 30-8t8-26q-4-14-20-15q-10 0-14 8", wheel: "M48 7a25 25 0 1 0 .1 0zM48 26a6 6 0 1 0 .1 0zM24 32h18M54 32h18M48 38v18", helmet: "M23 41c-3-20 9-32 27-32s28 13 25 31c-1 7-4 9-11 9H41l-15-2zM25 30l32-2c5 0 6 5 5 11H27", blank: "",
};
function manual(): { root: HTMLElement; show(s: Step | null, n: number): void } {
  const pic = svg("svg", { viewBox: "0 0 96 64", "aria-hidden": "true" }, svg("path", {})), line = el("p", { "aria-live": "polite" }), dots = el("ol", { "aria-hidden": "true" }, ...STEPS.map(() => el("li", {}))), head = el("small", {});
  return { root: el("aside", { class: "manual" }, el("header", {}, el("b", {}, "SRL 21"), head), pic as unknown as HTMLElement, line, dots), show(s, n) { text(head, s ? `Picture ${STEPS.indexOf(s) + 1} of 7` : "Picture 8 of 7"); pic.firstElementChild!.setAttribute("d", PICS[s?.id ?? "blank"]!); pic.classList.toggle("bones", s?.id === "tail"); text(line, s?.text ?? "This page has been left blank. It knows what to do."); [...dots.children].forEach((d, i) => { d.className = i < n ? "on" : ""; }); } };
}
/** Seven parts lie on the floor. You take one, and then the place where it goes. */
async function assemble(room: Room): Promise<void> {
  const R = room.rig!, on: string[] = [], P = pins(), M = manual(), at = (v: { x: number; y: number; z: number }) => inside(room.spot([v.x, v.y, v.z])); let held: Step | null = null, busy = false, wrong = 0, end!: () => void, L!: Layer, alone = false; const done = new Promise<void>((r) => { end = r; }), heat = (s: Step | null, h: boolean): void => { if (s) R.parts.get(s.id)!.hot = h; }, hold = (s: Step | null, h: boolean): void => { if (s) R.parts.get(s.id)!.held = h; };
  const paint = (focus: string | boolean = true): void => { const left = STEPS.filter((s) => !on.includes(s.id)); M.show(nextStep(on), on.length); P.set(held ? left.map((q): Pin => ({ id: `to-${q.id}`, name: q.where, at: () => at(R.home(q.id)), use: () => void fit(q) })) : left.map((s): Pin => ({ id: s.id, name: s.what, at: () => at(R.at(s.id)), over: (h) => heat(s, h), use: () => take(s) })), focus); };
  const take = (s: Step): void => { if (busy) return; if (!ready(s, on)) { audio.ui("bad"); void you("There's nothing to put it on yet."); return; } audio.ui("type"); held = s; hold(s, true); L.root.classList.add("hold"); paint(); };
  const mount = async (s: Step): Promise<void> => { heat(s, false); R.mount(s.id as Part); audio.ui("move"); await seconds(0.92); audio.clank(0.35); audio.thud(); on.push(s.id); };
  const fit = async (q: Step): Promise<void> => { if (busy || !held) return; const s = held; held = null; L.root.classList.remove("hold"); if (q !== s) { hold(s, false); audio.ui("bad"); void you(NOPE[wrong++ % NOPE.length]!); paint(s.id); return; } busy = true; P.set([]); await mount(s); busy = false; if (alone) return; if (on.length === STEPS.length) { end(); return; } if (s.click) void you(s.click); paint(); };
  const itself = async (): Promise<void> => { if (alone) return; alone = true; L.root.querySelector(".row-nav")?.remove(); hold(held, false); held = null; L.root.classList.remove("hold"); P.set([]); while (busy) await seconds(0.05); for (const s of STEPS) if (!on.includes(s.id)) { M.show(s, on.length); await mount(s); } end(); };
  L = layer("chore building", P.root, M.root, el("nav", { class: "row-nav" }, button("Let it build itself", () => void itself(), { class: "btn quiet back" }))); L.back = () => { if (held && !busy) { const s = held; hold(s, false); held = null; L.root.classList.remove("hold"); paint(s.id); } }; paint(); await done; M.show(null, STEPS.length); P.set([]); L.root.querySelector(".row-nav")?.remove(); R.power = 1; audio.drone(true); await seconds(0.4); audio.three(0.1); await room.go("rig", 2); await seconds(0.8); L.close(); P.stop();
}
/** What you have to press never lies outside the picture. */
const inside = (p: [number, number] | null): [number, number] | null => p && [Math.max(0.05, Math.min(0.95, p[0])), Math.max(0.08, Math.min(0.92, p[1]))];
/** One thing in the room that you can press. */
const press = (room: Room, name: string, where: () => [number, number] | null, more: HTMLElement | null = null): Promise<void> => { const P = pins(); void room; return ask<void>((done) => { P.set([{ id: "it", name, at: () => inside(where()), use: () => done() }], true); return layer("chore only", P.root, more); }).then(() => P.stop()); };
/** The first parcel. `late`: somebody raced for a while before the league thought of a chair. */
export async function delivery(late: boolean): Promise<void> {
  audio.score("room"); const c = C(), car = wheelOf(c.stage), room = await cover(late ? "" : "The next evening. Twenty to eight.", () => { const r = bedroom(); r.shelf(); r.deliver(true, "SEAT 21", `For ${nameOf()}. One box. Do not bend.`); r.light = r.work = true; void r.go("back", 0); return r; });
  void clearLens(1.6); await seconds(0.6); if (late) await narrate("w_box"); else { audio.knock(); await narrate("m_parcel"); } await room.go("build", 1.9); await press(room, "Open the box", () => room.spot([0.85, 0.64, 0.3]));
  const B = room.crate!, R = room.stand([], [], car); R.power = R.wake = 0; audio.slide(true); let fell = 0; await hasty((go) => go(2.5, (k) => { B.open = k; const n = [0.68, 0.73, 0.78, 0.83].filter((x) => k > x).length; if (n > fell) { fell = n; audio.thud(); } })); for (const s of STEPS) { R.spill(s.id); audio.tock(); await seconds(0.13); } await seconds(0.5);
  await assemble(room); c.kit = [...WHOLE, `wheel:${car}`]; c.parcels = c.parcels.filter((x) => !x.startsWith("wheel:")); persist(true); if (!c.seen.includes("box")) { c.seen.push("box"); send("box"); } await you("You look for the plug. There isn't one."); audio.knock(); await narrate("d_hum"); await tween(0.3, (k) => { engine.post.state.fade = k; }); room.unbox(); room.work = false; await seconds(0.25); void clearLens(0.5); void you("The box goes under the bed. It doesn't fit. You push harder."); await seconds(1.6);
}
/** The first time you do it all yourself: sit down, and take the helmet. */
async function firstSeat(room: Room): Promise<void> { room.light = true; void room.go("rig", 1.6); await press(room, "Sit down", () => room.spot([0.85, 0.72, 0.9])); audio.ui("move"); room.light = false; await room.go("ride", 2.2); room.rig!.lean.set(0.02, 0, -0.015); audio.thud(); await narrate("w_rig"); await press(room, "Put the helmet on", () => [0.5, 0.17]); void narrate("w_dark"); await seconds(1.3); await helmetOn(room, 1.5); }

/** A small box has come: the wheel of a new car, or something Gus has built. */
export async function unpack(room: Room, id: string): Promise<void> {
  const c = C(), x = extra(id), car = id.startsWith("wheel:") ? id.slice(6) : "", R = room.rig; if (!R) return; const B = room.deliver(false, car ? "WHEEL" : "GUS", car ? `${label(id)}. This side up.` : `${label(id)}. Not a toy. Well.`); room.light = room.work = true; R.power = 0.6; void room.go("box", 1.8); audio.knock(); await narrate("m_box"); await press(room, "Open it", () => room.spot([0.23, 0.36, 0.45]));
  audio.slide(true); let fell = 0; await hasty((go) => go(1.5, (k) => { B.open = k; const n = [0.68, 0.73, 0.78, 0.83].filter((q) => k > q).length; if (n > fell) { fell = n; audio.tock(); } })); const part = (car ? "wheel" : id) as Part; if (car) { audio.ui("move"); await R.change(car); } else R.spill(part); audio.tock(); await seconds(0.7);
  const v = (q: { x: number; y: number; z: number }) => room.spot([q.x, q.y, q.z]); await press(room, label(id), () => v(R.at(part))); audio.ui("type"); R.parts.get(part)!.held = true; await press(room, car ? "On the neck" : x!.where, () => v(R.home(part))); R.mount(part); audio.ui("move"); await seconds(0.95); audio.clank(0.4); audio.thud(); R.power = 1;
  c.parcels = c.parcels.filter((p) => p !== id); if (car) c.kit = [...c.kit.filter((k) => !k.startsWith("wheel:")), id]; else c.kit.push(id); c.mem.push(`new:${car ? "wheel" : id}`); persist(true); room.unbox(); await you(car ? (wheelSays[car] ?? "") : `${x!.click} ${x!.feel}`); R.power = 0.35; room.light = room.work = false;
}
/** Everything that waits in a box, one after the other. */
export async function parcels(room: Room): Promise<void> { for (const id of [...C().parcels]) await unpack(room, id); }
/** What the league sends when you go up. */
export const sendWheel = (stage: number): void => { const c = C(), id = `wheel:${wheelOf(stage)}`; if (built(c.kit) && !c.parcels.includes(id)) c.parcels = [...c.parcels.filter((x) => !x.startsWith("wheel:")), id]; };
/** What Tilda says about something new on it, the first time you drive with it. */
export function newOnIt(): ("e_wheel" | "e_shaker" | "e_belts" | "e_wind" | "e_legs") | null { const c = C(), m = c.mem.find((x) => x.startsWith("new:")); if (!m) return null; c.mem = c.mem.filter((x) => x !== m); persist(); return `e_${m.slice(4)}` as "e_wheel"; }
