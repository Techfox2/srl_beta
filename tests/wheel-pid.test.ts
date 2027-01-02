import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HidDevice, Speaker } from "../src/client/wheel/hid.ts";
import { pid } from "../src/client/wheel/pid.ts";
import { FakePid, rumble, small, wide, type FakePidOptions } from "./fake/pid.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Waits for something that takes breaks in between, while the clock runs. */
async function through<T>(job: Promise<T>): Promise<T> { let done = false; job.then(() => { done = true; }, () => { done = true; }); while (!done) await pass(1); return job; }
async function ready(o: FakePidOptions = {}): Promise<{ wheel: FakePid; it: Speaker }> { const wheel = new FakePid(o); await wheel.open(); const it = pid.speak(wheel); await through(it.start(900)); return { wheel, it }; }
const MAKES: [string, FakePidOptions][] = [["small fields", { descriptor: small() }], ["wide fields", { descriptor: wide() }], ["small fields as Windows shows them", { descriptor: small(), windows: true }], ["wide fields as Windows shows them", { descriptor: wide({ usual: true }), windows: true }],
  ["carelessly written", { descriptor: small({ loose: true }) }], ["a direction in an odd unit", { descriptor: wide({ turn: 4095 }) }], ["aimed by axes only", { descriptor: wide({ axes: true }) }]];

describe.each(MAKES)("a wheel with the USB standard, %s", (_, o) => {
  it("is quiet and loose after the start", async () => { const { wheel } = await ready(o); expect(wheel.torque).toBe(0); expect(wheel.actuators).toBe(true); expect(wheel.gain).toBe(1); expect(wheel.playing(1)).toBe(false); await pass(3000); expect(wheel.torque).toBe(0); expect(wheel.faults).toEqual([]); });
  it("turns clockwise for a force above 0 and the other way below", async () => {
    const { wheel, it } = await ready(o); await it.push(1); expect(wheel.torque).toBeCloseTo(1, 2); await it.push(-1); expect(wheel.torque).toBeCloseTo(-1, 2);
    await it.push(0.5); expect(wheel.torque).toBeCloseTo(0.5, 1); await it.push(-0.25); expect(wheel.torque).toBeCloseTo(-0.25, 1); await it.push(0); expect(wheel.torque).toBeCloseTo(0, 6); expect(wheel.faults).toEqual([]);
  });
  it("never sends more than the wheel takes", async () => { const { wheel, it } = await ready(o); for (const f of [5, -5, 1.0001, -1e9, 0.99999, -0.99999]) { await it.push(f); expect(Math.sign(wheel.torque), String(f)).toBe(Math.sign(f)); expect(Math.abs(wheel.torque)).toBeLessThanOrEqual(1); expect(Math.abs(wheel.torque)).toBeGreaterThan(0.98); } for (const f of [NaN, Infinity, -Infinity]) { await it.push(1); await it.push(f); expect(wheel.torque, String(f)).toBeCloseTo(0, 6); } expect(wheel.faults).toEqual([]); });
  it("is silent at once after a stop, stays so, and works again afterwards", async () => { const { wheel, it } = await ready(o); await it.push(0.8); await it.stop(); expect(wheel.torque).toBeCloseTo(0, 6); expect(wheel.playing(1)).toBe(false); expect(wheel.effects.get(1)!.strength).toBeCloseTo(0, 6); await pass(1000); expect(wheel.torque).toBeCloseTo(0, 6); await it.push(0.8); expect(wheel.torque).toBeCloseTo(0.8, 1); expect(wheel.faults).toEqual([]); });
  it("holds a force without a gap as long as it is fed", async () => {
    const { wheel, it } = await ready(o); await it.push(0.6); const f = wheel.torque, before = wheel.log.length; expect(f).toBeCloseTo(0.6, 1);
    for (let t = 0; t < 4000; t += 16) { await it.push(0.6); for (let i = 0; i < 16; i++) { await pass(1); expect(wheel.torque).toBe(f); } }
    // One short report each time, and now and then the start again.
    const sent = wheel.log.slice(before), others = sent.filter((l) => l.name !== "force"); expect(sent.length - others.length).toBe(250); expect(others.every((l) => l.name === "run" && l.order === 0x79)).toBe(true); expect(others.length).toBeLessThanOrEqual(27);
  });
  it("starts from the beginning a second time", async () => { const { wheel, it } = await ready(o); await it.push(1); await through(it.start(540)); expect(wheel.torque).toBe(0); await it.push(0.5); expect(wheel.torque).toBeCloseTo(0.5, 1); expect(wheel.faults).toEqual([]); });
});

describe("a wheel with the USB standard", () => {
  it("does nothing before the start", async () => { const wheel = new FakePid(); await wheel.open(); wheel.actuators = true; const it = pid.speak(wheel); await it.push(1); expect(wheel.log).toEqual([]); await it.stop(); expect(wheel.torque).toBe(0); expect(wheel.faults).toEqual([]); });
  it("lets go by itself when the page hangs, and comes back with the new force, not the old one", async () => {
    const { wheel, it } = await ready(); expect(it.fuse).toBe(500); await it.push(1); await pass(400); expect(wheel.torque).toBeCloseTo(1, 2); await pass(it.fuse! - 400); expect(wheel.torque).toBe(0); await pass(60000); expect(wheel.torque).toBe(0);
    const felt: number[] = [], send = wheel.sendReport.bind(wheel); wheel.sendReport = async (id, data) => { await send(id, data); felt.push(wheel.torque); }; await it.push(-0.5); expect(Math.max(...felt)).toBe(0); expect(felt.at(-1)).toBeCloseTo(-0.5, 1);
  });
  it("makes no promise to let go where the wheel names no unit of time", async () => { const { wheel, it } = await ready({ descriptor: wide() }); expect(it.fuse).toBeUndefined(); await it.push(1); await pass(5000); expect(wheel.torque).toBeCloseTo(1, 2); expect(wheel.effects.get(1)!.lasts).toBe(Infinity); expect(wheel.count("run")).toBe(1); });
  it("keeps pulling on an Arduino board whose clock only starts anew after a stop, and still lets go when the page hangs", async () => {
    const o: FakePidOptions = { vendorId: 0x2341, restart: "after a stop" }, { wheel, it } = await ready(o);
    for (const round of [1, 2]) { await it.push(0.6); const f = wheel.torque; expect(f, `round ${round}`).toBeCloseTo(0.6, 1); for (let t = 0; t < 3000; t += 16) { await it.push(0.6); for (let i = 0; i < 16; i++) { await pass(1); expect(wheel.torque).toBe(f); } } await through(it.start(900)); } // The second round is a page that was loaded anew in the middle of a force.
    await it.push(1); await pass(it.fuse! + 1); expect(wheel.torque).toBe(0); await it.push(-1); expect(wheel.torque).toBeCloseTo(-1, 2); await it.damp!(1); wheel.spin = 1; for (let t = 0; t < 1500; t += 16) { await it.push(0); await pass(16); expect(wheel.torque).toBeCloseTo(-1, 2); } expect(wheel.faults).toEqual([]);
  });
  it("sends that stop to nobody else, because a strong wheel may show it as a tick", async () => { for (const [vendorId, stops] of [[0x2341, true], [0x1b4f, true], [0x346e, false], [0x1234, false]] as const) { const { wheel, it } = await ready({ vendorId }), before = wheel.log.length; for (let t = 0; t < 2000; t += 16) { await it.push(0.5); await pass(16); } expect(wheel.log.slice(before).some((l) => l.name === "run" && l.order === 0x7b), vendorId.toString(16)).toBe(stops); expect(wheel.torque).toBeCloseTo(0.5, 1); } });
  it("leaves only a short hole where a wheel ignores a start while it plays", async () => {
    const { wheel, it } = await ready({ restart: "after the end" }); let hole = 0, longest = 0, silent = 0; for (let t = 0; t < 6000; t += 16) { await it.push(0.6); for (let i = 0; i < 16; i++) { await pass(1); if (wheel.torque) hole = 0; else { silent++; longest = Math.max(longest, ++hole); } } }
    expect(longest).toBeGreaterThan(0); expect(longest).toBeLessThanOrEqual(26); expect(silent / 6000).toBeLessThan(0.05);
  });
  it("asks for the room before it makes an effect, because some wheels throw them all away then", async () => { const { wheel, it } = await ready({ poolFrees: true }); expect(wheel.asked).toContain("pool"); await it.push(1); expect(wheel.torque).toBeCloseTo(1, 2); await it.push(0); wheel.spin = 1; await it.damp!(0.5); expect(wheel.torque).toBeCloseTo(-0.5, 1); expect(wheel.faults).toEqual([]); });
  it("lets the wheel itself resist being turned", async () => {
    const { wheel, it } = await ready(); wheel.spin = 1; expect(wheel.torque).toBeCloseTo(0, 6); await it.damp!(0.5); expect(wheel.torque).toBeCloseTo(-0.5, 1); wheel.spin = -1; expect(wheel.torque).toBeCloseTo(0.5, 1);
    for (let t = 0; t < 2000; t += 16) { await it.push(0); await pass(16); expect(wheel.torque).toBeCloseTo(0.5, 1); }
    await it.damp!(9); expect(wheel.torque).toBeCloseTo(1, 2); await it.damp!(0); expect(wheel.torque).toBeCloseTo(0, 6); await it.damp!(1); await it.stop(); expect(wheel.torque).toBeCloseTo(0, 6); await it.push(0); expect(wheel.torque).toBeCloseTo(0, 6); await it.damp!(1); await pass(600); expect(wheel.torque).toBe(0); expect(wheel.faults).toEqual([]);
  });
  it("goes without the resistance where there is none, no room or a refusal", async () => {
    for (const o of [{ descriptor: wide() }, { slots: 1 }, { atOnce: 1 }]) { const { wheel, it } = await ready(o); expect(it.damp, JSON.stringify(o).slice(0, 40)).toBeUndefined(); await it.push(1); expect(wheel.torque).toBeCloseTo(1, 2); }
    const wheel = new FakePid(); await wheel.open(); wheel.refuse.add("resist"); const it = pid.speak(wheel); await through(it.start(900)); expect(it.damp).toBeUndefined(); await it.push(1); expect(wheel.torque).toBeCloseTo(1, 2);
  });
  it("switches off a spring that is built in at the first place", async () => { const { wheel, it } = await ready({ spring: true }); expect(wheel.springy).toBe(false); await it.push(1); expect(wheel.torque).toBeCloseTo(1, 2); expect(wheel.faults).toEqual([]); });
  it("waits for a wheel that needs a moment", async () => { const wheel = new FakePid(); await wheel.open(); wheel.slow = 5; const it = pid.speak(wheel); await through(it.start(900)); await it.push(1); expect(wheel.torque).toBeCloseTo(1, 2); });
  it("isn't fooled by the answer from last time", async () => { const wheel = new FakePid(); await wheel.open(); wheel.late = 3; const it = pid.speak(wheel); await through(it.start(900)); wheel.spin = 1; await it.damp!(0.5); await it.push(0); expect(wheel.torque).toBeCloseTo(-0.5, 1); await it.push(1); expect(wheel.torque).toBeCloseTo(0.5, 1); expect(wheel.faults).toEqual([]); });
  it("points by angle where it can, as other systems do, and by axis where it must", async () => { expect((await ready()).wheel.effects.get(1)!.aimed).toBe("angle"); expect((await ready({ descriptor: wide({ axes: true }) })).wheel.effects.get(1)!.aimed).toBe("axis"); });
  it("starts even if the wheel doesn't know a reset, a gain or a pool", async () => { const wheel = new FakePid(); await wheel.open(); wheel.actuators = true; wheel.gain = 1; for (const r of ["control", "gain", "pool"] as const) wheel.refuse.add(r); const it = pid.speak(wheel); await through(it.start(900)); await it.push(-1); expect(wheel.torque).toBeCloseTo(-1, 2); });
  it("says in plain words what went wrong, and leaves no force behind", async () => {
    const tries: [string, FakePidOptions, (w: FakePid) => void, RegExp][] = [["full", { slots: 0 }, () => {}, /no room left/], ["broken", {}, (w) => { w.loading = "broken"; }, /refused to get its force ready/], ["never ready", {}, (w) => { w.loading = "never"; }, /no answer/], ["won't be read", {}, (w) => w.refuse.add("made"), /no answer/], ["won't make one", {}, (w) => w.refuse.add("make"), /refused/], ["won't take its shape", {}, (w) => w.refuse.add("effect"), /refused/], ["won't take a force", {}, (w) => w.refuse.add("force"), /refused/], ["gone", {}, (w) => { w.gone = true; }, /refused/]];
    for (const [name, o, spoil, words] of tries) { const w = new FakePid(o); await w.open(); spoil(w); const e = await through(pid.speak(w).start(900).then(() => null, (x: unknown) => x)); expect(e, name).toBeInstanceOf(Error); expect((e as Error).message, name).toMatch(words); expect(w.torque, name).toBe(0); }
  });
  it("says so when a force or a stop doesn't get through", async () => {
    const { wheel, it } = await ready(); await it.push(1); wheel.refuse.add("force"); await expect(it.push(0.5)).rejects.toThrow(/still plugged in/); await it.stop(); expect(wheel.torque).toBe(0); // No strength, but still a stop.
    wheel.refuse.clear(); await it.push(1); wheel.refuse.add("run"); await it.stop(); expect(wheel.torque).toBe(0); expect(wheel.log.at(-1)).toMatchObject({ name: "control", order: 0x99 }); // The last way out.
    wheel.refuse.clear(); await it.push(1); expect(wheel.torque).toBeCloseTo(1, 2); wheel.gone = true; await expect(it.stop()).rejects.toThrow(/switch it off/);
  });
});

describe("which devices speak the USB standard", () => {
  it("takes wheels, however their reports are told, and leaves the rest alone", () => {
    for (const [name, o] of MAKES) expect(pid.fits(new FakePid(o)), name).toBe(true);
    for (const windows of [false, true]) expect(pid.fits(new FakePid({ descriptor: rumble(), windows }))).toBe(false); expect(pid.fits({ collections: [] } as unknown as HidDevice)).toBe(false); expect(pid.fits({ collections: [{ usagePage: 1, usage: 4, children: [], inputReports: [], outputReports: [{ reportId: 0, items: [{ usages: [0xff000001], reportSize: 8, reportCount: 7 }] }] }] } as unknown as HidDevice)).toBe(false);
    expect(() => pid.speak(new FakePid({ descriptor: rumble() }))).toThrow(/doesn't understand/);
  });
  it("sends nothing while it only looks", () => { const wheel = new FakePid(); pid.fits(wheel); pid.speak(wheel); expect(wheel.log).toEqual([]); });
  it("needs a strength that can point both ways", () => { const wheel = new FakePid(); for (const c of wheel.collections) for (const r of c.outputReports ?? []) if (r.reportId === 5) for (const i of r.items ?? []) i.logicalMinimum = 0; expect(pid.fits(wheel)).toBe(false); });
});
