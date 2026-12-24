/** What people quote about a car, and what the page for the next series says. */
import { expect, it } from "vitest";
import { CARS, GUESTS } from "../src/sim/cars.ts";
import { referenceLap, STAGES } from "../src/sim/career.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { figures, gains, measure } from "../src/sim/figures.ts";

it("the figures are the ones the physics give", () => { const on = getTrack("larkmoor-superspeedway"); for (const id of ["cup", "volt", "proto", "silhouette"]) expect(measure(id, on), id).toEqual(figures(id)); for (const [id, S] of Object.entries({ ...CARS, ...GUESTS })) expect(figures(id).kg).toBe(S.mass); }, 30000);
it("every step up shows at least three things that get better, and nothing that gets worse", () => { for (let i = 0; i < STAGES.length - 1; i++) { const G = gains(i); expect(G.length, STAGES[i + 1]!.name).toBeGreaterThanOrEqual(3); expect(G.length).toBeLessThanOrEqual(4); for (const [name, a, b, , most, , low] of G) { expect(low ? b < a : b > a, `${name}: ${a} to ${b}`).toBe(true); expect(Math.max(a, b), name).toBeLessThanOrEqual(most); } } });
it("nothing sits above the prototype: quicker, stronger, lighter and faster than the Volt, and first on the league's own circuit", () => {
  expect(gains(4).map((g) => g[0])).toEqual(["Lap of Fernhallow", "Power", "Weight", "Top speed"]); expect(figures("proto")).toMatchObject({ hp: 1160, kg: 925 }); expect(figures("proto").top).toBeGreaterThan(360);
  const lap = (car: string) => referenceLap("fernhallow-park", car); for (const car of ["stock", "cup", "gt", "formula", "volt"]) expect(lap("proto"), car).toBeLessThan(lap(car));
});
