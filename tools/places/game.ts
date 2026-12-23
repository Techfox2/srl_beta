/**
 * What the map scripts need to know from the game itself, for every real circuit, written to out/spec.
 *   node game.ts speeds [circuits]   how fast the quickest cars are at each point: the height fit needs it (make.py)
 *   node game.ts walls [circuits]    where road, barriers and garages are: nothing else may stand there (place.py)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { getLine, getTrack } from "../../src/sim/catalog.ts";
import { GARAGE, pitU } from "../../src/sim/pit.ts";
import { REAL } from "../../src/sim/real.data.ts";
const [what, ...only] = process.argv.slice(2), dir = new URL("out/spec/", import.meta.url), r = (v: number, k = 100) => Math.round(v * k) / k; mkdirSync(dir, { recursive: true });
if (what !== "speeds" && what !== "walls") throw new Error("speeds or walls?");
for (const s of REAL) {
  if (only.length && !only.includes(s.id)) continue; const t = getTrack(s.id);
  if (what === "speeds") {
    const cars = s.kind === "oval" ? ["formula-oval", "stock"] : s.id === "nordschleife" || s.id === "monza10" ? ["gt", "proto"] : ["formula", "gt"], v = new Float64Array(t.n); for (const c of cars) { const l = getLine(t, c); for (let i = 0; i < t.n; i++) v[i] = Math.max(v[i]!, l.v[i]!); }
    writeFileSync(new URL(`${s.id}.v.json`, dir), JSON.stringify(Array.from(v, (x) => r(x, 10)))); continue;
  }
  const P = t.pit, L: number[] = [], R: number[] = [];
  for (let i = 0; i < t.n; i++) { let l = t.wallL[i]!, q = t.wallR[i]!; if (P) { const u = pitU(t, i * t.ds); if (u > P.a - 30 && u < P.c + 36) { const back = t.hw[i]! + P.front + GARAGE + 2; if (P.side > 0) q = Math.max(q, back); else l = Math.max(l, back); } } L.push(r(l)); R.push(r(q)); }
  const all = (a: ArrayLike<number>, k = 100) => Array.from(a, (v) => r(v, k));
  writeFileSync(new URL(`${s.id}.walls.json`, dir), JSON.stringify({ n: t.n, ds: t.ds, x: all(t.px), y: all(t.py), z: all(t.pz), tx: all(t.tx, 1e5), tz: all(t.tz, 1e5), hw: all(t.hw), L, R, pit: P ? { side: P.side, a: P.a, c: P.c, s0: P.s0 } : null }));
}
