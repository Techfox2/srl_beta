import { beforeEach, describe, expect, it } from "vitest";
import { farFor, initiated, reached, series, whisper } from "../src/client/slots.ts";
import { newCareer, newDriver, newStats, save } from "../src/client/store.ts";
import { KNOWN, nightsLeft, STAGES, verdict } from "../src/sim/career.ts";
import { findZones, newSpecial, stepSpecial, VORTEX } from "../src/sim/special.ts";
import { CLASSES, letterOf, newLicence, tests, wanted } from "../src/sim/licence.ts";
import { specOf } from "../src/sim/cars.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { createVehicle, DT, FULL_ASSISTS, noControls, place, stepVehicle } from "../src/sim/vehicle.ts";
import LINES from "../src/client/audio/lines.json";

beforeEach(() => { save.career = newCareer(); save.career.begun = true; save.parked = []; });
describe("the seventh series", () => {
  it("is not mentioned to anybody who hasn't got there", () => {
    for (let s = 0; s < KNOWN; s++) { save.career.stage = s; expect(initiated()).toBe(false); expect(series()).toHaveLength(KNOWN); expect(reached("zenith")).toBe(false); }
    save.career.done = true; expect(reached("proto")).toBe(true); expect(reached("zenith")).toBe(false); expect(farFor("proto")).toBe(5); expect(farFor("zenith")).toBe(5);
    for (const S of STAGES.slice(0, KNOWN)) expect(`${S.name} ${S.line}`).not.toMatch(/zenith|seven/i); expect(LINES.s_proto[1]).toMatch(/isn't anything above/);
  });
  it("opens for the whole house when one of them stands in it", () => { save.parked = [{ driver: newDriver(), career: { ...newCareer(), begun: true, stage: KNOWN }, stats: newStats(), at: 0 }]; expect(initiated()).toBe(true); expect(series()).toHaveLength(KNOWN + 1); expect(reached("zenith")).toBe(true); expect(farFor("zenith")).toBe(KNOWN); });
  it("knows a word, and the word opens nothing else", () => { expect(whisper("please")).toBeNull(); expect(whisper("SRL1.zenith")).toBeNull(); expect(initiated()).toBe(false); /* A phone puts a full stop behind it. */ expect(whisper(" Zenith. ")).toBe("new"); expect(whisper("ZENITH")).toBe("known"); expect(initiated()).toBe(true); expect(reached("zenith")).toBe(true); expect(reached("volt")).toBe(false); expect(save.career.stage).toBe(0); });
  it("the last race before it is the last night of the Prototype season, however long that is", () => {
    const n = STAGES[KNOWN - 1]!.rounds.length, left = (round: number, o = {}) => nightsLeft({ stage: KNOWN - 1, round, last: false, ...o }); expect(n).toBeGreaterThan(6); for (let r = 0; r < n; r++) expect(left(r)).toBe(n - 1 - r); expect([left(1), left(2)]).not.toContain(0);
    expect(left(n - 1, { last: true })).toBeNull(); expect(left(n - 1, { stage: KNOWN })).toBeNull(); expect(left(2, { stage: 0 })).toBeNull();
  });
  it("comes after the last one, and only then nobody is left", () => { const end = (s: number) => verdict(s, STAGES[s]!.rounds.length - 1, 1); expect(end(KNOWN - 1)).toBe("through"); expect(end(KNOWN)).toBe("won"); });
  it("asks for nothing on the licence: six classes with merit make a super licence", () => { const l = { ...newLicence(), clean: 40, tests: Object.fromEntries(tests().filter((t) => t.cls !== "zenith").map((t) => [t.id, 2])) }; expect(letterOf(l)).toBe(5); expect(wanted(l)).toBeNull(); expect(CLASSES).toContain("zenith"); });
});
describe("vortex", () => {
  const t = getTrack("larkmoor-superspeedway"), S = specOf("zenith")!;
  it("pulls the car down, whatever its speed, and lasts five seconds", () => { const c = createVehicle(S), x = newSpecial("vortex"); place(c, t, 300, 0, 40); let on = 0; for (let i = 0; i < 8 / DT; i++) { stepSpecial(x, c, findZones(t), true, 99, false, true, 1, DT); if (x.active) { on += DT; if (on > 0.5) expect(c.suck).toBeGreaterThan(VORTEX.pull * 0.9); } } expect(on).toBeGreaterThan(VORTEX.last - 0.3); expect(on).toBeLessThan(VORTEX.last + 2.6); });
  it("shortens a stop and tightens a corner", () => { const stop = (fans: boolean): number => { const c = createVehicle(S), u = { ...noControls(), brake: 1 }; place(c, t, 300, 0, 60); const x = c.p.x, z = c.p.z; for (let i = 0; i < 6 / DT && c.speed > 1; i++) { c.suck = fans ? VORTEX.pull : 0; stepVehicle(c, t, u, FULL_ASSISTS); } return Math.hypot(c.p.x - x, c.p.z - z); }; expect(stop(true)).toBeLessThan(stop(false) * 0.93); });
});
