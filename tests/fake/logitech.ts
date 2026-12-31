/** Pretend Logitech wheels for tests. They read the bytes the way the wheel would, keep what it would do in mind, and refuse what a browser or a wheel would refuse. Written from the same notes as the real thing (the Linux drivers), so they show that our code does what we think, not that a real wheel agrees. */
import type { HidCollection, HidDevice, HidReport } from "../../src/client/wheel/hid.ts";

/** A report of `size` bytes. */
export const report = (reportId: number, size: number): HidReport => ({ reportId, items: [{ reportSize: 8, reportCount: size }] });
/** One device with one plug: what all of the pretend ones share. */
class Plug extends EventTarget implements HidDevice {
  opened = true; readonly vendorId = 0x046d; readonly productId: number; readonly productName: string; collections: HidCollection[];
  /** Every report that arrived, in order. */ readonly got: { id: number; data: number[]; at: number }[] = [];
  /** "gone": the plug is out. "stuck": takes a report and never says that it did. */ mood: "well" | "gone" | "stuck" = "well";
  constructor(productId: number, productName: string, collections: HidCollection[]) { super(); this.productId = productId; this.productName = productName; this.collections = collections; }
  async open(): Promise<void> { this.opened = true; }
  async close(): Promise<void> { this.opened = false; }
  sendReport(id: number, data: Uint8Array): Promise<void> {
    if (!this.opened || this.mood === "gone") return Promise.reject(new DOMException("Failed to write the report.", "NotAllowedError")); if (this.mood === "stuck") return new Promise(() => undefined);
    const size = this.room(id); if (size !== data.length) return Promise.reject(new DOMException(`Report ${id} takes ${size} bytes, not ${data.length}.`, "NotAllowedError"));
    this.got.push({ id, data: [...data], at: performance.now() }); this.take(id, data); return Promise.resolve();
  }
  async sendFeatureReport(): Promise<void> { throw new DOMException("No such report.", "NotAllowedError"); }
  async receiveFeatureReport(): Promise<DataView> { throw new DOMException("No such report.", "NotAllowedError"); }
  protected take(_id: number, _data: Uint8Array): void { /* a device that listens to nothing */ }
  private room(id: number): number { const look = (c: HidCollection): number => Math.max(0, ...(c.outputReports ?? []).filter((r) => r.reportId === id).map((r) => (r.items ?? []).reduce((n, i) => n + (i.reportSize! * i.reportCount!) / 8, 0)), ...(c.children ?? []).map(look)); return Math.max(0, ...this.collections.map(look)); }
}

/** A wheel of the old language. `size`: bytes of its command report. */
export class ClassicWheel extends Plug {
  /** The four places: is something running there, and what. */ readonly places = Array.from({ length: 4 }, () => ({ on: false, b: [0, 0, 0, 0, 0, 0, 0] }));
  /** It centres itself from the moment it has power. */ centring = true;
  /** Degrees it turns, and degrees its axis counts from end to end. */ range: number; axis: number;
  /** The mode it goes to after it was told to switch. */ mode: number | null = null; forgets = false; stubborn = false;
  constructor(productId = 0xc24f, productName = "G29 Driving Force Racing Wheel", size = 7, id = 0) {
    super(productId, productName, [{ usagePage: 1, usage: 4, type: 1, inputReports: [report(id, 12)], outputReports: [], children: [{ usagePage: 1, usage: 0, type: 2, outputReports: [report(id, size)] }] }]); this.range = this.axis = productId === 0xc294 ? 200 : 900;
  }
  /** How hard the motor turns the rim, clockwise above 0, -1 to 1. */
  get pull(): number { const p = this.places[0]!; return p.on ? Math.max(-1, Math.min(1, (0x80 - p.b[2]!) / 0x7f)) : 0; }
  /** How much it holds against a hand that turns it, 0 to 1. Below 0 it would push along. */
  get drag(): number { const p = this.places[2]!; return p.on && p.b[1] === 0x0c ? (p.b[3] ? -1 : 1) * (p.b[2]! / 15) : 0; }
  get running(): number { return this.places.filter((p) => p.on).length; }
  protected override take(id: number, d: Uint8Array): void {
    const b = [...d.slice(0, 7)], where = b[0]! >> 4, what = b[0]! & 15;
    // In the mode for a console it only listens to one report, and there to one thing.
    if ([0xc260, 0xc267].includes(this.productId)) { if (id === 0x30 && b[0] === 0xf8 && b[1] === 9 && b[2] === 7 && b[3] === 1 && b[4] === 1 && !this.stubborn) { this.mode = 0xc266; this.mood = "gone"; } return; }
    if (b[0] === 0xf8) {
      if (b[1] === 0x81 && this.productId !== 0xc294 && this.productId !== 0xc298) this.range = this.axis = b[2]! + b[3]! * 256;
      if ((b[1] === 2 || b[1] === 3) && this.productId === 0xc298) this.range = this.axis = b[1] === 2 ? 200 : 900;
      if (b[1] === 0x0a) this.forgets = true;
      const to = b[1] === 9 ? [0xc294, 0xc298, 0xc299, 0xc29a, 0xc29b, 0xc24f][b[2]!] : b[1] === 0x10 ? 0xc299 : b[1] === 1 ? 0xc298 : undefined; if (to && !this.stubborn) { this.mode = to; this.mood = "gone"; }
      return;
    }
    if (b[0] === 0xfe) return;
    if (what === 5) { this.centring = false; return; } if (what === 4) { this.centring = true; return; }
    this.places.forEach((p, i) => { if (!((where >> i) & 1)) return; if (what === 1) { p.on = true; p.b = b; } if (what === 3) p.on = false; });
    // A spring in the fourth place is the edge of the Driving Force Pro. Its axis doesn't know about it.
    const edge = this.places[3]!; if (this.productId === 0xc298 && edge.on && edge.b[4]) this.range = Math.min(this.range, this.axis - 1);
  }
}

interface Effect { kind: number; length: number; b: number[]; since: number | null }
/** A device that speaks HID++. `forces`: where feature 0x8123 is, 0 if it has none. */
export class HidppWheel extends Plug {
  forces = 5; /** Places in its memory. */ memory = 24; readonly effects = new Map<number, Effect>();
  range = 900; gain = 0.5; /** It centres itself until it is given a spring. */ centring = true;
  /** Milliseconds until an answer, whether it answers at all, and what it refuses: function number → reason. */ delay = 2; silent = false; readonly refuses = new Map<number, number>(); /** This many calls of the forces are answered with "busy" first. */ busy = 0;
  /** Functions it doesn't know and says nothing about. */ readonly mute = new Set<number>(); /** This many answers, or this many messages to it, get lost on the way. */ hush = 0; lose = 0; /** Whether a running effect that is loaded over starts to count anew. */ renews = true;
  /** Answer reports have this many bytes. */ readonly long: number; readonly very: number;
  constructor(o: { productId?: number; productName?: string; long?: number; very?: number; steers?: boolean } = {}) {
    const long = o.long ?? 19, very = o.very ?? 63;
    super(o.productId ?? 0xc262, o.productName ?? "G920 Driving Force Racing Wheel", [...(o.steers === false ? [] : [{ usagePage: 1, usage: 4, type: 1, inputReports: [report(1, 10)], outputReports: [] }]),
      { usagePage: 0xff43, usage: 0x602, type: 1, inputReports: [report(LONG, long)], outputReports: [report(LONG, long)] }, { usagePage: 0xff43, usage: 0x604, type: 1, inputReports: [report(VERY, very)], outputReports: [report(VERY, very)] }]);
    this.long = long; this.very = very;
  }
  /** How hard the motor turns the rim, clockwise above 0, -1 to 1. */
  get pull(): number { let f = 0; for (const e of this.effects.values()) if (e.kind === 0 && this.runs(e)) f -= signed(e.b[6]!, e.b[7]!) / 0x7fff; return f * this.gain; }
  /** How much it holds against a hand, 0 to 1. Below 0 it would push along. */
  get drag(): number { let f = 0; for (const e of this.effects.values()) if (e.kind === 7 && this.runs(e)) f += Math.min(signed(e.b[8]!, e.b[9]!), signed(e.b[14]!, e.b[15]!)) / 0x7fff; return f; }
  get running(): number { return [...this.effects.values()].filter((e) => this.runs(e) && !(e.kind === 6 && e.b.slice(6).every((x) => !x))).length; }
  /** The wheel's own report about its position, which comes the same way. */
  turn(): void { this.tell(1, [0x80, 0x80, 0, 0, 0, 0, 0, 0, 0, 0]); }
  tell(reportId: number, data: number[]): void { this.dispatchEvent(Object.assign(new Event("inputreport"), { reportId, data: new DataView(new Uint8Array(data).buffer) })); }
  private runs(e: Effect): boolean { return e.since !== null && (!e.length || performance.now() - e.since < e.length); }
  protected override take(id: number, d: Uint8Array): void {
    if (d[0] !== 0xff || (id !== LONG && id !== VERY)) return; const part = d[1]!, call = d[2]!, what = call >> 4, b = [...d.slice(3)]; let no = 0, a: number[] = [];
    if (part && this.lose > 0) { this.lose--; return; } if (part && this.mute.has(what)) return;
    if (part === 0) a = what === 0 ? [b[0] === 0x81 && b[1] === 0x23 ? this.forces : 0, 0, 2] : [];
    else if (part !== this.forces) no = 6; else if (this.busy > 0) { this.busy--; no = 8; } else if (this.refuses.has(what)) no = this.refuses.get(what)!;
    else if (what === 0) a = [this.memory];
    else if (what === 1) { this.effects.clear(); this.centring = true; }
    else if (what === 2) {
      let slot = b[0]!; if (!slot) for (slot = 1; this.effects.has(slot); ) slot++; else if (!this.effects.has(slot)) no = 2; if (slot > this.memory) { slot = 0; }
      const kind = b[1]! & 0x7f, old = this.effects.get(slot); if (!no && slot) { this.effects.set(slot, { kind, length: b[2]! * 256 + b[3]!, b, since: b[1]! & 0x80 && (this.renews || !old || !this.runs(old)) ? performance.now() : old?.since ?? null }); if (kind === 6) this.centring = b[8]! + b[9]! > 0; } a = [slot];
    }
    else if (what === 3) { const e = this.effects.get(b[0]!); if (!e) no = 2; else if (b[1] === 1) e.since = null; else if (b[1] === 2) e.since = performance.now(); }
    else if (what === 5) a = [this.range >> 8, this.range & 255]; else if (what === 6) this.range = b[0]! * 256 + b[1]!;
    else if (what === 8) this.gain = (b[0]! * 256 + b[1]!) / 0xffff; else no = 7;
    if (this.silent) return; if (part && this.hush > 0) { this.hush--; return; } const out = new Array<number>(id === VERY ? this.very : this.long).fill(0), say = no ? [0xff, 0xff, part, call, no] : [0xff, part, call, ...a]; say.forEach((x, i) => { out[i] = x; }); setTimeout(() => { if (this.mood === "well") this.tell(id, out); }, this.delay);
  }
}
const LONG = 0x11, VERY = 0x12, signed = (hi: number, lo: number): number => ((hi * 256 + lo + 0x8000) & 0xffff) - 0x8000;
/** An ordinary mouse of the same maker: speaks HID++, has no forces. */
export const mouse = (): HidppWheel => { const m = new HidppWheel({ productId: 0xc08d, productName: "G502 LIGHTSPEED", steers: false }); m.forces = 0; m.collections = [{ usagePage: 1, usage: 2, type: 1, inputReports: [report(2, 8)] }, { usagePage: 1, usage: 6, type: 1, inputReports: [report(1, 8)], outputReports: [report(1, 1)] }, ...m.collections]; return m; };
