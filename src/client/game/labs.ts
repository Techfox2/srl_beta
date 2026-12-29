/** TFX Labs: who makes this game, and a box for bugs, ideas and praise. The fox that opens it stands in the main menu and in every pause menu. The makers find on the same page what came in. */
import { WORDS, type Word } from "../../sim/net.ts";
import { audio } from "../audio/audio.ts";
import { small } from "../device.ts";
import { bestDevice } from "../input.ts";
import { machine, reachable, tell, told } from "../feedback.ts";
import { browser, build, chapter, drive, moment } from "../scene.ts";
import { save } from "../store.ts";
import { troubles } from "../trouble.ts";
import "../ui/labs.css";
import { clear, el, text } from "../ui/dom.ts";
import { ask, backButton, button, copy, corner, layer, pick, type Layer } from "../ui/kit.ts";
import { nameOf, showroom } from "./app.ts";

/** Whoever of the makers wants to stand here by name. This file is open to everybody, so that is for each of them to decide. */
const MAKERS: readonly { name: string; does: string }[] = [];
/** What it is about, and what the empty box asks then. */
const ABOUT: Record<Word["about"], readonly [name: string, asks: string]> = { broken: ["Something is broken", "What happened, and what did you expect instead?"], idea: ["An idea", "What would make you stay for one more race?"], good: ["Something good", "What should never change?"] };
/** Words that are not sent yet. They are still there when somebody comes back to the page. */
const draft: { about: Word["about"]; text: string } = { about: "broken", text: "" };

/** What goes along with the words, so that the bug can be found again. It is on the page before anything is sent. */
const along = (): string => { const n = audio.now, l = audio.last; return [`Version ${build}`, n ? moment(n.race, n.me) : l ? `in the menus after ${drive(l.on, l.cfg)}` : "in the menus", chapter(save.career), machine(), `${browser(navigator.userAgent)}, ${innerWidth} x ${innerHeight}, ${bestDevice()}`, ...troubles()].join(" | "); };

/** The fox: the same picture and the same words wherever it stands. */
const fox = (open: () => void): HTMLElement => el("button", { type: "button", class: "labs", "aria-label": "TFX Labs. Found a bug? Tell the makers of the game", onclick: open }, el("span", {}, "TFX Labs", el("small", {}, "Found a bug? Tell us")), el("i"));
/** Whether this device has read what the fox is for. That belongs to no career and to no account. */
const KEY = "srl.fox"; let heard = false;
const knows = (): boolean => { try { return heard || !!localStorage.getItem(KEY); } catch { return heard; } }, learnt = (): void => { heard = true; try { localStorage.setItem(KEY, "1"); } catch { /* then it says so again next time */ } };
/** The fox in the corner of the main menu. At the very beginning a note beside it says what it is for, until somebody has read it. */
export function foxBox(open: () => void): Node {
  const f = fox(() => { learnt(); open(); }), both = document.createDocumentFragment(); if (!knows()) {
    const n = el("aside", { class: "labs-note" }, el("i"), el("b", {}, "Found a bug? Press the fox."), el("p", {}, "This is a beta, and you are one of the first at the wheel. If anything breaks or looks wrong, press this button and tell us. You find it here and in every pause menu."), button("Got it", () => { learnt(); n.remove(); f.focus({ preventScroll: true }); }, { class: "btn" })); both.append(n);
  }
  both.append(f); return both;
}
/* In a race it opens over the pause, and Back leads there again. */
corner.pause = () => fox(() => { learnt(); void ask<void>((done) => page(done)); });

/** `made`: what there is to show for it, as numbers and what they count. */
export function labs(made: readonly (readonly [number, string])[]): Promise<void> {
  const s = showroom(); s.toMenu(); s.side = 1.55; s.zoom = 1.22;
  return ask<void>((done) => page(() => { s.side = 1; s.zoom = 1; done(); }, made));
}
/** The page itself. Whoever comes from a race wants to say something, so there the box comes first. */
function page(out: () => void, made?: readonly (readonly [number, string])[]): Layer {
  const box = el("section", { class: "labs-box" }), came = el("section", { class: "labs-came", hidden: true });
  const card = el("section", { class: "labs-card" }, el("div", { class: "labs-logo", role: "img", "aria-label": "tfxlabs" }), el("div", {}, el("h2", {}, "The makers of SRL"), el("p", {}, "Two people build this game. The cars, the circuits, the league and everybody you meet in it come from us."), MAKERS.length ? el("ul", { class: "labs-who" }, ...MAKERS.map((m) => el("li", {}, el("b", {}, m.name), m.does))) : null, made ? el("dl", {}, ...made.map(([n, what]) => el("div", {}, el("dt", {}, what), el("dd", {}, String(n))))) : null));
  write(box, along()); const l = layer(`sheet left labs-page${small() ? " whole" : ""}${made ? "" : " labs-race"}`, el("header", {}, el("h1", {}, "TFX Labs"), backButton(out)), el("div", { class: "scroll labs-body", tabindex: "-1" }, ...(made ? [card, box, came] : [box, card]))); l.back = out;
  if (made) void told().then((rows) => { if (rows && l.root.isConnected) { came.hidden = false; read(came, rows); } }); return l;
}
/** The box. Once something is sent, there is a word of thanks in its place. */
function write(box: HTMLElement, on: string): void {
  const area = el("textarea", { /* On a phone the button below has to be in sight. */ rows: small() ? "2" : "4", maxlength: String(WORDS), "aria-label": "What you think of the game" }), say = el("p", { class: "dim", role: "status" }), quiet = !reachable ? "This version of the game has no line to us. Copy your words and give them to whoever gave you the game." : `From ${save.account || save.driver.name.trim() || "a guest"}.`;
  const send = button(reachable ? "Send it" : "Copy it", () => void go(), { class: "btn main" }), look = (): void => { draft.text = area.value; send.disabled = draft.text.trim().length < 2; }, hint = (): void => { area.placeholder = ABOUT[draft.about][1]; }; area.value = draft.text; area.addEventListener("input", look);
  const go = async (): Promise<void> => {
    if (!reachable) { /* The old way to copy needs a field that holds all of it. */ const all = el("textarea", { class: "labs-all", tabindex: "-1", "aria-hidden": "true" }); all.value = `${draft.text.trim()}\n\n${on}`; box.append(all); copy(all); setTimeout(() => all.remove(), 1500); return; } send.disabled = true; text(say, "On its way."); const r = await tell(draft.about, draft.text.trim(), on); if (r !== "sent") { audio.ui("bad"); text(say, r === "full" ? "That was a lot at once. Give it a few minutes." : "That didn't get through. Your words are still here, so try again later."); look(); return; }
    draft.text = ""; audio.three(0.1); clear(box); const more = button("Write another one", () => { clear(box); write(box, along()); box.querySelector("textarea")!.focus(); }); box.append(el("h2", {}, nameOf() === "driver" ? "Thank you." : `Thank you, ${nameOf()}.`), el("p", {}, "It lies on our desk now. This is how the game gets better."), el("nav", { class: "row-nav" }, more)); more.focus({ preventScroll: true });
  };
  const about = pick("It is about", draft.about, Object.entries(ABOUT).map(([k, [n]]) => [k as Word["about"], n] as const), (v) => { draft.about = v; hint(); }); about.querySelector("button")!.dataset.first = ""; hint(); look(); text(say, quiet);
  box.append(el("h2", {}, "Found a bug? Got an idea?"), el("p", {}, "You see the game with fresh eyes, and we can't any more. What broke? What annoyed you? What did you enjoy? One sentence is enough."), about, area, el("nav", { class: "row-nav" }, send, say), el("p", { class: "labs-along" }, el("b", {}, "This goes along, so that we can find it: "), on));
}
/** What came in, for the makers alone. The server decides who that is. */
function read(came: HTMLElement, rows: Word[]): void {
  const list = el("div"), more = button("Older ones", () => void told(last).then((r) => { if (r) add(r); })); let last = 0;
  const add = (r: Word[]): void => { for (const w of r) { last = w.id; list.append(el("article", {}, el("b", {}, w.name || "Somebody"), el("small", {}, `${new Date(w.at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. ${ABOUT[w.about]?.[0] ?? "Something"}. ${w.guest ? "No account. " : ""}`), el("p", {}, w.text), el("small", { class: "labs-along" }, w.on))); } more.hidden = r.length < 100; };
  came.append(el("h2", {}, "What came in"), rows.length ? list : el("p", { class: "dim" }, "Nothing yet."), more); add(rows);
}
