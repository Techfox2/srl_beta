/** The phone in bed: other people's lives, one advert, and the draw it leads to. */
import { leagueField, strangers } from "../../sim/career.ts";
import { audio } from "../audio/audio.ts";
import { aiLook } from "../gfx/looks.ts";
import { save } from "../store.ts";
import { clear, el, text } from "../ui/dom.ts";
import { ask, button, layer, typeOut } from "../ui/kit.ts";
import { nameOf, narrate, seconds, tween } from "./app.ts";
import { portrait } from "./driver.ts";

const FILES = import.meta.glob<string>("../assets/feed/*", { eager: true, query: "?url", import: "default" });
export const pic = (n: string): string => FILES[`../assets/feed/${n}`] ?? "";

export interface Post { who: string; av?: string; sub: string; img: string; ratio: string; text: string; likes: string; talk?: [string, string][]; ago?: string; draft?: string; ad?: [string, string]; alt: string; off?: boolean }
/** How full it is, with the number beside it. Red means nearly empty. */
export const battery = (k: number): HTMLElement => el("span", { class: "p-bat" }, el("small", {}, `${k} %`), el("i", { class: `bat ${k <= 20 ? "low" : ""}`, style: { "--k": String(k / 100) } }));
/** The phone shows the real time if it is night where you are. Otherwise it is night anyway, to the real minute. */
export const at = (min: number): string => { const n = new Date(), night = n.getHours() >= 21 || n.getHours() < 5; if (!night) n.setHours(1); const d = new Date(+n - min * 6e4); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };
export const posts = (): Post[] => [
  { who: "mika.loud", av: "a-light", sub: "Winter fair, main hall", img: "fair", ratio: "3/2", alt: "A swing carousel and a big wheel, lit up at night", text: "you said you'd come. we kept you a seat for like an hour", likes: "jo.nah and 46 others", talk: [["jo.nah", "the wheel got stuck with us in it. best part"], ["mika.loud", "next time. for real this time"]], ago: "2 hours ago", draft: "sorry, i was" },
  { who: "pigeon.report", av: "a-gull", sub: "Balcony", img: "pigeons", ratio: "5/4", alt: "Two pigeons on a ledge, side by side", text: "Day 9. He came back. He brought a colleague.", likes: "8,412 people", talk: [["lenn_o", "the small one is the accountant"], ["pigeon.report", "they have started reading the lease"]], ago: "5 hours ago" },
  { who: "tom.unpacks", av: "a-lamp", sub: "New place!!", img: "box", ratio: "1/1", alt: "A cat asleep in a cardboard box", text: "52 square metres, third floor, no lift. One of us has finished moving in.", likes: "mika.loud and 212 others", talk: [["ingrid_58", "Tom did you measure the sofa. Mum"], ["tom.unpacks", "no"]], ago: "3 hours ago" },
  { who: "Futurepath", sub: "Sponsored", img: "desk", ratio: "4/3", alt: "An empty reception desk", text: "Eight weeks to your certificate in Office Administration Basics. Applications close tomorrow. You know the ones.", likes: "", ad: ["Your desk is waiting.", "Apply now"], off: true },
  { who: "cats.with.feelings", av: "a-kitten", sub: "Suggested for you", img: "scream", ratio: "1/1", alt: "A white cat with a wide open mouth, next to an alarm clock", text: "when someone asks what you're doing after the summer", likes: "214,806 people", talk: [["nor.a", "they asked again at breakfast"], ["e.wen", "sent this to my whole year"]], ago: "1 day ago" },
  { who: "fridge.log", av: "a-candle", sub: "Kitchen", img: "fridge", ratio: "4/5", alt: "An open fridge glowing in a dark kitchen", text: `${at(6)}. Opened the fridge. Nothing new since ${at(41)}.`, likes: "31,007 people", talk: [["ada.k", "can confirm, same here"], ["otto", "you have to close it and look again"]], ago: "6 minutes ago" },
  { who: "annika.far", av: "a-wing", sub: "Somewhere high up", img: "lake", ratio: "4/5", alt: "A dark blue mountain lake with an island", text: "Day 43. Still no plan. It's going very well.", likes: "tom.unpacks and 1,190 others", talk: [["annikas_papa", "Nice. Which country"], ["annika.far", "papa"]], ago: "9 hours ago" },
  { who: "soup.every.day", av: "a-greens", sub: "211 of 365", img: "soup", ratio: "3/2", alt: "A bowl of grey mushroom soup", text: "Mushroom. Tastes like a Sunday with nobody home. 4/10", likes: "73 people", talk: [["lenn_o", "four is generous"], ["soup.every.day", "it had a good middle"]], ago: "1 hour ago" },
  { who: "wren.halloway", av: "a-wren", sub: "", img: "laptop", ratio: "4/5", alt: "A laptop on a dark desk. Its screen says: You're in, Wren. Seat 20 of 21. First race tonight.", text: "I'm in. Seat 20. It isn't like a game. There's one left.", likes: "3 people", ago: "4 minutes ago", off: true },
];
/** Things that drop in from the top while you scroll, after the post with this number. */
const NOTES: Record<number, [string, string]> = { 1: ["Calendar", "Tomorrow, 23:59: application deadline"], 4: ["Mum", "Are you still awake? I can see the light"], 7: ["Battery", "5 % left"] };

const ICON = { back: "M15 5l-7 7 7 7", card: "M3.5 5.5h17v13h-17ZM7 15.5c0-3 4.6-3 4.6 0M9.3 11.4a1.7 1.7 0 1 0-.1 0M14.5 10h3.4M14.5 13.6h3.4", heart: "M12 20.5S3.5 15.6 3.5 9.3A4.6 4.6 0 0 1 12 6.9a4.6 4.6 0 0 1 8.5 2.4c0 6.3-8.5 11.2-8.5 11.2Z", talk: "M4 5h16v11H11l-5 4v-4H4Z", send: "M3.5 11 20.5 4 14 20.5l-2.6-7Z", keep: "M6 4h12v16.5l-6-4.6-6 4.6Z", home: "M4 11 12 4l8 7v9h-5.5v-6h-5v6H4Z", find: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Zm4.8 11.3L20.5 20.5", plus: "M12 5v14M5 12h14", bell: "M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15ZM10 21h4",
  call: "M5 4h4l1.6 4.4-2.3 1.7a12 12 0 0 0 5.6 5.6l1.7-2.3L20 15v4a1.6 1.6 0 0 1-1.7 1.6A15.6 15.6 0 0 1 3.4 5.7 1.6 1.6 0 0 1 5 4Z", shots: "M4 6h16v13H4ZM4 16l5-5 4 4 2.4-2.4L20 17M15.6 9.6h.1", dates: "M5 6h14v14H5ZM5 10.5h14M9 3.6V8M15 3.6V8", list: "M9 7h11M9 12.5h11M9 18h11M4.4 7h.1M4.4 12.5h.1M4.4 18h.1", song: "M9 18.5V6l10-2v12.4M9 18.5a2.6 2.6 0 1 1-2.6-2.6A2.6 2.6 0 0 1 9 18.5ZM19 16.4a2.6 2.6 0 1 1-2.6-2.6 2.6 2.6 0 0 1 2.6 2.6Z", cloud: "M7.5 18.5a4.2 4.2 0 0 1-.4-8.4 5.4 5.4 0 0 1 10.3 1.3 3.6 3.6 0 0 1-.4 7.1Z", gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9 18 18M18 6l-2.1 2.1M8.1 15.9 6 18", bulbs: "M6 7.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6ZM12 7.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6ZM18 7.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6ZM4 14.5h16", trash: "M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13", flag: "M6 21V4.5c4-2 8 2 12.5 0v9c-4.5 2-8.5-2-12.5 0", chart: "M4 5v14.5h16M7.5 15.5l3.5-5.5 3 3 5-7.5", paper: "M4.5 5h12v14.5h-10a2 2 0 0 1-2-2ZM16.5 9.5h3v8a2 2 0 0 1-2 2M7.5 8.5h6M7.5 12h6M7.5 15.5h6", mail: "M4 6h16v12.5H4ZM4.5 7l7.5 6 7.5-6", tv: "M3.5 7.5h17v11h-17ZM9 21.5h6M8.5 3.5l3.5 4 3.5-4", tag: "M12 4h8v8l-8.5 8.5-8-8ZM16 8.1h.1", grid: "M5 5h5.5v5.5H5ZM13.5 5H19v5.5h-5.5ZM5 13.5h5.5V19H5ZM13.5 13.5H19V19h-5.5Z", ladder: "M8 4v16.5M16 4v16.5M8 8h8M8 12.3h8M8 16.6h8", helmet: "M4.5 15.5V12a7.5 7.5 0 0 1 15 0v3.5l-2 3.5h-7l-1.5-3.5ZM9.5 11.5h10M9.5 11.5l1 4", off: "M12 4v8M7 6.8a7.5 7.5 0 1 0 10 0", ask: "M9 9.4a3 3 0 1 1 4.4 2.6c-1 .6-1.4 1.1-1.4 2.2M12 17.6h.1", x: "M6 6l12 12M18 6 6 18", play: "M8 5.5v13l11-6.5Z", stop: "M7 7h10v10H7Z" };
export function icon(k: keyof typeof ICON): SVGSVGElement { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICON[k]); s.append(p); return s as SVGSVGElement; }
export const face = (p: { who: string; av?: string }): HTMLElement => p.av && pic(`${p.av}.webp`) ? el("img", { class: "av", src: pic(`${p.av}.webp`), alt: "" }) : el("span", { class: "av", "aria-hidden": "true" }, p.who[0]!);

function card(p: Post): HTMLElement {
  const like = el("button", { type: "button", "aria-label": "Like", "aria-pressed": "false" }, icon("heart")), photo = el("div", { class: "photo", style: { aspectRatio: p.ratio } }, el("img", { src: pic(`${p.img}.webp`), alt: p.alt, draggable: "false" }), p.ad ? el("strong", {}, p.ad[0]) : null), tap = (on?: boolean) => { const v = on ?? like.getAttribute("aria-pressed") !== "true"; like.setAttribute("aria-pressed", String(v)); if (v) { photo.classList.remove("hit"); void photo.offsetWidth; photo.classList.add("hit"); audio.ui("ok"); } };
  like.addEventListener("click", () => tap()); photo.addEventListener("dblclick", () => tap(true));
  return el("article", { class: "post" }, el("header", {}, face(p), el("div", {}, el("b", {}, p.who), p.sub ? el("small", {}, p.sub) : null), el("i", { class: "dots3", "aria-hidden": "true" }, "···")), photo, p.ad ? el("div", { class: "cta" }, el("span", {}, p.ad[1]), "›") : null, el("div", { class: "acts" }, like, icon("talk"), icon("send"), el("span", { class: "grow" }), icon("keep")), p.likes ? el("p", { class: "by" }, "Liked by ", el("b", {}, p.likes)) : null, el("p", {}, el("b", {}, p.who), " ", p.text), ...(p.talk ?? []).map(([w, t]) => el("p", { class: "re" }, el("b", {}, w), " ", t)), p.off ? el("p", { class: "when" }, "Comments are turned off") : null, p.draft ? el("p", { class: "draft" }, p.draft, el("i")) : null, p.ago ? el("p", { class: "when" }, p.ago) : null);
}
/** You have been here a while. */
const limit = (next: () => void): HTMLElement => el("article", { class: "post limit" }, el("div", {}, el("span", { class: "sand", "aria-hidden": "true" }), el("h2", {}, "2 h 14 min"), el("p", {}, "You've reached the limit you set for yourself today."), el("p", { class: "when" }, "Limit: 30 min"), button("Ignore for today", next, { class: "btn main" }), el("span", { class: "fake" }, "Close the app")));

/** The advert: a film if the browser plays it, its last picture if not. */
function advert(enter: () => void): { root: HTMLElement; play(): void } {
  const film = el("video", { muted: "", playsinline: "", preload: "auto", poster: pic("ad.webp"), "aria-label": "Race cars waking up in the dark, a helmet, and an empty cockpit under a light" }) as HTMLVideoElement; film.muted = true; film.src = pic("ad.mp4");
  const words = el("div", { class: "words", "aria-live": "polite" }), left = el("p", { class: "left" }), go = button("Enter the draw", enter, { class: "btn main", note: "Free. One tap." }); go.classList.add("late"); let on = false;
  const root = el("article", { class: "post advert" }, film, el("header", {}, el("span", { class: "av srl", "aria-hidden": "true" }), el("div", {}, el("b", {}, "Simulated Racing League"), el("small", {}, "Sponsored. Shown to 1 person"))), words, el("footer", {}, left, go));
  const say = (t: string, big = false) => { clear(words); words.append(el("strong", { class: big ? "big" : "" }, t)); };
  return { root, play() {
    if (on) return; on = true; film.currentTime = 0; void film.play().catch(() => { /* the poster stays */ }); audio.score("beam"); void audio.speak("a_ad"); const cues: [number, () => void][] = [[0.05, () => say("21 seats")], [1.35, () => say("One simulation")], [2.6, () => say("No experience required")], [4.55, () => say("20 are taken")], [6.0, () => { say("One is empty", true); root.classList.add("end"); text(left, "The draw closes tonight"); go.classList.remove("late"); go.focus({ preventScroll: true }); }]];
    void (async () => { let t = 0; for (const [s, f] of cues) { await seconds(s - t); t = s; if (!root.isConnected) return; f(); } })();
  } };
}

export function scroll(skippable: boolean): Promise<void> {
  return ask<void>((done) => {
    const P = posts(), list = el("div", { class: "feed", tabindex: "-1" }), ad = advert(() => { audio.hush(); done(); }), clock = el("b", {}, at(0)), tray = el("div", { class: "tray", "aria-live": "polite" }); let i = 0, ended = false; /* Late, and nobody has thought of the charger. */ let bat = battery(12);
    const stories = el("div", { class: "stories", "aria-hidden": "true" }, el("div", { class: "you" }, portrait(el("canvas", { width: 120, height: 120 })), "Your day"), ...P.filter((p) => p.av).slice(0, 5).map((p) => el("div", {}, face(p), p.who.split(".")[0]!)));
    P.forEach((p, k) => { list.append(card(p)); if (k === 5) list.append(limit(() => go(1))); }); (list.firstElementChild as HTMLElement).prepend(stories); list.append(ad.root);
    const wrap = el("div", { class: "phone" }, el("div", { class: "p-status" }, clock, bat), el("div", { class: "p-top" }, el("b", { class: "on" }, "For you"), el("b", {}, "Friends")), list, el("div", { class: "p-bar", "aria-hidden": "true" }, icon("home"), icon("find"), icon("plus"), icon("bell"), el("span", { class: "me-dot" })), tray), tip = el("p", { class: "phone-tip" }, "Keep scrolling");
    const all = () => [...list.children] as HTMLElement[], note = (n: [string, string]) => { const b = el("div", { class: "drop" }, el("b", {}, n[0]), el("span", {}, n[1])); tray.replaceChildren(b); audio.ui("type"); setTimeout(() => b.classList.add("gone"), 3600); }, seen = new Set<number>();
    const reach = () => { const A = all(), y = list.scrollTop + list.clientHeight * 0.45; let k = A.findIndex((a) => a.offsetTop + a.offsetHeight > y); if (k < 0) k = A.length - 1; if (k !== i) i = k; if (k > 2) tip.classList.add("gone"); if (NOTES[k] && !seen.has(k)) { seen.add(k); note(NOTES[k]!); if (k === 7) { const b = battery(5); bat.replaceWith(b); bat = b; } } const last = A.length - 1; wrap.classList.toggle("full", k === last); if (list.scrollTop + list.clientHeight >= ad.root.offsetTop + list.clientHeight * 0.72 && !ended) { ended = true; wrap.classList.add("full", "lit"); list.classList.add("end"); tray.replaceChildren(); list.scrollTo({ top: ad.root.offsetTop, behavior: "smooth" }); ad.play(); } };
    const go = (d: number) => {
      if (ended) return; const A = all(), cur = A[i]!, below = cur.offsetTop + cur.offsetHeight - (list.scrollTop + list.clientHeight); if (d > 0 && below > 24 && i < A.length - 1) { list.scrollTo({ top: list.scrollTop + below + 6, behavior: "smooth" }); return; } // first the rest of this post
      const n = Math.max(0, Math.min(A.length - 1, i + d)); audio.ui("move"); i = n; list.scrollTo({ top: A[n]!.offsetTop - (n === A.length - 1 ? 0 : 4), behavior: "smooth" });
    };
    // A mouse can drag the list like a finger does.
    let drag: { y: number; s: number; v: number } | null = null; list.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && !(e.target as HTMLElement).closest("button")) drag = { y: e.clientY, s: list.scrollTop, v: 0 }; }); const move = (e: PointerEvent) => { if (!drag || ended) return; if (!wrap.isConnected) { removeEventListener("pointermove", move); return; } list.scrollTop = drag.s + drag.y - e.clientY; }; addEventListener("pointermove", move); addEventListener("pointerup", () => { drag = null; }); list.addEventListener("scroll", reach, { passive: true });
    const l = layer("phone-layer", wrap, tip, skippable ? button("Skip the story", () => { list.scrollTo({ top: ad.root.offsetTop }); reach(); }, { class: "btn quiet back corner" }) : null);
    l.nav = (n) => { if (ended) return false; if (n === "down" || n === "right") { go(1); return true; } if (n === "up" || n === "left") { go(-1); return true; } if (n === "ok") { go(1); return true; } return false; }; return l;
  });
}

const thousands = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
/** Twenty-one seats fill up. The last one takes its time, and then it is yours. */
export async function draw(): Promise<void> {
  const c = save.career, F = leagueField(c.seed, c.stage, c.league, c.attempt, save.driver, save.settings.difficulty), rest = F.slice(1), wren = rest.findIndex((f) => f.name.startsWith("Wren")); if (wren >= 0) rest.push(...rest.splice(wren, 1));
  const seat = (n: number) => el("li", {}, el("small", {}, String(n)), el("i", { class: "lid" }), el("b", {}, "")), seats = Array.from({ length: 21 }, (_, i) => seat(i + 1)), last = seats[20]!, count = el("div", { class: "count" }, "4 000 000"), line = el("p", { class: "d-line" }, "Entries left in the draw"), l = layer("draw", el("header", {}, el("div", { class: "mini-logo" }, "SRL"), el("div", {}, count, line)), el("ol", {}, ...seats)); last.classList.add("yours");
  const put = (li: HTMLElement, name: string, a: string, b: string) => { const lid = li.children[1] as HTMLElement; lid.style.setProperty("--a", a); lid.style.setProperty("--b", b); text(li.children[2] as HTMLElement, name); li.classList.add("in"); };
  audio.score("beam"); void narrate("w_lottery"); void (async () => { for (let i = 0; i < 20; i++) { const f = rest[i]!, q = aiLook(f.look, f.num); put(seats[i]!, f.name, q.helmet, q.helmet2); audio.ui("type"); await seconds(0.085); } })();
  let shown = -1; const others = strangers(F, 34);
  await tween(5.4, (u) => { text(count, thousands(Math.max(1, Math.round(4e6 * (1 - u) ** 5)))); if (u > 0.33) { const v = (u - 0.33) / 0.67, k = Math.floor(34 * (1 - (1 - v) ** 2.2)); if (k !== shown) { shown = k; put(last, others[(k * 5) % others.length]!, "#2a2d3a", "#3a3e4e"); audio.ui("type"); } } });
  await seconds(0.55); const d = save.driver; last.classList.add("won"); put(last, nameOf(), d.helmet, d.helmet2); text(count, "1"); text(line, "Winner"); l.root.classList.add("won"); audio.three(0.24); await seconds(1.9); l.close();
}
/** The proof: your seat, on paper, filled in by somebody else. */
export function ticket(): Promise<void> {
  return ask<void>((done) => {
    const d = save.driver, name = el("div", { class: "typed" }), go = button("Take the seat", () => done(), { class: "btn main" }), pass = el("div", { class: "ticket" }, portrait(el("canvas", { width: 480, height: 480, "aria-hidden": "true" })), el("div", { class: "t-in" }, el("div", { class: "mini-logo" }, "SRL"), el("label", {}, "Driver"), name, el("dl", {}, ...([["Seat", "21 of 21"], ["Car", String(d.num)], ["Series", "Stock"], ["First race", "Tomorrow"]] as const).map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v)))), el("p", { class: "mono" }, "Not transferable. We know what you look like."))); go.classList.add("late");
    const l = layer("won-layer", el("h1", {}, "You won a seat"), el("p", { class: "lead" }, "Four million people entered. The last of 21 places in the league is yours. It's on its way to you."), pass, el("nav", { class: "row-nav" }, go));
    void (async () => { audio.score("title"); void audio.speak("w_won"); await seconds(1.5); pass.classList.add("on"); await seconds(0.7); await typeOut(name, nameOf(), 7); await seconds(0.5); await narrate("w_app"); go.classList.remove("late"); go.focus(); })(); return l;
  });
}
