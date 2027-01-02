/** Somebody new in a picture that is already running: nothing waits for their shaders, and nobody sees them half finished. */
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { meet } from "../src/client/gfx/late.ts";
import { type Figure, Person } from "../src/client/gfx/people.ts";
import type { Look } from "../src/client/gfx/looks.ts";

vi.mock("../src/client/gfx/looks.ts", async (real) => ({ ...(await real<Record<string, unknown>>()), decalAtlas: () => ({ tex: new THREE.Texture() }), numberCell: () => 0 }));
const soon = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
beforeEach(() => { vi.stubGlobal("document", { hidden: false }); vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => setTimeout(() => f(0), 1)); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** A graphics driver that takes `ms` for a shader. Each material has two: one for its front, one for its back. */
function driver(ms: number) {
  const of = new Map<unknown, { programs: Map<string, { isReady(): boolean; getUniforms(): void }> }>(), log = { asked: 0, early: 0, sent: [] as unknown[], target: "page" as unknown, drawnTo: [] as unknown[] };
  const r = { getRenderTarget: () => log.target, setRenderTarget: (t: unknown) => { log.target = t; }, initTexture: (t: unknown) => { log.sent.push(t); }, properties: { get: (m: unknown) => of.get(m) ?? {} },
    compile: (o: THREE.Mesh) => { log.drawnTo.push(log.target); const at = performance.now() + ms, p = () => ({ isReady: () => performance.now() >= at, getUniforms: () => { log.asked++; if (performance.now() < at) log.early++; } }); of.set(o.material, { programs: new Map([["front", p()], ["back", p()]]) }); } };
  return { r: r as unknown as THREE.WebGLRenderer, log };
}
const two = (): THREE.Group => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: new THREE.Texture() })), new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial())); return g; };

describe("making somebody ready beside the picture", () => {
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera();
  it("asks no shader anything before it is finished, and leaves the renderer as it was", async () => { const { r, log } = driver(40); await meet(r, s, cam, [two()]); expect(log).toMatchObject({ asked: 4, early: 0, target: "page" }); expect(log.sent).toHaveLength(1); expect(log.drawnTo).toHaveLength(2); expect(log.drawnTo).not.toContain("page"); });
  it("gives up when the time is over, and when the driver fails", async () => {
    const { r, log } = driver(1e6), t = performance.now(); await meet(r, s, cam, [two()], 0.05); expect(performance.now() - t).toBeLessThan(1000); expect(log.asked).toBe(0);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined), bad = driver(1); bad.r.compile = () => { throw new Error("no shader"); }; await meet(bad.r, s, cam, [two()]); expect(warn).toHaveBeenCalledOnce(); expect(bad.log.target).toBe("page");
  });
  it("builds nothing for a place that has been cleared away", async () => { const { r, log } = driver(1); let gone = false; const compile = r.compile; r.compile = (...a) => { gone = true; return compile(...a); }; await meet(r, s, cam, [two()], 8, () => gone); expect(log.drawnTo).toHaveLength(1); expect(log.asked).toBe(0); expect(log.sent).toHaveLength(0); });
  it("shares the time of one picture between all who come at once", async () => {
    let picture = 0; const at: number[] = []; vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => setTimeout(() => { picture++; f(0); }, 1)); const { r } = driver(1), compile = r.compile; r.compile = (...a) => { at.push(picture); const t = performance.now(); while (performance.now() - t < 5); return compile(...a); };
    await soon(10); await Promise.all([meet(r, s, cam, [two()]), meet(r, s, cam, [two()]), meet(r, s, cam, [two()])]); expect(at).toHaveLength(6); expect(new Set(at).size).toBe(6);
  });
});

describe("a person who changes", () => {
  const look = { a: "#101219", b: "#75e8f1", c: "#d35faa", pattern: 1, num: 27, helmet: "#fcf551", helmet2: "#d35faa", finish: 0 } as Look, fig: Figure = { face: 0, hair: 0, skin: "#c98f6b", tint: "#4a2d1a", eyes: 0, build: 1 };
  const meshes = (p: Person): THREE.Mesh[] => { const l: THREE.Mesh[] = []; p.group.traverse((o) => { if (o instanceof THREE.Mesh) l.push(o); }); return l; };
  beforeEach(() => { vi.stubGlobal("fetch", async (u: string) => new Response(readFileSync(new URL(`..${u}`, import.meta.url)))); vi.spyOn(THREE.TextureLoader.prototype, "loadAsync").mockImplementation(async () => new THREE.Texture() as never); });
  it("is there once everything is ready, and keeps the old head and body until the new ones are", async () => {
    const p = new Person(look, ""); let go = (): void => undefined, shown: THREE.Object3D[] = []; p.first = (o) => { shown = o; return new Promise((r) => { go = r; }); }; const wait = async (): Promise<void> => { shown = []; while (!shown.length) await soon(5); };
    void p.set(fig); await wait(); expect(p.ready).toBe(false); expect(meshes(p)).toHaveLength(0); go(); await p.set(fig); expect(p.ready).toBe(true); const first = meshes(p), gone = vi.fn(); for (const m of first) (m.material as THREE.Material).addEventListener("dispose", gone); expect(first.length).toBeGreaterThan(7); const hair = (p.U.uHairC!.value as THREE.Color).getHex();
    /* Another build, other hair, another colour: all of it in one go. */ const next = p.set({ ...fig, build: 2, hair: 6, tint: "#d9b36a" }); await wait(); await soon(20); expect(meshes(p)).toEqual(first); expect((p.U.uHairC!.value as THREE.Color).getHex()).toBe(hair); expect(gone).not.toHaveBeenCalled();
    go(); await next; const then = meshes(p); expect(then.length).toBeGreaterThan(6); for (const m of first) expect(then).not.toContain(m); expect(gone).toHaveBeenCalledTimes(first.length); expect((p.U.uHairC!.value as THREE.Color).getHex()).not.toBe(hair);
    /* Only the colour: at once, without building anything. */ shown = []; await p.set({ ...fig, build: 2, hair: 6 }); expect(shown).toHaveLength(0); expect((p.U.uHairC!.value as THREE.Color).getHex()).toBe(hair); expect(meshes(p)).toEqual(then); p.dispose();
  });
  it("builds the last of many wishes, not each of them", async () => { const p = new Person(look, ""); await p.set(fig); let built = 0; p.first = async () => { built++; await soon(20); }; for (let i = 1; i < 10; i++) { void p.set({ ...fig, hair: i }); await soon(1); } await p.set({ ...fig, hair: 2, tint: "#d9b36a" }); expect(built).toBeLessThan(4); const last = new Person(look, ""); await last.set({ ...fig, hair: 2, tint: "#d9b36a" }); expect(meshes(p)).toHaveLength(meshes(last).length); expect((p.U.uHairC!.value as THREE.Color).getHex()).toBe((last.U.uHairC!.value as THREE.Color).getHex()); p.dispose(); last.dispose(); });
  it("leaves nothing behind when they have to go before they are ready", async () => { const p = new Person(look, ""); let all: THREE.Mesh[] = []; const gone = vi.fn(); p.first = async (o) => { for (const q of o) q.traverse((m) => { if (m instanceof THREE.Mesh) all.push(m); }); for (const m of all) (m.material as THREE.Material).addEventListener("dispose", gone); p.dispose(); }; await p.set(fig); expect(all.length).toBeGreaterThan(7); expect(gone).toHaveBeenCalledTimes(all.length); expect(p.ready).toBe(false); });
});
