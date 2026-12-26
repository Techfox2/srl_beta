/**
 * What each driving aid does and what it costs, in numbers. Two feet are compared: one that only knows "to the floor", and a good one
 * that feels how much of its grip a tyre is using. Usage: npm run aids -- [car]
 */
import { driveAi, newAi } from "../src/sim/ai.ts";
import { CARS as LEAGUE, GUESTS, trimFor } from "../src/sim/cars.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { racingLine, speedProfile, type Line } from "../src/sim/line.ts";
import { approach, clamp, clamp01, curve, len2, qRotate, rng, v3 } from "../src/sim/math.ts";
import { Race } from "../src/sim/race.ts";
import type { Track } from "../src/sim/track.ts";
import { assistedRack, createVehicle, DT, FULL_ASSISTS, noControls, place, stepVehicle, type Assists, type Controls, type Vehicle } from "../src/sim/vehicle.ts";

const CARS = { ...LEAGUE, ...GUESTS }, U = v3();
export const NONE: Assists = { abs: 0, tc: 0, stability: 0, auto: false, pit: false }, ALL = FULL_ASSISTS;
/** An endless flat car park. */
export function carPark(): Track { const t = getTrack("larkmoor-superspeedway"), n = t.n, z = () => new Float64Array(n), all = (v: number) => z().fill(v); return { ...t, k: z(), bank: z(), grade: z(), px: Float64Array.from({ length: n }, (_, i) => i * t.ds), pz: z(), py: z(), tx: all(1), tz: z(), wallL: all(9000), wallR: all(9000), hw: all(8000), pit: null, rubber: null }; }
/** How much of its best a tyre is asked for: 1 is the most grip, more is a slide. `way` 1 for wheels that spin, -1 for wheels that lock. */
const used = (c: Vehicle, way: 1 | -1): number => { const S = c.spec; let s = 0; for (let i = 0; i < 4; i++) if (c.load[i]! > 100 && c.spinK[i]! * way > 0) s = Math.max(s, len2(c.spinK[i]! / S.peakK, c.sa[i]! / S.peakA)); return s; };
/** The good foot: knows about how much a tyre takes at this load, feels it give, and eases off before it lets go. Looks sixty times a second, like a frame. */
export class Foot {
  /** Lets the wheel on the inside of a bend stand still for a moment, for the sake of the one outside. */ bold = false;
  gas = 0; brake = 0; private know = 1; private spin = 1;
  move(c: Vehicle, u: Controls): void {
    // Whichever wheel gives up first decides, unless it carries next to nothing: a front wheel that stands still doesn't steer.
    const S = c.spec, L = c.load, sum = L[0]! + L[1]!, lock = Math.max(0, ...[0, 1, 2, 3].map((i) => (L[i]! > (this.bold ? 0.5 : 0.12) * (i < 2 ? sum : L[2]! + L[3]!) ? -c.spinK[i]! / S.peakK : 0))), o = L[0]! > L[1]! ? 0 : 1, side = Math.min(0.8, Math.abs(c.sa[o]!) / S.peakA), most = (S.muF * c.grip * (this.bold ? 0.8 * L[o]! + 0.2 * L[1 - o]! : 0.4 * L[o]! + 0.6 * L[1 - o]!) * S.rf * Math.sqrt(1 - side * side)) / (S.brake * S.bias * 0.5);
    this.know = u.brake > 0 ? clamp(this.know + (lock > 1.04 ? -0.12 : lock > 0.92 ? 0 : 0.04), 0.5, 1.6) : approach(this.know, 1, 0.05); this.brake = Math.min(u.brake, most * this.know);
    // The same for the gas: what the engine gives in this gear against what the driven tyres carry beside the cornering.
    const s = used(c, 1), full = curve(S.torque, Math.max(c.rpm, 1)) * S.peakTq * c.powerMul * Math.abs(S.gears[Math.max(1, c.gear) - 1]!) * S.final * 0.93, share = S.active ? clamp(sum / Math.max(1, sum + L[2]! + L[3]!), 0.2, 0.55) : S.driveF, takes = (a: number, b: number, mu: number, r: number, part: number): number => { if (part < 0.01) return 9; const x = Math.min(0.97, Math.abs(c.sa[a]!) / S.peakA); return (mu * c.grip * (0.8 * Math.min(L[a]!, L[b]!) + 0.2 * Math.max(L[a]!, L[b]!)) * 2 * r * Math.sqrt(1 - x * x)) / Math.max(1, full * part); }, can = Math.min(takes(0, 1, S.muF, S.rf, share), takes(2, 3, S.muR, S.rr, 1 - share));
    this.spin = u.throttle > 0 ? clamp(this.spin + (s > 1.04 ? -0.12 : s > 0.93 ? 0 : 0.05), 0.4, 1.8) : approach(this.spin, 1, 0.05); this.gas = Math.min(u.throttle, can * this.spin); u.throttle = this.gas; u.brake = this.brake;
  }
}
/** Changes gear where the next one pulls harder, and in time before a bend, as one does by hand. */
export function lever(c: Vehicle, u: Controls): void { u.up = u.down = false; const S = c.spec, n = S.gears.length; if (n < 2 || c.shift > 0 || c.gear < 1) return; const turn = Math.max(c.vx / S.rr, (c.om[2]! + c.om[3]!) / 2), rpm = (g: number): number => (turn * S.gears[g - 1]! * S.final * 60) / (2 * Math.PI), pull = (g: number): number => (rpm(g) > S.redline * 0.98 ? 0 : curve(S.torque, rpm(g)) * S.gears[g - 1]!); if (c.gear < n && u.throttle > 0.5 && pull(c.gear + 1) > pull(c.gear)) u.up = true; else if (c.gear > 1 && rpm(c.gear - 1) < S.redline * (c.brake > 0.1 ? 0.9 : 0.78)) u.down = true; }

/** Metres from 200 km/h to a stop, and the share of the time a front wheel stood still while the car still ran. */
export function stop(id: string, as: Assists, good = false, park = carPark()): { m: number; locked: number } { const c = createVehicle(CARS[id]!), f = new Foot(), u = noControls(); place(c, park, 1000, 0, 200 / 3.6); for (let i = 0; i < 60; i++) stepVehicle(c, park, u, as); const x = c.p.x, v = c.vx; let n = 0, l = 0; u.brake = 1; while (c.vx > 0.4 && n++ < 9 / DT) { if (good && n % 4 === 1) { u.brake = 1; f.move(c, u); } stepVehicle(c, park, u, as); if (c.vx > 4 && Math.min(c.om[0]!, c.om[1]!) < 2) l++; } return { m: ((c.p.x - x) * (200 / 3.6) ** 2) / v ** 2, locked: l / n }; }
/** Seconds from standing still to 150 km/h. */
export function launch(id: string, as: Assists, good = false, park = carPark()): number { const c = createVehicle(CARS[id]!), f = new Foot(), u = noControls(); place(c, park, 1000, 0, 0); for (let i = 0; i < 240; i++) stepVehicle(c, park, u, as); let n = 0; while (c.vx < 150 / 3.6 && n++ < 15 / DT) { if (n % 4 === 1) { u.throttle = 1; if (good) f.move(c, u); if (!as.auto) lever(c, u); } stepVehicle(c, park, u, as); u.up = u.down = false; } return n * DT; }

/** Ways to drive into a bend: how much of the grip the bends get, how hard to brake on the straight, how early to be off the brakes. */
type Way = readonly [use: number, hard: number, early: number];
const WAYS: readonly Way[] = [0.95, 0.99, 1.03, 1.07].flatMap((use) => ([[0.86, 1], [0.92, 1.3], [0.94, 1.6], [1, 2], [0.92, 2.6]] as const).map(([hard, early]) => [use, hard, early] as const));
/** One go with a plan. `good`: 0 both pedals to the floor, 1 with the good foot on the brake, 2 on the gas as well, 3 a bold one on the brake. Gives the time at every tenth metre of the best lap, or nothing if it left the road there. */
function go(id: string, t: Track, as: Assists, good: 0 | 1 | 2 | 3, L: Line): { best: number; at: Float64Array; off: Uint8Array; slide: number } {
  const r = new Race(t, { car: id, laps: 9, seed: 5, mode: "practice", damage: 0, wet: false, rolling: false, steward: false }, [{ id: "a", name: "A", num: 1, look: 1 }], L), c = r.cars[0]!, ai = newAi(5, 1, 0.5, 1), f = new Foot(), n = Math.floor(t.length / 10); f.bold = good === 3; Object.assign(r.assists[0]!, as); let slide = 0, at = new Float64Array(n), off = new Uint8Array(n), k = -1;
  for (let i = 0; i < (L.time * 1.35 + 14) / DT && r.st[0]!.lap < 2; i++) {
    if (i % 4 === 0) { const u = (r.ctl[0] = { ...driveAi(ai, 0, r.view, DT * 4) }), g = u.throttle; if (good) { /* Hard while the car runs straight, and off again as it turns. */ u.brake = Math.min(1, u.brake * 2); f.move(c, u); if (good !== 2) u.throttle = g; } if (!as.auto) lever(c, u); }
    r.step(); r.ctl[0]!.up = r.ctl[0]!.down = false; if (r.st[0]!.lap !== 1) continue; const q = Math.min(n - 1, Math.floor(c.loc.s / 10)); while (k < q) at[++k] = r.time - r.st[0]!.lapStart; if (Math.abs(c.loc.d) > t.hw[c.loc.i]! + 0.9) off[q] = 1; if (c.speed > 10) slide = Math.max(slide, Math.abs(Math.atan2(c.vy, c.vx) * 57.3));
  }
  return { best: r.st[0]!.best, at, off, slide };
}
/** The quickest clean lap somebody finds who learns every bend: all the ways are tried, and each bend is driven the way that was quickest from the straight before it to the straight after it. */
export function lap(id: string, track: string, as: Assists, good: boolean): { best: number; slide: number } {
  const t = getTrack(track), S = trimFor(id, "practice"), d = racingLine(t, S.hx), plans = WAYS.map(([use, hard, early]) => speedProfile(t, S, d, use, 1, [hard, early])), feet: (0 | 1 | 2 | 3)[] = good ? [1, 2, 3] : [0], runs = feet.flatMap((q) => plans.map((L) => go(id, t, as, q, L))), v = plans[4]!.v, n = t.n, w = Math.max(1, Math.round(40 / t.ds)), tops: number[] = [], clean = (x: { off: Uint8Array; best: number }): boolean => Number.isFinite(x.best) && x.off.reduce((a, b) => a + b, 0) < 2;
  for (let i = w; i < n - w; i++) { let top = true; for (let q = 1; q <= w && top; q++) if (v[i - q]! > v[i]! || v[i + q]! >= v[i]!) top = false; if (top) tops.push(i); }
  const mixed: Line = { ...plans[0]!, v: plans[0]!.v.slice(), m: plans[0]!.m.slice() }, cuts = [0, ...tops, n];
  for (let j = 0; j + 1 < cuts.length; j++) { const a = Math.floor((cuts[j]! * t.ds) / 10), b = Math.min(runs[0]!.at.length - 1, Math.floor((cuts[j + 1]! * t.ds) / 10)); let least = Infinity, pick = 0; runs.forEach((x, q) => { if (!Number.isFinite(x.best) || x.off.subarray(a, b + 1).some((o) => o)) return; const sec = x.at[b]! - x.at[a]!; if (sec > 0 && sec < least) { least = sec; pick = q; } }); for (let i = cuts[j]!; i < cuts[j + 1]!; i++) { mixed.v[i] = plans[pick % plans.length]!.v[i]!; mixed.m[i] = plans[pick % plans.length]!.m[i]!; } }
  return [...runs, ...feet.map((q) => go(id, t, as, q, mixed))].filter(clean).reduce((a, x) => (x.best < a.best ? { best: x.best, slide: x.slide } : a), { best: Infinity, slide: 0 });
}
/** Random wheel and pedals, with nobody who cares: the share of runs that end facing the other way. */
export function wild(id: string, as: Assists, runs = 120, park = carPark()): number { const r = rng(77); let spun = 0; for (let k = 0; k < runs; k++) { const c = createVehicle(CARS[id]!), v = 15 + r() * 55, u = noControls(); place(c, park, 1500, 0, v); let next = 0, m = 0; for (let i = 0; i < 6 / DT && m < 90; i++) { if (i * DT >= next) { next = i * DT + 0.3 + r() * 0.9; const q = r(); u.steer = (r() * 2 - 1) * (v > 40 ? 0.35 : 0.8); u.throttle = q < 0.5 ? 1 : 0; u.brake = q > 0.75 ? r() : 0; } stepVehicle(c, park, u, { ...as, auto: true }); if (c.speed < 4) break; m = Math.max(m, Math.abs(Math.atan2(c.vy, c.vx) * 57.3)); } if (m >= 90) spun++; } return spun / runs; }
/**
 * Too much gas in the middle of a bend, from second gear upwards. `late`: seconds until the driver answers with opposite lock and a lifted foot, or never.
 * Says how far round the car came, in degrees.
 */
export function kick(id: string, as: Assists, kmh: number, late: number, park = carPark()): number {
  const c = createVehicle(CARS[id]!), u = noControls(), v = kmh / 3.6, S = c.spec; place(c, park, 1500, 0, v); let steer = 0, most = 0, since = -1; const want = 0.86 * Math.min(S.muF, S.muR) * (9.81 + (0.6 * (S.clF + S.clR) * v * v) / S.mass);
  for (let i = 0; i < 3 / DT; i++) { steer = clamp01(steer + (want - Math.abs(c.ay)) * 0.00003); u.steer = steer; u.throttle = c.vx < v ? 0.6 : 0.1; stepVehicle(c, park, u, { ...as, stability: 0.6, tc: 1, auto: true }); }
  for (let i = 0; i < 3.5 / DT && most < 120; i++) {
    const b = Math.abs(Math.atan2(c.vy, c.vx) * 57.3); most = Math.max(most, b); if (since < 0 && b > 7) since = i * DT; if (c.speed < 4) break;
    if (since >= 0 && i * DT - since > late) { qRotate(c.q, 0, 1, 0, U); u.throttle = b > 6 ? 0 : 0.3; u.brake = 0; if (i % 4 === 0) u.steer = assistedRack(c, 0, 1); } else { u.throttle = 1; u.steer = steer * 1.15; }
    stepVehicle(c, park, u, { ...as, auto: true });
  }
  return most;
}

if (process.argv[1]?.endsWith("aids.ts")) {
  const only = process.argv[2], f = (x: number, d = 1, w = 5): string => x.toFixed(d).padStart(w), where: Record<string, string> = { stock: "fernhallow-park", cup: "fernhallow-park", gt: "copperbeck-ridge", formula: "fernhallow-park", volt: "port-vellamy", proto: "copperbeck-ridge", zenith: "fernhallow-park", shadow: "fernhallow-park" };
  for (const id of Object.keys(where)) {
    if (only && only !== id) continue; const a = stop(id, ALL), b = stop(id, NONE), c = stop(id, NONE, true), x = launch(id, { ...ALL }), y = launch(id, { ...ALL, tc: 0 }), z = launch(id, { ...ALL, tc: 0 }, true), on = lap(id, where[id]!, ALL, false), off = lap(id, where[id]!, NONE, true);
    console.log(id.padEnd(8), `200-0: ABS ${f(a.m)} m, floor ${f(b.m)} m (locked ${f(b.locked * 100, 0, 3)}%), good foot ${f(c.m)} m | 0-150: TC ${f(x, 2)} s, floor ${f(y, 2)} s, good foot ${f(z, 2)} s | lap: all aids ${f(on.best, 2, 6)}, none and a good foot ${f(off.best, 2, 6)} (${f((off.best / on.best - 1) * 100, 1)}%, tail out by ${f(off.slide, 0, 2)}°)`);
    console.log("".padEnd(8), `random hands spin: with aids ${f(wild(id, ALL) * 100, 0, 3)}%, without ${f(wild(id, NONE) * 100, 0, 3)}% | too much gas in a bend, degrees round:`, [70, 100, 140].map((v) => `${v} km/h aids ${f(kick(id, ALL, v, 9), 0, 3)}, none ${f(kick(id, NONE, v, 9), 0, 3)}, none but caught ${f(kick(id, NONE, v, 0.2), 0, 3)}`).join("; "));
  }
}
