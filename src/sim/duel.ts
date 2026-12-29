/**
 * What makes a race out of a field of quick drivers: they push when somebody is within reach, look after the car when nobody is, close the door in front of a bend, and stick a nose in where one is left open.
 * All of it is only pace, a lane and a braking point, inside the same grip that everybody has. How often they dare is their nerve, and that grows with the level.
 */
import { clamp, clamp01, mod } from "./math.ts";
import type { Line } from "./line.ts";

/** A bend somebody has to brake for: the only place where a pass can be fought over. */
export interface Bend { /** Where the brakes go on, m. */ from: number; /** Where it is slowest, m. */ apex: number; /** Which side is the inside: -1 left, 1 right. */ inside: number }
const known = new WeakMap<Line, Bend[]>();
/** The bends of a lap that cost at least a tenth of the speed, in the order they come. */
export function bendsOf(L: Line): Bend[] {
  const old = known.get(L); if (old) return old; const out: Bend[] = [], n = L.n, v = L.v; let top = 0; for (let i = 1; i < n; i++) if (v[i]! > v[top]!) top = i;
  // Once round from the fastest place, which is never in the middle of a bend.
  let hi = top, lo = top, down = false;
  for (let q = 1; q <= n; q++) {
    const i = (top + q) % n, x = v[i]!; if (!down) { if (x >= v[hi]! * 0.995) hi = i; else if (x < v[hi]! * 0.9) { down = true; lo = i; } continue; }
    if (x < v[lo]!) lo = i; else if (x > v[lo]! * 1.05 || q === n) { let k = 0; for (let j = -6; j <= 6; j++) k += L.k[mod(lo + j, n)]!; out.push({ from: hi * L.ds, apex: lo * L.ds, inside: k > 0 ? -1 : 1 }); down = false; hi = i; }
  }
  known.set(L, out); return out;
}
/** The bend that is coming, or the one the car is in, and how far it is to the braking point: negative once past it. */
export function ahead(L: Line, s: number, length: number): { i: number; to: number; bend: Bend } | null {
  const B = bendsOf(L); let best = Infinity, at = -1; for (let i = 0; i < B.length; i++) { const d = mod(B[i]!.apex - s, length); if (d < best) { best = d; at = i; } }
  return at < 0 ? null : { i: at, to: best - mod(B[at]!.apex - B[at]!.from, length), bend: B[at]! };
}

export const GUARD = 1, DIVE = 2, ROUND = 3;
/** A driver's head in a fight. */
export interface Duel { /** The bend it has made up its mind about, and what it wants there: nothing, close the door, go down the inside, go round the outside. */ at: number; plan: number; /** Whom it is about. */ foe: number; /** How long it has been stuck behind somebody, s. */ stuck: number; /** For how long it may still carry the speed that a tow gave it, s. */ run: number; /** Good and bad spells, -1 to 1, and when the next one comes. */ form: number; formTo: number; formT: number }
export const newDuel = (): Duel => ({ at: -1, plan: 0, foe: -1, stuck: 0, run: 0, form: 0, formTo: 0, formT: 0 });

/** Seconds to the next car within which somebody can be hunted down. */ const REACH = 3.6;
/**
 * How much faster or slower than their usual pace somebody goes, as a share of it. `front`, `rear`: seconds to the next car they are racing.
 * Whoever sees a car ahead goes after it. Whoever sees nobody looks after the tyres, and so the others come back.
 */
export function urge(d: Duel, nerve: number, steady: number, front: number, rear: number, lap: number): number {
  const hunt = clamp01((REACH - front) / 1.2), alone = clamp01((Math.min(front, rear * 1.4) - 2) / 2);
  // On a lap of a quarter of a minute there is no straight to speak of: there it is the good and the bad spells that decide.
  return hunt * (0.009 + 0.015 * nerve) - alone * 0.011 + d.form * (0.016 + 0.022 * clamp01((1500 - lap) / 700)) * (1.35 - 0.6 * steady);
}
/** Good and bad spells of half a lap to a lap. */
export function spell(d: Duel, rand: () => number, dt: number): void { d.formT -= dt; if (d.formT <= 0) { d.formT = 25 + rand() * 45; d.formTo = rand() * 2 - 1; } d.form += clamp(d.formTo - d.form, -dt * 0.12, dt * 0.12); }
/** Does somebody dare it? The longer they have been stuck behind the same car, the more. */
export const dares = (nerve: number, stuck: number, roll: number): boolean => roll < 0.12 + 0.62 * nerve + Math.min(0.25, stuck * 0.012);
/** Does somebody close the door? */
export const guards = (nerve: number, roll: number): boolean => roll < 0.6 * nerve;
