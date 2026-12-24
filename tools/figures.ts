/** Drives every car on a flat straight and prints the table kept in src/sim/figures.ts. */
import { CARS, GUESTS } from "../src/sim/cars.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { measure } from "../src/sim/figures.ts";
const on = getTrack("larkmoor-superspeedway");
for (const id of Object.keys({ ...CARS, ...GUESTS })) console.log(`  ${/^\w+$/.test(id) ? id : `"${id}"`}: ${JSON.stringify(measure(id, on)).replace(/"(\w+)":/g, " $1: ").replace(/,/g, ",").replace("{ ", "{ ").replace("}", " }")},`);
console.log("// volt in a race:", JSON.stringify(measure("volt", on, "race")), "with the surge:", JSON.stringify(measure("volt", on, "race", 600 / 450)));
