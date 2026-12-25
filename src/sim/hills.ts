/** Hills for the track builder. Pure shapes: what a hand pulls up takes its surroundings along, and a whole lap can be given hills at once. */
import { clamp, hashString, mod, rng, smooth } from "./math.ts";
import { buildTrack, LIMITS, type Track, type TrackNode, type TrackSpec } from "./track.ts";

/** How many metres round the lap each node sits, in order. */
export function places(t: Track, nodes: readonly TrackNode[]): number[] {
  const out = [0]; for (let i = 1; i < nodes.length; i++) { const a = nodes[i - 1]!, b = nodes[i]!, from = Math.round(out[i - 1]! / t.ds), to = Math.min(t.n - 1, from + Math.ceil((Math.hypot(a.x - b.x, a.z - b.z) * 2.4) / t.ds) + 6); let best = from, bd = 1e9; for (let k = from; k <= to; k++) { const e = Math.hypot(t.px[k]! - b.x, t.pz[k]! - b.z); if (e < bd) { bd = e; best = k; } } out.push(best * t.ds); } return out;
}
const away = (a: number, b: number, L: number): number => { const d = Math.abs(a - b) % L; return Math.min(d, L - d); };
/** Lifts node i by dy. Everything within `reach` metres of road comes along, less and less with the distance. */
export function raise(nodes: TrackNode[], s: readonly number[], i: number, dy: number, reach: number, L: number): void {
  nodes.forEach((n, j) => { const d = j === i ? 0 : away(s[i]!, s[j]!, L); if (d >= reach && j !== i) return; n.y = clamp(Math.round((n.y + dy * (reach > 0 ? 0.5 + 0.5 * Math.cos((Math.PI * d) / reach) : 1)) * 100) / 100, -100, 300); });
}
/** More nodes where they lie further than `gap` metres apart, without changing the road. `near`: only within so many metres of a place on the lap. Gives back the new list and where each old node went. */
export function closer(t: Track, nodes: readonly TrackNode[], gap: number, near?: { s: number; reach: number }): { nodes: TrackNode[]; moved: number[] } {
  const at = places(t, nodes), out: TrackNode[] = [], moved: number[] = [], r = (v: number, k: number) => Math.round(v * k) / k; let room = LIMITS.nodes - nodes.length;
  nodes.forEach((n, i) => {
    moved.push(out.length); out.push({ ...n }); const a = at[i]!, b = i + 1 < nodes.length ? at[i + 1]! : t.length + at[0]!, m = nodes[(i + 1) % nodes.length]!, more = Math.min(room, Math.ceil((b - a) / gap) - 1); if (more < 1 || (near && Math.min(away(near.s, a, t.length), away(near.s, b % t.length, t.length), away(near.s, ((a + b) / 2) % t.length, t.length)) > near.reach)) return;
    for (let k = 1; k <= more; k++) { const j = Math.floor((a + ((b - a) * k) / (more + 1)) / t.ds) % t.n; out.push({ x: r(t.px[j]!, 10), z: r(t.pz[j]!, 10), y: r(t.py[j]!, 100), b: r((Math.atan(t.bank[j]!) * 180) / Math.PI, 10), w: r(t.hw[j]! * 2, 10), ...(n.o && n.o === m.o ? { o: n.o } : {}), ...(n.m !== undefined && m.m !== undefined ? { m: (n.m + m.m) / 2 } : {}) }); } room -= more;
  }); return { nodes: out, moved };
}
/** Everything higher and lower than it was, measured from the lowest point. */
export function stretch(nodes: TrackNode[], k: number): void { const low = Math.min(...nodes.map((n) => n.y)); for (const n of nodes) n.y = clamp(Math.round((low + (n.y - low) * k) * 100) / 100, -100, 300); }
/** The steepest climb and descent, as parts of one. */
export function steepest(t: Track): { up: number; down: number } { let up = 0, down = 0; for (const g of t.grade) { up = Math.max(up, g); down = Math.max(down, -g); } return { up, down }; }
/** Lays hills over a whole lap: long waves and shorter ones on top, level round the start line, where the pits are. `steep`: the steepest slope of it, 0.12 is twelve per cent. */
export function roll(spec: TrackSpec, seed: number | string, steep = spec.kind === "street" ? 0.075 : 0.12): TrackNode[] {
  if (spec.kind === "oval") return spec.nodes; const flat = buildTrack({ ...spec, nodes: spec.nodes.map((n) => ({ ...n, y: 0 })) }, 4), L = flat.length, r = rng(typeof seed === "number" ? seed : hashString(seed)), waves = Array.from({ length: 7 }, (_, i) => ({ k: Math.max(1, Math.round((L / 1500) * (i + 1) * (0.8 + r() * 0.4))), a: 1 / (i + 1.4), p: r() * Math.PI * 2 }));
  const { nodes } = closer(flat, spec.nodes.map((n) => ({ ...n, y: 0 })), 48), at = places(flat, nodes), calm = (s: number): number => { const d = s > L / 2 ? s - L : s; return d >= 0 ? smooth(260, 560, d) : smooth(200, 440, -d); };
  // On a speedway part the walls stand at the road: it stays level, too.
  const y = (s: number): number => waves.reduce((q, w) => q + w.a * Math.sin((2 * Math.PI * w.k * s) / L + w.p), 0) * calm(mod(s, L)) * (flat.bowl[Math.floor(mod(s, L) / flat.ds) % flat.n] ? 0 : 1); let most = 1e-6; for (let s = 0; s < L; s += 6) most = Math.max(most, Math.abs(y(s + 6) - y(s)) / 6);
  nodes.forEach((n, i) => { n.y = (y(at[i]!) * steep) / most; }); const low = Math.min(...nodes.map((n) => n.y)); for (const n of nodes) n.y = Math.round((n.y - low) * 100) / 100; return nodes;
}
