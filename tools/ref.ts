/** Measures the reference lap for every career and professional round and prints the table kept in src/sim/reflaps.ts. */
import { STAGES, referenceLap } from "../src/sim/career.ts";
import { carAt, SERIES } from "../src/sim/pro.ts";
const only = process.argv[2], out = new Map<string, number>(), add = (track: string, car: string, wet: boolean) => { const k = `${track}/${car}/${wet}`; if (!out.has(k)) out.set(k, referenceLap(track, car, wet, true)); };
for (const s of STAGES) if (!only || s.id === only) for (const r of s.rounds) add(r.track, r.car, !!r.wet);
for (const s of SERIES) if (!only || s.id === only) for (const [track, time] of s.dates) add(track, carAt(s.id, track), time === "rain");
console.log([...out].map(([k, v]) => `  "${k}": ${v.toFixed(3)},`).join("\n"));
