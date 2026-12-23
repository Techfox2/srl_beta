/** Everything outside the league: the phone, the family behind the door, a plate of chicken. The race does not wait for any of it. */
import { GRID } from "../../sim/career.ts";
import { audio, type Line } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import type { Meal } from "../gfx/kitchen.ts";
import type { Room } from "../gfx/room.ts";
import { persist, save } from "../store.ts";
import { clear, el, ordinal, text, time } from "../ui/dom.ts";
import { ask, button, layer, type Layer } from "../ui/kit.ts";
import { bedroom, clearLens, cover, dev, kitchen, narrate, seconds, tween } from "./app.ts";
import { at, face, icon, pic } from "./feed.ts";
import type { Scene } from "./play.ts";

const C = () => save.career;
const knows = (k: string): boolean => C().mem.includes(k), note = (k: string): void => { if (!knows(k)) C().mem.push(k); };
export type Who = "mika" | "mum" | "dad" | "gran" | "wren" | "tilda";
export const PEOPLE: Record<Who, { name: string; av?: string; tint: string; sub: string }> = {
  mika: { name: "Mika", av: "a-light", tint: "#8a5a2c", sub: "mika.loud" }, mum: { name: "Mum", tint: "#8c3f5c", sub: "Downstairs" }, dad: { name: "Dad", tint: "#2f5d50", sub: "Looking for something" },
  gran: { name: "Gran", tint: "#6b4a8c", sub: "Caps lock is on" }, wren: { name: "Wren Halloway", av: "a-wren", tint: "#23304c", sub: "Unknown number" }, tilda: { name: "Tilda", tint: "#9a4a22", sub: "Race engineer" },
};

// --- What they write ----------------------------------------------------------------------------------
/** A message, a picture, a pause, or a choice of answers. `flag` is remembered. */
type Step = string | { pic: string; alt: string } | { wait: number } | { pick: { say: string; flag?: string; then: Step[] }[] };
const S = (who: Who, steps: (...a: string[]) => Step[]) => ({ who, steps });
export const CHATS = {
  // The night you get in.
  in: S("mika", (name, place) => ["ain't no way you got in!!!", "the grid is PUBLIC. i'm looking at your name right now", `${name}. ${place} out of 21??`, { pick: [
    { say: "I didn't even know I'd entered", then: ["you tapped on an AD", "you never tap on ads", "you didn't even tap on my birthday"] }, { say: "Told you I was busy", then: ["BUSY", "you said you were tired!!", "ok this is better than tired"] }, { say: "Is it bad that I'm scared?", then: ["no", "it'd be bad if you weren't", "you're allowed to be good at something btw"] }] }, "so when's the race??", { pick: [{ say: "Now", then: ["NOW now?????"] }, { say: "In about four minutes", then: ["why are you TEXTING me"] }] }, "go go go. i'll watch"]),
  first: S("mika", (how) => [how === "win" ? "YOU WON???" : how === "out" ? "are you ok??? the car is in several places" : how === "pod" ? "THIRD OR BETTER. in your FIRST one" : `${how}. in a real league. in your bedroom`, how === "out" ? "they carried bits of it away" : "my whole kitchen is shouting", { pick: [{ say: "I think I'm still shaking", then: ["drink water", "eat something. not crisps"] }, { say: "You watched it?", then: ["obviously i watched it", "i said i'd come. one of us does what they say"], flag: "sorry" }] }]),
  app: S("mum", () => ["Did you send the application?", "They close tonight at 23:59 darling", { pick: [{ say: "Yes, sent it", flag: "lied", then: ["Oh well done!!", "See, that wasn't so bad", "I'll tell your gran"] }, { say: "I'm racing cars now, Mum", flag: "honest", then: ["Racing what", "Is it the thing with the noise", "All right. But have a plan B. B like Bureau"] }, { say: "What application?", flag: "vague", then: ["The one I printed out for you", "Twice", "It's under the plate"] }] }]),
  truth: S("mum", () => [knows("lied") ? "Futurepath rang. They have no application from you" : "Futurepath rang again. I said you have a job", { pick: knows("lied") ? [{ say: "I lied. Sorry", then: ["I know", "You go red even when you're typing", "Just tell me next time. I like the racing. I don't understand it but I like it"] }, { say: "The post must have lost it", then: ["It was an online form", "Goodnight darling"] }] : [{ say: "Do I?", then: ["You go every night and you come back tired", "That's a job"] }, { say: "Thanks, Mum", then: ["Don't thank me, win something", "xx"] }] }]),
  over: S("mika", () => ["what are you doing next race night", { pick: [{ say: "Racing", then: ["exactly", "i'm coming over"] }] }, "i'll sit on the bed and say nothing. i'll bring crisps", { pick: [{ say: "Okay. But you have to be quiet", flag: "guest", then: ["i am ALWAYS quiet", "it's literally in my name that i'm not. ok i'll try"] }, { say: "I can't, I'd be nervous", then: ["fine. i'll be nervous at home then", "in bulk"] }] }]),
  after: S("mika", (how) => ["ok so that was the best evening i've had since the wheel got stuck", how === "win" ? "you WON and i was IN THE ROOM. i'm your lucky charm now, it's a contract" : how === "out" ? "sorry about the crash. i may have screamed. i think i screamed first" : "also you talk to the car. out loud. did you know that", "there are crisps in your bed. that's a gift"]),
  bday: S("gran", () => ["HELLO MY LOVE. IT IS GRAN. I AM 80 ON SUNDAY", "THERE WILL BE CAKE AND YOUR UNCLE", { pick: [{ say: "I'll be there, Gran", flag: "cake", then: ["GOOD. BRING THE CAR", "WEAR A VEST. GRAN"] }, { say: "I've got a race on Sunday", flag: "nocake", then: ["THEN WIN IT AND COME AFTER", "I GO TO BED AT NINE. GRAN"] }] }]),
  cake: S("gran", () => (knows("cake") ? ["THANK YOU FOR COMING. YOU HAVE GROWN", "YOUR UNCLE ASKED WHAT YOU DO. I SAID FORMULA", "HE HAS BEEN QUIET SINCE. BEST PRESENT. GRAN"] : ["WE KEPT YOU A PIECE. IT IS IN THE FREEZER", "IT HAS YOUR NUMBER ON IT IN ICING", "I DO NOT KNOW WHY YOU HAVE A NUMBER. GRAN"])),
  wren: S("wren", () => ["This is Wren. Don't ask how I got the number.", "Can I ask you something?", "Did it know your name before you typed it?", { pick: [{ say: "Yes", flag: "wren_yes", then: ["Me too.", "I thought it was only me.", "I asked it why. It said: practice."] }, { say: "Why, did it know yours?", then: ["It greeted me at the door.", "I hadn't said I was coming in."] }, { say: "You're trying to get in my head", then: ["No.", "I think somebody else already is."] }] }, "Anyway. See you on the grid. I'm not letting you past just because we talked."]),
  power: S("mum", () => ["The electricity bill has come", "Is that the computer or are we heating the street?", { pick: [{ say: "It's the computer", then: ["Then I hope it's warm enough in there", "Your father wants to dry his socks on it"] }, { say: "I'll pay it when I'm famous", flag: "owe", then: ["I've written that down", "With the date"] }] }]),
  fair: S("mika", () => [{ pic: "fair", alt: "A swing carousel and a big wheel, lit up at night" }, "it's back. saturday. main hall", "i'm not asking three times", { pick: [{ say: "I'm in", flag: "fair", then: ["say it again", "i need it in writing"] }, { say: "I can't. I'm racing", flag: "nofair", then: ["ok."] }] }]),
  wheel: S("mika", () => (knows("fair") ? ["you came!!", "you actually CAME", { pic: "fair", alt: "A swing carousel and a big wheel, lit up at night" }, "and it got stuck AGAIN with us in it", { pick: [{ say: "Best part", then: ["best part"] }, { say: "I counted the braking points", then: ["you were on a BIG WHEEL", "ok but how many"] }] }] : ["we went without you again", "it's fine. i get it. sort of", { wait: 1.6 }, "one of those evenings is going to be the last one though. they're selling the wheel", { pick: [{ say: "I'm sorry. Really", flag: "sorry", then: ["i know", "just win the thing then. or it was for nothing"] }, { say: "I'll buy you the wheel", flag: "wheel", then: ["you will NOT", "screenshot taken"] }] }])),
  bins: S("dad", () => ["Bins", "Thursday", { pick: [{ say: "It's Wednesday", then: ["Exactly"] }, { say: "I'm in a league, Dad", then: ["The bins are also in a league", "Theirs is on Thursday"] }] }]),
  watch: S("dad", (best, track) => ["Not that I'm watching", `But ${best} at ${track} was tidy`, "You braked later than the lap before", { pick: [{ say: "You ARE watching", then: ["The tablet was on", "In the kitchen", "Under a tea towel"] }, { say: "Thanks, Dad", then: ["You're letting it run wide out of the slow one", "Good night"] }] }]),
  chicken: S("mum", (how) => [how === "cold" ? "Was the chicken warm all the way through?" : how === "late" ? "Your father says you ran back up the stairs" : how === "no" ? "The chicken is still here. It looks sad" : "You ate it!!! I saw the plate", { pick: how === "no" ? [{ say: "I had a race", then: ["The chicken doesn't know that"] }, { say: "Leave it for me", then: ["It's on the second shelf. With a note"] }] : [{ say: how === "cold" ? "Mostly" : "It was great", then: [how === "cold" ? "Mostly!!" : "It was only chicken", "Two minutes next time. Not one"] }, { say: "I started last because of it", then: ["But you started with something in your stomach"] }] }]),
  bang: S("mum", () => ["What was that bang last night", "The whole shelf shook", { pick: [{ say: "I hit a wall. In the game", then: ["Then drive a bit more to the left darling"] }, { say: "Nothing!", then: ["It didn't sound like nothing. It sounded like insurance"] }] }]),
  proud: S("tilda", () => ["You're awake too, aren't you", "I've gone through the data from the last ten races", "You brake later when it's going well and earlier when you're thinking about something", "What are you thinking about?", { pick: [{ say: "What happens after this", then: ["Same", "Nobody told me what's after the last series either", "Whatever it is, I'm coming"] }, { say: "Chicken, mostly", then: ["I KNEW that was a microwave"] }] }]),
  grown: S("mum", () => ["I looked into your room and you were gone", "I mean you were there. But you were gone", "You looked happy", "I closed the door quietly xx"]),
  last: S("mika", () => ["it's the last one tonight isn't it", { pick: [{ say: "If it goes well", then: ["it will", "and if it doesn't i'm still coming over"] }, { say: "Don't say that", then: ["ok. it's just some race. on some night. no reason why i'm sitting on your stairs"] }] }]),
  // After the call.
  real: S("mika", () => ["REAL CARS", "with DOORS", { pick: [{ say: "Formula cars don't have doors", then: ["how do you get IN"] }, { say: "You're coming to every race", then: ["i already told work i'm ill", "all year"] }] }]),
} satisfies Record<string, { who: Who; steps: (...a: string[]) => Step[] }>;
export type ChatId = keyof typeof CHATS;

/** One-line reactions, for nights when nobody has anything bigger to say. */
const REACT: Record<"win" | "pod" | "ok" | "bad" | "out", [Who, string][]> = {
  win: [["mika", "I SCREAMED. the neighbours know your name now"], ["mum", "Your father cheered at the oven. Did you win?"], ["dad", "First. Good. Don't get used to the noise"], ["gran", "MIKA SHOWED ME ON THE TELEPHONE. IS THAT YOU IN THE FRONT? GRAN"], ["mika", "someone at work has you as their background. it's me. i'm someone"], ["wren", "Enjoy it. I've watched your last lap four times."]],
  pod: [["mika", "do you get a real trophy or like a picture of a trophy"], ["dad", "Third's still a medal"], ["mum", "Lovely!! Did you have dinner"], ["wren", "Close. Closer than I'd like."], ["mika", "podium podium podium. i'm saying it like a song"]],
  ok: [["mika", "you overtook the green one. i hate the green one. thank you"], ["dad", "Solid. Like a table"], ["mum", "Is the middle good? It looked busy in the middle"], ["gran", "YOU WERE NOT LAST. I COUNTED. GRAN"], ["mika", "points are points. that's what the lady in your ear says"]],
  bad: [["mika", "ok that was ugly but i've seen you play mini golf"], ["dad", "Tomorrow"], ["mum", "There's ice cream. Behind the peas"], ["gran", "SOMEBODY HAS TO DRIVE AT THE BACK. IT IS VERY POLITE. GRAN"]],
  out: [["mika", "are you ok. just write ok"], ["dad", "Was that a wall"], ["mum", "Darling the thing on Dad's tablet says OUT. Out where??"], ["wren", "I saw it. You did nothing wrong. Next time do it later."], ["gran", "I DID NOT LOOK. IS IT OVER. GRAN"]],
};

// --- The phone ------------------------------------------------------------------------------------------
const file = (who: Who, me: 0 | 1, t: string): void => { const c = C().chat, a = (c[who] ??= []); a.push([me, t]); if (a.length > 60) a.splice(0, a.length - 60); };
/** Somebody has written. It waits on the phone until you look. */
export function send(id: ChatId, ...args: string[]): void { C().inbox.push([id, ...args]); persist(true); }
function word(who: Who, t: string): void { file(who, 0, t); if (!C().fresh.includes(who)) C().fresh.push(who); persist(true); }
/** Several lines from one person, already there when you look. */
export const tell = (who: Who, lines: string[]): [string, string] => { for (const x of lines) word(who, x); return [PEOPLE[who].name, lines.at(-1)!]; };
export const unread = (): number => new Set([...C().fresh, ...C().inbox.map(([id]) => CHATS[id as ChatId]?.who)].filter(Boolean)).size;
const headline = (): [string, string] | null => { const q = C().inbox.at(-1), k = q && CHATS[q[0] as ChatId]; if (k) { const first = (k.steps as (...a: string[]) => Step[])(...q.slice(1)).find((x) => typeof x === "string") as string | undefined; return [PEOPLE[k.who].name, first ?? "Sent a picture"]; } const w = C().fresh.at(-1) as Who | undefined; return w ? [PEOPLE[w].name, C().chat[w]!.at(-1)![1]] : null; };
const avatar = (w: Who): HTMLElement => { const p = PEOPLE[w], q = face({ who: p.name, ...(p.av ? { av: p.av } : {}) }); if (!p.av) q.style.background = p.tint; return q; };
let shown = "";
/** Drops in from the top edge of whatever is open, once for each piece of news. */
export function drop(say = headline(), aside = false): void { if (!say || shown === say.join()) return; shown = say.join(); const root = document.getElementById("ui")!; const b = el("div", { class: `drop out-here ${aside ? "aside" : ""}` }, el("b", {}, say[0]), el("span", {}, say[1])); root.append(b); audio.ui("type"); setTimeout(() => b.classList.add("gone"), 5200); setTimeout(() => b.remove(), 5800); }

const bubble = (me: 0 | 1, t: string): HTMLElement => (t.startsWith("pic:") ? el("p", { class: "bub img" }, el("img", { src: pic(`${t.slice(4).split("|")[0]}.webp`), alt: t.split("|")[1] ?? "" })) : el("p", { class: `bub ${me ? "me" : ""}` }, t));
/** Opens the phone: straight into one conversation, or the list of people. */
export function phone(open: Who | null = null): Promise<void> {
  for (const d of document.querySelectorAll(".drop.out-here")) d.remove();
  return ask<void>((done) => {
    const wrap = el("div", { class: "phone chat" }), status = () => el("div", { class: "p-status" }, el("b", {}, at(0)), el("i", { class: "bat", style: { "--k": "0.7" } })); let live = 0, back: () => void = done, l!: Layer; const shut = (name: string) => el("button", { type: "button", class: "c-back back", "aria-label": name, onclick: () => back() }, icon("back"));
    const list = () => {
      live++; back = done; clear(wrap); const who = (Object.keys(PEOPLE) as Who[]).filter((w) => C().chat[w]?.length || C().inbox.some(([id]) => CHATS[id as ChatId]?.who === w)), isNew = (w: Who) => C().fresh.includes(w) || C().inbox.some(([id]) => CHATS[id as ChatId]?.who === w), order = [...who.filter(isNew), ...who.filter((w) => !isNew(w))];
      wrap.append(status(), el("header", { class: "c-top" }, shut("Put the phone away"), el("b", {}, "Messages")), el("div", { class: "threads" }, ...order.map((w, i) => { const n = isNew(w), b = el("button", { type: "button", class: `thread ${n ? "new" : ""}`, onclick: () => void thread(w) }, avatar(w), el("span", {}, el("b", {}, PEOPLE[w].name), el("small", {}, C().inbox.some(([id]) => CHATS[id as ChatId]?.who === w) ? "New messages" : (C().chat[w]?.at(-1)?.[1] ?? "").replace(/^pic:.*/, "Picture"))), n ? el("i", { class: "dot" }) : null); if (!i) b.dataset.first = ""; return b; }), order.length ? null : el("p", { class: "none" }, "Nobody has written yet.")), el("div", { class: "p-bar", "aria-hidden": "true" }, icon("home"), icon("talk"), icon("find"), icon("bell"))); ((wrap.querySelector(".thread") ?? wrap.querySelector("button")) as HTMLElement | null)?.focus({ preventScroll: true });
    };
    const thread = async (w: Who): Promise<void> => {
      const mine = ++live, log = el("div", { class: "log", "aria-live": "polite" }), foot = el("div", { class: "answers" }), sub = el("small", {}, PEOPLE[w].sub), old = C().chat[w] ?? []; C().fresh = C().fresh.filter((x) => x !== w); let gone = false; const on = () => live === mine && wrap.isConnected && !gone, quit = () => { gone = true; if (open) done(); else list(); }; back = quit;
      clear(wrap); wrap.append(status(), el("header", { class: "c-top" }, shut(open ? "Put the phone away" : "All messages"), avatar(w), el("div", {}, el("b", {}, PEOPLE[w].name), sub)), log, foot); for (const [me, t] of old) log.append(bubble(me, t)); const down = () => { log.scrollTop = log.scrollHeight; }; down();
      const add = (me: 0 | 1, t: string) => { file(w, me, t); if (on()) { const b = bubble(me, t); b.classList.add("pop"); log.append(b); down(); } };
      const go = async (steps: Step[], quiet: boolean): Promise<void> => {
        for (const s of steps) {
          if (typeof s === "string" || "pic" in s) { const t = typeof s === "string" ? s : `pic:${s.pic}|${s.alt}`; if (on() && !quiet) { const d = el("p", { class: "bub dots", "aria-hidden": "true" }, el("i"), el("i"), el("i")); log.append(d); text(sub, "typing"); down(); await seconds(Math.min(1.9, 0.55 + t.length * 0.022)); d.remove(); text(sub, PEOPLE[w].sub); } add(0, t); if (on() && !quiet) { audio.ui("type"); await seconds(0.35); } }
          else if ("wait" in s) { if (on()) await seconds(s.wait); }
          else { const a = on() ? await new Promise<(typeof s.pick)[number] | null>((res) => { const row = s.pick.map((o, i) => { const b = el("button", { type: "button", class: "answer", onclick: () => res(o) }, o.say); if (!i) setTimeout(() => b.focus({ preventScroll: true }), 30); return b; }); clear(foot); foot.append(...row); down(); back = () => { res(null); quit(); }; }) : null; clear(foot); back = quit; if (!a) { file(w, 1, "Seen"); return; } if (a.flag) note(a.flag); add(1, a.say); await seconds(0.7); await go(a.then, false); }
        }
      };
      const todo = C().inbox.filter(([id]) => CHATS[id as ChatId]?.who === w); C().inbox = C().inbox.filter((q) => !todo.includes(q)); persist(true); for (const [id, ...a] of todo) { await seconds(0.4); await go((CHATS[id as ChatId].steps as (...x: string[]) => Step[])(...a), false); } persist(true);
      if (!on()) return; const end = button(open ? "Put the phone away" : "Back", quit, { class: "answer end" }); foot.append(end); end.focus({ preventScroll: true }); down();
    };
    l = layer("phone-layer", wrap); l.back = () => back(); if (open) void thread(open); else list(); return l;
  });
}

// --- After a drive -----------------------------------------------------------------------------------------
export interface Night { pos: number; out: boolean; best: number; bang: boolean; track: string }
/** Decides who writes to you after a race: a piece of the story if one is due, a reaction if not. */
export function afterRace(o: Night): void {
  const c = C(), n = c.totalNights, how = o.out ? "out" : o.pos === 1 ? "win" : o.pos <= 3 ? "pod" : o.pos <= 12 ? "ok" : "bad", place = ordinal(o.pos), did = (k: string) => c.seen.includes(k);
  const beats: [string, boolean, () => void][] = [
    ["last", c.stage === 5 && c.round === 1, () => send("last")],
    ["first", n >= 1, () => send("first", how === "ok" || how === "bad" ? place : how)], ["chicken", did("door:chicken"), () => send("chicken", c.mem.find((x) => x.startsWith("food:"))?.slice(5) ?? "no")], ["after", knows("came"), () => send("after", how)], ["app", n >= 2, () => send("app")], ["bang", o.bang && n >= 2, () => send("bang")], ["over", n >= 4, () => send("over")], ["truth", n >= 5 && did("app"), () => send("truth")], ["bday", n >= 6, () => send("bday")], ["wren", n >= 8, () => send("wren")], ["cake", n >= 9 && did("bday"), () => send("cake")], ["power", n >= 10, () => send("power")], ["watch", n >= 11 && o.best < 1e6, () => send("watch", time(o.best), o.track)], ["fair", n >= 12, () => send("fair")], ["wheel", n >= 13 && did("fair"), () => send("wheel")], ["bins", n >= 14, () => send("bins")], ["proud", n >= 15, () => send("proud")], ["grown", n >= 17, () => send("grown")],
  ];
  const b = beats.find(([k, ok]) => ok && !did(k)); if (b) { c.seen.push(b[0]); b[2](); return; }
  const pool = REACT[how].map((x, i) => [x, `${how}${i}`] as const).filter(([, k]) => !did(k)); if (pool.length && n % 3 !== 2) { const [[w, t], k] = pool[(c.seed + n) % pool.length]!; c.seen.push(k); word(w, t); }
}
/** The Steward knows you were out. */
export const stewardOn = (): Line | null => { if (knows("fair") && C().seen.includes("wheel") && !C().seen.includes("w_fair")) { C().seen.push("w_fair"); return "w_fair"; } return null; };

// --- Before a race: somebody is at the door -----------------------------------------------------------------
export interface Door { intro: Line[]; scenes: Scene[]; late: boolean; /** Somebody in the room has something to say at the end. */ after: ((pos: number) => Line) | null }
interface Plate { id: Meal; call: Line; clock: number; times: [number, number, number]; good: [number, number]; lines: [cold: string, warm: string, hot: string] }
const PLATES: Record<Meal, Plate> = {
  chicken: { id: "chicken", call: "m_chicken", clock: 128, times: [60, 90, 120], good: [68, 112], lines: ["Cold in the middle. You eat it anyway.", "Warm. Properly warm.", "It is now mostly steam."] },
  lasagne: { id: "lasagne", call: "m_lasagne", clock: 150, times: [90, 120, 150], good: [96, 138], lines: ["The outside is lava. The inside is Tuesday.", "Every layer. All six.", "You can hear it."] },
  soup: { id: "soup", call: "m_soup", clock: 100, times: [40, 60, 90], good: [46, 78], lines: ["Room temperature. The room is cold.", "Mushroom. Better than four out of ten.", "Half of it is on the ceiling."] },
};
const mmss = (s: number): string => { const q = Math.max(0, Math.ceil(s)); return `${Math.floor(q / 60)}:${String(q % 60).padStart(2, "0")}`; };

/** Two minutes in the kitchen while twenty others sit on the grid. */
async function cook(P: Plate): Promise<"cold" | "warm" | "hot" | "late"> {
  audio.score("off"); const K = await cover("", () => kitchen(P.id)); void clearLens(0.8); let clock = P.clock, rate = 1, hot = 0, stop = false; K.show = mmss(0); const at0 = el("b", {}, mmss(clock)), race = el("div", { class: "k-clock" }, el("span", {}, "Lights out in"), at0);
  const tick = (dt: number) => { const d = dt * dev.speed; clock -= d * rate; text(at0, clock > 0 ? mmss(clock) : "0:00"); race.classList.toggle("hurry", clock < 25); }; engine.each.add(tick); document.getElementById("ui")!.append(race);
  const pickTime = await ask<number>((done) => layer("k-pick", el("p", { class: "k-say" }, "How long?"), el("nav", { class: "row-nav" }, ...P.times.map((t, i) => button(mmss(t), () => done(t), { class: `btn ${i === 1 ? "main" : ""}`, first: i === 1 })))));
  K.on = true; audio.oven(true); rate = 7; let left = pickTime; const total = pickTime; let talked = false; const run = (dt: number) => { const d = dt * dev.speed * 7; left -= d; hot += d; K.show = mmss(left); K.heat = Math.min(1, hot / 100); if (left <= 0) stop = true; };
  engine.each.add(run); const L = layer("k-pick aside", el("nav", { class: "row-nav" }, button("Open the door", () => { stop = true; }, { class: "btn main", first: true, note: "Before it wakes everybody" }))); while (!stop) { await seconds(0.05); if (!talked && hot > total * 0.45) { talked = true; void narrate(C().mem.includes("dad:who") ? "d_kitchen2" : "d_kitchen"); note("dad:who"); } } L.close(); engine.each.delete(run); K.on = false; K.open = true; audio.oven(false); rate = 1; const full = left <= 0.5; K.show = mmss(left); audio.ding(full ? 3 : 0);
  const how = hot < P.good[0] ? "cold" : hot > P.good[1] ? "hot" : "warm"; await seconds(0.7); await narrate({ who: "you", text: P.lines[how === "cold" ? 0 : how === "warm" ? 1 : 2], sec: 2 }); rate = 9; void narrate("m_light"); await seconds(1.7); const late = clock <= 0; rate = 0; engine.each.delete(tick); await tween(0.5, (k) => { engine.post.state.fade = k; }); race.remove(); return late ? "late" : how;
}

type Caller = (room: Room, D: Door) => Promise<Room>;
const again = async (): Promise<Room> => { const r = await cover("", () => { const q = bedroom(); void q.go("desk", 0); return q; }); void clearLens(0.8); return r; };
const meal = (m: Meal): Caller => async (room, D) => {
  const P = PLATES[m]; audio.knock(); await narrate(P.call); const go = await ask<boolean>((done) => layer("dialog door", el("h2", {}, `Lights out in ${mmss(P.clock)}`), el("nav", { class: "row-nav" }, button(m === "soup" ? "Go and eat the soup" : "Go and warm it up", () => done(true), { class: "btn main", first: true }), button("Not now, Mum!", () => done(false))))); if (!go) { if (m === "chicken") { C().mem = C().mem.filter((x) => !x.startsWith("food:")); note("food:no"); } await narrate("m_notnow"); return room; }
  await narrate("w_kitchen"); const how = await cook(P); C().mem = C().mem.filter((x) => !x.startsWith("food:")); note(`food:${how}`); D.late = how === "late"; D.intro.push(how === "late" ? "w_kitchen2" : how === "warm" ? "e_chew" : "e_chew2"); return again();
};
const DOORS: { id: string; from: number; if?: () => boolean; run: Caller }[] = [
  { id: "family", from: 0, if: () => C().stage === 5 && C().round === 2, run: async (room, D) => { audio.knock(); await narrate("m_quiet"); D.intro.push("e_quiet"); D.scenes.push({ at: 0.86, run: (_, r) => void r.say("d_race", 6) }); return room; } },
  { id: "chicken", from: 0, run: meal("chicken") },
  { id: "screw", from: 2, run: async (room, D) => { audio.knock(); await narrate("d_screw"); const on = await ask<boolean>((done) => layer("dialog door", el("h2", {}, "The one with the yellow handle"), el("nav", { class: "row-nav" }, button("On the shelf, Dad!", () => done(true), { class: "btn main", first: true }), button("I'm a bit busy!", () => done(false))))); if (on) await narrate("d_screw2"); D.intro.push("e_man"); return room; } },
  { id: "guest", from: 4, if: () => knows("guest"), run: async (room, D) => { audio.knock(); await narrate("i_sit"); note("came"); D.after = (pos) => (pos === 1 ? "i_win" : "i_end"); D.intro.push("e_plus"); D.scenes.push({ at: 0.22, run: (_, r) => void r.say("i_brake", 4) }, { at: 0.5, run: (_, r) => void r.say("i_who", 4) }, { at: 0.74, run: (_, r) => void r.say("i_breathe", 4) }); return room; } },
  { id: "router", from: 5, run: async (room, D) => { D.scenes.push({ at: 0.42, run: (s, r) => { r.say("d_router", 9); void (async () => { await seconds(3.4); if (s.disposed) return; const p = engine.post.state, calm = save.settings.calm; audio.muffle(true); await tween(0.25, (k) => { p.glitch = calm ? 0 : k * 0.8; p.fade = k * (calm ? 0.35 : 0.45); }); r.say("e_drop", 10); await seconds(1.5); await tween(0.5, (k) => { p.glitch = calm ? 0 : 0.8 * (1 - k); p.fade = (calm ? 0.35 : 0.45) * (1 - k); }); audio.muffle(false); await seconds(3); if (s.disposed) return; await r.wait(); r.say("d_router2", 9); await seconds(1); await r.wait(); r.say("w_router", 9); })(); } }); return room; } },
  { id: "lasagne", from: 7, run: meal("lasagne") },
  { id: "gran", from: 9, run: async (room) => { audio.knock(); await narrate("m_phone"); await narrate("g_vest"); await ask<void>((done) => layer("dialog door", el("h2", {}, "Are you wearing a vest?"), el("nav", { class: "row-nav" }, button("Yes, Gran", () => done(), { class: "btn main", first: true }), button("Two, Gran", () => done())))); await narrate("g_vest2"); return room; } },
  { id: "soup", from: 12, run: meal("soup") },
  { id: "shout", from: 14, run: async (room, D) => { D.scenes.push({ at: 0.88, run: (_, r) => void r.say("d_race", 6) }); return room; } },
];
/** One thing at most happens between closing the laptop and the lights. */
export async function beforeRace(room: Room): Promise<Door> {
  const D: Door = { intro: [], scenes: [], late: false, after: null }, c = C(), d = DOORS.find((x) => !c.seen.includes(`door:${x.id}`) && c.totalNights >= x.from && (!x.if || x.if())); if (!d) return D; c.seen.push(`door:${d.id}`); persist(true); await d.run(room, D); persist(true); return D;
}
/** The first evening: you have just got in, and one person has noticed. */
export async function gotIn(room: Room, name: string, place: number): Promise<void> { C().seen.push("in"); send("in", name, `${ordinal(Math.min(place, GRID))}`); room.phoneOn = 1; audio.ui("type"); await room.go("phone", 1.6); await phone("mika"); room.phoneOn = 0; }
