/**
 * How the road feels at a place. The patches one sees on it are paint: the shader in gfx/world.ts throws dice for every field of 23 by 3.6 metres.
 * Here the same dice are thrown once more, so that a hand feels an edge exactly where the eye sees it. The physics knows nothing about any of this, and no lap time depends on it.
 */
import { clamp, loopDiff, qRotate, v3 } from "../../sim/math.ts";
import { locate, newLoc, SURFACE, type Realm, type Track, type TrackSpec } from "../../sim/track.ts";
import type { Vehicle } from "../../sim/vehicle.ts";

/** One field of tarmac, metres along the lap and across it. The same numbers stand in the road's shader. */
export const FIELD = { long: 23, wide: 3.6 } as const;
const f = Math.fround, part = (x: number): number => f(x - Math.floor(x)), K = f(0.1031), O = f(33.33), PATCH = f(0.86), DARK = f(0.95);
/** `h21` of gfx/shade.ts, rounded after every step like a graphics chip does it. It ends with numbers in the thousands and keeps only what is behind the point, so in the usual precision of this language every eighth patch would lie somewhere else. */
export function h21(x: number, y: number): number {
  const q = part(f(x * K)), r = part(f(y * K)), a = f(r + O), b = f(q + O), e = f(f(f(q * a) + f(r * b)) + f(q * b)), u = f(q + e);
  return part(f(f(u + f(r + e)) * u));
}
/** What lies on a field: 0 the old road, 1 a patch, 2 a dark one. */
export function patch(i: number, j: number): 0 | 1 | 2 { const p = h21(i, j); return p > DARK ? 2 : p >= PATCH ? 1 : 0; }
/** The same for a place, in metres round the lap and to the right of the middle. */
export const patchAt = (s: number, d: number): 0 | 1 | 2 => patch(Math.floor(s / FIELD.long), Math.floor(d / FIELD.wide));

/** Roads whose fame a track says nothing about: 1 is the roughest there is. */
const FAMOUS = new Map([["nordschleife", 1], /* Old concrete of an airfield. */ ["sebring", 0.85], /* With the banking of its time. */ ["monza10", 0.7]]);
/** Places that exist nowhere. Most were built yesterday, by somebody with money. */
const UNREAL: Record<Realm, number> = { islands: 0.12, magma: 0.45, abyss: 0.12, heights: 0.15, glacier: 0.25, lunar: 0.3, orbit: 0.08, isles: 0.25, fjord: 0.35, piste: 0.45 };
/**
 * How rough a circuit is, 0 to 1. Streets carry buses the rest of the year, and the narrow ones are the old ones. Elsewhere the room beside the road tells its age: a barrier close by and grass
 * in front of it mean a country road that became a circuit, wide run-off areas a place that was built for racing, and tarmac in them the newest of all. That also fits what players build.
 */
export function roughness(q: TrackSpec): number {
  const known = FAMOUS.get(q.id) ?? (q.theme.realm && UNREAL[q.theme.realm]); if (known !== undefined) return known; if (q.kind === "kart") return 0.4; if (q.kind === "oval") return 0.3;
  if (q.kind === "street") { let w = 0; for (const n of q.nodes) w += n.w; return clamp(1.3 - (0.045 * w) / Math.max(1, q.nodes.length), 0.5, 0.9); }
  return clamp(0.6 - 0.035 * q.margin + (q.runoff === "grass" ? 0.12 : q.runoff === "tarmac" ? -0.06 : 0), 0.08, 0.75);
}

/** How hard one wheel knocks at an edge: at a patch, a dark one, and at the seam between two of them. The rim hangs on the front wheels, the rear ones are only an echo. */
const EDGE = [0, 0.8, 1] as const, SEAM = 0.45, FRONT = 0.62, REAR = 0.25, /** Along an edge a tyre climbs on slowly. */ SIDEWAYS = 0.6;
/** Half a tyre: it has changed the field once all of it is across. Without this a car that follows an edge would rattle. */
const OVER = 0.15;
/** Seconds until a knock has faded to a third. */
const FADE = 0.035;
/** The grain on the old road, on a patch and on a dark one, at full speed on the roughest road. */
const GRAIN = [0.35, 0.6, 0.75] as const;
/** From here on, m/s, a knock and the grain grow no more. */
const FULL = 50;

export interface Felt { /** A push at the rim, -1 to 1: above 0 clockwise, to the right. It comes at once and fades. */ knock: number; /** The fine shaking of the surface, 0 to 1. How strong it is, not a wave. */ grain: number }
/** Where a wheel was in the last picture. */ interface Tyre { i: number; j: number; s: number; d: number; on: boolean; is: 0 | 1 | 2 }
const H = v3();

/** What one car feels of the road under it. Ask once per picture. */
export class Ground {
  /** How rough this circuit is, 0 to 1. */ readonly rough: number; readonly track: Track; private readonly out: Felt = { knock: 0, grain: 0 }; private readonly loc = newLoc();
  private readonly was: Tyre[] = Array.from({ length: 4 }, () => ({ i: 0, j: 0, s: 0, d: 0, on: false, is: 0 as const }));
  constructor(track: Track) { this.track = track; this.rough = roughness(track.spec); }
  /** `dt`: seconds since the last call. The answer is the same object every time. */
  feel(v: Vehicle, dt: number): Felt {
    const o = this.out, S = v.spec, W = this.was, L = this.loc, sp = v.roof || !(v.speed > 1) ? 0 : Math.min(1, (v.speed - 1) / (FULL - 1)); o.knock *= Math.exp(-dt / FADE); if (Math.abs(o.knock) < 0.004) o.knock = 0;
    /* Nobody gets further than this between two pictures, unless somebody has put the car down somewhere else. */ const reach = 1.5 + 2 * v.speed * Math.min(dt, 0.25), hard = this.rough * Math.sqrt(sp); let g = 0;
    for (let k = 0; k < 4; k++) {
      const w = W[k]!, front = k < 2, side = k & 1 ? 1 : -1; if (v.roof || v.load[k]! <= 0 || v.dmg.susp[k]! >= 1) { w.on = false; continue; }
      qRotate(v.q, side * (front ? S.tf : S.tr), 0, front ? -S.a : S.b, H); L.i = v.loc.i; locate(this.track, v.p.x + H.x, v.p.z + H.z, L);
      const road = L.surface === SURFACE.road; if (road && w.on && Math.abs(loopDiff(L.s, w.s, this.track.length)) + Math.abs(L.d - w.d) < reach) this.roll(w, L.s, L.d, v.loc.d, side, hard * (front ? FRONT : REAR)); else { w.s = L.s; w.d = L.d; w.i = Math.floor(L.s / FIELD.long); w.j = Math.floor(L.d / FIELD.wide); w.is = road ? patch(w.i, w.j) : 0; w.on = road; }
      if (road || L.surface === SURFACE.tarmac) g += GRAIN[w.is] * (front ? 0.3 : 0.2);
    }
    o.grain = g * this.rough * sp; return o;
  }
  /** Follows a wheel from where it was to where it is, edge by edge in the right order, however far that was. */
  private roll(w: Tyre, s: number, d: number, mid: number, side: number, hard: number): void {
    const len = this.track.length, go = loopDiff(s, w.s, len), drift = d - w.d; let lap = 0;
    for (let n = 0; n < 12; n++) {
      // Shares of the way until the next edge ahead and the next one beside. The last field before the start line is shorter.
      const a = go === 0 ? 2 : ((go > 0 ? Math.min((w.i + 1) * FIELD.long, len) : w.i * FIELD.long) + lap - w.s) / go, b = drift === 0 ? 2 : ((drift > 0 ? (w.j + 1) * FIELD.wide + OVER : w.j * FIELD.wide - OVER) - w.d) / drift; if (a > 1 && b > 1) break;
      const across = b < a, old = w.is; if (across) w.j += drift > 0 ? 1 : -1; else if (go > 0) { w.i++; if (w.i * FIELD.long >= len) { w.i = 0; lap += len; } } else if (--w.i < 0) { w.i = Math.ceil(len / FIELD.long) - 1; lap -= len; }
      w.is = patch(w.i, w.j); if (old || w.is) this.hit(across ? side : (w.j + 0.5) * FIELD.wide < mid ? -1 : 1, hard * (old && w.is ? SEAM : EDGE[old || w.is]) * (across ? SIDEWAYS : 1));
    }
    w.s = s; w.d = d;
  }
  /**
   * An edge holds a wheel back for a moment. The tyre stands outside the point it turns round, so a knock on the left pulls the rim to the left (below 0), one on the right to the right.
   * An edge that both wheels meet would cancel itself out and be felt by nobody: there the side counts on which more of the patch lies, and both add up. Of two opposite ones the harder one stays.
   */
  private hit(side: number, k: number): void { const o = this.out; if (o.knock * side >= 0) o.knock = clamp(o.knock + side * k, -1, 1); else if (k > Math.abs(o.knock)) o.knock = side * k; }
}
