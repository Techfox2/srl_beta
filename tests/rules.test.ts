/** Two rules that must never pay: being put back on the road, and cutting a corner. */
import { describe, expect, it } from "vitest";
import { Room, type Seat } from "../server/room.ts";
import { driveAi, newAi } from "../src/sim/ai.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { sample } from "../src/sim/track.ts";
import { len2, loopDiff } from "../src/sim/math.ts";
import { BACK, CUT, cutCost, Race, type Entrant, type RaceConfig, type RaceEvent } from "../src/sim/race.ts";
import { DT, noControls, place, type Vehicle } from "../src/sim/vehicle.ts";

const E = (n: number): Entrant[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, num: i + 1, look: i }));
const make = (track: string, n = 1, o: Partial<RaceConfig> = {}): Race => { const t = getTrack(track), car = o.car ?? "gt"; return new Race(t, { car, laps: 5, seed: 5, mode: "race", damage: 1, wet: false, rolling: false, steward: true, ...o }, E(n), getLine(t, car)); };
const go = (r: Race): Race => { r.start(); while (r.phase !== "run") r.step(); return r; };
const run = (r: Race, sec: number, each?: () => void): void => { for (let i = 0; i < sec / DT; i++) { each?.(); r.step(); } };
/** Hands of the league at a person's wheel. */
const hands = (r: Race, i = 0): (() => void) => { const ai = newAi(5, 1, 0.5, 1); return () => { if (r.tick % 4 === 0) r.ctl[i] = { ...driveAi(ai, i, r.view, DT * 4) }; }; };
const turn = (c: Vehicle): void => { const { x, y, z, w } = c.q; c.q = { x: -z, y: w, z: x, w: -y }; };
const limits = (r: Race): string[] => r.events.flatMap((e) => (e.type === "limits" ? [e.what] : []));
const fines = (r: Race): Extract<RaceEvent, { type: "penalty" }>[] => r.events.filter((e): e is Extract<RaceEvent, { type: "penalty" }> => e.type === "penalty");

describe("back on track", () => {
  it("does nothing on the grid, at the green light or on the road", () => {
    const r = make("monza"), h = hands(r); r.start(); while (r.phase !== "run") { expect(r.callRescue(0)).toBe(false); r.step(); }
    const free = go(make("monza")), f = hands(free); for (let i = 0; i < 12 / DT; i++) { h(); f(); if (i % 24 === 0) expect(r.callRescue(0), `asked after ${(i * DT).toFixed(1)} s`).toBe(false); r.step(); free.step(); } expect(r.st[0]!.prog).toBeCloseTo(free.st[0]!.prog, 3); expect(r.ghost[0]).toBe(false);
  });
  it("is there for cars that are stuck, off the road, facing the wrong way or wrecked", () => {
    const r = go(make("monza")), c = r.cars[0]!, t = r.track;
    r.put(0, 300, 0, 0); run(r, BACK.after - 0.2); expect(r.stranded(0)).toBe(null); run(r, 0.4); expect(r.stranded(0)).toBe("stuck");
    r.put(0, 300, 0, 30); expect(r.stranded(0)).toBe(null); turn(c); r.step(); expect(r.stranded(0)).toBe("wrong");
    r.put(0, 300, 0, 30); place(c, t, 300, t.hw[c.loc.i]! + 6, 30); r.step(); expect(r.stranded(0)).toBe("off");
    r.put(0, 300, 0, 30); r.step(); c.dmg.susp[1] = 1; expect(r.stranded(0)).toBe("wreck"); c.dmg.susp[1] = 0; c.roof = true; expect(r.stranded(0)).toBe("wreck");
  });
  it("puts the car back where it left the road, standing, and not twice", () => {
    const r = go(make("monza")), h = hands(r), c = r.cars[0]!, t = r.track; r.put(0, 900, 0, 50); run(r, 0.5, h); const left = r.st[0]!.prog, s = c.loc.s;
    // Two hundred metres further on, somewhere in the grass.
    place(c, t, s + 200, t.hw[0]! + 8, 40); r.step(); expect(r.st[0]!.prog).toBeGreaterThan(left + 190); expect(r.callRescue(0)).toBe(true); expect(c.speed).toBe(0); r.step(); expect(r.st[0]!.prog).toBeLessThan(left + 2); expect(r.outside(0)).toBe(false);
    const wait = r.held(0); expect(wait).toBeCloseTo(1, 1); /* It still had 144 km/h, so it is a little before that place. */ expect(r.st[0]!.prog).toBeLessThan(left - 12); expect(r.st[0]!.prog).toBeGreaterThan(left - 25); expect(r.callRescue(0)).toBe(false); const at = r.st[0]!.prog; run(r, wait - 0.05, h); expect(Math.abs(r.st[0]!.prog - at)).toBeLessThan(0.5); run(r, 3, h); expect(r.st[0]!.prog).toBeGreaterThan(at + 10);
  });
  it("costs more than driving on, whenever and wherever it is asked for", () => {
    for (const [d, ask] of [[0, "wrong"], [9, "off"], [-9, "off"]] as const) {
      const on = go(make("monza")), a = hands(on); on.put(0, 400, 0, 45); run(on, 14, a); const r = go(make("monza")), h = hands(r), c = r.cars[0]!; r.put(0, 400, 0, 45); r.step(); if (d) place(c, r.track, 400, d + r.track.hw[c.loc.i]! * Math.sign(d) * 0.4, 45); else turn(c); r.step(); expect(r.stranded(0)).toBe(ask); r.callRescue(0); run(r, 14, h); expect(on.st[0]!.prog - r.st[0]!.prog).toBeGreaterThan(150);
    }
  });
  it("never leads through a car in front, but lets the ones from behind pass", () => {
    const r = go(make("monza", 2)), h = hands(r), c = r.cars[0]!, o = r.cars[1]!, L = r.track.length; r.put(0, 400, 0, 0); r.put(1, 440, 0, 0); turn(c); r.step(); r.callRescue(0); const d = c.loc.d; place(o, r.track, 425, d, 0); let best = Infinity, hit = 0;
    run(r, BACK.stand + BACK.air + 4, () => { h(); r.ctl[1] = { ...noControls(), brake: 1, hand: 1 }; r.ctl[0]!.steer = 0; r.ctl[0]!.brake = 0; if (!r.held(0)) r.ctl[0]!.throttle = 0.6; hit += c.impacts.length; best = Math.min(best, loopDiff(o.loc.s, c.loc.s, L)); }); expect(hit).toBeGreaterThan(0); expect(best).toBeGreaterThan((c.spec.hz + o.spec.hz) * 0.7);
    const q = go(make("monza", 2)), x = q.cars[0]!, y = q.cars[1]!; q.put(0, 400, 0, 0); q.put(1, 300, 0, 0); turn(x); q.step(); q.callRescue(0); let touched = 0; place(y, q.track, 340, x.loc.d, 40); run(q, 3, () => { q.ctl[1] = { ...noControls(), throttle: 0.5 }; touched += x.impacts.length + y.impacts.length; }); expect(touched).toBe(0); expect(loopDiff(y.loc.s, x.loc.s, L)).toBeGreaterThan(10);
  });
  it("is the server's to decide", () => {
    const seat = (id: string): Seat => ({ id, name: id, num: 1, paint: { a: "#101219", b: "#75e8f1", c: "#d35faa", pattern: 0, helmet: "#fcf551", helmet2: "#d35faa" }, assists: { abs: 1, tc: 1, stability: 1, auto: true, pit: false }, send: () => undefined, alive: () => true });
    const room = new Room({ kind: "ranked", track: "monza", car: "gt", laps: 3, wet: false, damage: 1, contact: true, stops: 0, safetyCar: false, seats: [seat("a"), seat("b")], bots: [], watchers: [], round: 1, rounds: 1, done: () => undefined }), r = go(room.race), h = hands(r, 0), g = hands(r, 1);
    /* What the room does before every step. */ const wishes = (room as unknown as { wishes: () => void }).wishes.bind(room); run(r, 5, () => { h(); g(); room.rescue("a"); room.rescue("nobody"); wishes(); }); expect(r.st[0]!.ghostUntil).toBe(0); expect(r.st[0]!.prog).toBeGreaterThan(20); run(r, 0.7, () => { h(); g(); wishes(); });
    // The driver sees the car turn round a moment before the server does.
    room.rescue("a"); wishes(); expect(r.held(0)).toBe(0); run(r, 0.2, () => { h(); g(); wishes(); }); turn(r.cars[0]!); r.step(); wishes(); expect(r.held(0)).toBeGreaterThan(0.9); expect(r.cars[0]!.speed).toBe(0);
    // But an old wish is forgotten.
    run(r, 9, () => { h(); g(); wishes(); }); room.rescue("a"); run(r, 0.7, () => { h(); g(); wishes(); }); turn(r.cars[0]!); r.step(); wishes(); expect(r.held(0)).toBe(0);
  });
  it("takes the same second outside a race", () => { const r = make("monza", 1, { mode: "practice" }), c = r.cars[0]!; run(r, 1); turn(c); r.step(); expect(r.callRescue(0)).toBe(true); expect(r.held(0)).toBeCloseTo(BACK.stand, 5); expect(r.st[0]!.valid).toBe(false); });
  it.each([["fernhallow-park", "cup", 750], ["fernhallow-park", "gt", 750], ["monza", "gt", 630], ["copperbeck-ridge", "stock", 2900]])("is no way round a slow bend: %s in the %s", (track, car, bend) => {
    /* From 400 m before the bend to 500 m after it. `flat`: metres before it at which the driver stops braking, 0 for somebody who drives properly. */
    const time = (flat: number): number => { const r = go(make(track, 1, { car })), t = r.track, h = hands(r), s = bend - 400; r.put(0, s, sample(t, r.line.d, s), sample(t, r.line.v, s)); const from = r.st[0]!.prog; let n = 0, back = false; for (; n < 40 / DT && r.st[0]!.prog < from + 900; n++) { h(); if (flat && !back) { if (r.st[0]!.prog > from + 400 - flat) Object.assign(r.ctl[0]!, { brake: 0, throttle: 1 }); back = r.callRescue(0); } r.step(); } expect(back || !flat).toBe(true); return n * DT; };
    const own = time(0); for (const flat of [240, 180, 120, 60]) expect(time(flat) - own, `flat out from ${flat} m`).toBeGreaterThan(1);
  }, 30000);
});

/** Drives up to the second chicane of Monza and then straight across it: `v` m/s, towards `d` metres beside the middle of its far end. 0 stays on the road. */
function chicane(car: string, v = 0, d = 0, shift = 0, o: Partial<RaceConfig> = {}, late?: (r: Race) => void): { time: number; r: Race } {
  const r = make("monza", 1, { car, ...o }), t = r.track, a = 1780 + shift, b = 1920, h = hands(r), c = r.cars[0]!; if (r.cfg.mode === "race") go(r); r.put(0, 1280, 0, 55); let from = 0, time = 0;
  for (let n = 0; n < 40 / DT; n++) {
    h(); const s = c.loc.s, u = r.ctl[0]!; if (v && s > a - 160 && s < b && r.tick % 4 === 0) { const j = Math.floor(b / t.ds) % t.n, x = t.px[j]! - t.tz[j]! * d - c.p.x, z = t.pz[j]! + t.tx[j]! * d - c.p.z, top = s > a ? v : Math.sqrt(v * v + 28 * (a - s)); if (s > a) u.steer = Math.max(-0.2, Math.min(0.2, Math.atan2(c.v.x * z - c.v.z * x, c.v.x * x + c.v.z * z) * 1.2)); u.throttle = c.vx < top ? 1 : 0; u.brake = c.vx > top + 1 ? 0.8 : 0; }
    late?.(r); r.step(); if (!from && s > 1580) from = r.time; if (!time && s > 2300) time = r.time - from; if (time && r.time - from > time + CUT.time + 1) break;
  }
  return { time, r };
}
describe("corner cuts", () => {
  it.each(["gt", "formula", "cup", "stock"])("the second chicane of Monza never pays in the %s", (car) => {
    const road = chicane(car); expect(fines(road.r)).toEqual([]); let quickest = Infinity, paid = 0;
    for (const v of [42, 45, 48, 52]) for (const d of [0, 4]) for (const shift of [-15, 0, 15]) { const x = chicane(car, v, d, shift); if (!x.time) continue; const won = road.time - x.time, cost = x.r.st[0]!.penalty; quickest = Math.min(quickest, x.time); if (won > 0.05 && cost) paid++; expect(won - cost, `${v} m/s, ${d}, ${shift}: won ${won.toFixed(2)} s, paid ${cost}`).toBeLessThan(CUT.pay); }
    // Otherwise this test would prove nothing: before the penalty the cut really is quicker.
    expect(road.time - quickest).toBeGreaterThan(0.8); expect(paid).toBeGreaterThan(2);
  }, 60000);
  it("the penalty is always more than the gain", () => { for (const g of [0.3, 0.31, 0.99, 1, 1.2, 5.01]) expect(cutCost(g)).toBeGreaterThanOrEqual(g + 1 - 1e-9); });
  it("whoever gives the time back pays nothing, and is told so", () => { const x = chicane("gt", 48, 4, 0, {}, (r) => { const c = r.st[0]!.cut; if (c?.on) { r.ctl[0]!.throttle = 0; r.ctl[0]!.brake = r.cars[0]!.vx > 22 ? 0.5 : 0; } }); expect(limits(x.r)).toEqual(["gain", "even"]); expect(x.r.st[0]!.penalty).toBe(0); });
  it("touching the kerb again and again doesn't make a cut go away", () => {
    let back = 0, was = 0; const x = chicane("gt", 48, 4, 0, {}, (r) => { const st = r.st[0]!, c = r.cars[0]!; if (st.cut?.on) back ||= r.time; if (back && r.time - back < 14 && r.time - was > 2) { was = r.time; const v = c.speed * 0.99; place(c, r.track, c.loc.s, -(r.track.hw[c.loc.i]! + c.spec.hx + 0.2), v); r.step(); place(c, r.track, c.loc.s, 0, v); } });
    run(x.r, 12, hands(x.r)); expect(x.r.st[0]!.penalty).toBeGreaterThan(1);
  });
  it("nobody pays for being pushed off, but whoever did the pushing does", () => {
    const pushed = (mine: boolean): Race => chicane("gt", 48, 4, 0, {}, (r) => { const st = r.st[0]!; if (!st.cut) { st.pushT = mine ? -9 : r.time; st.pushD = 1; } }).r;
    expect(fines(pushed(true)).length).toBe(1); const b = pushed(false); expect(fines(b)).toEqual([]); expect(limits(b)).toEqual([]);
  });
  it("knows who pushed whom", () => {
    const r = go(make("monza", 2)), a = r.cars[0]!, b = r.cars[1]!; r.put(0, 400, 1, 40); r.put(1, 400, -1.6, 40); const side = { x: -b.loc.tz, z: b.loc.tx }; b.v.x += side.x * 5; b.v.z += side.z * 5; run(r, 0.6); expect(len2(a.p.x - b.p.x, a.p.z - b.p.z)).toBeLessThan(8);
    expect(r.time - r.st[0]!.pushT).toBeLessThan(0.6); expect(r.st[0]!.pushD).toBe(1); expect(r.st[1]!.pushT).toBe(-9);
    // Going off on the side the push came from is nobody else's doing.
    place(a, r.track, 440, -(r.track.hw[0]! + 6), 40); r.step(); expect(r.st[0]!.cut!.free).toBe(false); r.st[0]!.cut = null; place(a, r.track, 450, r.track.hw[0]! + 6, 40); r.step(); expect(r.st[0]!.cut!.free).toBe(true);
  });
  it("running wide without winning anything costs nothing, however often", () => {
    const r = go(make("monza")), h = hands(r), c = r.cars[0]!; r.put(0, 800, 0, 60); for (let k = 0; k < 5; k++) { run(r, 6, h); place(c, r.track, c.loc.s, r.track.hw[c.loc.i]! + 5, c.speed * 0.8); run(r, 0.6, () => { r.ctl[0]!.steer = -0.1; }); place(c, r.track, c.loc.s, 0, c.speed * 0.8); } run(r, 6, h); expect(r.st[0]!.offs).toBeGreaterThan(4); expect(r.st[0]!.penalty).toBe(0);
  });
  it("places won outside count like seconds", () => {
    const r = go(make("monza", 2)), h = hands(r), c = r.cars[0]!, o = r.cars[1]!; const slow = (): void => { r.ctl[1] = { ...noControls(), throttle: o.vx < 40 ? 0.6 : 0 }; }; r.startAt -= 30; r.put(0, 200, 0, 40); r.put(1, 240, 0, 40); run(r, 0.2, () => { h(); slow(); });
    place(c, r.track, c.loc.s, r.track.hw[0]! + 5, 40); r.step(); expect(r.st[0]!.cut!.ahead.map(([j]) => j)).toEqual([1]); place(c, r.track, c.loc.s + 60, r.track.hw[0]! + 5, 40); r.step(); place(c, r.track, c.loc.s, 0, 40); run(r, CUT.time + 0.5, () => { h(); slow(); }); expect(fines(r).map((e) => e.why)).toEqual(["limits"]);
  });
  it("deletes the lap outside a race, on the kerbs too", () => { const x = chicane("gt", 48, 4, 0, { mode: "practice" }), y = chicane("gt", 0, 0, 0, { mode: "practice" }); expect(limits(x.r)).toContain("lap"); expect(x.r.st[0]!.valid).toBe(false); expect(x.r.st[0]!.penalty).toBe(0); expect(y.r.st[0]!.valid).toBe(true); });
});
