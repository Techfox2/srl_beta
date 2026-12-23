/**
 * Racing in reality: the professional season after the career, and the sponsors who pay for it.
 * Pure rules, no storage and no drawing. The player is always entrant 0 of the field.
 */
import { GRID, leagueField, pointsFor, referenceLap, STAGES, standings, type Round } from "./career.ts";
import { getTrack, trackSpec } from "./catalog.ts";
import { clamp } from "./math.ts";
import type { Entrant, Race } from "./race.ts";
import type { TimeOfDay } from "./track.ts";
import { condition, type Condition } from "./vehicle.ts";

export interface ProRound { track: string; car: string; time: TimeOfDay; wet: boolean; laps: number; stops: number; /** What the weather board says. */ air: number }
export interface Series { id: string; name: string; short: string; line: string; dates: [track: string, time: TimeOfDay, air: number][] }
/** One season in each of the six cars. Six weekends, no beam, no Steward. */
export const SERIES: Series[] = [
  { id: "stock", name: "Summer Oval Tour", short: "Stock", line: "Banks, infields, sunburn, and a motorhome park behind turn three.", dates: [["daytonaoval", "day", 24], ["concord", "night", 19], ["klettwitz", "dusk", 17], ["loudon", "day", 18], ["daytona", "dusk", 22], ["speedwayoval", "day", 27]] },
  { id: "cup", name: "The Coast Cup", short: "Cup", line: "Twenty-one identical cars and nobody who agrees that they are.", dates: [["zandvoort", "day", 16], ["longbeach", "day", 23], ["suzuka", "rain", 15], ["monterey", "day", 19], ["monaco", "dusk", 21], ["macau", "day", 26]] },
  { id: "gt", name: "Grand Touring Six", short: "GT", line: "Big wings, bigger lorries, one stop.", dates: [["bathurst", "dawn", 13], ["silverstone", "day", 18], ["francorchamps", "rain", 12], ["spielberg", "day", 21], ["suzuka", "day", 24], ["monza", "dusk", 20]] },
  { id: "formula", name: "The World Championship", short: "Formula", line: "The one Ida Halden rang you about.", dates: [["monaco", "day", 22], ["speedwayoval", "day", 26], ["silverstone", "rain", 13], ["monza", "day", 25], ["singapore", "night", 29], ["saopaulo", "dusk", 23]] },
  { id: "volt", name: "City Current", short: "Volt", line: "Closed streets, open windows, somebody's laundry over the pit wall.", dates: [["longbeach", "day", 22], ["monaco", "day", 20], ["nuremberg", "day", 18], ["pau", "rain", 11], ["baku", "dusk", 24], ["macau", "night", 21]] },
  { id: "proto", name: "Prototype Six", short: "Prototype", line: "The fastest way round anything with a roof over it.", dates: [["daytona", "night", 12], ["monterey", "day", 19], ["imola", "day", 21], ["francorchamps", "dusk", 14], ["speedway", "day", 23], ["saopaulo", "dusk", 24]] },
];
/** Which car a series brings to a circuit. */
export const carAt = (series: string, track: string): string => (series === "formula" && trackSpec(track).kind === "oval" ? "formula-oval" : series);
/** About six minutes of racing, one stop where there is a pit lane and a series that makes them. */
export function proRound(series: number, round: number): ProRound {
  const S = SERIES[series]!, [track, time, air] = S.dates[round]!, car = carAt(S.id, track), wet = time === "rain", laps = clamp(Math.round(370 / referenceLap(track, car, wet)), 3, 14);
  return { track, car, time, wet, air, laps, stops: S.id !== "stock" && S.id !== "cup" && getTrack(track).pit ? 1 : 0 };
}
/** Races for strangers who meet online: the league's nights in this car, and the weekends of the professional season. Each is worked out only when somebody asks for it, because that builds the circuit. */
export function meets(car: string): (() => Round & { time?: TimeOfDay })[] {
  return [...STAGES.flatMap((s) => s.rounds.filter((r) => r.car === car).map((r) => () => r)), ...SERIES.flatMap((s, i) => s.dates.flatMap(([track], k) => (carAt(s.id, track) === car ? [() => { const r = proRound(i, k); return { track, car, laps: r.laps, wet: r.wet, stops: r.stops, ...(r.wet ? {} : { time: r.time }) }; }] : [])))];
}
export const ROUNDS = 6;
/** Out here everybody got through the funnel, or something like it. */
export function proField(seed: number, season: number, player: { name: string; num: number }, difficulty: number): Entrant[] {
  return leagueField(seed ^ 0x5a17, 5, 1, season, player, difficulty).map((e, i) => (i && e.ai ? { ...e, ai: { ...e.ai, skill: clamp(e.ai.skill + 0.015 * Math.min(6, season - 1), 0.02, 1), steady: Math.min(1, e.ai.steady + 0.1) } } : e));
}

/** What one race looked like, as far as a sponsor cares. */
export interface ProResult { pos: number; of: number; grid: number; out: boolean; dq: boolean; penalty: number; warnings: number; fastest: boolean; ahead: boolean; led: number; late: number; condition: Condition }
export type Goal = "finish" | "clean" | "gain" | "whole" | "late" | "ten" | "lead" | "rival" | "five" | "fastest" | "podium" | "win";
export const GOALS: Record<Goal, string> = {
  finish: "Finish the race", clean: "No warnings, no penalties", gain: "Finish three places higher than you start", whole: "Bring the car home in one piece", late: "Overtake somebody on the last lap", ten: "Finish in the top ten",
  lead: "Lead for two minutes in all", rival: "Finish ahead of Wren Halloway", five: "Finish in the top five", fastest: "Set the fastest lap of the race", podium: "Finish on the podium", win: "Win",
};
export function met(g: Goal, r: ProResult): boolean {
  if (r.dq) return false; const home = !r.out;
  switch (g) {
    case "finish": return home; case "clean": return home && r.penalty === 0 && r.warnings === 0; case "gain": return home && r.grid - r.pos >= Math.min(3, r.grid - 1); case "whole": return home && (r.condition === "fine" || r.condition === "scratched");
    case "late": return home && (r.late > 0 || r.pos === 1); case "ten": return home && r.pos <= 10; case "lead": return r.led >= 120; case "rival": return home && r.ahead; case "five": return home && r.pos <= 5; case "fastest": return r.fastest; case "podium": return home && r.pos <= 3; case "win": return home && r.pos === 1;
  }
}

export interface Sponsor {
  id: string; name: string; /** How the name is written on the car. */ mark: string; what: string; want: Goal; /** For every race, met or not. */ pay: number; /** Thousands of followers before they ring. */ fame: number;
  /** Their colours: base, second, third, pattern. */ paint: [string, string, string, number];
  hello: string; good: string; bad: string; bye: string;
}
/** All invented. Some of them you know from the boards by the track, one from an advert at one in the morning. */
export const SPONSORS: Sponsor[] = [
  { id: "halftime", name: "Halftime Soup", mark: "HALFTIME", what: "Soup in tins. Mostly mushroom.", want: "finish", pay: 1800, fame: 0, paint: ["#e9e6df", "#8c1410", "#c8a15a", 7], hello: "We make a soup that people rate four out of ten. We'd like it on a car that gets to the end.", good: "Warm, solid, there at the end. That's the whole brand.", bad: "Our tin was upside down on television.", bye: "We've decided to put the logo on the tin instead. It moves less." },
  { id: "futurepath", name: "Futurepath", mark: "FUTUREPATH", what: "Certificates in Office Administration.", want: "clean", pay: 2600, fame: 0, paint: ["#f0efe9", "#10285a", "#75e8f1", 1], hello: "You never finished your application with us. We'd now like to finish one with you. Tidy driving, please.", good: "Not one complaint. You would have been wonderful at filing.", bad: "We've had an e-mail. About your conduct.", bye: "Unfortunately we have decided to move forward with other candidates." },
  { id: "pigeon", name: "Pigeon Post", mark: "PIGEON POST", what: "Parcels. They arrive.", want: "gain", pay: 2400, fame: 0, paint: ["#7b818c", "#f0efe9", "#5cc2b0", 3], hello: "We start late and we get there. Do the same and we'll get along.", good: "Started behind, arrived in front. Frame it.", bad: "You were overtaken by a van. We don't have a van.", bye: "We tried to deliver this in person. You weren't in." },
  { id: "gran", name: "Gran's Vests", mark: "GRAN'S VESTS", what: "Knitted. Not optional.", want: "whole", pay: 40, fame: 0, paint: ["#ba6f8f", "#e9e6df", "#5cc2b0", 5], hello: "IT IS ONLY A SMALL BUSINESS. YOU MAY PUT MY NAME ON THE CAR IF YOU WEAR THE VEST. DO NOT CRASH.", good: "GOOD. NOT A SCRATCH. ARE YOU WEARING IT", bad: "I SAW THAT. I AM KNITTING A THICKER ONE.", bye: "" },
  { id: "lumbra", name: "Lumbra", mark: "LUMBRA", what: "Lamps for people who stay up.", want: "late", pay: 3600, fame: 8, paint: ["#101219", "#fcf551", "#f0efe9", 2], hello: "Everyone else is asleep by the last lap. We're interested in who isn't.", good: "Last lap. Everybody was watching the front. We were watching you.", bad: "Nothing happened at the end. We left the light on for it.", bye: "We're switching this one off." },
  { id: "kestrel", name: "Kestrel Oil", mark: "Kestrel Oil", what: "Oil. For the engine, not the road.", want: "ten", pay: 3400, fame: 14, paint: ["#c8541a", "#101219", "#fcf551", 3], hello: "Top ten, every week. We don't need fireworks. We're an oil company, please no fireworks.", good: "Top ten. The board nodded. That's a lot, for them.", bad: "Eleventh is where the cameras stop.", bye: "The board has nodded in a different direction." },
  { id: "dingley", name: "Dingley", mark: "DINGLEY", what: "Microwave ovens. Two minutes, always.", want: "lead", pay: 4600, fame: 22, paint: ["#b9b4ae", "#d35faa", "#101219", 6], hello: "Two minutes in the lead. That's all it takes. That's all anything takes.", good: "Two minutes at the front. Ding.", bad: "Still cold in the middle.", bye: "Your time is up. You may hear a sound." },
  { id: "pell", name: "Pell & Marsh", mark: "Pell & Marsh", what: "Suits, since the first car was slow.", want: "rival", pay: 4900, fame: 28, paint: ["#0f4a43", "#e9e6df", "#c8a15a", 1], hello: "Miss Halloway wears one of ours already. We would like to see the two of you settle it.", good: "You were ahead of her. The trousers were perfect.", bad: "She was ahead of you. In our jacket.", bye: "We feel the cut no longer suits either of us." },
  { id: "ostvald", name: "Ostvald", mark: "OSTVALD", what: "Tools that outlive the garage.", want: "five", pay: 5600, fame: 36, paint: ["#8c1410", "#101219", "#f0efe9", 4], hello: "Top five. No excuses and no speeches. We send a spanner either way.", good: "Good. Spanner's in the post.", bad: "Hm.", bye: "Give the spanners back." },
  { id: "aurel", name: "Aurel", mark: "AUREL", what: "Watches that cost more than the car.", want: "fastest", pay: 6400, fame: 46, paint: ["#17171c", "#c8a15a", "#f0efe9", 2], hello: "Where you finish is a detail. We sell seconds. Bring us the shortest ones.", good: "The fastest lap of the afternoon. We engraved it.", bad: "Somebody else's time is on our dial.", bye: "It was time. It always is." },
  { id: "meridian", name: "Meridian Air", mark: "MERIDIAN", what: "Forty countries. Thirty-nine of them on time.", want: "podium", pay: 7800, fame: 60, paint: ["#0c6e86", "#f0efe9", "#fcf551", 1], hello: "We'd like people to see our name while looking up. The podium has the right height.", good: "Lovely view from up there, isn't it?", bad: "We were looking up. You weren't there.", bye: "This is the final call." },
  { id: "vantry", name: "Vantry", mark: "VANTRY", what: "A bank. The careful kind.", want: "win", pay: 12500, fame: 80, paint: ["#101219", "#9082f7", "#f0efe9", 0], hello: "We only back certainties. Please be one.", good: "As expected.", bad: "We had already printed the poster.", bye: "Your account with us has been closed." },
];
export const sponsor = (id: string): Sponsor => SPONSORS.find((s) => s.id === id)!;
/** Three places on the car, and what a name there is worth. */
export const PLACES = [{ name: "Main sponsor", where: "the biggest space on the car", k: 1 }, { name: "Second sponsor", where: "flanks and bonnet", k: 0.6 }, { name: "Third sponsor", where: "tail and suit", k: 0.4 }] as const;
export const TRUST = 3, TRUST_MAX = 5;

export interface Deal { id: string; trust: number }
export interface Pro {
  signed: boolean; season: number; /** Index into SERIES. */ series: number; round: number; points: number[]; seed: number; grid: number; qualiTime: number;
  deals: (Deal | null)[]; /** Gone until next season. */ left: string[]; money: number; /** Thousands of followers. */ fame: number; bought: string[]; nights: { pos: number; points: number; best: number }[]; titles: { season: number; series: number; pos: number }[]; /** Drive in the main sponsor's colours. */ wear: boolean; raced: number;
}
export const newPro = (seed = 1): Pro => ({ signed: false, season: 0, series: 3, round: 0, points: [], seed, grid: 0, qualiTime: 0, deals: [null, null, null], left: [], money: 0, fame: 3, bought: [], nights: [], titles: [], wear: false, raced: 0 });
export type Standing = "signed" | "open" | "early" | "gone";
/** How a sponsor stands towards you right now. */
export const standing = (p: Pro, id: string): Standing => (p.deals.some((d) => d?.id === id) ? "signed" : p.left.includes(id) ? "gone" : p.fame < sponsor(id).fame ? "early" : "open");
/** Puts a sponsor on a place. Whoever was there makes room; nobody can be on the car twice. */
export function sign(p: Pro, place: number, id: string | null): Pro {
  if (id !== null && (standing(p, id) === "early" || standing(p, id) === "gone")) return p; const old = p.deals.find((d) => d?.id === id) ?? null, deals = p.deals.map((d) => (d && d.id === id ? null : d)); deals[place] = id === null ? null : (old ?? { id, trust: TRUST }); return { ...p, deals };
}
export function beginSeason(p: Pro, series: number): Pro { return { ...p, signed: true, season: p.season + 1, series, round: 0, points: [], grid: 0, qualiTime: 0, left: [], nights: [], deals: p.deals.map((d) => (d ? { ...d, trust: Math.max(TRUST, d.trust) } : null)) }; }

export const fameFor = (r: ProResult): number => (r.dq ? 0 : r.out ? 1 : r.pos === 1 ? 14 : r.pos <= 3 ? 9 : r.pos <= 5 ? 6 : r.pos <= 10 ? 4 : 2) + (r.fastest ? 2 : 0);
export interface Report { place: number; id: string; met: boolean; paid: number; trust: number; gone: boolean }
/** Counts one race: points for everyone, money, followers, and what each sponsor made of it. */
export function settle(p: Pro, order: readonly number[], out: ReadonlySet<number>, r: ProResult, best = Infinity): { pro: Pro; reports: Report[]; fame: number } {
  const points = p.points.length ? p.points.slice() : new Array<number>(order.length).fill(0); order.forEach((i, k) => { if (!out.has(i)) points[i]! += pointsFor(k + 1); });
  const left = p.left.slice(), reports: Report[] = []; let money = p.money;
  const deals = p.deals.map((d, place) => {
    if (!d) return null; const s = sponsor(d.id), ok = met(s.want, r), paid = Math.round((s.pay * PLACES[place]!.k * (ok ? 2 : 1)) / 10) * 10; money += paid; const trust = clamp(d.trust + (ok ? 1 : -1), 0, TRUST_MAX), gone = trust <= 0 && !!s.bye;
    reports.push({ place, id: d.id, met: ok, paid, trust, gone }); if (gone) { left.push(d.id); return null; } return { id: d.id, trust: Math.max(1, trust) };
  });
  const fame = fameFor(r), mine = out.has(0) ? 0 : pointsFor(r.pos);
  return { pro: { ...p, points, deals, left, money, fame: p.fame + fame, grid: 0, qualiTime: 0, round: p.round + 1, raced: p.raced + 1, nights: [...p.nights, { pos: r.pos, points: mine, best }] }, reports, fame };
}
export const seasonOver = (p: Pro): boolean => p.signed && p.round >= ROUNDS;
/** Closes a season and notes where you came. */
export function endSeason(p: Pro, last: readonly number[] = []): { pro: Pro; pos: number } { const pos = standings(p.points.length ? p.points : new Array<number>(GRID).fill(0), last).find((x) => x.i === 0)!.pos; return { pos, pro: { ...p, titles: [...p.titles, { season: p.season, series: p.series, pos }] } }; }

/** Reads a finished race. `slot[i]` says which league index car i of the grid belongs to. */
export function resultOf(race: Race, me: number, grid: number, slot: readonly number[], warnings: number): ProResult {
  const st = race.st[me]!, pos = race.order.indexOf(me) + 1, wren = slot.indexOf(1);
  return { pos, of: race.order.length, grid, out: st.out, dq: st.dq, penalty: st.penalty, warnings, fastest: st.best < Infinity && st.best <= Math.min(...race.st.map((s) => s.best)), ahead: wren >= 0 && race.order.indexOf(me) < race.order.indexOf(wren), led: st.led, late: st.late, condition: condition(race.cars[me]!) };
}

/** What the money is for. Prices in euros. */
export interface Treat { id: string; name: string; price: number; note: string; from: "mum" | "dad" | "gran" | "mika"; says: string[] }
export const TREATS: Treat[] = [
  { id: "power", name: "The electricity bill", price: 640, note: "For everything that ran in your room at night", from: "mum", says: ["The electricity people say it's all paid. For the whole year??", "That is the first sensible thing those cars have done", "Thank you darling"] },
  { id: "oven", name: "A new microwave", price: 180, note: "The old one deserves a rest", from: "dad", says: ["It has a grill", "I've grilled a yoghurt", "Don't tell your mother"] },
  { id: "train", name: "A train ticket for Mika", price: 210, note: "To the next race, and back", from: "mika", says: ["you bought me a TRAIN TICKET", "i'm bringing a flag. i don't know what goes on it yet", "it's going to say your name isn't it. ok"] },
  { id: "seat", name: "A seat in the stand for Gran", price: 900, note: "With a cushion and a blanket", from: "gran", says: ["I WAS IN THE GRANDSTAND. VERY LOUD. I LIKED IT.", "A MAN ASKED IF I KNEW THE DRIVER. I SAID I KNITTED THE DRIVER."] },
  { id: "screen", name: "A big television for Dad", price: 2400, note: "So he can stop hiding in the kitchen with the tablet", from: "dad", says: ["It's enormous", "When you're on it you are taller than me", "I waved. Force of habit"] },
  { id: "roof", name: "A new roof", price: 24000, note: "It has been leaking since you were nine", from: "mum", says: ["There's a man on the roof and he asked me to sign his cap", "He thinks I'm famous", "I signed it"] },
  { id: "wheel", name: "The big wheel, for one whole night", price: 36000, note: "You did say you'd come", from: "mika", says: ["you rented. the whole. WHEEL.", "there's one gondola and it has our names on it", "ok. you're forgiven. for everything. ever"] },
];
export const buy = (p: Pro, id: string): Pro => { const t = TREATS.find((x) => x.id === id); return !t || p.bought.includes(id) || p.money < t.price ? p : { ...p, money: p.money - t.price, bought: [...p.bought, id] }; };
