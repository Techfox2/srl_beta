/**
 * One car: a 6-degree-of-freedom rigid body on four sprung wheels. Weight moves because the
 * springs move, grip comes from slip at each contact patch, and the aero load grows with speed.
 * Pure and deterministic: the client, the AI and the server all run this exact code.
 */
import type { CarSpec } from "./cars.ts";
import { approach, clamp, clamp01, curve, len2, len3, lerp, qFromForwardUp, qNormalize, qRotate, type Quat, qUnrotate, smooth, v3, type Vec3 } from "./math.ts";
import { pitO, pitU, TYRES, WALL_HALF } from "./pit.ts";
import { at, damp, locate, nearestIndex, newLoc, SURFACE, type Loc, type Track } from "./track.ts";

export const DT = 1 / 240;
export const G = 9.81;
const RHO2 = 0.6;

/** What a driver does this tick. steer is the rack position, -1 full left .. 1 full right. */
export interface Controls { steer: number; throttle: number; brake: number; hand: number; boost: boolean; up: boolean; down: boolean; /** The stop asked for: 0 none, otherwise tyre + 1. */ pit: number }
export const noControls = (): Controls => ({ steer: 0, throttle: 0, brake: 0, hand: 0, boost: false, up: false, down: false, pit: 0 });

export interface Assists { abs: number; tc: number; stability: number; auto: boolean; /** The car drives itself through the pit lane. */ pit: boolean }
export const FULL_ASSISTS: Assists = { abs: 1, tc: 1, stability: 0.6, auto: true, pit: true };

/** A hit, for damage, sound and the bodywork. Position and direction are in the car's own axes. */
export interface Impact { other: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; dv: number; slide: number }

export interface Damage {
  front: number; rear: number; left: number; right: number;
  /** Per wheel: 0 fine, 1 torn off. */ susp: [number, number, number, number];
  engine: number;
  wingF: boolean; wingR: boolean;
}
/** What a crew would call the state of a car, from best to worst. */
export type Condition = "fine" | "scratched" | "bent" | "bad" | "wheel" | "dead";
export function condition(c: { dmg: Damage; wreck: boolean }): Condition {
  const d = c.dmg, S = Math.max(...d.susp), body = Math.max(d.front, d.rear, d.left, d.right); if (c.wreck) return "dead"; if (S >= 1) return "wheel";
  if (S > 0.5 || d.engine > 0.55 || (d.wingF && d.front > 0.8) || d.wingR) return "bad"; return S > 0.14 || d.wingF || body > 0.35 || d.engine > 0.2 ? "bent" : body > 0.03 ? "scratched" : "fine";
}
export const noDamage = (): Damage => ({ front: 0, rear: 0, left: 0, right: 0, susp: [0, 0, 0, 0], engine: 0, wingF: false, wingR: false });

/** Grip, rolling drag (N per N load) by surface: road, kerb, grass, gravel, tarmac run-off, painted ground behind a kerb. */
const GRIP = [1, 0.95, 0.5, 0.55, 0.93, 0.82], ROLL = [0.012, 0.016, 0.09, 0.32, 0.016, 0.022];

export interface Vehicle {
  spec: CarSpec;
  p: Vec3; v: Vec3; w: Vec3; q: Quat;
  /** Wheel spin rad/s, spring compression m, lagged slip, tyre temperature °C, wear 0..1. Order FL FR RL RR. */
  om: number[]; comp: number[]; sa: number[]; temp: number[]; wear: number[];
  steer: number; gear: number; rpm: number; shift: number; throttle: number; brake: number;
  /** Set by special.ts each tick. */ powerMul: number; dragMul: number; dfMul: number; extraF: number; /** Fans under the floor, N. */ suck: number;
  /** Set by the race: wake of cars ahead. */ tow: number; dirty: number;
  /** 1 on dry road, lower in the wet. */ grip: number; /** It rains: then it matters where on the road the tyres are. */ rain: boolean;
  /** Index into TYRES, and how fast the league's rubber goes off tonight. */ tyre: number; wearMul: number;
  dmg: Damage; damageScale: number; /** How much more than usual the car can take, 1 is normal. */ tough: number; /** Wheels it may lose and still count as driving. */ spare: number;
  loc: Loc;
  // --- derived each step, for drawing, sound and the HUD ---
  speed: number; vx: number; vy: number; onGround: number; load: number[]; slip: number[]; surf: number[]; spinK: number[];
  ax: number; ay: number; ffb: number; /** What the engine or the motors put to the road, W. */ power: number; impacts: Impact[]; wreck: boolean; /** Lying on its roof. */ roof: boolean;
}

export function createVehicle(spec: CarSpec): Vehicle {
  return {
    spec, p: v3(), v: v3(), w: v3(), q: { x: 0, y: 0, z: 0, w: 1 },
    om: [0, 0, 0, 0], comp: [0, 0, 0, 0], sa: [0, 0, 0, 0], temp: [82, 82, 82, 82], wear: [0, 0, 0, 0],
    steer: 0, gear: 1, rpm: spec.idle, shift: 0, throttle: 0, brake: 0, powerMul: 1, dragMul: 1, dfMul: 1, extraF: 0, suck: 0, tow: 0, dirty: 0, grip: 1, rain: false, tyre: 0, wearMul: 1,
    dmg: noDamage(), damageScale: 1, tough: 1, spare: 1, loc: newLoc(),
    speed: 0, vx: 0, vy: 0, onGround: 0, load: [0, 0, 0, 0], slip: [0, 0, 0, 0], surf: [0, 0, 0, 0], spinK: [0, 0, 0, 0],
    ax: 0, ay: 0, ffb: 0, power: 0, impacts: [], wreck: false, roof: false,
  };
}

const tmpAt = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
/** Puts a car on the track at (s, d), pointing along it, at a speed. */
export function place(c: Vehicle, t: Track, s: number, d: number, speed = 0): void {
  at(t, s, d, tmpAt);
  c.loc.i = nearestIndex(t, tmpAt.x, tmpAt.z);
  locate(t, tmpAt.x, tmpAt.z, c.loc);
  const { nx, ny, nz } = c.loc, n = v3(nx, ny, nz);
  const dot = tmpAt.tx * nx + tmpAt.tz * nz;
  const f = v3(tmpAt.tx - nx * dot, -ny * dot, tmpAt.tz - nz * dot), l = 1 / len3(f.x, f.y, f.z);
  f.x *= l; f.y *= l; f.z *= l;
  qFromForwardUp(f, n, c.q);
  c.p.x = tmpAt.x + nx * c.spec.cg; c.p.y = tmpAt.y + ny * c.spec.cg; c.p.z = tmpAt.z + nz * c.spec.cg;
  c.v = v3(f.x * speed, f.y * speed, f.z * speed); c.w = v3();
  c.om = [speed / c.spec.rf, speed / c.spec.rf, speed / c.spec.rr, speed / c.spec.rr];
  c.comp = [0, 0, 0, 0]; c.sa = [0, 0, 0, 0]; c.steer = 0; c.shift = 0; c.wreck = c.roof = false; c.speed = speed; c.vx = speed; c.vy = 0;
  c.gear = 1;
  while (c.gear < c.spec.gears.length && rpmAt(c, c.gear, speed) > c.spec.redline * 0.88) c.gear++;
}
export const rpmAt = (c: Vehicle, gear: number, speed: number): number =>
  ((speed / c.spec.rr) * c.spec.gears[Math.max(1, gear) - 1]! * c.spec.final * 60) / (2 * Math.PI);

const L = v3(), Tq = v3(), W = v3();
/** Applies an impulse J at world offset r from the centre of mass. */
export function impulse(c: Vehicle, rx: number, ry: number, rz: number, jx: number, jy: number, jz: number): void {
  const m = c.spec.mass, g = c.spec.gyr;
  c.v.x += jx / m; c.v.y += jy / m; c.v.z += jz / m;
  qUnrotate(c.q, ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx, L);
  qRotate(c.q, L.x / (m * g[0] * g[0]), L.y / (m * g[1] * g[1]), L.z / (m * g[2] * g[2]), L);
  c.w.x += L.x; c.w.y += L.y; c.w.z += L.z;
}
/** Inverse effective mass at offset r along direction n. */
export function invMass(c: Vehicle, rx: number, ry: number, rz: number, nx: number, ny: number, nz: number): number {
  const m = c.spec.mass, g = c.spec.gyr;
  qUnrotate(c.q, ry * nz - rz * ny, rz * nx - rx * nz, rx * ny - ry * nx, L);
  return 1 / m + (L.x * L.x) / (m * g[0] * g[0]) + (L.y * L.y) / (m * g[1] * g[1]) + (L.z * L.z) / (m * g[2] * g[2]);
}

/** How quickly a swinging tail comes to rest, 1/s: what the car does by itself, and with the stability help at its usual strength or above. */
const SETTLE = { own: 5, help: 20, usual: 0.6 } as const;
/**
 * What the driving help costs: it keeps the tyres a little below their best, so a driver who can do without it is quicker. `npm run aids` shows what each number does.
 * `abs`: slip it holds, as a share of the one with the most grip, and `turn`, how much of the cornering it counts in. `tc`: slip it allows, `bend` and `front`, how much it leaves to cornering
 * at the rear and at driven front wheels, `firm`, how sharply it cuts. `esc`: drag for catching a tail, N per N at the wheels. `auto`: how much longer a change of gear takes.
 * `rackOn`, `rackOff`: how far keys and sticks may lean on the front tyres with all the steering help and with hardly any.
 */
export const COST = { abs: 0.7, turn: 0.7, tc: 0.93, bend: 1.55, front: 1.05, firm: 3, esc: 0.3, auto: 1.8, rackOn: 0.95, rackOff: 1.08 } as const;
/** Grip that a locked wheel loses on top of sliding. */
const LOCKED = 0.14;
/** Grip against combined slip (1 = peak): rises, peaks, then falls to a plateau so slides can be caught. */
const tyre = (s: number, slide: number): number => (s < 1 ? s * (1.5 - 0.5 * s * s) : slide + ((1 - slide) * 2 * s) / (1 + s * s));

const R = v3(), U = v3(), F = v3(), P = v3();
/** Where each wheel is, seen from the centre of mass, and the road under it. Worked out once a step, and used twice. */
const hub = [v3(), v3(), v3(), v3()] as const, under = [newLoc(), newLoc(), newLoc(), newLoc()] as const;
const comp = [0, 0, 0, 0];
/** Springs and dampers of a car. They only depend on what it is, and a whole race drives the same one. */
const rig = { of: null as CarSpec | null, kF: 0, kR: 0, cF: 0, cR: 0, restF: 0, restR: 0 };
function rigFor(S: CarSpec): typeof rig {
  const m = S.mass, fzNom = (m * G) / 4, kF = m * (S.b / (S.a + S.b)) * 0.5 * (2 * Math.PI * S.freqF) ** 2, kR = m * (S.a / (S.a + S.b)) * 0.5 * (2 * Math.PI * S.freqR) ** 2;
  rig.of = S; rig.kF = kF; rig.kR = kR; rig.cF = 2 * S.zeta * Math.sqrt(kF * m * (S.b / (S.a + S.b)) * 0.5); rig.cR = 2 * S.zeta * Math.sqrt(kR * m * (S.a / (S.a + S.b)) * 0.5);
  rig.restF = kF > 0 ? (fzNom * ((2 * S.b) / (S.a + S.b))) / kF : 0; rig.restR = kR > 0 ? (fzNom * ((2 * S.a) / (S.a + S.b))) / kR : 0; return rig;
}
/** How hard a braking wheel leans on its tyre, 1 is the most it can give, with a part of the cornering counted in. */
const leans = (c: Vehicle, i: number): number => (c.spinK[i]! < 0 ? len2(c.spinK[i]! / c.spec.peakK, (c.sa[i]! / c.spec.peakA) * COST.turn) : 0);
/** ABS has one valve for each axle: the wheel that is about to lock lets go of the other one as well, unless it hangs in the air. Gives the share of the pressure that gets through. */
function ease(c: Vehicle, abs: number, l: 0 | 2, r: 1 | 3): number {
  const a = leans(c, l), b = leans(c, r), first = c.load[a > b ? l : r]! > 0.2 * (c.load[l]! + c.load[r]!) ? Math.max(a, b) : Math.min(a, b);
  return 1 - 0.85 * abs * clamp01((first - lerp(1.7, COST.abs, abs)) * 5);
}
/** An anti-roll bar moves load across an axle. */
function rollBar(c: Vehicle, l: 0 | 2, r: 1 | 3, bar: number): void {
  if (c.load[l]! <= 0 && c.load[r]! <= 0) return;
  const f = clamp((comp[l]! - comp[r]!) * bar, -c.load[r]! - 9000, 9000 + c.load[l]!);
  c.load[l] = Math.max(0, c.load[l]! + f); c.load[r] = Math.max(0, c.load[r]! - f);
}

export function stepVehicle(c: Vehicle, t: Track, u: Controls, as: Assists, dt = DT): void {
  const S = c.spec, m = S.mass, d = c.dmg;
  qRotate(c.q, 1, 0, 0, R); qRotate(c.q, 0, 1, 0, U); qRotate(c.q, 0, 0, -1, F);
  const vF = c.v.x * F.x + c.v.y * F.y + c.v.z * F.z, vR = c.v.x * R.x + c.v.y * R.y + c.v.z * R.z;
  const yaw = c.w.x * U.x + c.w.y * U.y + c.w.z * U.z;
  c.vx = vF; c.vy = vR; c.speed = len3(c.v.x, c.v.y, c.v.z);
  locate(t, c.p.x, c.p.z, c.loc);

  // --- Controls. The rack and pedals move at human speed. ---
  c.steer = approach(c.steer, clamp(u.steer, -1, 1), 9 * dt);
  // Fronts at their limit with the gas on the floor would only push the car wide. After a moment the drive eases off, holds the arc, and comes back as the wheel opens.
  const wide = as.tc > 0 && c.gear > 0 && vF > 6 && u.throttle > 0.3 ? smooth(0.9, 1.07, Math.abs(c.sa[0]! + c.sa[1]!) / (2 * S.peakA)) * as.tc : 0, gas = Math.min(clamp01(u.throttle), 1 - 0.75 * wide);
  c.throttle = approach(c.throttle, gas, (wide > 0 && gas < c.throttle && u.throttle >= c.throttle ? 2.4 : 14) * dt);
  c.brake = approach(c.brake, clamp01(u.brake), 12 * dt);
  const reverse = c.gear < 0;

  // --- Gearbox and engine. ---
  const wr = S.driveF > 0 ? S.driveF * (c.om[0]! + c.om[1]!) * 0.5 * (S.rf / S.rr) + (1 - S.driveF) * (c.om[2]! + c.om[3]!) * 0.5 : (c.om[2]! + c.om[3]!) * 0.5;
  if (c.shift > 0) c.shift = Math.max(0, c.shift - dt);
  const ratio = (reverse ? -3.2 : S.gears[c.gear - 1]!) * S.final;
  const wheelRpm = Math.abs(wr * ratio * 60) / (2 * Math.PI);
  if (c.shift === 0) {
    const n = S.gears.length;
    // Reverse is the brake pedal held at a standstill. The handbrake takes it out again, so a car being held stays put.
    if (reverse) { if (u.hand > 0.5 || (u.throttle > 0.1 && vF > -1.5)) { c.gear = 1; c.shift = 0.1; } }
    else if (vF < 1 && u.brake > 0.5 && u.throttle < 0.05 && u.hand < 0.5) { c.gear = -1; c.shift = 0.25; }
    else if (n > 1) {
      const slipping = Math.max(c.spinK[2]!, c.spinK[3]!) > 0.25;
      if (as.auto) {
        const next = c.gear < n ? S.gears[c.gear]! / S.gears[c.gear - 1]! : 1;
        if (c.gear < n && wheelRpm > S.redline * 0.965 && !slipping) { c.gear++; c.shift = S.shiftTime * COST.auto; }
        else if (c.gear > 1 && wheelRpm * (S.gears[c.gear - 2]! / S.gears[c.gear - 1]!) < S.redline * (c.brake > 0.1 ? 0.9 : 0.78) && wheelRpm < S.redline * next * 0.94) { c.gear--; c.shift = S.shiftTime * COST.auto; }
      } else if (u.up && c.gear < n) { c.gear++; c.shift = S.shiftTime; }
      else if (u.down && c.gear > 1 && wheelRpm * (S.gears[c.gear - 2]! / S.gears[c.gear - 1]!) < S.redline * 1.06) { c.gear--; c.shift = S.shiftTime; }
    }
  }
  const pedal = reverse ? (u.hand > 0.5 ? 0 : c.brake) : c.throttle;
  const launch = S.idle + pedal * (S.redline * 0.55 - S.idle);
  const slipRpm = c.gear === 1 || reverse ? Math.max(wheelRpm, S.gears.length > 1 || S.clutch ? launch : wheelRpm) : Math.max(wheelRpm, S.idle);
  c.rpm += (Math.min(slipRpm, S.redline * 1.03) - c.rpm) * Math.min(1, dt * 28);
  const limiter = wheelRpm > S.redline ? 0 : 1;
  let drive = 0;
  if (c.shift === 0) {
    drive = pedal * limiter * curve(S.torque, slipRpm) * S.peakTq * c.powerMul * (1 - 0.6 * d.engine) - (1 - pedal) * (S.gears.length > 1 ? 0.13 : 0.1) * S.peakTq * Math.min(1, wheelRpm / S.redline) * (reverse ? 0 : 1);
    if (reverse) drive *= vF < -14 ? 0 : 0.5;
  }
  const axle = drive * ratio * 0.93;

  // --- Aero. ---
  const v2 = vF * Math.abs(vF), q = RHO2 * vF * vF;
  const yawLoss = clamp01(1 - 1.6 * Math.abs(vR) / (Math.abs(vF) + 4));
  const upright = clamp01(U.x * c.loc.nx + U.y * c.loc.ny + U.z * c.loc.nz);
  const clF = S.clF * c.dfMul * (1 - c.dirty * S.dirty) * (1 - 0.35 * d.front) * (d.wingF ? 0.4 : 1) * yawLoss * upright;
  const clR = S.clR * c.dfMul * (1 - c.dirty * S.dirty * 0.45) * (1 - 0.3 * d.rear) * (d.wingR ? 0.4 : 1) * yawLoss * upright;
  const sucks = c.onGround ? c.suck * upright : 0, dfF = q * clF + (sucks * S.b) / (S.a + S.b), dfR = q * clR + (sucks * S.a) / (S.a + S.b);
  const drag = RHO2 * S.cdA * c.dragMul * (1 - c.tow * S.tow) * (1 + 0.3 * (d.front + d.rear + d.left + d.right) * 0.5);
  let fx = -F.x * drag * v2 - R.x * 2.2 * RHO2 * vR * Math.abs(vR), fy = -F.y * drag * v2 - m * G - R.y * 2.2 * RHO2 * vR * Math.abs(vR), fz = -F.z * drag * v2 - R.z * 2.2 * RHO2 * vR * Math.abs(vR);
  fx -= U.x * (dfF + dfR); fy -= U.y * (dfF + dfR); fz -= U.z * (dfF + dfR);
  // Downforce torque about the centre of mass (pitch) in world space: r x F with r = ±a F.
  const pitchM = -(dfF * S.a - dfR * S.b);
  Tq.x = R.x * pitchM; Tq.y = R.y * pitchM; Tq.z = R.z * pitchM;

  // --- Wheels. ---
  const { kF, kR, cF, cR, restF, restR } = rig.of === S ? rig : rigFor(S);
  const fzNom = (m * G) / 4, rubber = TYRES[c.tyre]!, wearing = 2.4e-8 * rubber.wear * c.wearMul;
  let ground = 0;
  const steerA = c.steer * S.steerMax;
  // Drive split and limited-slip differentials.
  const lockF = clamp((c.om[0]! - c.om[1]!) * S.lock, -900, 900), lockR = clamp((c.om[2]! - c.om[3]!) * S.lock, -1400, 1400);
  let tcMul = 1;
  if (as.tc > 0 && pedal > 0) {
    // Grip goes to the side first and to the drive second: the engine gets what cornering leaves over.
    let s = 0; for (let i = S.driveF > 0 ? 0 : 2; i < 4; i++) if (c.spinK[i]! > 0) s = Math.max(s, len2(c.spinK[i]! / S.peakK, (c.sa[i]! / S.peakA) * (i < 2 ? COST.front : COST.bend)));
    tcMul = 1 - 0.94 * clamp01((s - lerp(1.8, COST.tc, as.tc)) * COST.firm) * as.tc;
  }
  // An active split looks at the weight each axle carried a moment ago. extraF is the prototype's front hybrid motor (a force at the tyres).
  const onF = c.load[0]! + c.load[1]!, onAll = onF + c.load[2]! + c.load[3]!, split = S.active && drive > 0 && onAll > 1000 ? clamp(onF / onAll, 0.2, 0.55) : S.driveF;
  // That motor feels for the grip of its own two wheels, whatever the driver has switched off.
  const own = c.extraF > 0 ? 1 - 0.94 * clamp01((Math.max(len2(c.spinK[0]! / S.peakK, c.sa[0]! / S.peakA), len2(c.spinK[1]! / S.peakK, c.sa[1]! / S.peakA)) - 0.92) * 2.2) : 1;
  const frontT = axle * split * tcMul + c.extraF * own * S.rf, rearT = axle * (1 - split) * tcMul; c.power = Math.max(0, axle * tcMul * wr);
  let align = 0;
  const braking = as.abs > 0 && c.brake > 0 && Math.abs(vF) >= 4, easeF = braking ? ease(c, as.abs, 0, 1) : 1, easeR = braking ? ease(c, as.abs, 2, 3) : 1;
  for (let i = 0; i < 4; i++) {
    const front = i < 2, side = i & 1 ? 1 : -1, rad0 = front ? S.rf : S.rr, H = hub[i]!, wl = under[i]!;
    const lost = d.susp[i]! >= 1, rad = lost ? rad0 * 0.62 : rad0;
    const k = front ? kF : kR, cd = front ? cF : cR;
    const rest = front ? restF : restR;
    // Hardpoint sits so that the car rests with its centre of mass at S.cg.
    qRotate(c.q, side * (front ? S.tf : S.tr), 0, front ? -S.a : S.b, H);
    const hx = c.p.x + H.x, hy = c.p.y + H.y, hz = c.p.z + H.z;
    wl.i = c.loc.i; locate(t, hx, hz, wl);
    c.surf[i] = wl.surface;
    const un = U.x * wl.nx + U.y * wl.ny + U.z * wl.nz;
    let Fz = 0, dist = 1;
    if (un > 0.25) {
      dist = ((hy - wl.h) * wl.ny) / un;
      comp[i] = clamp(S.cg - dist + rest - (rad0 - rad), -0.2, 0.35);
    } else comp[i] = -0.2;
    const rate = clamp((comp[i]! - c.comp[i]!) / dt, -6, 6);
    if (comp[i]! > 0) {
      const over = comp[i]! - rest - S.travel;
      Fz = k * comp[i]! + cd * rate * (rate < 0 ? 1.15 : 0.85) + (over > 0 ? over * k * 6 : 0);
      if (Fz < 0) Fz = 0;
      ground++;
    }
    c.comp[i] = comp[i]!;
    c.load[i] = Fz;
  }
  rollBar(c, 0, 1, S.arbF); rollBar(c, 2, 3, S.arbR);
  for (let i = 0; i < 4; i++) {
    const front = i < 2, side = i & 1 ? 1 : -1, rad = front ? S.rf : S.rr, lost = d.susp[i]! >= 1;
    const Fz = c.load[i]!;
    const driveT = (front ? frontT : rearT) * 0.5 - (front ? (S.driveF > 0 ? lockF : 0) : lockR) * (i & 1 ? -1 : 1);
    const brakeT = (reverse ? c.throttle : c.brake) * (front ? easeF : easeR) * S.brake * (front ? S.bias : 1 - S.bias) * 0.5 + (front ? 0 : u.hand * 2600);
    const spinSmall = 0.9 + (front ? S.driveF : 1 - S.driveF) * (S.gears.length > 1 ? 0.09 : 0.02) * ratio * ratio * (S.gears.length > 1 ? 0.35 : 0.25);
    const inertia = clamp(spinSmall, 1, 9) * (S.spin ?? 1);
    if (Fz <= 0) {
      const o = c.om[i]! + (driveT / inertia) * dt, b = (brakeT / inertia) * dt;
      c.om[i] = Math.abs(o) <= b ? 0 : o - Math.sign(o) * b;
      c.slip[i] = 0; c.spinK[i] = 0; c.sa[i] = 0;
      continue;
    }
    const H = hub[i]!, wl = under[i]!;
    // Contact patch relative to the centre of mass.
    const rx = H.x, ry = wl.h - c.p.y, rz = H.z;
    P.x = c.v.x + c.w.y * rz - c.w.z * ry; P.y = c.v.y + c.w.z * rx - c.w.x * rz; P.z = c.v.z + c.w.x * ry - c.w.y * rx;
    // Bent suspension points the wheel the wrong way.
    const toe = d.susp[i]! > 0.05 && !lost ? side * 0.045 * d.susp[i]! * (i === 0 || i === 3 ? 1 : -0.6) : 0;
    const ang = (front ? steerA : 0) + toe, cs = Math.cos(ang), sn = Math.sin(ang);
    let wx = F.x * cs + R.x * sn, wy = F.y * cs + R.y * sn, wz = F.z * cs + R.z * sn;
    const wn = wx * wl.nx + wy * wl.ny + wz * wl.nz;
    wx -= wl.nx * wn; wy -= wl.ny * wn; wz -= wl.nz * wn;
    const l = 1 / len3(wx, wy, wz); wx *= l; wy *= l; wz *= l;
    // Right of the wheel on the ground plane: f x n.
    const sx = wy * wl.nz - wz * wl.ny, sy = wz * wl.nx - wx * wl.nz, sz = wx * wl.ny - wy * wl.nx;
    const vl = P.x * wx + P.y * wy + P.z * wz, vs = P.x * sx + P.y * sy + P.z * sz;
    const ref = Math.max(Math.abs(vl), 3.5);
    // Tyre carcass takes a moment (a relaxation length) to build side force.
    const target = Math.atan2(vs, ref);
    c.sa[i] = c.sa[i]! + (target - c.sa[i]!) * Math.min(1, (Math.max(Math.abs(vl), 6) * dt) / 0.24);
    const surf = wl.surface, wet = c.rain ? c.grip * damp(t, wl.i, wl.d, surf) : c.grip;
    const tk = (c.temp[i]! - 92) / 62, heat = 1 - 0.13 * Math.min(1.6, tk * tk);
    const loadS = 1 - 0.055 * (Fz / fzNom - 1);
    const mu = (front ? S.muF : S.muR) * GRIP[surf]! * wet * rubber.grip * heat * (1 - 0.16 * c.wear[i]!) * clamp(loadS, 0.72, 1.12) * (lost ? 0.45 : 1);
    const sa = c.sa[i]! / S.peakA;
    let om = c.om[i]!;
    const kap0 = (om * rad - vl) / ref;
    const s0 = len2(kap0 / S.peakK, sa);
    const f0 = (tyre(s0, S.slide) * mu * Fz) / Math.max(s0, 1e-4);
    // Semi-implicit wheel spin: stable at any speed.
    const dF = (f0 * rad) / (S.peakK * ref);
    const Fx0 = (f0 * kap0) / S.peakK;
    const roll = ROLL[surf]! * Fz * rad * Math.sign(vl) * Math.min(1, Math.abs(vl));
    om += (dt * (driveT - Fx0 * rad)) / (inertia + dt * dF * rad);
    const b = (dt * brakeT) / (inertia + dt * dF * rad);
    // Brakes can stop the wheel but never spin it backwards.
    om = Math.abs(om) <= b ? 0 : om - Math.sign(om) * b;
    if (lost) om = 0;
    c.om[i] = om;
    const kap = (om * rad - vl) / ref;
    const sk = kap / S.peakK, s = len2(sk, sa);
    // A wheel that stands still melts one spot of its tread and holds less than one that only slips.
    const f = (tyre(s, S.slide) * mu * Fz * (kap < -0.3 ? 1 - LOCKED * smooth(0.3, 0.9, -kap) : 1)) / Math.max(s, 1e-4);
    let Fx = f * sk - roll / rad, Fy = -f * sa;
    // Digging sideways through gravel slows the car.
    if (surf === SURFACE.gravel) Fy -= Math.sign(vs) * Math.min(Math.abs(vs) * 0.12, 0.35) * Fz;
    if (Math.abs(vl) < 0.4 && Math.abs(vs) < 0.4 && brakeT > 0 && Math.abs(driveT) < 50) { Fx = clamp(-vl * m * 14, -mu * Fz, mu * Fz); Fy = clamp(-vs * m * 14, -mu * Fz, mu * Fz); }
    c.slip[i] = s; c.spinK[i] = kap;
    const gx = wl.nx * Fz + wx * Fx + sx * Fy, gy = wl.ny * Fz + wy * Fx + sy * Fy, gz = wl.nz * Fz + wz * Fx + sz * Fy;
    fx += gx; fy += gy; fz += gz;
    // Part of the side force acts at the roll centre, so the body leans without toppling.
    const lift = S.cg * 0.18;
    const ax = rx + U.x * lift, ay = ry + U.y * lift, az = rz + U.z * lift;
    Tq.x += ay * gz - az * gy; Tq.y += az * gx - ax * gz; Tq.z += ax * gy - ay * gx;
    if (front) align += Fy * (1 - clamp01(Math.abs(sa) * 0.75) * 0.8);
    // Heat from sliding, cooling from air; wear from work done.
    const work = Math.min(1.2e5, (Math.abs(Fx * kap) + Math.abs(Fy * Math.tan(c.sa[i]!))) * ref);
    c.temp[i] = c.temp[i]! + (work * 0.00021 + Fz * Math.abs(vl) * 0.0000046 - (c.temp[i]! - 38) * (0.025 + Math.abs(vl) * 0.0011) - Math.max(0, c.temp[i]! - 112) * 0.22) * dt;
    c.wear[i] = Math.min(1, c.wear[i]! + work * wearing * dt * (c.temp[i]! > 125 ? 2 : 1));
  }
  c.onGround = ground;
  c.ffb = clamp(align / (m * 9), -1.4, 1.4);

  // --- The nose and the path want to turn together. Whatever the body swings more or less than the car's track bends dies down: slowly by itself, so that a tail can come round, and at once with the stability help. ---
  if (ground >= 3 && Math.abs(vF) > 6) {
    const path = ((fx * R.x + fy * R.y + fz * R.z) / m - G * R.y) / vF, M = clamp((-yaw - path) * lerp(S.settle ?? SETTLE.own, SETTLE.help, Math.min(1, as.stability / SETTLE.usual)), -14, 14) * smooth(6, 16, Math.abs(vF)) * m * S.gyr[1] * S.gyr[1];
    Tq.x += U.x * M; Tq.y += U.y * M; Tq.z += U.z * M;
  }
  // --- Stability assist: the body turns as fast as the front tyres can bend the path, no faster, and the tail stays behind. ---
  if (as.stability > 0 && ground >= 3 && vF > 6) {
    const right = -yaw, ask = (steerA - Math.atan2(vR + right * S.a, vF)) / S.peakA, load = (m * G * c.loc.ny + dfF + dfR) / m;
    // What the fronts are asked for, as a yaw rate the tyres can sustain.
    const hold = S.muF * GRIP[c.loc.surface]! * c.grip * load * 0.94 * Math.sign(ask) * tyre(Math.min(1, Math.abs(ask)), 1), want = (hold - G * R.y) / vF;
    const tail = (vR - right * S.b) / vF / S.peakA, over = Math.sign(tail) * Math.max(0, Math.abs(tail) - 0.95);
    // It only ever holds the body back. Turning in is the driver's own work.
    const back = clamp((want - right) * 9 + over * S.peakA * 60, -9, 9), turn = back * right < 0 || over !== 0 ? back * smooth(6, 14, vF) * as.stability : 0, M = -turn * m * S.gyr[1] * S.gyr[1];
    // A tail that is out is caught by braking the wheel outside. That costs speed, which a driver who catches it by hand keeps.
    if (over !== 0) { const F1 = (Math.abs(M) / ((S.tf + S.tr) * 0.5)) * COST.esc; fx -= F.x * F1; fy -= F.y * F1; fz -= F.z * F1; }
    Tq.x += U.x * M; Tq.y += U.y * M; Tq.z += U.z * M;
  }

  // --- Integrate. ---
  const ox = c.v.x, oy = c.v.y, oz = c.v.z;
  c.v.x += (fx / m) * dt; c.v.y += (fy / m) * dt; c.v.z += (fz / m) * dt;
  const accF = ((c.v.x - ox) * F.x + (c.v.y - oy) * F.y + (c.v.z - oz) * F.z) / dt, accR = ((c.v.x - ox) * R.x + (c.v.y - oy) * R.y + (c.v.z - oz) * R.z) / dt;
  c.ax += (accF - c.ax) * Math.min(1, dt * 18); c.ay += (accR - c.ay) * Math.min(1, dt * 18);
  const Ix = m * S.gyr[0] ** 2, Iy = m * S.gyr[1] ** 2, Iz = m * S.gyr[2] ** 2;
  qUnrotate(c.q, Tq.x, Tq.y, Tq.z, L); qUnrotate(c.q, c.w.x, c.w.y, c.w.z, W);
  W.x += ((L.x - (Iz - Iy) * W.y * W.z) / Ix) * dt; W.y += ((L.y - (Ix - Iz) * W.z * W.x) / Iy) * dt; W.z += ((L.z - (Iy - Ix) * W.x * W.y) / Iz) * dt;
  const ad = 1 - 0.12 * dt;
  qRotate(c.q, W.x * ad, W.y * ad, W.z * ad, c.w);
  c.p.x += c.v.x * dt; c.p.y += c.v.y * dt; c.p.z += c.v.z * dt;
  const hw = 0.5 * dt, Q = c.q, qx = Q.x, qy = Q.y, qz = Q.z, qw = Q.w;
  Q.x += hw * (c.w.x * qw + c.w.y * qz - c.w.z * qy); Q.y += hw * (c.w.y * qw + c.w.z * qx - c.w.x * qz);
  Q.z += hw * (c.w.z * qw + c.w.x * qy - c.w.y * qx); Q.w -= hw * (c.w.x * qx + c.w.y * qy + c.w.z * qz);
  qNormalize(Q);

  bodyContacts(c, t, ground);
  let off = 0; for (let i = 0; i < 4; i++) if (d.susp[i]! >= 1) off++; c.wreck = d.engine >= 1 || off > c.spare; c.roof = U.y < 0.1 && c.speed < 2;
}

const cl = newLoc(), cr = v3(), cv = v3();
/** The shell against the ground and the barriers: eight corners of the body box. */
function bodyContacts(c: Vehicle, t: Track, wheelsDown: number): void {
  const S = c.spec, li = c.loc.i;
  const wl0 = Math.min(t.wallL[li]!, t.wallR[li]!);
  const nearWall = Math.abs(c.loc.d) > wl0 - 4.5, tipped = wheelsDown < 3 || c.p.y - c.loc.h > S.cg * 1.8 || c.p.y - c.loc.h < S.cg * 0.72;
  if (t.pit) pitWall(c, t);
  if (!nearWall && !tipped) return;
  let hit = 0, bestDv = 0, hx = 0, hy = 0, hz = 0, hnx = 0, hnz = 0, slide = 0;
  for (let i = 0; i < 8; i++) {
    const lx = (i & 1 ? 1 : -1) * S.hx, ly = (i & 2 ? S.hy : -S.hy * 0.82) + S.boxY - S.cg, lz = (i & 4 ? 1 : -1) * S.hz + S.boxZ;
    qRotate(c.q, lx, ly, lz, cr);
    cl.i = li; locate(t, c.p.x + cr.x, c.p.z + cr.z, cl);
    // Ground.
    const depth = (cl.h - (c.p.y + cr.y)) * cl.ny;
    if (tipped && depth > 0) {
      velAt(c, cr, cv);
      const vn = cv.x * cl.nx + cv.y * cl.ny + cv.z * cl.nz;
      if (vn < 0) {
        const j = (-(1 + (vn < -3 ? 0.18 : 0)) * vn) / invMass(c, cr.x, cr.y, cr.z, cl.nx, cl.ny, cl.nz);
        frictionImpulse(c, cr, cl.nx, cl.ny, cl.nz, vn, j, cl.surface >= 2 && cl.surface < 4 ? 0.7 : 0.38);
        if (-vn > 2.5) report(c, -2, lx, ly, lz, cl.nx, cl.ny, cl.nz, -vn * 0.6, 0);
      }
      const push = Math.min(depth, 0.3) * 0.25;
      c.p.x += cl.nx * push; c.p.y += cl.ny * push; c.p.z += cl.nz * push;
    }
    // Barrier.
    if (!nearWall) continue;
    const right = cl.d > 0, lim = right ? t.wallR[cl.i]! : t.wallL[cl.i]!, pen = Math.abs(cl.d) - lim;
    if (pen <= 0) continue;
    const nx = right ? cl.tz : -cl.tz, nz = right ? -cl.tx : cl.tx;
    velAt(c, cr, cv);
    const vn = cv.x * nx + cv.z * nz;
    if (vn < 0) {
      const im = invMass(c, cr.x, cr.y, cr.z, nx, 0, nz);
      const e = vn < -8 ? 0.12 : 0.05;
      const j = (-(1 + e) * vn) / im;
      frictionImpulse(c, cr, nx, 0, nz, vn, j, 0.22);
      if (-vn > bestDv) { bestDv = -vn; hx = lx; hy = ly; hz = lz; hnx = nx; hnz = nz; slide = Math.abs(cv.x * cl.tx + cv.z * cl.tz); }
      hit++;
    }
    const push = Math.min(pen, 0.5) * 0.35;
    c.p.x += nx * push; c.p.z += nz * push;
  }
  if (hit && bestDv > 0.25) report(c, -1, hx, hy, hz, hnx, 0, hnz, bestDv, slide);
}
/** The wall between the road and the pit lane: a long flat side each way, and a padded post at both ends. */
function pitWall(c: Vehicle, t: Track): void {
  const P = t.pit!, S = c.spec, u = pitU(t, c.loc.s); if (u < P.w0 - 8 || u > P.w1 + 8 || c.p.y - c.loc.h > 1.7) return;
  const o = pitO(t, c.loc.i, c.loc.d) - P.wall; if (Math.abs(o) > S.hz + 1.5) return;
  const side = o >= 0 ? 1 : -1; let best = 0, hx = 0, hy = 0, hz = 0, hnx = 0, hnz = 0, slide = 0, hit = false;
  const push = (nx: number, nz: number, pen: number, lx: number, ly: number, lz: number, slip: number) => {
    velAt(c, cr, cv); const vn = cv.x * nx + cv.z * nz; hit = true;
    if (vn < 0) { frictionImpulse(c, cr, nx, 0, nz, vn, (-(1 + (vn < -8 ? 0.12 : 0.05)) * vn) / invMass(c, cr.x, cr.y, cr.z, nx, 0, nz), 0.22); if (-vn > best) { best = -vn; hx = lx; hy = ly; hz = lz; hnx = nx; hnz = nz; slide = slip; } }
    const k = Math.min(pen, 0.5) * 0.35; c.p.x += nx * k; c.p.z += nz * k;
  };
  // Along the wall: no corner of the car may be past the face the car itself is on.
  if (u > P.w0 && u < P.w1) for (let i = 0; i < 4; i++) {
    const lx = (i & 1 ? 1 : -1) * S.hx, lz = (i & 2 ? 1 : -1) * S.hz + S.boxZ, ly = S.boxY - S.cg; qRotate(c.q, lx, ly, lz, cr); cl.i = c.loc.i; locate(t, c.p.x + cr.x, c.p.z + cr.z, cl);
    const cu = pitU(t, cl.s), pen = WALL_HALF - (pitO(t, cl.i, cl.d) - P.wall) * side; if (pen <= 0 || cu < P.w0 || cu > P.w1) continue;
    const way = side * P.side; push(-cl.tz * way, cl.tx * way, pen, lx, ly, lz, Math.abs(c.vx));
  }
  // The ends: a post against the side of the box.
  for (const end of [P.w0, P.w1]) {
    if (Math.abs(u - end) > S.hz + 1.5) continue; at(t, P.s0 + end, P.side * (t.hw[c.loc.i]! + P.wall), tmpAt); qUnrotate(c.q, tmpAt.x - c.p.x, 0, tmpAt.z - c.p.z, L);
    const px = L.x, pz = L.z, qx = clamp(px, -S.hx, S.hx), qz = clamp(pz, S.boxZ - S.hz, S.boxZ + S.hz), dx = px - qx, dz = pz - qz, dist = len2(dx, dz), r = 0.5; if (dist >= r || dist < 1e-6) continue;
    qRotate(c.q, qx, S.boxY - S.cg, qz, cr); qRotate(c.q, -dx / dist, 0, -dz / dist, W); const l = len2(W.x, W.z) || 1; push(W.x / l, W.z / l, r - dist, qx, S.boxY - S.cg, qz, 0);
  }
  if (hit && best > 0.25) report(c, -1, hx, hy, hz, hnx, 0, hnz, best, slide);
}
export function velAt(c: Vehicle, r: Vec3, out: Vec3): void {
  out.x = c.v.x + c.w.y * r.z - c.w.z * r.y; out.y = c.v.y + c.w.z * r.x - c.w.x * r.z; out.z = c.v.z + c.w.x * r.y - c.w.y * r.x;
}
function frictionImpulse(c: Vehicle, r: Vec3, nx: number, ny: number, nz: number, vn: number, j: number, mu: number): void {
  let tx = cv.x - nx * vn, ty = cv.y - ny * vn, tz = cv.z - nz * vn;
  const vt = len3(tx, ty, tz);
  impulse(c, r.x, r.y, r.z, nx * j, ny * j, nz * j);
  if (vt < 1e-3) return;
  tx /= vt; ty /= vt; tz /= vt;
  const jt = Math.min(mu * j, vt / invMass(c, r.x, r.y, r.z, tx, ty, tz));
  impulse(c, r.x, r.y, r.z, -tx * jt, -ty * jt, -tz * jt);
}

const ln = v3();
/** Records a hit and works out what it broke. n is the world direction of the push on this car. */
export function report(c: Vehicle, other: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, dv: number, slide: number): void {
  qUnrotate(c.q, nx, ny, nz, ln);
  if (c.impacts.length < 12) c.impacts.push({ other, x, y, z, nx: ln.x, ny: ln.y, nz: ln.z, dv, slide });
  const sev = (Math.max(0, dv - 2.5) * 0.04 * c.damageScale) / (0.5 + 0.5 * c.tough);
  if (sev <= 0) return;
  const S = c.spec, d = c.dmg, fz = clamp(-(z - S.boxZ) / S.hz, -1, 1), sx = clamp(x / S.hx, -1, 1);
  const lon = Math.abs(ln.z), lat = Math.abs(ln.x);
  if (fz > 0.2) d.front = Math.min(1, d.front + sev * (0.4 + lon)); if (fz < -0.2) d.rear = Math.min(1, d.rear + sev * (0.4 + lon));
  if (sx > 0) d.right = Math.min(1, d.right + sev * (0.25 + lat)); else d.left = Math.min(1, d.left + sev * (0.25 + lat));
  if (d.front > 0.62) d.wingF = true;
  if (d.rear > 0.68) d.wingR = true;
  const w = (fz > 0 ? 0 : 2) + (sx > 0 ? 1 : 0), near = smooth(0.25, 0.85, Math.abs(fz));
  // Bodywork folds so that the parts behind it don't have to: a wheel takes a proper crash to come off, the engine several.
  const deep = c.damageScale / c.tough;
  if (dv > 8) d.susp[w] = Math.min(1, d.susp[w]! + (dv - 8) * 0.036 * deep * near * (S.openWheel ? 1.15 : 0.9));
  if (dv > 16) d.engine = Math.min(1, d.engine + (dv - 16) * 0.017 * deep * (fz > 0 && !S.openWheel ? lon : 0.6));
}

/**
 * Turns a stick or key direction (-1..1) into a rack position. The front wheels are aimed relative to
 * where the car is actually travelling, up to the slip angle where the tyres grip best, so a slide is
 * met with opposite lock. `help` 0 = raw rack, 1 = full help. Wheels use 0.
 */
export function assistedRack(c: Vehicle, dir: number, help: number): number {
  const S = c.spec;
  if (help <= 0 || c.vx < 3) return dir;
  qRotate(c.q, 0, 1, 0, U);
  const yaw = -(c.w.x * U.x + c.w.y * U.y + c.w.z * U.z);
  // Direction of travel at the front axle, positive to the right.
  const beta = Math.atan2(c.vy + yaw * S.a, Math.max(c.vx, 5));
  // The shorter the car, the slower it may go before full lock is more than its tyres can use.
  const short = Math.sqrt(Math.min(1, (S.a + S.b) / 2.4)), /* Full help stops a little short of the best angle, so nobody pushes wide by holding on. */ maxSlip = S.peakA * lerp(COST.rackOff, COST.rackOn, help), free = smooth(22 * short, 6 * short, c.vx);
  const want = beta * lerp(0.55, 1, help) + dir * lerp(maxSlip, S.steerMax, free);
  const raw = dir * S.steerMax;
  return clamp(lerp(raw, want, help * (1 - free * 0.5)) / S.steerMax, -1, 1);
}
