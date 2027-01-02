/** What the rim of a steering wheel feels from the car, as one number: above 0 turns it clockwise, 1 is all the wheel has. It works on what comes in and nothing else: no browser, no clock, no chance. */
import { clamp, clamp01, lerp, smooth } from "../../sim/math.ts";
import { SURFACE } from "../../sim/track.ts";
import { G, type Vehicle } from "../../sim/vehicle.ts";
import { LOCK } from "../hands.ts";

export interface Feel {
  /** The player's setting, 0 to 1. At 0 there is nothing at all, no damping either. */ strength: number; /** Seconds, from any clock that runs evenly: whatever shakes needs one. */ t: number;
  /** The rim itself. Without it a wheel that nobody holds may begin to swing. */ rim?: Rim; /** How far the wheel turns from lock to lock, degrees. */ range?: number; /** It has passed the test page. */ tried?: boolean;
  /** How hard the last hit was, m/s, dying away afterwards. */ hit?: number; /** How rough the road is here, 0 to 1: a fine shake that stays. */ grain?: number; /** An edge in the road, just now: -1 to 1, above 0 clockwise. */ knock?: number;
}
/** The most for a wheel that hasn't passed the test page yet, and for the test itself: 0.5 Nm on a small Logitech, which one can feel, and 5 Nm on a very strong one with 20, which one hand can hold. */
export const LOW = 0.25;
/**
 * The numbers behind the feel, measured with a driver of the computer on a lap of each car (`tests/wheel-pull.test.ts`).
 * `usual`: what a corner at the best of the tyres asks for in a car that stands on its own weight. `knee`: so far a pull is passed on as it is, and `most` is where it ends, however fast a corner is, so that kerbs and knocks still come through on top.
 * `air`: how much of the weight that the air puts on the front wheels reaches the hands. `mid`: how firm the middle is against the rest. The tyres alone would do nearly everything in the first few degrees, and a wheel that nobody holds would swing there.
 * `gone`: how much of the pull is lost, on top of what the tyres lose themselves, once the front slides.
 * `lead`: seconds, and one picture more. A force is that old before it moves the rim, so the pull is worked out for the place where the rim will be by then. `bend`: how fast the pull grows with the angle, measured over all cars.
 */
export const PULL = { usual: 0.55, knee: 0.5, most: 0.85, air: 0.4, mid: 0.33, gone: 0.45, lead: 0.07, bend: 0.62, kerb: 0.1, grass: 0.09, gravel: 0.13, hit: 0.3, grain: 0.06, knock: 0.22, still: 0.12 } as const;
const RAD = Math.PI / 180, wave = (t: number, hz: number): number => Math.sin(((t * hz) % 1) * 2 * Math.PI);

/**
 * How the rim moves, and whether anybody holds it. A pull that is late by a few hundredths of a second can set a loose wheel swinging, the stronger the wheel the sooner, and a wheel that takes our orders the wrong way round runs to its end.
 * A motor alone speeds a rim up just as its force says, always in the same proportion (`own`). Hands don't keep to that: they hold against a force, or turn where there is none. So whenever it swings, the pull is taken back step by step,
 * and the rim's answer tells who it was. A loose one calms down with it, and is left alone until somebody takes it. Hands go on as before, and get everything back in little more than a second.
 */
export class Rim {
  /** Degrees a second, above 0 clockwise. */ spin = 0; /** The share of the pull that is good for it: 1 as long as all is well. */ calm = 1; /** Seconds between two pictures. */ beat = 1 / 60;
  /** It runs away from the middle exactly as hard as it is told to come back. */ wrong = false;
  private at = NaN; /** The last forces, the newest first, and the one of this picture. */ private sent: number[] = []; private now = 0; /** What the pull is multiplied with, and whether the wheel is still on `LOW`. */ private scale = 1; private weak = false;
  /** Slow copies of the speed and of the force that is acting, and what they have had to do with each other in the last quarter of a second. */ private slow = 0; private force = 0; private both = 0; private speed2 = 0; private force2 = 0;
  /** The last turning point, which way it goes since then, for how long, and how far it had gone before. */ private top = 0; private dir = 0; private since = 0; private wide = 0; private before = 0; /** Swings in a row that a motor could have made. */ private swings = 0;
  /** How fast this wheel's motor speeds up the rim, once that is known: radians a second, every second, at full force. */ private own = 0; /** Seconds that it has looked like hands, and seconds that this counts. */ private hands = 0; private held = 0; /** Seconds of running the wrong way, and knocks against the end. */ private astray = 0; private slams = 0;
  /** What `pull` has asked for in this picture. */
  felt(force: number, scale: number, weak: boolean): void { this.now = force; this.scale = scale; this.weak = weak; }
  /** Once a picture. `deg`: where the rim is, 0 in the middle, above 0 to the right. `dt`: seconds since the last time. */
  turn(deg: number, dt: number): void {
    const v = (deg - this.at) / dt; this.sent.unshift(this.now); if (this.sent.length > 24) this.sent.pop(); this.now = 0;
    /* No rim turns nine times a second: somebody has been away, or it is another wheel. */ if (!(dt > 0) || !(Math.abs(v) < 3200)) { if (Number.isFinite(deg)) this.at = this.top = deg; this.sent.length = 0; this.spin = this.dir = this.slow = this.force = this.both = this.speed2 = this.force2 = 0; return; }
    const was = this.spin; this.at = deg; this.beat += (Math.min(dt, 0.1) - this.beat) * 0.1; this.spin += (v - was) * (1 - Math.exp(-dt / 0.015)); this.since += dt; this.held = Math.max(0, this.held - dt);
    // Before the first proof a force is so weak that no motor can jolt the rim like this. It has hit its end, and what was measured until then is worth nothing.
    if (this.weak && (Math.abs(this.spin - was) * RAD) / dt > 250 + 1000 * Math.max(...this.sent.slice(0, 9).map(Math.abs))) { this.slow = this.spin * RAD; this.both = this.speed2 = this.force2 = 0; if (was * deg > 0 && this.force * deg < 0 && Math.abs(was) > 200) this.slams++; }
    // The force that acts now was asked for a moment ago: about 45 ms on the way out and back, and what our own rounding of the speed costs.
    const w = this.spin * RAD, k = 1 - Math.exp(-dt / 0.03), i = 0.06 / dt, n = Math.floor(i), f = (this.sent[n] ?? 0) * (1 - i + n) + (this.sent[n + 1] ?? 0) * (i - n), up = (w - this.slow) / 0.03, z = Math.exp(-dt / 0.25);
    this.slow += (w - this.slow) * k; this.force += (f - this.force) * k; this.both = this.both * z + up * this.force * (1 - z); this.speed2 = this.speed2 * z + up * up * (1 - z); this.force2 = this.force2 * z + this.force ** 2 * (1 - z);
    /* 1: it speeds up exactly as the force says, -1: exactly the other way. And how strongly, at full force. */ const like = this.both / Math.sqrt(this.speed2 * this.force2 + 1e-9), quick = Math.sqrt(this.speed2 / (this.force2 + 1e-8));
    this.astray = like < -0.93 && quick > 20 && this.force2 > 1e-4 ? this.astray + dt : Math.max(0, this.astray - dt * 0.2); this.slams = Math.max(0, this.slams - dt * 0.4); this.wrong = this.astray > 0.15 || this.slams > 2.5;
    // Three times more or less than the motor can do, for a tenth of a second: hands. Nobody turns a wheel at 1300 degrees a second, though.
    this.hands = this.own && Math.abs(this.spin) < 1300 && (this.speed2 > 36 || this.force2 > Math.max(0.012, 0.08 * this.scale) ** 2) && (quick > this.own * 3 || quick < this.own / 3 || like < 0.2) ? this.hands + dt : 0;
    if (Math.abs(this.spin) >= 1300) this.held = 0; if (this.hands > 0.12) { this.held = 4; this.swings = 0; }
    if (this.calm < 1) this.calm = Math.min(1, this.calm + dt * (this.held ? 3 : this.swings ? 0 : 0.005)); else if (this.held) this.own = 0;
    const long = this.calm < 1 && this.own ? 0.8 : 0.4; if (this.since > long) this.swings = 0;
    if (!this.dir || (deg - this.top) * this.dir > 0) { this.dir ||= Math.sign(deg - this.top); this.top = deg; return; } if (Math.abs(deg - this.top) <= 8) return;
    // It has turned round. A swing that gets smaller by itself needs no help. The third one in a row that doesn't, does.
    const wide = Math.abs(this.top - this.before), grows = wide >= this.wide * 0.8, loose = this.since < long && !this.held && grows ? smooth(0.6, 0.85, like) * smooth(20, 40, quick) : 0; this.before = this.top; this.wide = wide;
    if (loose > 0.05) { this.swings += loose; if (this.swings > 2) { this.own ||= quick; this.calm = Math.max(0.02, this.calm * (1 - 0.4 * loose)); } } else if (grows || this.since >= long) this.swings = 0;
    this.since = 0; this.dir = -this.dir; this.top = deg;
  }
}

/** `force` goes to `ffb.push`, and so do `damp`, how much the wheel itself should resist being turned, 0 to 1, and `wrong`: this wheel seems to turn the other way round. */
export function pull(v: Vehicle, o: Feel): { force: number; damp: number; wrong: boolean } {
  const k = clamp01(o.strength), rim = o.rim; if (!(k > 0)) return { force: 0, damp: 0, wrong: false };
  const S = v.spec, P = PULL, sp = Math.max(0, v.vx), spin = (rim?.spin ?? 0) * RAD, calm = rim?.calm ?? 1, weak = o.tried === false, front = S.b / (S.a + S.b);
  // A wheel that turns less than the car's own steers it more with every degree. So its middle is softer, and it has to look further ahead.
  const gear = Math.max(1, LOCK / Math.max(90, o.range ?? LOCK)), lead = (P.lead + (rim?.beat ?? 1 / 60)) * gear;
  // The tyres push the rim back to the middle: in a right turn `v.ffb` is above 0 and the rim wants to the left. 1 is the most that the front of this car can do on its own weight, wherever the engine sits.
  const own = (S.muF * front * G * 0.51) / 9, press = 1 + (0.6 * S.clF * v.dfMul * sp * sp + v.suck * front) / (S.mass * G * front);
  const x = v.ffb / own / press ** (1 - P.air) + clamp((P.bend * lead * sp * S.steerMax * spin) / (S.a + S.b), -3, 3), a = Math.abs(x), y = a * P.usual * lerp(P.mid / gear, 1, Math.min(1, a));
  const held = y <= P.knee ? y : P.knee + (P.most - P.knee) * Math.tanh((y - P.knee) / (P.most - P.knee)), light = 1 - P.gone * smooth(0.9, 1.4, (v.slip[0]! + v.slip[1]!) / 2);
  // Backwards the tyres would push the rim away from the middle. A car does that too, but no wheel should be thrown to its end in anybody's hands.
  let f = -Math.sign(x) * held * light * smooth(0.5, 5, sp);
  // On the spot a car has no pull. A weak one to the middle says that the wheel is alive.
  f -= P.still * Math.tanh(v.steer * 3) * (1 - smooth(3, 12, v.speed));
  // It never drives a rim that already runs faster than hands follow. Before the first proof nobody knows which way "against it" is, so there it gives way sooner, and in both directions.
  if (weak) f *= 1 - smooth(3, 9, Math.abs(spin)); else if (f * spin > 0) f *= 1 - smooth(6, 14, Math.abs(spin)); f *= calm;
  const on = (s: number): number => ((v.surf[0] === s ? 1 : 0) + (v.surf[1] === s ? 1 : 0)) / 2 * (v.onGround ? 1 : 0), go = smooth(2, 22, v.speed), t = o.t;
  f += go * (on(SURFACE.kerb) * P.kerb * wave(t, 19) + (on(SURFACE.grass) * P.grass + on(SURFACE.gravel) * P.gravel) * (0.6 * wave(t, 7) + 0.4 * wave(t, 11.3)));
  f += P.hit * clamp01(((o.hit ?? 0) - 1.2) / 8) * wave(t, 13) + smooth(0, 4, v.speed) * (P.grain * clamp01(o.grain ?? 0) * (0.6 * wave(t, 23) + 0.4 * wave(t, 17)) + P.knock * clamp(o.knock ?? 0, -1, 1));
  // The faster, the calmer, and on the spot a tyre rubs on the road.
  const wrong = weak && !!rim?.wrong; f = wrong || !Number.isFinite(f) ? 0 : clamp(f, -1, 1) * k; rim?.felt(weak ? LOW * Math.tanh(f / LOW) : f, calm * k, weak);
  const damp = (0.12 + 0.23 * clamp01(v.speed / 80) + 0.25 * (1 - smooth(0, 6, v.speed))) * lerp(0.5, 1, k); return { force: f, damp: Number.isFinite(damp) ? damp : 0, wrong };
}
