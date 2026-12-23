/** Several careers side by side. One is open, the others wait. No browser in here except the photographs. */
import { STAGES } from "../sim/career.ts";
import { forget } from "./photos.ts";
import { cameBack, type Career, type Driver, newCareer, newDriver, newStats, type Parked, persist, save, type Stats } from "./store.ts";

/** So many careers at once, the open one included. */
export const BEDS = 6;
/** Worth keeping: somebody has a name, or has driven something. */
export const started = (p: { driver: Driver; career: Career; stats: Stats }): boolean => p.career.begun || p.driver.name.trim() !== "" || p.stats.kart > 0 || p.stats.races > 0;
export const current = (): Parked => ({ driver: save.driver, career: save.career, stats: save.stats, at: Date.now() });
const put = (p: Parked): void => { save.driver = p.driver; save.career = p.career; save.stats = p.stats; };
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
/** Whether anybody in the house has come far enough for a car. */
export const reached = (car: string): boolean => { const i = STAGES.findIndex((s) => s.rounds.some((r) => r.car === car)); return [save.career, ...save.parked.map((p) => p.career)].some((c) => c.done || i <= (c.begun ? c.stage : 0)); };
/** Somebody else who has raced here, for those who notice such things. */
export const other = (): Parked | undefined => save.parked.find((p) => p.career.begun && p.driver.name.trim() !== "");
/** Where somebody stands, in one line. */
export function standing(c: Career): string { return c.ended ? "Races in the real world" : c.done ? "Nobody left to beat" : !c.begun ? "Hasn't seen the advert yet" : `${STAGES[c.stage]!.name}, league ${c.league}, ${c.last ? "one race left" : `night ${c.round + 1}`}`; }
