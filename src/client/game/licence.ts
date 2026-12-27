/** The racing licence: the card with your face on it, the tests, and what the examiner says afterwards. It belongs to an account, and the league keeps it. */
import { STAGES } from "../../sim/career.ts";
import { CLASSES, covers, LETTERS, letterOf, MARKS, MOST, newLicence, testsFor, topTier, wanted, type Licence, type Test, type Verdict } from "../../sim/licence.ts";
import { hashString, rng } from "../../sim/math.ts";
import { TIERS } from "../../sim/net.ts";
import { audio, line, type Line } from "../audio/audio.ts";
import { worn } from "../audio/said.ts";
import { small } from "../device.ts";
import { initiated, reached } from "../slots.ts";
import { save } from "../store.ts";
import { clear, el, svg } from "../ui/dom.ts";
import { ask, backButton, button, layer, type Layer } from "../ui/kit.ts";
import { narrate, showroom } from "./app.ts";
import { mapSvg, specFor } from "./circuits.ts";
import { portrait } from "./driver.ts";
import { inUnits, scale, TASK } from "./exam.ts";

/** The classes on the form. */
const listed = (): readonly string[] => CLASSES.filter((c) => c !== "zenith" || initiated());
const nameOfClass = (cls: string): string => STAGES[CLASSES.indexOf(cls)]!.short, plural = (n: number, a: string, b = `${a}s`): string => `${n === 1 ? "one" : n} ${n === 1 ? a : b}`;
/** The licence as it was last seen. Null when there is none: it belongs to an account, and the league keeps it. */
export const known = (): Licence | null => (save.account ? (save.card ?? newLicence()) : null);
/** Tests passed in the class that is nearest to being complete. */
const done3 = (l: Licence): number => Math.max(...CLASSES.map((c) => testsFor(c).filter((t) => l.tests[t.id]).length));
/** For the menu, in a few words. */
export function licenceLine(): string { const l = known(); if (!l) return "Not created yet"; const k = letterOf(l), n = CLASSES.filter((c) => covers(l, c)).length; return l.held ? "Suspended. One test in traffic brings it back" : k ? `Class ${LETTERS[k]}, ${n} of ${Math.max(n, listed().length)} cars` : `Not initialized, ${done3(l)} of 3 tests`; }
/** The licence as a small card for the corner of the menu, below the driver. */
export const licenceBox = (open: () => void): HTMLElement => { const l = known(), k = l ? letterOf(l) : 0; return el("button", { type: "button", class: `li-box${l?.held ? " held" : ""}`, onclick: open }, el("i", { "aria-hidden": "true" }, LETTERS[k] || "–"), el("span", {}, "Racing licence", el("small", {}, licenceLine()))); };
/** What the next letter wants. */
function nextLine(l: Licence): string {
  if (l.held) return `${MOST} penalty points. Pass a test in traffic, in any car, and you get the licence back.`; const w = wanted(l); if (!w) return "The highest there is. The Steward knows you by name.";
  const raw = !letterOf(l) ? "Your licence is created, but not initialized. Pass the three tests of one car, and it is valid. " : "", need = [w.classes ? `${w.letter === 1 ? "all three tests of" : "the tests of"} ${plural(w.classes, w.letter === 1 ? "class" : "more class", w.letter === 1 ? "classes" : "more classes")}` : "", w.clean ? plural(w.clean, "clean race") : "", w.merits ? `merit in ${plural(w.merits, "more test")}` : ""].filter(Boolean); if (raw && w.letter === 1) return raw.trim(); return `${raw}For ${w.letter > 3 ? "an" : "a"} ${LETTERS[w.letter]}: ${need.length > 1 ? `${need.slice(0, -1).join(", ")} and ${need.at(-1)}` : need[0]}.`;
}

// --- The card ------------------------------------------------------------------------------------------
const INK = ["#fcf551", "#75e8f1", "#d35faa"];
/** Fine lines, as on a banknote. */
function lines(): SVGElement {
  const g: SVGElement[] = []; for (let k = 0; k < 27; k++) { let d = ""; for (let x = 0; x <= 160; x += 4) { const y = 46 + (k - 13) * 1.5 + Math.sin(x * 0.045 + k * 0.09) * (17 - Math.abs(k - 13) * 0.4) + Math.sin(x * 0.13 - k * 0.16) * 5; d += `${x ? "L" : "M"}${x} ${y.toFixed(1)}`; } g.push(svg("path", { d, stroke: INK[Math.floor(k / 9)]!, opacity: 0.32 })); }
  for (let k = 0; k < 14; k++) { let d = ""; for (let i = 0; i <= 120; i++) { const a = (i / 120) * Math.PI * 2, r = 16 + 7.5 * Math.sin(a * 8 + k * 0.45) + k * 0.35; d += `${i ? "L" : "M"}${(131 + Math.cos(a) * r).toFixed(1)} ${(46 + Math.sin(a) * r).toFixed(1)}`; } g.push(svg("path", { d: `${d}Z`, stroke: INK[k % 3]!, opacity: 0.3 })); }
  return svg("svg", { viewBox: "0 0 160 101", class: "li-lines", "aria-hidden": "true", preserveAspectRatio: "xMidYMid slice" }, ...g);
}
/** Everybody signs differently, and always the same way. Nobody can remember having done it. */
function signature(name: string): SVGElement {
  const r = rng(hashString(name)), L = [...(name.replace(/[^\p{L} ]/gu, "").trim() || "Nobody")].slice(0, 15), f = (v: number) => v.toFixed(1); let d = "M3 25", w = 3; const go = (...p: number[]) => { d += `c${p.map(f).join(" ")}`; w += p.at(-2)!; };
  L.forEach((c, i) => {
    const k = 0.8 + r() * 0.45; if (c === " ") { go(2, 1, 5, 1, 7, 0); return; } if (!i || L[i - 1] === " ") { go(2, -9 * k, 5, -21 * k, 9, -20); go(5, 1, -3, 13, -6, 20); go(3, -4, 6, -6, 9 * k, 0); return; }
    if (/[bdfhklt]/i.test(c)) { go(1, -4, 3 * k, -16 * k, 4 * k, -16); go(1, 0, -1.5, 10, -1, 16); } else if (/[gjpqyz]/i.test(c)) { go(1, -4, 3, -5, 4 * k, -1); go(1, 5, 0, 13 * k, -3, 13); go(-3, 0, 2, -9, 5, -12); } else { go(1, -4 * k, 2.6, -6 * k, 3.6 * k, -1.5); go(0.4, 1.6, 1.4, 1.8, 2.4, 1.5); }
  });
  go(7, -3, 16, -5, 24, -1); d += `c-20 3 ${f(-w * 0.6)} 4 ${f(-w * 0.8)} 7`; return svg("svg", { viewBox: `0 0 ${f(w + 6)} 42`, class: "li-sign", "aria-hidden": "true" }, svg("path", { d }));
}
/** The licence as something you could hold in your hand. Without one, the form it is printed on. */
export function cardOf(l: Licence | null, name: string): HTMLElement {
  if (!l) return el("div", { class: "li-fit" }, el("div", { class: "li-card l0 blank", role: "img", "aria-label": "Racing licence, not created yet" }, lines(), el("div", { class: "li-head" }, el("span", { class: "mini-logo" }, "SRL"), el("b", {}, "Racing licence")), el("div", { class: "li-face" }), el("div", { class: "li-who" }, el("i"), el("i"), el("i")), el("div", { class: "li-letter" }, el("b", {}, "–")), el("ul", { class: "li-classes" }, ...listed().map((c) => el("li", {}, nameOfClass(c)))), el("em", { class: "li-stamp" }, "Not created yet")));
  const k = letterOf(l), d = save.driver; return el("div", { class: "li-fit" }, el("div", { class: `li-card l${k}${l.held ? " held" : ""}${k ? "" : " raw"}`, role: "img", "aria-label": `Racing licence of ${name}. ${k ? `Class ${LETTERS[k]}` : "Not initialized"}, ${l.pen} penalty points${l.held ? ", suspended" : ""}` }, lines(),
    el("div", { class: "li-head" }, el("span", { class: "mini-logo" }, "SRL"), el("b", {}, "Racing licence"), el("small", {}, "Kept by the league")),
    portrait(el("canvas", { width: 300, height: 300, class: "li-face", "aria-hidden": "true" })),
    el("div", { class: "li-who" }, el("b", {}, name), el("span", {}, `No. ${d.num}`), signature(name)),
    el("div", { class: "li-letter" }, el("b", {}, LETTERS[k] || "–"), k ? el("small", {}, `up to ${TIERS[topTier(k)]}`) : null),
    el("ul", { class: "li-classes" }, ...listed().map((c) => el("li", { class: covers(l, c) ? "on" : "" }, nameOfClass(c)))),
    el("div", { class: "li-pen" }, el("span", {}, ...Array.from({ length: MOST }, (_, i) => el("i", { class: i < l.pen ? "on" : "" }))), el("small", {}, l.pen ? `${l.pen} of ${MOST} penalty points` : "No penalty points"), el("small", {}, l.clean === 1 ? "1 clean race" : `${l.clean} clean races`)), l.held ? el("em", { class: "li-stamp" }, "Suspended") : k ? null : el("em", { class: "li-stamp" }, "Not initialized")));
}

// --- The page ------------------------------------------------------------------------------------------
export interface Shelf { get: () => Licence; name: () => string; /** Under the card: what this licence is good for. */ note?: string; act?: HTMLElement | null; /** Missing when there is nobody to watch a test. */ take?: (T: Test) => void; out: () => void }
const pips = (g: number): HTMLElement => el("span", { class: "li-pips", "aria-hidden": "true" }, ...[1, 2, 3].map((i) => el("i", { class: i <= g ? "on" : "" })));
export function licencePage(o: Shelf): { layer: Layer; paint: () => void } {
  const s = showroom(); s.toMenu(); s.side = 1.55; s.zoom = 1.22; const open = listed().filter((c) => reached(c)); s.setCar(open.find((c) => !covers(o.get(), c)) ?? open.at(-1) ?? "stock"); const top = el("div", { class: "li-top" }), list = el("div", { class: "li-list" }); let was = "";
  const l = layer(`sheet left li-page${small() ? " whole" : ""}`, el("header", {}, el("h1", {}, "Racing licence"), el("div", { class: "row-nav" }, o.act ?? null, backButton(o.out))), el("div", { class: "scroll set-body li-body", tabindex: "-1" }, top, list)); l.back = o.out;
  const paint = (): void => {
    const L = o.get(), key = JSON.stringify([L, o.name()]); if (key === was) return; was = key; const at = (document.activeElement as HTMLElement | null)?.dataset.k; clear(top); clear(list); top.append(cardOf(L, o.name()), el("div", { class: "li-next" }, el("p", {}, o.take ? nextLine(L) : o.note), o.take && o.note ? el("p", { class: "dim" }, o.note) : null)); let first = true;
    for (const c of listed()) {
      const ok = reached(c), mine = covers(L, c); list.append(el("div", { class: `li-row${ok ? "" : " locked"}${mine ? " mine" : ""}` }, el("b", {}, nameOfClass(c)), ...(ok ? testsFor(c).map((T) => { const g = L.tests[T.id] ?? 0, b = el("button", { type: "button", class: `li-test g${g}`, disabled: !o.take, "data-k": T.id, "aria-label": `${nameOfClass(c)}, ${TASK[T.kind].name}: ${MARKS[g]}`, onclick: () => { s.setCar(T.car); void brief(T, g).then((go) => { if (go) o.take?.(T); }); } }, el("span", {}, TASK[T.kind].name), pips(g)); if (!g && first) { first = false; b.dataset.first = ""; } return b; }) : [el("span", { class: "li-lock" }, "Reach this series in the career first")])));
    }
    if (at) list.querySelector<HTMLElement>(`[data-k="${at}"]`)?.focus();
  };
  paint(); if (o.take && !letterOf(o.get()) && worn("e_lic", save.heard) === 0) void narrate("e_lic"); return { layer: l, paint };
}
/** What is asked for, before you get in. */
function brief(T: Test, best: number): Promise<boolean> {
  const t = specFor(T.track), K = TASK[T.kind], m = scale(T); return ask<boolean>((done) => { const l = layer("dialog li-brief", el("h2", {}, `${nameOfClass(T.cls)}: ${K.name}`), el("div", { class: "li-where" }, mapSvg(t), el("p", {}, el("b", {}, t.name), `${T.wet ? "In the rain. " : ""}${K.text}`)), m.root, el("p", { class: "dim" }, best ? `Your best so far: ${MARKS[best]}. A worse drive never takes it away.` : T.kind === "control" ? "Every cone you touch costs two seconds, and the third one ends it." : T.kind === "pace" ? "The average of both laps counts." : "One contact of your own making is written down. The second one ends it."), el("nav", { class: "row-nav" }, button("Drive", () => done(true), { class: "btn main", first: true }), backButton(() => done(false)))); l.back = () => done(false); return l; });
}
/** Why it was not enough. */
function whyNot(T: Test, v: Verdict): string {
  if (v.why === "cones") return "Three cones. Every one costs two seconds, and the third ends the test."; if (v.why === "off") return T.kind === "control" ? "You left the road." : "Four laps, and not two clean ones among them."; if (v.why === "box") return "The car has to stand between the lines, all of it."; if (v.why === "hit") return "Two contacts, and both were yours."; if (v.why === "out") return "The car didn't make it to the flag."; if (v.why === "gone") return "The test was not driven to the end.";
  if (v.why === "few") return `You got past ${v.value > 0 ? v.value : "nobody"}. A pass asks for ${T.marks[0]}.`; return v.value ? `${inUnits(T, v.value)}. A pass asks for ${inUnits(T, T.marks[0])}.` : `Out of time. A pass asks for ${inUnits(T, T.marks[0])}.`;
}
/** After the test: the mark, the reason, and what it did to the licence. */
export async function examVerdict(T: Test, v: Verdict): Promise<"again" | "next" | "back"> {
  const N = v.news, L = N.licence, k = letterOf(L), says: Line[] = [], lines2: string[] = []; if (N.back) { says.push("x_back"); lines2.push(`You have your licence back, with ${L.pen} points on it.`); } if (N.cls) { says.push("x_class"); lines2.push(`${nameOfClass(N.cls)} is on your licence now.`); } if (N.up && k > 1) { says.push(k === 5 ? "x_super" : "x_grade"); lines2.push(k === 5 ? "You hold a super licence." : `Your licence goes up to ${LETTERS[k]}.`); }
  const M = T.marks, up = T.kind === "traffic", next = testsFor(T.cls).find((t) => !L.tests[t.id]), more = v.grade === 3 || !v.grade ? "" : `${MARKS[v.grade + 1]} asks for ${inUnits(T, M[v.grade]!)}${T.kind === "control" ? " and every cone still standing" : up ? " and no contact at all" : ""}.`, m = scale(T); if (v.value) m.set(v.value, v.grade); if (says.length) void audio.speak(says.at(-1)!);
  const go = await ask<"again" | "next" | "back">((done) => { const l = layer("results li-verdict", el("header", {}, el("h1", {}, v.grade ? (v.grade === 3 ? "With distinction" : v.grade === 2 ? "Passed with merit" : "Passed") : "Not passed"), el("p", { class: "dim" }, `${nameOfClass(T.cls)}, ${TASK[T.kind].name.toLowerCase()}. ${v.grade ? `${up ? `You got past ${v.value}` : inUnits(T, v.value)}${v.errors ? `, with ${v.errors * 2} s for ${v.errors > 1 ? "two cones" : "a cone"}` : v.contacts ? ", with one contact" : ""}. ${more}` : whyNot(T, v)}`)), v.value ? m.root : null, lines2.length ? el("div", { class: "li-news" }, ...lines2.map((x) => el("b", {}, x)), says.length ? el("p", {}, el("i", { class: "li-eye" }), line(says.at(-1)!).text) : null) : null, el("nav", { class: "row-nav" }, v.grade && next ? button(`Next: ${TASK[next.kind].name.toLowerCase()}`, () => done("next"), { class: "btn main", first: true }) : null, button(v.grade ? "Drive it again" : "Try again", () => done("again"), v.grade ? {} : { class: "btn main", first: true }), button("To the licence", () => done("back"), v.grade && !next ? { class: "btn main", first: true } : {}))); l.back = () => done("back"); return l; });
  /* The first licence of all is something somebody else has to say a word about. */ if (N.cls && CLASSES.filter((c) => covers(L, c)).length === 1 && worn("e_licok", save.heard) === 0) await narrate("e_licok"); return go;
}

// --- With and without one ----------------------------------------------------------------------------------
/** Opens the licence, from wherever somebody asks for it. It belongs to an account, so whoever has none gets the empty form. */
export async function openLicence(): Promise<void> {
  audio.score("title"); if (import.meta.env.MODE !== "single" && save.account) { await (await import("./online.ts")).online("licence"); return; }
  const go = await form(); if (go) await (await import("./online.ts")).online("licence", go);
}
/** Nobody has a licence yet: what it is, and how to get one. */
function form(): Promise<"new" | "in" | null> {
  const s = showroom(); s.toMenu(); s.side = 1.55; s.zoom = 1.22; const alone = import.meta.env.MODE === "single";
  return ask<"new" | "in" | null>((done) => {
    const l = layer(`sheet left li-page${small() ? " whole" : ""}`, el("header", {}, el("h1", {}, "Racing licence"), backButton(() => done(null))), el("div", { class: "scroll set-body li-body li-form", tabindex: "-1" }, el("div", { class: "li-top" }, cardOf(null, "")), el("div", { class: "li-next" }, el("p", {}, alone ? "Licences are issued by the league's server, and this version of the game has none." : "Create it with a name, your e-mail and a password."),
      ...(alone ? ["The full version of the game has one. There a licence also keeps your careers online."] : ["Your driver, careers and tracks are saved online with it, and you find them again on any device.", "Then three tests in one car make it valid, and ranked is open to you."]).map((t) => el("p", { class: "dim" }, t))), alone ? null : el("nav", { class: "row-nav" }, button("Create my licence", () => done("new"), { class: "btn main", first: true }), button("I have one already", () => done("in"))))); l.back = () => done(null); return l;
  });
}
/** The card while the league's server doesn't answer. */
export function licenceAlone(why: string): Promise<boolean> { return ask<boolean>((done) => licencePage({ get: () => known() ?? newLicence(), name: () => save.account, note: `No answer from the league's server, so there are no tests right now. This is your licence as it last was. ${why}`, act: button("Connect", () => done(true), { class: "btn main" }), out: () => done(false) }).layer); }
