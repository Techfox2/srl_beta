/** AI drivers. They use the same car, the same tyres and the same controls as the player: no hidden grip. */
import { clamp, clamp01, len2, lerp, loopDiff, mod, qRotate, rng, smooth, v3 } from "./math.ts";
import type { Line } from "./line.ts";
import { boxU, LEAVING, pathO, PIT_LIMIT, pitO, pitU, ROAD, SERVICE, TYRES, type PitLane, type PitStatus } from "./pit.ts";
import { sample, type Track } from "./track.ts";
import { noControls, type Controls, type Vehicle } from "./vehicle.ts";
import type { Special, SpecialZones } from "./special.ts";
import { inZone, VORTEX } from "./special.ts";
import { ahead, dares, DIVE, GUARD, guards, newDuel, ROUND, spell, urge, type Duel } from "./duel.ts";

export interface AiDriver {
  /** 0..1: pace. 1 laps on the limit of the speed profile. */ skill: number;
  /** 0..1: how small a gap they go for. */ nerve: number;
  /** 0..1: how rarely they slip up. */ steady: number;
  rand: () => number;
  off: number; want: number; side: number; hold: number;
  mood: number; moodTo: number; moodT: number; slip: number; out: Controls;
  stuck: number;
  /** Volt: the lap it last thought about the surge, and whether it goes for it. */ lap: number; go: boolean;
  /** What it wants from the cars around it. */ duel: Duel;
}
export const newAi = (seed: number, skill: number, nerve = 0.5, steady = 0.7): AiDriver => ({
  skill, nerve, steady, rand: rng(seed), off: 0, want: 0, side: 0, hold: 0, mood: 0, moodTo: 0, moodT: 0, slip: 0, out: noControls(), stuck: 0, lap: 0, go: false, duel: newDuel(),
});
/** Speed share of the profile a driver of this skill uses. */
export const paceOf = (skill: number): number => 0.85 + 0.15 * skill;

const F = v3(), U = v3();

export interface AiView { track: Track; line: Line; cars: readonly Vehicle[]; sp: readonly Special[]; zones: SpecialZones; ghost: readonly boolean[]; pit: readonly PitStatus[]; time: number; lapsLeft: number; racing: boolean; /** Was put back a moment ago: a ghost for those behind, but not for the cars in front. */ back?: (i: number) => boolean; /** Laps in the race, the lap each car is on, and rain: for the surge. */ laps?: number; lap?: number[]; wet?: boolean; /** Share of the race each car still has ahead of it, where there is a battery to plan. */ left?: number[]; /** While the safety car is out: the most each car may drive. Nobody overtakes then. */ hold?: readonly number[] | undefined; /** In a race of several: how far each car has come, m. Without it nobody fights. */ prog?: readonly number[] | undefined }

/** Rack position that takes the car through a point ahead, leaning on the tyres no further than their peak. Leaves the slide angle in `drift`. */
let drift = 0;
function aim(c: Vehicle, qx: number, qz: number, v: number): number {
  const S = c.spec; qRotate(c.q, 0, 0, -1, F); qRotate(c.q, 0, 1, 0, U);
  const dx = qx - c.p.x, dz = qz - c.p.z, dist = len2(dx, dz) || 1;
  const fl = len2(F.x, F.z) || 1;
  // Positive = target to the right.
  const sin = (F.x * dz - F.z * dx) / (dist * fl), cos = (F.x * dx + F.z * dz) / (dist * fl);
  const alpha = Math.atan2(sin, cos);
  const beta = Math.atan2(c.vy, Math.max(v, 4)); drift = beta;
  const yaw = -(c.w.x * U.x + c.w.y * U.y + c.w.z * U.z);
  const wantYaw = (2 * v * Math.sin(clamp(alpha - beta, -1.2, 1.2))) / dist;
  const front = Math.atan2(c.vy + yaw * S.a, Math.max(v, 4));
  // Slip needed to make that yaw rate, plus damping.
  const lat = wantYaw * v, slipNeed = clamp((lat / (S.muF * 9.81 * (1 + (0.6 * (S.clF + S.clR) * v * v) / (S.mass * 9.81)))) * S.peakA * 0.72, -S.peakA, S.peakA);
  const kin = Math.atan(((S.a + S.b) * wantYaw) / Math.max(v, 4));
  const rack = lerp(kin * 1.2, front + slipNeed + (wantYaw - yaw) * 0.07, clamp01((v - 6) / 10));
  return clamp(clamp(rack, front - S.peakA * 1.15, front + S.peakA * 1.15) / S.steerMax, -1, 1);
}
/** World position of a lateral offset at s, without its height. */
const spot = { x: 0, z: 0 };
function spotAt(t: Track, s: number, d: number): typeof spot {
  const u0 = mod(s, t.length) / t.ds, i0 = Math.floor(u0) % t.n, i1 = (i0 + 1) % t.n, f0 = u0 - Math.floor(u0);
  spot.x = lerp(t.px[i0]!, t.px[i1]!, f0) - lerp(t.tz[i0]!, t.tz[i1]!, f0) * d; spot.z = lerp(t.pz[i0]!, t.pz[i1]!, f0) + lerp(t.tx[i0]!, t.tx[i1]!, f0) * d; return spot;
}

/** Corner speed this car is still good for, against a whole one on new hard tyres: rubber, bent bodywork, lost wings. */
export const fit = (c: Vehicle): number => (1 + (TYRES[c.tyre]!.grip - 1) * 0.5) * (1 - 0.085 * Math.max(c.wear[0]!, c.wear[1]!, c.wear[2]!, c.wear[3]!)) * (1 - 0.12 * c.dmg.front) * (c.dmg.wingF ? 0.94 : 1) * (c.dmg.wingR ? 0.9 : 1);

/** Speed for a lane that follows the road as it is, with no line to open the bend up, and the brakes for the next 70 m. */
export function tight(c: Vehicle, t: Track, s: number, d: number): number {
  const S = c.spec, base = Math.min(S.muF, S.muR) * S.aiGrip * c.grip, df = (0.6 * (S.clF + S.clR)) / S.mass; let v = Infinity;
  for (let q = 0; q < 70; q += 7) {
    const k = sample(t, t.k, s + q), side = Math.sign(k), kk = 1 / Math.max(8, 1 / Math.max(1e-4, Math.abs(k)) + d * side), th = Math.atan(sample(t, t.bank, s + q) * side), co = Math.cos(th), si = Math.sin(th); let top = 1e4;
    // Loaded tyres hold a little less for every newton, and the load depends on the speed: twice round is close enough.
    for (let it = 0, mu = base * 0.94; it < 2; it++) { const n = kk * co - mu * kk * si - mu * df; top = n > 1e-5 ? Math.min(1e4, Math.max(0, 9.81 * (mu * co + si)) / n) : 1e4; mu = base * clamp(1 - 0.069 * (co + top * (df + kk * Math.max(0, si)) / 9.81 - 1), 0.72, 1.05); }
    v = Math.min(v, Math.sqrt(top * 0.97 + 2 * 8 * Math.max(0, q - 4)));
  }
  return v;
}

export function driveAi(ai: AiDriver, me: number, w: AiView, dt: number): Controls {
  const c = w.cars[me]!, t = w.track, L = w.line, S = c.spec, u = ai.out;
  const s = c.loc.s, d = c.loc.d, v = Math.max(0, c.vx);
  // Form comes and goes slowly; an unsteady driver swings further, and sometimes brakes late.
  ai.moodT -= dt;
  if (ai.moodT <= 0) { ai.moodT = 4 + ai.rand() * 8; ai.moodTo = (ai.rand() - 0.5) * 0.03 * (1.4 - ai.steady); if (ai.rand() < 0.05 * (1 - ai.steady) + (ai.duel.plan === GUARD ? 0.07 * (1.25 - ai.steady) : 0)) ai.slip = 0.8; }
  ai.mood += (ai.moodTo - ai.mood) * dt * 0.4; ai.slip = Math.max(0, ai.slip - dt);

  const half = S.hx, hw = t.hw[c.loc.i]!;
  const lineD = sample(t, L.d, s);
  let lo = -hw + half + 0.2, hi = hw - half - 0.2;
  let cap = Infinity, block = -1, blockGap = Infinity; /** Room that is left beside the cars next to it, wherever they are heading. */ let nl = -Infinity, nr = Infinity;
  // Who is next in front and behind, in seconds, among those it races: not somebody a lap up or down.
  const P = w.hold ? undefined : w.prog, D = ai.duel; let front = -1, rear = -1, tf = Infinity, tr = Infinity, lapped = false;
  if (P) for (let j = 0; j < w.cars.length; j++) {
    if (j === me || w.ghost[j] || w.pit[j]!.at !== ROAD) continue; const o = w.cars[j]!, gap = loopDiff(o.loc.s, s, t.length), len = S.hz + o.spec.hz, far = Math.abs(P[j]! - P[me]!) > t.length * 0.5; if (o.vx < 8) continue;
    if (gap > 0) { const q = Math.max(0, gap - len) / Math.max(v, 15); if (!far && q < tf) { tf = q; front = j; } } else { const q = Math.max(0, -gap - len) / Math.max(o.vx, 15); if (far) { if (q < 0.8 && P[j]! > P[me]!) lapped = true; } else if (q < tr) { tr = q; rear = j; } }
  }
  // Out of the tow with everything it gives, as long as the next bend is far enough away. Before the brakes that would end in a boot.
  const bend = P ? ahead(L, s, t.length) : null, chase = !!P && v > 25 && (!bend || bend.to > v * (t.spec.kind === "oval" ? 0.35 : 1.1));
  const k0 = sample(t, L.k, s + v * 0.5), corner = Math.abs(k0) * v * v > 9;
  for (let j = 0; j < w.cars.length; j++) {
    if (j === me || w.ghost[j] || (w.ghost[me] && !w.back?.(me))) continue;
    const o = w.cars[j]!, gap = loopDiff(o.loc.s, s, t.length);
    if (gap < -9 || gap > 90 || Math.abs(o.p.y - c.p.y) > 3) continue;
    const len = S.hz + o.spec.hz, od = o.loc.d, need = half + o.spec.hx + 0.35;
    const ovx = o.v.x * o.loc.tx + o.v.z * o.loc.tz, close = v - ovx;
    if (Math.abs(gap) < len + 1.2 + Math.max(0, close) * 0.25) {
      // Alongside: leave a car's width.
      if (Math.abs(od - d) > 0.9 || Math.abs(gap) < len * 0.7) { if (od > d) hi = Math.min(hi, od - need); else lo = Math.max(lo, od + need); if (P && Math.abs(gap) < len + 0.6) { const to = clamp(o.v.x * -o.loc.tz + o.v.z * o.loc.tx, -3, 3) * 0.3; if (od > d) nr = Math.min(nr, od + Math.min(0, to) - need); else nl = Math.max(nl, od + Math.max(0, to) + need); } }
      else if (gap > 0) cap = Math.min(cap, ovx - 1.5 + (gap - len) * 0.6);
    }
    if (gap > 0) {
      // Never carry more speed than the brakes can lose before the bumper ahead.
      const free = gap - len - 0.6 - v * 0.02 * (1.6 - ai.nerve) - (P && o.ax < -4 ? v * 0.05 : 0);
      // In a fight somebody in front may move over or brake at any time: count with where they will be in a moment.
      const soon = P ? clamp((o.v.x - c.v.x) * -o.loc.tz + (o.v.z - c.v.z) * o.loc.tx, -4, 4) * 0.5 : 0, then = P ? Math.max(0, ovx + Math.min(0, o.ax) * 0.2) : Math.max(0, ovx);
      if (Math.min(Math.abs(od - d), Math.abs(od + soon - d)) < need - 0.25) cap = Math.min(cap, free > 0 ? Math.max(Math.sqrt(then ** 2 + 2 * 7.5 * free), chase && o.ax > -3 ? then + Math.sqrt(2 * (0.9 + 2.3 * ai.nerve) * free) : 0) : Math.max(0, ovx + free * 2.5 - 0.5));
      const stopped = ovx < v * 0.45;
      const reach = stopped ? v * 2.6 : 9 + Math.max(0, close) * 2.4 + v * 0.18;
      if (gap < reach + len && Math.abs(od - (d + (lineD + ai.off - d) * 0.4)) < need + (stopped ? 0.8 : 0.1) && gap < blockGap) { blockGap = gap; block = j; }
    }
  }
  if (lo > hi) { const m = (lo + hi) / 2; lo = m; hi = m; }

  // Behind the safety car the field stays in line, except round somebody who stands there.
  const calm = w.hold; if (calm) { cap = Math.min(cap, calm[me]!); if (block >= 0 && w.cars[block]!.vx > 5) block = -1; }
  ai.hold -= dt;
  if (block >= 0) {
    const o = w.cars[block]!, need = half + o.spec.hx + 0.65, od = o.loc.d, ovx = o.v.x * o.loc.tx + o.v.z * o.loc.tz;
    const roomL = od - need - lo, roomR = hi - (od + need);
    const nextK = sample(t, L.k, s + v * 1.6);
    if (ai.hold <= 0 || (ai.side < 0 ? roomL : roomR) < -0.1) {
      // Prefer the inside of the next corner, then whichever side is open.
      const pref = clamp(nextK * 260, -1.5, 1.5);
      const scoreL = roomL > 0 ? Math.min(roomL, 3) + pref - Math.abs(od - need - d) * 0.25 : -9, scoreR = roomR > 0 ? Math.min(roomR, 3) - pref - Math.abs(od + need - d) * 0.25 : -9;
      ai.side = scoreL < -8 && scoreR < -8 ? 0 : scoreL > scoreR ? -1 : 1;
      if (corner && Math.max(roomL, roomR) < 1.2 - ai.nerve) ai.side = 0;
      ai.hold = 1.2;
    }
    const gapFree = blockGap - S.hz - o.spec.hz, pull = gapFree < 10 + Math.max(0, v - ovx) * (1.1 + (1 - ai.nerve)) || ovx < v * 0.5;
    if (ai.side !== 0 && pull) ai.want = od + ai.side * need - lineD;
    else ai.want *= 1 - dt * 0.8;
  } else ai.want *= 1 - dt * 0.55;

  // --- The fight for the next bend: one decision each, made once, before the brakes. ---
  let late = 0;
  if (P && !calm) {
    // What the tow gave stays with the car for a while after it pulls out. Lifting there would throw the pass away.
    D.run = c.tow > 0.2 || D.plan > GUARD ? 3 : D.run - dt; spell(D, ai.rand, dt); D.stuck = front >= 0 && tf < 0.7 ? (D.foe === front || D.plan ? D.stuck + dt : 0) : 0; const B = bend;
    if (B) {
      if (D.at !== B.i && B.to > 0) {
        D.plan = 0; const o = front >= 0 ? w.cars[front]! : null, need = o ? half + o.spec.hx + 0.35 : 0, io = B.bend.inside;
        if (B.to < v * (tf < 0.3 && v > 30 ? 2.1 : 1.3)) {
          D.at = B.i;
          // Is it on at all? What is left of the gap at the brakes, with the speed there is now and the metres that braking late is worth.
          const zone = mod(B.bend.apex - B.bend.from, t.length) * (t.spec.kind === "oval" ? 0.3 : 1), left = o ? loopDiff(o.loc.s, s, t.length) - S.hz - o.spec.hz - Math.max(0, v - o.vx) * (B.to / Math.max(v, 10)) - Math.min(12, zone * 0.085) * (0.55 + 0.75 * ai.nerve) : Infinity;
          if (o && left < 1.5 + 3 * ai.nerve && dares(ai.nerve, D.stuck, ai.rand())) { const od = o.loc.d, inn = io > 0 ? hi - od - need : od - need - lo, out = io > 0 ? od - need - lo : hi - od - need; D.plan = inn > -0.15 ? DIVE : out > 0.4 && ai.rand() < ai.nerve ? ROUND : 0; }
          D.foe = front;
        } else if (B.to < v * 3 && rear >= 0 && tr < 0.75 && tf > 0.25 && ai.rand() < dt * 1.6 && guards(ai.nerve, ai.rand())) { D.plan = GUARD; D.at = B.i; D.foe = rear; }
      } else if (D.at !== B.i) D.plan = 0;
      if (D.plan === GUARD) {
        // Off the line to the inside, once and early, until the bend itself brings the line there.
        const io = B.bend.inside, deep = (hw - half) * 0.42 * io; if ((tr > 1.4 && B.to > 0) || /* Too late: they are down there already. */ (rear >= 0 && tr < 0.3 && (w.cars[rear]!.loc.d - d) * io > 0.9)) D.plan = 0; else if ((deep - lineD) * io > 0) ai.want = deep - lineD;
      } else if (D.plan) {
        const o = w.cars[D.foe]!, gap = loopDiff(o.loc.s, s, t.length), len = S.hz + o.spec.hz, need = half + o.spec.hx + 0.35, side = D.plan === DIVE ? B.bend.inside : -B.bend.inside, clear = (d - o.loc.d) * side > need - 0.45;
        // The door has closed in the meantime: back in line.
        if (gap < -len || gap > 45 || (!clear && (hw - half - 0.2) - o.loc.d * side < need - 0.3)) { D.plan = 0; ai.want = 0; ai.hold = 0; } else { ai.want = o.loc.d + side * (half + o.spec.hx + 0.6) - lineD; ai.side = side; ai.hold = 0.5; if (clear) late = mod(B.bend.apex - B.bend.from, t.length) * (D.plan === DIVE ? 0.085 : 0.04) * (0.55 + 0.75 * ai.nerve) * (t.spec.kind === "street" ? 0.6 : 1); }
      }
    } else D.plan = 0;
  } else D.plan = 0;

  // The Volt's extra power waits off the line, at the outside of a corner. Every driver picks their own laps for it.
  const x = w.sp[me]!; let zone = NaN;
  if (x.kind === "surge" && w.lap && w.racing && !w.wet && !calm) {
    const z = w.zones.surge, far = mod(z.s0 - s, t.length), lap = w.lap[me]!;
    if (far > 60 && far < 300 && ai.lap !== lap) { ai.lap = lap; ai.go = lap > 1 && ai.rand() < x.count / Math.max(1, (w.laps ?? lap) - lap + 1); }
    if (ai.go && x.count > 0 && !x.active && (far < 130 || inZone(s, z.s0, z.s1))) { const to = clamp(z.d0 > 0 ? z.d0 + 0.8 : z.d1 - 0.8, lo, hi); if (to > z.d0 + 0.1 && to < z.d1 - 0.1) zone = to; }
    // Round the outside the bend is as tight as the road itself: no wide entry, no running out to the wall.
    if (zone === zone || (x.active && Math.abs(ai.off) > 1.5)) for (let q = 0; q < 70; q += 7) { const at = s + q, kr = Math.abs(sample(t, t.k, at)), r = 1 / Math.max(1e-4, kr) + Math.abs(d), vz = Math.sqrt(Math.min(S.muF, S.muR) * 9.81 * 0.9 * c.grip * r); cap = Math.min(cap, Math.sqrt(vz * vz + 2 * 9 * Math.max(0, q - 4))); }
  }
  // The line runs out to the wall by itself: the lane next to it needs room further on as well, and time to get back.
  let left = lo - lineD, right = hi - lineD;
  if (v > 25) for (let q = 0.5; q < 1.9; q += 0.45) { const y = s + v * q, e = sample(t, t.hw, y) - half - 0.2, l = sample(t, L.d, y); right = Math.min(right, Math.max(e - l + 2 * q, lo - lineD)); left = Math.max(left, Math.min(-e - l - 2 * q, hi - lineD)); }
  const goal = clamp(ai.want, left, right);
  const rate = clamp(v * 0.075, 0.6, 4.2);
  const run = v > 35 ? (sample(t, L.d, s + v * 0.5) - lineD) * 2 : 0;
  ai.off += clamp(goal - ai.off, -Math.max(0.3, Math.min(rate, 5 + Math.min(0, run))) * dt, Math.max(0.3, Math.min(rate, 5 - Math.max(0, run))) * dt);

  // --- Steering: chase a point ahead on the path, then lean on the tyres no further than their peak. ---
  const look = 5 + v * 0.3;
  const qs = s + look, ld = sample(t, L.d, qs); let qd = ld + ai.off;
  if (zone === zone) { qd = clamp(zone, d - look * 0.16, d + look * 0.16); ai.off = ai.want = qd - ld; }
  // Weaving keeps the tyres warm.
  if (calm && v > 22 && Math.abs(k0) < 0.002 && Math.abs(ai.off) < 1.5) qd += Math.sin(w.time * 1.9 + me * 1.7) * 1.3;
  // Wheel to wheel the lane counts and not the line, and such a lane is as tight as the road itself.
  if (P && (nl > -Infinity || nr < Infinity)) { const was = qd; qd = nl > nr ? (nl + nr) / 2 : clamp(qd, nl, nr); if (Math.abs(qd - was) > 0.3) cap = Math.min(cap, tight(c, t, s, d)); }
  const hwq = sample(t, t.hw, qs) - half - (nl > -Infinity || nr < Infinity ? 0.6 : 0.15);
  const q = spotAt(t, qs, clamp(qd, -hwq, hwq));
  u.steer = aim(c, q.x, q.z, v);
  const beta = drift;

  // --- Pedals. ---
  // Behind somebody the wings hold less. How much that matters depends on how much of the grip comes from them at this speed: next to nothing in a slow bend.
  const press = ((0.6 * (S.clF + S.clR)) / S.mass) * v * v, air = c.dirty * S.dirty * 0.42 * (press / (9.81 + press));
  const pace = (paceOf(ai.skill) + ai.mood + (P ? Math.min(urge(D, ai.nerve, ai.steady, tf, tr, t.length), Math.max(0, (t.spec.kind === "street" ? 0.965 : 1.002) - paceOf(ai.skill))) - (lapped ? 0.02 : 0) : 0)) * (ai.slip > 0 ? 1.05 : 1) * fit(c) * (1 - air);
  // With a boost or a tow only the corners set the limit, not what the engine usually manages.
  const vs = sample(t, x.active || c.tow > 0.2 || (D.run > 0 && v > 30 && (t.bowl[c.loc.i] || Math.abs(k0) < 0.004)) ? L.m : L.v, s + v * 0.1 - Math.min(late, 12)) * pace;
  // Fans that suck the car down are worth a little more speed in the bend.
  let target = Math.min(x.kind === "vortex" && x.active && Math.abs(k0) > 0.002 ? vs * (1 + (0.05 * c.suck) / VORTEX.pull) : vs, cap);
  const offRoad = Math.abs(d) > hw + 0.5;
  if (offRoad) target = Math.min(target, 28);
  // Off the ideal line the corner is tighter.
  if (corner) target *= 1 - Math.min(0.06, Math.abs(ai.off) * 0.007);
  // Running wide with the fronts already past their peak: only less speed will bring it back.
  const wide = (lineD + ai.off - d) * Math.sign(k0) * -1;
  // The tyres share their grip between turning and slowing down: what the bend takes, the brakes cannot have.
  const used = Math.min(1, Math.abs(c.ay) / (Math.min(S.muF, S.muR) * (9.81 + (0.6 * (S.clF + S.clR) * v * v) / S.mass)));
  // Unless it is much too fast: then slower and wide beats faster and wide.
  let most = 0.12 + Math.sqrt(1 - used * used) + Math.max(0, v / Math.max(vs, 4) - 1.02) * 5;
  if (corner && wide > 0.35) { target = Math.min(target, vs * (1 - Math.min(0.1, (wide - 0.35) * 0.05))); if (v < vs * 1.03) most = Math.min(most, 0.2); }
  // Also on the way out, where the bend is nearly over but the car still slides towards the wall.
  if ((corner || Math.abs(c.vy) > 1.5) && Math.max(c.slip[0]!, c.slip[1]!) > 1.06) target = Math.min(target, v - 0.2);
  const err = target - v;
  if (err < -0.4) { u.throttle = 0; u.brake = cap < vs ? (calm && cap >= calm[me]! ? clamp(-err * 0.09, 0, 0.5) : clamp01(-err * 0.5)) : Math.min(clamp01(-err * 0.28), most); }
  else { u.brake = 0; u.throttle = clamp01(0.35 + err * 0.6); } stand(u, v);
  const slide = Math.abs(beta) > 0.14;
  if (slide && v > 8) u.throttle *= 0.4;
  u.up = u.down = false; u.hand = 0;

  // --- The series' special. ---
  const straight = Math.abs(k0) < 0.003, chasing = block >= 0 || c.tow > 0.2;
  switch (x.kind) {
    case "slingshot": u.boost = x.charge > 0.7 && straight && ai.side !== 0 && block >= 0 && !x.active && !x.held; break;
    case "push": u.boost = x.ready && straight && u.throttle > 0.9 && (chasing || w.lapsLeft <= x.count) && !x.held; break;
    case "redline": u.boost = straight && u.throttle > 0.95 && x.charge < 0.55 + 0.35 * ai.nerve; break;
    case "drs": u.boost = x.ready && !x.held; break;
    case "override": u.boost = x.ready && straight && u.throttle > 0.9; break;
    // Out of the slow corners first: there it saves the most time. On a long straight only with a full battery, or to get past somebody.
    case "hybrid": u.boost = x.ready && Math.abs(k0) < 0.007 && u.throttle > 0.95 && x.charge > (chasing ? 0.05 : x.active ? (v < 78 ? 0.04 : 0.5) : v < 62 ? 0.12 : 0.8); break;
    // In every corner that asks for more than the wings give, slow ones first, and to stop for one.
    case "vortex": u.boost = x.ready && (Math.abs(c.ay) > 13 || (Math.abs(k0) > 0.006 && v < 62) || (u.brake > 0.5 && x.charge > 0.5)); break;
    case "surge": {
      u.boost = false;
      // Lift early when the battery is behind schedule: the more is missing, the sooner before the corner.
      const left = w.left?.[me] ?? 0, short = left + 0.012 - x.energy;
      if (w.racing && left > 0.015 && short > 0 && v > 18 && sample(t, L.v, s + v * Math.min(2.4, 0.25 + short * 45)) * pace < v - 0.8) u.throttle = 0;
      break;
    }
  }
  return u;
}

/** Slowing down a pit-bound car counts on, m/s². Two of them often arrive side by side, with a wall ahead, so it leaves something in hand. */
const easy = (c: Vehicle): number => Math.min(c.spec.muF, c.spec.muR) * 9.81 * 0.52 * c.grip;
/** Is this car on its way into, through or out of the pits? */
export function pitting(me: number, w: AiView): boolean {
  const P = w.track.pit, q = w.pit[me]!; if (!P) return false; if (q.at !== ROAD) return true; if (!q.want) return false;
  const c = w.cars[me]!, u = pitU(w.track, c.loc.s), v = Math.max(0, c.vx), o = pitO(w.track, c.loc.i, c.loc.d);
  return u < 0 ? u > -Math.max(170, (v * v - PIT_LIMIT ** 2) / (2 * easy(c)) + 40 - P.a) : u < P.w0 ? o > -6 : u < P.a + 30 && o > P.wall;
}
/** Way through the lane for one car: past the boxes, or into its own and out again. */
const wayO = (P: PitLane, u: number, box: number, stop: boolean, away: boolean): number => { const o = pathO(P, u); return u <= box ? (stop ? lerp(o, P.box, smooth(box - 25, box - 9, u)) : o) : stop || away ? lerp(P.box, o, smooth(box + 6, box + 20, u)) : o; };
/** A foot hard on the brake of a car that stands asks for reverse, and nobody here ever wants that. */
const stand = (u: Controls, v: number): void => { if (v < 2.5) u.brake = Math.min(u.brake, 0.5); };
/**
 * Drives a car from the approach to the pits until it is back on the road: for the AI, and for players who
 * leave the pit lane to the car. Looks only at the state of the race, so client and server agree on it.
 */
export function drivePit(me: number, w: AiView, u: Controls): Controls {
  const c = w.cars[me]!, t = w.track, P = t.pit!, q = w.pit[me]!, S = c.spec, s = c.loc.s, d = c.loc.d, v = Math.max(0, c.vx), at = pitU(t, s), o = pitO(t, c.loc.i, d), box = boxU(P, me);
  const stop = q.want > 0 && q.at < SERVICE && at < box + 4, away = q.at >= SERVICE; let cap = Infinity, lo = -Infinity, hi = Infinity; /** Speed of somebody on the side where the pits are. */ let shut = Infinity;
  // Others: in the lane keep a gap to the car ahead; on the road leave room beside, brake for a bumper.
  for (let j = 0; j < w.cars.length; j++) {
    if (j === me) continue; const e = w.cars[j]!, gap = loopDiff(e.loc.s, s, t.length), len = S.hz + e.spec.hz; if (gap < -9 || gap > 90) continue; const ev = e.v.x * e.loc.tx + e.v.z * e.loc.tz;
    if (w.pit[j]!.at !== ROAD && q.at !== ROAD) { if (w.pit[j]!.at !== SERVICE && gap > 0 && at > P.a - 60 && at < P.c && Math.abs(pitO(t, e.loc.i, e.loc.d) - P.lane) < 2.4 && Math.abs(o - P.lane) < 3) cap = Math.min(cap, Math.max(0, ev + (gap - len - 3) * 0.9)); continue; }
    if (w.ghost[j] || w.ghost[me] || Math.abs(e.p.y - c.p.y) > 3) continue; const need = S.hx + e.spec.hx + 0.35, od = e.loc.d;
    if (Math.abs(gap) < len + 1.2 + Math.max(0, v - ev) * 0.25 && (Math.abs(od - d) > 0.9 || Math.abs(gap) < len * 0.7)) { if (od > d) hi = Math.min(hi, od - need); else lo = Math.max(lo, od + need); if ((od - d) * P.side > 0) shut = Math.min(shut, ev); }
    if (gap > 0 && Math.abs(od - d) < need - 0.25) { const free = gap - len - 1 - v * 0.02; cap = Math.min(cap, free > 0 ? Math.sqrt(Math.max(0, ev) ** 2 + 14 * free) : Math.max(0, ev + free * 2.5 - 0.5)); }
  }
  // The way: over to the edge of the road, through the lane, back out.
  const way = (x: number): number => { const a = pitU(t, x), edge = P.side * (sample(t, t.hw, x) + (a < 0 ? -1.7 : wayO(P, a, box, stop, away))); return a < 0 ? lerp(sample(t, w.line.d, x), edge, smooth(-170, -25, a)) : edge; };
  const look = 4 + v * 0.32, m = look * clamp(4.6 / Math.max(v, 1), 0.06, 0.6), g = way(s + look); let to = d + clamp(g - d, -m, m); if (lo <= hi) to = clamp(to, lo, hi);
  // Wheel to wheel with somebody on the way in: let them go and tuck in behind, or the entry is gone.
  if (at < P.w0 && shut < Infinity && (g - to) * P.side > 0.4) cap = Math.min(cap, Math.max(12, shut - 4));
  const h = spotAt(t, s + look, to); u.steer = aim(c, h.x, h.z, v);
  // Speed: what the way allows further on, the limit line, the box.
  let target = Math.min(cap, sample(t, w.line.v, s) * 0.99 * fit(c)); const dec = easy(c), mu = Math.min(S.muF, S.muR) * 0.86 * c.grip;
  for (let x = 0; x < 130; x += 13) { const y = s + x, a = pitU(t, y), i = Math.floor(mod(y, t.length) / t.ds) % t.n, k = t.k[i]!, D = way(y), over = Math.max(0, Math.abs(D) - t.hw[i]!), kk = k / Math.max(0.2, 1 + k * D); if (Math.abs(kk) < 1e-3) continue; const b = t.bank[i]! * Math.sign(k) * Math.exp(-over / 5), g1 = mu * (over > 0 ? 0.93 : 1), lim = (9.81 * (g1 + b)) / (Math.abs(kk) * Math.max(0.2, 1 - g1 * b)); void a; target = Math.min(target, Math.sqrt(lim + 2 * dec * 0.8 * x)); }
  if (at < P.a) target = Math.min(target, Math.sqrt(PIT_LIMIT ** 2 + 2 * dec * Math.max(0, P.a - 5 - at)) - 0.4); else if (at < P.c + 1) target = Math.min(target, PIT_LIMIT - 0.3);
  let hold = 0; const left = box - at, bite = S.brake / (S.rf * S.mass);
  if (at < P.a && v > PIT_LIMIT) { const need = (v * v - PIT_LIMIT ** 2) / (2 * Math.max(1, P.a - 6 - at)); if (need > dec * 0.85) hold = clamp01(need / bite); }
  if (stop) { target = Math.min(target, Math.sqrt(2 * 4.2 * Math.max(0, left)) + 0.15); if (left < 0.25) hold = 1; else if (left < 60) hold = Math.max(hold, clamp01(((v * v) / (2 * Math.max(0.2, left)) - 2.6) / bite)); }
  // Released: wait for a gap in the lane, not for ever.
  if (q.at === LEAVING && left > -1.5 && v < 1 && q.t < 2.6) for (let j = 0; j < w.cars.length; j++) { const e = w.cars[j]!, p = w.pit[j]!; if (j === me || p.at === ROAD || p.at === SERVICE || e.vx < 3) continue; const gap = loopDiff(e.loc.s, s, t.length); if (gap > -26 && gap < 8 && Math.abs(pitO(t, e.loc.i, e.loc.d) - P.lane) < 2.4) hold = 1; }
  const err = target - v; u.throttle = 0; u.brake = 0; if (hold > 0.02) u.brake = hold; else if (err < -0.4) u.brake = clamp01(-err * 0.3); else u.throttle = clamp01((v < PIT_LIMIT + 2 ? 0.22 : 0.35) + err * (v < PIT_LIMIT + 2 ? 0.3 : 0.6));
  if (Math.abs(drift) > 0.14 && v > 8) u.throttle *= 0.4;
  u.boost = u.up = u.down = false; u.hand = 0; stand(u, v); return u;
}
