/** The cockpits and the hands in them, as files. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { openBag } from "../src/client/gfx/bag.ts";
import { CARS, GUESTS } from "../src/sim/cars.ts";

interface Flat { k: string; t: string; g: string; c: number[]; x: number[]; y: number[] }
interface Meta { at: number[]; box?: number[]; eye: number[]; grip: number[]; mats: number[][]; flats: Flat[] }
const open = <M>(n: string) => openBag<M>(new Uint8Array(readFileSync(new URL(`../src/client/assets/${n}`, import.meta.url))), n);
const sound = (i: Uint16Array, points: number) => { let top = 0; for (const x of i) top = Math.max(top, x); expect(i.length % 3).toBe(0); expect(top).toBeLessThan(points); };

describe.each([...Object.keys({ ...CARS, ...GUESTS }), "kart"])("the cockpit of the %s", (car) => {
  const load = () => open<Meta>(`inside/${car === "formula-oval" ? "formula" : car}.bin`);
  it("has sound triangles, and every point is made of something", async () => { const b = await load(); for (const g of ["fix", "turn"]) { const n = b.b(`${g}.m`).length; expect(b.f(`${g}.p`).length).toBe(n * 3); sound(b.i(`${g}.i`), n); expect(Math.max(...b.b(`${g}.m`))).toBeLessThan(b.meta.mats.length); } });
  it("puts the wheel in front of the driver, within reach", async () => { const { at, eye, grip } = (await load()).meta; expect(at[0]).toBeCloseTo(eye[0]!, 5); expect(eye[2]! - at[2]!).toBeGreaterThan(0.25); expect(eye[2]! - at[2]!).toBeLessThan(0.6); expect(eye[1]! - at[1]!).toBeGreaterThan(0.12); expect(at[3]).toBeGreaterThan(0.2); expect(grip[0]).toBeGreaterThan(0.1); expect(grip[0]).toBeLessThan(0.2); });
  it("shows revs on lights and everything else on a display, and no mirror hangs in the view", async () => { const { flats } = (await load()).meta; expect(flats.filter((f) => f.k === "screen" && f.t === "main").length).toBe(1); /* the guest has a needle instead of lights */ if (!GUESTS[car]) expect(flats.filter((f) => f.t.startsWith("rev")).length).toBeGreaterThan(8); expect(flats.some((f) => f.k === "mirror")).toBe(false); for (const f of flats) { const dot = f.x[0]! * f.y[0]! + f.x[1]! * f.y[1]! + f.x[2]! * f.y[2]!; expect(Math.abs(dot)).toBeLessThan(1e-5); expect(Math.hypot(...f.x)).toBeGreaterThan(0.001); } });
  it("knows where the inside of the car is, and the eye looks out over it", async () => { const { box, eye, at } = (await load()).meta, [half, belt, from, to] = box as [number, number, number, number]; expect(box).toHaveLength(4); /* Nobody sits inside a kart. */ if (car === "kart") return; expect(half).toBeGreaterThan(0.2); expect(belt).toBeLessThan(eye[1]!); expect(from).toBeLessThan(at[2]!); expect(to).toBeGreaterThan(eye[2]!); expect(Math.abs(eye[0]!)).toBeLessThan(half); });
  // Straight ahead and a little down, where the road is, nothing of the cockpit may stand in the way.
  it("leaves the road free", async () => { const b = await load(), p = b.f("fix.p"), ix = b.i("fix.i"), [ex, ey, ez] = b.meta.eye as [number, number, number]; let hits = 0; for (const [yaw, pitch] of [[0, 0], [0, -0.06], [0.1, -0.03], [-0.1, -0.03], [0, 0.12], [0.2, 0]] as const) { const dx = Math.sin(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = -Math.cos(yaw) * Math.cos(pitch); for (let t = 0; t < ix.length; t += 3) { const [a, c, d] = [ix[t]! * 3, ix[t + 1]! * 3, ix[t + 2]! * 3], e1 = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!), e2 = [0, 1, 2].map((k) => p[d + k]! - p[a + k]!), h = [dy * e2[2]! - dz * e2[1]!, dz * e2[0]! - dx * e2[2]!, dx * e2[1]! - dy * e2[0]!], q = e1[0]! * h[0]! + e1[1]! * h[1]! + e1[2]! * h[2]!; if (Math.abs(q) < 1e-12) continue; const s = [ex - p[a]!, ey - p[a + 1]!, ez - p[a + 2]!], u = (s[0]! * h[0]! + s[1]! * h[1]! + s[2]! * h[2]!) / q; if (u < 0 || u > 1) continue; const r = [s[1]! * e1[2]! - s[2]! * e1[1]!, s[2]! * e1[0]! - s[0]! * e1[2]!, s[0]! * e1[1]! - s[1]! * e1[0]!], v = (dx * r[0]! + dy * r[1]! + dz * r[2]!) / q; if (v < 0 || u + v > 1) continue; if ((e2[0]! * r[0]! + e2[1]! * r[1]! + e2[2]! * r[2]!) / q > 0.02) hits++; } } expect(hits).toBe(0); });
});
it("the helmet lets the eyes see out, and what is stored of it is little", async () => {
  const b = await open<Meta & { shell: number[]; edge: [number, number][] }>("inside/helmet.bin"), p = b.f("fix.p"), { edge, shell, eye } = b.meta; for (const g of ["fix", "turn"]) sound(b.i(`${g}.i`), b.b(`${g}.m`).length); expect(eye).toEqual([0, 0, 0]); expect(shell).toHaveLength(6); expect(b.i("fix.i").length / 3).toBeLessThan(30000);
  const el = edge.map(([, y]) => y), az = edge.map(([x]) => x); expect(Math.max(...el)).toBeGreaterThan(18); expect(Math.min(...el)).toBeLessThan(-20); expect(Math.max(...az)).toBeGreaterThan(45); expect(Math.max(...az) + Math.min(...az)).toBeCloseTo(0, 0);
  // Nothing hangs in the middle of the view.
  for (let i = 0; i < p.length; i += 3) { const r = Math.hypot(p[i]!, p[i + 1]!, p[i + 2]!); if (p[i + 2]! < 0 && Math.acos(-p[i + 2]! / r) < 0.26) throw new Error("something is in the way"); expect(r).toBeGreaterThan(0.04); }
});
it("the hand closes round the grip and no finger goes through it", async () => {
  const b = await open<{ wrist: number[] }>("people/grip.bin"), p = b.f("h.p"), k = b.b("h.k"); sound(b.i("h.i"), p.length / 3); let near = 0, tips = 0;
  for (let i = 0; i < p.length / 3; i++) { const x = Math.abs(p[i * 3]!) / 0.015, z = Math.abs(p[i * 3 + 2]!) / 0.019, d = ((x ** 2.6 + z ** 2.6) ** (1 / 2.6) - 1) * 0.015; if (Math.abs(p[i * 3 + 1]!) < 0.07) expect(d).toBeGreaterThan(-0.0025); if (d < 0.003) near++; if (k[i * 3 + 2]! > 240 && p[i * 3]! < 0) tips++; }
  expect(near).toBeGreaterThan(300); expect(tips).toBeGreaterThan(50); expect(b.meta.wrist[0]).toBeGreaterThan(0.03);
});
