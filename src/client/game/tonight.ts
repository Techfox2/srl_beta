/** Where the league stands: who you race, when, and what is settled already. */
import { chanceField, leagueField, nightOf, settled, STAGES } from "../../sim/career.ts";
import { persist, save } from "../store.ts";

export const C = () => save.career;
/** True the first time only. */
export const once = (k: string): boolean => { if (C().seen.includes(k)) return false; C().seen.push(k); persist(); return true; };
export const league = () => { const c = C(); return leagueField(c.seed, c.stage, c.league, c.attempt, save.driver, save.settings.difficulty); };
/** Who races tonight: the league, or everybody who still wants one of the last seats. */
export const field = () => { const c = C(); return c.last ? chanceField(c.seed, c.stage, c.league, c.attempt, save.driver, save.settings.difficulty, c.points) : league(); };
export const round = () => nightOf(C().stage, C().round, C().last, C().attempt);
/** Nobody can catch the player any more, and there are nights left. */
export const safe = (): boolean => { const c = C(); return !c.last && settled(c.points, STAGES[c.stage]!.rounds.length - c.round); };
