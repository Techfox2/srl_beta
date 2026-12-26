import { beforeEach, describe, expect, it } from "vitest";
import { ago } from "../src/client/ago.ts";
import { BEDS, begin, called, current, lockedBy, news, openOr, other, reached, remove, standing, started, wake } from "../src/client/slots.ts";
import { mend, newCareer, newDriver, newStats, save } from "../src/client/store.ts";

const name = (n: string): void => { save.driver.name = n; save.career.begun = true; };
beforeEach(() => { save.driver = newDriver(); save.career = newCareer(); save.stats = newStats(); save.parked = []; save.settings.fov = 61; });

describe("several careers", () => {
  it("puts one away whole and brings it back as it was", () => {
    name("Robin"); Object.assign(save.career, { stage: 2, league: 4, round: 1, purse: 77 }); save.career.chat.mum = [[0, "Dinner?"]]; save.stats.wins = 5; save.stats.bests.x = 61; const was = structuredClone({ ...current(), at: 0 }), seed = save.career.seed;
    expect(begin()).toBe(true); expect(save.career.begun).toBe(false); expect(save.driver.name).toBe(""); expect(save.stats.wins).toBe(0); expect(save.career.seed).not.toBe(seed); expect(save.parked.length).toBe(1);
    name("Kim"); save.career.purse = 3; wake(0); expect(structuredClone({ ...current(), at: 0 })).toEqual({ ...was, stats: { ...was.stats, sessions: was.stats.sessions + 1, lastSeen: save.stats.lastSeen } }); expect(save.parked.map((p) => p.driver.name)).toEqual(["Kim"]); expect(save.parked[0]!.career.purse).toBe(3); expect(save.parked[0]!.at).toBeGreaterThan(0);
  });
  it("shares no pieces between two careers", () => { name("Robin"); begin(true); expect(save.driver.name).toBe("Robin"); expect(save.career.begun).toBe(false); save.driver.num = 99; save.career.seen.push("x"); save.stats.bests.y = 1; expect(save.parked[0]!.driver.num).not.toBe(99); expect(save.parked[0]!.career.seen).toEqual([]); expect(save.parked[0]!.stats.bests).toEqual({}); });
  it("has room for six, and none of them wears the number of another", () => { for (let i = 0; i < BEDS; i++) { name(`Driver ${i}`); if (i < BEDS - 1) expect(begin()).toBe(true); } expect(begin()).toBe(false); expect(save.driver.name).toBe(`Driver ${BEDS - 1}`); const all = [save.driver, ...save.parked.map((p) => p.driver)]; expect(new Set(all.map((d) => d.num)).size).toBe(BEDS); expect(new Set(all.map((d) => `${d.a}${d.b}`)).size).toBe(BEDS); });
  it("forgets somebody who never sat down", () => { name("Robin"); begin(); expect(started(save)).toBe(false); wake(0); expect(save.driver.name).toBe("Robin"); expect(save.parked).toEqual([]); });
  it("deletes only the one that was meant", () => { name("Robin"); begin(); name("Kim"); begin(); name("Sam"); expect(save.parked.map((p) => p.driver.name)).toEqual(["Kim", "Robin"]); remove(0); expect(save.parked.map((p) => p.driver.name)).toEqual(["Robin"]); expect(save.driver.name).toBe("Sam"); remove(-1); expect(save.driver.name).toBe("Robin"); expect(save.parked).toEqual([]); remove(-1); expect(started(save)).toBe(false); remove(3); });
  it("keeps every series open that somebody has reached", () => { name("Robin"); save.career.stage = 3; const car = "formula-oval"; expect(reached(car)).toBe(true); begin(); expect(reached(car)).toBe(true); expect(reached("proto")).toBe(false); expect(reached("stock")).toBe(true); });
  it("knows who else was here, and where they stand", () => { expect(other()).toBeUndefined(); name("Robin"); begin(); expect(other()?.driver.name).toBe("Robin"); expect(called(save.driver)).toBe("Nobody yet"); expect(standing(save.career)).toBe("Hasn't seen the advert yet"); expect(standing(save.parked[0]!.career)).toMatch(/league 1, night 1/); expect(standing({ ...newCareer(), begun: true, done: true, ended: true })).toBe("Races in the real world"); });
  it("fills the gaps of an older save", () => { const m = mend({ driver: { name: "Old" }, career: { begun: true, stage: 1 } as never }); expect(m.driver.num).toBeGreaterThan(0); expect(m.career.purse).toBe(30); expect(m.career.social.fans).toBeGreaterThanOrEqual(0); expect(m.stats.laps).toEqual({}); expect(m.at).toBe(0); });
  it("says when somebody was last here", () => { const now = new Date(2026, 11, 23, 0, 30).getTime(), h = 36e5; expect(ago(0, now)).toBe(""); expect(ago(now - 0.2 * h, now)).toBe("today"); expect(ago(now - h, now)).toBe("yesterday"); expect(ago(now - 73 * h, now)).toBe("4 days ago"); expect(ago(new Date(2026, 9, 4).getTime(), now)).toBe("4 October"); expect(ago(new Date(2024, 9, 4).getTime(), now)).toBe("4 October 2024"); });
});
describe("cars open with the career", () => {
  const ALL = ["stock", "cup", "gt", "formula-oval", "formula", "volt", "proto"], open = (): string[] => ALL.filter((c) => !lockedBy(c));
  it("one series after the other, everywhere outside the league too", () => {
    expect(open()).toEqual(["stock"]); expect(lockedBy("gt")).toBe("SRL GT"); expect(openOr("gt")).toBe("stock"); save.career.begun = true; const want = [1, 2, 3, 5, 6, 7]; want.forEach((n, stage) => { save.career.stage = stage; expect(open(), `stage ${stage}`).toEqual(ALL.slice(0, n)); }); save.career.stage = 1; expect(openOr("gt")).toBe("cup"); save.career.stage = 4; expect(openOr("gt")).toBe("gt");
  });
  it("cars outside the classes are nobody's to lock, the last series stays a secret of its own, and the end opens the rest", () => { expect(lockedBy("shadow")).toBeNull(); expect(lockedBy("zenith")).toBe("SRL Zenith"); save.career.done = true; expect(open()).toEqual(ALL); expect(lockedBy("zenith")).not.toBeNull(); save.career.mem.push("seven"); expect(lockedBy("zenith")).toBeNull(); expect(openOr("nothing")).toBe("nothing"); });
  it("is told once: not when somebody else in the house has them already", () => { save.career.begun = true; expect(news(2)).toBe(true); save.parked = [{ driver: newDriver(), career: { ...newCareer(), begun: true, stage: 2 }, stats: newStats(), at: 0 }]; expect(news(2)).toBe(false); expect(news(3)).toBe(true); expect(news(6)).toBe(true); save.career.mem.push("seven"); expect(news(6)).toBe(false); });
});
