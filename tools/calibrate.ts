/** Finds the largest share of grip each class's AI can use and still lap cleanly. Prints values for cars.ts. */
import { specOf } from "../src/sim/cars.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { racingLine, speedProfile } from "../src/sim/line.ts";
import { Race } from "../src/sim/race.ts";
const sets: Record<string, string[]> = { stock: ["dustvale-bowl", "proving-oval", "brinecliff-speedway", "larkmoor-superspeedway"], cup: ["fernhallow-park", "port-vellamy", "copperbeck-ridge"], gt: ["copperbeck-ridge", "fernhallow-park", "port-vellamy"], "formula-oval": ["brinecliff-speedway", "larkmoor-superspeedway", "proving-oval"], formula: ["copperbeck-ridge", "fernhallow-park"], volt: ["port-vellamy", "fernhallow-park"], proto: ["copperbeck-ridge", "fernhallow-park"], silhouette: ["fernhallow-park", "copperbeck-ridge", "larkmoor-superspeedway"] };
for (const car of Object.keys(sets)) for (const tr of sets[car]!) {
  if (process.argv[2] && process.argv[2] !== car) continue;
  const t = getTrack(tr), S = specOf(car)!, d = racingLine(t, S.hx); let row = "";
  for (const use of [0.8, 0.84, 0.88, 0.92, 0.96, 1.0]) {
    const l = speedProfile(t, S, d, use), T = l.time * 2.3 + 25;
    const r = new Race(t, { car, laps: 3, seed: 5, mode: "practice", duration: T, damage: 0, wet: false, rolling: false, steward: false }, [{ id: "a", name: "A", num: 1, look: 1, ai: { skill: 1, nerve: 0.5, steady: 1 } }], l);
    let off = 0, hits = 0;
    for (let i = 0; i < 240 * T; i++) { r.step(); const c = r.cars[0]!; if (Math.abs(c.loc.d) > t.hw[c.loc.i]! + 0.8) off += 1 / 240; if (c.impacts.length) hits++; }
    row += `  ${use}: ${r.st[0]!.best.toFixed(2)}/${l.time.toFixed(1)}${off > 0.2 ? ` off${off.toFixed(0)}` : ""}${hits ? ` H${hits}` : ""}`;
  }
  console.log(car.padEnd(13), tr.padEnd(23), row);
}
