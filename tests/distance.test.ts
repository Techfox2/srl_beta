import { describe, expect, it } from "vitest";
import { madeLook, madeUp, natureOf } from "../src/client/gfx/distance.ts";
import { HORIZONS, RINGS } from "../src/client/gfx/horizon.data.ts";
import { areaOf, lookOf } from "../src/client/gfx/real.ts";
import { vn } from "../src/client/gfx/shade.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { REAL } from "../src/sim/real.data.ts";
import { OWN } from "../src/sim/tracks.data.ts";

describe("what lies on the horizon", () => {
  it("has the mountains of every real place, each in its own block of the picture", () => {
    const blocks = new Set<number>(); for (const t of REAL) { const q = HORIZONS[areaOf(t.id)]; expect(q, t.id).toBeDefined(); blocks.add(q![0]); expect(q![2]).toBeGreaterThan(q![1]); expect(q![2]).toBeLessThan(5000); expect(q![1]).toBeGreaterThan(-800); }
    expect([...blocks].sort((a, b) => a - b)).toEqual([...blocks].map((_, i) => i)); expect(RINGS).toHaveLength(14); expect([...RINGS]).toEqual([...RINGS].sort((a, b) => a - b));
    // High where everybody knows it is high, and flat where it is flat.
    expect(HORIZONS.monaco![2]).toBeGreaterThan(1800); expect(HORIZONS.spielberg![2]).toBeGreaterThan(1200); expect(HORIZONS.zandvoort![2]).toBeLessThan(120); expect(HORIZONS.sebring![2]).toBeLessThan(120);
  });
  it.each(OWN.map((t) => [t.id] as const))("makes up country round %s that begins at the height of the circuit and rises from there", (id) => {
    const t = getTrack(id), set = t.spec.theme.setting, g = madeUp(t, set, 5000, 12.3), B = t.bounds, mid = (B.minY + B.maxY) / 2, near: number[] = [], far: number[] = [];
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) { const x = g.x0 + i * g.cell, z = g.z0 + j * g.cell, out = Math.max(B.minX - x, x - B.maxX, B.minZ - z, z - B.maxZ), y = g.h[j * g.nx + i]!; expect(Number.isFinite(y)).toBe(true); if (set === "coast" && x > B.maxX) continue; if (out < 0) near.push(Math.abs(y - mid)); else if (out > 3500) far.push(Math.abs(y - mid)); }
    expect(Math.max(...near)).toBeLessThan(30 + natureOf(set).low * 1.6); if (natureOf(set).low > 20) expect(Math.max(...far)).toBeGreaterThan(Math.max(20, natureOf(set).low * 0.35));
    expect(madeLook(set, lookOf(id)).far).toHaveLength(2);
  });
  it("keeps the sea below the land of a coast", () => { const id = OWN.find((t) => t.theme.setting === "coast"); if (!id) return; const t = getTrack(id.id), g = madeUp(t, "coast", 5000, 3), B = t.bounds; const row = Math.floor(g.nz / 2) * g.nx; expect(g.h[row + g.nx - 1]!).toBeLessThan(B.minY - 20); });
  it("rolls the same dice every time", () => { expect(vn(3.7, 8.2)).toBe(vn(3.7, 8.2)); expect(vn(5, 9)).toBeCloseTo(vn(261, 265), 10); let lo = 1, hi = 0; for (let i = 0; i < 2000; i++) { const v = vn(i * 0.37, i * 0.71); lo = Math.min(lo, v); hi = Math.max(hi, v); } expect(lo).toBeGreaterThanOrEqual(0); expect(hi).toBeLessThanOrEqual(1); expect(hi - lo).toBeGreaterThan(0.8); });
});
