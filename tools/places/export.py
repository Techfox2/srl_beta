"""Writes all circuits into the game's data file, src/sim/real.data.ts."""
import json, os
from conf import K
HERE = os.path.dirname(os.path.abspath(__file__))
num = lambda v: ("%g" % round(v, 2))
rows = []
for k in K:
    s = json.load(open(f"{HERE}/out/spec/{k}.json"))["spec"]; n = s["nodes"]; flat = ",".join(",".join((num(round(q["x"], 1)), num(round(q["z"], 1)), ("%g" % round(q["y"], 3)), num(q["b"]), num(q["w"]))) for q in n); ex = ",".join(f'{i},{q.get("o", 0)},{num(q["m"]) if "m" in q else -1}' for i, q in enumerate(n) if "o" in q or "m" in q)
    rows.append(f'  [{json.dumps(k)}, {json.dumps(s["name"], ensure_ascii=False)}, {json.dumps(s["kind"])}, {num(s["margin"])}, {json.dumps(s["runoff"])}, {json.dumps(s["theme"]["time"])}, {json.dumps(s["theme"]["setting"])}, {json.dumps(s.get("pit", ""))}, [{flat}], [{ex}]],')
open(f"{HERE}/../../src/sim/real.data.ts", "w").write('''/**
 * Real circuits, named after the places they are in. Written by tools/places, not by hand.
 * The centre lines are derived from OpenStreetMap, © OpenStreetMap contributors, and are available under the
 * Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/). Heights come from open terrain models, see CREDITS.md.
 */
import type { Runoff, TimeOfDay, TrackNode, TrackSpec, TrackTheme } from "./track.ts";
/** id, name, kind, margin, run-off, time of day, setting, pit side, nodes as x z y b w, and marks as node, speedway side, room (-1: the circuit's own). */
type Row = [string, string, TrackSpec["kind"], number, Runoff, TimeOfDay, TrackTheme["setting"], "left" | "right" | "none" | "", number[], number[]];
// biome-ignore format: one line per circuit
const ROWS: Row[] = [
''' + "\n".join(rows) + '''
];
export const REAL: TrackSpec[] = ROWS.map(([id, name, kind, margin, runoff, time, setting, pit, v, e]) => {
  const nodes: TrackNode[] = []; for (let i = 0; i < v.length; i += 5) nodes.push({ x: v[i]!, z: v[i + 1]!, y: v[i + 2]!, b: v[i + 3]!, w: v[i + 4]! });
  for (let i = 0; i < e.length; i += 3) { const n = nodes[e[i]!]!; if (e[i + 1]) n.o = e[i + 1] as 1 | -1; if (e[i + 2]! >= 0) n.m = e[i + 2]!; }
  return { v: 1, id, name, author: "", kind, margin, runoff, theme: { time, setting }, ...(pit ? { pit } : {}), nodes };
});
export const REAL_IDS: ReadonlySet<string> = new Set(REAL.map((t) => t.id));
''')
