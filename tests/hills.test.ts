/** Hills: the ones the circuits have, and the ones somebody makes in the track builder. */
import { describe, expect, it } from "vitest";
import { ahead } from "../src/client/gfx/camera.ts";
import { closer, places, raise, roll, steepest, stretch } from "../src/sim/hills.ts";
import { getTrack } from "../src/sim/catalog.ts";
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
