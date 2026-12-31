import { afterEach, describe, expect, it, vi } from "vitest";
import { type Around, BAND, FADE, ffb, FILTERS, ForceFeedback, GUARD, LOW, PACE } from "../src/client/wheel/force.ts";
import type { HidDevice, HidFilter, Language, Speaker } from "../src/client/wheel/hid.ts";
import { ClassicWheel, HidppWheel } from "./fake/logitech.ts";
import { FakePid } from "./fake/pid.ts";

/** A pretend wheel on a pretend desk, with a clock that only moves when it is told to. */
class Wheel extends EventTarget {
  opened = false; opens = 0; closes = 0; collections = []; readonly vendorId: number; readonly productId: number; readonly productName: string; /** What it has heard. */ log: (readonly [what: "start" | "push" | "stop" | "damp" | "range", n: number, at: number])[] = [];
  /** Milliseconds that each order needs, Infinity for one that never arrives. */ slow = 0; startSlow = 0; /** What is thrown at the next orders. */ broken: Error | null = null; locked = false; refuses: Error | null = null; fuse: number | undefined = undefined; /** Neither a brake nor a range. */ plain = false; force = 0;
  constructor(vendorId = 0x1234, productId = 0x0001, productName = "Pretend Wheel") { super(); this.vendorId = vendorId; this.productId = productId; this.productName = productName; }
  async open(): Promise<void> { this.opens++; if (this.locked) throw new Error("Failed to open the device."); this.opened = true; } async close(): Promise<void> { this.closes++; this.opened = false; }
  get heard(): string[] { return this.log.map(([w]) => w); } get pushes(): number[] { return this.log.filter(([w]) => w === "push").map(([, n]) => n); }
}
interface Job { at: number; f: () => void }
class Desk {
  now = 0; jobs = new Set<Job>(); here: Wheel[] = []; shown: Wheel[] = []; filters: HidFilter[] = []; looks = 0; no: Error | null = null; hid = new EventTarget(); page = new EventTarget(); doc = Object.assign(new EventTarget(), { hidden: false }); shut = false; box = new Map<string, string>(); f: ForceFeedback;
  constructor(o: Partial<Around> = {}) { this.f = this.make(o); }
  later = (f: () => void, ms: number): (() => void) => { const j = { at: this.now + ms, f }; this.jobs.add(j); return () => this.jobs.delete(j); };
  wait = (ms: number): Promise<void> => (ms === 0 ? Promise.resolve() : new Promise((r) => { if (ms < Infinity) this.later(r, ms); }));
  speaks = (name: string, fits: (d: Wheel) => boolean = () => true): Language => ({ name, fits: (d) => fits(d as unknown as Wheel), speak: (x) => {
    const d = x as unknown as Wheel, say = async (what: Wheel["log"][number][0], n: number, ms = d.slow): Promise<void> => { d.log.push([what, n, this.now]); if (d.broken) throw d.broken; await this.wait(ms); };
    return { fuse: d.fuse, start: async (r: number) => { await say("start", r, d.startSlow); if (d.refuses) throw d.refuses; }, push: async (v: number) => { d.force = v; await say("push", v); }, stop: async () => { d.force = 0; await say("stop", 0); }, ...(d.plain ? {} : { damp: (k: number) => say("damp", k), range: (r: number) => say("range", r) }) } satisfies Speaker;
  } });
  make(o: Partial<Around> = {}): ForceFeedback {
    const hid = Object.assign(this.hid, { getDevices: async () => { this.looks++; if (this.no) throw this.no; return this.here as unknown as HidDevice[]; }, requestDevice: async (q: { filters: HidFilter[] }) => { this.filters = q.filters; if (this.no) throw this.no; this.here.push(...this.shown.filter((d) => !this.here.includes(d))); return this.shown as unknown as HidDevice[]; } });
    return (this.f = new ForceFeedback({ hid: hid as unknown as Around["hid"], languages: [this.speaks("one")], store: { getItem: (k) => this.box.get(k) ?? null, setItem: (k, v) => void this.box.set(k, v) }, page: this.page, doc: this.doc, barred: () => this.shut, now: () => this.now, later: this.later, ...o }));
  }
  /** Lets everything happen that has been promised already. */ async settle(): Promise<void> { for (let i = 0; i < 40; i++) await null; }
  async go(ms: number): Promise<void> { const end = this.now + ms; await this.settle(); for (;;) { const j = [...this.jobs].filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!j) break; this.jobs.delete(j); this.now = Math.max(this.now, j.at); j.f(); await this.settle(); } this.now = end; }
  /** Pictures, sixty a second. */ async drive(ms: number, force: number | ((t: number) => number), damp = 0): Promise<void> { for (let t = 0; t < ms; t += 1000 / 60) { this.f.push(typeof force === "number" ? force : force(t), damp); await this.go(1000 / 60); } }
  say(on: EventTarget, type: string, device?: Wheel): void { on.dispatchEvent(Object.assign(new Event(type), device ? { device } : {})); }
  plug(d: Wheel): void { this.here.push(d); this.say(this.hid, "connect", d); } pull(d: Wheel): void { this.here = this.here.filter((x) => x !== d); d.opened = false; d.broken = new Error("The device is gone."); this.say(this.hid, "disconnect", d); }
}
/** A wheel that was allowed some other day, has passed the test, and is open. */
async function ready(tried = true): Promise<[Desk, Wheel]> { const k = new Desk(), w = new Wheel(); k.here = [w]; await k.f.wake(540); if (tried) k.f.tried = true; w.log = []; return [k, w]; }
const last = (w: Wheel): number => w.pushes.at(-1) ?? 0;

describe("finding the wheel", () => {
  it("does nothing at all where there is no browser", async () => { expect(ffb.state).toBe("unsupported"); expect(ffb.supported).toBe(false); expect(ffb.words).toMatch(/Chrome and Edge/); ffb.push(1); ffb.rest(); ffb.range(900); await ffb.wake(540); await ffb.ask(540); expect(await ffb.nudge(1, 0.2, 100)).toBe(false); ffb.tried = true; expect(ffb.tried).toBe(false); });
  it("opens a wheel that was allowed before without a press, and only once", async () => {
    const k = new Desk(), w = new Wheel(), seen: string[] = []; k.here = [w]; k.f.onChange.add(() => seen.push(k.f.state)); expect(k.f.state).toBe("none"); await Promise.all([k.f.wake(900), k.f.wake(900), k.f.wake(900)]); await k.f.wake(900);
    expect(k.f.state).toBe("ready"); expect(k.f.name).toBe("Pretend Wheel"); expect([w.opens, k.looks]).toEqual([1, 1]); expect(w.log.filter(([x]) => x === "start").map(([, n]) => n)).toEqual([900]); expect(seen).toEqual(["opening", "ready"]);
  });
  it("without a wheel there is nothing to say, and nobody is bothered", async () => { const k = new Desk(); let n = 0; k.f.onChange.add(() => n++); await k.f.wake(540); expect(k.f.state).toBe("none"); expect(n).toBe(0); expect(k.f.words).not.toBe(""); });
  it("shows wheels in the browser's list, takes the part that listens, and forgives a list that was closed", async () => {
    const k = new Desk(), pad = new Wheel(0x046d, 0xc262, "G920, buttons"), ear = new Wheel(0x046d, 0xc262, "G920"); k.make({ languages: [k.speaks("none", () => false), k.speaks("one", (d) => d === ear)] }); await k.f.ask(540); expect(k.f.state).toBe("none"); expect(k.filters).toEqual(FILTERS); expect(k.filters).toContainEqual({ usagePage: 0x0f }); expect(k.filters.some((x) => x.vendorId === 0x046d && x.productId === undefined && x.usagePage === undefined), "no mice").toBe(false);
    k.shown = [pad, ear]; await k.f.ask(540); expect(k.f.state).toBe("ready"); expect([pad.opens, ear.opens]).toEqual([0, 1]); k.shown = []; await k.f.ask(540); expect(k.f.state).toBe("ready"); k.no = Object.assign(new Error("no"), { name: "NotFoundError" }); await k.f.ask(540); expect(k.f.state).toBe("ready");
  });
  it("another choice lets go of the wheel before it, and the same one starts afresh", async () => { const [k, w] = await ready(), v = new Wheel(0x1234, 2, "Second"); await k.drive(500, 0.5); k.shown = [v]; w.slow = 20; const p = k.f.ask(540); await k.settle(); expect([k.f.state, k.f.name]).toEqual(["opening", "Second"]); await k.go(100); await p; expect([k.f.state, k.f.name]).toEqual(["ready", "Second"]); expect(w.heard.at(-1)).toBe("stop"); expect(w.closes).toBe(1); k.shown = [v]; const q = k.f.ask(540); await k.go(100); await q; expect([v.opens, v.closes, k.f.state]).toEqual([2, 1, "ready"]); });
  it("says so when the page around it forbids it", async () => {
    const k = new Desk(); k.shut = true; await k.f.wake(540); expect([k.f.state, k.looks]).toEqual(["barred", 0]); k.shut = false; expect(k.f.state).toBe("none");
    k.no = Object.assign(new Error("Must be handling a user gesture to show a permission request."), { name: "SecurityError" }); await k.f.ask(540); expect(k.f.state, "that was only a missing press").toBe("none"); k.no = Object.assign(new Error('Access to the feature "hid" is disallowed by permissions policy.'), { name: "SecurityError" }); await k.f.wake(540); expect(k.f.state).toBe("barred"); expect(k.f.barred).toBe(true);
  });
  it("a wheel that speaks another language, one that is held by somebody else, and one that says no", async () => {
    const k = new Desk({}), w = new Wheel(); k.make({ languages: [k.speaks("one", () => false)] }); k.here = [w]; await k.f.wake(540); expect([k.f.state, k.f.name, w.opens]).toEqual(["mute", "Pretend Wheel", 0]); expect(k.f.words).toMatch(/languages/);
    const l = new Desk(), v = new Wheel(); v.locked = true; l.here = [v]; await l.f.wake(540); expect(l.f.state).toBe("mute"); expect(l.f.words).toMatch(/Close other games/); v.locked = false; await l.f.wake(540); expect(l.f.state).toBe("ready");
    const m = new Desk(), x = new Wheel(); x.refuses = new Error("Set the switch to PS3."); m.here = [x]; await m.f.wake(540); expect([m.f.state, m.f.words, x.opened]).toEqual(["mute", "Set the switch to PS3.", false]);
  });
  it("tries the next language when the first one gets no answer, and the wheel of last time before any other", async () => {
    const k = new Desk(), a = new Wheel(1, 1, "A"), b = new Wheel(1, 2, "B"); a.refuses = new Error("No."); k.make({ languages: [k.speaks("x", (d) => d === a), k.speaks("y", (d) => d === b)] }); k.here = [a, b]; await k.f.wake(540); expect([k.f.state, k.f.name, a.closes]).toEqual(["ready", "B", 1]); a.refuses = null; k.make({ languages: [k.speaks("x", (d) => d === a), k.speaks("y", (d) => d === b)] }); await k.f.wake(540); expect(k.f.name).toBe("B");
  });
  it("one that never gets ready doesn't keep the others waiting for ever", async () => { const k = new Desk(), w = new Wheel(); w.startSlow = Infinity; k.here = [w]; const p = k.f.wake(540); await k.go(8000); expect(k.f.state).toBe("opening"); await k.go(3000); await p; expect(k.f.state).toBe("mute"); expect(w.heard).toEqual(["start", "stop"]); expect(w.opened).toBe(false); });
  it("wakes up by itself when a wheel is plugged in, and falls asleep when it is pulled out", async () => {
    const k = new Desk(), w = new Wheel(); k.plug(w); await k.go(1000); expect([k.f.state, k.looks], "nobody has asked for it yet").toEqual(["none", 0]); k.here = []; await k.f.wake(540); k.plug(w); k.plug(new Wheel(1, 2)); k.here.pop(); await k.go(1000); expect([k.f.state, w.opens, k.looks]).toEqual(["ready", 1, 2]);
    await k.drive(300, 0.5); k.pull(w); expect(k.f.state).toBe("none"); expect(k.f.words).toMatch(/Plug it back in/); await k.drive(300, 0.5); expect(k.f.state).toBe("none"); w.broken = null; w.log = []; k.plug(w); await k.go(1000); expect(k.f.state).toBe("ready"); await k.drive(100, 0.5); expect(Math.abs(last(w)), "low again").toBeLessThan(0.05);
  });
  it("one that goes while it is being opened is gone, not broken", async () => { const k = new Desk(), w = new Wheel(); w.startSlow = 100; k.here = [w]; const p = k.f.wake(540); await k.go(50); k.pull(w); await k.go(100); await p; expect(k.f.state).toBe("none"); });
  it("a wheel that turns into another device tells its story, whether it has left already or not", async () => { for (const early of [true, false]) { const k = new Desk(), w = new Wheel(); w.startSlow = 50; w.refuses = Object.assign(new Error("Press once more."), { name: "Switched" }); k.make({ languages: [k.speaks("a"), k.speaks("b")] }); k.here = [w]; const p = k.f.wake(540); if (early) { await k.go(20); k.pull(w); w.broken = null; } await k.go(100); await p; if (!early) k.pull(w); expect([k.f.state, k.f.words, w.opens]).toEqual(["mute", "Press once more.", 1]); } });
});

describe("the way out to the wheel", () => {
  it("one report at a time, and only the newest wish follows", async () => {
    const [k, w] = await ready(); await k.drive(1500, 0.4); w.slow = 100; w.log = []; k.f.push(0.41); k.f.push(0.42); k.f.push(0.43); k.f.push(0.44); await k.go(1); expect(w.pushes.length).toBe(1); await k.go(99); expect(w.pushes.length).toBe(2); expect(last(w)).toBeCloseTo(0.44, 2); await k.go(20); expect(w.pushes.length).toBe(2);
  });
  it("off is never lost, and nothing that waited comes after it", async () => {
    const [k, w] = await ready(); await k.drive(1500, 0.6); w.slow = 40; w.log = []; k.f.push(0.61); k.f.push(0.62); k.f.rest(); expect(w.heard).toEqual(["push"]); await k.go(41); expect(w.heard).toEqual(["push", "stop"]); await k.go(1000); expect(w.heard).toEqual(["push", "stop"]); expect(w.force).toBe(0);
  });
  it("off goes out beside a report that doesn't arrive, and then the wheel is given up", async () => {
    const [k, w] = await ready(); await k.drive(1500, 0.6); w.slow = Infinity; w.log = []; k.f.push(0.61); k.f.rest(); await k.go(60); expect(w.heard).toEqual(["push", "stop"]); await k.go(1000); expect(k.f.state).toBe("mute"); expect(k.f.words).toMatch(/stopped answering/); expect(w.force).toBe(0); expect(w.opened).toBe(false);
    w.slow = 0; await k.go(2000); expect(k.f.state, "one more try by itself").toBe("ready");
  });
  it("a push that hangs is noticed even while the driving goes on", async () => { const [k, w] = await ready(); await k.drive(1500, 0.6); w.slow = Infinity; await k.drive(500, (t) => 0.6 + t / 5000); expect(k.f.state).toBe("mute"); expect(w.heard.at(-1)).toBe("stop"); });
  it("the wheel says no in the middle of it: off, closed, and one more try, not one after the other", async () => {
    const [k, w] = await ready(); await k.drive(1000, 0.6); w.broken = new Error("Lost it."); k.f.push(0.7); await k.settle(); expect([k.f.state, k.f.words, w.opened, w.heard.at(-1)]).toEqual(["mute", "Lost it.", false, "stop"]); await k.go(1500); const n = w.opens; await k.go(20000); expect(w.opens).toBe(n + 1); expect(k.f.state).toBe("mute"); w.broken = null; await k.f.wake(540); expect(k.f.state).toBe("ready");
  });
  it("tells the range when it changes, and never while it pulls", async () => { const [k, w] = await ready(); k.f.range(540); await k.settle(); expect(w.log).toEqual([]); k.f.range(900); await k.settle(); expect(w.log.map(([x, n]) => [x, n])).toEqual([["range", 900]]); await k.drive(1000, 0.5); w.log = []; k.f.range(360); await k.drive(200, 0.5); expect(w.heard).not.toContain("range"); k.f.rest(); await k.settle(); expect(w.heard.slice(-2)).toEqual(["stop", "range"]); for (const x of [NaN, -1, 0]) k.f.range(x); await k.settle(); expect(w.heard.at(-1)).toBe("range"); });
  it("the brake in the wheel doesn't stand in the way of the force, and a wheel without one is fine too", async () => { const [k, w] = await ready(); await k.drive(2000, 0.5, 0.3); expect(w.log.filter(([x]) => x === "damp").map(([, n]) => n)).toEqual([0.3]); w.log = []; let t = 0; for (; t < 60; t++) { k.f.push(0.5, t / 60); await k.go(1000 / 60); } expect(w.heard.filter((x) => x === "damp").length).toBeLessThanOrEqual(6); expect(w.heard.filter((x) => x === "push").length).toBeGreaterThanOrEqual(8); const l = new Desk(), v = new Wheel(); v.plain = true; l.here = [v]; await l.f.wake(540); l.f.tried = true; l.f.range(900); await l.drive(1500, 0.5, 0.3); expect(v.force).toBeCloseTo(0.5, 2); expect(new Set(v.heard)).toEqual(new Set(["start", "push"])); });
  it("says the same again for wheels that let go by themselves", async () => { const k = new Desk(), w = new Wheel(); w.fuse = 150; k.here = [w]; await k.f.wake(540); await k.drive(1500, 0.4); const at = w.log.filter(([x]) => x === "push").map(([, , t]) => t).filter((t) => t > 1100); for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeLessThan(80); expect(at.length).toBeGreaterThan(5); });
  it("never throws, whatever it is given", async () => { const [k, w] = await ready(); for (const x of [NaN, Infinity, -Infinity, 99, undefined as unknown as number]) { k.f.push(x, x); await k.go(16); } expect(w.pushes.every((x) => Math.abs(x) <= 1)).toBe(true); k.f.onChange.add(() => { throw new Error("a page"); }); const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined); k.f.tried = false; expect(quiet).toHaveBeenCalled(); quiet.mockRestore(); });
});

describe("the guard", () => {
  it("lets go when no picture has come for a moment, and not before", async () => { const [k, w] = await ready(); await k.drive(1500, 0.6); w.log = []; k.f.push(0.6); await k.go(GUARD - 2); expect(w.heard).not.toContain("stop"); await k.go(4); expect(w.heard.at(-1)).toBe("stop"); await k.go(5000); expect(w.heard.filter((x) => x === "stop").length).toBe(1); expect(w.force).toBe(0); });
  it("a short hitch passes", async () => { const [k, w] = await ready(); await k.drive(1500, 0.6); w.log = []; for (let i = 0; i < 20; i++) { k.f.push(0.6); await k.go(GUARD - 10); } expect(w.heard).not.toContain("stop"); expect(w.force).toBeCloseTo(0.6, 2); });
  it("a page that hung for seconds doesn't go on where it was", async () => { const [k, w] = await ready(); await k.drive(1500, 0.6); w.log = []; /* No timer has had its turn yet. */ k.now += 2000; k.f.push(0.6); expect(w.heard).toEqual(["stop"]); await k.drive(50, 0.6); expect(w.force).toBeLessThan(0.03); });
  it.each(["pagehide", "beforeunload", "freeze", "visibilitychange"])("%s: off in the same moment, even with a report on its way", async (what) => {
    for (const slow of [0, 50]) {
      const [k, w] = await ready(); await k.drive(1500, 0.6); w.slow = slow; w.log = []; k.f.push(0.65); if (slow) expect(w.heard).toEqual(["push"]); else await k.settle();
      if (what === "visibilitychange") k.doc.hidden = true; k.say(what === "freeze" || what === "visibilitychange" ? k.doc : k.page, what); /* Nobody has waited for anything here. */ expect(w.heard.at(-1)).toBe("stop"); expect(w.force).toBe(0); await k.drive(700, 0.6); expect(w.force, "pictures that still come are no wish").toBe(0);
    }
  });
  it("a page that was hidden begins low again", async () => { const [k, w] = await ready(); await k.drive(1500, 0.6); k.doc.hidden = true; k.say(k.doc, "visibilitychange"); await k.drive(3000, 0.6); expect(w.force).toBe(0); k.doc.hidden = false; k.say(k.doc, "visibilitychange"); await k.drive(60, 0.6); expect(w.force).toBeLessThan(0.03); await k.drive(1500, 0.6); expect(w.force).toBeCloseTo(0.6, 2); });
  it("without the focus it lets go, and fades back in for somebody with a second screen", async () => { const [k, w] = await ready(); await k.drive(1500, 0.6); k.say(k.page, "blur"); await k.settle(); expect(w.force).toBe(0); await k.drive(50, 0.6); expect(w.force).toBeLessThan(0.03); await k.drive(1500, 0.6); expect(w.force).toBeCloseTo(0.6, 2); });
  it("comes back when the browser had put the page away and closed the wheel", async () => { const [k, w] = await ready(); w.opened = false; k.say(k.page, "pageshow"); await k.go(10); expect([k.f.state, w.opens]).toEqual(["ready", 2]); k.say(k.page, "pageshow"); await k.go(10); expect(w.opens).toBe(2); });
});

describe("how strong, and how suddenly", () => {
  it("begins low after every rest", async () => { const [k, w] = await ready(); for (let n = 0; n < 2; n++) { w.log = []; await k.drive(FADE * 0.25, 0.8); expect(last(w)).toBeLessThan(0.2); await k.drive(FADE * 0.25, 0.8); expect(last(w)).toBeLessThan(0.45); await k.drive(FADE * 0.6, 0.8); expect(last(w)).toBeCloseTo(0.8, 2); k.f.rest(); await k.settle(); } });
  it("grows no faster than a hand can follow, but knocks come through, and less is allowed at once", async () => {
    const [k, w] = await ready(); await k.drive(1200, 0); w.log = []; await k.drive(400, 1); const p = w.log.filter(([x]) => x === "push"); expect(p[0]![1]).toBeLessThanOrEqual(BAND + PACE / 60 + 0.001); for (const [, n, t] of p) expect(n).toBeLessThanOrEqual(BAND + (PACE * (t - p[0]![2] + 1000 / 59)) / 1000 + 0.001); expect(last(w)).toBe(1);
    await k.drive(300, 0.5); w.log = []; await k.drive(200, (t) => (Math.round((t * 60) / 1000) % 2 ? 0.4 : 0.6)); expect(Math.max(...w.pushes)).toBeCloseTo(0.6, 2); expect(Math.min(...w.pushes)).toBeCloseTo(0.4, 2);
    await k.drive(300, 0.9); w.log = []; k.f.push(-0.9); await k.settle(); expect(last(w), "through the middle at once, and then slowly").toBeGreaterThanOrEqual(-BAND - PACE / 20); expect(last(w)).toBeLessThan(0);
  });
  it("keeps that promise for what goes out, at any number of pictures and however late the wheel answers", async () => {
    let seed = 5; const dice = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (const fps of [15, 30, 60, 144]) for (let run = 0; run < 6; run++) {
      const [k, w] = await ready(); await k.drive(1100, 0.001); w.log = []; const said: [number, number][] = [[k.now, w.force]]; let wish = 0; for (let n = 0; n < fps * 4; n++) { w.slow = dice() < 0.08 ? 60 + dice() * 190 : dice() * 12; if (dice() < 0.2) wish = dice() * 2.4 - 1.2; k.f.push(wish); await k.go(1000 / fps); } for (const [x, n, t] of w.log) if (x === "push" || x === "stop") said.push([t, n]);
      expect(said.length).toBeGreaterThan(fps); for (let i = 1; i < said.length; i++) { const [t, x] = said[i]!, [, was] = said[i - 1]!, had = x * was > 0 ? Math.abs(was) : 0; expect(Math.abs(x) - had, `${fps} pictures, one step`).toBeLessThanOrEqual(BAND + 1e-9); for (let j = i - 1; j >= 0 && t - said[j]![0] < 400; j--) { const [t0, y] = said[j]!, from = x * y > 0 ? Math.abs(y) : 0; expect(Math.abs(x) - from, `${fps} pictures, ${t - t0} ms`).toBeLessThanOrEqual(BAND + (PACE * (t - t0)) / 1000 + 1e-9); } }
    }
    const [k, w] = await ready(); await k.drive(1100, 0.001); w.slow = 200; k.f.push(0.002); await k.go(1); w.slow = 0; w.log = []; await k.drive(400, 1); expect(w.pushes[0], "after an answer that took 200 ms").toBeLessThanOrEqual(BAND + 0.01); expect(last(w)).toBeGreaterThan(0.8);
  });
  it("stays weak until the wheel has passed the test, and keeps its feel", async () => { const [k, w] = await ready(false); expect(k.f.words).toMatch(/gently/); await k.drive(1500, 1); expect(w.force).toBeLessThanOrEqual(LOW); expect(w.force).toBeGreaterThan(LOW * 0.95); await k.drive(1500, 0.1); expect(w.force).toBeGreaterThan(0.08); k.f.tried = true; await k.drive(1500, 1); expect(w.force).toBe(1); });
  it("a wheel that runs the wrong way gets nothing more until it has been tried", async () => {
    const [k, w] = await ready(false); let told = 0; await k.drive(1500, 0.5); expect(k.f.astray).toBe(false); k.f.onChange.add(() => told++); k.f.push(0.5, 0.2, true); await k.settle(); expect([k.f.astray, k.f.state, w.force, w.heard.at(-1), told]).toEqual([true, "ready", 0, "stop", 1]); expect(k.f.words).toMatch(/wrong way.*test/); await k.drive(1500, 0.5); expect([w.force, told]).toEqual([0, 1]);
    /* The test page may still pull. */ void k.f.nudge(1, 0.2, 300); await k.go(150); expect(w.force).toBeCloseTo(0.2, 2); await k.go(300); k.f.reversed = true; expect(k.f.astray).toBe(false); k.f.tried = true; await k.drive(1500, 0.5); expect(w.force).toBeCloseTo(-0.5, 2); k.f.push(0.5, 0, true); expect(k.f.astray, "one that has passed isn't doubted").toBe(false);
  });
  it("remembers for each wheel whether it was tried and turns the other way", async () => {
    const [k, w] = await ready(false); await k.drive(1200, 0.2); expect(w.force).toBeGreaterThan(0); k.f.reversed = true; k.f.tried = true; await k.drive(1200, 0.5); expect(w.force).toBeCloseTo(-0.5, 2); expect(JSON.parse(k.box.get("srl.wheel")!)).toEqual({ last: "1234:0001", wheels: { "1234:0001": { reversed: true, tried: true } } });
    const f = k.make(); await f.wake(540); expect([f.reversed, f.tried]).toEqual([true, true]); k.here = [new Wheel(0x1234, 0x0002)]; const g = k.make(); await g.wake(540); expect([g.reversed, g.tried]).toEqual([false, false]);
  });
  it("rubbish in the browser's memory is a new wheel, and so is no memory at all", async () => {
    for (const x of ["", "{", "null", "7", "[]", '{"last":5,"wheels":7}', '{"wheels":{"1234:0001":null}}', '{"wheels":{"1234:0001":{"tried":"yes","reversed":1}}}', '{"wheels":["a"]}']) { const k = new Desk(), w = new Wheel(); k.box.set("srl.wheel", x); k.here = [w]; await k.f.wake(540); expect([k.f.state, k.f.tried, k.f.reversed], x).toEqual(["ready", false, false]); }
    const k = new Desk(), bad = (): never => { throw new Error("blocked"); }; k.make({ store: { getItem: bad, setItem: bad } }); k.here = [new Wheel()]; await k.f.wake(540); k.f.tried = true; expect(k.f.tried).toBe(true);
  });
});

describe("one gentle pull for the test page", () => {
  it("rises and falls softly, stays low, ends by itself and says when", async () => {
    const [k, w] = await ready(); let end: boolean | null = null; void k.f.nudge(1, 0.2, 450).then((x) => { end = x; }); await k.go(440); expect(end).toBeNull(); const p = w.pushes; expect(Math.max(...p)).toBeCloseTo(0.2, 3); expect(Math.min(...p)).toBeGreaterThanOrEqual(0); for (let i = 1; i < p.length; i++) expect(Math.abs(p[i]! - p[i - 1]!)).toBeLessThan(0.06); await k.go(40); expect(end).toBe(true); expect(w.heard.at(-1)).toBe("stop"); expect(w.force).toBe(0); const n = w.log.length; await k.go(3000); expect(w.log.length).toBe(n);
  });
  it("is never strong or long, goes to the left as well, and knows a wheel that turns the other way", async () => { const [k, w] = await ready(false); void k.f.nudge(-1, 1, 1e9); await k.go(2900); expect(Math.min(...w.pushes)).toBeCloseTo(-LOW, 5); await k.go(200); expect(w.force).toBe(0); w.log = []; k.f.reversed = true; void k.f.nudge(1, 0.1, 300); await k.go(400); expect(Math.min(...w.pushes)).toBeCloseTo(-0.1, 3); w.log = []; void k.f.nudge(1, NaN, NaN); await k.go(400); expect(w.force).toBe(0); expect(w.pushes.every((x) => x === 0)).toBe(true); });
  it("has nothing to do with the driving, and off ends it at once", async () => {
    const [k, w] = await ready(); await k.drive(1200, 0.9); let end: boolean | null = null; void k.f.nudge(1, 0.1, 600).then((x) => { end = x; }); await k.go(20); w.log = []; await k.drive(200, -0.9); expect(Math.min(...w.pushes)).toBeGreaterThanOrEqual(0); expect(Math.max(...w.pushes)).toBeLessThanOrEqual(0.1); k.f.rest(); await k.settle(); expect(end).toBe(false); expect(w.force).toBe(0); w.log = []; await k.go(1000); expect(w.pushes).toEqual([]);
  });
  it("a second one takes the place of the first, and whatever goes wrong comes back as false", async () => {
    const [k, w] = await ready(); const got: (boolean | string)[] = []; void k.f.nudge(1, 0.1, 600).then((x) => got.push(x)); await k.go(100); void k.f.nudge(-1, 0.1, 300).then((x) => got.push(x)); await k.go(500); expect(got).toEqual([false, true]); void k.f.nudge(1, 0.1, 600).then((x) => got.push(x)); await k.go(100); k.doc.hidden = true; k.say(k.doc, "visibilitychange"); await k.settle(); expect(got[2]).toBe(false); expect(await k.f.nudge(1, 0.1, 100)).toBe(false); k.doc.hidden = false; await k.go(2000);
    void k.f.nudge(1, 0.1, 600).then((x) => got.push(x)); await k.go(100); k.pull(w); await k.settle(); expect(got[3]).toBe(false); expect(await k.f.nudge(1, 0.1, 100)).toBe(false);
  });
});

describe("in a browser", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("finds everything it needs by itself", async () => {
    const w = new Wheel(0x046d, 0xc24f, "G29"), page = new EventTarget(), doc = Object.assign(new EventTarget(), { hidden: false, featurePolicy: { allowsFeature: (): boolean => true, features: () => ["hid"] } }), store = new Map<string, string>(); vi.stubGlobal("window", page); vi.stubGlobal("document", doc); vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) }); vi.stubGlobal("navigator", { hid: Object.assign(new EventTarget(), { getDevices: async () => [w], requestDevice: async () => [w] }) });
    const f = new ForceFeedback(); expect([f.supported, f.barred, f.state]).toEqual([true, false, "none"]); await f.wake(540); /* This wheel has no reports, so no real language fits it. */ expect(f.state).toBe("mute"); doc.featurePolicy.allowsFeature = () => false; expect(f.state).toBe("barred"); doc.featurePolicy.features = () => []; expect(f.barred, "a browser that doesn't know the word forbids nothing").toBe(false);
  });
});
describe("with the real languages, and pretend wheels that read the bytes", () => {
  afterEach(() => { vi.useRealTimers(); });
  it.each([["the old Logitech language", (): [HidDevice, () => number] => { const w = new ClassicWheel(); return [w, () => w.pull]; }], ["Logitech's newer one", (): [HidDevice, () => number] => { const w = new HidppWheel(); return [w, () => w.pull]; }], ["the USB standard", (): [HidDevice, () => number] => { const w = new FakePid(); return [w, () => w.torque]; }]])("%s: found without a press, pulls to the right, and every way to stop stops it", async (_, make) => {
    vi.useFakeTimers(); const [w, felt] = make(), page = new EventTarget(), doc = Object.assign(new EventTarget(), { hidden: false }), f = new ForceFeedback({ hid: Object.assign(new EventTarget(), { getDevices: async () => [w], requestDevice: async () => [w] }) as unknown as Around["hid"], store: null, page, doc, barred: () => false }), run = async (ms: number, x: number): Promise<void> => { for (let t = 0; t < ms; t += 16) { f.push(x, 0.2); await vi.advanceTimersByTimeAsync(16); } };
    const p = f.wake(540); await vi.advanceTimersByTimeAsync(2000); await p; expect(f.words).toMatch(/ready/); f.tried = true; await run(2500, 0.5); expect(felt()).toBeCloseTo(0.5, 1); await run(1500, -0.3); expect(felt()).toBeCloseTo(-0.3, 1);
    await vi.advanceTimersByTimeAsync(GUARD + 60); expect(felt(), "no more pictures").toBe(0); await run(1500, 0.5); expect(felt()).toBeGreaterThan(0.4); f.rest(); await vi.advanceTimersByTimeAsync(30); expect(felt(), "a menu").toBe(0); await run(1500, 0.5); doc.hidden = true; doc.dispatchEvent(new Event("visibilitychange")); await vi.advanceTimersByTimeAsync(30); expect(felt(), "hidden").toBe(0); doc.hidden = false; await run(3000, 0.5); page.dispatchEvent(new Event("pagehide")); /* What went out in this very moment has to be enough. */ for (let i = 0; i < 3; i++) await null; expect(Math.abs(felt()), "gone").toBeLessThan(0.01);
    await vi.advanceTimersByTimeAsync(2000); const n = f.nudge(1, 0.2, 450); await vi.advanceTimersByTimeAsync(225); expect(felt()).toBeCloseTo(0.2, 1); await vi.advanceTimersByTimeAsync(400); expect(await n).toBe(true); expect(felt()).toBe(0); expect(f.state).toBe("ready");
  });
});
