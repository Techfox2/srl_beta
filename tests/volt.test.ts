/** The electric car: figures from its data sheet, two boosts from a zone off the line, and a battery that has to last. */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { inflate, screens, unpackMesh } from "../src/client/gfx/carfile.ts";
import { driveAi, newAi } from "../src/sim/ai.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { CARS } from "../src/sim/cars.ts";
import { figures, measure } from "../src/sim/figures.ts";
import { Race, type Entrant } from "../src/sim/race.ts";
import { orders, tyreName } from "../src/sim/pit.ts";
import { findZones, flow, VOLT } from "../src/sim/special.ts";
import { rollingStart, sample } from "../src/sim/track.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { DT, noControls, place } from "../src/sim/vehicle.ts";

const grid = (n: number): Entrant[] => Array.from({ length: n }, (_, i) => ({ id: `d${i}`, name: `D ${i}`, num: i + 2, look: i, ai: { skill: 1 - i * 0.05, nerve: 0.5, steady: 0.7 } }));
const race = (track: string, e: Entrant[], o: Partial<ConstructorParameters<typeof Race>[1]> = {}) => { const t = getTrack(track); return new Race(t, { car: "volt", laps: 5, seed: 9, mode: "race", damage: 0.5, wet: false, rolling: rollingStart(t), steward: true, ...o }, e, getLine(t, "volt", !!o.wet)); };
/** A clear road and full throttle: seconds to 100 and 200 km/h from a standstill, the most it does on a long straight, and the most that goes through the motors either way. */
const launch = (mode: "race" | "practice", boost: boolean) => {
  const r = race("larkmoor-superspeedway", [{ id: "a", name: "A", num: 1, look: 0 }], { mode, laps: 30, damage: 0, steward: false, rolling: false }), c = r.cars[0]!, x = r.sp[0]!, bot = newAi(1, 1, 0.5, 1), go = () => { if (boost) { x.active = true; x.timer = 20; } x.energy = 1; r.step(); const f = flow(c); out = Math.max(out, f); back = Math.max(back, -f); }; let out = 0, back = 0;
  r.start(); while (r.phase !== "run") r.step(); r.st[0]!.lap = 1; place(c, r.track, 60, 0, 0); r.ctl[0]!.throttle = 0; for (let i = 0; i < 1 / DT; i++) r.step(); let t = 0, a = 0, b = 0, top = 0; while (!b && t < 12) { r.ctl[0]!.throttle = 1; go(); t += DT; if (!a && c.speed * 3.6 >= 100) a = t; if (c.speed * 3.6 >= 200) b = t; }
  for (let i = 0; i < 60 / DT; i++) { if (i % 4 === 0) r.ctl[0] = { ...driveAi(bot, 0, r.view, DT * 4) }; go(); top = Math.max(top, c.speed * 3.6); } r.ctl[0] = noControls(); r.ctl[0]!.brake = 1; for (let i = 0; i < 1 / DT; i++) go(); return { a, b, top, out, back };
};

describe("the Volt", () => {
  it("goes like its data sheet: 600 kW, 1.8 s to 100, 4.4 s to 200, more than 335 km/h, 700 kW back", () => {
    expect(VOLT).toEqual({ race: 450, surge: 600, back: 700, battery: 55 }); const S = CARS.volt!; expect([S.hz * 2, S.hx * 2, S.a + S.b].map((x) => Math.round(x * 1000))).toEqual([5540, 1790, 3080]); expect(S.mass - 82).toBe(954); expect(S.active).toBe(true);
    // Practice and qualifying have the full power, a race has it while the surge lasts.
    for (const q of [launch("practice", false), launch("race", true)]) { expect(q.a).toBeGreaterThan(1.7); expect(q.a).toBeLessThan(1.85); expect(q.b).toBeGreaterThan(4.3); expect(q.b).toBeLessThan(4.5); expect(q.top).toBeGreaterThan(335); expect(q.out).toBeGreaterThan(590); expect(q.out).toBeLessThan(612); expect(q.back).toBe(700); }
    const n = launch("race", false); expect(n.a).toBeLessThan(1.95); expect(n.b).toBeGreaterThan(5); expect(n.out).toBeGreaterThan(442); expect(n.out).toBeLessThan(459);
  }, 30000);
  it("has no zone to drive for where it has full power anyway", () => { const r = race("longbeach", [{ id: "a", name: "A", num: 1, look: 0 }], { mode: "quali" }), z = r.zones.surge, c = r.cars[0]!; r.start(); while (r.phase !== "run") r.step(); r.st[0]!.lap = 2; place(c, r.track, z.s0 + 4, (z.d0 + z.d1) / 2, 15); r.step(); r.step(); expect(r.sp[0]).toMatchObject({ active: false, ready: false, count: 0 }); expect(c.powerMul).toBe(1); });
  it("runs on one tread in the dry, and on full wets in the rain", () => { expect(orders(false, "volt")).toEqual([0, 1]); expect(orders(true, "volt")).toEqual([0, 3]); expect(tyreName("volt", 0)).toBe("All-weather"); expect(tyreName("gt", 0)).toBe("Hard"); });
  it.each([["longbeach", 5], ["fernhallow-park", 5]] as const)("at %s every rival takes both boosts, and gets home on one battery", (track, laps) => {
    const r = race(track, grid(8), { laps }), empty = r.sp.map(() => 0); r.start(); let n = 0; while (r.phase !== "done" && n++ < 240 * 700) { r.step(); r.sp.forEach((s, i) => { if (s.energy <= 0 && !r.st[i]!.finished) empty[i]! += DT; }); }
    expect(r.phase).toBe("done"); for (const [i, s] of r.sp.entries()) if (!r.st[i]!.out) { expect(s.count, `car ${i}`).toBe(0); expect(empty[i]!, `car ${i}`).toBeLessThan(2); } expect(Math.max(...r.sp.map((s) => s.energy))).toBeLessThan(0.25);
  }, 60000);
  it("gives nobody a boost on the first lap or in the rain, and does not pretend to", () => {
    const over = (wet: boolean, lap: number) => { const r = race("longbeach", [{ id: "a", name: "A", num: 1, look: 0 }], { wet }), z = r.zones.surge, c = r.cars[0]!; r.start(); while (r.phase !== "run") r.step(); r.st[0]!.lap = lap; place(c, r.track, z.s0 + 4, (z.d0 + z.d1) / 2, 15); r.step(); r.step(); return { on: r.sp[0]!.active, left: r.sp[0]!.count, ready: r.sp[0]!.ready }; };
    expect(over(false, 1)).toEqual({ on: false, left: 2, ready: false }); expect(over(true, 3)).toEqual({ on: false, left: 2, ready: false }); expect(over(false, 3)).toEqual({ on: true, left: 1, ready: true });
  });
  it("has its zone on the road and off the line on every circuit", () => { for (const s of BUILT_IN) { const t = getTrack(s), z = findZones(t).surge, L = getLine(t, "volt"); for (let q = 0; q <= 32; q += 4) { const at = z.s0 + q, d = sample(t, L.d, at), hw = sample(t, t.hw, at); expect(d < z.d0 - 0.4 || d > z.d1 + 0.4, `${s.id}: line ${d.toFixed(1)}, zone ${z.d0.toFixed(1)} to ${z.d1.toFixed(1)}`).toBe(true); expect(Math.max(-z.d0, z.d1)).toBeLessThan(hw + 0.6); } } });
});
describe.each(Object.keys(CARS))("the cockpit of the %s", (id) => {
  const seen = { wheel: [] as number[][], dash: [] as number[][] };
  beforeAll(async () => {
    const b = new Uint8Array(readFileSync(new URL(`../src/client/assets/cars/${id}.bin`, import.meta.url))), n = new DataView(b.buffer, b.byteOffset).getUint32(4, true), h = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))), d = await inflate(b.slice(8 + n)); let o = 0;
    for (const [mesh, , cls, nv, ni] of h.meshes) {
      const rim = String(mesh).startsWith("w"), r = unpackMesh(d, o, nv, ni, rim ? h.wheel : h.mats); o = r.next; if (rim || cls !== 1 || mesh !== "body") continue;
      screens(r.g, h.wheelAt[3]); const m = r.g.getAttribute("aMat"); for (let i = 0; i < m.count; i++) { const k = m.getZ(i); if (k >> 4 === 4) seen[(k & 15) === 5 ? "wheel" : "dash"].push([m.getX(i), m.getY(i)]); }
    }
  });
  it("has a screen, and each one shows its own half of the picture from edge to edge", () => {
    expect(seen.wheel.length + seen.dash.length).toBeGreaterThan(3);
    for (const [on, list] of Object.entries(seen)) { if (!list.length) continue; const x = list.map((q) => q[0]!), y = list.map((q) => q[1]!), low = on === "wheel" ? 128 : 0; expect([Math.min(...x), Math.max(...x)]).toEqual([0, 255]); expect(Math.min(...y)).toBe(low); expect(Math.max(...y)).toBe(low === 0 ? 127 : 255); }
  });
});
it("the figures people quote are the ones the physics give", () => { const on = getTrack("larkmoor-superspeedway"); for (const id of ["cup", "volt"]) expect(measure(id, on)).toEqual(figures(id)); for (const id of Object.keys(CARS)) expect(figures(id).kg).toBe(CARS[id]!.mass); }, 30000);
