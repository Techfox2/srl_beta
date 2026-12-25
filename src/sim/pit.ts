/**
 * The pit lane: where it runs, how wide it is, where each box stands, and what a stop does. Worked out from
 * the shape of a circuit, so every track with room beside its start line gets one, built-in or home-made.
 * Along the lane, u is metres since it leaves the road; across it, o is metres from the edge of the road.
 */
import { clamp, loopDiff, mod, smooth } from "./math.ts";
import type { Track } from "./track.ts";

export interface PitLane {
  /** 1 right of the road, -1 left. */ side: 1 | -1;
  /** Where it leaves the road, metres round the lap, and how far it runs until it is back on it. */ s0: number; len: number;
  /** The two speed limit lines and the middle of the first box, as u. */ a: number; c: number; first: number;
  /** Offsets: middle of the pit wall, the driving lane, the boxes, the garage fronts. */ wall: number; lane: number; box: number; front: number;
  /** Where the pit wall starts and ends. */ w0: number; w1: number;
  /** The way through as pairs of u and o, eased from one to the next. */ path: [number, number][];
}
export const BOXES = 21, BOX_GAP = 9, PIT_LIMIT = 80 / 3.6, WALL_HALF = 0.25, GARAGE = 10;
/** Lane from line to line: a car's length before the first box, a few after the last. */
const LANE = 18 + (BOXES - 1) * BOX_GAP + 16;

/** Metres since the pit entry; negative on the way to it. */
export const pitU = (t: Track, s: number): number => { const u = mod(s - t.pit!.s0, t.length); return u <= t.pit!.len ? u : u - t.length; };
/** Metres from the edge of the road on the pit side; negative on the road. */
export const pitO = (t: Track, i: number, d: number): number => d * t.pit!.side - t.hw[i]!;
export function pathO(P: PitLane, u: number): number {
  const k = P.path; if (u <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) { const [u1, o1] = k[i]!; if (u <= u1) { const [u0, o0] = k[i - 1]!; return o0 + (o1 - o0) * smooth(u0, u1, u); } }
  return k[k.length - 1]![1];
}
/** Every driver keeps one box all race; the numbers are spread so that neighbours on the grid are not neighbours here. */
export const boxOf = (car: number): number => (car * 8 + 13) % BOXES;
export const boxU = (P: PitLane, car: number): number => P.first + boxOf(car) * BOX_GAP;
/** Behind the pit wall? */
export const inLane = (t: Track, s: number, i: number, d: number): boolean => { if (!t.pit) return false; const u = pitU(t, s); return u > t.pit.w0 && u < t.pit.w1 && pitO(t, i, d) > t.pit.wall; };

/** Finds the lane's place, or says why there is none. */
export function findPit(t: Track): PitLane | string {
  const want = t.spec.pit, oval = t.spec.kind === "oval", { n, ds, length: L, k } = t, I = (s: number) => mod(Math.round(s / ds), n);
  if (want === "none") return "Switched off.";
  if (L < 1000) return "The lap is shorter than 1000 m.";
  let turn = 0; for (let i = 0; i < n; i++) turn += k[i]!;
  const bent = oval ? 0.0035 : 0.0045, half = L / 2;
  if (Math.abs(k[0]!) > 1 / 90) return "The start line is in a bend.";
  // The straight round the start line: how far back it reaches, and which way the bend before it goes.
  let back = 0; while (back < half && Math.abs(k[I(-back)]!) < bent) back += ds;
  const before = k[I(-back - 6)]!, inside: 1 | -1 = (oval ? turn : before) > 0 ? -1 : 1;
  const sides: (1 | -1)[] = want === "left" ? [-1] : want === "right" ? [1] : [inside, inside === 1 ? -1 : 1]; let why = "";
  // Ovals put the boxes round the line; road circuits start the lane where the last corner lets go.
  const starts: { s: number; a: number }[] = [];
  if (oval) starts.push({ s: clamp(-back + 30, -LANE / 2 - 430, -LANE / 2 - 200), a: -LANE / 2 });
  else { const s = clamp(-back + 30, -450, -60), a = Math.max(100, Math.min(250, -200 - s)); starts.push({ s, a: s + a }); for (const q of [30, -30, 60, -60, 100, -100, 150]) starts.push({ s: s + q, a: s + q + 100 }); }
  for (const side of sides) for (const q of starts) {
    const P = shape(t, side, q.s, q.a, oval, bent); if (typeof P === "string") { why ||= P; continue; }
    return P;
  }
  return why;
}
function shape(t: Track, side: 1 | -1, start: number, line: number, oval: boolean, bent: number): PitLane | string {
  const { n, ds, length: L, k, hw } = t, I = (s: number) => mod(Math.round(s / ds), n), verge = oval ? 6 : 2.2, a = line - start, c = a + LANE, apron = oval ? 3.2 : 3;
  // The way out: road circuits rejoin before the next corner, ovals stay on the apron until the turn is over.
  let far = 0; const end = start + c; while (far < L / 2 && Math.abs(k[I(end + far)]!) < bent) far += ds;
  if (oval) { let calm = 0; while (far < L / 2 && calm < 60) { calm = Math.abs(k[I(end + far)]!) < bent ? calm + ds : 0; far += ds; } far += 10; } else far = clamp(far - 40, 90, 300);
  const len = c + Math.max(90, Math.min(far, L * 0.86 - c)); if (len > L * 0.88) return "The lap is too short for a pit lane.";
  const lane = verge + 2.8, front = verge + 11.4, turnIn = a > 150 ? [[Math.min(70, a - 80), apron], [a - 75, apron]] as [number, number][] : [], hold = Math.max(c + 34, Math.min(c + 64, len - 60));
  const P: PitLane = { side, s0: mod(start, L), len, a, c, first: a + 18, wall: verge, lane, box: verge + 7.2, front, w0: a - 24, w1: c + 18, path: [[0, -1.7], ...turnIn, [a - 12, lane], [c + 14, lane], [hold, apron], [Math.max(hold, len - 70), apron], [len, -1.7]] };
  // Room: not round a tight bend, not up a hill, and nothing else in the way.
  for (let u = a - 40; u < c + 30; u += 4) { const i = I(start + u), kk = k[i]! * -side; if (Math.abs(k[i]!) > 1 / 90 || (kk > 0 && 1 / kk < hw[i]! + front + 30)) return "The road beside the start line bends too much."; if (Math.abs(t.grade[i]!) > 0.06) return "The start straight is too steep."; }
  const deep = front + GARAGE + 2, step = Math.max(1, Math.round(6 / ds));
  for (let u = 0; u < len; u += 8) {
    const i = I(start + u), boxes = u > a - 60 && u < c + 40;
    for (const o of boxes ? [5, 14, deep] : [5, 9]) { const d = side * (hw[i]! + o), x = t.px[i]! - t.tz[i]! * d, z = t.pz[i]! + t.tx[i]! * d; for (let j = 0; j < n; j += step) if (Math.abs(loopDiff(i, j, n)) * ds > 150 && Math.abs(t.px[j]! - x) < 60 && Math.hypot(t.px[j]! - x, t.pz[j]! - z) < hw[j]! + 6) return "Another part of the track is too close to the start line."; }
  }
  return P;
}
/** Moves the barriers to make room and lays the tarmac. Fills `pave`: how far from the road's edge it reaches. */
export function buildPit(t: Track, P: PitLane): void {
  const { n, ds, hw } = t, wall = P.side > 0 ? t.wallR : t.wallL, kerb = P.side > 0 ? t.kerbR : t.kerbL, wide = P.side > 0 ? t.wideR : t.wideL, was = wall.slice(), over = new Float64Array(n);
  const each = (from: number, to: number, f: (i: number, u: number) => void) => { for (let q = Math.ceil(from / ds); q <= to / ds; q++) f(mod(Math.round(P.s0 / ds) + q, n), q * ds); };
  const boxes = (u: number, a: number, b: number, c: number, d: number) => smooth(P.a - a, P.a - b, u) * (1 - smooth(P.c + c, P.c + d, u));
  each(-60, P.len + 60, (i, u) => { const o = u < 0 || u > P.len ? -1.7 : pathO(P, u), b = boxes(u, 120, 55, 30, 95); over[i] = b; wall[i] = Math.max(hw[i]! + o + 3.4, was[i]! + (hw[i]! + P.front - was[i]!) * b); });
  const soft = wall.slice(); for (let p = 0; p < 10; p++) { const c = soft.slice(); each(-60, P.len + 60, (i) => { soft[i] = (c[mod(i - 1, n)]! + 2 * c[i]! + c[(i + 1) % n]!) / 4; }); }
  each(-60, P.len + 60, (i, u) => { wall[i] = over[i]! >= 1 ? hw[i]! + P.front : Math.max(soft[i]!, hw[i]! + (u < 0 || u > P.len ? -1.7 : pathO(P, u)) + 2.8); });
  each(0, P.len, (i, u) => { const b = boxes(u, 60, 20, 10, 60); t.pave[i] = Math.max(0, (pathO(P, u) + 2.4) * (1 - b) + P.front * b); if (t.pave[i]! > 0) kerb[i] = wide[i] = 0; });
  // Elsewhere on the lap, the backs of the garages are in nobody's way.
  const backs: [number, number][] = []; each(P.a - 10, P.c + 20, (i) => { const d = P.side * (hw[i]! + P.front + GARAGE + 1); backs.push([t.px[i]! - t.tz[i]! * d, t.pz[i]! + t.tx[i]! * d]); }); const here = Math.round((P.s0 + (P.a + P.c) / 2) / ds), reach = (P.c - P.a) / 2 + 150;
  for (let i = 0; i < n; i++) { if (Math.abs(loopDiff(i, here, n)) * ds < reach) continue; for (const [x, z] of backs) { const dx = x - t.px[i]!, dz = z - t.pz[i]!; if (Math.abs(dx) > 40 || Math.abs(dz) > 40 || Math.abs(dx * t.tx[i]! + dz * t.tz[i]!) > 4) continue; const d = -t.tz[i]! * dx + t.tx[i]! * dz, w = d > 0 ? t.wallR : t.wallL; w[i] = Math.max(hw[i]! + 0.6, Math.min(w[i]!, Math.abs(d) - 1)); } }
}

/** Tyres: hard, soft, wet. Grip against the hard one, and how fast they go off. */
export const TYRES = [{ name: "Hard", grip: 1, wear: 1 }, { name: "Soft", grip: 1.032, wear: 2.2 }, { name: "Wet", grip: 1, wear: 1 }] as const;
export const HARD = 0, SOFT = 1, WET = 2;
/** What the most worn tyre of a hard set loses in a kilometre of ordinary racing. Measured by driving the calendar. */
const LIFE: Record<string, number> = { stock: 0.0126, cup: 0.0044, gt: 0.0047, "formula-oval": 0.0036, formula: 0.0049, volt: 0.0037, proto: 0.0046 };
/** The league mixes its rubber for the night: when stops are due, a hard set is well worn by the flag however short the race, and a soft one lasts less than half of it. */
export const wearFor = (car: string, km: number, stops: number): number => (stops ? clamp((0.31 * (stops + 1)) / ((LIFE[car] ?? 0.0045) * km), 1, 8) : 1);
/** What a driver may ask for: 0 nothing, otherwise tyre + 1. The Volt has one tread for everything short of a flood. */
export const orders = (wet: boolean, car = ""): number[] => (wet ? [0, WET + 1] : car === "volt" ? [0, HARD + 1] : [0, HARD + 1, SOFT + 1]);
export const tyreName = (car: string, i: number): string => (car === "volt" ? (i === WET ? "Full wet" : "All-weather") : TYRES[i]!.name);

/** Where a car is in its stop: on the road, in the lane, being worked on, on the way out. */
export const ROAD = 0, LANE_IN = 1, SERVICE = 2, LEAVING = 3;
export interface PitStatus {
  /** Asked for: 0 nothing, otherwise tyre + 1. */ want: number;
  at: number;
  /** Seconds of work left; once released, how long the car has waited for a gap. */ t: number;
  /** Seconds the work takes altogether. */ total: number;
  stops: number;
  /** The crew was not told in time. */ late: boolean;
}
export const newPit = (): PitStatus => ({ want: 0, at: ROAD, t: 0, total: 0, stops: 0, late: false });
/** Four wheels, seconds. The Volt's stop also charges the battery. */
const CREW: Record<string, number> = { stock: 5.5, cup: 4.5, gt: 4.5, "formula-oval": 3.4, formula: 2.8, volt: 5, proto: 4.8, zenith: 3.4 };
export const VOLT_CHARGE = 0.12;
interface Hurt { front: number; rear: number; left: number; right: number; susp: readonly number[]; wingF: boolean; wingR: boolean }
export const fixTime = (d: Hurt): number => Math.min(6, (d.front + d.rear + d.left + d.right) * 3) + (d.wingF ? 2 : 0) + (d.wingR ? 2 : 0) + d.susp.reduce((a, x) => a + (x > 0.08 ? 1 + 2 * x : 0), 0);
export const stopTime = (car: string, d: Hurt): number => (CREW[car] ?? 4.5) + fixTime(d);
