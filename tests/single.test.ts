import { describe, expect, it } from "vitest";
import { LOOSE, tight } from "../vite.single.config.ts";
import { bytesOf } from "../src/client/bytes.ts";
import { rng } from "../src/sim/math.ts";

describe("files inside the single page", () => {
  const box = globalThis as unknown as { __file: (mime: string, n: number, s: string) => string }; new Function(LOOSE)();
  it("come out as they went in, whatever their length", async () => { const r = rng(3); for (const n of [0, 1, 2, 3, 7, 12, 13, 14, 26, 8189, 8190, 8191, 30001]) { const a = Uint8Array.from({ length: n }, () => Math.floor(r() * 256)), f = box.__file("audio/mpeg", n, tight(a)); expect(await bytesOf(f), String(n)).toEqual(a); expect(`${f}`).toBe(`data:audio/mpeg;base64,${Buffer.from(a).toString("base64")}`); expect(await bytesOf(`${f}`)).toEqual(a); } });
  it("take less room than base64, and nothing in them can end a script", () => { const a = Uint8Array.from({ length: 65536 }, (_, i) => (i * 7919) >> 3), s = tight(a); expect(s.length / Buffer.from(a).toString("base64").length).toBeLessThan(0.93); expect(s).not.toMatch(/["\\<\s]/); expect(LOOSE).not.toContain("</"); });
});
