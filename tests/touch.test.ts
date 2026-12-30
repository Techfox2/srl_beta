/** Steering with fingers and by turning the phone. */
import { describe, expect, it, vi } from "vitest";
import { Hands } from "../src/client/hands.ts";
import { bend, heldAs, lockAt, Middle, rollOf, Tilt, turnFrom } from "../src/client/tilt.ts";
import { Latch, press, slide } from "../src/client/ui/thumb.ts";
import { CARS } from "../src/sim/cars.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { clamp, qRotate, rng, v3 } from "../src/sim/math.ts";
import { Race } from "../src/sim/race.ts";
import { sample } from "../src/sim/track.ts";
import { DT } from "../src/sim/vehicle.ts";

const DEG = Math.PI / 180;
/** The browser's beta and gamma for a phone held upright in front of you, lying on its side (screen = 90 or 270) or not, then turned right by `turn` degrees and leaned back by `lean`. */
function held(screen: number, turn: number, lean: number): { beta: number; gamma: number } {
  const c = Math.cos(lean * DEG), a = screen * DEG, right = -Math.sin(turn * DEG) * c, up = Math.cos(turn * DEG) * c, z = Math.sin(lean * DEG);
  // "Up" as the device sees it: the picture's axes turned back onto the device.
  const x = right * Math.cos(a) + up * Math.sin(a), y = -right * Math.sin(a) + up * Math.cos(a); return { beta: Math.asin(y) / DEG, gamma: Math.atan2(-x, z) / DEG };
}
describe("tilt", () => {
  it("reads the same turn whichever way round the phone is, and at any lean", () => {
    for (const s of [0, 90, 180, 270]) for (const lean of [5, 30, 60]) for (const turn of [-40, -10, 0, 10, 40]) { const { beta, gamma } = held(s, turn, lean), r = rollOf(heldAs(beta, gamma, s)); expect(r.angle / DEG, `screen ${s}, lean ${lean}, turn ${turn}`).toBeCloseTo(turn, 5); expect(r.clear).toBeCloseTo(Math.cos(lean * DEG), 5); }
  });
  it("knows when the phone lies flat and says nothing useful", () => { expect(rollOf(heldAs(0, 0, 90)).clear).toBeLessThan(0.01); });
  it("is level for a phone on its left or right side", () => { expect(rollOf(heldAs(0, -90, 90)).angle).toBeCloseTo(0, 6); expect(rollOf(heldAs(0, 90, 270)).angle).toBeCloseTo(0, 6); });
  const turned = (turn: number, lean: number, dip = 0) => { const c = Math.cos(lean * DEG), x = -Math.sin(turn * DEG) * c; return { right: x * Math.cos(dip * DEG) - Math.sin(lean * DEG) * Math.sin(dip * DEG), up: Math.cos(turn * DEG) * c }; };
  it("steers the same however far it is leaned back, and from wherever straight ahead is", () => { for (const mid of [0, 8, -70, 170]) for (const lean of [0, 30, 60]) for (const turn of [-30, 0, 12, 30]) expect(turnFrom(turned(mid + turn, lean), mid * DEG) / DEG, `${mid} ${lean} ${turn}`).toBeCloseTo(turn, 5); });
  it("on your knees, dipping one side steers, without a jump and without going dead", () => { for (const lean of [70, 80, 90]) { let last = -9; for (let dip = -20; dip <= 20; dip++) { const a = turnFrom(turned(0, lean, dip), 0) / DEG; expect(a - last > 0 || dip === -20).toBe(true); if (dip > -20) expect(a - last).toBeLessThan(3); last = a; } expect(turnFrom(turned(0, lean, 15), 0) / DEG).toBeGreaterThan(30); } });
  it("is calm in the middle and reaches full lock, long before a phone would turn its picture round", () => { expect(bend(lockAt(1) * DEG, 1)).toBeCloseTo(1); expect(bend(-2, 1)).toBeCloseTo(-1); expect(bend(DEG, 1)).toBeLessThan(0.025); expect(bend(DEG, 1)).toBeGreaterThan(0.01); for (const reach of [0.5, 1, 1.8]) expect(lockAt(reach)).toBeLessThanOrEqual(48); expect(lockAt(0.5)).toBeLessThan(lockAt(1.4)); });
  it("learns straight ahead from a phone that is held still, not from one that moves or lies flat", () => {
    const hold = (f: (t: number) => number, clear = 0.8, sec = 2) => { const m = new Middle(); for (let i = 0; i < sec * 60; i++) m.learn(f(i / 60) * DEG, clear, 1 / 60); return m.mid / DEG; };
    expect(hold(() => 7)).toBeCloseTo(7, 1); expect(hold((t) => -80 + Math.sin(t * 9) * 0.8)).toBeCloseTo(-80, 0); expect(Math.abs(hold((t) => Math.sin(t * 4) * 30))).toBeLessThan(6); expect(hold(() => 40, 0.1)).toBe(0); expect(hold(() => 9, 0.8, 0.25)).toBe(0);
  });
  it("keeps steering when a phone leans on something and has nothing new to say", async () => {
    let hear: (e: unknown) => void = () => undefined; let now = 1000; vi.stubGlobal("DeviceOrientationEvent", class {}); vi.stubGlobal("addEventListener", (_: string, f: typeof hear) => { hear = f; }); vi.stubGlobal("screen", { orientation: { angle: 90 } }); const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    const t = new Tilt(); expect(t.live).toBe(false); expect(await t.start()).toBe(true); expect(t.live).toBe(false); hear({ beta: null, gamma: null }); expect(t.live, "a PC without a sensor").toBe(false); hear({ beta: 1, gamma: -60 }); now += 2000; expect(t.live, "a single word is not enough").toBe(false); for (let i = 0; i < 8; i++) { now += 20; hear({ beta: 1, gamma: -60 - i }); } now += 60000; expect(t.live).toBe(true); clock.mockRestore(); vi.unstubAllGlobals();
  });
  /** Somebody who steers with a phone: looks down the road, turns it a sixth of a second later, and never holds it quite still. Holds it `askew` degrees off and leans it back. */
  const person = (track: string, car: string, askew: number, lean: number, sec: number): { line: number; off: number } => {
    const t = getTrack(track), l = getLine(t, car), S = CARS[car]!, race = new Race(t, { car, laps: 9, seed: 5, mode: "practice", damage: 0, wet: false, rolling: false, steward: false }, [{ id: "a", name: "A", num: 1, look: 1 }]), c = race.cars[0]!, h = new Hands(), g = rng(3), U = v3(), M = new Middle(), q: [number, number, number][] = [], LATE = 0.16; let now: [number, number, number] = [0, 0, 0], phone = 0, shake = 0, e2 = 0, n = 0, off = 0; for (let i = 0; i < 120; i++) M.learn(askew * DEG, Math.cos(lean * DEG), 1 / 60);
    for (let i = 0; i < sec / DT; i++, race.step()) {
      if (race.tick % 4) continue; const s = c.loc.s, v = Math.max(5, c.vx), ahead = LATE + 0.05, qs = s + v * ahead + 6 + v * 0.6, d = sample(t, l.d, qs), j = Math.floor((qs % t.length) / t.ds) % t.n, x = t.px[j]! - t.tz[j]! * d, z = t.pz[j]! + t.tx[j]! * d; qRotate(c.q, 0, 1, 0, U);
      const by = -(c.w.x * U.x + c.w.y * U.y + c.w.z * U.z) * ahead, vx = c.v.x * Math.cos(by) - c.v.z * Math.sin(by), vz = c.v.x * Math.sin(by) + c.v.z * Math.cos(by), dx = x - (c.p.x + (c.v.x + vx) * 0.5 * ahead), dz = z - (c.p.z + (c.v.z + vz) * 0.5 * ahead), err = Math.atan2(vx * dz - vz * dx, vx * dx + vz * dz), want = clamp(((2 * Math.sin(err) * v * v) / (Math.hypot(dx, dz) || 1) + t.bank[c.loc.i]! * 8.8 * Math.sign(t.k[c.loc.i]!)) / (S.muF * 9.81 * (1 + (0.6 * (S.clF + S.clR) * v * v) / (S.mass * 9.81))), -1, 1);
      const here = sample(t, l.v, s + v * LATE) * 0.9, there = sample(t, l.v, s + v * 0.51) * 0.9, out = there > here + 0.3; let turn = want; for (let k = 0; k < 6; k++) turn -= (turn * (0.62 + 0.38 * turn * turn) - want) / (0.62 + 1.14 * turn * turn); q.push([turn * lockAt(1), v < here - 0.5 || (out && v < there + 3) ? 1 : 0, v > Math.min(here, there) + 1.5 && !out ? 1 : 0]); if (q.length > 10) now = q.shift()!;
      shake += -shake * 0.08 + (g() + g() + g() - 1.5) * 0.7; phone += clamp(now[0] - phone, -4, 4) * 0.6; const u = race.ctl[0]!; u.steer = h.move(c, "tilt", bend(turnFrom(turned(askew + phone + shake, lean), M.mid), 1), now[1], now[2], 1, DT * 4); u.throttle = h.thr; u.brake = h.brk;
      if (i > 5 / DT) { e2 += (c.loc.d - sample(t, l.d, s)) ** 2; n++; if (Math.abs(c.loc.d) > sample(t, t.hw, s) + 0.5) off += DT * 4; }
    } return { line: Math.sqrt(e2 / n), off };
  };
  it.each([[0, 30], [8, 45], [-12, 20]])("a person stays on the line with a phone held %d degrees askew and leaned back by %d", (askew, lean) => { for (const [track, car] of [["fernhallow-park", "gt"], ["monza", "proto"]] as const) { const x = person(track, car, askew, lean, 40); expect(x.line, track).toBeLessThan(1.1); expect(x.off, track).toBeLessThan(0.8); } });
});
describe("the special power", () => {
  const on = (kind: "hybrid" | "vortex" | "redline" | "push", o: { charge?: number; ready?: boolean } = {}) => ({ kind, ready: true, charge: 0.6, ...o });
  it("stays on after one tap, until the next one, the brake, or the end of it", () => {
    const tap = (k: "hybrid" | "vortex" | "redline" | "push") => { const l = new Latch(); l.down(0); l.up(120, k); return l; }; let l = tap("hybrid"); for (let i = 0; i < 99; i++) l.step(on("hybrid"), 0); expect(l.on).toBe(true); l.down(3000); l.up(3100, "hybrid"); expect(l.on).toBe(false);
    l = tap("hybrid"); l.step(on("hybrid"), 0.5); expect(l.on).toBe(false); l = tap("vortex"); l.step(on("vortex"), 0.5); expect(l.on).toBe(true); l.step(on("vortex", { ready: false }), 0); expect(l.on).toBe(false); expect(tap("push").on).toBe(false);
  });
  it("never burns the engine by itself, but a finger that holds on may", () => { const l = new Latch(); l.down(0); l.up(100, "redline"); l.step(on("redline", { charge: 0.96 }), 0); expect(l.on).toBe(false); l.down(1000); for (let i = 0; i < 9; i++) l.step(on("redline", { charge: 1.1, ready: false }), 0); expect(l.on).toBe(true); l.up(4000, "redline"); expect(l.on).toBe(false); });
});
describe("thumbs", () => {
  it("a pedal gives full from its middle up and at least a fifth when touched", () => { expect(press(100, 100, 300)).toBe(1); expect(press(200, 100, 300)).toBe(1); expect(press(250, 100, 300)).toBeCloseTo(0.6, 6); expect(press(300, 100, 300)).toBeCloseTo(0.2, 6); expect(press(400, 100, 300)).toBeCloseTo(0.2, 6); expect(press(20, 100, 300)).toBe(1); });
  it("steers from where the thumb came down and never past full lock", () => { const f = { x: 200, x0: 200 }; expect(slide(f, 80)).toBe(0); f.x = 160; expect(slide(f, 80)).toBeLessThan(0); f.x = 280; expect(slide(f, 80)).toBe(1); f.x = 400; expect(slide(f, 80)).toBe(1); });
  it("turning back works at once after sliding too far", () => { const f = { x: 400, x0: 200 }; slide(f, 80); f.x = 360; const v = slide(f, 80); expect(v).toBeLessThan(0.5); expect(v).toBeGreaterThan(0); f.x = 320; expect(slide(f, 80)).toBeCloseTo(0, 6); });
});
it("at racing speed the car hardly turns its wheels, so a lesson has to ask the hands and not the car", () => {
  const t = getTrack("spielberg"), r = new Race(t, { car: "formula", laps: 3, seed: 1, mode: "race", damage: 0, wet: false, rolling: false, steward: false } as never, [{ id: "a", name: "A", num: 1, look: 0 }] as never, getLine(t, "formula")); r.put(0, 4185, 0, 72);
  for (const kind of ["thumb", "keys", "stick", "tilt"] as const) { const h = new Hands(); let rack = 0; for (let i = 0; i < 60; i++) rack = h.move(r.cars[0]!, kind, 1, 0, 0, 1, 1 / 60); expect(Math.abs(rack), kind).toBeLessThan(0.25); expect(h.steer, kind).toBeGreaterThan(0.9); }
});
