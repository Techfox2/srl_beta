/** TFX Labs: who makes this game, and a box for what people think of it. The makers find on the same page what came in. */
import { WORDS, type Word } from "../../sim/net.ts";
import { audio } from "../audio/audio.ts";
import { small } from "../device.ts";
import { machine, reachable, tell, told } from "../feedback.ts";
import { save } from "../store.ts";
import { clear, el, text } from "../ui/dom.ts";
import { ask, backButton, button, copy, layer, pick } from "../ui/kit.ts";
import { nameOf, showroom } from "./app.ts";

/** Whoever of the makers wants to stand here by name. This file is open to everybody, so that is for each of them to decide. */
const MAKERS: readonly { name: string; does: string }[] = [];
/** What it is about, and what the empty box asks then. */
const ABOUT: Record<Word["about"], readonly [name: string, asks: string]> = { idea: ["An idea", "What would make you stay for one more race?"], broken: ["Something is broken", "What happened, on which circuit and in which car?"], good: ["Something good", "What should never change?"] };
/** Words that are not sent yet. They are still there when somebody comes back to the page. */
const draft: { about: Word["about"]; text: string } = { about: "idea", text: "" };

/** The fox in the corner of the main menu. */
export const foxBox = (open: () => void): HTMLElement => el("button", { type: "button", class: "labs", "aria-label": "TFX Labs. Who makes this game, and a box for what you think of it", onclick: open }, el("span", {}, "TFX Labs", el("small", {}, "Tell us what you think")), el("i"));
/** `made`: what there is to show for it, as numbers and what they count. */
export function labs(made: readonly (readonly [number, string])[]): Promise<void> {
  const s = showroom(); s.toMenu(); s.side = 1.55; s.zoom = 1.22;
  return ask<void>((done) => {
    const box = el("section", { class: "labs-box" }), came = el("section", { class: "labs-came", hidden: true }), out = (): void => { s.side = 1; s.zoom = 1; done(); };
    const card = el("section", { class: "labs-card" }, el("div", { class: "labs-logo", role: "img", "aria-label": "tfxlabs" }), el("div", {}, el("h2", {}, "The makers of SRL"), el("p", {}, "Two people build this game. The cars, the circuits, the league and everybody you meet in it come from us."), MAKERS.length ? el("ul", { class: "labs-who" }, ...MAKERS.map((m) => el("li", {}, el("b", {}, m.name), m.does))) : null, el("dl", {}, ...made.map(([n, what]) => el("div", {}, el("dt", {}, what), el("dd", {}, String(n)))))));
    write(box); const l = layer(`sheet left labs-page${small() ? " whole" : ""}`, el("header", {}, el("h1", {}, "TFX Labs"), backButton(out)), el("div", { class: "scroll labs-body", tabindex: "-1" }, card, box, came)); l.back = out;
    void told().then((rows) => { if (rows && l.root.isConnected) { came.hidden = false; read(came, rows); } }); return l;
  });
}
/** The box. Once something is sent, there is a word of thanks in its place. */
function write(box: HTMLElement): void {
  const area = el("textarea", { /* On a phone the button below has to be in sight. */ rows: small() ? "2" : "4", maxlength: String(WORDS), "aria-label": "What you think of the game" }), say = el("p", { class: "dim", role: "status" }), quiet = !reachable ? "This version of the game has no line to us. Copy your words and give them to whoever gave you the game." : `From ${save.account || save.driver.name.trim() || "a guest"}. What you play on goes along: ${machine().toLowerCase()}.`;
  const send = button(reachable ? "Send it" : "Copy it", () => void go(), { class: "btn main" }), look = (): void => { draft.text = area.value; send.disabled = draft.text.trim().length < 2; }, hint = (): void => { area.placeholder = ABOUT[draft.about][1]; }; area.value = draft.text; area.addEventListener("input", look);
  const go = async (): Promise<void> => {
    if (!reachable) { copy(area); return; } send.disabled = true; text(say, "On its way."); const r = await tell(draft.about, draft.text.trim()); if (r !== "sent") { audio.ui("bad"); text(say, r === "full" ? "That was a lot at once. Give it a few minutes." : "That didn't get through. Your words are still here, so try again later."); look(); return; }
    draft.text = ""; audio.three(0.1); clear(box); const more = button("Write another one", () => { clear(box); write(box); box.querySelector("textarea")!.focus(); }); box.append(el("h2", {}, nameOf() === "driver" ? "Thank you." : `Thank you, ${nameOf()}.`), el("p", {}, "It lies on our desk now. This is how the game gets better."), el("nav", { class: "row-nav" }, more)); more.focus({ preventScroll: true });
  };
  const about = pick("It is about", draft.about, Object.entries(ABOUT).map(([k, [n]]) => [k as Word["about"], n] as const), (v) => { draft.about = v; hint(); }); about.querySelector("button")!.dataset.first = ""; hint(); look(); text(say, quiet);
  box.append(el("h2", {}, "What do you think of it?"), el("p", {}, "You see the game with fresh eyes, and we can't any more. What did you enjoy? What annoyed you? What is missing? One sentence is enough."), about, area, el("nav", { class: "row-nav" }, send, say));
}
/** What came in, for the makers alone. The server decides who that is. */
function read(came: HTMLElement, rows: Word[]): void {
  const list = el("div"), more = button("Older ones", () => void told(last).then((r) => { if (r) add(r); })); let last = 0;
  const add = (r: Word[]): void => { for (const w of r) { last = w.id; list.append(el("article", {}, el("b", {}, w.name || "Somebody"), el("small", {}, `${new Date(w.at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. ${ABOUT[w.about]?.[0] ?? "Something"}. ${w.guest ? "No account. " : ""}${w.on}`), el("p", {}, w.text))); } more.hidden = r.length < 100; };
  came.append(el("h2", {}, "What came in"), rows.length ? list : el("p", { class: "dim" }, "Nothing yet."), more); add(rows);
}
