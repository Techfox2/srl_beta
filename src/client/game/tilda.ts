/** What Tilda talks about when it isn't an order: the circuit, where you start, how the season stands, what she sees while you drive, and herself. Free of the browser, for the tests. */
import { THROUGH } from "../../sim/career.ts";
import { type Line, worn } from "../audio/said.ts";
import LINES from "../audio/lines.json";

export interface Tonight {
  track: string; /** Nights driven in this career so far. */ nights: number; stage: number; round: number; rounds: number; /** The race for the last seats. */ last: boolean;
  /** Your place in the league, 0 before its first night. */ place: number; /** How the night before went, if this season had one. */ before: { pos: number; out: boolean } | null;
}
const CIRCUIT: Record<string, Line> = { "proving-oval": "t_proving", "dustvale-bowl": "t_dustvale", "brinecliff-speedway": "t_brinecliff", "larkmoor-superspeedway": "t_larkmoor", "fernhallow-park": "t_fernhallow", "port-vellamy": "t_vellamy", "copperbeck-ridge": "t_copperbeck", "halden-docks": "t_halden", "nordlys-ring": "t_nordlys",
  daytonaoval: "t_daytonaoval", daytona: "t_daytona", concord: "t_concord", speedwayoval: "t_speedwayoval", loudon: "t_loudon", spielberg: "t_spielberg", zandvoort: "t_zandvoort", imola: "t_imola", monterey: "t_monterey", bathurst: "t_bathurst", francorchamps: "t_francorchamps", monza: "t_monza", monza10: "t_monzaten", monaco: "t_monaco", silverstone: "t_silverstone", suzuka: "t_suzuka", singapore: "t_singapore", longbeach: "t_longbeach", nuremberg: "t_nuremberg", saopaulo: "t_saopaulo", baku: "t_baku", nordschleife: "t_nordschleife", lemans: "t_lemans", brandshatch: "t_brandshatch", sebring: "t_sebring",
  cloudholm: "t_cloudholm", jeddah: "t_jeddah", "cinder-rim": "t_cinder", "glass-deep": "t_glass", lasvegas: "t_lasvegas", frostspan: "t_frostspan", "skyway-nine": "t_skyway", abudhabi: "t_abudhabi", "tranquil-basin": "t_tranquil", "zenith-ring": "t_zenith" };
/** Her own story, one piece a night and in this order. Some of it waits until it is true. */
export const STORY = (Object.keys(LINES) as Line[]).filter((x) => x.startsWith("z_"));
const WAITS: Partial<Record<Line, (t: Tonight) => boolean>> = { z_22: (t) => t.stage >= 4, z_27: (t) => t.stage >= 3, z_30: (t) => t.stage >= 5 };
export const chapter = (t: Tonight, heard: readonly string[]): Line | null => STORY.find((x) => !heard.includes(x) && (WAITS[x]?.(t) ?? true)) ?? null;

/** While the car drives itself out to qualify. `taken`: how much there is to say already. */
export function wayOut(t: Tonight, heard: readonly string[], taken: number, talk = true): Line[] {
  const c = CIRCUIT[t.track], out: Line[] = c && taken < 2 && worn(c, heard) < 0.5 ? [c] : []; if (t.nights < 3) return taken ? out : [...out, "e_quali2"];
  const z = talk && !taken ? chapter(t, heard) : null; if (z) out.push(z); return out.length || taken ? out : ["e_quali2"];
}
const place = (grid: number): Line => (grid === 1 ? "g_pole" : grid <= 4 ? "g_front" : grid <= 13 ? "g_mid" : "g_back");
/** Those that have not been used for the longest time, in the order they came in. A second one only if it wasn't said the other day. */
function rested(may: Line[], heard: readonly string[], most: number): Line[] { const w = new Map(may.map((x) => [x, worn(x, heard)])), best = new Set([...may].sort((a, b) => w.get(a)! - w.get(b)!).slice(0, Math.max(0, most)).filter((x, i) => !i || w.get(x)! < 0.8)); return may.filter((x) => best.has(x)); }
/** On the grid, before the lights: at most two remarks. */
export function onTheGrid(t: Tonight, grid: number, heard: readonly string[], most = 2): Line[] {
  const must: Line[] = [], may: Line[] = []; if (!t.last && t.place && t.round === t.rounds - 1) must.push(t.place <= THROUGH ? "l_lastin" : "l_lastout"); else if (!t.last && !t.round && t.nights) must.push("l_first"); else if (!t.last && t.place) may.push(t.place === 1 ? "l_lead" : t.place <= THROUGH ? "l_in" : t.place <= 7 ? "l_out" : "l_far");
  if (t.before && (t.before.out || t.before.pos === 1 || t.before.pos > 12)) may.push(t.before.out ? "n_out" : t.before.pos === 1 ? "n_win" : "n_bad"); may.push(place(grid), "e_grid2");
  return [...must, ...rested(may, heard, most - must.length)].slice(0, most);
}
/** The same out in the world, where the three who go up don't matter any more. */
export const outThere = (grid: number, heard: readonly string[]): Line[] => rested(["r_grid", place(grid), "e_grid2"], heard, 2);

/** Nice to hear, but nobody needs it. */
export const CHATTER: ReadonlySet<string> = new Set<Line>(["e_near", "e_behind", "e_calm", "e_half", "e_up", "e_ups", "e_ten", "e_lost", "e_losts", "e_best", "e_fast", "e_gone", "e_tail", "e_faster", "e_close", "h_ok", "v_wrenup", "v_wrendown", "v_casup", "v_casdown"]);
/** How long she leaves you in peace before the next bit of it, s. */
export const PEACE = { lots: 5, some: 13, little: Infinity } as const;
export type Chat = keyof typeof PEACE;

/** One look at the race. The gaps are in seconds, Infinity where nobody is. */
export interface Look { t: number; pos: number; /** Still on the road. */ of: number; ahead: number; behind: number }
/** What she notices while you drive. `say` tells whether it was said, because a line that was never heard doesn't count. `league`: the first three go up. `field`: how many drive, because the top ten of ten are nobody. */
export class Watch {
  private trail: { t: number; pos: number }[] = []; private near = 0; private press = 0; private calm = 0; private tail = 0; private best = false; private fast = false; private n = new Map<Line, number>();
  private readonly out: (id: Line, rank: number, again: number) => boolean; private readonly league: boolean; private readonly field: number;
  constructor(say: (id: Line, rank: number, again: number) => boolean, league: boolean, field = 21) { this.out = say; this.league = league; this.field = field; }
  private say(id: Line, rank: number, again: number, most = 9): boolean { const n = this.n.get(id) ?? 0; if (n >= most || !this.out(id, rank, again)) return false; this.n.set(id, n + 1); return true; }
  /** You went past somebody, or somebody past you. `pos` is your new place. */
  passed(t: number, pos: number, up: boolean, who: string): void {
    this.trail = this.trail.filter((x) => t - x.t < 40); const from = this.trail[0]?.pos ?? pos + (up ? 1 : -1), won = from - pos; this.trail.push({ t, pos }); if (t < 12) return; const wren = who.startsWith("Wren "), cas = who.startsWith("Casimir ");
    if (up) { if (pos === 1 && this.say("e_p1", 4, 60, 3)) return; if (pos === 3 && this.league && this.say("e_p3", 3, 90, 2)) return; if (wren && this.say("v_wrenup", 3, 240, 1)) return; if (cas && this.say("v_casup", 3, 240, 1)) return; if (pos === 10 && won > 0 && this.field > 14 && this.say("e_ten", 3, 1e9, 1)) return; if (won >= 3 && this.say("e_ups", 2, 120, 2)) return; this.say("e_up", 2, 50, 3); }
    else { if (wren && this.say("v_wrendown", 2, 240, 1)) return; if (cas && this.say("v_casdown", 2, 240, 1)) return; if (won <= -3 && this.say("e_losts", 2, 120, 2)) return; this.say("e_lost", 2, 60, 3); }
  }
  /** A lap that was your best so far, or everybody's. */
  lap(kind: "best" | "fast"): void { if (kind === "fast") this.fast = true; else this.best = true; }
  gone(t: number): void { if (t > 15) this.say("e_gone", 2, 1e9, 1); }
  /** Between the events: who is close, who isn't, and for how long. */
  step(dt: number, l: Look): void {
    if (this.fast) this.say("e_fast", 3, 200, 2); else if (this.best) this.say("e_best", 1, 150, 2); this.fast = this.best = false; if (l.t < 22) return; const more = (n: number, on: boolean) => (on ? n + dt : 0);
    this.near = more(this.near, l.pos > 1 && l.ahead < 0.9); this.press = more(this.press, l.behind < 0.6); this.calm = more(this.calm, l.ahead > 3.5 && l.behind > 3.5 && l.t > 75); this.tail = more(this.tail, l.pos === l.of && l.of > 4 && l.t > 45);
    if (this.tail > 6) this.say("e_tail", 1, 1e9, 1); if (this.near > 2.5 && this.near > this.press) this.say("e_near", 1, 130, 3); if (this.press > 4) this.say("e_behind", 1, 140, 3); if (this.calm > 9) this.say("e_calm", 1, 1e9, 1);
  }
}
