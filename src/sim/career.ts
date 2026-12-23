/**
 * The funnel: six series, eight leagues in each, twenty-one drivers per league, three go through.
 * Pure rules, no storage and no drawing. The player is always entrant 0.
 */
import { newAi, paceOf } from "./ai.ts";
import { getLine, getTrack } from "./catalog.ts";
import { clamp, hashString, rng } from "./math.ts";
import { Race, type Entrant } from "./race.ts";
import { REFLAPS } from "./reflaps.ts";
import { DT } from "./vehicle.ts";

export interface Round { track: string; car: string; laps: number; wet?: boolean; /** Pit stops everyone has to make. */ stops?: number }
export interface Stage { id: string; name: string; short: string; line: string; special: string; rounds: Round[]; skill: number }
export const LEAGUES = 8, GRID = 21, THROUGH = 3;
export const STAGES: Stage[] = [
  { id: "stock", name: "SRL Stock", short: "Stock", line: "Heavy cars, steep banks, no secrets.", special: "slingshot", skill: 0.1, rounds: [{ track: "proving-oval", car: "stock", laps: 6 }, { track: "brinecliff-speedway", car: "stock", laps: 6 }, { track: "larkmoor-superspeedway", car: "stock", laps: 5 }] },
  { id: "cup", name: "SRL Cup", short: "Cup", line: "One make, one mistake at a time.", special: "push", skill: 0.24, rounds: [{ track: "fernhallow-park", car: "cup", laps: 4 }, { track: "port-vellamy", car: "cup", laps: 4 }, { track: "copperbeck-ridge", car: "cup", laps: 4 }] },
  { id: "gt", name: "SRL GT", short: "GT", line: "Downforce, boost, and nerves.", special: "redline", skill: 0.38, rounds: [{ track: "copperbeck-ridge", car: "gt", laps: 5, stops: 1 }, { track: "port-vellamy", car: "gt", laps: 5, stops: 1 }, { track: "nordlys-ring", car: "gt", laps: 3 }] },
  { id: "formula", name: "SRL Formula", short: "Formula", line: "Two nights on ovals, two on the road.", special: "drs", skill: 0.52, rounds: [{ track: "larkmoor-superspeedway", car: "formula-oval", laps: 9, stops: 1 }, { track: "brinecliff-speedway", car: "formula-oval", laps: 13, stops: 1 }, { track: "fernhallow-park", car: "formula", laps: 7, stops: 1 }, { track: "nordlys-ring", car: "formula", laps: 4 }] },
  { id: "volt", name: "SRL Volt", short: "Volt", line: "Silence, streets, and a battery that is always half empty.", special: "surge", skill: 0.64, rounds: [{ track: "port-vellamy", car: "volt", laps: 6, stops: 1 }, { track: "copperbeck-ridge", car: "volt", laps: 6, stops: 1 }, { track: "halden-docks", car: "volt", laps: 6, wet: true, stops: 1 }] },
  { id: "proto", name: "SRL Prototype", short: "Prototype", line: "The last stage. Nothing sits above it.", special: "hybrid", skill: 0.76, rounds: [{ track: "copperbeck-ridge", car: "proto", laps: 8, stops: 1 }, { track: "halden-docks", car: "proto", laps: 8, wet: true, stops: 1 }, { track: "nordlys-ring", car: "proto", laps: 6, stops: 1 }] },
];
export const POINTS = [25, 20, 17, 15, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
export const pointsFor = (pos: number): number => POINTS[pos - 1] ?? 0;

const FIRST = "Wren Odile Tobin Juno Casimir Ines Rufus Marisol Bram Elio Saskia Nico Avery Ottilie Darius Freya Hollis Mireille Ezra Petra Lucan Corin Annika Pascal Yara Tobias Liesel Okon Mina Hugo Selma Dario Imre Noor Kasia Mateo Runa Theo Zofia Amari Linnea Radek Priya Emeka Solveig Joaquin Hana Milo".split(" ");
const LAST = "Halloway Brackett Marsh-Quayle Pettigrove Dunlevy Varnholt Kettleby Ashcombe Oakenfeld Brightwater Vell Trelawny Quillon Haskard Pennock Lindqvast Grenfield Castaigne Holloweth Vasquell Ashby-Rhee Waddelow Struthers Morrelly Fennimore Hartsell Drummand Ravenhall Castelow Prentisle Overby Tennant-Vale Okafor Szabo Marchetti Ibarra Nakahara Solheim Achterberg Farrow Delacroix Mbeki Tarrant Wolfram Petrescu Yilmaz Anand Kowal".split(" ");
/** Two drivers who climb with you. They are in every league you are in. */
export const RIVALS = [{ name: "Wren Halloway", num: 8 }, { name: "Casimir Dunlevy", num: 44 }];
/** The three letters a driver has on the board. */
const letters = (name: string): string => name.slice(name.lastIndexOf(" ") + 1).slice(0, 3);
const cap = (v: number): number => clamp(v, 0.02, 1);

/** Difficulty 0..1 shifts the whole field; it never touches grip or power. */
export const fieldSkill = (stage: number, difficulty: number): number => STAGES[stage]!.skill + (difficulty - 0.5) * 0.5;
export function leagueField(seed: number, stage: number, league: number, attempt: number, player: { name: string; num: number }, difficulty: number): Entrant[] {
  const r = rng(seed ^ hashString(`${stage}/${league}/${attempt}`)), base = fieldSkill(stage, difficulty), codes = new Set(RIVALS.map((q) => letters(q.name))), nums = new Set([player.num, ...RIVALS.flatMap((q) => [q.num, q.num + 1])]), out: Entrant[] = [{ id: "me", name: player.name || "You", num: player.num, look: 0 }];
  RIVALS.forEach((q, i) => out.push({ id: `r${i}`, name: q.name, num: q.num === player.num ? q.num + 1 : q.num, look: 501 + i, ai: { skill: cap(base + 0.17 - i * 0.03), nerve: 0.75 - i * 0.3, steady: 0.9 } }));
  while (out.length < GRID) {
    // Nobody shares a surname or the three letters on the board: a taken name goes to the next one in the list.
    const first = FIRST[Math.floor(r() * FIRST.length)]!; let at = Math.floor(r() * LAST.length); if (RIVALS.some((q) => q.name.includes(first) || q.name.includes(LAST[at]!))) continue; while (codes.has(letters(LAST[at]!))) at = (at + 1) % LAST.length; codes.add(letters(LAST[at]!)); const name = `${first} ${LAST[at]}`; let num = 2 + Math.floor(r() * 97); while (nums.has(num)) num = 2 + Math.floor(r() * 97); nums.add(num); const k = (out.length - 3) / (GRID - 3);
    out.push({ id: `a${out.length}`, name, num, look: Math.floor(r() * 1e6), ai: { skill: cap(base + 0.13 - k * 0.3 + (r() - 0.5) * 0.05), nerve: 0.25 + r() * 0.6, steady: 0.45 + r() * 0.5 } });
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
export type Verdict = "next" | "through" | "held" | "won";
/** What a finished night means. */
export function verdict(stage: number, round: number, pos: number): Verdict { if (round < STAGES[stage]!.rounds.length - 1) return "next"; if (pos > THROUGH) return "held"; return stage === STAGES.length - 1 ? "won" : "through"; }
/** The other seven leagues of a stage, for the league board: three names each that went through. */
export function otherLeagues(seed: number, stage: number, league: number, attempt: number): { league: number; names: string[] }[] { return Array.from({ length: LEAGUES }, (_, i) => i + 1).filter((l) => l !== league).map((l) => { const r = rng(seed ^ hashString(`${stage}:${l}:${attempt}:o`)); return { league: l, names: Array.from({ length: THROUGH }, () => `${FIRST[Math.floor(r() * FIRST.length)]![0]}. ${LAST[Math.floor(r() * LAST.length)]}`) }; }); }
