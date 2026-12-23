/** How much a car takes, and who is thrown out for what. */
import { describe, expect, it } from "vitest";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Race, type Entrant, type RaceConfig } from "../src/sim/race.ts";
import { rollingStart } from "../src/sim/track.ts";
import { condition, DT, noDamage, place } from "../src/sim/vehicle.ts";

const me: Entrant = { id: "a", name: "A", num: 1, look: 0 }, other: Entrant = { id: "v", name: "V", num: 9, look: 0 };
const race = (track: string, e: Entrant[], o: Partial<RaceConfig> = {}): Race => { const t = getTrack(track); return new Race(t, { car: "gt", laps: 9, seed: 11, mode: "race", damage: 1, wet: false, rolling: rollingStart(t), steward: true, ...o }, e, getLine(t, "gt", false)); };
const run = (r: Race, sec: number): void => { for (let i = 0; i < sec / DT; i++) r.step(); };
/** Into the wall again and again, 45 degrees at 160 km/h, until the car gives up. */
const hits = (o: Partial<RaceConfig>): number => { const r = race("port-vellamy", [me], { steward: false, ...o }), c = r.cars[0]!; r.start(); run(r, 9); for (let k = 1; k < 12; k++) { const d = c.dmg; place(c, r.track, 100, 0, 44); c.dmg = d; const { x, z } = c.v, a = 0.8; c.v.x = x * Math.cos(a) - z * Math.sin(a); c.v.z = x * Math.sin(a) + z * Math.cos(a); run(r, 1.2); if (r.st[0]!.out) return k; } return 12; };
/** One shunt after the other into the same victim. Damage is taken away each time, so only the Steward can end it. */
const ram = (gentle: boolean): Race => { const r = race("larkmoor-superspeedway", [me, other], { gentle }); r.start(); run(r, 9); for (let k = 0; k < 14 && !r.st[0]!.dq; k++) { const v = r.cars[1]!, s = v.loc.s; r.ghost[0] = false; for (const i of [0, 1]) { r.cars[i]!.dmg = noDamage(); r.st[i]!.out = false; } place(v, r.track, s + 40, 0, 40); place(r.cars[0]!, r.track, s + 33, 0, 56); run(r, 1.2); } return r; };
describe("crashes", () => {
  it("one hard hit is never the end, and alone you get further than online", () => { const online = hits({}), alone = hits({ gentle: true }); expect(online).toBeGreaterThan(1); expect(alone).toBeGreaterThan(online); }, 60000);
  it("alone, the Steward warns and adds seconds but lets you race on. Online he throws you out", () => { const a = ram(true), b = ram(false); expect(a.st[0]!.dq).toBe(false); expect(a.st[0]!.penalty).toBeGreaterThan(0); expect(b.st[0]!.dq).toBe(true); expect(b.st[1]!.dq).toBe(false); }, 60000);
  it("names the state of a car from what is really broken", () => { const c = (f: (d: ReturnType<typeof noDamage>) => void, wreck = false) => { const dmg = noDamage(); f(dmg); return condition({ dmg, wreck }); }; expect(c(() => {})).toBe("fine"); expect(c((d) => { d.left = 0.1; })).toBe("scratched"); expect(c((d) => { d.wingF = true; })).toBe("bent"); expect(c((d) => { d.susp[1] = 0.6; })).toBe("bad"); expect(c((d) => { d.susp[2] = 1; })).toBe("wheel"); expect(c(() => {}, true)).toBe("dead"); });
});
