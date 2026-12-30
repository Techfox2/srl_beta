import { readFileSync } from "node:fs";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { arrived, forget, introduce, late } from "../src/client/gfx/late.ts";

const css = readFileSync(new URL("../src/client/ui/cover.css", import.meta.url), "utf8").replace(/\/\*[^]*?\*\//g, ""), num = "(-?[\\d.]+)";
/** An easing of the style sheet: how far it has come after this part of the time. */
const ease = ([x1, y1, x2, y2]: number[], t: number): number => { const at = (a: number, b: number, k: number): number => 3 * a * k * (1 - k) ** 2 + 3 * b * k * k * (1 - k) + k ** 3; let a = 0, b = 1; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (at(x1!, x2!, m) < t) a = m; else b = m; } return at(y1!, y2!, a); };

describe("the picture on the curtain", () => {
  const n = (re: string): number[] => new RegExp(re).exec(css)!.slice(1).map(Number), [near, ...curve] = n(`cover-near ${num}s cubic-bezier\\(${num}, ${num}, ${num}, ${num}\\)`), [lap] = n(`cover-round ${num}s linear infinite`), [s0, s1] = n(`cover-near \\{ from \\{ scale: ${num}; \\} to \\{ scale: ${num};`), [cx, cy, from, r, back] = n(`cover-round \\{ from \\{ transform: translate\\(${num}vmin, ${num}vmin\\) rotate\\(${num}deg\\) translate\\(${num}vmin\\) rotate\\(${num}deg\\)`), [to, again] = n(`to \\{ transform: translate\\([^)]*\\) rotate\\(${num}deg\\) translate\\([^)]*\\) rotate\\(${num}deg\\)`);
  /** Where its middle is and how big it is, in hundredths of the shorter side of the window. The enlargement goes for the way as well. */
  const place = (t: number): [number, number, number] => { const s = s0! + (s1! - s0!) * ease(curve, Math.min(1, t / near!)), a = ((from! + ((to! - from!) * (t % lap!)) / lap!) * Math.PI) / 180; return [(cx! + Math.cos(a) * r!) * s, (cy! + Math.sin(a) * r!) * s, s]; };
  it("reaches over every edge, however long it takes", () => { for (let t = 0; t < 70; t += 0.02) { const [x, y, s] = place(t); expect(((s - 1) / 2) * 100 - Math.max(Math.abs(x), Math.abs(y)), `after ${t.toFixed(2)} s`).toBeGreaterThan(0); } });
  it("begins where the particles were, comes back to its place, and never turns", () => { const [x, y, s] = place(0); expect(Math.hypot(x, y)).toBeLessThan(0.01); expect(s).toBeLessThan(1.002); expect(to! - from!).toBe(360); expect(from! + back!).toBe(0); expect(to! + again!).toBe(0); });
});

describe("what comes late", () => {
  afterEach(() => { forget(); vi.restoreAllMocks(); }); const soon = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  it("holds the curtain, and so does what it asks for in turn", async () => { const there: string[] = []; void late(soon(5).then(() => { there.push("wheel"); void late(soon(15).then(() => { there.push("label"); })); })); void late(soon(10).then(() => { there.push("street"); })); await arrived(); expect(there).toEqual(["wheel", "street", "label"]); });
  it("holds nobody when there is nothing, when it fails, and in another place", async () => { await arrived(); const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined); void late(Promise.reject(new Error("gone"))); await arrived(); expect(warn).toHaveBeenCalledOnce(); void late(new Promise(() => undefined)); forget(); await arrived(); });
  it("is drawn once wherever it stands, without anything being changed for good", async () => {
    const scene = new THREE.Scene(), a = new THREE.Mesh(), b = new THREE.Mesh(), cam = new THREE.PerspectiveCamera(); b.frustumCulled = false; a.add(b); scene.add(a); let seen: boolean[] = []; const r = { extensions: { has: () => true }, compileAsync: () => new Promise(() => undefined), getRenderTarget: () => null, setRenderTarget: () => undefined, toneMapping: 0 } as unknown as THREE.WebGLRenderer;
    /* A driver that never finishes: the time is up before. */ await introduce(r, scene, cam, () => { seen = [a.frustumCulled, b.frustumCulled]; }, soon(10)); expect(seen).toEqual([false, false]); expect([a.frustumCulled, b.frustumCulled]).toEqual([true, false]);
    await expect(introduce(r, scene, cam, () => { throw new Error("no picture"); }, soon(1))).rejects.toThrow("no picture"); expect(a.frustumCulled).toBe(true);
  });
});
