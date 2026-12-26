import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Room, type Outcome, type Seat } from "../server/room.ts";
import { Hands } from "../src/client/hands.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Examiner, raceOf, show, testOf } from "../src/sim/licence.ts";
import { START_DELAY, type RaceStart, type ServerMsg } from "../src/sim/net.ts";
import { Predictor } from "../src/sim/predict.ts";
import { Race, type RaceEvent } from "../src/sim/race.ts";
import { FULL_ASSISTS, noControls } from "../src/sim/vehicle.ts";

/** What can go wrong between a phone and the server, in seconds since the race was there. */
interface Trouble { /** Nothing gets through, in neither direction. Afterwards all of it arrives at once, as TCP does it. */ silent?: [number, number][]; /** The phone draws nothing. */ asleep?: [number, number][]; /** Gone for good. */ gone?: number; /** The line breaks, whatever is on its way is lost, and the phone is back later on a new one. */ broken?: [number, number][]; pace?: number; rate?: number; /** Nobody steers. */ blind?: boolean }
/** A licence test on the real server room and the real prediction, in made-up time. The driver is the league's own. */
function sit(id: string, o: Trouble = {}, most = 120) {
  const T = testOf(id)!, me = { id: "u1", name: "Robin", num: 27 }, paint = { a: "#101219", b: "#75e8f1", c: "#d35faa", pattern: 2, helmet: "#fcf551", helmet2: "#d35faa" }, down: { at: number; m: ServerMsg | Uint8Array }[] = [], up: { at: number; b: Uint8Array }[] = [], ONE_WAY = 0.06; let t = 0, start: RaceStart | null = null, end: Outcome | null = null;
  const dead = (): boolean => !!o.broken?.some(([a, b]) => t >= a && t < b), breaks = (o.broken ?? []).flatMap(([a, b]) => [{ at: a, up: false }, { at: b, up: true }]); let told = 0;
  const free = (at: number): number => { for (const [a, b] of o.silent ?? []) if (at >= a && at < b) return b; return at; };
  const seat: Seat = { ...me, paint, assists: { ...FULL_ASSISTS, auto: true }, send: (m) => { if (!dead()) down.push({ at: free(t + ONE_WAY), m }); }, alive: () => true };
  const room = new Room({ kind: "exam", exam: id, track: T.track, car: T.car, laps: T.laps, wet: T.wet, damage: 0, contact: true, stops: 0, safetyCar: false, seats: [seat], bots: [], watchers: [], round: 1, rounds: 1, done: (x) => { end = x; } });
  start = down.shift()!.m as RaceStart; const R = raceOf(T, me, START_DELAY), track = getTrack(T.track), race = new Race(track, { ...R.cfg, steward: false }, R.entrants, getLine(track, T.car, T.wet, R.cfg.mode)); Object.assign(race.assists[0]!, start.racers[0]!.assists); const P = new Predictor(race, 0, start.waits), x = new Examiner(T, race), u = noControls(), hands = new Hands(); P.pace = o.pace ?? 1; room.ready("u1");
  const events: RaceEvent[] = [], step = 1 / (o.rate ?? 60); let still = 0, jump = 0, was = { x: race.cars[0]!.p.x, z: race.cars[0]!.p.z, t: 0 }, next = 0, last = 0, stood = 0, longest = 0;
  for (; t < most && !end; t += 1 / 240) {
    while (breaks.length && breaks[0]!.at <= t) if (breaks.shift()!.up) room.resume(seat); else { up.length = down.length = 0; room.drop("u1"); }
    while (up.length && up[0]!.at <= t) room.input("u1", up.shift()!.b); if (o.gone !== undefined && t >= o.gone) { room.drop("u1", true); o.gone = undefined; } room.tick((t + 1) * 1000);
    while (down.length && down[0]!.at <= t) { const m = down.shift()!.m; if (m instanceof Uint8Array) P.receive(m, t); else if (m.type === "race") P.again(); else if (m.type === "events") { const l = (m.list as RaceEvent[]).slice(told - (m.from ?? told)); told += l.length; events.push(...l); } }
    if (t < next || o.asleep?.some(([a, b]) => t >= a && t < b)) continue; next = t + step; const dt = Math.min(0.1, Math.max(0.0005, t - last)); last = t; if (P.started && o.blind) Object.assign(u, { steer: -0.05, throttle: 1 }); else if (P.started) { show(x, u, 16); if (x.course) u.steer = hands.move(race.cars[0]!, "stick", u.steer, u.throttle, u.brake, 0.8, dt); }
    const tick = race.tick, b = P.frame(t, dt, u); if (b && !dead()) up.push({ at: free(t + ONE_WAY), b }); const c = race.cars[0]!, d = Math.hypot(c.p.x - was.x, c.p.z - was.z); if (P.started && was.t) jump = Math.max(jump, d - Math.max(c.speed, 1) * dt * 1.6); if (P.started && race.tick === tick) { still += dt; stood += dt; longest = Math.max(longest, stood); } else stood = 0; was = { x: c.p.x, z: c.p.z, t };
  }
  const v = room as unknown as { examiner: Examiner }; return { /** Longest time the picture stood, s. */ stood: longest, still, /** Farthest the car was thrown in one picture beyond what it drove itself, m. */ jump, grade: v.examiner.grade, why: v.examiner.why, value: v.examiner.value, errors: v.examiner.errors, over: v.examiner.over, end: end as Outcome | null, said: events.flatMap((e) => (e.type === "exam" ? [e.what] : [])), took: t, room, P };
}
describe("a licence test on a bad line", () => {
  const good = sit("stock/control", { pace: 2 }), same = (r: ReturnType<typeof sit>) => ({ grade: r.grade, value: r.value.toFixed(3), errors: r.errors, said: r.said });
  it("is a clean drive when the line is good", () => { expect(good.grade).toBe(3); expect(good.said).toEqual(["go", "over"]); expect(good.stood).toBe(0); expect(good.jump).toBeLessThan(0.1); });
  it.each<[string, [number, number][]]>([["half a second, twice", [[6.5, 7], [10, 10.5]]], ["three seconds among the cones", [[9, 12]]], ["before the car is there", [[1, 4]]]])("silent for %s: the car drives on, nothing jumps, and the mark is the same", (_, silent) => {
    const r = sit("stock/control", { silent, pace: 2 }); expect(r.stood).toBe(0); expect(r.jump).toBeLessThan(0.1); expect(same(r)).toEqual(same(good));
  });
  it("silent for eight seconds: the car stands and says why, and then drives on from the same place", () => { const r = sit("stock/control", { silent: [[9, 17]], pace: 2 }); expect(r.stood).toBeGreaterThan(2); expect(r.stood).toBeLessThan(4); expect(r.jump).toBeLessThan(0.1); expect([r.grade, r.errors]).toEqual([3, 0]); expect(r.value).toBeCloseTo(good.value, 1); });
  it.each<[string, [number, number][]]>([["for a second", [[9, 10]]], ["for four seconds", [[9, 13]]], ["twice", [[8, 9.5], [11, 14]]], ["on the last metres, when the mark is given", [[25.2, 27]]], ["before the car is there", [[1, 3]]]])("the line breaks %s: the place is kept, and the mark is the same", (_, broken) => {
    const r = sit("stock/control", { broken, pace: 2 }); expect(r.stood).toBe(0); expect(r.jump).toBeLessThan(0.1); expect(same(r)).toEqual(same(good));
  });
  it("the line is gone for twenty seconds: the car waits where it is, and drives on", () => { const r = sit("stock/control", { broken: [[9, 29]], pace: 2 }); expect(r.stood).toBeGreaterThan(14); expect(r.jump).toBeLessThan(0.1); expect([r.grade, r.errors]).toEqual([3, 0]); expect(r.value).toBeCloseTo(good.value, 1); expect(r.said).toEqual(good.said); });
  it("in traffic too", () => { const r = sit("stock/traffic", { broken: [[14, 17]], pace: 2 }, 24); expect(r.jump).toBeLessThan(0.5); expect(r.over).toBe(false); expect(r.P.stuck).toBe(false); });
  it("nobody comes back: the test is over after half a minute, on the road and before it began", () => { for (const at of [9, 0.001]) { const r = sit("stock/control", { broken: [[at, 200]] }); expect([r.grade, r.why]).toEqual([0, "gone"]); expect(r.took).toBeGreaterThan(at + 29); expect(r.took).toBeLessThan(at + 33); expect(r.end).not.toBeNull(); } });
  it("a phone that draws nothing for two seconds finds the test where it left it", () => { const r = sit("stock/control", { asleep: [[2, 3], [9, 11]], pace: 2 }); expect(r.jump).toBeLessThan(0.1); expect(r.errors).toBe(0); expect(r.grade).toBe(3); expect(r.value).toBeCloseTo(good.value, 0); });
  it("in traffic the car stands sooner, because the others are only guessed at, but nothing is lost", () => { const r = sit("stock/traffic", { silent: [[14, 17]], pace: 2 }, 24); expect(r.stood).toBeGreaterThan(1); expect(r.stood).toBeLessThan(2.4); expect(r.jump).toBeLessThan(0.5); expect(r.over).toBe(false); });
  it("whoever leaves the road among the cones hears nothing about a lap, because there is none", () => { const r = sit("stock/control", { blind: true }); expect([r.grade, r.why]).toEqual([0, "off"]); expect(r.room.race.st[0]!.offs).toBeGreaterThan(0); expect(r.room.race.events.filter((e) => e.type === "limits")).toEqual([]); });
  it("nobody can wait for ever: too long a silence, and too many of them, and leaving", () => {
    const long = sit("stock/control", { silent: [[9, 45]] }); expect([long.grade, long.why]).toEqual([0, "gone"]); expect(long.took).toBeLessThan(48);
    const naps = sit("stock/control", { asleep: Array.from({ length: 9 }, (_, i): [number, number] => [8 + i * 10.5, 18 + i * 10.5]) }); expect([naps.grade, naps.why]).toEqual([0, "gone"]); expect(naps.took).toBeLessThan(90);
    const gone = sit("stock/control", { gone: 9 }); expect([gone.grade, gone.why]).toEqual([0, "gone"]); expect(gone.took).toBeLessThan(9.2);
  });
});
describe("before the curtain opens", () => {
  // A shader is built when something is drawn with it for the first time. Whatever is put on the road later holds the picture up in front of the player.
  it("the cones are on the road before everything is made ready", () => {
    const read = (f: string) => readFileSync(new URL(`../src/client/${f}`, import.meta.url), "utf8"), open = /export async function openSession.*/.exec(read("session.ts"))![0]; expect(open.indexOf("furnish?.(s)")).toBeGreaterThan(0); expect(open.indexOf("furnish?.(s)")).toBeLessThan(open.indexOf("s.prime()"));
    const race = read("game/online.ts"), made = race.indexOf("new Exam("); expect(made).toBeGreaterThan(race.indexOf("openSession({")); expect(made).toBeLessThan(race.indexOf("const s = session;"));
  });
});
