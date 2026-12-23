import { describe, expect, it } from "vitest";
import { driveAi, drivePit, newAi, pitting } from "../src/sim/ai.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { applySnapshot, encodeSnapshot } from "../src/sim/net.ts";
import { BOXES, boxOf, boxU, GARAGE, LANE_IN, pathO, PIT_LIMIT, pitU, ROAD, SERVICE, SOFT, wearFor } from "../src/sim/pit.ts";
import { Race, type Entrant, type RaceEvent } from "../src/sim/race.ts";
import { cleanTrack, decodeTrack, encodeTrack } from "../src/sim/share.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { rollingStart, sample } from "../src/sim/track.ts";
import { DT, FULL_ASSISTS, noControls, place, type Controls } from "../src/sim/vehicle.ts";

type Pit = Extract<RaceEvent, { type: "pit" }>;
const grid = (n: number, human = false): Entrant[] => Array.from({ length: n }, (_, i) => ({ id: `d${i}`, name: `D ${i}`, num: i + 2, look: i, ...(human && !i ? {} : { ai: { skill: 0.3 + (i % 5) * 0.12, nerve: 0.5, steady: 0.7 } }) }));
const race = (track: string, car: string, e: Entrant[], o: Partial<ConstructorParameters<typeof Race>[1]> = {}) => { const t = getTrack(track); return new Race(t, { car, laps: 4, seed: 11, mode: "race", damage: 1, wet: false, rolling: rollingStart(t), steward: true, stops: 1, ...o }, e, getLine(t, car, !!o.wet)); };
const stops = (r: Race, what: Pit["what"], car?: number) => r.events.filter((e): e is Pit => e.type === "pit" && e.what === what && (car === undefined || e.car === car));
/** Car 0 is a player: this drives it like one, and asks for a stop when told to. */
const human = (r: Race, ask: (r: Race) => number, change: (u: Controls, r: Race) => Controls = (u) => u) => {
  const bot = newAi(3, 0.55, 0.5, 0.95); let outs = 0;
  return () => { if (r.tick % 4 === 0) { const n = stops(r, "out", 0).length; if (n > outs) { outs = n; const c = r.cars[0]!; bot.off = bot.want = c.loc.d - sample(r.track, r.line.d, c.loc.s); bot.side = 0; } r.ctl[0] = change({ ...driveAi(bot, 0, r.view, DT * 4), pit: ask(r) }, r); } r.step(); };
};

describe("the pit lane", () => {
  it("is on every built-in circuit but the bowl, which is too short for one", () => { for (const s of BUILT_IN) { const t = getTrack(s); if (s.id === "dustvale-bowl") { expect(t.pit).toBeNull(); expect(t.noPit).toMatch(/shorter/); } else expect(t.pit, s.id).not.toBeNull(); } });
  it("gives every car a box of its own, between the limit lines", () => { expect(new Set(Array.from({ length: BOXES }, (_, i) => boxOf(i))).size).toBe(BOXES); for (const s of BUILT_IN) { const P = getTrack(s).pit; if (P) for (let i = 0; i < BOXES; i++) { expect(boxU(P, i)).toBeGreaterThan(P.a + 8); expect(boxU(P, i)).toBeLessThan(P.c - 8); } } });
  it("is wide enough all the way, and no garage stands on the road anywhere", () => {
    for (const s of BUILT_IN) {
      const t = getTrack(s), P = t.pit; if (!P) continue;
      for (let i = 0; i < t.n; i++) {
        const u = pitU(t, i * t.ds); if (u >= 0 && u <= P.len) expect((P.side > 0 ? t.wallR : t.wallL)[i]! - t.hw[i]! - pathO(P, u), `${s.id} at ${u.toFixed(0)}`).toBeGreaterThan(2.2);
        if (u < P.a - 12 || u > P.c + 12) continue; for (const o of [P.front + 1, P.front + GARAGE]) { const d = P.side * (t.hw[i]! + o), x = t.px[i]! - t.tz[i]! * d, z = t.pz[i]! + t.tx[i]! * d; let free = Infinity; for (let j = 0; j < t.n; j += 3) free = Math.min(free, Math.hypot(t.px[j]! - x, t.pz[j]! - z) - t.hw[j]!); expect(free, `${s.id} at ${u.toFixed(0)}`).toBeGreaterThan(0); }
      }
    }
  });
  it("a home-made track keeps its choice of side, and can do without", () => {
    const s = BUILT_IN.find((t) => t.id === "fernhallow-park")!; for (const pit of ["left", "right", "none"] as const) { const c = decodeTrack(encodeTrack({ ...s, pit })); expect(c.pit).toBe(pit); }
    expect(decodeTrack(encodeTrack(s)).pit).toBe(s.pit); expect(cleanTrack({ ...s, pit: "<b>" }).pit).toBeUndefined(); expect(getTrack(cleanTrack({ ...s, pit: "none" })).pit).toBeNull(); expect(cleanTrack({ ...s, pit: "none" }).id).not.toBe(cleanTrack({ ...s, pit: "left" }).id);
  });
});
describe("a race with a stop to make", () => {
  it.each([["copperbeck-ridge", "gt", 4], ["proving-oval", "stock", 9]] as const)("at %s in the %s the whole field stops, keeps the limit and drives on", (track, car, laps) => {
    const r = race(track, car, grid(21), { laps }); r.start(); let fast = 0, n = 0; while (r.phase !== "done" && n++ < 240 * 700) { r.step(); r.cars.forEach((c, i) => { const u = pitU(r.track, c.loc.s), P = r.track.pit!; if (r.st[i]!.pit.at !== ROAD && !r.st[i]!.out && u > P.a + 4 && u < P.c - 1) fast = Math.max(fast, c.speed); if (r.st[i]!.pit.at === SERVICE) expect(c.speed).toBeLessThan(0.8); /* Nobody rolls backwards while waiting for a gap. */ if (r.st[i]!.pit.at !== ROAD && !r.st[i]!.out && (c.gear < 0 || c.vx < -0.6)) throw new Error(`car ${i} reverses in the pits`); }); }
    expect(r.phase).toBe("done"); const home = r.st.filter((s) => !s.out); expect(home.length).toBeGreaterThan(15); for (const s of home) { expect(s.pit.stops).toBeGreaterThanOrEqual(1); expect(s.pit.at).toBe(ROAD); } expect(fast * 3.6).toBeLessThan(PIT_LIMIT * 3.6 + 4); expect(r.events.filter((e) => e.type === "penalty" && ["speeding", "no-stop"].includes((e as { reason?: string }).reason ?? ""))).toEqual([]);
    const work = stops(r, "box").map((e) => e.sec); console.log(`${track} ${car}: ${home.length} home, ${stops(r, "box").length} stops, work ${Math.min(...work).toFixed(1)}–${Math.max(...work).toFixed(1)} s, fastest in the lane ${(fast * 3.6).toFixed(1)} km/h`);
  }, 120000);
  it("is deterministic, stops included", () => { const go = () => { const r = race("fernhallow-park", "formula", grid(10), { laps: 3 }); r.start(); for (let i = 0; i < 150 / DT; i++) r.step(); return r; }, a = go(), b = go(); expect(stops(a, "go").length).toBeGreaterThan(2); expect(a.events).toEqual(b.events); expect(a.cars.map((c) => [c.p.x, c.p.z, c.tyre, ...c.wear])).toEqual(b.cars.map((c) => [c.p.x, c.p.z, c.tyre, ...c.wear])); }, 60000);
  it("travels in a snapshot: orders, work left, tyres and stops made", () => { const a = race("fernhallow-park", "formula", grid(10), { laps: 3 }); a.start(); while (!a.st.some((s) => s.pit.at === SERVICE)) a.step(); const b = race("fernhallow-park", "formula", grid(10), { laps: 3, seed: 5 }); b.remote = true; b.ai.fill(null); expect(applySnapshot(b, encodeSnapshot(a))).toBe(true); a.st.forEach((s, i) => { const q = b.st[i]!.pit; expect([q.want, q.at, q.stops, q.late]).toEqual([s.pit.want, s.pit.at, s.pit.stops, s.pit.late]); expect(q.t).toBeCloseTo(s.pit.t, 3); expect(q.total).toBeCloseTo(s.pit.total, 0); expect(b.cars[i]!.tyre).toBe(a.cars[i]!.tyre); }); }, 60000);
});
describe("a player's stop", () => {
  const alone = (o: Parameters<typeof race>[3] = {}) => race("fernhallow-park", "gt", grid(1, true), { laps: 3, ...o });
  it("with the assist the car finds its box, gets what was ordered and comes out mended", () => {
    const r = alone(), step = human(r, (q) => (q.st[0]!.lap === 1 && q.st[0]!.pit.stops === 0 ? SOFT + 1 : 0)); r.assists[0] = { ...FULL_ASSISTS }; r.start(); let hurt = false, n = 0; while (!r.st[0]!.finished && n++ < 240 * 500) { if (!hurt && r.elapsed > 20) { r.cars[0]!.dmg.front = 0.3; r.cars[0]!.dmg.wingR = true; hurt = true; } step(); }
    expect(stops(r, "in", 0).length).toBe(1); expect(stops(r, "go", 0).length).toBe(1); expect(stops(r, "box", 0)[0]!.sec).toBeGreaterThan(6); expect(r.cars[0]!.tyre).toBe(SOFT); expect(r.cars[0]!.dmg.wingR).toBe(false); expect(r.st[0]!.penalty).toBe(0); expect(r.st[0]!.offs).toBe(0);
  }, 60000);
  it("without it the car does what the hands and feet say, and only the limiter helps", () => {
    const r = alone(), P = r.track.pit!, t = r.track; r.assists[0] = { ...FULL_ASSISTS, pit: false };
    // The player knows the way in, keeps the foot down inside the lane, and stops on the marks.
    const step = human(r, (q) => (q.st[0]!.pit.stops ? 0 : 1), (u, q) => { if (!pitting(0, q.view)) return u; const w = drivePit(0, q.view, { ...u }), at = pitU(t, q.cars[0]!.loc.s); return { ...w, pit: u.pit, throttle: at > P.a + 5 && at < boxU(P, 0) - 60 ? 1 : w.throttle }; });
    r.start(); let n = 0, fast = 0; while (!r.st[0]!.finished && n++ < 240 * 500) { step(); const u = pitU(t, r.cars[0]!.loc.s); if (r.st[0]!.pit.at === LANE_IN && u > P.a + 4 && u < P.c) fast = Math.max(fast, r.cars[0]!.speed); } expect(stops(r, "go", 0).length).toBe(1); expect(fast * 3.6).toBeGreaterThan(74); expect(fast * 3.6).toBeLessThan(84); expect(r.st[0]!.penalty).toBe(0);
    // Hands off, and it drives past.
    const q = alone(), go = human(q, (x) => (x.st[0]!.pit.stops ? 0 : 1)); q.assists[0] = { ...FULL_ASSISTS, pit: false }; q.start(); for (let i = 0; i < 240 * 100; i++) go(); expect(stops(q, "in").length).toBe(0);
  }, 60000);
  it("arriving too fast costs five seconds, and leaving the stop out costs forty", () => {
    const r = alone(), P = r.track.pit!; r.start(); while (r.phase !== "run") r.step(); r.assists[0] = { ...FULL_ASSISTS, pit: false }; const c = r.cars[0]!; place(c, r.track, r.track.pit!.s0 + P.a - 6, P.side * (r.track.hw[c.loc.i]! + P.lane), 45); r.ctl[0] = noControls(); for (let i = 0; i < 240; i++) r.step(); expect(r.events.some((e) => e.type === "penalty" && (e as { sec: number }).sec === 5)).toBe(true);
    const q = alone({ laps: 2 }), step = human(q, () => 0); q.start(); let n = 0; while (!q.st[0]!.finished && n++ < 240 * 400) step(); expect(q.st[0]!.finished).toBeGreaterThan(0); expect(q.st[0]!.penalty).toBe(40); expect(stops(q, "in").length).toBe(0);
  }, 60000);
  it("a hard set lasts the race to its stop, however short the race", () => { for (const car of ["stock", "gt", "formula", "volt"]) { expect(wearFor(car, 30, 0)).toBe(1); expect(wearFor(car, 8, 1)).toBeGreaterThan(wearFor(car, 30, 1)); } });
});
