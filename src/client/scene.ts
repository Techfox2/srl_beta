/** What the makers need to find a bug again, in one line of words: the version, the race and the moment in it, the career, the browser, and what it complained about. Nothing in it says whose it is. */
import type { Race, RaceConfig } from "../sim/race.ts";
import type { Career } from "./store.ts";

const KIND = { race: "race", quali: "against the clock", practice: "practice" } as const, PHASE = { grid: "on the grid", lights: "at the lights", run: "", done: "after the flag" } as const;
/** Which build this is. `tools/stamp.ts` writes it in. */
export const build = (import.meta.env?.VITE_BUILD as string | undefined) ?? "a build without a name";
export const drive = (on: string, c: RaceConfig): string => `${on}, ${c.car}, ${KIND[c.mode]}${c.wet ? ", wet" : ""}${c.real ? ", real" : ""}`;
/** The race as it stands. `me` is the player's car, or -1 for whoever only watches. */
export function moment(r: Race, me: number): string {
  const st = r.st[me], c = r.cars[me], laps = r.cfg.mode === "race" ? ` of ${r.cfg.laps}` : "";
  return [drive(r.track.spec.name, r.cfg), r.remote ? "online" : `seed ${r.cfg.seed}`, PHASE[r.phase], st && c ? `lap ${Math.max(1, st.lap)}${laps}, place ${st.pos}, metre ${Math.round(c.loc.s)} of ${Math.round(r.track.length)}, ${Math.round(c.speed * 3.6)} km/h${st.out ? ", out" : ""}` : "watching", r.phase === "run" ? `${Math.round(r.elapsed)} s in` : ""].filter(Boolean).join(", ");
}
export const chapter = (c: Career): string => (c.begun ? `career ${c.stage + 1}/${c.league}/${c.round + 1}${c.ended ? ", professional" : ""}` : "no career yet");
/** The browser and the system out of what a browser says about itself. They all claim to be each other, so the order counts. */
export function browser(ua: string): string {
  const b = ([["Edg(?:e|A|iOS)?", "Edge"], ["OPR", "Opera"], ["SamsungBrowser", "Samsung"], ["(?:Firefox|FxiOS)", "Firefox"], ["(?:Chrome|CriOS)", "Chrome"], ["Version", "Safari"]] as const).map(([k, n]) => { const v = new RegExp(`${k}/(\\d+)`).exec(ua)?.[1]; return v ? `${n} ${v}` : ""; }).find(Boolean) ?? "another browser";
  const s = /Android [\d.]+/.exec(ua)?.[0] ?? (/iP(?:hone|ad|od)/.test(ua) ? `iOS ${/ OS ([\d_]+)/.exec(ua)?.[1]?.replaceAll("_", ".") ?? ""}`.trim() : /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "ChromeOS" : /Mac OS X/.test(ua) ? "macOS or iPadOS" : /Linux/.test(ua) ? "Linux" : "another system"); return `${b}, ${s}`;
}
