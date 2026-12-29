/**
 * The funnel: six series that everybody knows of and one that nobody mentions, eight leagues in each, twenty-one drivers per league. A season is eight to ten nights, on the league's own
 * circuits and on real ones that suit the cars. The best three go
 * up; fourth to tenth meet once more for the last seats. Pure rules, no storage and no drawing. The player is always entrant 0.
 */
import type { TimeOfDay } from "./track.ts";
import { newAi, paceOf } from "./ai.ts";
import { getLine, getTrack } from "./catalog.ts";
import { clamp, hashString, rng } from "./math.ts";
import { Race, type Entrant } from "./race.ts";
import { REFLAPS } from "./reflaps.ts";
import { DT } from "./vehicle.ts";

export interface Round { track: string; car: string; laps: number; wet?: boolean; /** Pit stops everyone has to make. */ stops?: number; /** The light, where it isn't the usual one of the circuit: no two series in a row see it the same way. */ time?: TimeOfDay }
export interface Stage { id: string; name: string; short: string; line: string; special: string; rounds: Round[]; skill: number }
export const LEAGUES = 8, GRID = 21, THROUGH = 3, /** Down to this place there is a last race for the last seats. */ CHANCE = 10;
export const STAGES: Stage[] = [
  { id: "stock", name: "SRL Stock", short: "Stock", line: "Heavy cars, steep banks, no secrets.", special: "slingshot", skill: 0.1, rounds: [
    { track: "proving-oval", car: "stock", laps: 6 }, { track: "dustvale-bowl", car: "stock", laps: 11 }, { track: "daytonaoval", car: "stock", laps: 5, time: "day" },
    { track: "brinecliff-speedway", car: "stock", laps: 6, time: "day" }, { track: "fernhallow-park", car: "stock", laps: 3, time: "dusk" }, { track: "concord", car: "stock", laps: 3, time: "night" },
    { track: "speedwayoval", car: "stock", laps: 5, time: "day" }, { track: "daytona", car: "stock", laps: 3, time: "dusk" }, { track: "larkmoor-superspeedway", car: "stock", laps: 5 },
  ] },
  { id: "cup", name: "SRL Cup", short: "Cup", line: "One make, one mistake at a time.", special: "push", skill: 0.24, rounds: [
    { track: "fernhallow-park", car: "cup", laps: 4 }, { track: "spielberg", car: "cup", laps: 4, time: "day" }, { track: "port-vellamy", car: "cup", laps: 4 },
    { track: "zandvoort", car: "cup", laps: 3, time: "dusk" }, { track: "copperbeck-ridge", car: "cup", laps: 4 }, { track: "imola", car: "cup", laps: 3, time: "day" }, { track: "brandshatch", car: "cup", laps: 4, time: "day" },
    { track: "halden-docks", car: "cup", laps: 4, wet: true }, { track: "nordlys-ring", car: "cup", laps: 3 },
  ] },
  { id: "gt", name: "SRL GT", short: "GT", line: "Downforce, boost, and nerves.", special: "redline", skill: 0.38, rounds: [
    { track: "copperbeck-ridge", car: "gt", laps: 5, stops: 1, time: "day" }, { track: "monterey", car: "gt", laps: 5, stops: 1, time: "day" }, { track: "port-vellamy", car: "gt", laps: 5, stops: 1, time: "dusk" },
    { track: "bathurst", car: "gt", laps: 3, time: "dawn" }, { track: "larkmoor-superspeedway", car: "gt", laps: 6, time: "dawn" }, { track: "francorchamps", car: "gt", laps: 3, time: "day" },
    { track: "fernhallow-park", car: "gt", laps: 5, stops: 1, time: "day" }, { track: "sebring", car: "gt", laps: 4, stops: 1, time: "dusk" }, { track: "halden-docks", car: "gt", laps: 5, wet: true, stops: 1 }, { track: "nordlys-ring", car: "gt", laps: 3 },
  ] },
  { id: "formula", name: "SRL Formula", short: "Formula", line: "Three nights on ovals, two between walls, the rest wherever the road is widest.", special: "drs", skill: 0.52, rounds: [
    { track: "larkmoor-superspeedway", car: "formula-oval", laps: 9, stops: 1, time: "day" }, { track: "monza", car: "formula", laps: 5, stops: 1, time: "day" }, { track: "fernhallow-park", car: "formula", laps: 6, stops: 1, time: "night" },
    { track: "speedwayoval", car: "formula-oval", laps: 9, stops: 1, time: "dusk" }, { track: "monaco", car: "formula", laps: 5, stops: 1, time: "day" }, { track: "silverstone", car: "formula", laps: 4, wet: true, stops: 1 },
    { track: "loudon", car: "formula-oval", laps: 6, stops: 1, time: "day" }, { track: "suzuka", car: "formula", laps: 4, stops: 1, time: "day" }, { track: "singapore", car: "formula", laps: 4, stops: 1, time: "night" },
    { track: "nordlys-ring", car: "formula", laps: 4 },
  ] },
  { id: "volt", name: "SRL Volt", short: "Volt", line: "Silence, streets, and a battery that is always half empty.", special: "surge", skill: 0.64, rounds: [
    { track: "port-vellamy", car: "volt", laps: 5, stops: 1 }, { track: "longbeach", car: "volt", laps: 5, stops: 1, time: "day" }, { track: "fernhallow-park", car: "volt", laps: 6, stops: 1, time: "dusk" },
    { track: "nuremberg", car: "volt", laps: 8, stops: 1, time: "day" }, { track: "saopaulo", car: "volt", laps: 5, stops: 1, time: "dusk" }, { track: "halden-docks", car: "volt", laps: 5, wet: true, stops: 1 },
    { track: "baku", car: "volt", laps: 4, stops: 1, time: "night" }, { track: "monaco", car: "volt", laps: 5, stops: 1, time: "dusk" }, { track: "nordlys-ring", car: "volt", laps: 4 },
  ] },
  { id: "proto", name: "SRL Prototype", short: "Prototype", line: "The last stage. Nothing sits above it, and no circuit is too long.", special: "hybrid", skill: 0.76, rounds: [
    { track: "copperbeck-ridge", car: "proto", laps: 7, stops: 1 }, { track: "francorchamps", car: "proto", laps: 4, stops: 1, time: "dusk" }, { track: "larkmoor-superspeedway", car: "proto", laps: 9, stops: 1 },
    { track: "monza10", car: "proto", laps: 3, time: "day" }, { track: "fernhallow-park", car: "proto", laps: 7, stops: 1 }, { track: "daytona", car: "proto", laps: 5, stops: 1, time: "night" },
    { track: "halden-docks", car: "proto", laps: 6, wet: true, stops: 1 }, { track: "lemans", car: "proto", laps: 2, time: "dusk" }, { track: "nordschleife", car: "proto", laps: 2, time: "dawn" },
    { track: "nordlys-ring", car: "proto", laps: 5, stops: 1 },
  ] },
  // Nobody has ever said that there were only six. All of it is on the ground, all of it is at night.
  { id: "zenith", name: "SRL Zenith", short: "Zenith", line: "Roads where nobody builds roads, and a car that nobody should.", special: "vortex", skill: 0.77, rounds: [
    { track: "seven-isles", car: "zenith", laps: 5, stops: 1 }, { track: "jeddah", car: "zenith", laps: 4, stops: 1, time: "night" }, { track: "cinder-rim", car: "zenith", laps: 5, stops: 1 },
    { track: "glass-deep", car: "zenith", laps: 6, stops: 1 }, { track: "lasvegas", car: "zenith", laps: 4, stops: 1, time: "night" }, { track: "ljosfjord", car: "zenith", laps: 5, stops: 1 },
    { track: "skyway-nine", car: "zenith", laps: 5, wet: true, stops: 1 }, { track: "abudhabi", car: "zenith", laps: 5, stops: 1, time: "night" }, { track: "frostspan", car: "zenith", laps: 6, stops: 1 },
    { track: "nightfall-run", car: "zenith", laps: 6, stops: 1 },
  ] },
];
/** So many series are on the posters. The last one is a door in a wall that looked like a wall. */
export const KNOWN = 6;
/** The circuits of the shorter seasons there used to be. Whoever was in the middle of one goes on with the new calendar, and the nights already driven stay what they were. */
const FORMER = ["proving-oval dustvale-bowl brinecliff-speedway fernhallow-park larkmoor-superspeedway", "fernhallow-park port-vellamy copperbeck-ridge halden-docks nordlys-ring", "copperbeck-ridge port-vellamy larkmoor-superspeedway fernhallow-park halden-docks nordlys-ring", "larkmoor-superspeedway fernhallow-park brinecliff-speedway port-vellamy copperbeck-ridge nordlys-ring", "port-vellamy copperbeck-ridge fernhallow-park halden-docks nordlys-ring", "copperbeck-ridge port-vellamy larkmoor-superspeedway halden-docks fernhallow-park nordlys-ring", ""].map((x) => x.split(" "));
/** Where night i of a season was, or will be. */
export const circuitOf = (stage: number, i: number, night?: { track?: string }): string => (night && (night.track ?? FORMER[stage]![i])) || STAGES[stage]!.rounds[i]!.track;
export const POINTS = [25, 20, 17, 15, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
export const pointsFor = (pos: number): number => POINTS[pos - 1] ?? 0;

const FIRST = "Wren Odile Tobin Juno Casimir Ines Rufus Marisol Bram Elio Saskia Nico Avery Ottilie Darius Freya Hollis Mireille Ezra Petra Lucan Corin Annika Pascal Yara Tobias Liesel Okon Mina Hugo Selma Dario Imre Noor Kasia Mateo Runa Theo Zofia Amari Linnea Radek Priya Emeka Solveig Joaquin Hana Milo".split(" ");
const LAST = "Halloway Brackett Marsh-Quayle Pettigrove Dunlevy Varnholt Kettleby Ashcombe Oakenfeld Brightwater Vell Trelawny Quillon Haskard Pennock Lindqvast Grenfield Castaigne Holloweth Vasquell Ashby-Rhee Waddelow Struthers Morrelly Fennimore Hartsell Drummand Ravenhall Castelow Prentisle Overby Tennant-Vale Okafor Szabo Marchetti Ibarra Nakahara Solheim Achterberg Farrow Delacroix Mbeki Tarrant Wolfram Petrescu Yilmaz Anand Kowal".split(" ");
/** Two drivers who climb with you. They are in every league you are in. */
export const RIVALS = [{ name: "Wren Halloway", num: 8 }, { name: "Casimir Dunlevy", num: 44 }];
/** The three letters a driver has on the board. */
const letters = (name: string): string => name.slice(name.lastIndexOf(" ") + 1).slice(0, 3);
const cap = (v: number): number => clamp(v, -0.4, 1);

/**
 * Five steps between a first evening and people who do nothing else. `at` is where a level sits between 0 and 1, `shift` what it
 * adds to everybody's skill: one step is a little under three per cent of a lap. It never touches grip or power.
 */
export interface Level { at: number; name: string; what: string; shift: number }
export const LEVELS: readonly Level[] = [{ at: 0.08, name: "Rookie", what: "They leave room and brake early.", shift: -0.36 }, { at: 0.3, name: "Club", what: "Quick enough to keep you honest.", shift: -0.17 }, { at: 0.5, name: "Pro", what: "They know what they're doing, and they cover the inside.", shift: 0 }, { at: 0.72, name: "Elite", what: "They count the tenths and dive for a gap.", shift: 0.17 }, { at: 0.95, name: "Legend", what: "They fight for every bend and wait for the one mistake you make.", shift: 0.38 }];
export const levelOf = (difficulty: number): number => { let b = 0; LEVELS.forEach((l, i) => { if (Math.abs(l.at - difficulty) < Math.abs(LEVELS[b]!.at - difficulty)) b = i; }); return b; };
function shiftOf(d: number): number { let i = 0; while (i < LEVELS.length - 2 && d > LEVELS[i + 1]!.at) i++; const a = LEVELS[i]!, b = LEVELS[i + 1]!; return a.shift + ((d - a.at) / (b.at - a.at)) * (b.shift - a.shift); }
/** How much nerve a level adds to everybody's own: a Rookie waits for you to make room, a Legend looks for the gap. Pro is as they are. */
export const nerveOf = (difficulty: number): number => (difficulty - 0.5) * (difficulty < 0.5 ? 0.65 : 0.75);
const daring = (nerve: number, difficulty: number): number => clamp(nerve + nerveOf(difficulty), 0.03, 1);
export const fieldSkill = (stage: number, difficulty: number): number => Math.min(0.95, STAGES[stage]!.skill + shiftOf(difficulty));
export function leagueField(seed: number, stage: number, league: number, attempt: number, player: { name: string; num: number }, difficulty: number): Entrant[] {
  const r = rng(seed ^ hashString(`${stage}/${league}/${attempt}`)), base = fieldSkill(stage, difficulty), codes = new Set(RIVALS.map((q) => letters(q.name))), firsts = new Set(RIVALS.map((q) => q.name.split(" ")[0]!)), nums = new Set([player.num, ...RIVALS.flatMap((q) => [q.num, q.num + 1])]), out: Entrant[] = [{ id: "me", name: player.name || "You", num: player.num, look: 0 }];
  RIVALS.forEach((q, i) => out.push({ id: `r${i}`, name: q.name, num: q.num === player.num ? q.num + 1 : q.num, look: 501 + i, ai: { skill: cap(base + 0.17 - i * 0.03), nerve: daring(0.75 - i * 0.3, difficulty), steady: 0.9 } }));
  while (out.length < GRID) {
    // Nobody shares a name or the three letters on the board: a taken one goes to the next in the list.
    let one = Math.floor(r() * FIRST.length), at = Math.floor(r() * LAST.length); if (RIVALS.some((q) => q.name.includes(FIRST[one]!) || q.name.includes(LAST[at]!))) continue; while (codes.has(letters(LAST[at]!))) at = (at + 1) % LAST.length; codes.add(letters(LAST[at]!)); while (firsts.has(FIRST[one]!)) one = (one + 1) % FIRST.length; firsts.add(FIRST[one]!); const name = `${FIRST[one]} ${LAST[at]}`; let num = 2 + Math.floor(r() * 97); while (nums.has(num)) num = 2 + Math.floor(r() * 97); nums.add(num); const k = (out.length - 3) / (GRID - 3);
    out.push({ id: `a${out.length}`, name, num, look: Math.floor(r() * 1e6), ai: { skill: cap(base + 0.13 - k * 0.3 + (r() - 0.5) * 0.05), nerve: daring(0.25 + r() * 0.6, difficulty), steady: 0.45 + r() * 0.5 } });
  }
  return out;
}

const laps = new Map<string, number>();
/** A clean lap by an average AI driver, measured by driving it. */
export function referenceLap(track: string, car: string, wet = false, measure = false): number {
  const key = `${track}/${car}/${wet}`, known = laps.get(key) ?? (measure ? 0 : REFLAPS[key]); if (known) return known;
  const t = getTrack(track), line = getLine(t, car, wet, "practice"), r = new Race(t, { car, laps: 9, seed: 1, mode: "practice", damage: 0, wet, rolling: false, steward: false }, [{ id: "ref", name: "", num: 0, look: 0 }], line); r.ai[0] = newAi(1, 0.5, 0.5, 1); let n = 0; const max = (line.time * 3.2 + 30) / DT; while (r.st[0]!.lap < 3 && n++ < max) r.step();
  const s = r.st[0]!, best = Number.isFinite(s.best) ? s.best : line.time * 1.15; laps.set(key, best); return best;
}
export const lapAt = (ref: number, skill: number): number => (ref * paceOf(0.5)) / paceOf(skill);
/** What qualifying asks for: a little slower than the slowest driver who got in. */
export function cutTime(field: readonly Entrant[], ref: number): number { const min = Math.min(...field.map((e) => e.ai?.skill ?? 1)); return lapAt(ref, min - 0.12) * 1.012; }
/** Lap times the others set in their own qualifying; index matches the field. */
export function qualiTimes(field: readonly Entrant[], ref: number, seed: number): number[] { const r = rng(seed * 31 + 5); return field.map((e) => (e.ai ? lapAt(ref, e.ai.skill) * (1 + (r() + r() - 0.8) * 0.007) : Infinity)); }
/** Grid order (field indices) from everyone's best lap. */
export const gridOrder = (times: readonly number[]): number[] => times.map((_, i) => i).sort((a, b) => times[a]! - times[b]! || a - b);

export interface Row { i: number; points: number; pos: number }
export function standings(points: readonly number[], lastOrder: readonly number[] = []): Row[] { return points.map((p, i) => ({ i, points: p, pos: 0 })).sort((a, b) => b.points - a.points || lastOrder.indexOf(a.i) - lastOrder.indexOf(b.i) || a.i - b.i).map((r, k) => ({ ...r, pos: k + 1 })); }
export function addNight(points: readonly number[], order: readonly number[], out: ReadonlySet<number> = new Set()): number[] { const p = points.length ? points.slice() : new Array<number>(order.length).fill(0); order.forEach((i, k) => { if (!out.has(i)) p[i]! += pointsFor(k + 1); }); return p; }
export type Verdict = "next" | "through" | "chance" | "held" | "won";
/** What a finished night means, by the place in the league, or in the race itself when it was the last chance. */
export function verdict(stage: number, round: number, pos: number, last = false): Verdict { if (!last && round < STAGES[stage]!.rounds.length - 1) return "next"; if (pos > THROUGH) return !last && pos <= CHANCE ? "chance" : "held"; return stage === STAGES.length - 1 ? "won" : "through"; }
/** The night that is due: one of the season, or the race for the last three seats, on any circuit of the series but the last one. */
export function nightOf(stage: number, round: number, last: boolean, attempt = 1): Round { const R = STAGES[stage]!.rounds; return last ? R[(stage + attempt) % (R.length - 1)]! : R[Math.min(round, R.length - 1)]!; }
/** Nobody can push you out of the first three any more, whatever happens in the nights that are left. */
export function settled(points: readonly number[], left: number): boolean { const mine = points[0] ?? 0, fourth = points.slice(1).sort((a, b) => b - a)[THROUGH - 1] ?? 0; return left > 0 && mine > fourth + left * POINTS[0]!; }
/** What third place asks for: points behind it, or ahead of fourth when you are among the three. */
export function toGo(points: readonly number[]): { ahead: boolean; by: number } { const mine = points[0] ?? 0, rest = points.slice(1).sort((a, b) => b - a), third = rest[THROUGH - 1] ?? 0; const inside = rest.filter((p) => p > mine).length < THROUGH; return inside ? { ahead: true, by: mine - third } : { ahead: false, by: third - mine }; }
/**
 * After a race: were the rivals too slow or too quick, and by how many levels? `gap` is in lap times per lap: how much every lap
 * was faster than second place for the winner, and slower than the winner for everybody else.
 */
export function mismatch(r: { pos: number; of: number; out: boolean; gap: number }, difficulty: number): number {
  const i = levelOf(difficulty), to = (n: number) => clamp(i + n, 0, LEVELS.length - 1) - i; if (r.out || r.of < 5) return 0; if (r.pos === 1) return r.gap > 0.04 ? to(2) : r.gap > 0.013 ? to(1) : 0; return r.pos > r.of * 0.7 && r.gap > 0.045 ? to(r.gap > 0.09 ? -2 : -1) : 0;
}
/** The race for the last three seats: you, the others from your league who came fourth to tenth, and the same kind of people from the other leagues. */
export function chanceField(seed: number, stage: number, league: number, attempt: number, player: { name: string; num: number }, difficulty: number, points: readonly number[]): Entrant[] {
  const mine = leagueField(seed, stage, league, attempt, player, difficulty), out = [mine[0]!, ...standings(points.length ? points : mine.map(() => 0)).filter((x) => x.i && x.pos > THROUGH && x.pos <= CHANCE).map((x) => mine[x.i]!)];
  for (let l = 1; out.length < GRID && l < LEAGUES; l++) for (const e of leagueField(seed, stage, ((league + l - 1) % LEAGUES) + 1, attempt, player, difficulty).slice(1 + RIVALS.length)) { if (out.length >= GRID || out.some((q) => letters(q.name) === letters(e.name) || q.num === e.num)) continue; out.push({ ...e, id: `c${out.length}` }); }
  return out;
}
/** The other seven leagues of a stage, for the league board: three names each that went through. */
/** People who are not in this league, for a list that runs past. */
export function strangers(field: readonly { name: string }[], n: number): string[] { const used = new Set(field.flatMap((f) => f.name.split(" "))), a = FIRST.filter((x) => !used.has(x)), b = LAST.filter((x) => !used.has(x)); return Array.from({ length: n }, (_, i) => `${a[(i + 2) % a.length]} ${b[(i * 5 + 3 + Math.floor(i / a.length)) % b.length]}`); }
export function otherLeagues(seed: number, stage: number, league: number, attempt: number): { league: number; names: string[] }[] { return Array.from({ length: LEAGUES }, (_, i) => i + 1).filter((l) => l !== league).map((l) => { const r = rng(seed ^ hashString(`${stage}:${l}:${attempt}:o`)); return { league: l, names: Array.from({ length: THROUGH }, () => `${FIRST[Math.floor(r() * FIRST.length)]![0]}. ${LAST[Math.floor(r() * LAST.length)]}`) }; }); }
/** How many nights of the Prototype season come after this one, which is the last series anybody has told you about. Null in every other season, and in the race for those who nearly made it. */
export const nightsLeft = (c: { stage: number; round: number; last: boolean }): number | null => (c.stage === KNOWN - 1 && !c.last ? STAGES[c.stage]!.rounds.length - 1 - c.round : null);
