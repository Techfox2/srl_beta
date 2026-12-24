/** The racing licence: every test can be passed by somebody who drives with care, none by somebody who doesn't, and the letters mean what they say. */
import { describe, expect, it } from "vitest";
import { newAi } from "../src/sim/ai.ts";
import { STAGES } from "../src/sim/career.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { afterRace, afterTest, BACK, CLASSES, classOf, cleanLicence, conesOf, costOf, courseOf, covers, Examiner, fine, isClean, letterOf, LETTERS, MOST, newLicence, raceOf, show, STEPS, testOf, tests, testsFor, topTier, wanted, type Kind, type Licence, type Test } from "../src/sim/licence.ts";
import { rng } from "../src/sim/math.ts";
import { TIERS } from "../src/sim/net.ts";
import { Race } from "../src/sim/race.ts";
import type { Drive } from "../src/sim/rating.ts";
import { askew } from "../src/sim/school.ts";
import { sample } from "../src/sim/track.ts";
import { DT, noControls, type Controls, type Vehicle } from "../src/sim/vehicle.ts";
import { Hands } from "../src/client/hands.ts";

type Hand = (x: Examiner, c: Vehicle, u: Controls) => void;
function sit(T: Test, hand: Hand, sec = 420): Examiner { const t = getTrack(T.track), q = raceOf(T, { id: "me", name: "Me", num: 27 }), r = new Race(t, q.cfg, q.entrants, getLine(t, T.car, T.wet, q.cfg.mode)), x = new Examiner(T, r); if (T.kind === "traffic") r.start(); for (let i = 0; i < sec / DT && !x.over; i++) { hand(x, r.cars[0]!, r.ctl[0]!); r.step(); x.step(); } return x; }
const said = (x: Examiner): string[] => x.race.events.flatMap((e) => (e.type === "exam" ? [e.what] : [])), of = (k: Kind): Test[] => tests().filter((t) => t.kind === k);
/** Somebody who knows how it goes. */
const able = (v: number, skill = 0.5): Hand => { const H = new Hands(), ai = newAi(5, skill, 0.4, 1), u0 = noControls(); return (x, c, u) => { if (x.course) { show(x, u0, v); u0.steer = H.move(c, "stick", u0.steer, u0.throttle, u0.brake, 0.8, DT); Object.assign(u, u0); } else if (x.race.tick % 4 === 0) show(x, u, v, ai); }; };
/** Somebody with a keyboard: guesses where the car will be in half a second, presses a key a quarter of a second later, and lets go again to see what happened. */
function clumsy(seed: number, v: number): Hand {
  const H = new Hands(), r = rng(seed), late: [number, number, number][] = []; let T = 0, next = 0, press = 0, until = 0, was = 0; return (x, c, u) => {
    T += DT; const K = x.course!, s = c.loc.s, S = c.spec, w = c.vx * 0.55 + 4; if (x.race.tick % 12 === 0) {
      const cone = K.cones.find((q) => q.s > s + 1), goal = cone ? cone.side * (S.hx + 1) : s < K.gate.s + 2 ? K.gate.d : 0, yaw = askew(c), there = c.loc.d + Math.sin(yaw + (yaw - was) * 8) * w, e = goal - there + (r() - 0.5) * 0.5; was = yaw; if (T > next) { next = T + 0.24; press = Math.abs(e) < 0.3 ? 0 : Math.sign(e); until = T + Math.min(0.26, 0.05 + Math.abs(e) * 0.05); } if (T > until) press = 0;
      const left = K.box[1] - 1.2 - (s + S.hz - S.boxZ), top = s < K.gate.s ? v : 22; late.push([press, left > (c.vx * c.vx) / 10 + 4 + c.vx * 0.3 && c.vx < top ? 1 : 0, left < (c.vx * c.vx) / 11 + c.vx * 0.3 || c.vx > top + 1.5 ? 1 : 0]);
    }
    const [dir, gas, brake] = late[Math.max(0, late.length - 5)] ?? [0, 0, 0], creep = c.vx < 2 && K.box[1] - 1.2 > s + S.hz - S.boxZ; u.steer = H.move(c, "keys", dir, creep ? 0.5 : gas, creep ? 0 : brake, 0.8, DT); u.throttle = H.thr; u.brake = H.brk;
  };
}

describe("the tests", () => {
  it("are three for every series of the career, on circuits of the league, and each asks for more than the one before", () => {
    expect(CLASSES).toEqual(STAGES.map((s) => s.id)); expect(tests()).toHaveLength(18); expect(new Set(tests().map((t) => t.id)).size).toBe(18); for (const t of tests()) { expect(testOf(t.id)).toBe(t); const stage = STAGES[CLASSES.indexOf(t.cls)]!; expect(STAGES.some((s) => s.rounds.some((r) => r.track === t.track))).toBe(true); expect(stage.rounds.some((r) => r.car === t.car)).toBe(true); const [a, b, c] = t.marks; expect(t.kind === "traffic" ? a < b && b < c : a > b && b > c, t.id).toBe(true); }
    expect(classOf("formula-oval")).toBe("formula"); expect(testOf("gt/flying")).toBeUndefined(); expect(testsFor("volt").map((t) => t.kind)).toEqual(["control", "pace", "traffic"]);
  });
  it("leave room round the cones, on a straight", () => { for (const T of of("control")) { const K = courseOf(T), t = getTrack(T.track); for (const q of conesOf(K)) expect(Math.abs(q.d) + 1.2).toBeLessThan(sample(t, t.hw, q.s)); for (let s = K.start; s < K.box[1] + 40; s += 4) expect(Math.abs(sample(t, t.k, s))).toBeLessThan(0.002); expect(K.box[1] - K.box[0]).toBeGreaterThan(5.5); } });
  it.each(of("control").map((t) => t.id))("%s: a careful hand passes, a quick one with distinction", (id) => { const T = testOf(id)!, a = sit(T, able(9.5)), b = sit(T, able(17.5)); expect([a.grade, a.errors, a.why]).toEqual([1, 0, ""]); expect([b.grade, b.errors]).toEqual([3, 0]); expect(said(b)).toEqual(["go", "over"]); expect(b.value).toBeLessThan(a.value); });
  it("the cones can be passed with a keyboard, late and clumsily", () => { for (const T of of("control")) { let good = 0; for (const seed of [1, 2, 3, 4]) if (sit(T, clumsy(seed, 11)).grade) good++; expect(good, T.id).toBeGreaterThanOrEqual(3); } });
  it("cones: straight through them ends it, standing still too, and past the box is not in the box", () => {
    const T = testOf("gt/control")!, blind = sit(T, (_x, _c, u) => { u.throttle = 0.6; }); expect([blind.grade, blind.why, blind.errors]).toEqual([0, "cones", 3]); expect(said(blind).filter((w) => w === "cone").length).toBe(3); expect(sit(T, () => {}, 60).why).toBe("gone");
    const H = able(14), far = sit(T, (x, c, u) => { H(x, c, u); if (c.loc.s > x.course!.gate.s + 5) { u.brake = 0; u.throttle = 0.5; } }); expect([far.grade, far.why]).toEqual([0, "box"]); const short = sit(T, (x, c, u) => { H(x, c, u); if (c.loc.s > x.course!.gate.s + 5 && x.clock < 27) { u.throttle = 0; u.brake = c.vx > 0.3 ? 0.6 : 0; u.hand = c.vx > 0.3 ? 0 : 1; } }); expect(short.grade).toBe(1); expect(short.value).toBeGreaterThan(27);
  });
  it("one cone costs two seconds and the better marks", () => { const T = testOf("cup/control")!, H = able(17.5), x = sit(T, (q, c, u) => { H(q, c, u); if (c.loc.s > q.course!.cones[2]!.s - 17 && c.loc.s < q.course!.cones[2]!.s - 11) u.steer -= 0.2; }); expect(x.errors, said(x).join()).toBe(1); expect(x.grade).toBeLessThan(3); expect(x.value - sit(T, able(17.5)).value).toBeCloseTo(2, 0); });
  it.each(of("pace").map((t) => t.id))("%s: two clean laps by a good driver, and too slow is too slow", (id) => { const T = testOf(id)!, a = sit(T, able(0, 0.62)); expect(a.laps).toHaveLength(2); expect(a.grade).toBe(3); const b = sit(T, able(0, -0.5)); expect([b.grade, b.why]).toEqual([0, "slow"]); });
  it("a lap over the grass does not count", () => { const T = testOf("gt/pace")!, H = able(0, 0.3), x = sit(T, (q, c, u) => { H(q, c, u); if (q.race.st[0]!.lap < 5 && c.loc.s > 200 && c.loc.s < 420) u.steer = -0.25; }, 700); expect(x.grade).toBe(0); expect(said(x)).toContain("off"); expect(["off", "slow"]).toContain(x.why); expect(x.laps.length).toBeLessThan(2); });
  it.each(of("traffic").map((t) => t.id))("%s: a good driver starts last and gets past enough of them", (id) => { let best = 0; for (const k of [-0.1, 0.35]) { const x = sit(testOf(id)!, able(0, k)); if (x.grade) { expect(x.race.st[0]!.startPos).toBe(10); expect(x.value).toBeGreaterThanOrEqual(3); expect(x.contacts).toBeLessThan(2); } best = Math.max(best, x.grade); } expect(best).toBeGreaterThan(0); });
  it("traffic: the second contact of your own making ends it, and one costs the better marks", () => {
    const T = testOf("stock/traffic")!, H = able(0, 0.5), two = sit(T, (x, c, u) => { H(x, c, u); const st = x.race.st[0]!; if (x.race.tick === 4000 || x.race.tick === 5000) st.faults++; }); expect([two.grade, two.why, two.contacts]).toEqual([0, "hit", 2]); expect(said(two)).toEqual(["hit", "hit", "over"]);
    const one = sit(T, (() => { const G = able(0, 0.5); return (x, c, u) => { G(x, c, u); if (x.race.tick === 4000) x.race.st[0]!.faults++; }; })()); expect(one.contacts).toBeGreaterThan(0); expect(one.grade).toBeLessThan(2);
  });
  it("whoever leaves has not passed, and the same drive gets the same mark twice", () => { const T = testOf("volt/control")!, a = sit(T, able(15)), b = sit(T, able(15)); expect(a.value).toBe(b.value); const x = sit(T, able(15), 6); x.leave(); expect([x.over, x.grade, x.why]).toEqual([true, 0, "gone"]); x.step(); expect(x.grade).toBe(0); });
  it("cars wait until everybody has arrived", () => { const T = testOf("gt/pace")!, t = getTrack(T.track), q = raceOf(T, { id: "me", name: "", num: 1 }, 3), r = new Race(t, q.cfg, q.entrants, getLine(t, "gt", false, "practice")), x = new Examiner(T, r); r.ctl[0]!.throttle = 1; const s = r.cars[0]!.loc.s; for (let i = 0; i < 2.9 / DT; i++) { r.step(); x.step(); } expect(Math.abs(r.cars[0]!.loc.s - s)).toBeLessThan(0.1); expect(x.begun).toBe(false); for (let i = 0; i < 2 / DT; i++) { r.step(); x.step(); } expect(r.cars[0]!.vx).toBeGreaterThan(8); expect(x.begun).toBe(true); });
});

describe("the licence", () => {
  const with_ = (classes: number, clean: number, grade = 1): Licence => ({ ...newLicence(), clean, tests: Object.fromEntries(CLASSES.slice(0, classes).flatMap(testsFor).map((t) => [t.id, grade])) }), D: Drive = { metres: 20000, warnings: 0, penalties: 0, dq: false, ramming: false, quit: false, out: false, ranked: false };
  it("goes from nothing to S, and no letter comes by itself", () => {
    expect(letterOf(newLicence())).toBe(0); expect(letterOf(with_(0, 999))).toBe(0); STEPS.forEach((s, k) => { if (!k) return; const at = with_(s.classes, s.clean, s.merit ? 2 : 1); expect(LETTERS[letterOf(at)]).toBe(LETTERS[k]); expect(letterOf(with_(s.classes - 1, s.clean, 2))).toBeLessThan(k); if (s.clean) expect(letterOf(with_(s.classes, s.clean - 1, 2))).toBeLessThan(k); }); expect(letterOf(with_(6, 99, 1))).toBe(4); expect(letterOf(with_(6, 99, 2))).toBe(5);
    expect(wanted(with_(1, 2))).toEqual({ letter: 2, classes: 0, clean: 3, merits: 0 }); expect(wanted(with_(6, 40, 1))).toEqual({ letter: 5, classes: 0, clean: 0, merits: 18 }); expect(wanted(with_(6, 40, 3))).toBeNull();
  });
  it("covers a class only when all three tests are passed, and carries a rank as high as its letter", () => { const l = with_(1, 0); expect(covers(l, "stock")).toBe(true); delete l.tests["stock/pace"]; expect(covers(l, "stock")).toBe(false); expect(covers(with_(4, 0), "formula-oval")).toBe(true); expect([0, 1, 5].map((k) => TIERS[topTier(k)])).toEqual(["Street", "Club", "Apex"]); });
  it("counts clean races, and writes down who hits people", () => {
    const l = with_(1, 4), a = afterRace(l, D); expect(a).toMatchObject({ clean: true, up: true, change: 0 }); expect(a.licence.clean).toBe(5); expect(l.clean).toBe(4); expect(afterRace({ ...l, pen: 3 }, D).change).toBe(-1);
    for (const o of [{ warnings: 1 }, { penalties: 1 }, { dq: true }, { quit: true }, { out: true }, { metres: 900 }]) expect(isClean({ ...D, ...o })).toBe(false); expect(costOf({ ...D, warnings: 2 })).toBe(2); expect(costOf({ ...D, penalties: 1, warnings: 1 })).toBe(4); expect(costOf({ ...D, warnings: 40 })).toBe(6); expect(costOf({ ...D, ramming: true })).toBe(6); expect(costOf({ ...D, quit: true })).toBe(0); expect(costOf({ ...D, quit: true, ranked: true })).toBe(2);
  });
  it("is gone at twelve points, stays gone through clean races, and comes back with a clean test in traffic", () => {
    const l = { ...with_(1, 9), pen: 7 }, a = afterRace(l, { ...D, dq: true }); expect(a).toMatchObject({ lost: true, up: false }); expect(a.licence).toMatchObject({ pen: MOST, held: true }); const b = afterRace(a.licence, D); expect(b.licence).toEqual(a.licence); expect(afterTest(b.licence, testOf("stock/pace")!, 3).back).toBe(false); expect(afterTest(b.licence, testOf("stock/traffic")!, 0).licence.held).toBe(true);
    const c = afterTest(b.licence, testOf("stock/traffic")!, 1); expect(c).toMatchObject({ back: true, up: false }); expect(c.licence).toMatchObject({ held: false, pen: BACK }); expect(fine({ ...l, pen: 11 }, 1).held).toBe(true); expect(fine(l, 1)).toMatchObject({ pen: 8, held: false });
  });
  it("keeps the best mark, and says which class is new on it", () => { const T = testsFor("stock"); let l = newLicence(); const n = T.map((t) => { const x = afterTest(l, t, 2); l = x.licence; return x; }); expect(n.map((x) => x.cls)).toEqual(["", "", "stock"]); expect(n[2]!.up).toBe(true); const again = afterTest(l, T[0]!, 1); expect(again.licence.tests["stock/control"]).toBe(2); expect(again.cls).toBe(""); expect(afterTest(l, T[0]!, 0).licence).toEqual(l); });
  it("takes from a foreign save only what can be true", () => { expect(cleanLicence({ tests: { "gt/pace": 9, "stock/control": 2, "x/y": 3, __proto__: { "gt/control": 3 }, "cup/pace": "1" }, clean: 7.9, pen: 99, held: true })).toEqual({ tests: { "gt/pace": 3, "stock/control": 2 }, clean: 7, pen: MOST, held: true }); expect(cleanLicence({ held: true, pen: 1 }).held).toBe(false); for (const x of [null, 4, "S", [], { tests: null }]) expect(cleanLicence(x)).toEqual(newLicence()); });
});
