/** Hills: the ones the circuits have, and the ones somebody makes in the track builder. */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { DT } from "../src/sim/vehicle.ts";
import { Race } from "../src/sim/race.ts";
import { CARS } from "../src/sim/cars.ts";
import { ahead, behind, Rig } from "../src/client/gfx/camera.ts";
import { closer, places, raise, roll, steepest, stretch } from "../src/sim/hills.ts";
import { getTrack, getLine } from "../src/sim/catalog.ts";
import { buildTrack, LIMITS, trackProblems, type TrackNode, type TrackSpec } from "../src/sim/track.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";

const node = (x: number, z: number): TrackNode => ({ x, z, y: 0, b: 0, w: 13 }), course = (kind: TrackSpec["kind"] = "road"): TrackSpec => ({ v: 1, id: "h", name: "H", author: "", kind, margin: 12, runoff: "gravel", theme: { time: "day", setting: "forest" }, nodes: [node(-300, 300), node(0, 310), node(330, 290), node(430, 200), node(330, 110), node(250, 20), node(340, -90), node(480, -190), node(420, -320), node(220, -330), node(60, -220), node(-60, -90), node(-220, -110), node(-330, -240), node(-470, -190), node(-480, 0), node(-450, 210)] });
const span = (id: string): number => { const b = getTrack(id).bounds; return b.maxY - b.minY; };

describe("the circuits", () => {
  it("Raidillon is a wall: forty metres and more, at over a fifth, and nothing to see behind it", () => {
    const t = getTrack("francorchamps"), y = (s: number) => t.py[Math.floor(s / t.ds)]!; expect(y(1250) - y(940)).toBeGreaterThan(42); let up = 0; for (let s = 950; s < 1300; s += 2) up = Math.max(up, t.grade[Math.floor(s / t.ds)]!); expect(up).toBeGreaterThan(0.2); expect(y(760)).toBeGreaterThan(y(940) + 9);
    // From a driver's eyes on the way up the road beyond the top cannot be seen.
    const eye = y(1090) + 1.1; let line = -9; for (let s = 1100; s <= 1280; s += 4) line = Math.max(line, (y(s) - eye) / (s - 1090)); expect((y(1420) - eye) / (1420 - 1090)).toBeLessThan(line - 0.02);
  });
  it("the famous drop at Monterey falls away under you", () => { const t = getTrack("monterey"); expect(steepest(t).down).toBeGreaterThan(0.2); });
  it("the league's road courses have hills worth the name, their ovals and the harbour's quay stay level", () => { expect(span("fernhallow-park")).toBeGreaterThan(30); expect(span("copperbeck-ridge")).toBeGreaterThan(55); expect(span("nordlys-ring")).toBeGreaterThan(80); expect(span("port-vellamy")).toBeGreaterThan(25); for (const id of ["dustvale-bowl", "proving-oval", "larkmoor-superspeedway"]) expect(span(id)).toBeLessThan(1); });
  it.each(BUILT_IN.map((s) => s.id))("%s keeps to what a race track may be", (id) => { const s = BUILT_IN.find((x) => x.id === id)!; expect(steepest(getTrack(id)).up).toBeLessThan(LIMITS.steep); expect(trackProblems(s)).toEqual([]); expect(s.nodes.length).toBeLessThanOrEqual(LIMITS.nodes); });
});
describe("in the track builder", () => {
  it("lifting a point makes a hill, not a spike", () => {
    const t = course(), B = buildTrack(t), at0 = places(B, t.nodes), m = closer(B, t.nodes, 50, { s: at0[1]!, reach: 200 }), i = m.moved[1]!, at = places(B, m.nodes); expect(m.nodes.length).toBeGreaterThan(t.nodes.length + 4); raise(m.nodes, at, i, 20, 200, B.length);
    const H = buildTrack({ ...t, nodes: m.nodes }), s = at[i]!, y = (q: number) => H.py[Math.floor((((s + q) % H.length) + H.length) % H.length / H.ds)]!; expect(H.length).toBeCloseTo(B.length, -1); expect(y(0)).toBeCloseTo(20, 0); expect(y(100)).toBeGreaterThan(6); expect(y(100)).toBeLessThan(14); expect(Math.abs(y(260))).toBeLessThan(0.6); expect(steepest(H).up).toBeLessThan(0.18);
  });
  it("more nodes change nothing about the road", () => { const t = course(), B = buildTrack(t), C = buildTrack({ ...t, nodes: closer(B, t.nodes, 45).nodes }); expect(Math.abs(C.length - B.length)).toBeLessThan(3); for (let i = 0; i < B.n; i += 20) { let d = 1e9; for (let j = 0; j < C.n; j++) d = Math.min(d, Math.hypot(B.px[i]! - C.px[j]!, B.pz[i]! - C.pz[j]!)); expect(d).toBeLessThan(1.6); } });
  it("a whole lap of hills is as steep as asked, level where the race starts, and different every time", () => {
    for (const kind of ["road", "street"] as const) for (const seed of [1, 2, 3]) { const t = course(kind), n = roll(t, seed), H = buildTrack({ ...t, nodes: n }), { up, down } = steepest(H), want = kind === "street" ? 0.075 : 0.12; expect(Math.max(up, down)).toBeGreaterThan(want * 0.75); expect(Math.max(up, down)).toBeLessThan(want * 1.35); for (let s = -150; s < 240; s += 10) expect(Math.abs(H.grade[Math.floor(((s + H.length) % H.length) / H.ds)]!)).toBeLessThan(0.03); }
    expect(roll(course(), 1)).toEqual(roll(course(), 1)); expect(roll(course(), 1)).not.toEqual(roll(course(), 2)); const o = { ...course(), kind: "oval" as const }; expect(roll(o, 1)).toBe(o.nodes);
  });
  it("a lap can be made higher and flatter", () => { const n = roll(course(), 4), top = (q: TrackNode[]) => Math.max(...q.map((x) => x.y)) - Math.min(...q.map((x) => x.y)), a = top(n); stretch(n, 1.5); expect(top(n)).toBeCloseTo(a * 1.5, 0); stretch(n, 0); expect(top(n)).toBe(0); });
});
it("the camera is told what rises ahead, and a level road tells it nothing", () => { const t = getTrack("francorchamps"); expect(ahead(t, 900, 60)).toBeGreaterThan(0.08); expect(ahead(t, 1260, 60)).toBeLessThan(0); expect(ahead(getTrack("proving-oval"), 300, 60)).toBeCloseTo(0, 6); });

describe("the camera behind the car", () => {
  it.each([["nightfall-run", "zenith"], ["francorchamps", "proto"], ["copperbeck-ridge", "gt"]])("%s: keeps its height over the road, up and down the steepest hills", (track, car) => {
    const t = getTrack(track), r = new Race(t, { car, laps: 5, seed: 3, mode: "race", damage: 0, wet: false, rolling: true, steward: false }, [{ id: "a", name: "A", num: 1, look: 0, ai: { skill: 0.7, nerve: 0.5, steady: 0.8 } }], getLine(t, car)), c = r.cars[0]!, S = CARS[car]!, E = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Quaternion(), v = new THREE.Vector3(); r.start();
    const rigs = (["chase", "close"] as const).map((mode) => { const g = new Rig(2); g.mode = mode; g.shake = 0; return g; }), low = [9, 9], high = [0, 0]; let steep = 0;
    for (let i = 0; i < 200 / DT && r.st[0]!.prog < t.length; i++) { r.step(); if (i % 4) continue; p.set(c.p.x, c.p.y, c.p.z); q.set(c.q.x, c.q.y, c.q.z, c.q.w); v.set(c.v.x, c.v.y, c.v.z); const floor = behind(t, c.loc.s, c.loc.d); if (c.speed > 40) steep = Math.max(steep, t.grade[c.loc.i]!); rigs.forEach((g, k) => { g.update({ p, q, v, ax: c.ax, ay: c.ay, speed: c.speed, rough: 0, ahead: ahead(t, c.loc.s, c.speed), floor }, E, E, S, DT * 4); const h = g.cam.position.y - floor(Math.hypot(g.cam.position.x - p.x, g.cam.position.z - p.z)); if (i < 3 / DT) return; low[k] = Math.min(low[k]!, h); high[k] = Math.max(high[k]!, h); }); }
    expect(steep).toBeGreaterThan(0.1); expect(low[0]).toBeGreaterThan(1.25); expect(low[1]).toBeGreaterThan(1.15); expect(high[0]).toBeLessThan(2.3); expect(high[1]).toBeLessThan(2.1);
  });
});
