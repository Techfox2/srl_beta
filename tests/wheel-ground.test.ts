import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIELD, Ground, h21, patch, patchAt, roughness } from "../src/client/wheel/ground.ts";
import { driveAi, newAi } from "../src/sim/ai.ts";
import { CARS } from "../src/sim/cars.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { Race } from "../src/sim/race.ts";
import { locate, type Track, type TrackSpec } from "../src/sim/track.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { createVehicle, DT, place, type Vehicle } from "../src/sim/vehicle.ts";

const S = CARS.gt!, ring = getTrack("nordschleife"), town = getTrack("monaco");
/** A car put down at a place, with its weight on all four wheels. */
const put = (c: Vehicle, t: Track, s: number, d: number, speed: number): Vehicle => { place(c, t, s, d, speed); c.load = [3000, 3000, 3000, 3000]; return c; };
/** Where the wheels of a car are, and what the paint says there. */
const under = (c: Vehicle, t: Track): { s: number; d: number; is: number }[] => [0, 1, 2, 3].map((k) => { const x = (k & 1 ? 1 : -1) * (k < 2 ? S.tf : S.tr), l = k < 2 ? S.a : -S.b, L = { ...c.loc }, tx = c.loc.tx, tz = c.loc.tz; locate(t, c.p.x + tx * l - tz * x, c.p.z + tz * l + tx * x, L); return { s: L.s, d: L.d, is: patchAt(L.s, L.d) }; });
/** Rolls straight on and says after each picture what was felt and what lay under the front wheels before and after it. */
const roll = (t: Track, from: number, d: number, way: number, speed: number, hz: number, see: (knock: number, grain: number, s: number, was: number[], is: number[]) => void, g = new Ground(t)): void => { const c = createVehicle(S), dt = 1 / hz; let was: number[] = []; for (let x = 0; Math.abs(x) <= Math.abs(way); x += Math.sign(way) * speed * dt) { put(c, t, from + x, d, speed); const is = under(c, t).map((q) => q.is), o = g.feel(c, was.length ? dt : 0); if (was.length) see(o.knock, o.grain, c.loc.s, was, is); was = is; } };

describe("the dice of the road's shader", () => {
  it("fall the same here as on a graphics chip", () => {
    // Read back from the real h21 in a browser: what lies on the fields from 18 m left of the middle to 18 m right of it, for places all round the longest laps. 0 nothing, 1 a patch, 2 a dark one.
    const seen: [number, string][] = [[0, "0002002100"], [1, "0100010100"], [2, "0000000100"], [7, "0000000000"], [20, "0000020102"], [39, "0102020010"], [130, "0100000000"], [341, "1000000000"], [549, "0100000100"], [763, "0000000000"], [886, "0000002000"], [887, "0000200000"], [888, "0001022001"], [901, "0101000000"], [1050, "0000000000"], [1086, "0000000000"]];
    for (const [i, row] of seen) expect(Array.from({ length: 10 }, (_, j) => patch(i, j - 5)).join(""), `field ${i}`).toBe(row);
    // The closest calls there are. A chip that rounds in another way may see these few differently.
    expect(h21(243, 0)).toBe(0.8599472045898438); expect(h21(790, 3)).toBe(0.860107421875); expect(h21(925, 2)).toBe(0.949951171875); expect(h21(1043, -1)).toBe(0.9501953125);
  });
  it("are still the ones the road is painted with", () => {
    const world = readFileSync(new URL("../src/client/gfx/world.ts", import.meta.url), "utf8"), shade = readFileSync(new URL("../src/client/gfx/shade.ts", import.meta.url), "utf8");
    expect(shade).toContain("float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }"); expect([FIELD.long, FIELD.wide]).toEqual([23, 3.6]);
    // On a PC and on a phone. Whoever changes the patches there has to change them in wheel/ground.ts too.
    expect(world.split("h21(vec2(floor(s/23.),floor(d/3.6)))").length - 1).toBe(2); expect(world).toContain("step(.86,pid)"); expect(world).toContain("step(.86,h21("); expect(world).toContain("pid>.95?");
  });
});

describe("a road one can feel", () => {
  it("knocks exactly where an edge lies", () => {
    let edges = 0; for (const [t, d] of [[ring, -1.8], [ring, 1.8], [ring, 0.4], [town, -1.7], [town, 1.2]] as const) roll(t, 200, d, 1500, 55, 60, (k, _, s, was, is) => { const fresh = [0, 1].some((w) => was[w] !== is[w]); if (fresh) { edges++; expect(Math.abs(k), `at ${s.toFixed(1)} m`).toBeGreaterThan(0.1); } });
    expect(edges).toBeGreaterThan(60);
    // And is quiet where the paint is the same for a while.
    let calm = 0; roll(ring, 200, 1.8, 1500, 55, 60, (k, _, _s, was, is) => { calm = [...was, ...is].some((x) => x) ? 0 : calm + 1; if (calm > 30) expect(k).toBe(0); });
  });
  it("misses no edge at 30 pictures a second that it finds at 240", () => {
    const r = new Race(ring, { car: "gt", laps: 2, seed: 5, mode: "practice", damage: 0, wet: false, rolling: false, steward: false }, [{ id: "a", name: "A", num: 1, look: 1 }]), ai = newAi(5, 0.8, 0.5, 1), c = r.cars[0]!, fine = new Ground(ring), slow = new Ground(ring), again = new Ground(ring); let n = 0, any = false, found = 0, wrong = 0, clear = 0, lastAt = -9, T = 0;
    r.start(); while (r.time < 110) {
      if (r.tick % 4 === 0) r.ctl[0] = { ...driveAi(ai, 0, r.view, DT * 4) }; r.step(); if (r.phase !== "run") continue; n++; T += DT;
      // A whole second for the fading, so that only what is new is left.
      if (Math.abs(fine.feel(c, 1).knock) > 1e-6) any = true; if (n % 8) continue; const b = slow.feel(c, 1); if (Math.abs(b.knock) > 1e-6 !== any) wrong++; if (any) found++; any = false;
      const o = again.feel(c, DT * 8); expect(Math.abs(o.knock)).toBeLessThanOrEqual(1); expect(o.grain).toBeGreaterThanOrEqual(0); expect(o.grain).toBeLessThanOrEqual(1); if (Math.abs(o.knock) > 0.45) { if (T - lastAt > 0.15) clear++; lastAt = T; }
    }
    expect(found).toBeGreaterThan(120); expect(wrong).toBe(0);
    // A road and no washboard: about one clear knock every one or two seconds, on the roughest circuit there is.
    expect(clear / T).toBeGreaterThan(0.3); expect(clear / T).toBeLessThan(1.6);
  });
  it("goes on over the start line, both ways", () => {
    let across = 0; for (const id of ["nordschleife", "monaco", "bathurst", "dustvale-bowl", "macau", "nuremberg"]) for (const d of [-3, -1.2, 1.2, 3]) for (const way of [1, -1]) { const t = getTrack(id); roll(t, -8 * way, d, 16 * way, 40, 60, (k, _, s, was, is) => { const fresh = [0, 1].some((w) => was[w] !== is[w]); if (!fresh) return; if (Math.min(s, t.length - s) < 3) across++; expect(Math.abs(k), `${id} at ${s.toFixed(1)}`).toBeGreaterThan(0.02); }); }
    expect(across).toBeGreaterThan(4);
  });
  it("pulls to the side the patch lies on, and harder when both front wheels meet it", () => {
    // The front wheels cross into field i, the car in the middle of the road or a little to the side.
    const into = (i: number, d: number): number => { const g = new Ground(ring), c = put(createVehicle(S), ring, i * 23 - S.a - 0.5, d, 55); g.feel(c, 1); put(c, ring, i * 23 - S.a + 0.5, d, 55); return g.feel(c, 1 / 55).knock; };
    let left = 0, right = 0, both = 0; for (let i = 20; i < 880; i++) {
      const L = patch(i, -1), R = patch(i, 0); if (patch(i - 1, -1) || patch(i - 1, 0) || !L === !R) continue;
      if (L) { left++; expect(into(i, 0), `field ${i}`).toBeLessThan(-0.3); } else { right++; expect(into(i, 0), `field ${i}`).toBeGreaterThan(0.3); } both++; expect(Math.abs(into(i, L ? -1.8 : 1.8))).toBeGreaterThan(Math.abs(into(i, 0)) * 1.5);
    }
    expect(left).toBeGreaterThan(40); expect(right).toBeGreaterThan(40); expect(both).toBe(left + right);
  });
  it("is quiet after the car has been put somewhere else", () => {
    const g = new Ground(ring), c = put(createVehicle(S), ring, 5 * 23 + 10, 1.8, 60); for (let i = 0; i < 5; i++) g.feel(c, 1 / 60); let jumps = 0;
    for (let i = 6; i < 400; i += 3) { put(c, ring, i * 23 + 10, i % 2 ? 1.8 : -1.8, 60); if (patch(i, i % 2 ? 0 : -1) !== patch(i - 3, i % 2 ? -1 : 0)) jumps++; expect(g.feel(c, 1 / 60).knock).toBe(0); } expect(jumps).toBeGreaterThan(20);
    // Brought back to the road from beside it, and a few metres to the side.
    put(c, ring, 888 * 23 + 10, -3.5, 0); g.feel(c, 1 / 60); put(c, ring, 888 * 23 + 10, 1.8, 0); expect(g.feel(c, 1 / 60).knock).toBe(0);
  });
  it("is silent for a car that stands, flies, lies on its roof, or is not on the tarmac", () => {
    const g = new Ground(ring), c = createVehicle(S), at = (d: number, v: number) => put(c, ring, 888 * 23 - 1.5, d, v), over = (d: number, v: number, how: (c: Vehicle) => void = () => {}): { knock: number; grain: number } => { at(d, v); how(c); g.feel(c, 1); put(c, ring, 888 * 23 + 0.5, d, v); how(c); const { knock, grain } = g.feel(c, 1 / 30); return { knock, grain }; };
    expect(over(1.8, 60).knock).not.toBe(0); expect(over(1.8, 60).grain).toBeGreaterThan(0.3); expect(over(1.8, 0)).toEqual({ knock: 0, grain: 0 }); expect(over(1.8, 60, (c) => { c.load = [0, 0, 0, 0]; })).toEqual({ knock: 0, grain: 0 }); expect(over(1.8, 60, (c) => { c.roof = true; })).toEqual({ knock: 0, grain: 0 });
    // Kerbs and grass have their own feel elsewhere.
    const beside = (t: Track, s: number, over: number, what: number): void => { const g = new Ground(t), hw = t.hw[Math.floor(s / t.ds)]!; for (let i = 0; i < 20; i++) { put(c, t, s + i, hw + over, 60); expect(c.loc.surface).toBe(what); expect(g.feel(c, 1 / 60)).toEqual({ knock: 0, grain: 0 }); } };
    for (const s of [3000, 9000, 15000]) beside(ring, s, 2, 2); beside(getTrack("monza"), 3870, 1.3, 1);
    // A wheel comes down on a patch it did not roll onto.
    at(1.8, 60); g.feel(c, 1); put(c, ring, 888 * 23 - 0.5, 1.8, 60).load = [0, 0, 0, 0]; g.feel(c, 1 / 60); put(c, ring, 888 * 23 + 4, 1.8, 60); expect(g.feel(c, 1 / 60).knock).toBe(0);
    // The pit lane has been laid in one piece.
    const P = ring.pit; if (P) { put(c, ring, P.s0 + P.a + 40, P.side * (ring.hw[c.loc.i]! + P.lane), 20); const a = g.feel(c, 1); expect(a.knock).toBe(0); expect(a.grain).toBeGreaterThan(0); }
  });
  it("does not rattle along the side of a patch", () => {
    // The right front wheel weaves about the edge between the fields right of the middle, and then goes over it for good.
    const i = 888, edge = FIELD.wide * 0, g = new Ground(ring), c = createVehicle(S); expect([patch(i, -1), patch(i, 0)]).toEqual([0, 2]); let n = 0; for (let k = 0; k < 40; k++) { put(c, ring, i * 23 + 4 + k * 0.3, edge - S.tf + (k % 2 ? 0.1 : -0.1), 30); if (g.feel(c, 1).knock) n++; } expect(n).toBe(0);
    put(c, ring, i * 23 + 16.3, edge - S.tf + 0.4, 30); expect(g.feel(c, 1 / 60).knock).toBeGreaterThan(0.1);
  });
  it("grows with the speed, up to a point, and follows the front wheels more than the rear ones", () => {
    const hit = (v: number, back = 0): number => { const g = new Ground(ring), c = put(createVehicle(S), ring, 888 * 23 - 0.4 - back, 1.8, v); g.feel(c, 1); put(c, ring, 888 * 23 + 0.4 - back, 1.8, v); return Math.abs(g.feel(c, 1 / 30).knock); };
    const front = [3, 10, 25, 50, 80].map((v) => hit(v, S.a)), rear = [10, 25, 50].map((v) => hit(v, -S.b)); expect(front[0]).toBeGreaterThan(0); expect(front[1]).toBeGreaterThan(front[0]!); expect(front[2]).toBeGreaterThan(front[1]!); expect(front[3]).toBeGreaterThan(front[2]!); expect(front[4]).toBeCloseTo(front[3]!, 6);
    rear.forEach((k, i) => { expect(k).toBeGreaterThan(0); expect(k).toBeLessThan(front[i + 1]! * 0.6); });
  });
});

describe("how rough a circuit is", () => {
  const r = (id: string): number => roughness(BUILT_IN.find((t) => t.id === id)!);
  it("the Nordschleife and the streets are rough, new race tracks nearly smooth", () => {
    for (const t of BUILT_IN) { const x = roughness(t); expect(x, t.id).toBeGreaterThan(0.05); expect(x, t.id).toBeLessThanOrEqual(1); if (t.id !== "nordschleife") expect(x, t.id).toBeLessThan(r("nordschleife")); if (t.kind === "street") expect(x, t.id).toBeGreaterThan(r("lemans") * 1.5); }
    for (const id of ["silverstone", "austin", "abudhabi", "mugello"]) expect(r(id), id).toBeLessThan(0.25); expect(r("monaco")).toBeGreaterThan(r("jeddah")); expect(r("bathurst")).toBeGreaterThan(r("spielberg")); expect(r("zenith-ring")).toBeLessThan(0.1);
  });
  it("has an answer for whatever players build", () => {
    const own: TrackSpec = { ...getTrack("monza").spec, id: "constructor", kind: "road" }; for (const kind of ["oval", "road", "street", "kart"] as const) for (const runoff of ["grass", "gravel", "tarmac"] as const) for (const margin of [0, 3, 12, 60]) { const x = roughness({ ...own, kind, runoff, margin }); expect(x).toBeGreaterThan(0.05); expect(x).toBeLessThanOrEqual(1); }
    // A copy of the Nordschleife under another name stays a rough road.
    expect(roughness({ ...ring.spec, id: "mine-1" })).toBeGreaterThan(0.5);
  });
});
