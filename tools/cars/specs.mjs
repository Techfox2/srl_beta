/** Writes the wheel positions and sizes the models are built around, straight from the numbers the physics uses. */
import { writeFileSync } from "node:fs";
import { CARS, GUESTS, KART, SAFETY } from "../../src/sim/cars.ts";
const keys = ["a", "b", "tf", "tr", "rf", "rr", "wf", "wr", "cg"];
writeFileSync(new URL("specs.json", import.meta.url), JSON.stringify(Object.fromEntries(Object.entries({ ...CARS, ...GUESTS, kart: KART, safety: SAFETY }).map(([id, c]) => [id, Object.fromEntries(keys.map((k) => [k, c[k]]))])), null, 1) + "\n");
