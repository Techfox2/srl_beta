/** Several careers side by side. One is open, the others wait. No browser in here except the photographs. */
import { KNOWN, type Stage, STAGES } from "../sim/career.ts";
import { forget } from "./photos.ts";
import { cameBack, type Career, type Driver, newCareer, newDriver, newStats, type Parked, persist, type Save, save, type Stats } from "./store.ts";

/** So many careers at once, the open one included. */
export const BEDS = 6;
/** So many fit when the careers of two devices come together. Nobody is thrown out then, but nobody new gets in either. */
export const HOUSE = BEDS * 2;
/** Worth keeping: somebody has a name, or has driven something. */
export const started = (p: { driver: Driver; career: Career; stats: Stats }): boolean => p.career.begun || p.driver.name.trim() !== "" || p.stats.kart > 0 || p.stats.races > 0;
export const current = (): Parked => ({ driver: save.driver, career: save.career, stats: save.stats, at: Date.now() });
const put = (p: Parked): void => { save.driver = p.driver; save.career = p.career; save.stats = p.stats; };
/** What belongs to a player and not to the device: the careers and the tracks. */
export type Belongings = Pick<Save, "driver" | "career" | "stats" | "parked" | "tracks">;
/** Whether there is anything to lose. */
export const furnished = (s: Belongings): boolean => started(s) || s.parked.length > 0 || s.tracks.length > 0;
/** Two devices went on without knowing of each other. Everybody moves in together. A career that is on both goes on from where more time was spent at the wheel, and `twice` counts those. */
export function together(here: Belongings, there: Belongings): Belongings & { twice: number } {
  const all: Parked[] = []; let twice = 0; for (const p of [...rooms(here), ...rooms(there)]) { const k = all.findIndex((q) => q.career.seed === p.career.seed); if (k < 0) { all.push(p); continue; } const q = all[k]!; if (q.stats.seconds !== p.stats.seconds || q.career.totalNights !== p.career.totalNights) twice++; if (p.stats.seconds > q.stats.seconds) all[k] = p; }
  const [first, ...rest] = all, ids = new Set(here.tracks.map((t) => t.id)), full = rest.length < HOUSE ? rest : [...rest].sort((a, b) => b.stats.seconds - a.stats.seconds).slice(0, HOUSE - 1);
  return { driver: first?.driver ?? here.driver, career: first?.career ?? here.career, stats: first?.stats ?? here.stats, parked: full, tracks: [...here.tracks, ...there.tracks.filter((t) => !ids.has(t.id))], twice };
}
const rooms = (s: Belongings): Parked[] => [{ driver: s.driver, career: s.career, stats: s.stats, at: s.stats.lastSeen }, ...s.parked].filter(started);
/** Nobody lives here any more. */
export function empty(): void { Object.assign(save, { driver: newDriver(), career: newCareer(), stats: newStats(), parked: [], tracks: [], heard: [] }); cameBack(0); }
const LOOKS: [a: string, b: string, c: string, helmet: string, helmet2: string][] = [["#101219", "#75e8f1", "#d35faa", "#fcf551", "#d35faa"], ["#eceae4", "#c8541a", "#101219", "#c8541a", "#eceae4"], ["#1c3a6e", "#fcf551", "#eceae4", "#eceae4", "#1c3a6e"], ["#5a1420", "#eceae4", "#d9a22c", "#d9a22c", "#5a1420"], ["#1f5a46", "#f0a8c0", "#eceae4", "#f0a8c0", "#1f5a46"], ["#3a2a5e", "#a9e05a", "#101219", "#a9e05a", "#3a2a5e"]];
/** Somebody who looks like nobody else in the house. */
function stranger(): Driver { const n = save.parked.length, nums = new Set(save.parked.map((p) => p.driver.num)), [a, b, c, helmet, helmet2] = LOOKS[n % LOOKS.length]!; let num = [27, 64, 7, 91, 33, 58][n % 6]!; while (nums.has(num)) num = 1 + (num % 99); return { ...newDriver(), num, a, b, c, helmet, helmet2, face: (3 + n * 5) % 12, style: (n * 3) % 8, pattern: (2 + n) % 8, design: (2 + n * 3) % 8 }; }
/** What people call somebody. */
export const called = (d: Driver): string => d.name.trim() || "Nobody yet";
/** Puts the open career away and starts from nothing, with a new face or the one that is there. False when every bed is taken. */
export function begin(same = false): boolean { const p = current(), keep = started(p), d = same ? structuredClone(p.driver) : null; if (save.parked.length + (keep ? 1 : 0) >= BEDS) return false; if (keep) save.parked.unshift(p); put({ driver: d ?? stranger(), career: newCareer(), stats: newStats(), at: 0 }); cameBack(0); persist(true); return true; }
/** Goes on with one that was waiting. */
export function wake(i: number): void { const next = save.parked[i]; if (!next) return; const p = current(); save.parked.splice(i, 1); if (started(p)) save.parked.unshift(p); put(next); next.stats.sessions++; cameBack(next.at ? (Date.now() - next.at) / 1000 : 0); persist(true); }
/** Throws one away. -1 is the open one; the next in line takes its place. */
export function remove(i: number): void { const seed = i < 0 ? save.career.seed : save.parked[i]?.career.seed; if (seed === undefined) return; if (i >= 0) save.parked.splice(i, 1); else { const next = save.parked.shift(); put(next ?? { driver: newDriver(), career: newCareer(), stats: newStats(), at: 0 }); } forget(seed); persist(true); }
const house = (): Career[] => [save.career, ...save.parked.map((p) => p.career)], stageOf = (car: string): number => STAGES.findIndex((s) => s.rounds.some((r) => r.car === car));
/** Somebody in the house knows about the seventh series: they stand in it, or they know the word. */
export const initiated = (): boolean => house().some((c) => c.stage >= KNOWN || c.mem.includes("seven"));
/** The word itself, typed where codes are typed. */
export const WORD = "ZENITH";
/** "new" the first time, "known" if this career has heard it before. Phones like to put a full stop behind a word. */
export function whisper(word: string): "new" | "known" | null { if (word.replace(/[^\p{L}\d]/gu, "").toUpperCase() !== WORD) return null; if (save.career.mem.includes("seven")) return "known"; save.career.mem.push("seven"); persist(true); return "new"; }
/** The series this house has heard of. */
export const series = (): readonly Stage[] => (initiated() ? STAGES : STAGES.slice(0, KNOWN));
/** Whether anybody in the house has come far enough for a car. The end of a career opens all of them but the one nobody mentions. */
export const reached = (car: string): boolean => { const i = stageOf(car); return house().some((c) => (i < KNOWN ? c.done : c.mem.includes("seven")) || i <= (c.begun ? c.stage : 0)); };
/** What opens a car that nobody in the house may drive yet, or null if it is open. Cars outside the classes always are. */
export const lockedBy = (car: string): string | null => (reached(car) ? null : STAGES[stageOf(car)]!.name);
/** A car to begin with: the wished one if it is open, otherwise the best there is. */
export const openOr = (wish: string): string => (reached(wish) ? wish : STAGES.slice(0, KNOWN).flatMap((s) => s.rounds.map((r) => r.car)).filter(reached).at(-1)!);
/** Going up to this stage opens its cars: nobody else in the house has them already. */
export const news = (stage: number): boolean => !save.parked.some((p) => p.career.stage >= stage || p.career.done) && !(stage >= KNOWN && house().some((c) => c.mem.includes("seven")));
/** How far this house has come, as the server wants to hear it for a car. */
export const farFor = (car: string): number => Math.max(stageOf(car) < 0 || !reached(car) ? 0 : stageOf(car), save.career.begun ? save.career.stage : 0);
/** Somebody else who has raced here, for those who notice such things. */
export const other = (): Parked | undefined => save.parked.find((p) => p.career.begun && p.driver.name.trim() !== "");
/** Where somebody stands, in one line. */
export function standing(c: Career): string { return c.ended ? "Races in the real world" : c.done ? "Nobody left to beat" : !c.begun ? "Hasn't seen the advert yet" : `${STAGES[c.stage]!.name}, league ${c.league}, ${c.last ? "one race left" : `night ${c.round + 1}`}`; }
