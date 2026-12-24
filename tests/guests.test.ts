/** Cars outside the classes: what they may do, what they may not, and that somebody can race them. */
import { describe, expect, it } from "vitest";
import { cleanSettings } from "../server/hub.ts";
import { STAGES } from "../src/sim/career.ts";
import { CARS, GUESTS, raceable, specOf } from "../src/sim/cars.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { tests } from "../src/sim/licence.ts";
import { Race } from "../src/sim/race.ts";
import { rollingStart } from "../src/sim/track.ts";

const lobby = (car: string) => cleanSettings({ track: "monza", car, laps: 3 }).car;
describe.each(Object.keys(GUESTS))("the guest car %s", (id) => {
  it("belongs to no series, no rank and no licence", () => { expect(CARS[id]).toBeUndefined(); expect(specOf(id)).toBe(GUESTS[id]); expect(GUESTS[id]!.id).toBe(id); expect(STAGES.some((s) => s.rounds.some((r) => r.car === id))).toBe(false); expect(tests().some((t) => t.car === id)).toBe(false); });
  it("may be raced in a lobby", () => { expect(raceable(id)).toBe(true); expect(lobby(id)).toBe(id); });
  it("gets a field of computer drivers round the circuit", () => {
    const t = getTrack("fernhallow-park"), r = new Race(t, { car: id, laps: 1, seed: 9, mode: "race", damage: 1, wet: false, rolling: rollingStart(t), steward: true }, Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, name: `A${i}`, num: i + 1, look: i, ai: { skill: 0.3 + i * 0.1, nerve: 0.5, steady: 0.8 } })));
    r.start(); for (let i = 0; i < 240 * 200 && !r.st.every((s) => s.finished > 0 || s.out); i++) r.step(); expect(r.st.filter((s) => s.finished > 0)).toHaveLength(6); expect(r.st.some((s) => s.dq)).toBe(false);
  }, 30000);
});
it("nothing else gets into a lobby: not the kart, not the safety car, and nothing somebody made up", () => { for (const x of ["kart", "safety", "__proto__", "constructor", "", "batmobile"]) { expect(raceable(x)).toBe(false); expect(lobby(x)).toBe("gt"); } });
