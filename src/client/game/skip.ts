import { persist, save } from "../store.ts";
/** Straight to the end of the story, for people who do not want the league first. */
export function skipToPro(): void { Object.assign(save.career, { begun: true, done: true, ended: true, stage: 5, league: 1, round: 0, grid: 0, points: [] }); persist(true); }
