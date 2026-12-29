/** Who you are: face, helmet, colours, number. Everything changes on the models while you choose. */
import { DESIGNS, FINISHES, PATTERNS, VISORS } from "../gfx/looks.ts";
import { BUILDS, EYES, FACES, STYLES } from "../gfx/people.ts";
import { portrait as shoot } from "../gfx/portrait.ts";
import { figureOf, type Focus, lookOf } from "../gfx/showroom.ts";
import { type Driver, persist, save } from "../store.ts";
import { clear, el } from "../ui/dom.ts";
import { ask, backButton, button, layer, pick, swatches } from "../ui/kit.ts";
import { panel } from "../ui/panel.ts";
import { showroom } from "./app.ts";
import { bodyRow } from "./bodies.ts";
import { series } from "../slots.ts";

const HELMETS = ["#fcf551", "#75e8f1", "#d35faa", "#5cc2b0", "#9082f7", "#ff6a2b", "#e9e6df", "#8c1410", "#10285a", "#101219"];
const PAINT = ["#101219", "#e9e6df", "#8c1410", "#10285a", "#0f4a43", "#40249a", "#7e1d6d", "#d9d23a", "#75e8f1", "#d35faa", "#fcf551", "#ff6a2b"];
const SKIN = ["#f1c9a5", "#e0a983", "#c98f6b", "#a56a45", "#7b4a2d", "#4d2d1c"], HAIR = ["#1a1310", "#4a2d1a", "#8a5a2b", "#d9b36a", "#b0402a", "#d9d6d0", "#d35faa", "#5cc2b0"];
/** Colour sets that sit well together: base, second, third, helmet, helmet stripe. */
const SETS = ["#101219 #75e8f1 #d35faa #fcf551 #d35faa", "#e9e6df #8c1410 #101219 #e9e6df #8c1410", "#10285a #fcf551 #e9e6df #fcf551 #10285a", "#0f4a43 #d9d23a #e9e6df #0f4a43 #d9d23a", "#40249a #ff6a2b #e9e6df #ff6a2b #40249a", "#8c1410 #e9e6df #fcf551 #8c1410 #e9e6df", "#e9e6df #d35faa #40249a #d35faa #e9e6df", "#101219 #ff6a2b #e9e6df #101219 #ff6a2b", "#75e8f1 #10285a #e9e6df #75e8f1 #10285a", "#7e1d6d #75e8f1 #e9e6df #7e1d6d #75e8f1", "#d9d23a #101219 #8c1410 #101219 #d9d23a", "#e9e6df #0f4a43 #ff6a2b #0f4a43 #ff6a2b"].map((s) => s.split(" ") as [string, string, string, string, string]);

/** A photograph of a driver. Used on the account box, the app and the call. */
export const portrait = (c: HTMLCanvasElement, d: Driver = save.driver): HTMLCanvasElement => shoot(c, d, lookOf(d), figureOf(d));

type Tab = "you" | "helmet" | "colours"; const VIEW: Record<Tab, Focus> = { you: "face", helmet: "helmet", colours: "car" };
/** The rows about the person: name, pronoun, face, skin, eyes, hair, build. `see` is told what somebody should look at now. */
function person(d: Driver, name: HTMLElement, up: () => void, see: (f: Focus) => void): { rows: HTMLElement[]; faces: HTMLCanvasElement[]; thumbs: () => void; stop: () => void } {
  const faces: HTMLCanvasElement[] = [], grid = el("div", { class: "faces", role: "group", "aria-label": "Face" }); let timer = 0; const stop = (): void => clearTimeout(timer), thumbs = () => { clearTimeout(timer); timer = window.setTimeout(() => faces.forEach((c, i) => { if (c.isConnected) shoot(c, d, lookOf(d), { ...figureOf(d), face: i }, true); }), 350); };
  for (let i = 0; i < FACES; i++) { const c = el("canvas", { width: 168, height: 168, "aria-hidden": "true" }), b = el("button", { type: "button", "aria-label": `Face ${i + 1}`, "aria-pressed": String(d.face === i) }, c); faces.push(c); b.addEventListener("click", () => { d.face = i; for (const x of grid.children) x.setAttribute("aria-pressed", String(x === b)); see("face"); up(); }); grid.append(b); } thumbs();
  return { faces, thumbs, stop, rows: [el("label", { class: "field" }, "Name", name), pick("Call me", d.pronoun, [["they", "They"], ["she", "She"], ["he", "He"]], (v) => { d.pronoun = v; up(); }), grid, swatches("Skin", d.skin, (v) => { d.skin = v; up(); thumbs(); }, SKIN), swatches("Eyes", EYES[d.eyes] ?? EYES[0]!, (v) => { d.eyes = Math.max(0, EYES.indexOf(v)); see("face"); up(); }, EYES, false), pick("Hair", d.style, STYLES.map((s, i) => [i, s.name] as const), (v) => { d.style = v; see("face"); up(); thumbs(); }), swatches("Hair colour", d.hair, (v) => { d.hair = v; up(); thumbs(); }, HAIR), pick("Build", d.build, BUILDS.map((t, i) => [i, t] as const), (v) => { d.build = v; see("driver"); up(); })] };
}
const nameField = (d: Driver): HTMLInputElement => { const name = el("input", { type: "text", maxlength: "20", autocomplete: "off", spellcheck: "false", placeholder: "What do people call you?", "aria-label": "Driver name" }); name.value = d.name; name.addEventListener("input", () => { d.name = name.value; name.classList.remove("miss"); }); return name; };
/** A name the way it is kept: no blanks around it, not too long. */
const tidy = (s: string): string => s.trim().replace(/\s+/g, " ").slice(0, 20);
/** Somebody has asked you who you are and waits for the answer. `asked` stands above it, in their words. */
export const whoAreYou = (asked: HTMLElement): Promise<void> => ask<void>((done) => {
  const d = save.driver, name = nameField(d), me = el("canvas", { width: 304, height: 304, class: "portrait", "aria-hidden": "true" }), show = (): void => { portrait(me, d); persist(); }, P = person(d, name, show, () => undefined), [field, call, ...rest] = P.rows; show();
  const fin = (): void => { d.name = tidy(name.value); if (!d.name) { name.focus(); name.classList.add("miss"); return; } P.stop(); persist(true); done(); }; name.addEventListener("keydown", (e) => { /* The keyboard on a touchscreen sends no code. */ if (e.key !== "Enter" || e.isComposing) return; e.preventDefault(); e.stopPropagation(); fin(); });
  const l = panel("k-you", asked, el("div", { class: "scroll set-body", tabindex: "-1" }, el("div", { class: "who" }, me, el("div", {}, field!, call!)), ...rest), el("nav", { class: "row-nav" }, button("That's me", fin, { class: "btn main" }))); l.back = () => undefined; return l;
});
/** `first`: the page asks instead of offering a way back. `tab` and `car`: what it opens with. */
export function driver(first = false, tab: Tab = "you", car = "", head = "Who is driving?"): Promise<boolean> {
  const room = showroom(); room.toLogo(); room.toMenu(); room.side = 1.55; room.zoom = 1.22; if (car) room.setCar(car);
  return ask<boolean>((done) => {
    const d = save.driver, body = el("div", { class: "scroll set-body" }), views = el("div", { class: "seg views", role: "group", "aria-label": "View" }), tabs = el("div", { class: "tabs", role: "tablist" }); let P: ReturnType<typeof person> | null = null;
    const up = () => { room.relook(); persist(); };
    const look = (f: Focus) => { room.watch(f); for (const b of views.children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.v === f)); };
    for (const [f, t] of [["face", "Face"], ["driver", "Suit"], ["helmet", "Helmet"], ["car", car === "kart" ? "Kart" : "Car"]] as const) { const b = el("button", { type: "button", "data-v": f }, t); b.addEventListener("click", () => look(f)); views.append(b); }
    const number = () => { const n = el("input", { type: "number", min: "1", max: "99", "aria-label": "Race number" }), set = (v: number) => { d.num = Math.max(1, Math.min(99, Math.round(v) || 27)); n.value = String(d.num); up(); }; n.value = String(d.num); n.addEventListener("input", () => { if (n.valueAsNumber >= 1 && n.valueAsNumber <= 99) { d.num = Math.round(n.valueAsNumber); up(); } }); n.addEventListener("change", () => set(n.valueAsNumber)); return el("div", { class: "row wide num" }, el("span", {}, "Number"), el("div", { class: "stepper" }, button("−", () => set(d.num <= 1 ? 99 : d.num - 1)), n, button("+", () => set(d.num >= 99 ? 1 : d.num + 1)))); };
    const name = nameField(d); let typing = 0; name.addEventListener("input", () => { clearTimeout(typing); typing = window.setTimeout(up, 250); });
    const list = <T extends string>(a: readonly T[]) => a.map((t, i) => [i, t] as const);
    const paint = (t: Tab) => {
      tab = t; P?.stop(); clear(body); for (const b of tabs.children) b.setAttribute("aria-selected", String((b as HTMLElement).dataset.v === t)); look(VIEW[t]);
      if (t === "you") {
        P = person(d, name, up, look); body.append(...P.rows);
      } else if (t === "helmet") body.append(pick("Design", d.design, list(DESIGNS), (v) => { d.design = v; up(); }), swatches("Base", d.helmet, (v) => { d.helmet = v; up(); }, HELMETS), swatches("Pattern", d.helmet2, (v) => { d.helmet2 = v; up(); }, HELMETS), swatches("Lines", d.c, (v) => { d.c = v; up(); }, PAINT), pick("Visor", d.visor, list(VISORS), (v) => { d.visor = v; up(); }), pick("Finish", d.finish, list(FINISHES), (v) => { d.finish = v; up(); }), number());
      else {
        const sets = el("div", { class: "sets", role: "group", "aria-label": "Colour sets" }); for (const s of SETS) { const b = el("button", { type: "button", "aria-label": "Colour set" }, ...s.slice(0, 3).map((q) => el("i", { style: { background: q } }))); b.addEventListener("click", () => { [d.a, d.b, d.c, d.helmet, d.helmet2] = s; up(); const y = body.scrollTop; paint("colours"); body.scrollTop = y; }); sets.append(b); }
        const skin = bodyRow(up), now = room.car === "formula-oval" ? "formula" : room.car; skin.show(now);
        if (car === "kart") body.append(number()); else body.append(pick("Class", now, series().map((s) => [s.rounds.at(-1)!.car, s.short] as const), (v) => { room.setCar(v); room.present(); skin.show(v); look("car"); }), skin.root, number()); body.append(pick("Pattern", d.pattern, list(PATTERNS), (v) => { d.pattern = v; up(); }), swatches("Base", d.a, (v) => { d.a = v; up(); }, PAINT), swatches("Second", d.b, (v) => { d.b = v; up(); }, PAINT), swatches("Third", d.c, (v) => { d.c = v; up(); }, PAINT), pick("Finish", d.finish, list(FINISHES), (v) => { d.finish = v; up(); }), el("div", { class: "row wide" }, el("span", {}, "Ready-made", el("small", {}, "Sets the helmet too")), sets));
      }
    };
    for (const [v, t] of [["you", "You"], ["helmet", "Helmet"], ["colours", car === "kart" ? "Suit and kart" : "Suit and car"]] as const) { const b = el("button", { type: "button", role: "tab", "data-v": v }, t); b.addEventListener("click", () => paint(v)); tabs.append(b); }
    const fin = (ok: boolean) => { d.name = tidy(name.value); if (ok && !d.name) { if (tab !== "you") paint("you"); name.focus(); name.classList.add("miss"); return; } P?.stop(); room.watch("car"); room.side = 1; room.zoom = 1; room.relook(); persist(true); done(ok); };
    paint(tab); const l = layer("sheet left driver", el("header", {}, el("h1", {}, first ? head : "Your driver"), first ? null : backButton(() => fin(true))), tabs, body, el("nav", { class: "row-nav" }, button(first ? "That's me" : "Done", () => fin(true), { class: "btn main" }), first && !car ? button("Not yet", () => fin(false), { class: "btn quiet back" }) : null), views); l.back = () => fin(!first || !!car); return l;
  });
}
