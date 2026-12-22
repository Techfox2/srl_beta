/** Measures the reference lap for every career round and prints the table kept in src/sim/reflaps.ts. */
import { STAGES, referenceLap } from "../src/sim/career.ts";
const out: string[] = []; const only = process.argv[2]; for (const s of STAGES) if (!only || s.id === only) for (const r of s.rounds) { const k = `${r.track}/${r.car}/${!!r.wet}`; out.push(`  "${k}": ${referenceLap(r.track, r.car, !!r.wet, true).toFixed(3)},`); } console.log(out.join("\n"));
