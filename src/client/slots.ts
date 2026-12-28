/** One player, one career. What belongs to a player and not to the device, how two devices come together, and what a career has opened. No browser in here. */
import { KNOWN, type Stage, STAGES } from "../sim/career.ts";
import { ahead, cameBack, type Career, defaults, type Driver, newCareer, newDriver, newStats, type Parked, persist, type Save, save, type Settings, started } from "./store.ts";

/** Several careers used to live side by side, and a save still holds up to so many, the one that is played included. Nobody sees the others any more. */
export const HOUSE = 12;
/** The career, the driver and the tracks. */
export type Belongings = Pick<Save, "driver" | "career" | "stats" | "parked" | "tracks">;
/** Whether there is anything to lose. */
export const furnished = (s: Belongings): boolean => started(s) || s.parked.length > 0 || s.tracks.length > 0;
const rooms = (s: Belongings): Parked[] => [{ driver: s.driver, career: s.career, stats: s.stats, at: s.stats.lastSeen }, ...s.parked].filter(started);
/** Two careers that know nothing of each other: one was begun on this device, the other belongs to the account. Only one goes on, and that is for the player to say. */
export interface Two { here: Parked; there: Parked }
export function strangers(here: Belongings, there: Belongings): Two | null {
  const own = (s: Belongings): Parked => ({ driver: s.driver, career: s.career, stats: s.stats, at: s.stats.lastSeen }), met = (s: Belongings, c: Career): boolean => rooms(s).some((p) => p.career.seed === c.seed);
  return here.career.begun && there.career.begun && !met(there, here.career) && !met(here, there.career) ? { here: own(here), there: own(there) } : null;
}
/** Two devices went on without knowing of each other. A career that is on both goes on from where more time was spent at the wheel, and `twice` says that this happened. Of different ones the player has `keep`, or else the one that has come further. What is left over stays in the save, out of sight. */
export function together(here: Belongings, there: Belongings, keep?: "here" | "there"): Belongings & { twice: number } {
  const all: Parked[] = []; let twice = 0; for (const p of [...rooms(here), ...rooms(there)]) { const k = all.findIndex((q) => q.career.seed === p.career.seed); if (k < 0) { all.push(p); continue; } const q = all[k]!; if (q.stats.seconds !== p.stats.seconds || q.career.totalNights !== p.career.totalNights) twice++; if (p.stats.seconds > q.stats.seconds) all[k] = p; }
  const want = keep && (keep === "here" ? here : there).career.seed, one = all.find((p) => p.career.seed === want) ?? all.reduce<Parked | undefined>((a, p) => (!a || ahead(p, a) ? p : a), undefined), rest = all.filter((p) => p !== one), ids = new Set(here.tracks.map((t) => t.id)), full = rest.length < HOUSE ? rest : [...rest].sort((a, b) => b.stats.seconds - a.stats.seconds).slice(0, HOUSE - 1);
  return { driver: one?.driver ?? here.driver, career: one?.career ?? here.career, stats: one?.stats ?? here.stats, parked: full, tracks: [...here.tracks, ...there.tracks.filter((t) => !ids.has(t.id))], twice };
}
/** Settings that belong to the device: how it draws the picture, and a wheel or controller that was set up on it. */
const FIXED: readonly string[] = ["quality", "path", "pace", "autoQuality", "blur", "rig", "rigStick"] satisfies (keyof Settings)[];
/** All the others go with the player. */
export const portable = (s: Settings): Partial<Settings> => Object.fromEntries(Object.entries(s).filter(([k]) => !FIXED.includes(k)).sort(([a], [b]) => (a < b ? -1 : 1)));
/** Nobody lives here any more. */
export function empty(): void { Object.assign(save, { driver: newDriver(), career: newCareer(), stats: newStats(), parked: [], tracks: [], heard: [] }); Object.assign(save.settings, portable(defaults())); cameBack(0); }
/** What people call somebody. */
export const called = (d: Driver): string => d.name.trim() || "Nobody yet";
const house = (): Career[] => [save.career, ...save.parked.map((p) => p.career)], stageOf = (car: string): number => STAGES.findIndex((s) => s.rounds.some((r) => r.car === car));
/** The player knows about the seventh series: they stand in it, or they know the word. */
export const initiated = (): boolean => house().some((c) => c.stage >= KNOWN || c.mem.includes("seven"));
/** The word itself, typed where codes are typed. */
export const WORD = "ZENITH";
/** "new" the first time, "known" if this career has heard it before. Phones like to put a full stop behind a word. */
export function whisper(word: string): "new" | "known" | null { if (word.replace(/[^\p{L}\d]/gu, "").toUpperCase() !== WORD) return null; if (save.career.mem.includes("seven")) return "known"; save.career.mem.push("seven"); persist(true); return "new"; }
/** The series the player has heard of. */
export const series = (): readonly Stage[] => (initiated() ? STAGES : STAGES.slice(0, KNOWN));
/** Whether the player has come far enough for a car. The end of a career opens all of them but the one nobody mentions. */
export const reached = (car: string): boolean => { const i = stageOf(car); return house().some((c) => (i < KNOWN ? c.done : c.mem.includes("seven")) || i <= (c.begun ? c.stage : 0)); };
/** What opens a car that the player may not drive yet, or null if it is open. Cars outside the classes always are. */
export const lockedBy = (car: string): string | null => (reached(car) ? null : STAGES[stageOf(car)]!.name);
/** A car to begin with: the wished one if it is open, otherwise the best there is. */
export const openOr = (wish: string): string => (reached(wish) ? wish : STAGES.slice(0, KNOWN).flatMap((s) => s.rounds.map((r) => r.car)).filter(reached).at(-1)!);
/** Going up to this stage opens its cars: a career from before has not opened them already. */
export const news = (stage: number): boolean => !save.parked.some((p) => p.career.stage >= stage || p.career.done) && !(stage >= KNOWN && house().some((c) => c.mem.includes("seven")));
/** How far the player has come, as the server wants to hear it for a car. */
export const farFor = (car: string): number => Math.max(stageOf(car) < 0 || !reached(car) ? 0 : stageOf(car), save.career.begun ? save.career.stage : 0);
/** Where somebody stands, in one line. */
export function standing(c: Career): string { return c.ended ? "Races in the real world" : c.done ? "Nobody left to beat" : !c.begun ? "Hasn't seen the advert yet" : `${STAGES[c.stage]!.name}, league ${c.league}, ${c.last ? "one race left" : `night ${c.round + 1}`}`; }
