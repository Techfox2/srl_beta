/** The kart track and its lessons: every one can be passed, and none passes by itself. */
import { describe, expect, it } from "vitest";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { CARS, KART, specOf } from "../src/sim/cars.ts";
import { KART_TRACK } from "../src/sim/kart.ts";
import { loopDiff, rng } from "../src/sim/math.ts";
import { Race } from "../src/sim/race.ts";
import { aids, BOX, facing, GATES, LESSONS, PATIENCE, Pupil, type Task, teach, towards, type Word } from "../src/sim/school.ts";
import { sample, trackProblems } from "../src/sim/track.ts";
import { Hands } from "../src/client/hands.ts";
import { type Assists, type Controls, createVehicle, DT, noControls, place, stepVehicle, type Vehicle } from "../src/sim/vehicle.ts";

const t = getTrack(KART_TRACK), L = getLine(t, "kart"), none: Assists = { abs: 0, tc: 0, stability: 0, auto: true, pit: true };
/** What a person does with stick and pedals. The game's steering help turns it into rack positions, as it does for players. */
type Hand = (c: Vehicle, u: Controls, T: number, p: Pupil) => void;
const aim = (c: Vehicle, d: number, ahead = 7): number => towards(t, c, d, ahead);
const pace = (c: Vehicle, u: Controls, v: number): void => { u.throttle = c.vx < v ? 1 : 0; u.brake = c.vx > v + 1.5 ? 0.6 : 0; };
function drive(id: Task, hand: Hand, limit = 40): { words: Word[]; sec: number; pupil: Pupil } {
  const p = new Pupil(t, L), at = LESSONS.findIndex((x) => x.id === id), c = createVehicle(KART), u = noControls(), words: Word[] = []; let T = 0; const put = (again: boolean) => { p.begin(at, again); place(c, t, p.lesson.s, p.lesson.d, p.lesson.v); c.spec = KART; Object.assign(u, noControls()); T = 0; }; put(false); let sec = 0;
  const H = new Hands(); for (let i = 0; i < limit / DT; i++) { T += DT; sec += DT; hand(c, u, T, p); u.steer = H.move(c, "stick", u.steer, u.throttle, u.brake, p.lesson.raw ? 0 : 0.8, DT); stepVehicle(c, t, u, aids(p.lesson)); const w = p.step(c, DT); if (w) { words.push(w); if (w === "done") break; if (w !== "part") put(true); } }
  return { words, sec, pupil: p };
}
/** Somebody with a keyboard: sees where the kart will be in half a second, presses the key that helps a quarter of a second later, and lets go again to see what happened. Returns how long the lesson took. */
function clumsy(id: Task, seed: number): number {
  const p = new Pupil(t, L), at = LESSONS.findIndex((x) => x.id === id), r = rng(seed), H = new Hands(), u = noControls(), late: [number, number, number][] = [], vmax = id === "steer" ? 8.6 + seed * 0.3 : id === "limits" ? 8 : 14 + seed * 0.3; let c!: Vehicle, T = 0, next = 0, press = 0, until = 0; const put = (again: boolean) => { p.begin(at, again); c = createVehicle(KART); place(c, t, p.lesson.s, p.lesson.d, p.lesson.v); H.rest(); }; put(false);
  for (; T < 90; T += DT) {
    const s = c.loc.s; if (Math.round(T / DT) % 12 === 0) {
      const w = c.vx * 0.5 + 4.5, q = c.q, x = c.p.x + c.v.x * 0.5 - 2 * (q.x * q.z + q.w * q.y) * 4.5, z = c.p.z + c.v.z * 0.5 - (1 - 2 * (q.x * q.x + q.y * q.y)) * 4.5, j = (c.loc.i + Math.round(w / t.ds)) % t.n, there = -(x - t.px[j]!) * t.tz[j]! + (z - t.pz[j]!) * t.tx[j]!, bend = Math.max(...[0, 4, 8, 12].map((k) => Math.abs(sample(t, t.k, s + k)))), cone = id === "steer" ? p.lesson.cones[p.state.indexOf(0)] : undefined;
      const goal = cone ? cone.side * 1.9 : id === "limits" ? [5.5, 7.5, 0][p.stage]! : sample(t, L.d, s + w) * 0.6, e = goal - there + (r() - 0.5) * 0.8, tight = bend > 0.03, cap = id === "stop" ? (s > 78 + seed * 0.6 ? 0 : vmax) : id === "calm" || id === "line" ? ((id === "calm" && s > 112 + seed && s < 215) || (id === "line" && tight) ? 12.5 : vmax) : vmax;
      if (T > next || tight) { next = T + (tight ? 0 : 0.34); press = Math.abs(e) < 0.5 ? 0 : Math.sign(e); until = T + (tight ? 9 : Math.min(0.3, 0.05 + Math.abs(e) * 0.045)); } if (T > until) press = 0; late.push([press, c.vx < cap ? 1 : 0, c.vx > cap + 0.8 ? 1 : 0]);
    }
    let [dir, gas, brake] = late[Math.max(0, late.length - 5)]!; if (id === "under" || id === "go" || id === "slide") { gas = id === "slide" && p.stage ? 0 : 1; brake = 0; } if (id === "under" && s > 134) dir = 1;
    u.steer = H.move(c, "keys", dir, gas, brake, p.lesson.raw ? -1 : 0.8, DT); u.throttle = H.thr; u.brake = H.brk; stepVehicle(c, t, u, aids(p.lesson)); const w = p.step(c, DT); if (w === "done") return T; if (w && w !== "part") put(true);
  }
  return T;
}

describe("the kart", () => {
  it("is not one of the league's cars", () => { expect(Object.keys(CARS)).not.toContain("kart"); expect(specOf("kart")).toBe(KART); });
  it("has a track without faults", () => { expect(trackProblems(KART_TRACK)).toEqual([]); expect(t.length).toBeGreaterThan(700); });
  it("gets round it", () => { const r = new Race(t, { car: "kart", laps: 9, seed: 1, mode: "practice", damage: 0, wet: false, rolling: false, steward: false }, [{ id: "a", name: "", num: 0, look: 0, ai: { skill: 0.7, nerve: 0.5, steady: 1 } }], L); for (let i = 0; i < 130 / DT; i++) r.step(); expect(r.st[0]!.best).toBeLessThan(41); expect(r.st[0]!.best).toBeGreaterThan(34); });
  it("starts by itself with only the gas, and stops within the box's reach", () => { const c = createVehicle(KART), u = noControls(); place(c, t, 2, 0, 0); u.throttle = 1; while (c.loc.s < 78) stepVehicle(c, t, u, none); expect(c.vx * 3.6).toBeGreaterThan(55); u.throttle = 0; u.brake = 1; let i = 0; while (c.vx > 0.3 && i++ < 2400) stepVehicle(c, t, u, none); expect(c.loc.s).toBeLessThan(BOX[1]); expect(facing(c)).toBeLessThan(25); });
  it("puts a car somewhere else without counting a lap", () => { const r = new Race(t, { car: "kart", laps: 9, seed: 1, mode: "practice", damage: 0, wet: false, rolling: false, steward: false }, [{ id: "a", name: "", num: 0, look: 0, ai: { skill: 0.7, nerve: 0.5, steady: 1 } }], L); for (let i = 0; i < 60 / DT; i++) r.step(); r.put(0, 636, 0, 10); expect(r.st[0]!.lap).toBe(0); const n = r.events.length; for (let i = 0; i < 20 / DT; i++) r.step(); expect(r.st[0]!.lap).toBe(1); expect(r.events.slice(n).filter((e) => e.type === "lap")).toHaveLength(0); });
});

describe("the lessons", () => {
  const taught: Hand = (c, u, _t, p) => teach(p, c, u);
  for (const { id } of LESSONS) if (id !== "laps") it(`${id}: the teacher shows it without a mistake`, () => { const r = drive(id, taught); expect(r.words.at(-1), r.words.join()).toBe("done"); expect(r.words.filter((w) => w !== "part").length, r.words.join()).toBe(1); expect(r.sec).toBeLessThan(35); });
  it("a late and clumsy keyboard gets through every one of them", () => { for (const { id } of LESSONS) if (id !== "laps") for (const seed of [1, 2, 3]) { const sec = clumsy(id, seed); expect(sec, `${id}, person ${seed}`).toBeLessThan(75); } });
  for (const L2 of LESSONS) if (L2.id !== "laps") it(`${L2.id}: sitting still teaches nothing`, () => { expect(drive(L2.id, () => {}, 20).words.find((w) => w !== "part")).not.toBe("done"); });
  it("sees through the wrong way of doing it", () => {
    expect(drive("stop", (_c, u) => { u.throttle = 1; }, 14).words[0]).toBe("far");
    expect(drive("steer", (c, u) => { u.steer = aim(c, 0); pace(c, u, 9); }, 20).words[0]).toBe("cone");
    expect(drive("under", (c, u) => { u.steer = aim(c, sample(t, L.d, c.loc.s + 7)); pace(c, u, 9); }, 30).words[0]).toBe("tidy");
    expect(drive("calm", (c, u) => { u.throttle = 1; u.steer = c.loc.s > 134 ? 1 : aim(c, -2.4); }, 20).words[0]).toBe("wide");
    expect(drive("slide", (c, u) => { u.steer = aim(c, 0); pace(c, u, 5); }, 30).words[0]).toBe("dry");
    expect(drive("line", (c, u) => { u.steer = aim(c, -3.9); pace(c, u, 9); }, 40).words[0]).toBe("missed");
  });
  it("is patient, but not for ever", () => { const r = drive("stop", (_c, u) => { u.throttle = 1; }, 60); expect(r.words).toHaveLength(PATIENCE); expect(r.words.at(-1)).toBe("done"); });
  it("hangs the last cones on the fastest line", () => { const p = new Pupil(t, L); expect(p.gate(1)).toBeGreaterThan(2.5); expect(p.gate(0)).toBeLessThan(0.5); expect(p.gate(2)).toBeLessThan(-1.5); expect(Math.abs(loopDiff(GATES[0], GATES[2], t.length))).toBeGreaterThan(60); });
});
