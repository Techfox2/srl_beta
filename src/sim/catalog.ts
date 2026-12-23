/** Built circuits, cached: the last ones used are kept with their racing lines. */
import { trimFor } from "./cars.ts";
import { makeLine, type Line } from "./line.ts";
import { BUILT_IN } from "./tracks.data.ts";
import { buildTrack, type Track, type TrackSpec } from "./track.ts";

const KEEP = 64, tracks = new Map<string, Track>(), lines = new WeakMap<Track, Map<string, Line>>();
export const trackSpec = (id: string): TrackSpec => { const s = BUILT_IN.find((x) => x.id === id); if (!s) throw new Error(`Unknown track ${id}`); return s; };
export function getTrack(spec: TrackSpec | string): Track {
  const s = typeof spec === "string" ? trackSpec(spec) : spec, key = `${s.id}:${s.nodes.length}:${JSON.stringify(s.nodes[0])}${JSON.stringify(s.nodes.at(-1))}`;
  let t = tracks.get(key);
  if (!t || t.spec !== s) t = buildTrack(s);
  tracks.delete(key); tracks.set(key, t); if (tracks.size > KEEP) tracks.delete(tracks.keys().next().value!);
  return t;
}
export function getLine(t: Track, car: string, wet = false, mode: "race" | "quali" | "practice" = "race"): Line {
  const S = trimFor(car, mode), key = `${car}:${S.cdA}:${wet}`; let of = lines.get(t); if (!of) lines.set(t, (of = new Map()));
  let l = of.get(key);
  if (!l) { l = makeLine(t, S, S.aiGrip, wet ? 0.8 : 1); of.set(key, l); }
  return l;
}
