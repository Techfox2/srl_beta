/** The driving aids were built anew. Whoever still has the old "Sim driver" numbers is moved to the new ones, once, and told. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { pack, unpack } from "../src/client/pack.ts";
import { AIDS, aidsFrom, defaults, SIM, SIM_OLD, type Save, type Settings } from "../src/client/store.ts";

/** Loads the page's memory from what the browser has kept, like a visit does. */
async function visit(kept: Map<string, string>): Promise<typeof import("../src/client/store.ts")> { vi.resetModules(); vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) }); return import("../src/client/store.ts"); }
const kept = (s: Partial<Settings>): Map<string, string> => { const { aids: _, ...old } = defaults(); return new Map([["srl.save", JSON.stringify({ v: 1, settings: { ...old, ...s } })]]); };
const three = (s: Settings): object => ({ abs: s.abs, tc: s.tc, stability: s.stability });
afterEach(() => vi.unstubAllGlobals());

describe("the old Sim driver preset", () => {
  it("is moved to the new numbers, and nothing else is touched", async () => {
    const K = kept({ ...SIM_OLD, auto: false, line: "off", help: 0.3, difficulty: 0.61 }), a = await visit(K); expect(three(a.save.settings)).toEqual(SIM); expect(a.save.settings).toMatchObject({ auto: false, line: "off", help: 0.3, difficulty: 0.61 });
  });
  it("is told once, even if the page was closed before anybody could read it", async () => {
    const K = kept(SIM_OLD), a = await visit(K); K.set("srl.save", JSON.stringify(a.save)); const b = await visit(K); expect(three(b.save.settings)).toEqual(SIM); vi.stubGlobal("window", { setTimeout: (f: () => void) => { f(); return 0; } }); expect(b.tellAids()).toBe(true); expect(b.tellAids()).toBe(false); vi.stubGlobal("window", undefined);
    const c = await visit(K); expect(c.tellAids()).toBe(false); expect(three(c.save.settings)).toEqual(SIM);
  });
  it("can be chosen again by hand, and then it stays", async () => { const K = kept({ ...SIM_OLD, aids: AIDS }), a = await visit(K); expect(three(a.save.settings)).toEqual(SIM_OLD); expect(a.tellAids()).toBe(false); });
  it.each([{ abs: 0.4, tc: 0.2, stability: 0.1 }, { abs: 0.5, tc: 0.2, stability: 0 }, { abs: 0.4, tc: 0, stability: 0 }, { abs: 0, tc: 0, stability: 0 }, { abs: 1, tc: 0.7, stability: 0.4 }])("leaves what somebody chose for themselves: %o", async (own) => { const a = await visit(kept(own)); expect(three(a.save.settings)).toEqual(own); expect(a.save.settings.aids).toBe(AIDS); expect(a.tellAids()).toBe(false); });
  it("says nothing to somebody who is here for the first time", async () => { const a = await visit(new Map()); expect(a.tellAids()).toBe(false); expect(a.save.settings.aids).toBe(AIDS); });
  it("is moved as well when it comes in a packed save from before", async () => {
    const { aids: _, ...old } = { ...defaults(), ...SIM_OLD }, here = { ...(await visit(new Map())).save } as Save, { save: s } = await unpack(await pack({ ...here, settings: old as Settings }, false), here, false); expect(three({ ...defaults(), ...s.settings })).toEqual(SIM_OLD); expect(aidsFrom(s.settings)).toEqual({ ...SIM, aids: 0 });
    const { save: later } = await unpack(await pack({ ...here, settings: { ...defaults(), ...SIM_OLD } }, false), here, false); expect(aidsFrom(later.settings)).toEqual({ aids: AIDS });
  });
});
