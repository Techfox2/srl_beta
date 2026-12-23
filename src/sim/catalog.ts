/** Built circuits, cached: tracks and racing lines are worked out once per session. */
import { trimFor } from "./cars.ts";
import { makeLine, type Line } from "./line.ts";
import { BUILT_IN } from "./tracks.data.ts";
import { buildTrack, type Track, type TrackSpec } from "./track.ts";

const tracks = new Map<string, Track>(), lines = new Map<string, Line>();
export const trackSpec = (id: string): TrackSpec => { const s = BUILT_IN.find((x) => x.id === id); if (!s) throw new Error(`Unknown track ${id}`); return s; };
export function getTrack(spec: TrackSpec | string): Track {
  const s = typeof spec === "string" ? trackSpec(spec) : spec, key = `${s.id}:${s.nodes.length}:${JSON.stringify(s.nodes[0])}${JSON.stringify(s.nodes.at(-1))}`;
  let t = tracks.get(key);
  if (!t || t.spec !== s) { t = buildTrack(s); tracks.set(key, t); }
  return t;
}
export function getLine(t: Track, car: string, wet = false, mode: "race" | "quali" | "practice" = "race"): Line {
  const S = trimFor(car, mode), key = `${t.spec.id}:${car}:${S.cdA}:${wet}:${t.length.toFixed(3)}`;
  let l = lines.get(key);
  if (!l) { l = makeLine(t, S, S.aiGrip, wet ? 0.8 : 1); lines.set(key, l); }
  return l;
}
