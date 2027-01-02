/** Logitech's newer language, HID++: questions with answers. The G920 and the G923 for Xbox understand it. Mice and keyboards of the same maker speak it too, but have no forces. The numbers come from the Linux driver (hid-logitech-hidpp.c). */
import { clamp } from "../../sim/math.ts";
import type { HidDevice, HidInput, Language, Speaker } from "./hid.ts";
import { DEAF, LOGITECH, LOST, outlets, safe } from "./logitech.ts";

/** Reports: 0x11 has room for 16 bytes, 0x12 for more. */
const LONG = 0x11, VERY = 0x12;
/** What the forces can do has the number 0x8123 in every device, and in each device a short number of its own, which one has to ask for. */
const FORCES = 0x8123;
/** What one can ask of them: all off and forgotten, load an effect, start or stop one, degrees from lock to lock, strength of everything. */
const RESET = 1, LOAD = 2, STATE = 3, RANGE = 6, GAIN = 8;
/** Kinds of effect, "start at once" on top of them, and the state "stopped". */
const CONSTANT = 0, SPRING = 6, DAMPER = 7, NOW = 0x80, HALT = 1;
/**
 * Every force lasts this many milliseconds and then ends by itself, in the wheel, whatever the page does. Each push starts it anew.
 * Nobody has seen yet that a wheel really begins to count again when a running force is loaded over. One that doesn't lets go for a moment every 400 ms, which is less force and never more. Two forces that take turns would close that hole, but add up to double where they meet.
 */
const FUSE = 400;
/** The same force again is only sent after this time. The game repeats a steady one every 100 ms, and each of those has to get through, so that one lost message doesn't let the wheel go. */
const AGAIN = 90;
/** How long the answer to a force may take, and how many may fail in a row before somebody is told. */
const PATIENCE = 200, STRIKES = 3;
/** How long the wheel may think about something it can also do without. With all of these used up, getting ready still takes less than 6 seconds. */
const EXTRA = 400;
const BUSY = 8;
const pair = (n: number): [number, number] => [(n >> 8) & 255, n & 255];
const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
/** The wheel has understood and says no. */
class Refusal extends Error { readonly code: number; constructor(code: number) { super(`The wheel refused a command (error ${code}). Pull its plug, put it back in, then press the button once more.`); this.code = code; } }

class Wheel implements Speaker {
  readonly fuse = FUSE;
  private readonly d: HidDevice; private readonly size: Record<number, number>;
  private readonly open = new Map<number, (a: Uint8Array | Error) => void>(); private mark = 0;
  /** Number of the forces in this device, and of our two effects in its memory. 0: none yet. */
  private forces = 0; private pull = 0; private drag = 0; private held = 0;
  private want: { level: number; at: number } | null = null; private flying = false; private sent = 0; private at = 0; private strikes = 0; private fault: Error | null = null;
  constructor(d: HidDevice) { this.d = d; this.size = Object.fromEntries(outlets(d).filter((o) => o.page >= 0xff00).map((o) => [o.id, o.size])); }

  async start(range: number): Promise<void> {
    this.d.addEventListener("inputreport", this.hear);
    try {
      this.forces = await this.find(); await this.maybe(this.must(RESET, [], EXTRA)); await this.prepare(); await this.range(range);
    } catch (e) { this.forces = this.pull = this.drag = 0; this.d.removeEventListener("inputreport", this.hear); throw e; }
  }
  /** Never waits for the wheel. One force is on its way at a time, and when it has arrived the newest one follows. What goes wrong on the way is said at the next push. */
  async push(force: number): Promise<void> {
    if (this.fault) { const f = this.fault; this.fault = null; this.strikes = 0; throw f; }
    if (!this.pull) throw new Error(DEAF);
    // Above 0 the wheel turns to the left.
    this.want = { level: -Math.round(safe(force) * 0x7fff) || 0, at: performance.now() }; if (!this.flying) this.fly();
  }
  async stop(): Promise<void> {
    this.want = null; if (!this.forces) return;
    // Goes out at once, before the answer to the last push. If the wheel won't have it, everything is wiped, and that has to be certain.
    const halt = (): Promise<unknown> => Promise.all([this.pull, this.held === 0 ? 0 : this.drag].filter((s) => s > 0).map((s) => this.ask(this.forces, STATE, [s, HALT], PATIENCE)));
    try { await halt(); } catch { try { await halt(); } catch { await this.must(RESET, [], EXTRA); await this.prepare(); } }
    this.sent = this.held = 0;
  }
  /** Has no end of its own, because it can only hold against the hand and never turn the rim. */
  async damp(k: number): Promise<void> {
    const n = Math.round(Math.max(0, safe(k)) * 0x7fff); if (n ? Math.abs(n - this.held) < 512 : this.held === 0) return;
    if (!this.drag) throw new Error("This wheel has no damper."); this.held = NaN;
    if (n) await this.load(this.damper(this.drag, NOW, n), PATIENCE); else await this.must(STATE, [this.drag, HALT], PATIENCE);
    this.held = n;
  }
  /** A wheel that doesn't know this keeps the range it has and pulls all the same. */
  range(deg: number): Promise<void> { return this.maybe(this.must(RANGE, pair(Math.round(clamp(deg, 180, 900))), EXTRA)); }

  /** Where the forces are in this device. Everything that speaks HID++ answers this question, mice too. */
  private async find(): Promise<number> {
    const q = (): Promise<Uint8Array> => this.must(0, pair(FORCES), 1000, 0); let at = 0;
    try { at = (await q().catch((e: Error) => { if (e.message !== DEAF) throw e; return q(); }))[0]!; } catch (e) { if (!(e instanceof Refusal) || e.code === BUSY) throw e; }
    if (!at) throw new Error("This Logitech device has no force feedback the game can use."); return at;
  }
  /** For what is only nice to have. Linux just warns when it fails, so nothing but a wheel that is gone may spoil the rest. */
  private async maybe(p: Promise<unknown>): Promise<void> { try { await p; } catch (e) { if ((e as Error).message === LOST) throw e; } }
  /** After everything was wiped: loose, and with places in the wheel's memory for our force and our damper. Both get theirs now, so that a stop always knows where they are. */
  private async prepare(): Promise<void> {
    this.pull = this.drag = this.held = this.sent = this.strikes = 0; this.want = this.fault = null;
    // The wheel centres itself until it gets a centring spring from us: one without any strength.
    await this.load([0, SPRING | NOW, ...Array<number>(16).fill(0)]);
    // All of its strength, no boost. How much of it is used is for the game to decide, not for what another program left behind.
    await this.maybe(this.must(GAIN, [255, 255, 0, 0], EXTRA));
    this.pull = await this.load(this.effect(0, 0, 0)); await this.maybe(this.load(this.damper(0, 0, 0), EXTRA).then((s) => { this.drag = s; }));
  }
  /** A steady force: how long, no delay, how strong, and no swelling or fading. */
  private effect(slot: number, how: number, level: number): number[] { return [slot, CONSTANT | how, ...pair(FUSE), 0, 0, ...pair(level), 0, 0, 0, 0, 0, 0]; }
  /** No end, no delay; most force to the left, how much per speed, no dead middle, centre; the same for the right. Both follow `n`, so a light one can't grab. */
  private damper(slot: number, how: number, n: number): number[] { return [slot, DAMPER | how, 0, 0, 0, 0, ...pair(n), ...pair(n), 0, 0, 0, 0, ...pair(n), ...pair(n)]; }
  /** Loads an effect and says where it went. Place 0 means a new one. */
  private async load(b: number[], ms?: number): Promise<number> { const slot = (await this.must(LOAD, b, ms))[0]!; if (!slot) throw new Error("The wheel has no room for the forces. Close other games, then press the button once more."); return slot; }
  /** Loading into the place of a running effect changes it without a stop in between. */
  private fly(): void {
    const w = this.want, now = performance.now(); this.want = null;
    // Something that has waited longer than a force lasts belongs to a page that hung. It must not wake the wheel up again.
    if (!w || !this.pull || now - w.at > FUSE) return;
    if (w.level === 0 ? this.sent === 0 : Math.abs(w.level - this.sent) < 64 && now - this.at < AGAIN) return;
    this.flying = true; this.sent = w.level; this.at = now;
    void this.ask(this.forces, LOAD, this.effect(this.pull, NOW, w.level), PATIENCE)
      .then(() => { this.strikes = 0; }, (e: Error) => { this.sent = NaN; if (e.message === LOST || ++this.strikes >= STRIKES) { this.fault = e; this.want = null; } })
      .then(() => { this.flying = false; this.fly(); });
  }
  /** Asks until the wheel isn't busy any more, but never longer than `ms` altogether. */
  private async must(what: number, args: number[], ms = 1000, part = this.forces): Promise<Uint8Array> {
    const end = performance.now() + ms;
    for (;;) { try { return await this.ask(part, what, args, end - performance.now()); } catch (e) { if (!(e instanceof Refusal) || e.code !== BUSY || end - performance.now() < 60) throw e; await wait(30); } }
  }
  /** One question: for the device itself (0xff), which part of it, what to do, and a mark that comes back with the answer. The mark changes each time, so an answer that comes too late isn't taken for the next one. */
  private ask(part: number, what: number, args: number[], ms: number): Promise<Uint8Array> {
    const id = args.length > 16 ? VERY : LONG, data = new Uint8Array(this.size[id] ?? 0); this.mark = (this.mark + 1) % 14; const call = (what << 4) | (this.mark + 2), key = (part << 8) | call; data.set([0xff, part, call, ...args]);
    return new Promise((ok, no) => {
      const done = (a: Uint8Array | Error): void => { clearTimeout(t); if (this.open.get(key) === done) this.open.delete(key); if (a instanceof Error) no(a); else ok(a); };
      const t = setTimeout(() => done(new Error(DEAF)), ms); this.open.set(key, done);
      this.d.sendReport(id, data).catch(() => done(new Error(LOST)));
    });
  }
  /** Answers repeat the part and the call. A refusal has 0xff there (0x8f from old devices), then the part and the call, then the reason. The wheel's position comes this way too, hundreds of times a second. */
  private readonly hear = (e: Event): void => {
    const { reportId, data } = e as HidInput; if (reportId < 0x10 || reportId > VERY || data.byteLength < 4) return;
    const b = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), no = b[1] === 0xff || b[1] === 0x8f, i = no ? 2 : 1;
    this.open.get((b[i]! << 8) | b[i + 1]!)?.(no ? new Refusal(b[4] ?? 0) : b.slice(3));
  };
}
/** G920, G923 for Xbox. */
const KNOWN = new Set([0xc262, 0xc26e]);
/** Other Logitechs are asked only if they also steer (joystick, pad, several axes, or the page for simulators) and are no mouse or keyboard. */
const steers = (d: HidDevice): boolean => d.collections.some((c) => c.usagePage === 2 || (c.usagePage === 1 && [4, 5, 8].includes(c.usage ?? 0))) && !d.collections.some((c) => c.usagePage === 1 && [2, 6].includes(c.usage ?? 0));
export const hidpp: Language = {
  name: "Logitech HID++",
  // The two reports on a page of the maker, long enough for the biggest thing we send in each (16 and 18 bytes after the three of the address).
  fits: (d) => { if (d.vendorId !== LOGITECH) return false; const o = outlets(d).filter((x) => x.page >= 0xff00), room = (id: number, n: number): boolean => o.some((x) => x.id === id && x.size >= n); return room(LONG, 19) && room(VERY, 21) && (KNOWN.has(d.productId) || steers(d)); },
  speak: (d) => new Wheel(d),
};
