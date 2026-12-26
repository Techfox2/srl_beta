/**
 * How the cars feel, in numbers. Drives them the way a person on a keyboard does: keys are all or nothing, eyes and
 * fingers need a moment, and out of a corner the gas goes down early. Usage: npm run feel -- [car] [step|body|lap]
 */
import { Hands } from "../src/client/hands.ts";
import { CARS as LEAGUE, GUESTS } from "../src/sim/cars.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { clamp, loopDiff, qRotate, v3 } from "../src/sim/math.ts";
import { Race } from "../src/sim/race.ts";
import { REFLAPS } from "../src/sim/reflaps.ts";
import { sample, type Track } from "../src/sim/track.ts";
import { createVehicle, DT, FULL_ASSISTS, noControls, place, stepVehicle, type Assists, type Vehicle } from "../src/sim/vehicle.ts";

const CARS = { ...LEAGUE, ...GUESTS }, only = CARS[process.argv[2] ?? ""] ? process.argv[2] : undefined, /* Tests borrow the driver and don't want the tables. */ what = /feel\.ts$/.test(process.argv[1] ?? "") ? process.argv.slice(2).find((x) => ["step", "body", "lap"].includes(x)) : "nothing", DEG = 180 / Math.PI, base = getTrack("larkmoor-superspeedway"), F = v3(), U = v3(), R = v3();
/** An endless flat car park. */
const flat: Track = { ...base, bank: new Float64Array(base.n), grade: new Float64Array(base.n), px: Float64Array.from({ length: base.n }, (_, i) => i * base.ds), pz: new Float64Array(base.n), py: new Float64Array(base.n), tx: new Float64Array(base.n).fill(1), tz: new Float64Array(base.n), wallL: new Float64Array(base.n).fill(9000), wallR: new Float64Array(base.n).fill(9000), hw: new Float64Array(base.n).fill(8000), pit: undefined } as unknown as Track;
const rate = (c: Vehicle): number => { qRotate(c.q, 0, 1, 0, U); return -(c.w.x * U.x + c.w.y * U.y + c.w.z * U.z); }, slip = (c: Vehicle): number => Math.atan2(c.vy, Math.max(5, c.vx)) * DEG;
const lean = (c: Vehicle): [number, number] => { qRotate(c.q, 0, 0, -1, F); qRotate(c.q, 1, 0, 0, R); return [Math.asin(clamp(R.y, -1, 1)) * DEG, Math.asin(clamp(F.y, -1, 1)) * DEG]; };
interface Keys { dir: number; t: number; b: number }
function drive(id: string, v0: number, sec: number, keys: (t: number, c: Vehicle) => Keys, see: (t: number, c: Vehicle) => void): Vehicle {
  const c = createVehicle(CARS[id]!), u = noControls(), h = new Hands(); place(c, flat, 1500, 0, v0); for (let i = 0; i < 240; i++) { stepVehicle(c, flat, { ...u, throttle: c.vx < v0 ? 0.5 : 0 }, FULL_ASSISTS); }
  let k: Keys = { dir: 0, t: 0, b: 0 }; for (let i = 0; i < sec * 240; i++) { if (i % 4 === 0) { k = keys(i * DT, c); u.steer = h.move(c, "keys", k.dir, k.t, k.b, 1, DT * 4); u.throttle = h.thr; u.brake = h.brk; } stepVehicle(c, flat, u, FULL_ASSISTS); see(i * DT, c); } return c;
}
const f = (x: number, d = 2, w = 5): string => x.toFixed(d).padStart(w);

if (!what || what === "step") for (const id of Object.keys(CARS)) for (const kmh of [90, 160, 230]) {
  if (only && only !== id) continue; const v = kmh / 3.6; const Y: number[] = [], B: number[] = [], keep = (_: number, c: Vehicle) => { Y.push(rate(c)); B.push(slip(c)); }, hold = (c: Vehicle) => (c.vx < v ? 0.6 : 0);
  // One second of full right, then hands off.
  drive(id, v, 3, (t, c) => ({ dir: t < 1.2 ? 1 : 0, t: hold(c), b: 0 }), keep); const at = (t: number) => Math.round(t * 240), steady = Y.slice(at(0.9), at(1.2)).reduce((a, b) => a + b, 0) / (at(1.2) - at(0.9)), peak = Math.max(...Y.slice(0, at(1.2))), t90 = Y.findIndex((y) => y > steady * 0.9) / 240; let calm = at(1.2); for (let i = at(1.2); i < Y.length; i++) if (Math.abs(Y[i]!) > steady * 0.08) calm = i; const back = Math.min(...Y.slice(at(1.2)));
  // Two taps a second, left and right: how much does the tail follow?
  const W: number[] = []; drive(id, v, 4, (t, c) => ({ dir: t % 0.5 < 0.25 ? 1 : -1, t: hold(c), b: 0 }), (_, c) => W.push(Math.abs(slip(c))));
  // Full lock with the gas on the floor: does it hold the arc or run away?
  let a0 = 0, a1 = 0, s1 = 0, vv = 0; drive(id, v, 4, (t, c) => ({ dir: 1, t: t < 1.2 ? hold(c) : 1, b: 0 }), (t, c) => { const k = rate(c) / Math.max(5, c.speed); if (t > 0.9 && t < 1.2) a0 += k / 72; if (t > 2.6 && t < 3.6) a1 += k / 240; s1 = Math.max(s1, Math.abs(slip(c))); vv = c.speed; });
  console.log(id.padEnd(13), `${kmh} km/h`, `turn-in 90% ${f(t90)}s  over ${f((peak / steady - 1) * 100, 0, 3)}%  slip ${f(Math.max(...B.slice(0, at(1.2)).map(Math.abs)), 1)}°  let go: calm after ${f(calm / 240 - 1.2)}s, swings back ${f((-back / steady) * 100, 0, 3)}%  weave ${f(Math.max(...W), 1)}°   gas in corner: radius ${f(1 / a0, 0, 4)} -> ${f(1 / Math.max(1e-4, a1), 0, 4)} m, slip ${f(s1, 1)}°, ${f(vv * 3.6, 0, 4)} km/h`);
}
if (!what || what === "body") for (const id of Object.keys(CARS)) {
  if (only && only !== id) continue; let roll = 0, dive = 0, squat = 0; const P: number[] = []; const p0 = lean(drive(id, 45, 0.1, () => ({ dir: 0, t: 0, b: 0 }), () => 0)); drive(id, 45, 2, (_, c) => ({ dir: 1, t: c.vx < 45 ? 0.6 : 0, b: 0 }), (_, c) => { roll = Math.max(roll, Math.abs(lean(c)[0])); });
  drive(id, 45, 2.4, (t) => ({ dir: 0, t: 0, b: t < 1 ? 1 : 0 }), (_, c) => { P.push(lean(c)[1] - p0[1]); dive = Math.min(dive, P.at(-1)!); }); drive(id, 20, 2, () => ({ dir: 0, t: 1, b: 0 }), (_, c) => { squat = Math.max(squat, lean(c)[1] - p0[1]); }); const after = P.slice(260), rock = Math.max(...after) - Math.min(...after.slice(60));
  console.log(id.padEnd(13), `body: roll ${f(roll, 1)}°  dive ${f(-dive, 1)}°  squat ${f(squat, 1)}°  rocks ${f(rock, 2)}° after the brakes`);
}
/**
 * A person on a keyboard, not a very good one. They look down the road, decide a few times a second how long to hold a key,
 * and see the result only after `late` seconds. `push` is the share of the ideal speed they dare to carry in, `aids` what differs from full driving help.
 */
export function keyboardLap(car: string, track: string, push = 0.92, late = 0.16, laps = 2, aids: Partial<Assists> = {}): { best: number; off: number; spins: number; wall: number; slide: number; taps: number } {
  const t = getTrack(track), l = getLine(t, car), S = CARS[car]!, r = new Race(t, { car, laps: 9, seed: 5, mode: "practice", damage: 0, wet: false, rolling: false, steward: false }, [{ id: "a", name: "A", num: 1, look: 1 }]), c = r.cars[0]!, h = new Hands(), q: Keys[] = []; let now: Keys = { dir: 0, t: 0, b: 0 }, off = 0, spins = 0, spun = false, wall = 0, slide = 0, taps = 0, n = 0, plan = 0, press = 0, dir = 0; Object.assign(r.assists[0]!, aids); const max = l.time * (laps + 1.2) * 1.6 * 240, BEAT = 0.26;
  while (r.st[0]!.lap <= laps && n++ < max) {
    if (r.tick % 4 === 0) {
      const s = c.loc.s, v = Math.max(5, c.vx);
      if ((plan -= DT * 4) <= 0) {
        // Where the car will be once the finger has moved, and the arc from there to a point on the line.
        const ahead = late + BEAT * 0.5, look = 6 + v * 0.6, qs = s + v * ahead + look, d = sample(t, l.d, qs), i = Math.floor((qs % t.length) / t.ds) % t.n, x = t.px[i]! - t.tz[i]! * d, z = t.pz[i]! + t.tx[i]! * d; qRotate(c.q, 0, 0, -1, F);
        const y = rate(c), turnBy = y * ahead, vx = c.v.x * Math.cos(turnBy) - c.v.z * Math.sin(turnBy), vz = c.v.x * Math.sin(turnBy) + c.v.z * Math.cos(turnBy), dx = x - (c.p.x + (c.v.x + vx) * 0.5 * ahead), dz = z - (c.p.z + (c.v.z + vz) * 0.5 * ahead), dist = Math.hypot(dx, dz) || 1, err = Math.atan2(vx * dz - vz * dx, vx * dx + vz * dz);
        const bank = t.bank[c.loc.i]! * 9.81 * Math.sign(t.k[c.loc.i]!) * -1, want = (2 * Math.sin(err) * v * v) / dist, most = S.muF * 9.81 * (1 + (0.6 * (S.clF + S.clR) * v * v) / (S.mass * 9.81)), share = (want - bank * 0.9) / most; dir = Math.abs(share) < 0.1 ? 0 : Math.sign(share); press = Math.abs(share) > 0.8 ? 9 : Math.max(0.05, Math.abs(share) * BEAT); plan = BEAT; if (dir) taps++;
      }
      press -= DT * 4; const here = sample(t, l.v, s + v * late) * push, there = sample(t, l.v, s + v * (late + 0.35)) * push, out = there > here + 0.3;
      // Slow in, and the moment the road opens: everything.
      const k: Keys = { dir: press > 0 ? dir : 0, t: v < here - 0.5 || (out && v < there + 3) ? 1 : 0, b: v > Math.min(here, there) + 1.5 && !out ? 1 : 0 }; q.push(k); if (q.length > Math.round(late * 60)) now = q.shift()!;
      const u = r.ctl[0]!; u.steer = h.move(c, "keys", now.dir, now.t, now.b, 1, DT * 4); u.throttle = h.thr; u.brake = h.brk;
    }
    r.step(); if (r.st[0]!.lap < 1) continue; if (Math.abs(c.loc.d) - c.spec.hx > t.hw[c.loc.i]! + 0.4) off += DT; if (c.impacts.length) wall += DT; const b = Math.abs(slip(c)); if (c.speed > 12) slide = Math.max(slide, Math.min(90, b)); const bad = b > 28 && c.speed > 6; if (bad && !spun) spins++; spun = bad || (spun && c.speed < 8); if (c.speed < 2 || Math.abs(loopDiff(c.loc.s, r.st[0]!.lastS, t.length)) > 50) r.rescue(0);
  }
  return { best: r.st[0]!.best, off, spins, wall, slide, taps: taps / Math.max(1, r.st[0]!.lap - 1) };
}
const pairs: [string, string][] = [["stock", "proving-oval"], ["stock", "larkmoor-superspeedway"], ["cup", "fernhallow-park"], ["cup", "port-vellamy"], ["gt", "copperbeck-ridge"], ["gt", "nordlys-ring"], ["formula-oval", "brinecliff-speedway"], ["formula", "fernhallow-park"], ["volt", "port-vellamy"], ["proto", "copperbeck-ridge"], ["shadow", "fernhallow-park"]];
if (!what || what === "lap") for (const [car, tr] of pairs) { if (only && only !== car) continue; for (const push of [0.9, 0.97]) { const x = keyboardLap(car, tr, push), ref = REFLAPS[`${tr}/${car}/false`] ?? getLine(getTrack(tr), car).time; console.log(car.padEnd(13), tr.padEnd(23), `keys at ${push * 100}%: best ${f(x.best, 2, 6)} (reference ${f(ref, 1)}, ${f((x.best / ref - 1) * 100, 1)}%)  off ${f(x.off, 1)}s  wall ${f(x.wall, 1)}s  spins ${x.spins}  worst slide ${f(x.slide, 0, 3)}°  ${f(x.taps, 0, 4)} taps a lap`); } }
