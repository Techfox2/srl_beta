/** The feed: what your friends put up, what you put up yourself, and what people make of it. */
import { audio } from "../audio/audio.ts";
import { photo, photos } from "../photos.ts";
import { type Comment, type MyPost, persist, save } from "../store.ts";
import { clear, el, text } from "../ui/dom.ts";
import { button } from "../ui/kit.ts";
import { nameOf, seconds } from "./app.ts";
import { portrait } from "./driver.ts";
import { icon, pic, posts } from "./feed.ts";
import type { Night } from "./life.ts";
import type { Ui } from "./phone.ts";
import { answers, followers, knows, many, note, publish, S, wall } from "./fame.ts";
import { CAPTIONS, FOLK, HATER, TONES, type WallPost } from "./wall.ts";

const C = () => save.career;

// --- On the screen -----------------------------------------------------------------------------------------
const face = (w: string): HTMLElement => { const f = FOLK[w], src = f?.av && f.av !== "srl" ? pic(`${f.av}.webp`) : ""; if (src) return el("img", { class: "av", src, alt: "" }); return el("span", { class: `av ${f?.av === "srl" ? "srl" : ""}`, "aria-hidden": "true", style: f?.tint ? { background: f.tint } : {} }, f?.av === "srl" ? "" : w[0]!.toUpperCase()); };
const me = (): HTMLElement => portrait(el("canvas", { width: 96, height: 96, class: "av", "aria-hidden": "true" })), handle = (): string => (nameOf() === "driver" ? "you" : nameOf()).toLowerCase().replace(/\s+/g, ".");
const heart = (on: boolean, go: (v: boolean) => void): HTMLElement => { const b = el("button", { type: "button", "aria-label": "Like", "aria-pressed": String(on), onclick: () => { const v = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(v)); if (v) audio.ui("ok"); go(v); } }, icon("heart")); return b; };
const ago = (n: number): string => { const d = C().totalNights - n; return d <= 0 ? "Tonight" : d === 1 ? "One race ago" : `${d} races ago`; };

type Tab = "all" | "you"; let tab: Tab = "all";
export function feedApp(ui: Ui, open: Tab = tab): void {
  tab = open; S().news = 0; persist(); const list = el("div", { class: "feed", tabindex: "-1" }), tabs = el("div", { class: "p-top", role: "tablist" }, ...([["all", "Friends"], ["you", "You"]] as const).map(([v, n]) => el("button", { type: "button", role: "tab", "aria-selected": String(v === tab), onclick: () => feedApp(ui, v) }, n)));
  const L = S().last; if (L) list.append(el("div", { class: "nudge" }, me(), el("p", {}, L.how === "out" ? "People are asking whether you're all right." : L.how === "win" ? "People want to hear it from you." : "How was it? People are asking."), el("button", { type: "button", class: "pill", "data-first": "", onclick: () => compose(ui) }, "Post something")));
  else if (tab === "you") list.append(el("p", { class: "when mid" }, S().posts.length ? "Drive a race and there's something new to tell." : "You haven't posted anything yet. After a race you can."));
  const mine = S().posts.map((p, i) => ({ at: p.n + 0.5, e: () => myCard(ui, p, i) })), others = tab === "all" ? wall().map((p) => ({ at: p.from, e: () => card(ui, p) })) : []; if (tab === "you") { const T = save.stats, box = (n: string, l: string) => el("div", {}, el("b", {}, n), el("small", {}, l)); list.prepend(el("div", { class: "me-top" }, me(), el("div", { class: "nums" }, box(String(S().posts.length), S().posts.length === 1 ? "post" : "posts"), box(many(followers()), "followers"), box(String(T.wins), T.wins === 1 ? "win" : "wins")), el("p", {}, el("b", {}, `${nameOf()} · ${save.driver.num}`), C().ended ? " Drives real cars now." : " Drives in a league that isn't there."))); }
  for (const x of [...mine, ...others].sort((a, b) => b.at - a.at)) list.append(x.e()); if (tab === "all") for (const p of posts().filter((q) => !q.ad)) list.append(old(p));
  ui.show({ head: [el("b", {}, "Feed"), el("span", { class: "grow" }), L ? el("button", { type: "button", class: "c-act", "aria-label": "New post", onclick: () => compose(ui) }, icon("plus")) : null], body: [tabs, list], cls: "social" });
}
const acts = (h: HTMLElement): HTMLElement => el("div", { class: "acts" }, h, icon("talk"), icon("send"), el("span", { class: "grow" }), icon("keep"));
const image = (src: string, alt: string, ratio = "4/5"): HTMLElement => el("div", { class: "photo", style: { aspectRatio: ratio } }, el("img", { src, alt, draggable: "false" }));
/** The posts from the night it all began are still there, further down. */
const old = (p: ReturnType<typeof posts>[number]): HTMLElement => el("article", { class: "post" }, el("header", {}, p.av ? el("img", { class: "av", src: pic(`${p.av}.webp`), alt: "" }) : face(p.who), el("div", {}, el("b", {}, p.who), p.sub ? el("small", {}, p.sub) : null)), image(pic(`${p.img}.webp`), p.alt, p.ratio), acts(heart(S().hearts.includes(p.img), (v) => like(p.img, v))), p.likes ? el("p", { class: "by" }, "Liked by ", el("b", {}, p.likes)) : null, el("p", {}, el("b", {}, p.who), " ", p.text), ...(p.talk ?? []).map(([w, t]) => el("p", { class: "re" }, el("b", {}, w), " ", t)), el("p", { class: "when" }, "The night you got in"));
const like = (id: string, v: boolean): void => { const s = S(); s.hearts = s.hearts.filter((x) => x !== id); if (v) s.hearts.push(id); persist(); };
function card(ui: Ui, p: WallPost): HTMLElement {
  const box = el("div", {}), line = (w: string, t: string): HTMLElement => el("p", { class: "re" }, el("b", {}, w), " ", t), said = S().said[p.id];
  const paint = (k: number | undefined): void => { clear(box); for (const [w, t] of p.talk ?? []) box.append(line(w, t)); const a = k === undefined ? undefined : p.say?.[k]; if (a) { box.append(line(handle(), a.t)); for (const [w, t] of a.then) box.append(line(w, t)); } else if (p.say) box.append(el("div", { class: "say" }, ...p.say.map((o, i) => el("button", { type: "button", class: "chip", onclick: () => void reply(i) }, o.t)))); };
  const reply = async (i: number): Promise<void> => { const a = p.say![i]!; S().said[p.id] = i; if (a.flag) note(a.flag); persist(); const on = ui.alive(); box.querySelector(".say")?.remove(); box.append(line(handle(), a.t)); audio.ui("type"); for (const [w, t] of a.then) { await seconds(1.1 + t.length * 0.012); if (!on()) return; const e = line(w, t); e.classList.add("pop"); box.append(e); audio.ui("type"); } }; paint(said);
  return el("article", { class: "post" }, el("header", {}, face(p.who), el("div", {}, el("b", {}, p.who), p.sub ? el("small", {}, p.sub) : null)), p.img ? image(pic(`${p.img}.webp`), p.alt ?? "", p.ratio) : el("p", { class: "loud" }, p.text), acts(heart(S().hearts.includes(p.id), (v) => like(p.id, v))), p.likes ? el("p", { class: "by" }, "Liked by ", el("b", {}, p.likes)) : null, p.img ? el("p", {}, el("b", {}, p.who), " ", p.text) : null, box, el("p", { class: "when" }, p.off ? "Comments are turned off" : ago(p.from)));
}
/** One of yours, with everything below it. `fresh`: comments come in one after the other while you look. */
function myCard(ui: Ui, p: MyPost, at: number, fresh = false): HTMLElement {
  const src = p.pic ? photo(p.pic)?.src ?? "" : "", box = el("div", { class: "coms" }), count = el("b", {}, many(fresh ? 1 : p.likes)), live = ui.alive();
  const row = (c: Comment, i: number): HTMLElement => { const e = el("button", { type: "button", class: "com", onclick: () => talk(ui, p, at, i) }, face(c.w), el("span", {}, el("b", {}, c.w), " ", c.t, c.r ? el("span", { class: "under" }, el("b", {}, handle()), " ", c.r) : null, c.b ? el("span", { class: "under" }, el("b", {}, c.w), " ", c.b) : null), c.h ? icon("heart") : null); if (c.h) e.classList.add("liked"); return e; };
  if (!fresh) p.com.forEach((c, i) => { if (!S().blocked.includes(c.w)) box.append(row(c, i)); }); else void (async () => { for (let i = 0; i < p.com.length; i++) { await seconds(i ? 0.9 + Math.random() * 1.5 : 1.4); if (!live()) return; const e = row(p.com[i]!, i); e.classList.add("pop"); box.append(e); audio.ui("type"); text(count, many(Math.max(1, Math.round((p.likes * (i + 1)) / p.com.length)))); e.scrollIntoView({ block: "nearest", behavior: "smooth" }); } })();
  return el("article", { class: "post mine" }, el("header", {}, me(), el("div", {}, el("b", {}, handle()), el("small", {}, ago(p.n)))), src ? image(src, "A photograph from your race") : el("p", { class: "loud" }, p.t), el("div", { class: "acts" }, icon("heart"), icon("talk"), icon("send"), el("span", { class: "grow" }), icon("keep")), el("p", { class: "by" }, count, p.likes === 1 && !fresh ? " like" : " likes"), src ? el("p", {}, el("b", {}, handle()), " ", p.t) : null, box);
}
/** One comment, and what you do about it. */
function talk(ui: Ui, p: MyPost, at: number, i: number): void {
  const c = p.com[i]!, back = (): void => feedApp(ui), foot = el("div", { class: "answers" }), log = el("div", { class: "one-com" }, face(c.w), el("p", {}, el("b", {}, c.w), " ", c.t)), say = (t: string, mine: boolean): HTMLElement => { const e = el("p", { class: `bub ${mine ? "me" : ""} pop` }, t); log.append(e); return e; }; if (c.r) say(c.r, true); if (c.b) say(c.b, false);
  const end = (): void => { clear(foot); const like2 = button(c.h ? "Liked" : "Like it", () => { c.h = !c.h; persist(); audio.ui("ok"); back(); }, { class: "answer" }), b = c.k === HATER ? button("Block", () => { S().blocked.push(c.w); persist(); audio.ui("back"); back(); }, { class: "answer end" }) : null; foot.append(like2, ...(b ? [b] : []), button("Back", back, { class: "answer end" })); (foot.lastElementChild as HTMLElement).focus({ preventScroll: true }); };
  const opts = c.r ? [] : answers(c, i); if (opts.length) { foot.append(...opts.map((o, k) => { const b = el("button", { type: "button", class: "answer", onclick: () => void (async () => { const on = ui.alive(); c.r = o.t; c.b = o.then; if (o.flag) note(o.flag); persist(true); clear(foot); say(o.t, true); audio.ui("type"); await seconds(1.5); if (!on()) return; say(o.then, false); audio.ui("type"); await seconds(0.5); if (on()) end(); })() }, o.t); if (!k) b.dataset.first = ""; return b; }), button(c.h ? "Liked" : "Like it", () => { c.h = !c.h; persist(); audio.ui("ok"); back(); }, { class: "answer end" }), ...(c.k === HATER ? [button("Block", () => { S().blocked.push(c.w); persist(); audio.ui("back"); back(); }, { class: "answer end" })] : [])); } else end();
  ui.show({ head: [el("b", {}, "Comment")], body: [log, foot], back, cls: "talk-1" }); void at;
}

/** Which picture, which words. */
export function compose(ui: Ui, chosen = ""): void {
  const L = S().last; if (!L) return; if (chosen) { words(chosen); return; } const tonight = photos().filter((p) => p.n === L.n), rest = photos().filter((p) => p.n !== L.n).slice(0, 3), grid = el("div", { class: "picks" }, ...[...tonight, ...rest].map((p, i) => { const b = el("button", { type: "button", onclick: () => words(p.id) }, el("img", { src: p.src, alt: p.title, draggable: "false" }), el("small", {}, p.title)); if (!i) b.dataset.first = ""; return b; }), el("button", { type: "button", class: "none-pic", ...(tonight.length + rest.length ? {} : { "data-first": "" }), onclick: () => words("") }, el("span", {}, "Words only")));
  ui.show({ head: [el("b", {}, "New post")], body: [el("p", { class: "ask-line" }, "Which picture?"), grid], back: () => feedApp(ui), cls: "compose" });
  function words(id: string): void {
    const src = id ? photo(id)?.src : "", o: Night = { pos: L!.pos, out: L!.how === "out", best: 0, bang: false, track: L!.track }, caps = CAPTIONS(L!.how, o, L!.gained), send = (t: string, tone: number): void => { const p = publish(id, t, tone); audio.three(0.12); const list = el("div", { class: "feed", tabindex: "-1" }); ui.show({ head: [el("b", {}, "Posted")], body: [list], back: () => feedApp(ui, "you"), cls: "social" }); list.append(myCard(ui, p, S().posts.length - 1, true), button("Back to the feed", () => feedApp(ui, "you"), { class: "answer end mid" })); }, own = el("textarea", { rows: "3", maxlength: "140", placeholder: "Write it yourself", "aria-label": "Your own words" }) as HTMLTextAreaElement, go = button("Post", () => { const t = own.value.replace(/\s+/g, " ").trim(); if (t) send(t, 4); else own.focus(); }, { class: "pill" });
    if (knows("bet:lost")) caps.push("A bet is a bet. This is my breakfast. It's dry cereal, the milk was past its best. Well driven, Casimir.");
    ui.show({ head: [el("b", {}, "New post")], body: [el("div", { class: "scroll write" }, src ? el("img", { class: "thumb", src, alt: "" }) : null, ...caps.map((t, i) => { const b = el("button", { type: "button", class: "cap", onclick: () => send(t, i < 4 ? i : 1) }, el("small", {}, TONES[i] ?? "The bet"), t); if (!i) b.dataset.first = ""; return b; }), el("div", { class: "own" }, own, go))], back: () => compose(ui), cls: "compose" });
  }
}
