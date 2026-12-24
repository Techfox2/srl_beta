/** Your room, when you get up from the desk: things to look at, a bed to lie on, and a tennis ball. */
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import type { Room, View } from "../gfx/room.ts";
import { onNav } from "../input.ts";
import { photos } from "../photos.ts";
import { persist, save } from "../store.ts";
import { el, text } from "../ui/dom.ts";
import { ask, button, layer } from "../ui/kit.ts";
import { type Pin, pins } from "../ui/pins.ts";
import { dev, narrate, seconds } from "./app.ts";
import { thing } from "./attic.ts";
import { icon } from "./feed.ts";
import { send } from "./life.ts";
import { phone, waiting } from "./phone.ts";
import { EXTRAS, wheelName } from "../kit.ts";
import { owns } from "./post.ts";
import { parcels } from "./rig.ts";

const C = () => save.career, seen = (k: string): boolean => C().seen.includes(k), first = (k: string): boolean => { if (seen(k)) return false; C().seen.push(k); persist(); return true; };
let last = performance.now(); /** Somebody is here. The time at the wheel is not idling either, so coming home counts as well. */ export const touch = (): void => { last = performance.now(); };
for (const e of ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(e, touch, { passive: true, capture: true }); onNav(touch);
/** Seconds since anybody has touched anything. */
export const idle = (): number => ((performance.now() - last) / 1000) * (dev.speed > 1 ? dev.speed * 4 : 1);
/** After this long without a sign of life you lie down. */
export const BORED = 300;

/** Goes over to one of your things, with what somebody once said about it. */
export async function lookAt(room: Room, id: string, back = "Back to the desk"): Promise<void> {
  const t = thing(id); if (!t) return; await room.see(id);
  for (;;) {
    const go = await ask<"back" | "next">((done) => { const l = layer("thing-card", el("div", {}, el("h2", {}, t.name), el("p", {}, t.words), el("small", {}, t.by)), el("nav", { class: "row-nav" }, button(back, () => done("back"), { class: "btn main", first: true }), id === "frame" && photos().length > 1 ? button("Another photo", () => done("next")) : null)); l.back = () => done("back"); return l; }); if (go === "back") return;
    const l = photos(), c = C(), was = c.mem.find((x) => x.startsWith("frame:"))?.slice(6) ?? l[0]!.id, i = l.findIndex((p) => p.id === was); c.mem = c.mem.filter((x) => !x.startsWith("frame:")); c.mem.push(`frame:${l[(i + 1) % l.length]!.id}`); persist(); room.again("frame");
  }
}

// --- On the bed ----------------------------------------------------------------------------------------
const record = (): number => Number(C().mem.find((x) => x.startsWith("ball:"))?.slice(5) ?? 0);
/** You lie on your back and throw a tennis ball at the ceiling. `asleep`: nobody was there for five minutes, so it happens by itself until somebody is. */
export async function lieDown(room: Room, asleep = false): Promise<void> {
  audio.score("room"); let hits = 0; const count = el("p", { class: "ball-count", "aria-live": "off" }), say = el("p", { class: "whisper" }, asleep ? "" : "Press to throw. Press again to catch."), show = (): void => text(count, B.auto ? "" : B.row ? `${B.row} in a row${B.best > 0 && record() ? `, best ${Math.max(record(), B.best)}` : ""}` : record() ? `Best ${record()}` : "");
  const B = room.lie((b) => { audio.bounce(b); if (b === "face") { show(); text(say, ["Ow.", "That was your nose.", "It bounces off you. It isn't sorry."][hits++ % 3]!); } if (b === "hand") show(); if (b === "ceiling" && !talking) { if (B.throws === 9 && first("m_ball")) void talk("m_ball"); else if (B.throws === 21 && first("d_ball")) void talk("d_ball"); } }); let talking = false; const talk = async (id: "m_ball" | "d_ball"): Promise<void> => { talking = true; await seconds(0.6); await narrate(id); talking = false; };
  B.auto = asleep; await room.go("lie", 2.4); if (!asleep) touch();
  await ask<void>((done) => {
    const press = (): void => { if (asleep) { done(); return; } const r = B.press(); if (r === "throw") text(say, ""); }, area = el("button", { type: "button", class: "ball-area", "aria-label": "Throw, or catch" }); area.addEventListener("pointerdown", (e) => { e.preventDefault(); press(); }); area.addEventListener("click", (e) => { if ((e as PointerEvent).detail === 0) press(); });
    const l = layer(`lying ${asleep ? "asleep" : ""}`, area, count, say, asleep ? null : button("Get up", () => done(), { class: "btn quiet back" })); l.back = () => done(); if (asleep) { l.nav = () => { done(); return true; }; const up = (): void => { if (idle() < 0.3 * dev.speed * 4) done(); }; const t = setInterval(() => { if (!l.root.isConnected) clearInterval(t); else up(); }, 120); } show(); requestAnimationFrame(() => area.focus({ preventScroll: true })); return l;
  });
  if (!asleep && B.best > record()) { C().mem = C().mem.filter((x) => !x.startsWith("ball:")); C().mem.push(`ball:${B.best}`); persist(true); } audio.hush(); room.up();
}
/** At night the lamp is on while you are up, unless you like it dark. */
const lit = (): boolean => !C().mem.includes("dark");

// --- The rig ---------------------------------------------------------------------------------------------
/** You stand in front of it, sit in it for a while, or look at what somebody scratched into it. */
async function atRig(room: Room): Promise<Go | void> {
  const c = C(), R = room.rig!, told = save.heard.includes("z_15"); await room.go("rig", 1.4); R.power = 1;
  for (;;) {
    const own = EXTRAS.filter((x) => c.kit.includes(x.id)), wheel = c.kit.find((x) => x.startsWith("wheel:"))?.slice(6) ?? "stock", words = own.length ? `${wheelName[wheel]}. ${own.map((x) => x.name).join(", ")}.` : `${wheelName[wheel]}. No screen, no plug, no complaints.`;
    const go = await ask<"back" | "sit" | "arm" | "box">((done) => { const l = layer("thing-card", el("div", {}, el("h2", {}, "Seat 21"), el("p", {}, words), el("small", {}, own.length < EXTRAS.length ? "Gus has more for it. Look under Attic, on the laptop." : "Gus says there is nothing left to add. He has said that before.")), el("nav", { class: "row-nav" }, button("Sit down", () => done("sit"), { class: "btn main", first: true }), c.parcels.length ? button("Open the parcel", () => done("box")) : null, button(told ? "Under the left arm" : "Look underneath", () => done("arm")), button("Back", () => done("back"), { class: "btn quiet back" }))); l.back = () => done("back"); return l; });
    if (go === "back") { R.power = 0.35; return; } if (go === "box") { await parcels(room); await room.go("rig", 1.2); continue; }
    if (go === "arm") { await room.go("arm", 1.5); await narrate({ who: "you", text: told ? "T, 21. It's an old scratch. The line underneath isn't finished." : "Somebody has scratched something under the left arm. A letter and a number.", sec: 3.4 }); if (told && first("t21")) send("t21"); await room.go("rig", 1.3); continue; }
    audio.ui("move"); audio.drone(true); await room.go("ride", 1.7); R.lean.set(0.015, 0, -0.012); const next = await ask<"up" | "drive">((done) => { const l = layer("seated", el("p", {}, first("rig:quiet") ? "It's very quiet in here. You can hear the rain, and something that isn't the rain." : "From here the desk looks small."), el("nav", { class: "row-nav" }, button("Put the helmet on and practise", () => done("drive"), { class: "btn main", first: true }), button("Get up", () => done("up"), { class: "btn quiet back" }))); l.back = () => done("up"); return l; }); R.lean.set(0, 0, 0); if (next === "drive") { first("sat"); return "practice"; } audio.drone(false); await room.go("rig", 1.4);
  }
}

// --- Looking round -------------------------------------------------------------------------------------
type Go = "desk" | "leave" | "practice";
interface Spot { at: [number, number, number]; name: string; /** Lines that take turns, or something that happens. */ say?: () => string[]; go?: () => Promise<Go | void> }
const said = new Map<string, number>(), night = (): boolean => { const h = new Date().getHours(); return h < 6 || h > 19; };
const DOWNSTAIRS = ["Downstairs the television is on. It's your last race. The sound is off, and Dad is doing the engines himself.", "Mum is on the phone. You hear: \"No, sitting down. The whole time. Yes, that is a sport.\"", "Somebody is singing in the kitchen. It's the tyre advert.", "Nothing. Then a drawer. Then another drawer.", "The dishwasher. It has the same rhythm as the third gear at Dustvale."];
/** What there is to see in the street. */
const OUTSIDE = (): string[] => [...(C().begun ? [`There's a new poster at the bus stop. It says ${save.driver.num}. Last week it was perfume.`] : []), ...(seen("wren3") && night() ? ["There's a black car in the side street with its lights off. It was there yesterday."] : []), night() ? "Rain on the glass, and a few windows that are still lit. Everybody there has a reason." : "Rain. The neighbour's car. A pigeon that looks as if it's waiting for somebody.", "The sign on the roof has lost a letter. Nobody ever went up to look for it.", "If you listen for long enough, the rain has corners."];
/** Four ways to stand in this room, and what there is to see each time. */
export async function around(room: Room): Promise<Go> {
  touch(); const own = (...ids: string[]): Record<string, Spot> => Object.fromEntries(ids.filter(owns).map((id) => [id, { at: [0, 0, 0] as [number, number, number], name: thing(id)!.name, go: () => lookAt(room, id, "Back") }]));
  const SIDES: { v: View; spots: Record<string, Spot> }[] = [
    { v: "sit", spots: { laptop: { at: [0.95, 0.93, -1.86], name: "The laptop", go: async () => "desk" }, shelf: { at: [0.6, 1.47, -2.05], name: "The shelf", say: () => [C().stage ? "One for every series you've reached. The first one has fingerprints on it." : "One model car. There's room for five more. You've measured.", "They're the right size if you hold them close to your eye."] }, fern: { at: [1.78, 1.72, -0.75], name: "Fernhallow Park", say: () => ["Fernhallow Park. Four thousand and fifty-six metres. You've driven more of them than you've walked."] }, clothes: { at: [0.05, 0.14, -0.4], name: "Something purple", say: () => ["It's been lying there since the weekend. It has a shape by now.", "Somewhere in there is the other sock."] }, mug: { at: [0.55, 0.88, -1.7], name: "Your mug", say: () => (C().mem.includes("mug") ? ["It's empty. You're sure you'd filled it.", "Yellow. You close the curtain a little."] : ["Yellow. There's a chip in it from the day you learned to throw.", "Cold. It was hot when the race started."]) }, ...own("lava", "helmet", "neon", "start", "bus", "frame", "drawing", "glove", "jumper", "seat") } },
    { v: "window", spots: { window: { at: [-0.95, 1.62, -2.2], name: "Look outside", go: async () => { const l = OUTSIDE(), n = said.get("window") ?? 0, text = l[n % l.length]!; said.set("window", n + 1); audio.ui("move"); await room.go("pane", 1.5); await seconds(0.5); await narrate({ who: "you", text, sec: 1.8 + text.length * 0.05 }); await seconds(0.5); } }, clock: { at: [-0.55, 0.99, -2.08], name: "The clock", say: () => ["It has never been wrong. It has never been sorry about it either.", "You know this clock. It gets slower before a race."] }, ...own("cactus", "gerald", "fish", "fairy") } },
    { v: "bedside", spots: { lamp: { at: [0.25, 2.2, 0.15], name: "The lamp", go: async () => { C().mem = lit() ? [...C().mem, "dark"] : C().mem.filter((x) => x !== "dark"); room.light = lit(); audio.ui("ok"); persist(); } }, bed: { at: [-1.25, 0.72, 0.9], name: "Lie down", go: () => lieDown(room) }, under: { at: [-0.72, 0.12, 1.2], name: "Under the bed", say: () => ["A box of track pieces. An oval, a bridge, half a loop. You were six and you already banked the corners.", "Dust. A coin. A tennis ball, if you ever need a second one."] }, ...own("duvet"), ...(room.rig && C().stage ? { wheels: { at: [-1.76, 1.62, 1.86 - (C().stage - 1) * 0.205] as [number, number, number], name: "Your old wheels", say: () => [C().stage === 1 ? "The stock car wheel. The leather is darker where your hands were." : "One for every series behind you. You could still find the good corners on each of them with your thumbs.", "They hang there and wait for somebody to turn left."] } } : {}) } },
    { v: "back", spots: { ...(room.rig ? { rig: { at: [0.85, 0.95, 0.95] as [number, number, number], name: "The rig", go: () => atRig(room) } } : {}), lamp2: { at: [0.25, 2.2, 0.15], name: "The lamp", go: async () => { C().mem = lit() ? [...C().mem, "dark"] : C().mem.filter((x) => x !== "dark"); room.light = lit(); audio.ui("ok"); persist(); } }, door: { at: [0.9, 1.15, 2.14], name: "Listen at the door", say: () => (seen("door:screw") && !C().mem.includes("found") ? [DOWNSTAIRS[3]!, ...DOWNSTAIRS.filter((_, i) => i !== 3)] : DOWNSTAIRS.filter((_, i) => i !== 3)) }, plant: { at: [0.14, 0.5, 1.93], name: "Water the plant", say: () => ["You water it. It says nothing. You take that as a thank you.", "Still wet. You've been here before tonight."] }, hold: { at: [-0.05, 1.75, 2.15], name: "Hold the line", say: () => ["It came with the wheel. It's good advice for corners. You've tried it on other things."] }, ...(owns("rug") ? own("rug") : { rings: { at: [0.35, 0.02, 0.35] as [number, number, number], name: "The rug", say: () => ["Rings, like a target. You've never once landed in the middle."] } }) } },
  ];
  let side = 0, busy = false; for (const s of SIDES) for (const [id, q] of Object.entries(s.spots)) if (!q.at[0] && !q.at[1]) q.at = room.where(id) ?? q.at; audio.score("room"); room.light = lit();
  const out = await ask<Go>((done) => {
    const P = pins(), words = button("Phone", () => void phone().then(() => paintPhone())), paintPhone = (): void => { const n = waiting(); words.firstElementChild!.textContent = n ? `Phone (${n})` : "Phone"; }; paintPhone();
    const place = (focus?: string | boolean): void => P.set(Object.entries(SIDES[side]!.spots).map(([id, q]): Pin => ({ id, name: q.name, at: () => room.spot(q.at), use: () => void use(id, q) })), focus);
    const turn = async (by: number, focus = true): Promise<void> => { if (busy) return; side = (side + by + SIDES.length) % SIDES.length; place(); audio.ui("move"); await room.go(SIDES[side]!.v, 1.3); if (focus && !busy) place(true); };
    const use = async (id: string, q: Spot): Promise<void> => { if (busy) return; if (q.say) { const l = q.say(), n = said.get(id) ?? 0; said.set(id, n + 1); void narrate({ who: "you", text: l[n % l.length]!, sec: 1.4 + l[n % l.length]!.length * 0.048 }); return; } busy = true; l.root.classList.add("away"); const r = await q.go!(); busy = false; if (!l.root.isConnected) return; if (r) { done(r); return; } l.root.classList.remove("away"); await room.go(SIDES[side]!.v, 1.2); place(id); };
    const arrow = (by: number): HTMLElement => el("button", { type: "button", class: `turn-${by < 0 ? "l" : "r"}`, "aria-label": by < 0 ? "Turn left" : "Turn right", onclick: () => void turn(by, false) }, icon("back"));
    const l = layer("room-layer", P.root, arrow(-1), arrow(1), el("nav", { class: "row-nav" }, button("Open the laptop", () => done("desk"), { class: "btn main", first: true }), words, button("Back to the menu", () => done("leave"), { class: "btn quiet back" }))); place(); void room.go("sit", 1.4);
    const bored = (): void => { if (!l.root.isConnected) { engine.each.delete(bored); P.stop(); return; } if (idle() > BORED && !busy) { busy = true; l.root.classList.add("away"); void lieDown(room, true).then(async () => { l.root.classList.remove("away"); await room.go(SIDES[side]!.v, 1.6); busy = false; }); } }; engine.each.add(bored);
    l.back = () => done("leave"); l.nav = (n) => { if (busy) return true; if (n === "prev" || n === "next") { void turn(n === "next" ? 1 : -1); return true; } return false; }; return l;
  }); room.light = false; return out;
}
