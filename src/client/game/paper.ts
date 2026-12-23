/** "The Apex": what a small paper makes of every league night. */
import { rng } from "../../sim/math.ts";
import { type Item, save } from "../store.ts";
import { TALK } from "./post.ts";
import type { How } from "./wall.ts";

export interface Report { n: number; track: string; how: How; pos: number; of: number; winner: string; second: string; out: number; bang: boolean; pic: string; /** Where you are in the league now, and who leads it. */ place: number; leader: string }
/** How the paper speaks of you. */
interface Who { they: string; them: string; do: string }
const WORDS = { they: { they: "they", them: "them", do: "do" }, she: { they: "she", them: "her", do: "does" }, he: { they: "he", them: "him", do: "does" } } satisfies Record<string, Who>;
type T = (o: Report, me: string, w: Who) => [string, string];
const last = (n: string): string => n.split(" ").at(-1)!, Up = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const RACE: T[] = [
  (o) => [`${last(o.winner)} wins at ${o.track}`, `${o.winner} led when it counted. ${last(o.second)} came second and said the car was "fine", in a voice that wasn't.${o.out ? ` ${o.out === 1 ? "One car" : `${o.out} cars`} did not see the flag.` : " All twenty-one came home, which nobody here can remember happening."}`],
  (o) => [`${o.track}: ${last(o.winner)}, then daylight`, `"I looked in the mirror and there was only road," said ${o.winner} afterwards. ${o.second} was on that road, a little further back.`],
  (o) => [`One night, one ${last(o.winner)}`, `Everybody had a plan for ${o.track}. ${o.winner} had a car. Second was ${o.second}, who has asked us not to print what was said on the radio.`],
  (o) => [`${last(o.second)} close, ${last(o.winner)} closer`, `The last lap at ${o.track} went to ${o.winner}. ${o.second} will be thinking about the slow corner for a while. So will we.`],
];
const WIN: T[] = [
  (o, me, w) => [`Seat 21 wins at ${o.track}`, `Four million people entered the draw. The one who got the last seat won last night. ${me} crossed the line in front of ${o.second}. Then, we are told, ${w.they} sat very still for about a minute.`],
  (o, me) => [`${me}. Remember the name, we had to`, `Our reporter had the winner down as "the one with the stripes". That has been corrected. ${me} won at ${o.track}, ahead of ${o.second}.`],
  (o, me) => [`Nobody caught ${me}`, `It was tried. ${last(o.second)} tried it twice on the last lap. At the flag ${o.track} belonged to a bedroom somewhere with a yellow mug in it.`],
];
const YOU: Record<Exclude<How, "win">, T[]> = {
  pod: [(o, me, w) => [`${me} on a podium that isn't there`, `P${o.pos}. In the simulation the top three get no stairs, no cup and no bottle. A neighbour says ${w.they} stood on the bed.`], (o, me) => [`A trophy's worth of ${me}`, `P${o.pos} at ${o.track}, and not a panel out of place. The stewards had nothing to look at and looked at it anyway.`]],
  ok: [(o, me) => [`Quiet points for ${me}`, `P${o.pos}. No drama, no contact, no headline, which is why this is the headline.`], (o, me) => [`${me}: the middle has a face`, `Every league has somebody who is always in the picture and never in the caption. P${o.pos} at ${o.track}. We are changing that. Hello, ${me}.`], (o, me) => [`"I was right behind the interesting bit"`, `${me} finished P${o.pos} and had the best view of everything that happened in front.`]],
  bad: [(o, me, w) => [`A long evening for ${me}`, `P${o.pos}. The car was all right. The tyres were all right. We asked ${w.them} what happened and got a very good answer that we can't print.`], (o, me) => [`${me} defends the back row`, `Nobody got past from behind. There was nobody behind. P${o.pos} at ${o.track}.`]],
  out: [(o, me) => [`${me} parks it`, `Not where it is allowed, and not in one piece. The wall at ${o.track} is doing well and thanks everybody for the cards.`], (_, me, w) => [`Wall 1, ${me} 0`, `"I had it," said ${me}. For a while that was true. ${Up(w.they)} waved to the crane.`]],
};
const TABLE: T[] = [
  (o, me, w) => o.place === 1 ? [`${me} leads the league`, `Top of the table after ${o.track}. ${Up(w.they)} asked us not to make a fuss, so this is a small article.`] : [`Who's leading? ${last(o.leader)}`, `${o.leader} is on top of the league. ${me} is ${o.place <= 3 ? "among the three who would go up" : o.place <= 10 ? "in the part of the table that gets one more chance" : "further down, with a good view of it"}.`],
  (o, me) => [`The table after ${o.track}`, o.place <= 3 ? `If the season ended today, ${me} would go up. It doesn't end today. We checked.` : o.place <= 10 ? `${me} is ${o.place}th, which is not up and not out. It's the waiting room, with nicer chairs.` : `${me} needs points, and soon. There are some lying about at the front.`],
];
/** Small things from round the circuits. Each is printed once. */
const ODD: [string, string][] = [
  ["Marshal 7 says yes", "The person with the bed sheet at turn four has had an answer. It was given by flag. Green."], ["Found: one left glove", "It has a number inside. The other one is presumably still driving."], ["Lamp 14 is flickering", "It has been flickering in every race since the first season. Engineers say there is no lamp 14."], ["Pigeons at the hairpin", "Two of them watch every session from the same post. One appears to be taking notes."],
  ["Tyre maker denies everything", "\"Our tyres are round,\" says Tarn Tyres. Nobody had said they weren't."], ["The kettle in the commentary box", "It whistled for the whole of lap nine. Forty thousand people wrote in to ask who the new driver was."], ["Longest pit stop of the year", "Somebody asked the crew how their day was. They told him."], ["Reader's letter", "\"Why does the safety car always win?\" It doesn't, Emil. It only looks like that. Yours, the editors."],
  ["Crowd sings the wrong song", "They knew all the words, though."], ["A quiet word about turn eleven", "There are only ten turns. Three drivers have mentioned the eleventh."], ["Bakery sponsors a kerb", "It is now the only kerb in the league with poppy seeds."], ["Lost property", "Two umbrellas, a folding chair, a wing mirror. The wing mirror was collected at speed."],
  ["Correction", "Last week we wrote that the race started at eight. It started when you logged in. We apologise."], ["Weather", "Dry. It was decided."], ["The bed sheet of the week", "\"MY BOSS THINKS I'M ILL\". The boss writes: \"No, I'm in row six.\""], ["Old champion found in shed", "He was looking for a tape. He is fine and would like to be left there."],
  ["Record at the noodle stand", "Eleven portions in one safety car period. The holder wants to stay unnamed and lie down."], ["Who paints the lines?", "They are fresh every night. Nobody has ever seen a brush."], ["Dog barks at braking points", "\"He is usually right,\" says the owner. Several teams have been in touch."], ["Big wheel gets stuck", "For the third year. Those on board voted to stay up there until the flag."],
  ["The road behind the last stand", "Readers ask where it goes. The league says there is no road. It has lamps, though."], ["Trophy cabinet for sale", "Almost unused. Apply to number 44."], ["Statistics corner", "Four of the last five races were won by somebody who had eaten beforehand. The fifth regrets it."], ["Closing words", "The editors thank everybody who still reads to the end. You know who you are. So do we."],
];
/** The answers you gave, word for word, once there is an issue to put them in. */
function interview(n: number, me: string, w: Who, said: number[]): Item { const a = TALK.qs.map(([, l], i) => l[said[i] ?? 0]!); return { n, h: `"${a[0]}"`, t: `Four million people wanted the seat. ${me} has it, so we asked how it feels. We asked why ${w.them}. "${a[0]}." We asked what ${w.they} ${w.do} in the last hour before a race. "${a[1]}." And to the people who say it isn't real? "${a[2]}." Then ${w.they} had to go. It was eight o'clock.` }; }
/** Writes tonight's pieces and puts them on top of the pile. */
export function print(o: Report): void {
  const c = save.career, me = save.driver.name || "The driver", w = WORDS[save.driver.pronoun], r = rng(c.seed + o.n * 53), pick = (l: T[]): Item => { const [h, t] = l[Math.floor(r() * l.length)]!(o, me, w); return { n: o.n, h, t }; }, odd = ODD[(c.seed + o.n * 5) % ODD.length]!, pic = o.pic ? { pic: o.pic } : {}, talk = c.mail.find((m) => m.id === "ask" && m.said), items: Item[] = o.how === "win" ? [{ ...pick(WIN), ...pic }] : [{ ...pick(YOU[o.how]), ...pic }, pick(RACE)];
  if (talk && !c.seen.includes("printed")) { c.seen.push("printed"); items.splice(1, 0, interview(o.n, me, w, talk.said!)); } if (o.place) items.push(pick(TABLE)); items.push({ n: o.n, h: odd[0], t: odd[1] }); c.paper = [...items, ...c.paper].slice(0, 20);
}
