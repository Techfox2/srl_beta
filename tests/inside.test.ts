/** The cockpits and the hands in them, as files. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { openBag } from "../src/client/gfx/bag.ts";
import { CARS } from "../src/sim/cars.ts";

interface Flat { k: string; t: string; g: string; c: number[]; x: number[]; y: number[] }
interface Meta { at: number[]; eye: number[]; grip: number[]; mats: number[][]; flats: Flat[] }
const open = <M>(n: string) => openBag<M>(new Uint8Array(readFileSync(new URL(`../src/client/assets/${n}`, import.meta.url))), n);
const sound = (i: Uint16Array, points: number) => { let top = 0; for (const x of i) top = Math.max(top, x); expect(i.length % 3).toBe(0); expect(top).toBeLessThan(points); };

describe.each(Object.keys(CARS))("the cockpit of the %s", (car) => {
  const load = () => open<Meta>(`inside/${car === "formula-oval" ? "formula" : car}.bin`);
  it("has sound triangles, and every point is made of something", async () => { const b = await load(); for (const g of ["fix", "turn"]) { const n = b.b(`${g}.m`).length; expect(b.f(`${g}.p`).length).toBe(n * 3); sound(b.i(`${g}.i`), n); expect(Math.max(...b.b(`${g}.m`))).toBeLessThan(b.meta.mats.length); } });
  it("puts the wheel in front of the driver, within reach", async () => { const { at, eye, grip } = (await load()).meta; expect(at[0]).toBeCloseTo(eye[0]!, 5); expect(eye[2]! - at[2]!).toBeGreaterThan(0.25); expect(eye[2]! - at[2]!).toBeLessThan(0.6); expect(eye[1]! - at[1]!).toBeGreaterThan(0.12); expect(at[3]).toBeGreaterThan(0.2); expect(grip[0]).toBeGreaterThan(0.1); expect(grip[0]).toBeLessThan(0.2); });
  it("shows revs on lights and everything else on a display, and closed cars have a mirror inside", async () => { const { flats } = (await load()).meta; expect(flats.filter((f) => f.k === "screen" && f.t === "main").length).toBe(1); expect(flats.filter((f) => f.t.startsWith("rev")).length).toBeGreaterThan(8); expect(flats.some((f) => f.k === "mirror")).toBe(!CARS[car]!.openWheel); for (const f of flats) { const dot = f.x[0]! * f.y[0]! + f.x[1]! * f.y[1]! + f.x[2]! * f.y[2]!; expect(Math.abs(dot)).toBeLessThan(1e-5); expect(Math.hypot(...f.x)).toBeGreaterThan(0.001); } });
});
it("the hand closes round the grip and no finger goes through it", async () => {
  const b = await open<{ wrist: number[] }>("people/grip.bin"), p = b.f("h.p"), k = b.b("h.k"); sound(b.i("h.i"), p.length / 3); let near = 0, tips = 0;
  for (let i = 0; i < p.length / 3; i++) { const x = Math.abs(p[i * 3]!) / 0.015, z = Math.abs(p[i * 3 + 2]!) / 0.019, d = ((x ** 2.6 + z ** 2.6) ** (1 / 2.6) - 1) * 0.015; if (Math.abs(p[i * 3 + 1]!) < 0.07) expect(d).toBeGreaterThan(-0.0025); if (d < 0.003) near++; if (k[i * 3 + 2]! > 240 && p[i * 3]! < 0) tips++; }
  expect(near).toBeGreaterThan(300); expect(tips).toBeGreaterThan(50); expect(b.meta.wrist[0]).toBeGreaterThan(0.03);
});
