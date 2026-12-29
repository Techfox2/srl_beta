/** The board while somebody overtakes: who glides from where, and who goes over whom. */
import { expect, it } from "vitest";
import { glides, type Spot } from "../src/client/ui/swap.ts";
const at = (place: number): Spot => ({ x: 0, y: 100 + place * 20, place }), was = (cars: number[]) => new Map(cars.map((c, i) => [c, at(i)])), now = (cars: number[]) => cars.map((car, i) => ({ ...at(i), car, row: i }));
it("two cars change places and nobody else moves", () => { expect(glides(was([7, 3, 9, 5]), now([7, 9, 3, 5]), 20)).toEqual([{ row: 1, dx: 0, dy: 20, way: 1 }, { row: 2, dx: 0, dy: -20, way: -1 }]); });
it("whoever falls through the field goes past everybody, and each of them moves up by one", () => { const g = glides(was([1, 2, 3, 4]), now([2, 3, 4, 1]), 20); expect(g.map((q) => [q.dy, q.way])).toEqual([[20, 1], [20, 1], [20, 1], [-60, -1]]); });
it("a car that was not in the picture comes in from the nearer end, without having gained anything", () => { expect(glides(was([1, 2]), now([5, 1]), 20)).toEqual([{ row: 0, dx: 0, dy: -20, way: 0 }, { row: 1, dx: 0, dy: -20, way: -1 }]); expect(glides(was([1, 2]), now([1, 6]), 20)).toEqual([{ row: 1, dx: 0, dy: 20, way: 0 }]); });
