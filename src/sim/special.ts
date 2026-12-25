/**
 * What makes each series race differently. Each entry has one resource, one button and one rule.
 *  slingshot (Stock)   sit in the tow to charge, pull out and release it
 *  push      (Cup)     a fixed number of push-to-pass shots
 *  redline   (GT)      overboost for as long as you dare: heat builds, and past the line the engine pays
 *  drs       (Formula, ovals)  flaps open on the straights within a second of the car ahead
 *  override  (Formula, road)   within a second at the line, extra electric power for that lap
 *  surge     (Volt)    a race energy budget, and an off-line zone that arms a power surge. Outside a race: full power, no zone
 *  hybrid    (Prototype) braking fills the battery, the front motor empties it
 *  vortex    (Zenith)    speed spins two fans up, and in a corner they suck the car onto the road
 */
import type { CarSpec, SpecialKind } from "./cars.ts";
import type { Line } from "./line.ts";
import { approach, clamp01, mod } from "./math.ts";
import type { Track } from "./track.ts";
import type { Vehicle } from "./vehicle.ts";

export interface Special {
  kind: SpecialKind;
  /** The gauge, 0..1. */ charge: number;
  /** Allowed right now / working right now. */ ready: boolean; active: boolean;
  /** Uses left, or seconds left. */ count: number; timer: number;
  /** Volt: share of the race energy left. */ energy: number;
  held: boolean;
}
/** The Volt's figures. kW: power in a race, with the surge (and in every other session), and the most its four wheels win back under braking. kWh: what the battery holds for a race. A short race uses it up faster, the way it wears its tyres faster. */
export const VOLT = { race: 450, surge: 600, back: 700, battery: 55 } as const;
/** The prototype's front motor and its battery. kW: the most it pushes and the most it wins back, and what a turbine in the exhaust adds at full throttle, which is what fills it on an oval. MJ: what the battery holds, about twelve seconds of it. m/s: below that the front wheels only steer. */
export const HYBRID = { motor: 324, turbine: 70, store: 4, from: 12 } as const;
/** How hard that motor pulls at a speed, N at the tyres. */
export const pull = (v: number): number => Math.min(6200, (HYBRID.motor * 930) / Math.max(20, v));
/** The fans of the last series. N: how hard they pull the car down, whatever its speed. s: how long they last from full. m/s: the speed at which the wind spins them up fastest, and the seconds that takes. */
export const VORTEX = { pull: 6400, last: 5, wind: 85, fill: 7 } as const;
/** Share of the braking power that comes back into the battery. */
const REGAIN = 0.62;
/** What goes through the Volt's motors right now, kW: out to the wheels, or, below zero, back into the battery. */
export const flow = (c: Vehicle): number => (c.brake > 0.04 && c.vx > 5 ? -Math.min(VOLT.back, (Math.max(0, -c.ax) * c.spec.mass * c.vx) / 1000) : c.power / 930);
export const newSpecial = (kind: SpecialKind): Special => ({
  kind, charge: kind === "hybrid" ? 0.7 : kind === "vortex" ? 1 : 0, ready: false, active: false, count: kind === "push" ? 6 : kind === "surge" ? 2 : 0, timer: 0, energy: 1, held: false,
});

export interface SpecialZones {
  /** Straights where the flaps may open: [start, end] in metres. */ drs: [number, number][];
  /** Surge zone: along the track, and the lateral band to drive through. */ surge: { s0: number; s1: number; d0: number; d1: number };
}

/** What one lap of the line costs the Volt, in seconds of full race power: pushing it along, less what braking wins back. */
export function lapEnergy(t: Track, L: Line, S: CarSpec): number {
  let sum = 0;
  for (let i = 0; i < t.n; i++) {
    const j = (i + 1) % t.n, a = L.v[i]!, b = L.v[j]!, v = Math.max(3, (a + b) / 2), dt = t.ds / v, F = (S.mass * (b * b - a * a)) / (2 * t.ds) + 0.6 * S.cdA * v * v + S.mass * 9.81 * (0.014 + t.grade[i]!);
    sum += F > 0 ? (Math.min(VOLT.race, (F * v) / 930) / VOLT.race) * dt : -(Math.min(VOLT.back, (-F * v) / 1000) / VOLT.race) * REGAIN * dt;
  }
  return sum;
}

/** Finds the straights and the slow corner that hosts the surge zone. */
export function findZones(t: Track): SpecialZones {
  const limit = t.spec.kind === "oval" ? 0.0022 : 0.0016, runs: [number, number][] = [];
  let start = -1;
  let first = 0;
  while (first < t.n && Math.abs(t.k[first]!) < limit) first++;
  for (let j = 0; j <= t.n; j++) {
    const i = (first + j) % t.n, straight = Math.abs(t.k[i]!) < limit;
    if (straight && start < 0) start = j;
    if ((!straight || j === t.n) && start >= 0) { runs.push([start, j]); start = -1; }
  }
  const drs = runs.filter(([a, b]) => (b - a) * t.ds > 260).sort((a, b) => b[1] - b[0] - (a[1] - a[0])).slice(0, 3)
    .map(([a, b]): [number, number] => [mod((first + a) * t.ds + 60, t.length), mod((first + b) * t.ds - 40, t.length)]);
  // The surge zone sits at the outside of a slow corner, far from the line. The way in and out has to be clean: in the middle of an S nobody could go there.
  const w = Math.max(1, Math.round(8 / t.ds)), K = Float64Array.from({ length: t.n }, (_, i) => { let k = 0; for (let j = -w; j <= w; j++) k += t.k[mod(i + j, t.n)]!; return k / (2 * w + 1); });
  let best = 0, bs = -Infinity;
  for (let i = Math.floor(t.n * 0.2); i < t.n * 0.88; i++) {
    const turn = Math.sign(K[i]!), other = (a: number, b: number): number => { let m = 0; for (let q = a; q <= b; q += 4) m = Math.max(m, -K[mod(i + Math.round(q / t.ds), t.n)]! * turn); return m; };
    let peak = true; for (let j = -w * 2; j <= w * 2; j++) if (Math.abs(K[mod(i + j, t.n)]!) > Math.abs(K[i]!)) peak = false;
    if (!peak) continue; const score = Math.min(1, Math.abs(K[i]!) / 0.045) - other(-90, -10) * 30 - other(10, 60) * 15;
    if (score > bs) { bs = score; best = i; }
  }
  const hw = t.hw[best]!, side = t.k[best]! > 0 ? 1 : -1, s = best * t.ds;
  const a = side * (hw - 0.4), b = side * (hw - 3.6);
  return { drs, surge: { s0: mod(s - 16, t.length), s1: mod(s + 16, t.length), d0: Math.min(a, b), d1: Math.max(a, b) } };
}
export const inZone = (s: number, a: number, b: number): boolean => (a <= b ? s >= a && s <= b : s >= a || s <= b);

/**
 * Runs one car's special for one tick. `gapAhead` is seconds to the car ahead (Infinity when clear),
 * `crossedLine` is true on the tick the car starts a lap, `open` is false on the first lap and in the wet.
 */
export function stepSpecial(x: Special, c: Vehicle, z: SpecialZones, button: boolean, gapAhead: number, crossedLine: boolean, open: boolean, raceEnergy: number, dt: number): void {
  const pressed = button && !x.held;
  x.held = button;
  let power = 1, drag = 1, df = 1, extra = 0, suck = 0;
  const driving = c.throttle > 0.5 && c.vx > 8;
  switch (x.kind) {
    case "slingshot": {
      if (!x.active) x.charge = clamp01(x.charge + (c.tow > 0.25 && c.throttle > 0.4 ? c.tow * 0.16 : -0.015) * dt);
      x.ready = x.charge > 0.35;
      if (pressed && x.ready) x.active = true;
      if (x.active) {
        x.charge = Math.max(0, x.charge - 0.17 * dt); power = 1.1; drag = 0.84;
        if (x.charge === 0 || (pressed && x.charge < 0.98 && x.ready === false)) x.active = false;
      }
      break;
    }
    case "push": {
      x.ready = open && x.count > 0 && !x.active && x.timer <= 0;
      if (pressed && x.ready) { x.active = true; x.count--; x.timer = 8; }
      if (x.active) { power = 1.17; x.timer -= dt; if (x.timer <= 0) { x.active = false; x.timer = 4; } }
      else if (x.timer > 0) x.timer -= dt;
      x.charge = x.active ? x.timer / 8 : x.count / 6;
      break;
    }
    case "redline": {
      // charge is heat here: 1 is the limit.
      x.ready = x.charge < 0.98;
      x.active = button && driving && x.charge < 1.25;
      if (x.active) { power = 1.13; x.charge += dt * 0.11; if (x.charge > 1) c.dmg.engine = Math.min(0.9, c.dmg.engine + dt * 0.035); }
      else x.charge = Math.max(0, x.charge - dt * (0.02 + c.speed * 0.0009));
      break;
    }
    case "drs": {
      const zone = z.drs.some(([a, b]) => inZone(c.loc.s, a, b));
      x.ready = open && zone && gapAhead < 1;
      if (pressed && x.ready) x.active = true;
      if (!zone || c.brake > 0.05) x.active = false;
      if (x.active) { drag = 0.8; df = 0.82; }
      x.charge = x.active ? 1 : x.ready ? 1 : 0;
      break;
    }
    case "override": {
      if (crossedLine) { x.count = open && gapAhead < 1 ? 1 : 0; if (x.count) x.charge = 1; }
      x.ready = x.count > 0 && x.charge > 0;
      x.active = button && x.ready && driving;
      if (x.active) { x.charge = Math.max(0, x.charge - dt / 9); power = 1.16; }
      break;
    }
    case "surge": {
      const zone = z.surge;
      if (open && !x.active && x.count > 0 && inZone(c.loc.s, zone.s0, zone.s1) && c.loc.d > zone.d0 && c.loc.d < zone.d1) { x.active = true; x.timer = 24; x.count--; }
      if (x.active) { power = VOLT.surge / VOLT.race; x.timer -= dt; if (x.timer <= 0) x.active = false; }
      x.ready = open && x.count > 0; x.charge = x.active ? x.timer / 24 : 0;
      if (raceEnergy > 0) {
        // Everything in seconds of full race power: what the motors draw, and what they win back.
        const use = c.power / (930 * VOLT.race), back = c.brake > 0.04 && c.vx > 5 ? (-flow(c) / VOLT.race) * REGAIN : 0;
        x.energy = clamp01(x.energy + ((back - use) / raceEnergy) * dt);
        if (x.energy <= 0) power = 0.35;
      }
      break;
    }
    case "hybrid": {
      if (c.brake > 0.08 && c.vx > HYBRID.from) x.charge = Math.min(1, x.charge + (Math.min(HYBRID.motor, (Math.max(0, -c.ax) * c.spec.mass * c.vx) / 1000) / (HYBRID.store * 1000)) * dt);
      else if (!x.active && c.throttle > 0.9) x.charge = Math.min(1, x.charge + (HYBRID.turbine / (HYBRID.store * 1000)) * dt);
      x.ready = x.charge > 0.02 && c.vx > HYBRID.from;
      x.active = button && x.ready && driving;
      if (x.active) { extra = pull(c.vx); x.charge = Math.max(0, x.charge - ((extra * c.vx) / 930 / (HYBRID.store * 1000)) * dt); }
      break;
    }
    case "vortex": {
      if (!x.active) x.charge = clamp01(x.charge + (Math.min(1.2, (c.speed / VORTEX.wind) ** 2) / VORTEX.fill) * dt);
      x.ready = x.charge > (x.active ? 0 : 0.1) && c.vx > 6; x.active = button && x.ready;
      if (x.active) { suck = VORTEX.pull; drag = 1.05; x.charge = Math.max(0, x.charge - dt / VORTEX.last); }
      break;
    }
  }
  c.powerMul = approach(c.powerMul, power, dt * 3); c.dragMul = approach(c.dragMul, drag, dt * 2);
  c.dfMul = approach(c.dfMul, df, dt * 4); c.extraF = extra; c.suck = approach(c.suck, suck, dt * VORTEX.pull * 6);
}
