/** Skill and conduct. Skill: Weng and Lin's Plackett-Luce update for races with many drivers. Conduct: what the Steward wrote down in a race. What it costs is in licence.ts. */
export interface Skill { mu: number; sigma: number }
export const START: Skill = { mu: 25, sigma: 25 / 3 };
const BETA = 25 / 6, TAU = 25 / 300;
/** New skills after one race. `rank` is the finishing place of each entry; equal numbers are ties. */
export function rate(s: readonly Skill[], rank: readonly number[]): Skill[] {
  if (s.length < 2) return s.map((x) => ({ ...x })); const v = s.map((x) => x.sigma ** 2 + TAU ** 2), c = Math.sqrt(v.reduce((a, x) => a + x + BETA ** 2, 0)), e = s.map((x) => Math.exp(x.mu / c)), sum = rank.map((r) => e.reduce((a, x, i) => a + (rank[i]! >= r ? x : 0), 0)), tie = rank.map((r) => rank.filter((x) => x === r).length);
  return s.map((x, i) => { let om = 0, de = 0; for (let q = 0; q < s.length; q++) { if (rank[q]! > rank[i]!) continue; const p = e[i]! / sum[q]!; om += (q === i ? 1 - p : -p) / tie[q]!; de += (p * (1 - p)) / tie[q]!; } const sg = Math.sqrt(v[i]!), gamma = sg / c; return { mu: x.mu + (v[i]! / c) * om, sigma: sg * Math.sqrt(Math.max(1 - (v[i]! / c ** 2) * gamma * de, 1e-4)) }; });
}
/** The number players see. Starts at 1000 for someone unknown and only climbs with proof. */
export const shown = (s: Skill): number => Math.max(100, Math.round(1000 + (s.mu - 25) * 42 + (25 / 3 - s.sigma) * 16));
export const PLACEMENTS = 5;

export interface Drive { metres: number; /** Contact somebody caused: a word from the Steward, or seconds. */ warnings: number; penalties: number; dq: boolean; ramming: boolean; quit: boolean; /** The car did not make it. */ out?: boolean; ranked: boolean }
/** Time away from public races, seconds. Each strike is longer; one is forgiven after two clean weeks. */
export const SUSPENSIONS = [600, 3600, 86400, 7 * 86400, 30 * 86400];
export const suspension = (strikes: number): number => SUSPENSIONS[Math.min(SUSPENSIONS.length - 1, Math.max(0, strikes - 1))]!;
/** Being thrown out, driving into somebody on purpose, or hitting people while the licence is already gone. */
export const deservesStrike = (d: Drive, held: boolean): boolean => d.dq || d.ramming || (held && d.warnings + d.penalties > 1);
