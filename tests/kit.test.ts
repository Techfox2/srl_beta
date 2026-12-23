import { describe, expect, it } from "vitest";
import LINES from "../src/client/audio/lines.json";
import { built, EXTRAS, extra, label, nextStep, ready, shelf, STEPS, wheelName, wheelOf, wheelSays, WHOLE } from "../src/client/kit.ts";
import { STAGES } from "../src/sim/career.ts";

describe("the rig", () => {
  it("can be built in the order of its manual", () => { const on: string[] = []; for (const s of STEPS) { expect(nextStep(on)).toBe(s); expect(ready(s, on), s.id).toBe(true); expect(built(on)).toBe(false); on.push(s.id); } expect(nextStep(on)).toBeNull(); expect(built(on)).toBe(true); expect(built(["wheel:gt", ...on, "legs"])).toBe(true); });
  it("has nothing that waits for something that never comes", () => { for (const s of STEPS) if (s.needs) { expect(STEPS.findIndex((q) => q.id === s.needs)).toBeLessThan(STEPS.indexOf(s)); expect(ready(s, [])).toBe(false); } });
  it("tells every part and every place apart", () => { for (const f of ["what", "where", "text"] as const) expect(new Set(STEPS.map((s) => s[f])).size).toBe(STEPS.length); });
  it("brings a new wheel with every series", () => { const all = STAGES.map((_, i) => wheelOf(i)); expect(new Set(all).size).toBe(STAGES.length); for (const w of all) expect(wheelName[w]).toBeTruthy(); for (const w of all.slice(1)) expect(wheelSays[w]).toBeTruthy(); expect(label("wheel:gt")).toBe("The GT wheel"); expect(label("legs")).toBe(extra("legs")!.name); });
  it("sells later parts one series at a time", () => { const k = [...WHOLE]; expect(shelf(extra("legs")!, 0, k, [])).toBe("later"); expect(shelf(extra("legs")!, 2, k, [])).toBe("now"); expect(shelf(extra("legs")!, 2, k, ["legs"])).toBe("coming"); expect(shelf(extra("legs")!, 2, [...k, "legs"], [])).toBe("yours"); expect(EXTRAS.some((x) => x.from === 0)).toBe(true); expect(EXTRAS.every((x) => x.from < STAGES.length)).toBe(true); });
  it("Tilda has noticed everything new on it", () => { for (const id of ["wheel", ...EXTRAS.map((x) => x.id)]) expect(LINES).toHaveProperty(`e_${id}`); });
});
