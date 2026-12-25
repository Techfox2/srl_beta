/** Kerbs, run-off and braking boards: where they lie, that they are big enough to help, and that nothing of it is in the way. */
import { describe, expect, it } from "vitest";
import { brakingMarks } from "../src/sim/brakes.ts";
import { getLine, getTrack, trackSpec } from "../src/sim/catalog.ts";
import { bends, measures } from "../src/sim/kerbs.ts";
import { mod } from "../src/sim/math.ts";
import { cleanTrack, decodeTrack, encodeTrack } from "../src/sim/share.ts";
import { at, buildTrack, locate, newLoc, SURFACE, type Track } from "../src/sim/track.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { lookOf } from "../src/client/gfx/real.ts";

const turning = BUILT_IN.filter((s) => s.kind !== "oval").map((s) => s.id), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
/** What lies at a spot beside the road. */
const under = (t: Track, i: number, d: number): number => { at(t, i * t.ds, d, P); return locate(t, P.x, P.z, newLoc(i)).surface; };

describe("kerbs", () => {
  it.each(turning)("%s: every corner has one at its apex, and one where it opens", (id) => {
    const t = getTrack(id); let apex = 0, exit = 0, n = 0; for (const c of bends(t, 330, 0.4)) {
      let i = c.a; for (let q = c.a; q < c.b; q++) if (Math.abs(t.k[mod(q, t.n)]!) > Math.abs(t.k[mod(i, t.n)]!)) i = q; const j = mod(i, t.n), k = mod(c.b, t.n); if (t.bowl[j]) continue; n++;
      const room = (q: number, left: boolean) => (left ? t.wallL : t.wallR)[q]! - t.hw[q]! > 0.8 && !(t.pit && t.pave[q]! > 0 && left === t.pit.side < 0), wide = (q: number, left: boolean) => (left ? t.wideL : t.wideR)[q]!;
      if (!room(j, c.side > 0) || wide(j, c.side > 0) > 0.4) apex++; if (!room(k, c.side < 0) || wide(k, c.side < 0) > 0.4) exit++;
    }
    expect(n).toBeGreaterThan(3); expect(apex / n).toBeGreaterThan(0.95); expect(exit / n).toBeGreaterThan(0.9);
  });
  it("turning in late or running a metre wide does not end on the grass", () => {
    for (const id of ["fernhallow-park", "copperbeck-ridge", "nordlys-ring", "francorchamps", "suzuka", "monza"]) { const t = getTrack(id); for (const c of bends(t, 160, 0.6)) { if (t.bowl[mod(c.a, t.n)]) continue; for (let q = c.b; q < c.b + 24 / t.ds; q += 3) { const i = mod(q, t.n); if (t.pit && t.pave[i]! > 0) continue; for (const [d, w] of [[-1, t.wallL], [1, t.wallR]] as const) { if (w[i]! - t.hw[i]! < 1.6 || Math.abs(t.k[i]!) > 0.02) continue; if (d === (c.side > 0 ? 1 : -1)) expect([SURFACE.kerb, SURFACE.tarmac, SURFACE.turf], `${id} at ${(i * t.ds).toFixed(0)}`).toContain(under(t, i, d * (t.hw[i]! + 1))); } } } }
  });
  it("lie on the ground and inside the barrier, and none on a bank", () => { for (const { id } of BUILT_IN) { const t = getTrack(id); for (let i = 0; i < t.n; i++) { expect(t.wideL[i]! + t.hw[i]!).toBeLessThanOrEqual(t.wallL[i]! + 0.01); expect(t.wideR[i]! + t.hw[i]!).toBeLessThanOrEqual(t.wallR[i]! + 0.01); if (t.bowl[i]) expect(t.wideL[i]! + t.wideR[i]!).toBe(0); } } });
  it("have a height a wheel can roll over: nowhere a step", () => { const t = getTrack("francorchamps"), l = newLoc(0); for (let i = 0; i < t.n; i += 7) { let was = NaN; l.i = i; for (let d = -t.hw[i]! - 6; d <= t.hw[i]! + 6; d += 0.05) { at(t, i * t.ds, d, P); l.i = i; const h = locate(t, P.x, P.z, l).h; if (was === was) expect(Math.abs(h - was)).toBeLessThan(0.05); was = h; } } });
  it("are red and yellow at Francorchamps, and never blue where they are red", () => { expect(lookOf("francorchamps").kerb).toHaveLength(2); const [a, b] = lookOf("francorchamps").kerb!.map((c) => [1, 3, 5].map((q) => parseInt(c.slice(q, q + 2), 16))); expect(a![0]!).toBeGreaterThan(a![1]! * 3); expect(b![1]!).toBeGreaterThan(150); expect(b![2]!).toBeLessThan(80); for (const s of BUILT_IN) if (!["league", ""].includes(s.author) && s.author !== "SRL") expect(lookOf(s.id).kerb, s.id).toBeDefined(); });
  it("the width can be set in the track builder and travels with the code", () => { const s = structuredClone(trackSpec("fernhallow-park")); s.kerb = 3; const t = buildTrack(s), usual = getTrack("fernhallow-park"); expect(Math.max(...t.wideL)).toBeGreaterThan(Math.max(...usual.wideL) * 1.3); const c = decodeTrack(encodeTrack(s)); expect(c.kerb).toBe(3); expect(decodeTrack(encodeTrack(trackSpec("fernhallow-park"))).kerb).toBeUndefined(); expect(c.id).not.toBe(decodeTrack(encodeTrack(trackSpec("fernhallow-park"))).id); expect(cleanTrack({ ...s, kerb: 99 }).kerb).toBe(3.5); expect(() => cleanTrack({ ...s, kerb: "x" })).toThrow(); s.kerb = 0; expect(Math.max(...buildTrack(s).wideL)).toBe(0); expect(measures({ ...s, kind: "oval" })[0]).toBe(0); });
});

describe("run-off", () => {
  it("the climb at Francorchamps has wide painted tarmac on the left and grass on the right", () => { const t = getTrack("francorchamps"), i = Math.round(1090 / t.ds); expect(t.wallL[i]! - t.hw[i]!).toBeGreaterThan(22); expect(t.soilL[i]).toBe(3); expect(under(t, i, -t.hw[i]! - 15)).toBe(SURFACE.tarmac); expect(under(t, i, t.hw[i]! + 8)).toBe(SURFACE.grass); });
  it("no barrier moves into another part of the lap", () => {
    for (const { id, kind } of BUILT_IN) { if (kind !== "road") continue; const t = getTrack(id), C = 24, cell = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / C) * 100003 + Math.floor(z / C); for (let j = 0; j < t.n; j += 2) { const k = key(t.px[j]!, t.pz[j]!); (cell.get(k) ?? cell.set(k, []).get(k)!).push(j); } let worst = Infinity, where = "";
      for (let i = 0; i < t.n; i += 4) for (const [d, w] of [[-1, t.wallL], [1, t.wallR]] as const) { const x = t.px[i]! - t.tz[i]! * d * w[i]!, z = t.pz[i]! + t.tx[i]! * d * w[i]!; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of cell.get(key(x + a * C, z + b * C)) ?? []) { if (Math.min(mod(i - j, t.n), mod(j - i, t.n)) * t.ds < 90 || Math.abs(t.py[i]! - t.py[j]!) > 4) continue; const room = Math.hypot(t.px[j]! - x, t.pz[j]! - z) - t.hw[j]!; if (room < worst) { worst = room; where = `${id} at ${(i * t.ds).toFixed(0)} and ${(j * t.ds).toFixed(0)}`; } } }
      expect(worst, where).toBeGreaterThan(-0.5); }
  });
  it("old roads have none", () => { for (const id of ["nordschleife", "monza10", "bathurst"]) expect(Math.max(...getTrack(id).runL, ...getTrack(id).runR)).toBe(0); });
});

describe("braking boards", () => {
  it.each(["francorchamps", "monza", "fernhallow-park", "port-vellamy", "monaco", "daytona", "baku"])("%s: count down to the corner, in order", (id) => { const t = getTrack(id), M = brakingMarks(t, getLine(t, "gt").v); expect(M.length).toBeGreaterThan(8); for (let i = 0; i < M.length; i++) { const m = M[i]!; if (i && m.m < M[i - 1]!.m) { const gap = mod(m.s - M[i - 1]!.s, t.length); expect(Math.abs(gap - (M[i - 1]!.m - m.m))).toBeLessThan(2 * t.ds); } if (m.m === 50) { let k = 0; for (let q = 20; q < 130; q += 2) k = Math.max(k, Math.abs(t.k[Math.floor(mod(m.s + q, t.length) / t.ds) % t.n]!)); expect(k, `${id} after ${m.s.toFixed(0)}`).toBeGreaterThan(1 / 330); } } });
  it("the hardest stops have all four", () => { const t = getTrack("francorchamps"), M = brakingMarks(t, getLine(t, "gt").v); expect(M.filter((m) => m.m === 200).length).toBeGreaterThanOrEqual(3); for (const m of M.filter((x) => x.m === 200)) for (const q of [150, 100, 50]) expect(M.some((x) => x.m === q && Math.abs(mod(x.s - m.s, t.length) - (200 - q)) < 2 * t.ds)).toBe(true); });
  it("ovals need none", () => { for (const id of ["dustvale-bowl", "larkmoor-superspeedway"]) expect(brakingMarks(getTrack(id), getLine(getTrack(id), "stock").v)).toEqual([]); });
});
