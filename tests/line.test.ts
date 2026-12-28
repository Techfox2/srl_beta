import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Room, type Outcome, type Seat } from "../server/room.ts";
import { Hands } from "../src/client/hands.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Examiner, raceOf, show, testOf } from "../src/sim/licence.ts";
import { START_DELAY, type RaceStart, type ServerMsg } from "../src/sim/net.ts";
import { Predictor } from "../src/sim/predict.ts";
import { Race, type RaceEvent } from "../src/sim/race.ts";
import { driveAi, newAi } from "../src/sim/ai.ts";
import { rollingStart } from "../src/sim/track.ts";
import { FULL_ASSISTS, noControls } from "../src/sim/vehicle.ts";

/** What can go wrong between a phone and the server, in seconds since the race was there. */
interface Trouble { /** Nothing gets through, in neither direction. Afterwards all of it arrives at once, as TCP does it. */ silent?: [number, number][]; /** The phone draws nothing. */ asleep?: [number, number][]; /** Gone for good. */ gone?: number; /** The line breaks, whatever is on its way is lost, and the phone is back later on a new one. */ broken?: [number, number][]; pace?: number; rate?: number; /** Nobody steers. */ blind?: boolean; /** The menu is open. */ paused?: [number, number][] }
/** A licence test on the real server room and the real prediction, in made-up time. The driver is the league's own. */
function sit(id: string, o: Trouble = {}, most = 120) {
  const T = testOf(id)!, me = { id: "u1", name: "Robin", num: 27 }, paint = { a: "#101219", b: "#75e8f1", c: "#d35faa", pattern: 2, helmet: "#fcf551", helmet2: "#d35faa" }, down: { at: number; m: ServerMsg | Uint8Array }[] = [], up: { at: number; b: Uint8Array }[] = [], ONE_WAY = 0.06; let t = 0, start: RaceStart | null = null, end: Outcome | null = null;
  const dead = (): boolean => !!o.broken?.some(([a, b]) => t >= a && t < b), breaks = (o.broken ?? []).flatMap(([a, b]) => [{ at: a, up: false }, { at: b, up: true }]); let told = 0;
  const free = (at: number): number => { for (const [a, b] of o.silent ?? []) if (at >= a && at < b) return b; return at; };
  const seat: Seat = { ...me, paint, assists: { ...FULL_ASSISTS, auto: true }, send: (m) => { if (!dead()) down.push({ at: free(t + ONE_WAY), m }); }, alive: () => true };
  const room = new Room({ kind: "exam", exam: id, track: T.track, car: T.car, laps: T.laps, wet: T.wet, damage: 0, contact: true, stops: 0, safetyCar: false, seats: [seat], bots: [], watchers: [], round: 1, rounds: 1, done: (x) => { end = x; } });
  start = down.shift()!.m as RaceStart; const R = raceOf(T, me, START_DELAY), track = getTrack(T.track), race = new Race(track, { ...R.cfg, steward: false }, R.entrants, getLine(track, T.car, T.wet, R.cfg.mode)); Object.assign(race.assists[0]!, start.racers[0]!.assists); const P = new Predictor(race, 0, start.waits), x = new Examiner(T, race), u = noControls(), hands = new Hands(); P.pace = o.pace ?? 1; room.ready("u1");
  const events: RaceEvent[] = [], step = 1 / (o.rate ?? 60); const menu = (o.paused ?? []).flatMap(([a, b]) => [{ at: a, on: true }, { at: b, on: false }]), said: { at: number; on: boolean }[] = []; let open = false, rest = 0, still = 0, jump = 0, was = { x: race.cars[0]!.p.x, z: race.cars[0]!.p.z, t: 0 }, next = 0, last = 0, stood = 0, longest = 0;
  for (; t < most && !end; t += 1 / 240) {
    while (breaks.length && breaks[0]!.at <= t) if (breaks.shift()!.up) room.resume(seat); else { up.length = down.length = 0; room.drop("u1"); }
    while (menu.length && menu[0]!.at <= t) { open = menu.shift()!.on; if (open) P.pause(t); else P.resume(t); if (!dead()) said.push({ at: free(t + ONE_WAY), on: open }); }
    while (up.length && up[0]!.at <= t && !(said.length && said[0]!.at < up[0]!.at)) room.input("u1", up.shift()!.b); while (said.length && said[0]!.at <= t) room.pause("u1", said.shift()!.on); if (o.gone !== undefined && t >= o.gone) { room.drop("u1", true); o.gone = undefined; } room.tick((t + 1) * 1000);
    while (down.length && down[0]!.at <= t) { const m = down.shift()!.m; if (m instanceof Uint8Array) P.receive(m, t); else if (m.type === "race") P.again(); else if (m.type === "events") { const l = (m.list as RaceEvent[]).slice(told - (m.from ?? told)); told += l.length; events.push(...l); } }
    if (t < next || o.asleep?.some(([a, b]) => t >= a && t < b)) continue; next = t + step; const dt = Math.min(0.1, Math.max(0.0005, t - last)); last = t; if (open) { const c = race.cars[0]!; rest = Math.max(rest, Math.hypot(c.p.x - was.x, c.p.z - was.z)); continue; } if (P.started && o.blind) Object.assign(u, { steer: -0.05, throttle: 1 }); else if (P.started) { show(x, u, 16); if (x.course) u.steer = hands.move(race.cars[0]!, "stick", u.steer, u.throttle, u.brake, 0.8, dt); }
    const tick = race.tick, b = P.frame(t, dt, u); if (b && !dead()) up.push({ at: free(t + ONE_WAY), b }); const c = race.cars[0]!, d = Math.hypot(c.p.x - was.x, c.p.z - was.z); if (P.started && was.t) jump = Math.max(jump, d - Math.max(c.speed, 1) * dt * 1.6); if (P.started && race.tick === tick) { still += dt; stood += dt; longest = Math.max(longest, stood); } else stood = 0; was = { x: c.p.x, z: c.p.z, t };
  }
  const v = room as unknown as { examiner: Examiner }; return { /** Longest time the picture stood, s. */ stood: longest, still, /** Farthest the car was thrown in one picture beyond what it drove itself, m. */ jump, /** How far it moved behind the menu, m. */ rest, grade: v.examiner.grade, why: v.examiner.why, value: v.examiner.value, errors: v.examiner.errors, over: v.examiner.over, end: end as Outcome | null, said: events.flatMap((e) => (e.type === "exam" ? [e.what] : [])), took: t, room, P };
}
describe("a licence test on a bad line", () => {
  const good = sit("stock/control", { pace: 2 }), same = (r: ReturnType<typeof sit>) => ({ grade: r.grade, value: r.value.toFixed(3), errors: r.errors, said: r.said });
  /** The driver looks at the road once for each picture, and after a pause the pictures come a tick sooner or later. That is worth a few hundredths. */ const alike = (r: ReturnType<typeof sit>) => { expect({ ...same(r), value: 0 }).toEqual({ ...same(good), value: 0 }); expect(Math.abs(r.value - good.value)).toBeLessThan(0.1); };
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
  it.each<[string, [number, number][], string]>([["for a minute among the cones", [[9, 69]], "stock/control"], ["for five minutes, and again", [[8, 308], [312, 330]], "stock/control"], ["before the car is there", [[2, 40]], "stock/control"], ["and closed at once", [[9, 9.02]], "stock/control"]])("the menu is open %s: the test stands still, and the mark is the same", (_, paused, id) => {
    const r = sit(id, { paused, pace: 2 }, 600); expect(r.rest).toBe(0); expect(r.jump).toBeLessThan(0.1); alike(r); expect(r.took - paused.reduce((n, [a, b]) => n + b - a, 0)).toBeCloseTo(good.took, 0);
  });
  it("in traffic the others stand still too", () => { const r = sit("stock/traffic", { paused: [[14, 74]], pace: 2 }, 84), f = sit("stock/traffic", { pace: 2 }, 24); expect(r.rest).toBe(0); expect(r.jump).toBeLessThan(0.5); expect(r.over).toBe(false); expect(Math.abs(r.room.race.tick - f.room.race.tick)).toBeLessThan(40); r.room.race.cars.forEach((c, i) => expect(Math.abs(c.loc.s - f.room.race.cars[i]!.loc.s)).toBeLessThan(12)); });
  it("the line may break while the menu is open", () => { const r = sit("stock/control", { paused: [[9, 109]], broken: [[20, 90]], pace: 2 }, 200); expect(r.jump).toBeLessThan(0.1); alike(r); });
  it("but not for ever: after a quarter of an hour the place is needed", () => { const r = sit("stock/control", { paused: [[9, 2000]] }, 1000); expect([r.grade, r.why]).toEqual([0, "gone"]); expect(r.took).toBeGreaterThan(905); expect(r.took).toBeLessThan(915); expect(r.end).not.toBeNull(); });
  it("in traffic the car stands sooner, because the others are only guessed at, but nothing is lost", () => { const r = sit("stock/traffic", { silent: [[14, 17]], pace: 2 }, 24); expect(r.stood).toBeGreaterThan(1); expect(r.stood).toBeLessThan(2.4); expect(r.jump).toBeLessThan(0.5); expect(r.over).toBe(false); });
  it("whoever leaves the road among the cones hears nothing about a lap, because there is none", () => { const r = sit("stock/control", { blind: true }); expect([r.grade, r.why]).toEqual([0, "off"]); expect(r.room.race.st[0]!.offs).toBeGreaterThan(0); expect(r.room.race.events.filter((e) => e.type === "limits")).toEqual([]); });
  it("nobody can wait for ever: too long a silence, and too many of them, and leaving", () => {
    const long = sit("stock/control", { silent: [[9, 45]] }); expect([long.grade, long.why]).toEqual([0, "gone"]); expect(long.took).toBeLessThan(48);
    const naps = sit("stock/control", { asleep: Array.from({ length: 9 }, (_, i): [number, number] => [8 + i * 10.5, 18 + i * 10.5]) }); expect([naps.grade, naps.why]).toEqual([0, "gone"]); expect(naps.took).toBeLessThan(90);
    const gone = sit("stock/control", { gone: 9 }); expect([gone.grade, gone.why]).toEqual([0, "gone"]); expect(gone.took).toBeLessThan(9.2);
  });
});
describe("a race with nobody else in it", () => {
  const paint = { a: "#101219", b: "#75e8f1", c: "#d35faa", pattern: 2, helmet: "#fcf551", helmet2: "#d35faa" }, sitting = (id: string, send: Seat["send"] = () => undefined): Seat => ({ id, name: id, num: 7, paint, assists: { ...FULL_ASSISTS }, send, alive: () => true });
  /** Drives with rivals and opens the menu from `a` to `b`. */
  function lone(a: number, b: number, most: number) {
    const down: { at: number; m: ServerMsg | Uint8Array }[] = [], up: { at: number; f: () => void }[] = [], ai = newAi(3, 0.6, 0.4, 1), bots = Array.from({ length: 5 }, (_, i) => ({ id: `b${i}`, name: `B${i}`, num: 20 + i, look: i, ai: { skill: 0.4, nerve: 0.4, steady: 0.8 } })); let t = 0, last = 0, next = 0, open = false, jump = 0, moved = 0;
    const room = new Room({ kind: "private", track: "proving-oval", car: "stock", laps: 9, wet: false, damage: 1, contact: true, stops: 0, safetyCar: false, seats: [sitting("me", (m) => { down.push({ at: t + 0.05, m }); })], bots, watchers: [], round: 1, rounds: 1, done: () => undefined }), R = down.shift()!.m as RaceStart; expect(R.alone).toBe(true); expect(R.waits).toBeUndefined();
    const track = getTrack(R.track), race = new Race(track, { car: R.car, laps: R.laps, seed: 1, mode: "race", damage: 1, wet: false, rolling: rollingStart(track), steward: false }, R.racers.map((x) => ({ id: x.id, name: x.name, num: x.num, look: 0 })), getLine(track, R.car, false)), P = new Predictor(race, 0); R.racers.forEach((x, i) => Object.assign(race.assists[i]!, x.assists)); room.ready("me"); let was = { x: 0, z: 0 }; const margins: number[] = [];
    for (; t < most; t += 1 / 240) {
      if (!open && t >= a && t < b) { open = true; P.pause(t); up.push({ at: t + 0.05, f: () => room.pause("me", true) }); } if (open && t >= b) { open = false; P.resume(t); up.push({ at: t + 0.05, f: () => room.pause("me", false) }); }
      while (up.length && up[0]!.at <= t) up.shift()!.f(); const tick = room.race.tick; room.tick((t + 1) * 1000); if (open && t > a + 0.1) moved += room.race.tick - tick; while (down.length && down[0]!.at <= t) { const m = down.shift()!.m; if (m instanceof Uint8Array) P.receive(m, t); }
      if (t < next || open) { if (open) last = t; continue; } next = t + 1 / 60; const dt = Math.min(0.1, Math.max(0.0005, t - last)); last = t; const u = P.started ? driveAi(ai, 0, { ...race.view, time: race.time, lapsLeft: 2, racing: race.phase === "run" }, dt) : noControls(), bytes = P.frame(t, dt, u); if (bytes) up.push({ at: t + 0.05, f: () => room.input("me", bytes) }); const c = race.cars[0]!; if (P.started && was.x) jump = Math.max(jump, Math.hypot(c.p.x - was.x, c.p.z - was.z) - Math.max(1, c.speed) * dt * 1.8); was = { x: c.p.x, z: c.p.z }; if (race.phase === "run" && t > b + 1) margins.push(P.margin);
    }
    return { jump, moved, time: room.race.time, margin: Math.min(...margins), room };
  }
  it("stands still behind the menu, and drives on as if nothing had been", () => { const r = lone(12, 132, 142); expect(r.moved).toBe(0); expect(r.time).toBeGreaterThan(21.5); expect(r.time).toBeLessThan(22.5); expect(r.jump).toBeLessThan(0.6); expect(r.margin).toBeGreaterThan(0); expect(r.room.race.ai[0]).toBeNull(); });
  it("goes on by itself when nobody comes back: the calm driver takes over", () => { const { room } = lone(12, 1e9, 12.5); expect(room.resting).toBe(true); let t = 13.5; for (; t < 905; t += 5) room.tick(t * 1000); expect(room.resting).toBe(true); const at = room.race.tick; for (; t < 940; t += 1 / 60) room.tick(t * 1000); expect(room.resting).toBe(false); expect(room.race.tick).toBeGreaterThan(at + 2400); expect(room.race.ai[0]).not.toBeNull(); });
  it("does not stop for one of two, nor for whoever watches, nor for somebody else", () => {
    const make = (seats: Seat[], watchers: Seat[]) => { const room = new Room({ kind: "private", track: "proving-oval", car: "stock", laps: 3, wet: false, damage: 1, contact: true, stops: 0, safetyCar: false, seats, bots: [], watchers, round: 1, rounds: 1, done: () => undefined }); for (const s of seats) room.ready(s.id); room.tick(1000); return room; };
    const two = make([sitting("a"), sitting("b")], []); two.pause("a", true); expect(two.resting).toBe(false); const seen = make([sitting("a")], [sitting("w")]); seen.pause("a", true); expect(seen.resting).toBe(false); const one = make([sitting("a")], []); one.pause("x", true); expect(one.resting).toBe(false); one.pause("a", true); expect(one.resting).toBe(true); one.drop("a", true); expect(one.resting).toBe(false);
  });
});
describe("before the curtain opens", () => {
  // A shader is built when something is drawn with it for the first time. Whatever is put on the road later holds the picture up in front of the player.
  it("the cones are on the road before everything is made ready", () => {
    const read = (f: string) => readFileSync(new URL(`../src/client/${f}`, import.meta.url), "utf8"), open = /export async function openSession.*/.exec(read("session.ts"))![0]; expect(open.indexOf("furnish?.(s)")).toBeGreaterThan(0); expect(open.indexOf("furnish?.(s)")).toBeLessThan(open.indexOf("s.prime()"));
    const race = read("game/online.ts"), made = race.indexOf("new Exam("); expect(made).toBeGreaterThan(race.indexOf("openSession({")); expect(made).toBeLessThan(race.indexOf("const s = session;"));
  });
});
