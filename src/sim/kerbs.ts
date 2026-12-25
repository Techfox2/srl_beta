/** Kerbs: where they lie, how wide they are, and what comes behind them. One rule for every circuit, with the measures of each real one. */
import { clamp, mod, smooth } from "./math.ts";
import { smoothLoop, type Track, type TrackSpec } from "./track.ts";

/** Metres: at the apex, and on the way out of a corner. Then how wide the strip of painted or artificial ground behind it is, as a part of the kerb itself. */
export type Kerbs = readonly [apex: number, exit: number, rim: number];
const USUAL: Record<TrackSpec["kind"], Kerbs> = { road: [1.9, 2.5, 0.8], street: [0.9, 1.1, 0], oval: [0, 0, 0], kart: [1.3, 1.3, 0] };
/** The real ones, judged by photos of cars standing beside or running over them. */
const REAL: Record<string, Kerbs> = {
  francorchamps: [1.8, 2.5, 0.5], monza: [2.1, 2.8, 0.9], suzuka: [1.5, 2, 1.1], silverstone: [2, 2.8, 1], zandvoort: [1.5, 1.9, 0.7], saopaulo: [1.8, 2.4, 0.9], bathurst: [1.2, 1.4, 0.2], monterey: [1.5, 2, 0.4], spielberg: [2, 2.7, 1], imola: [1.8, 2.4, 0.8],
  lemans: [1.6, 2.1, 0.5], nurburg: [1.9, 2.6, 0.8], hockenheim: [1.9, 2.6, 0.9], austin: [2, 2.7, 1], montreal: [1.5, 1.9, 0.3], melbourne: [1.6, 2.1, 0.4], mugello: [1.9, 2.5, 0.7], portimao: [1.9, 2.6, 0.7], brandshatch: [1.4, 1.8, 0.4], kyalami: [1.8, 2.4, 0.7], sebring: [1.4, 1.8, 0.2], watkins: [1.6, 2, 0.4], elkhart: [1.5, 1.9, 0.4], braselton: [1.6, 2, 0.4], abudhabi: [1.8, 2.4, 1],
  nordschleife: [0.9, 1, 0.2], monza10: [1.2, 1.4, 0.3], daytona: [1.6, 2, 0.3], speedway: [1.8, 2.4, 0.5], concord: [1.8, 2.2, 0.4], klettwitz: [1.7, 2.2, 0.6], loudon: [1.4, 1.7, 0.2],
  jeddah: [1.4, 1.7, 0], baku: [1.1, 1.3, 0], singapore: [1.1, 1.4, 0], lasvegas: [1.2, 1.6, 0], monaco: [0.8, 1, 0], macau: [0.8, 0.9, 0], longbeach: [0.9, 1.1, 0], nuremberg: [0.9, 1.1, 0], pau: [0.7, 0.8, 0],
};
/** What a circuit asks for: its own measures, or what somebody set in the track builder. */
export function measures(spec: TrackSpec): Kerbs { const [a, b, c] = REAL[spec.id] ?? USUAL[spec.kind]; if (spec.kerb === undefined) return [a, b, c]; const [u, e, r] = USUAL[spec.kind]; return u ? [spec.kerb, (spec.kerb * e) / u, r] : [0, 0, 0]; }

export interface Bend { /** Samples: where it begins and ends. */ a: number; b: number; /** 1 to the left, -1 to the right. */ side: 1 | -1; /** Tightest radius, m. */ r: number; /** How far it turns, in radians. */ turn: number }
/** Every stretch where the road bends one way, tighter than `slack` metres and further than a few degrees. */
export function bends(t: Track, slack = 330, least = 0.12): Bend[] {
  const { n, k, ds } = t, lim = 1 / slack, out: Bend[] = []; let from = 0; while (from < n && Math.abs(k[from]!) > lim) from++; if (from === n) return out;
  for (let q = 0; q < n; ) { const i = (from + q) % n; if (Math.abs(k[i]!) <= lim) { q++; continue; } const sg = Math.sign(k[i]!) as 1 | -1, a = from + q; let top = 0, turn = 0; while (q < n && k[(from + q) % n]! * sg > lim) { top = Math.max(top, Math.abs(k[(from + q) % n]!)); turn += Math.abs(k[(from + q) % n]!) * ds; q++; } if (turn >= least) out.push({ a, b: from + q, side: sg, r: 1 / top, turn }); }
  return out;
}
/** Writes strength and width of the kerbs on both sides. The inside is laid from before the apex until well after it, because half the world turns in late. */
export function layKerbs(t: Track): void {
  const [apex, exit, rim] = measures(t.spec), { n, ds, hw, k } = t, W: [Float64Array, Float64Array] = [t.wideL, t.wideR]; t.rim = rim; if (!(apex > 0)) return;
  if (t.spec.kind === "kart") {
    // A kart has hardly any springs, so its kerbs are flatter. They lie wherever the road bends, a little before and a little after it.
    const L = new Float64Array(n), R = new Float64Array(n); for (let i = 0; i < n; i++) { const here = k[i]!, ahead = k[mod(i + Math.round(30 / ds), n)]!, behind = k[mod(i - Math.round(22 / ds), n)]!; L[i] = smooth(0.0045, 0.008, Math.max(here, -ahead * 0.9, -behind * 0.9)); R[i] = smooth(0.0045, 0.008, Math.max(-here, ahead * 0.9, behind * 0.9)); }
    for (const [from, kerb, wide] of [[L, t.kerbL, t.wideL], [R, t.kerbR, t.wideR]] as const) { smoothLoop(from, 4); for (let i = 0; i < n; i++) { kerb[i] = 0.6 * from[i]!; wide[i] = apex * smooth(0.1, 0.5, from[i]!); } } return;
  }
  const lay = (side: 1 | -1, a: number, b: number, w: number): void => { /* side 1 is the left. Both ends run out over eight metres. */ const end = Math.min(8, ((b - a) * ds) / 3) / ds, w0 = side > 0 ? W[0] : W[1]; for (let i = Math.floor(a); i <= Math.ceil(b); i++) { const j = mod(i, n); if (t.bowl[j]) continue; const wall = (side > 0 ? t.wallL : t.wallR)[j]! - hw[j]! - 0.12; w0[j] = Math.max(w0[j]!, Math.min(w * smooth(0, end, i - a) * smooth(0, end, b - i), wall)); } };
  for (const c of bends(t)) {
    const slow = clamp((90 - c.r) / 70, 0, 1), m = (v: number): number => v / ds, long = (c.b - c.a) * ds, wide = 0.9 + 0.25 * slow;
    lay(c.side, c.a - m(10), c.b + m(12 + Math.min(26, c.r * 0.16)), apex * wide);
    lay(c.side === 1 ? -1 : 1, c.a + m(long * (c.turn > 1 ? 0.62 : 0.5)), c.b + m(clamp(24 + c.r * 0.42, 34, 95)), exit);
    if (c.turn > 0.35) lay(c.side === 1 ? -1 : 1, c.a - m(clamp(22 + c.r * 0.25, 28, 60)), c.a + m(Math.min(14, long * 0.25)), apex * 0.85);
  }
  for (let i = 0; i < n; i++) { t.kerbL[i] = smooth(0.2, 0.55, t.wideL[i]!); t.kerbR[i] = smooth(0.2, 0.55, t.wideR[i]!); }
}
