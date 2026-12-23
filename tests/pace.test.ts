/** The safety car: comes out for a wreck, closes the field up, lets nobody past, and sends everybody racing again. */
import { describe, expect, it } from "vitest";
import { driveAi, newAi } from "../src/sim/ai.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { mod } from "../src/sim/math.ts";
import { applySnapshot, encodeSnapshot } from "../src/sim/net.ts";
import { findGate, GREEN, HOME, inFile, LEADING } from "../src/sim/pace.ts";
import { Race, type Entrant, type RaceConfig, type RaceEvent } from "../src/sim/race.ts";
import { rollingStart } from "../src/sim/track.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { DT } from "../src/sim/vehicle.ts";

type Said = Extract<RaceEvent, { type: "safety" }>;
const grid = (n: number, people: number[] = []): Entrant[] => Array.from({ length: n }, (_, i) => ({ id: `d${i}`, name: `D ${i}`, num: i + 2, look: i, ...(people.includes(i) ? {} : { ai: { skill: 1 - i * 0.03, nerve: 0.5, steady: 0.7 } }) }));
const race = (track: string, car: string, o: Partial<RaceConfig> = {}, e = grid(14)): Race => { const t = getTrack(track), r = new Race(t, { car, laps: 6, seed: 9, mode: "race", damage: 0.5, wet: false, rolling: rollingStart(t), steward: true, safety: true, ...o }, e, getLine(t, car)); (r as unknown as { dice: () => number }).dice = () => 0; if (o.seed === undefined) (r as unknown as { fate: null }).fate = null; return r; };
/** Breaks the car in place `pos` beyond driving. */
const wreck = (r: Race, pos: number): number => { const i = r.order[pos]!; r.cars[i]!.dmg.susp = [1, 1, 1, 1]; return i; };
const pilot = newAi(5, 0.8, 0.5, 1);
/** Runs until `until` seconds of racing, the end, or a moment after the green light, breaks somebody at `at`, and keeps an eye on everything meanwhile. */
function watch(r: Race, at: number, until = 260, each: (r: Race) => void = () => undefined): { said: Said[]; passes: number; big: number; swaps: number } {
  r.start(); let done = false, passes = 0, big = 0, swaps = 0, n = 0, before: number[] = []; const said: Said[] = []; while (r.phase !== "done" && (r.phase !== "run" || r.elapsed < until) && !(r.pace.calls && r.pace.phase === GREEN && r.time - r.pace.since > 1.5) && n++ < 400 / DT) {
    each(r); r.step(); if (!done && r.phase === "run" && r.elapsed > at) { done = true; wreck(r, 6); }
    for (const e of r.events) { if (e.type === "safety") said.push(e); if (r.pace.phase && e.type === "pass" && r.st[e.other]!.pit.at === 0) passes++; if (r.pace.phase && e.type === "hit" && e.other >= 0 && e.dv > 4) big++; } r.events.length = 0;
    if (r.pace.phase >= LEADING && n % 60 === 0) { const now = r.order.filter((i) => !r.st[i]!.out && r.st[i]!.pit.at === 0), was = before.filter((i) => now.includes(i)); swaps += now.filter((i) => was.includes(i)).some((i, k) => was[k] !== i) ? 1 : 0; before = now; } else if (!r.pace.phase) before = [];
  } return { said, passes, big, swaps };
}

describe("the safety car", () => {
  it.each([["fernhallow-park", "gt", 6], ["proving-oval", "stock", 14], ["monaco", "volt", 5]] as const)("at %s in a %s race: out, together, home, green, and nobody overtakes", (track, car, laps) => {
    let queue = 0, spread = 0; const r = race(track, car, { laps }), w = watch(r, 55, 190, (q) => { if (q.pace.phase === HOME && q.pace.t < DT * 1.5) { const run = q.cars.map((c, i) => ({ c, i })).filter((x) => inFile(x.c, q.st[x.i]!.pit, q.st[x.i]!.out)).map((x) => mod(q.pace.s - x.c.loc.s, q.track.length)).filter((b) => b < q.track.length * 0.55).sort((a, b) => a - b); queue = run.filter((b, k) => b - (run[k - 1] ?? 0) < 50).length / run.length; spread = run.at(-1)!; } });
    expect(w.said.map((e) => e.what)).toEqual(["out", "in", "green"]); const [out, home, green] = w.said as [Said, Said, Said]; expect(out.t).toBeGreaterThan(55); expect(home.t - out.t).toBeGreaterThan(10); expect(green.t - out.t).toBeGreaterThan(20); expect(green.t - out.t).toBeLessThan(75);
    expect(w).toMatchObject({ passes: 0, big: 0, swaps: 0 }); expect(queue).toBeGreaterThanOrEqual(0.7); expect(spread).toBeLessThan(650); expect(r.pace.phase).toBe(GREEN); expect(r.pace.calls).toBe(1);
  }, 60000);
  it("holds back a driver who keeps the gas down, and never runs them into the car ahead", () => {
    const r = race("fernhallow-park", "gt", { gentle: true }, grid(12, [5])); let closest = 1e9, fast = 0, held = 0; const w = watch(r, 60, 130, (q) => { const c = q.cars[5]!, ai = (q as unknown as { ai: unknown[] }).ai; if (!ai[5]) { /* a person with an AI's hands, whose foot knows only one thing as soon as the safety car is out */ const u = driveAi(pilot, 5, { ...q.view, hold: q.pace.phase ? q.caps : undefined }, DT); q.ctl[5] = { ...u, pit: 0, ...(q.pace.phase ? { throttle: 1, brake: 0 } : {}) }; } if (q.pace.phase >= LEADING && q.pace.t > 1.5) { held += DT; fast = Math.max(fast, c.vx - q.caps[5]!); for (const [j, o] of q.cars.entries()) if (j !== 5 && !q.st[j]!.out) { const g = mod(o.loc.s - c.loc.s, q.track.length); if (g < 100) closest = Math.min(closest, g); } } });
    expect(w.said.slice(0, 3).map((e) => e.what)).toEqual(["out", "in", "green"]); expect(held).toBeGreaterThan(12); expect(fast).toBeLessThan(9); expect(closest).toBeGreaterThan(r.spec.hz * 2 + 0.8); expect(r.st[5]!.penalty).toBe(0);
  }, 60000);
  it("stays in its garage without a reason, near the end, without contact, and where nobody ordered one", () => {
    const calls = (o: Partial<RaceConfig>, at: number) => watch(race("proving-oval", "stock", { laps: 9, ...o }), at, at + 12).said.length; expect(calls({}, 1e9)).toBe(0); expect(calls({ safety: false }, 40)).toBe(0); expect(calls({ noContact: true }, 40)).toBe(0); expect(calls({ laps: 4 }, 40)).toBe(0); expect(calls({ laps: 14 }, 40)).toBe(1);
  }, 60000);
  it("has a reason to come out now and then: one rival's engine or wheel gives up, never a person's", () => {
    const fates = Array.from({ length: 60 }, (_, k) => race("fernhallow-park", "gt", { seed: k * 71 + 3 }, grid(12, [0, 4])).fate), some = fates.filter((f) => f !== null); expect(some.length).toBeGreaterThan(10); expect(some.length).toBeLessThan(32); expect(some.some((f) => f.engine)).toBe(true); expect(some.some((f) => !f.engine)).toBe(true); expect(some.some((f) => f.car === 0 || f.car === 4)).toBe(false);
    expect(race("fernhallow-park", "gt", { seed: 3, safety: false }).fate).toBeNull(); expect(race("fernhallow-park", "gt", {}, grid(4)).fate).toBeNull();
    for (const engine of [true, false]) { const r = race("fernhallow-park", "gt"); (r as unknown as { fate: Race["fate"] }).fate = { car: 7, at: 5000, engine }; const w = watch(r, 1e9, 190); expect(r.st[7]!.out).toBe(true); expect(r.st[7]!.prog).toBeGreaterThan(5000); expect(r.st[7]!.prog).toBeLessThan(6800); expect(w.said[0]?.what).toBe("out"); }
  }, 60000);
  it("is the same car at both ends of a wire", () => {
    const a = race("proving-oval", "stock", { laps: 14 }), b = race("proving-oval", "stock", { laps: 14 }); b.remote = true; let k = 0; watch(a, 40, 75, (q) => { if (q.pace.phase === LEADING && k++ === 400) { expect(applySnapshot(b, encodeSnapshot(q))).toBe(true); for (let i = 0; i < 24; i++) { b.step(); } expect(b.pace.phase).toBe(LEADING); const s0 = b.pace.s; (b as unknown as { events: unknown[] }).events.length = 0; expect(Math.abs(mod(s0 - q.pace.s, q.track.length) - q.pace.v * 0.1)).toBeLessThan(0.2); expect(b.safety!.speed).toBeCloseTo(b.pace.v, 5); expect(b.caps.every((c, i) => b.st[i]!.out || c < 70)).toBe(true); } }); expect(k).toBeGreaterThan(400);
  }, 60000);
  it("finds a place to start again on every circuit: on the start line or where the road runs straight", () => { for (const s of BUILT_IN) { const t = getTrack(s); for (let q = 0; q < 8; q++) { const from = (q / 8) * t.length, g = findGate(t, from), far = mod(g - from + 0.01, t.length); expect(far, s.id).toBeLessThan(910); if (g > 0) { let k = 0; for (let x = 0; x < 60; x += 5) k = Math.max(k, Math.abs(t.k[Math.floor(mod(g + x, t.length) / t.ds) % t.n]!)); expect(k, `${s.id} at ${g.toFixed(0)}`).toBeLessThan(0.02); } } } });
});
