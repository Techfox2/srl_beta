/** Three front pages, a year and a half of them: a crash, the end of a league, and the beginning of another. */
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import type { Look } from "../gfx/looks.ts";
import { portrait } from "../gfx/portrait.ts";
import { figureOf } from "../gfx/showroom.ts";
import { newDriver } from "../store.ts";
import { el } from "../ui/dom.ts";
import { onNav } from "../input.ts";
import { button, ui } from "../ui/kit.ts";
import { cutShort, dev, seconds } from "./app.ts";
import { crashed, fast } from "./burst.ts";
import type { Reel, Shots } from "./opening.ts";

/** Tilda, the way the papers photographed her: no helmet, in her red overalls. */
export const TILDA = { ...newDriver(), name: "Tilda", pronoun: "she" as const, num: 21, face: 6, style: 11, eyes: 2, build: 0, skin: "#e0a983", hair: "#8a3b22" };
const SUIT: Look = { a: "#b3150f", b: "#f3efe6", c: "#f3efe6", pattern: 2, num: 21, helmet: "#b3150f", helmet2: "#f3efe6", finish: 0, design: 1, visor: 0 };

const text = (...p: string[]): HTMLElement[] => p.map((s) => el("p", {}, s));
interface Page { date: string; issue: string; over: string; head: string; under: string; main: () => HTMLElement; caption: string; body: string[]; side: [string, string][] }
const photo = (src: string, alt: string): HTMLElement => (src ? el("img", { src, alt }) : el("div", { class: "np-none", role: "img", "aria-label": alt }, "21"));
/** The first page writes about the crash that was really seen, and so do the pictures. */
const pages = (pics: Shots): Page[] => [
  {
    date: "Wednesday, 22 October 2025", issue: "No. 28,121", over: "Horror in the Pro Racing League", head: "Marlow alive, but her career is over", under: `Tyre failure at ${fast(pics.speed)} on the last laps of Spielberg. It was the fourth terrible crash of the season. The other three were fatal.`,
    main: () => photo(pics.crash || pics.field, "The red car of Tilda Marlow in the air"), caption: "Spielberg, Sunday, 4.41 pm: seat 21 in the moment after the tyre let go.",
    body: [`Forty thousand people stood up at the same time, and then none of them made a sound. ${crashed(pics)}`, "That was nine days before she opened her eyes. Doctors say that she will live and that she will walk. They also say that she will never sit in a racing car again. Her neck would not survive a second accident.", "Her engineer had asked her to be careful with the tyres. \"She was,\" said Gus Harker on Monday. \"I have the numbers here. She did everything right. That is what I can't get past.\"", "Three drivers have died in the league since March. A minute's silence was held for each of them, and a week later there was a race. This time several teams say they will not be there."],
    side: [["Vale: \"I heard it\"", "Henrik Vale won the race and did not go to the podium. He drove to the hospital in his overalls and sat in the corridor until morning."], ["What a tyre can take", "The makers speak of 24 laps. Marlow's had done 31. Nobody had broken a rule. Page 4"], ["Weather", "Rain from the west. Wind."]],
  },
  {
    date: "Friday, 6 March 2026", issue: "No. 28,235", over: "Too many deaths", head: "Pro Racing League enters its last season", under: "After five decades it will be over in November. Insurers, two circuits and three teams have already pulled out.",
    main: () => photo(pics.field || pics.crash, "The race is stopped: cars on the road, one of them wrecked"), caption: "The picture nobody wanted to see again. October, seen from the helicopter.",
    body: ["There was no music and there were no questions. The president of the league read out three names, folded his sheet of paper and said that this season would be the last.", "\"We have made the cars safer every year, and faster every year,\" he said. \"The second thing always won.\"", "In the paddock hardly anybody was surprised. Mechanics have been asking about other jobs since the winter. What will become of the drivers nobody can say. \"I can't do anything else,\" one of them told us. \"And I don't want to do this any more.\"", "The last race will be held in Spielberg. The place in the second row stays empty. It belongs to number 21."],
    side: [["And after that?", "Millions of people watch every Sunday. Somebody will want them. A company by the name of TFX Labs has rented three floors in the old customs house and won't say what for."], ["Letters", "\"My father and I have never missed a race. What do we do on Sundays now?\""], ["Weather", "Fog, clearing later."]],
  },
  {
    date: "Monday, 9 November 2026", issue: "No. 28,447", over: "TFX Labs shows what it has been building", head: "The race goes on, and nobody can die in it", under: "The Simulated Racing League starts its first test season in 2027. Its drivers sit at home, and a lottery picks them.",
    main: () => { const c = el("canvas", { width: 768, height: 768, role: "img", "aria-label": "Tilda Marlow" }); portrait(c, TILDA, SUIT, figureOf(TILDA)); return c; }, caption: "Back at the track, on the other side of the radio: Tilda Marlow, engineer for seat 21.",
    body: ["A seat, a wheel, three pedals and a headset. TFX Labs, founded last year, calls it a rig and says that whoever sits in it can't tell the difference. We tried it. Our reporter needed a chair afterwards.", "There will be twenty-one seats, and all of them are drawn by lot: twenty among people who have raced before, the last one among everybody. Whoever is over sixteen may put their name in.", "\"I don't want the best,\" said a voice that was introduced to us as the Steward. \"I have the best. I want to see what happens.\"", "Whoever wins seat 21 will have somebody on the radio who knows it well. It was the first thing Tilda Marlow asked for. \"It's my number,\" she said. \"I'd like to know who gets it.\""],
    side: [["How to enter", "On your phone. It takes a thumb and about a second. The draw is held next year."], ["One question", "What does a machine want with racing drivers? TFX Labs thanked us for our interest."], ["Weather", "Clear. Cold at night."]],
  },
];
function sheet(p: Page, n: number): HTMLElement {
  const [first, ...rest] = p.body; return el("article", { class: `np-sheet n${n}` }, el("header", { class: "np-top" }, el("span", {}, p.issue), el("h2", {}, "The Evening Lantern"), el("span", {}, p.date)), el("p", { class: "np-over" }, p.over), el("h1", {}, p.head), el("p", { class: "np-under" }, p.under),
    el("div", { class: "np-body" }, el("figure", {}, p.main(), el("figcaption", {}, p.caption)), el("div", { class: "np-cols" }, el("p", { class: "np-first" }, first!), ...text(...rest)), el("aside", {}, ...p.side.map(([h, t]) => el("section", {}, el("h3", {}, h), el("p", {}, t))))));
}

/** Nobody turns the pages but the reader. */
export async function newspaper(reel: Reel, pics: Shots): Promise<void> {
  let turned = false; const turn = (): void => { if (!reel.still) turned = true; }, go = button("Turn the page", turn, { class: "btn op-turn", first: true }), off = onNav((n) => { if (n === "ok") turn(); });
  const list = pages(pics).map(sheet), root = el("div", { class: "op-paper" }, el("div", { class: "np-stack" }, ...list.toReversed())); engine.post.state.fade = 1; ui().prepend(root); ui().append(go); reel.show(true); await document.fonts.load("900 40px 'Archivo Variable'").catch(() => undefined);
  try {
    await seconds(0.05); root.classList.add("in"); audio.leaf(); audio.score("room"); await reel.wait(1.1);
    for (const [i, id] of (["o_np1", "o_np2", "o_np3"] as const).entries()) {
      root.dataset.page = String(i); list[i]!.classList.add("read"); turned = false; if (i === 2) go.firstElementChild!.textContent = "Go on"; go.classList.add("on"); go.focus({ preventScroll: true }); if (reel.stop) return;
      const said = reel.say(id, null, 0); await reel.until(() => turned || dev.bot); if (dev.bot) { await said; await reel.wait(1.4); } if (reel.stop) return; cutShort(); await said; if (i < 2) { audio.leaf(); list[i]!.classList.add("turned"); await reel.wait(0.9); }
    }
  } finally { off(); go.remove(); root.classList.remove("in"); await seconds(0.5); root.remove(); }
}
