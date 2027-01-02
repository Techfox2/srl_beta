import { describe, expect, it, vi } from "vitest";
/* The page needs a browser, its decisions don't. */
vi.mock("../src/client/ui/kit.ts", () => ({ ask: vi.fn(), button: vi.fn(), corner: { pause: null }, layer: vi.fn(), toast: vi.fn() }));
vi.mock("../src/client/audio/audio.ts", () => ({ audio: {} }));
vi.mock("../src/client/input.ts", () => ({ isWheel: vi.fn(), pads: () => [], readSource: () => 0, rigReady: () => false }));
vi.mock("../src/client/wheel/force.ts", () => ({ ffb: {} }));
import { begins, climb, follows, type Force, offers, type Pull, rimSays, says, STEPS } from "../src/client/game/wheelforce.ts";

const wheel = (state: Force["state"], o: Partial<Force> = {}): Pick<Force, "state" | "name" | "words" | "tried" | "astray"> => ({ state, name: state === "ready" || state === "mute" ? "G29 Driving Force Racing Wheel" : "", words: "", tried: false, ...o });
describe("what the page says", () => {
  it("has one button at most that connects or tries, and only where that can work", () => {
    expect((["unsupported", "barred", "none", "opening", "ready", "mute"] as const).map((s) => says(wheel(s)).press)).toEqual([null, null, "ask", null, "test", "ask"]);
    expect(says(wheel("none")).label).toBe("Let the wheel pull"); expect(says(wheel("ready")).label).toBe("Try it"); expect(says(wheel("ready", { tried: true })).label).toBe("Try it again");
    for (const s of ["unsupported", "barred", "none", "opening", "ready", "mute"] as const) { const x = says(wheel(s)); expect(x.line, s).toMatch(/\.$/); expect(x.help, s).toMatch(/\.$/); expect(!!x.label, s).toBe(!!x.press); expect(x.line + x.help).not.toMatch(/undefined|!|  /); }
  });
  it("says what helps", () => {
    expect(says(wheel("unsupported")).help).toMatch(/Chrome and Edge on a computer/); expect(says(wheel("barred")).help).toMatch(/window of its own/);
    /* Chrome itself would be told to use Chrome otherwise. */ expect(says(wheel("unsupported"), 1, false).help).toMatch(/https/); expect(says(wheel("unsupported"), 1, false).help).not.toMatch(/Chrome/);
    const m = says(wheel("mute", { words: "Nobody understands it." })); expect(m.fox).toBe(true); expect(m.line).toContain("G29"); expect(m.help).toContain("Nobody understands it. Some wheels"); expect(says(wheel("none", { words: "Your wheel is gone." })).help).toBe("Your wheel is gone."); expect(says(wheel("ready")).fox).toBe(false);
  });
  it("says it when a wheel ran the wrong way on the road", () => { const s = says(wheel("ready", { astray: true })); expect(s.line).toMatch(/wrong way/); expect(s.press).toBe("test"); });
  it("tells somebody whose slider is at 0", () => { expect(says(wheel("ready", { tried: true }), 0).help).toMatch(/at 0/); expect(says(wheel("ready", { tried: true }), 0.7).help).not.toMatch(/at 0/); });
});
describe("when the game points to it", () => {
  const yes = { rig: true, stick: false, strength: 0.7, asked: false };
  it("once, to somebody with a wheel that could pull and doesn't", () => { expect(offers("none", yes)).toBe(true); for (const s of ["unsupported", "barred", "opening", "ready", "mute"] as const) expect(offers(s, yes), s).toBe(false); });
  it("not to controllers, not without a wheel, not twice, and not to somebody who has turned it off", () => { for (const o of [{ stick: true }, { rig: false }, { asked: true }, { strength: 0 }]) expect(offers("none", { ...yes, ...o })).toBe(false); });
});
describe("the test", () => {
  const p = (...x: number[]): Pull[] => x.map((rim, i) => ({ dir: i % 2 ? -1 : 1, rim }));
  it("reads the rim", () => {
    expect(rimSays(p(0.04, -0.03))).toBe(1); expect(rimSays(p(-0.04, 0.03))).toBe(-1); expect(rimSays(p(0, 0, 0.002, -0.004, 0.03, -0.05))).toBe(1);
    /* A hand that isn't quite still, no wheel set up, or one that is held tight. */ expect(rimSays(p(0.004, -0.006))).toBe(0); expect(rimSays(p(0, 0))).toBe(0); expect(rimSays([])).toBe(0);
  });
  it("doesn't take a driver who steers for the wheel", () => { expect(rimSays(p(0.2))).toBe(0); expect(rimSays(p(0.2, 0.2))).toBe(0); expect(rimSays(p(0.05, -0.05, -0.3))).toBe(0); expect(rimSays(p(-0.05, 0.05, 0.3))).toBe(0); });
  /** A pretend wheel: `grip` is what it takes to move it, `way` -1 turns it the wrong way round. */
  const rig = (grip: number, way = 1) => { let at = 0; const log: [number, number, number][] = []; return { log, rim: () => at, w: { nudge: async (dir: 1 | -1, k: number, ms: number) => { log.push([dir, k, ms]); if (k > grip) at += dir * way * k * 0.3; return true; } } }; }, now = async () => undefined;
  it("begins very low, goes both ways each time and rises in small steps up to a low end", async () => {
    const { w, log, rim } = rig(9), steps: number[] = [], r = await climb(w, rim, () => true, (s) => steps.push(s), now); expect(r).toEqual({ step: STEPS.length - 1, rim: 0 }); expect(steps).toEqual(STEPS.map((_, i) => i)); expect(log.map((x) => x[0])).toEqual(STEPS.flatMap(() => [1, -1])); expect(log.map((x) => x[1])).toEqual(STEPS.flatMap((k) => [k, k]));
    expect(STEPS[0]).toBeLessThanOrEqual(0.05); expect(STEPS.at(-1)).toBeLessThanOrEqual(0.25); STEPS.forEach((k, i) => { if (i) { expect(k).toBeGreaterThan(STEPS[i - 1]!); expect(k - STEPS[i - 1]!).toBeLessThan(0.07); } }); for (const [, , ms] of log) expect(ms).toBeLessThanOrEqual(500);
  });
  it("gets no stronger once the rim turns, and sees which way", async () => { const a = rig(0.1), r = await climb(a.w, a.rim, () => true, undefined, now); expect(r).toEqual({ step: 3, rim: 1 }); expect(a.log).toHaveLength(8); const b = rig(0.1, -1); expect((await climb(b.w, b.rim, () => true, undefined, now))!.rim).toBe(-1); });
  it("stops in the middle of it", async () => {
    let on = true; const { w, log, rim } = rig(9), r = await climb({ nudge: async (d, k, ms) => { await w.nudge(d, k, ms); if (log.length === 3) on = false; return on; } }, rim, () => on, undefined, now); expect(r).toEqual({ step: 1, rim: 0 }); expect(log).toHaveLength(3);
    const none = rig(9); await climb(none.w, none.rim, () => false, undefined, now); expect(none.log).toHaveLength(0);
    /* Cut short by nobody here: another window, or the plug. It doesn't go on by itself. */ let n = 0; expect(await climb({ nudge: async () => ++n < 4 }, () => 0, () => true, undefined, now)).toBeNull(); expect(n).toBe(4);
  });
  it("begins with less on a strong wheel, and never with more than the driver chose", () => { expect(begins(0.7, 0, "MOZA R9 Base")).toBe(0.35); expect(begins(0.7, 1, "MOZA R9 Base")).toBe(0.35); expect(begins(0.2, 0, "MOZA R9 Base")).toBe(0.2); expect(begins(0.7, 2, "MOZA R9 Base")).toBe(0.7); expect(begins(0.7, 0, "G29 Driving Force Racing Wheel")).toBe(0.7); expect(begins(0.7, 1, "Logitech G920")).toBe(0.7); });
  it("lets the driver decide, and doesn't turn it round for ever", () => { expect(follows("right", 0)).toBe("good"); expect(follows("right", 2)).toBe("good"); expect(follows("left", 0)).toBe("turn"); expect(follows("left", 1)).toBe("turn"); expect(follows("left", 2)).toBe("help"); expect(follows("nothing", 0)).toBe("help"); });
});
