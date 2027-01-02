import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hidpp } from "../src/client/wheel/hidpp.ts";
import type { HidDevice, Speaker } from "../src/client/wheel/hid.ts";
import { classic, outlets } from "../src/client/wheel/logitech.ts";
import { ClassicWheel, HidppWheel, mouse, report } from "./fake/logitech.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const after = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
/** Lets time pass until it is done, and says how long that took. A promise that never ends fails the test. */
async function done<T>(p: Promise<T>, most = 5000): Promise<{ ms: number; error?: string; name?: string }> {
  const from = performance.now(); let out: { ms: number; error?: string; name?: string } | null = null;
  p.then(() => { out = { ms: performance.now() - from }; }, (e: Error) => { out = { ms: performance.now() - from, error: e.message, name: e.name }; });
  while (!out && performance.now() - from < most) await after(10); if (!out) throw new Error(`still waiting after ${most} ms`); return out;
}
/** The way the game does it: a push for every picture. */
async function drive(s: Speaker, force: number | ((ms: number) => number), ms: number, each: () => void = () => undefined): Promise<void> { for (let t = 0; t < ms; t += 16) { await s.push(typeof force === "number" ? force : force(t)); await after(16); each(); } }
const ready = async (l: typeof classic, d: HidDevice, range = 540): Promise<Speaker> => { expect(l.fits(d)).toBe(true); const s = l.speak(d), r = await done(s.start(range)); expect(r.error).toBeUndefined(); return s; };
/** The rhythm of force.ts with a steady force: a look at every picture, and a repeat every 100 ms. Returns the least the wheel ever pulled in between. */
async function steady(s: Speaker, d: HidppWheel, force: number, ms: number): Promise<number> { let least = Infinity, at = -Infinity; for (let t = 0; t < ms; t += 4) { if (t % 16 === 0 && performance.now() - at >= 100) { at = performance.now(); await s.push(force); } await after(4); least = Math.min(least, d.pull); } return least; }
/** Words for a player: whole sentences, nothing shouted, no code from the inside. */
const friendly = (text: string | undefined): void => { expect(text).toBeTruthy(); expect(text).toMatch(/^[A-Z].*\.$/); expect(text).not.toMatch(/!|undefined|0x|NotAllowed|feature|report/i); };

describe("old Logitech wheels", () => {
  it("turns clockwise above zero and the other way below, a little for a little", async () => {
    const d = new ClassicWheel(), s = await ready(classic, d); expect(d.pull).toBe(0);
    await s.push(1); expect(d.pull).toBe(1); await s.push(-1); expect(d.pull).toBe(-1); await s.push(0.25); expect(d.pull).toBeCloseTo(0.25, 1); await s.push(-0.25); expect(d.pull).toBeCloseTo(-0.25, 1);
  });
  it("never gives more than there is, and nothing for a number that isn't one", async () => {
    const d = new ClassicWheel(), s = await ready(classic, d); for (const [f, most] of [[7, 1], [-7, -1], [NaN, 0], [Infinity, 0]] as const) { await s.push(f); expect(d.pull, String(f)).toBe(most); }
  });
  it("is quiet and loose after the start, whatever ran there before", async () => {
    const d = new ClassicWheel(); for (const p of d.places) { p.on = true; p.b = [0x11, 8, 0, 0x80, 0, 0, 0]; } const s = await ready(classic, d); expect(d.running).toBe(0); expect(d.centring).toBe(false); expect(s.fuse).toBeUndefined();
  });
  it("ends the force on a stop instead of leaving one of nothing running, and pulls again afterwards", async () => {
    const d = new ClassicWheel(), s = await ready(classic, d); await s.damp!(0.5); await s.push(0.8); expect(d.running).toBe(2); await s.stop(); expect(d.running).toBe(0); expect([d.pull, d.drag]).toEqual([0, 0]);
    await s.push(0.8); expect(d.pull).toBeCloseTo(0.8, 1); await s.push(0); expect(d.running).toBe(0);
  });
  it("sends the stop before anybody waits, for a page that is being closed", async () => { const d = new ClassicWheel(), s = await ready(classic, d); await s.damp!(1); await s.push(1); void s.stop(); expect(d.running).toBe(0); });
  it("holds against a hand beside the force, never pushes along, and lets go again", async () => {
    const d = new ClassicWheel(), s = await ready(classic, d); await s.push(0.5); await s.damp!(1); expect(d.drag).toBe(1); expect(d.pull).toBeCloseTo(0.5, 1); await s.damp!(0.3); expect(d.drag).toBeGreaterThan(0.2); expect(d.drag).toBeLessThan(0.4); await s.damp!(-1); expect(d.drag).toBe(0); expect(d.pull).toBeCloseTo(0.5, 1);
    const n = d.got.length; for (let i = 0; i < 60; i++) await s.damp!(0.3); expect(d.got.length - n).toBe(1); await s.stop(); expect(d.drag).toBe(0); await s.damp!(0.3); expect(d.drag).toBeGreaterThan(0.2);
  });
  it("tells each wheel its range in its own way, within its limits", async () => {
    for (const id of [0xc299, 0xc29a, 0xc29b, 0xc24f]) { const d = new ClassicWheel(id), s = await ready(classic, d, 540); expect(d.range).toBe(540); await s.range!(5000); expect(d.range).toBe(900); await s.range!(1); expect(d.range).toBe(40); }
    // The Driving Force Pro: what the rim turns and what its axis counts must stay the same, or full lock is out of reach.
    const pro = new ClassicWheel(0xc298, "Driving Force Pro"), s = await ready(classic, pro, 540); expect([pro.range, pro.axis]).toEqual([900, 900]); await s.range!(180); expect([pro.range, pro.axis]).toEqual([200, 200]);
  });
  it("takes the plain wheels as they are: force, but no range and no damper", async () => {
    for (const [id, name] of [[0xc294, "Logitech Driving Force"], [0xc295, "MOMO"], [0xca03, "MOMO Racing"], [0xc293, "WingMan Formula Force GP"]] as const) { const d = new ClassicWheel(id, name), s = await ready(classic, d); expect(s.range).toBeUndefined(); expect(s.damp).toBeUndefined(); expect(d.mode).toBeNull(); expect(d.centring).toBe(false); await s.push(0.5); expect(d.pull).toBeCloseTo(0.5, 1); }
  });
  it("switches a wheel out of the simple mode when it says who it is, and says so", async () => {
    for (const [name, to] of [["G29 Driving Force Racing Wheel", 0xc24f], ["G27 Racing Wheel", 0xc29b], ["G25 Racing Wheel", 0xc299], ["Driving Force GT", 0xc29a], ["Logitech Driving Force Pro", 0xc298]] as const) {
      const d = new ClassicWheel(0xc294, name), r = await done(classic.speak(d).start(540)); expect(d.mode, name).toBe(to); expect(r.name).toBe("Switched"); friendly(r.error); expect(r.error).toMatch(/press the button once more/); expect(d.running).toBe(0);
    }
  });
  it("tries that once and then takes the wheel as it is", async () => { const d = new ClassicWheel(0xc294, "G27 Racing Wheel"); d.stubborn = true; expect((await done(classic.speak(d).start(540))).name).toBe("Switched"); const s = await ready(classic, d); await s.push(1); expect(d.pull).toBe(1); });
  it("asks for the switch on the wheel when it is set to PS4, and sends nothing", async () => { const d = new ClassicWheel(0xc260, "G29 Driving Force Racing Wheel", 31, 5); expect(classic.fits(d)).toBe(true); const r = await done(classic.speak(d).start(540)); friendly(r.error); expect(r.error).toMatch(/PS3/); expect(d.got).toEqual([]); });
  it("brings a PlayStation G923 over to the computer through its own report, and says so", async () => {
    const wheel = (out: number): ClassicWheel => { const d = new ClassicWheel(0xc267, "G923 Racing Wheel", 31, 5); if (out) d.collections = [...d.collections, { usagePage: 0xff00, usage: 1, outputReports: [report(0x30, out)] }]; return d; };
    for (const out of [7, 63]) { const d = wheel(out); expect(classic.fits(d)).toBe(true); const r = await done(classic.speak(d).start(540)); expect(r.name).toBe("Switched"); friendly(r.error); expect(d.mode).toBe(0xc266); expect(d.got).toHaveLength(1); expect(d.got[0]).toMatchObject({ id: 0x30 }); expect(d.got[0]!.data).toEqual([0xf8, 9, 7, 1, 1, ...Array(out - 5).fill(0)]); }
    // Without that report, or if it stays as it is, a word that helps. Nothing about a switch it may not have.
    const without = wheel(0), stubborn = wheel(63); stubborn.stubborn = true; await done(classic.speak(stubborn).start(540)); for (const d of [without, stubborn]) { const n = d.got.length; expect(classic.fits(d)).toBe(true); const r = await done(classic.speak(d).start(540)); friendly(r.error); expect(r.name).toBe("Error"); expect(r.error).not.toMatch(/PS3|PS4/); expect(d.got.length).toBe(n); }
    // And as the wheel it is afterwards.
    const s = await ready(classic, new ClassicWheel(0xc266, "G923 Racing Wheel")); expect(s.range).toBeDefined();
  });
  it("fills up reports of any length and number", async () => { for (const [size, id] of [[7, 0], [8, 0], [64, 0], [1023, 3]] as const) { const d = new ClassicWheel(0xc24f, "G29", size, id), s = await ready(classic, d); await s.push(-0.5); expect(d.pull).toBeCloseTo(-0.5, 1); expect(d.got.at(-1)).toMatchObject({ id }); expect(d.got.at(-1)!.data.length).toBe(size); } });
  it("wants the right wheel and the right part of it", () => {
    expect(classic.fits(new ClassicWheel(0xc24f, "G29", 6))).toBe(false); expect(classic.fits(new ClassicWheel(0xc215, "Extreme 3D"))).toBe(false); expect(classic.fits(new HidppWheel())).toBe(false); expect(classic.fits(mouse())).toBe(false);
    // The second plug of a G29: only reports on a page of the maker.
    const other = new HidppWheel({ productId: 0xc24f, steers: false }); expect(classic.fits(other)).toBe(false); expect(hidpp.fits(other)).toBe(false); expect(classic.fits(Object.assign(new ClassicWheel(), { vendorId: 0x044f }))).toBe(false); expect(classic.fits(Object.assign(new ClassicWheel(), { collections: [] }))).toBe(false);
  });
  it("counts a report once that is named in two collections, one inside the other", () => { const d = new ClassicWheel(); d.collections = [{ usagePage: 1, usage: 4, outputReports: [report(0, 7)], children: [{ usagePage: 1, usage: 0, outputReports: [report(0, 7)] }] }]; expect(outlets(d)).toEqual([{ id: 0, size: 7, page: 1, usage: 4 }]); });
  it("says something when the wheel is gone or stuck, and never waits for ever", async () => {
    for (const mood of ["gone", "stuck"] as const) {
      const d = new ClassicWheel(); d.mood = mood; const r = await done(classic.speak(d).start(540), 2000); friendly(r.error);
      d.mood = "well"; const s = await ready(classic, d); d.mood = mood; friendly((await done(s.push(0.4), 1500)).error); friendly((await done(s.stop(), 2500)).error); d.mood = "well"; await s.push(0.4); expect(d.pull).toBeCloseTo(0.4, 1);
    }
  });
  it("keeps the line free: the same force goes out once a second, not sixty times", async () => { const d = new ClassicWheel(), s = await ready(classic, d), n = d.got.length; await drive(s, 0.3, 3000); expect(d.got.length - n).toBeLessThanOrEqual(4); expect(d.got.length - n).toBeGreaterThan(1); });
});

describe("Logitech wheels that answer (HID++)", () => {
  it("turns clockwise above zero and the other way below, a little for a little", async () => {
    const d = new HidppWheel(), s = await ready(hidpp, d); expect(d.pull).toBe(0);
    for (const f of [1, -1, 0.25, -0.25, 0]) { await s.push(f); await after(20); expect(d.pull, String(f)).toBeCloseTo(f, 3); } for (const [f, most] of [[9, 1], [-9, -1], [NaN, 0]] as const) { await s.push(f); await after(20); expect(d.pull).toBeCloseTo(most, 3); }
  });
  it("is quiet and loose after the start, at full strength, with the range it was told", async () => {
    const d = new HidppWheel(); d.effects.set(3, { kind: 0, length: 0, b: [3, 0x80, 0, 0, 0, 0, 0x7f, 0xff], since: 0 }); expect(d.pull).not.toBe(0); const s = await ready(hidpp, d, 540); expect(d.running).toBe(0); expect(d.pull).toBe(0); expect(d.centring).toBe(false); expect(d.gain).toBe(1); expect(d.range).toBe(540);
    await done(s.range!(20)); expect(d.range).toBe(180); await done(s.range!(2000)); expect(d.range).toBe(900);
  });
  it("lets go by itself when the page hangs, within the time it promises", async () => {
    const d = new HidppWheel(), s = await ready(hidpp, d); await drive(s, 0.7, 1000); expect(d.pull).toBeCloseTo(0.7, 2); expect(s.fuse).toBeGreaterThan(0); expect(s.fuse).toBeLessThanOrEqual(500); await after(s.fuse!); expect(d.pull).toBe(0); await s.push(0.7); await after(20); expect(d.pull).toBeCloseTo(0.7, 2);
  });
  it("holds a steady force without a gap", async () => { const d = new HidppWheel(), s = await ready(hidpp, d), places = d.effects.size; await s.push(0.5); await after(16); let least = 1; await drive(s, 0.5, 5000, () => { least = Math.min(least, d.pull); }); expect(least).toBeCloseTo(0.5, 2); expect(d.effects.size).toBe(places); });
  it("doesn't let go of a steady force when one message or one answer is lost, whenever that happens", async () => {
    for (const what of ["lose", "hush"] as const) for (let wait = 0; wait < 400; wait += 28) { const d = new HidppWheel(), s = await ready(hidpp, d); await steady(s, d, 0.5, 500 + wait); d[what] = 1; expect(await steady(s, d, 0.5, 1200), `${what} after ${wait} ms`).toBeCloseTo(0.5, 2); expect(d[what]).toBe(0); }
  });
  it("only ever gives less, never more, on a wheel that doesn't begin to count again", async () => {
    const d = new HidppWheel(); d.renews = false; const s = await ready(hidpp, d); let hole = 0, longest = 0, most = 0; await drive(s, 0.5, 3000, () => { most = Math.max(most, d.pull); hole = d.pull < 0.4 ? hole + 16 : 0; longest = Math.max(longest, hole); }); expect(most).toBeCloseTo(0.5, 2); expect(longest).toBeLessThanOrEqual(112);
  });
  it("keeps the line free, and with a slow wheel the newest force wins", async () => {
    const d = new HidppWheel(), s = await ready(hidpp, d); let n = d.got.length; await drive(s, 0.3, 3000); expect(d.got.length - n).toBeLessThan(35); n = d.got.length; await drive(s, 0, 3000); expect(d.got.length - n).toBe(1);
    d.delay = 100; n = d.got.length; await drive(s, (t) => t / 2000, 1000); expect(d.got.length - n).toBeLessThan(13); await after(300); expect(d.pull === 0 || d.pull > 0.45).toBe(true); await s.push(-0.6); await after(150); expect(d.pull).toBeCloseTo(-0.6, 2);
  });
  it("does not make a push wait for the answer", async () => { const d = new HidppWheel(), s = await ready(hidpp, d); d.silent = true; let through = false; void s.push(0.5).then(() => { through = true; }); await after(0); expect(through).toBe(true); expect(d.pull).toBeCloseTo(0.5, 2); });
  it("stops at once, everything, even with a push on its way", async () => {
    const d = new HidppWheel(), s = await ready(hidpp, d); await done(s.damp!(0.5)); d.delay = 40; await s.push(0.9); await s.push(0.8); const p = s.stop(); expect(d.running).toBe(0); expect((await done(p)).error).toBeUndefined(); await after(500); expect(d.running).toBe(0); expect([d.pull, d.drag]).toEqual([0, 0]); d.delay = 2; await s.push(0.4); await after(20); expect(d.pull).toBeCloseTo(0.4, 2); expect(d.drag).toBe(0);
  });
  it("wipes everything when a stop is refused, and pulls again afterwards", async () => { const d = new HidppWheel(), s = await ready(hidpp, d); await s.push(0.9); await after(20); d.refuses.set(3, 4); expect((await done(s.stop())).error).toBeUndefined(); expect(d.running).toBe(0); expect(d.centring).toBe(false); await s.push(0.4); await after(20); expect(d.pull).toBeCloseTo(0.4, 2); });
  it("holds against a hand beside the force and lets go again", async () => { const d = new HidppWheel(), s = await ready(hidpp, d); await s.push(0.5); await done(s.damp!(0.4)); expect(d.drag).toBeCloseTo(0.4, 2); expect(d.pull).toBeCloseTo(0.5, 2); await done(s.damp!(0.9)); expect(d.drag).toBeCloseTo(0.9, 2); expect(d.effects.size).toBe(3); await done(s.damp!(0)); expect(d.drag).toBe(0); await done(s.damp!(-1)); expect(d.drag).toBe(0); const n = d.got.length; for (let i = 0; i < 60; i++) await done(s.damp!(0.3)); expect(d.got.length - n).toBe(1); await done(s.stop()); expect(d.drag).toBe(0); await done(s.damp!(0.3)); expect(d.drag).toBeCloseTo(0.3, 2); });
  it("waits a moment for a wheel that is busy", async () => { const d = new HidppWheel(); d.busy = 2; const s = await ready(hidpp, d); d.busy = 2; await drive(s, 0.5, 200); expect(d.pull).toBeCloseTo(0.5, 2); });
  it("gives up on a wheel that says nothing, and says so", async () => {
    const d = new HidppWheel(); d.silent = true; let r = await done(hidpp.speak(d).start(540), 3000); friendly(r.error); expect(r.ms).toBeLessThan(2500); d.mood = "stuck"; r = await done(hidpp.speak(d).start(540), 3000); friendly(r.error); d.mood = "gone"; r = await done(hidpp.speak(d).start(540), 3000); friendly(r.error); expect(r.ms).toBeLessThan(100);
  });
  it("brings up at a later push what went wrong before, and stops without hanging", async () => {
    for (const how of ["silent", "stuck", "gone", "refused"] as const) {
      const d = new HidppWheel(), s = await ready(hidpp, d); if (how === "silent") d.silent = true; else if (how === "refused") d.refuses.set(2, 2); else d.mood = how;
      let error: string | undefined, t = 0; for (; t < 1500 && !error; t += 16) { try { await s.push(Math.sin(t / 50)); } catch (e) { error = (e as Error).message; } await after(16); } friendly(error); if (how === "gone") expect(t).toBeLessThan(50); const r = await done(s.stop(), 2500); if (how === "silent" || how === "stuck" || how === "gone") friendly(r.error); await after(500); expect(d.pull).toBe(0);
    }
  });
  it("forgives one lost answer, and one that comes too late is not taken for another", async () => {
    const d = new HidppWheel(), s = await ready(hidpp, d); d.silent = true; await s.push(0.5); await after(16); d.silent = false; await drive(s, 0.6, 1000); expect(d.pull).toBeCloseTo(0.6, 2);
    // Refused, but the refusal comes long after everybody has stopped waiting for it.
    d.delay = 400; d.refuses.set(2, 4); await s.push(0.2); await after(260); d.refuses.clear(); d.delay = 2; await drive(s, 0.7, 1000); expect(d.pull).toBeCloseTo(0.7, 2);
  });
  it("does not wake up with an old force after the page has hung", async () => { const d = new HidppWheel(), s = await ready(hidpp, d); d.silent = true; await s.push(0.5); await s.push(0.9); const n = d.got.length, now = vi.spyOn(performance, "now"), t = performance.now(); now.mockReturnValue(t + 3000); await vi.advanceTimersByTimeAsync(300); now.mockRestore(); await after(300); expect(d.got.length).toBe(n); });
  it("is not confused by the wheel's own reports, foreign answers and scraps", async () => { const d = new HidppWheel(), s = await ready(hidpp, d); for (let i = 0; i < 50; i++) { d.turn(); d.tell(0x11, [0xff, 5, 0x21, 9, 9, 9]); d.tell(0x11, []); d.tell(0x12, [0xff, 0xff]); d.tell(0x10, [0xff, 0x8f, 5, 0x21, 1, 0]); } await drive(s, 0.5, 200); expect(d.pull).toBeCloseTo(0.5, 2); });
  it("fills up reports of any length", async () => { for (const [long, very] of [[19, 21], [19, 63], [32, 200], [64, 1023]] as const) { const d = new HidppWheel({ long, very }), s = await ready(hidpp, d); await s.push(0.5); await after(20); expect(d.pull).toBeCloseTo(0.5, 2); expect(new Set(d.got.map((g) => `${g.id}/${g.data.length}`))).toEqual(new Set([`17/${long}`, `18/${very}`])); } });
  it("leaves mice alone, and finds other wheels by what they can do", async () => {
    expect(hidpp.fits(mouse())).toBe(false); expect(hidpp.fits(new ClassicWheel())).toBe(false); expect(hidpp.fits(new HidppWheel({ very: 20 }))).toBe(false); expect(hidpp.fits(new HidppWheel({ long: 18 }))).toBe(false); expect(hidpp.fits(new HidppWheel({ productId: 0xc26e }))).toBe(true); expect(hidpp.fits(new HidppWheel({ productId: 0xc272 }))).toBe(true); expect(hidpp.fits(new HidppWheel({ productId: 0xc272, steers: false }))).toBe(false); expect(hidpp.fits(Object.assign(new HidppWheel(), { vendorId: 0x046e }))).toBe(false);
    // Asked all the same, a mouse only hears the question.
    const m = mouse(), r = await done(hidpp.speak(m).start(540)); friendly(r.error); expect(r.error).toMatch(/no force feedback/); expect(m.got.length).toBe(1);
  });
  it("says it when the wheel has no room left, and does without the damper if only that has none", async () => {
    let d = new HidppWheel(); d.memory = 1; friendly((await done(hidpp.speak(d).start(540))).error); d = new HidppWheel(); d.memory = 2; const s = await ready(hidpp, d); expect((await done(s.damp!(0.5))).error).toBeTruthy(); await s.push(0.5); await after(20); expect(d.pull).toBeCloseTo(0.5, 2); expect((await done(s.stop())).error).toBeUndefined(); expect(d.pull).toBe(0);
  });
  it("pulls although the wheel doesn't know wiping, strength or range, whether it says so or not", async () => {
    const RESET = 1, RANGE = 6, GAIN = 8;
    for (const some of [[RESET], [RANGE], [GAIN], [RESET, RANGE, GAIN]]) for (const how of ["mute", "refuses"] as const) {
      const d = new HidppWheel(); d.gain = 1; for (const f of some) if (how === "mute") d.mute.add(f); else d.refuses.set(f, 7);
      const s = hidpp.speak(d), r = await done(s.start(540), 9000), name = `${how} ${some}`; expect(r.error, name).toBeUndefined(); expect(r.ms, name).toBeLessThan(2000); await drive(s, 0.5, 200); expect(d.pull, name).toBeCloseTo(0.5, 2);
      // Another range later on. force.ts gives it 2.5 seconds, and must not take silence for a wheel that has died.
      const again = await done(s.range!(720), 2500); expect(again.error, name).toBeUndefined(); expect(again.ms, name).toBeLessThan(1000); await drive(s, -0.5, 200); expect(d.pull, name).toBeCloseTo(-0.5, 2);
    }
  });
  it("is ready well before force.ts gives up, even if the wheel takes its time over everything", async () => {
    for (const set of [(d: HidppWheel): void => { d.delay = 950; }, (d: HidppWheel): void => { d.busy = 1e9; }]) { const d = new HidppWheel(); set(d); const r = await done(hidpp.speak(d).start(540), 9000); expect(r.ms).toBeLessThan(7000); if (d.busy) friendly(r.error); else expect(r.error).toBeUndefined(); }
  });
  it("notices when the wheel goes away while it is asked for the things it could do without", async () => {
    for (const f of [6, 8]) { const d = new HidppWheel(); d.mute.add(f); const send = d.sendReport.bind(d); d.sendReport = (id, data) => { if (data[1] === d.forces && data[2]! >> 4 === f) d.mood = "gone"; return send(id, data); }; const r = await done(hidpp.speak(d).start(540)); friendly(r.error); expect(r.ms).toBeLessThan(200); }
  });
  it("tells force.ts soon that the damper doesn't answer, and still gets it off", async () => {
    const d = new HidppWheel(), s = await ready(hidpp, d); d.hush = 1; const r = await done(s.damp!(0.5)); expect(r.error).toBeTruthy(); expect(r.ms).toBeLessThan(300); expect(d.drag).toBeGreaterThan(0); await done(s.damp!(0)); expect(d.drag).toBe(0);
    d.hush = 1; await done(s.damp!(0.5)); expect(d.drag).toBeGreaterThan(0); void s.stop(); expect(d.drag).toBe(0); await after(100); await s.push(0.5); await after(20); expect(d.pull).toBeCloseTo(0.5, 2);
  });
  it("doesn't call a stop done that the wheel has neither obeyed nor wiped, and tries again when asked again", async () => {
    const d = new HidppWheel(), s = await ready(hidpp, d); await done(s.damp!(0.5)); await s.push(0.5); await after(20); d.refuses.set(3, 4); d.mute.add(1); const r = await done(s.stop(), 2500); friendly(r.error); expect(r.ms).toBeLessThan(2000); d.refuses.clear(); expect((await done(s.stop())).error).toBeUndefined(); expect(d.running).toBe(0);
  });
  it("starts again after a failure, and twice on the same wheel", async () => { const d = new HidppWheel(); d.silent = true; const s = hidpp.speak(d); expect((await done(s.start(540))).error).toBeTruthy(); expect((await done(s.push(0.5))).error).toBeTruthy(); expect((await done(s.stop())).error).toBeUndefined(); d.silent = false; expect((await done(s.start(540))).error).toBeUndefined(); const again = await ready(hidpp, d); await drive(again, 0.5, 200); expect(d.pull).toBeCloseTo(0.5, 2); });
});
