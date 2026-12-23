/** How many cars this machine carries at once, timed with a race of twelve. A good third of one processor core stays free for everything else. */
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { leagueField } from "../src/sim/career.ts";
import { Race } from "../src/sim/race.ts";
import { DT } from "../src/sim/vehicle.ts";
import { rollingStart } from "../src/sim/track.ts";

export async function measure(): Promise<{ step: number; cars: number }> {
  const t = getTrack("proving-oval"), N = 12, field = leagueField(7, 0, 1, 1, { name: "x", num: 0 }, 0.5).slice(1, 1 + N).map((e, i) => ({ ...e, id: `b${i}` })), r = new Race(t, { car: "stock", laps: 99, seed: 1, mode: "race", damage: 1, wet: false, rolling: rollingStart(t), steward: true, stops: 0 }, field, getLine(t, "stock")), times: number[] = [];
  // In the rhythm of the real thing, a few steps every eleven milliseconds. In one go it would look twice as fast as it is.
  r.start(); while (r.elapsed < 12) r.step(); for (let k = 0; k < 700; k++) { await new Promise((ok) => setTimeout(ok, 1000 / 90)); const t0 = performance.now(); for (let i = 0; i < 3; i++) r.step(); times.push((performance.now() - t0) / 3); }
  const all = times.sort((a, b) => a - b), step = all[Math.floor(all.length * 0.6)]!; return { step, cars: Math.max(21, Math.min(400, Math.floor((0.62 * DT * 1000 * N) / step))) };
}
