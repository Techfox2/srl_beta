import { beforeEach, describe, expect, it } from "vitest";
import { ago } from "../src/client/ago.ts";
import { type Belongings, called, empty, lockedBy, news, openOr, reached, standing, strangers, together } from "../src/client/slots.ts";
import { type Career, defaults, mend, newCareer, newDriver, newStats, type Parked, type Save, save, started, whole } from "../src/client/store.ts";

const name = (n: string): void => { save.driver.name = n; save.career.begun = true; };
beforeEach(() => { save.driver = newDriver(); save.career = newCareer(); save.stats = newStats(); save.parked = []; save.settings.fov = 61; });

/** A career that somebody has driven for so many seconds and nights. */
const one = (n: string, seconds: number, totalNights = 0, more: Partial<Career> = {}): Parked => ({ driver: { ...newDriver(), name: n }, career: { ...newCareer(), begun: true, totalNights, ...more }, stats: { ...newStats(), seconds }, at: 0 }), saved = (p: Parked, ...parked: Parked[]): Save => whole(structuredClone({ driver: p.driver, career: p.career, stats: p.stats, parked }), { ...save, parked: [] }), names = (s: Save): string[] => [s.driver.name, ...s.parked.map((p) => p.driver.name)];
describe("one player, one career", () => {
  it("goes on with the one that was played last, and keeps what else an older save holds", () => { const kim = one("Kim", 9000, 40), s = saved(one("Robin", 600, 2), kim); expect(names(s)).toEqual(["Robin", "Kim"]); expect(s.parked[0]!.career).toEqual(kim.career); expect(s.parked[0]!.stats).toEqual(kim.stats); });
  it("goes on with the one that has come furthest if the last one was only a look", () => {
    const kim = one("Kim", 9000, 40), s = saved(one("Robin", 600), one("Sam", 300, 1), kim); expect(names(s)).toEqual(["Kim", "Robin", "Sam"]); expect(s.career).toEqual(kim.career); expect(s.stats).toEqual(kim.stats);
    /* The next start changes nothing any more. */ expect(names(saved({ driver: s.driver, career: s.career, stats: s.stats, at: 0 }, ...s.parked))).toEqual(["Kim", "Robin", "Sam"]);
  });
  it("takes no trace of somebody who never sat down, and a career that has begun over hours without one", () => { const nobody: Parked = { driver: newDriver(), career: newCareer(), stats: newStats(), at: 0 }, laps = { ...one("Lap", 99999), career: newCareer() }; expect(names(saved(nobody, one("Kim", 5)))).toEqual(["Kim"]); expect(names(saved(laps, one("Kim", 5)))).toEqual(["Kim", "Lap"]); expect(names(saved(nobody))).toEqual([""]); expect(names(saved(one("Robin", 0)))).toEqual(["Robin"]); });
  it("keeps every car open that a career from before has reached", () => { Object.assign(save, saved(one("Robin", 600, 2), one("Kim", 9000, 40, { stage: 3 }))); expect(save.driver.name).toBe("Robin"); expect(reached("formula-oval")).toBe(true); expect(reached("proto")).toBe(false); expect(reached("stock")).toBe(true); });
  it("asks only about two careers that know nothing of each other", () => {
    const at = (p: Parked, ...parked: Parked[]): Belongings => ({ ...p, parked, tracks: [] }), a = one("Robin", 100, 1), b = one("Kim", 900, 4); expect(strangers(at(a), at(b))).toMatchObject({ here: { driver: { name: "Robin" } }, there: { driver: { name: "Kim" } } }); expect(strangers(at(a), at(a))).toBeNull(); expect(strangers(at(a), at(b, a))).toBeNull(); expect(strangers(at(a, b), at(b))).toBeNull(); expect(strangers(at({ ...a, career: newCareer() }), at(b))).toBeNull();
    const who = (x: Belongings): string[] => [x.driver.name, ...x.parked.map((p) => p.driver.name)]; expect(who(together(at(a), at(b)))).toEqual(["Kim", "Robin"]); expect(who(together(at(a), at(b), "here"))).toEqual(["Robin", "Kim"]); expect(who(together(at(b), at(a), "there"))).toEqual(["Robin", "Kim"]);
  });
  it("leaves the picture and the wheel to the device when a player moves out", () => { Object.assign(save.settings, { quality: "ultra", path: "lean", fov: 80, master: 0.1, rigStick: true }); const rig = save.settings.rig; name("Robin"); save.parked = [one("Kim", 5)]; empty(); expect(started(save)).toBe(false); expect(save.parked).toEqual([]); expect(save.settings).toMatchObject({ quality: "ultra", path: "lean", rigStick: true, fov: defaults().fov, master: defaults().master }); expect(save.settings.rig).toBe(rig); Object.assign(save.settings, defaults()); });
  it("knows what somebody is called and where they stand", () => { expect(called(save.driver)).toBe("Nobody yet"); name("Robin"); expect(called(save.driver)).toBe("Robin"); expect(standing(newCareer())).toBe("Hasn't seen the advert yet"); expect(standing(save.career)).toMatch(/league 1, night 1/); expect(standing({ ...newCareer(), begun: true, done: true, ended: true })).toBe("Races in the real world"); });
  it("fills the gaps of an older save", () => { const m = mend({ driver: { name: "Old" }, career: { begun: true, stage: 1 } as never }); expect(m.driver.num).toBeGreaterThan(0); expect(m.career.purse).toBe(30); expect(m.career.social.fans).toBeGreaterThanOrEqual(0); expect(m.stats.laps).toEqual({}); expect(m.at).toBe(0); });
  it("says when somebody was last here", () => { const now = new Date(2026, 11, 23, 0, 30).getTime(), h = 36e5; expect(ago(0, now)).toBe(""); expect(ago(now - 0.2 * h, now)).toBe("today"); expect(ago(now - h, now)).toBe("yesterday"); expect(ago(now - 73 * h, now)).toBe("4 days ago"); expect(ago(new Date(2026, 9, 4).getTime(), now)).toBe("4 October"); expect(ago(new Date(2024, 9, 4).getTime(), now)).toBe("4 October 2024"); });
});
describe("cars open with the career", () => {
  const ALL = ["stock", "cup", "gt", "formula-oval", "formula", "volt", "proto"], open = (): string[] => ALL.filter((c) => !lockedBy(c));
  it("one series after the other, everywhere outside the league too", () => {
    expect(open()).toEqual(["stock"]); expect(lockedBy("gt")).toBe("SRL GT"); expect(openOr("gt")).toBe("stock"); save.career.begun = true; const want = [1, 2, 3, 5, 6, 7]; want.forEach((n, stage) => { save.career.stage = stage; expect(open(), `stage ${stage}`).toEqual(ALL.slice(0, n)); }); save.career.stage = 1; expect(openOr("gt")).toBe("cup"); save.career.stage = 4; expect(openOr("gt")).toBe("gt");
  });
  it("cars outside the classes are nobody's to lock, the last series stays a secret of its own, and the end opens the rest", () => { expect(lockedBy("shadow")).toBeNull(); expect(lockedBy("zenith")).toBe("SRL Zenith"); save.career.done = true; expect(open()).toEqual(ALL); expect(lockedBy("zenith")).not.toBeNull(); save.career.mem.push("seven"); expect(lockedBy("zenith")).toBeNull(); expect(openOr("nothing")).toBe("nothing"); });
  it("is told once: not when a career from before has opened them already", () => { save.career.begun = true; expect(news(2)).toBe(true); save.parked = [{ driver: newDriver(), career: { ...newCareer(), begun: true, stage: 2 }, stats: newStats(), at: 0 }]; expect(news(2)).toBe(false); expect(news(3)).toBe(true); expect(news(6)).toBe(true); save.career.mem.push("seven"); expect(news(6)).toBe(false); });
});
