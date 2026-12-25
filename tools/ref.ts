/** Measures the reference lap for every career and professional round and every licence test and prints the table kept in src/sim/reflaps.ts. */
import { STAGES, referenceLap } from "../src/sim/career.ts";
import { carAt, SERIES } from "../src/sim/pro.ts";
import { tests } from "../src/sim/licence.ts";
const only = process.argv[2], out = new Map<string, number>(), add = (track: string, car: string, wet: boolean) => { const k = `${track}/${car}/${wet}`; if (!out.has(k)) out.set(k, referenceLap(track, car, wet, true)); };
for (const s of STAGES) if (!only || s.id === only) for (const r of s.rounds) add(r.track, r.car, !!r.wet);
/* The lap that the page with the next car shows. */ for (const s of STAGES) if (!only || s.id === only) add("fernhallow-park", s.rounds.at(-1)!.car, false);
for (const t of tests()) if (!only || t.cls === only) add(t.track, t.car, !!t.wet);
for (const s of SERIES) if (!only || s.id === only) for (const [track, time] of s.dates) add(track, carAt(s.id, track), time === "rain");
console.log([...out].map(([k, v]) => `  "${k}": ${v.toFixed(3)},`).join("\n"));
