import type { HidCollection, HidDevice, HidItem, HidReport } from "../../src/client/wheel/hid.ts";

/** A pretend wheel that speaks the USB standard for force feedback. It is built from a report descriptor in bytes, as a real one, and shows itself the way Chrome does.
 *  It reads what it gets by its own descriptor and shares no code with the game, so a mistake in the game can't hide in here. */

// ---- Writing a descriptor -------------------------------------------------------------------------------------------------------------------------
const short = (tag: number, v: number, bytes: 0 | 1 | 2 | 4 = v >= -128 && v < 128 ? 1 : v >= -32768 && v < 32768 ? 2 : 4): number[] => [tag | (bytes === 4 ? 3 : bytes), ...Array.from({ length: bytes }, (_, i) => (v >> (8 * i)) & 255)];
const page = (v: number) => short(0x04, v), low = (v: number) => short(0x14, v), high = (v: number) => short(0x24, v), realLow = (v: number) => short(0x34, v), realHigh = (v: number) => short(0x44, v), exponent = (v: number) => [0x55, v & 15], unit = (v: number) => short(0x64, v);
const size = (v: number) => short(0x74, v), id = (v: number) => [0x85, v], count = (v: number) => short(0x94, v), usage = (...v: number[]) => v.flatMap((u) => (u > 0xffff ? short(0x08, u, 4) : u > 0xff ? short(0x08, u, 2) : [0x09, u])), from = (v: number) => [0x19, v], to = (v: number) => [0x29, v];
const DATA = 2, LIST = 0, PAD = 3, NULL = 0x42;
const input = (f: number) => [0x81, f], output = (f: number) => [0x91, f], feature = (f: number) => [0xb1, f], box = (kind: number, ...inside: number[][]) => [0xa1, kind, ...inside.flat(), 0xc0];
const named = (u: number, ...inside: number[][]) => [...usage(u), ...box(2, ...inside)];
const range = (a: number, b: number, ra = 0, rb = 0) => [...low(a), ...high(b), ...realLow(ra), ...realHigh(rb)];
const X = 0x010030, Y = 0x010031, Z = 0x010032, ONE = 0x0a0001, TWO = 0x0a0002;
const TYPES = [0x26, 0x27, 0x30, 0x31, 0x32, 0x33, 0x34, 0x40, 0x41, 0x42, 0x43], ORDERS = [0x97, 0x98, 0x99, 0x9a, 0x9b, 0x9c];

/** Small fields, the usual report numbers, and a damper. `loose`: written carelessly. The list of orders is a range, starts at 0 and has one number too many, and 255 is squeezed into one byte, which reads as -1. */
export const small = (o: { loose?: boolean } = {}): number[] => [
  ...page(1), ...usage(4), ...box(1,
    id(1), usage(0x30), range(-32768, 32767), size(16), count(1), input(DATA), page(9), from(1), to(16), range(0, 1), size(1), count(16), input(DATA), page(15),
    named(0x92, id(2), usage(0x9f, 0xa0, 0xa4, 0xa5, 0xa6), range(0, 1), size(1), count(5), input(DATA), count(3), input(PAD), usage(0x94), count(1), input(DATA), usage(0x22), range(1, 40), size(7), input(DATA)),
    named(0x21, id(1), usage(0x22), range(1, 40), size(8), count(1), output(DATA),
      named(0x25, usage(...TYPES), range(1, TYPES.length), size(8), count(1), output(LIST)),
      usage(0x50, 0x54, 0x51), unit(0x1003), exponent(-3), range(0, 32767), size(16), count(3), output(NULL), unit(0), exponent(0),
      usage(0x52), range(0, 255, 0, 10000), size(8), count(1), output(DATA), usage(0x53), range(1, 8), output(DATA),
      named(0x55, usage(X, Y), range(0, 1), size(1), count(2), output(DATA)), usage(0x56), count(1), output(DATA), count(5), output(PAD),
      named(0x57, usage(ONE, TWO), unit(0x14), range(0, 255, 0, 360), o.loose ? [0x25, 0xff] : [], size(8), count(2), output(DATA), unit(0)),
      usage(0xa7), unit(0x1003), exponent(-3), range(0, 32767), size(16), count(1), output(DATA), unit(0), exponent(0),
      named(0x58, usage(ONE, TWO), range(0, 32765), size(16), count(2), output(DATA))),
    named(0x5a, id(2), usage(0x22), range(1, 40), size(8), count(1), output(DATA), usage(0x5b, 0x5d), range(0, 255, 0, 10000), count(2), output(DATA), usage(0x5c, 0x5e), range(0, 32767), size(16), output(DATA)),
    named(0x5f, id(3), usage(0x22), range(1, 40), size(8), count(1), output(DATA), usage(0x23), range(0, 1), size(4), output(DATA), named(0x58, usage(ONE, TWO), size(2), count(2), output(DATA)),
      usage(0x60), range(-128, 127, -10000, 10000), size(8), count(1), output(DATA), usage(0x61, 0x62), count(2), output(DATA), usage(0x63, 0x64), range(0, 255, 0, 10000), output(DATA), usage(0x65), count(1), output(DATA)),
    named(0x6e, id(4), usage(0x22), range(1, 40), size(8), count(1), output(DATA), usage(0x70), range(0, 255, 0, 10000), output(DATA), usage(0x6f), range(-128, 127, -10000, 10000), output(DATA), usage(0x71), range(0, 255, 0, 360), output(DATA), usage(0x72), range(0, 32767), size(16), output(DATA)),
    named(0x73, id(5), usage(0x22), range(1, 40), size(8), count(1), output(DATA), usage(0x70), range(-127, 127, -10000, 10000), output(DATA)),
    named(0x77, id(10), usage(0x22), range(1, 40), size(8), count(1), output(DATA), named(0x78, usage(0x79, 0x7a, 0x7b), range(1, 3), output(LIST)), usage(0x7c), range(0, 255), output(DATA)),
    named(0x90, id(11), usage(0x22), range(1, 40), size(8), count(1), output(DATA)),
    named(0x96, id(12), o.loose ? [...from(0x97), ...to(0x9c)] : usage(...ORDERS), range(o.loose ? 0 : 1, 6), size(8), count(1), output(LIST)),
    named(0x7d, id(13), usage(0x7e), o.loose ? [...low(0), 0x25, 0xff] : range(0, 255, 0, 10000), size(8), count(1), output(DATA)),
    named(0xab, id(5), named(0x25, usage(...TYPES), range(1, TYPES.length), size(8), count(1), feature(LIST)), usage(0x01003b), range(0, 511), size(10), feature(DATA), size(6), feature(PAD)),
    named(0x89, id(6), usage(0x22), range(1, 40), size(8), count(1), feature(DATA), named(0x8b, usage(0x8c, 0x8d, 0x8e), range(1, 3), feature(LIST)), usage(0xac), range(0, 65535), size(16), feature(DATA)),
    named(0x7f, id(7), usage(0x80), range(0, 65535), size(16), count(1), feature(DATA), usage(0x83), range(0, 255), size(8), feature(DATA), usage(0xa9, 0xaa), range(0, 1), size(1), count(2), feature(DATA), count(6), feature(PAD)),
  )];

/** Another maker: other numbers, 16 bits, another order, three axes, memory offsets in front of the direction, one bit for each order, reports in two boxes. No word about the unit of time, no pool, no damper, no delay.
 *  `usual`: the lists stand in the order of the standard. `turn`: the number for a whole turn. `axes`: there is no switch between "by angle" and "by axis". */
export const wide = (o: { usual?: boolean; turn?: number; axes?: boolean } = {}): number[] => { const kinds = o.usual ? [0x26, 0x31, 0x40] : [0x31, 0x40, 0x26], verbs = o.usual ? [0x79, 0x7a, 0x7b] : [0x7b, 0x79, 0x7a], turn = o.turn ?? 35999; return [
  ...page(1), ...usage(4), ...box(1, id(1), usage(0x30), range(0, 65535), size(16), count(1), input(DATA)), ...page(15), ...usage(1), ...box(1,
    named(0x7d, id(0x31), usage(0x7e), range(0, 65535), size(16), count(1), output(DATA)),
    named(0x95, named(0x96, id(0x32), usage(...ORDERS), range(0, 1), size(1), count(6), output(DATA), count(2), output(PAD))),
    named(0x77, id(0x33), named(0x78, usage(...verbs), range(1, 3), size(2), count(1), output(LIST)), size(6), output(PAD), usage(0x7c), range(0, 255), size(8), output(DATA), usage(0x22), range(1, 16), output(DATA)),
    named(0x73, id(0x34), usage(0x70), range(-10000, 10000, -10000, 10000), size(16), count(1), output(DATA), usage(0x22), range(1, 16), size(8), output(DATA)),
    named(0x21, id(0x35), named(0x25, usage(...kinds), range(1, 3), size(4), count(1), output(LIST)), named(0x55, usage(X, Y, Z), range(0, 1), size(1), count(3), output(DATA)), ...(o.axes ? [] : [usage(0x56)]), count(1), output(o.axes ? PAD : DATA),
      usage(0x22), range(1, 16), size(8), output(DATA), named(0x58, usage(ONE, TWO), range(0, 32765), size(16), count(2), output(DATA)), named(0x57, usage(ONE, TWO), range(0, turn, 0, turn), count(2), output(DATA)),
      usage(0x52), range(0, 10000), count(1), output(DATA), usage(0x50), range(0, 65535), output(DATA), usage(0x53), range(0, 255), size(8), output(DATA), usage(0x54), range(0, 65535), size(16), output(DATA)),
    named(0xab, id(0x36), named(0x25, usage(...kinds), range(1, 3), size(8), count(1), feature(LIST))),
    named(0x89, id(0x37), named(0x8b, usage(0x8c, 0x8d, 0x8e), range(1, 3), size(8), count(1), feature(LIST)), usage(0x22), range(1, 16), feature(DATA)),
  )]; };

/** A controller that rumbles with a few words of the standard, but knows no steady force. */
export const rumble = (): number[] => [...page(1), ...usage(5), ...box(1, id(1), usage(0x30, 0x31), range(0, 65535), size(16), count(2), input(DATA), page(15),
  named(0x21, id(3), usage(0x97), range(0, 1), size(4), count(1), output(DATA), output(PAD), usage(0x70), range(0, 100), size(8), count(4), output(DATA), usage(0x50), exponent(-2), range(0, 255), count(1), output(DATA), usage(0xa7), output(DATA), usage(0x7c), output(DATA)))];

// ---- Reading one ----------------------------------------------------------------------------------------------------------------------------------
type Kind = "input" | "output" | "feature";
/** One item of a report. `path`: the usages of all collections around it. */
interface Row { kind: Kind; id: number; bit: number; size: number; count: number; low: number; high: number; exponent: number; pad: boolean; list: boolean; usages: number[]; path: number[] }
const KEY = { input: "inputReports", output: "outputReports", feature: "featureReports" } as const;

function parse(bytes: number[]): { collections: HidCollection[]; rows: Row[]; wide: Record<Kind, number> } {
  const g: Record<number, number> = {}, collections: HidCollection[] = [], open: HidCollection[] = [], rows: Row[] = [], bits = new Map<string, number>(), wide = { input: 0, output: 0, feature: 0 }; let usages: number[] = [], a: number | undefined, b = 0;
  for (let i = 0; i < bytes.length; ) {
    const head = bytes[i]!, n = [0, 1, 2, 4][head & 3]!, tag = head & 0xfc; let u = 0; for (let k = 0; k < n; k++) u += bytes[i + 1 + k]! * 2 ** (8 * k); i += 1 + n;
    // Chrome takes every number by its own length and with a sign, the highest ones too.
    const s = n && u >= 2 ** (8 * n - 1) ? u - 2 ** (8 * n) : u, full = u > 0xffff ? u : (g[0x04] ?? 0) * 65536 + u;
    if (tag === 0x08) usages.push(full); else if (tag === 0x18) a = full; else if (tag === 0x28) b = full;
    else if (tag === 0xa0) { const c: HidCollection = { usagePage: Math.floor((usages[0] ?? 0) / 65536), usage: (usages[0] ?? 0) % 65536, type: u, children: [], inputReports: [], outputReports: [], featureReports: [] }; (open.at(-1)?.children ?? collections).push(c); open.push(c); usages = []; a = undefined; }
    else if (tag === 0xc0) open.pop();
    else if (tag === 0x80 || tag === 0x90 || tag === 0xb0) {
      const kind: Kind = tag === 0x80 ? "input" : tag === 0x90 ? "output" : "feature", rid = g[0x84] ?? 0, key = `${kind} ${rid}`, bit = bits.get(key) ?? 0, wideness = g[0x74] ?? 0, times = g[0x94] ?? 0, e = (g[0x54] ?? 0) & 15;
      const item: HidItem = { isAbsolute: !(u & 4), isArray: !(u & 2), isConstant: !!(u & 1), hasNull: !!(u & 64), isRange: a !== undefined, ...(a !== undefined ? { usageMinimum: a, usageMaximum: b } : { usages }), reportSize: wideness, reportCount: times, unitExponent: e > 7 ? e - 16 : e, logicalMinimum: g[0x14] ?? 0, logicalMaximum: g[0x24] ?? 0, physicalMinimum: g[0x34] ?? 0, physicalMaximum: g[0x44] ?? 0 };
      for (const c of open) { const all = c[KEY[kind]]!; let r: HidReport | undefined = all.find((x) => x.reportId === rid); if (!r) all.push((r = { reportId: rid, items: [] })); r.items!.push(item); }
      // The real meaning of a highest value below the lowest one: it has no sign.
      const lo = g[0x14] ?? 0, hi = g[0x24] ?? 0, first = a; rows.push({ kind, id: rid, bit, size: wideness, count: times, low: lo, high: hi < lo ? hi + 2 ** wideness : hi, exponent: e > 7 ? e - 16 : e, pad: !!(u & 1), list: !(u & 2), usages: first !== undefined ? Array.from({ length: b - first + 1 }, (_, k) => first + k) : usages, path: open.map((c) => c.usagePage! * 65536 + c.usage!) });
      bits.set(key, bit + wideness * times); wide[kind] = Math.max(wide[kind], bit + wideness * times); usages = []; a = undefined;
    } else g[tag] = tag === 0x14 || tag === 0x24 || tag === 0x34 || tag === 0x44 ? s : u;
  }
  return { collections, rows, wide };
}
/** The same as Chrome on Windows tells it: no inner collections, one item for each value, lists back to front, no proper limits for lists and single bits, and every report as long as the longest. */
function windows(all: HidCollection[], wide: Record<Kind, number>): HidCollection[] {
  const flat = (r: HidReport, kind: Kind): HidReport => {
    const items: HidItem[] = []; let bits = 0;
    for (const i of r.items!) { bits += i.reportSize! * i.reportCount!; if (i.isConstant) items.push({ isConstant: true, usages: [], reportSize: i.reportSize! * i.reportCount!, reportCount: 1 }); else if (i.isArray) items.push({ ...i, logicalMinimum: i.logicalMaximum, logicalMaximum: 0, ...(i.usages ? { usages: [...i.usages].reverse() } : {}) }); else { const j = i.reportSize === 1 ? { ...i, logicalMinimum: 0, logicalMaximum: 0 } : i; if (i.isRange) items.push(j); else for (const u of i.usages!) items.push({ ...j, usages: [u], reportCount: i.reportCount! / i.usages!.length }); } }
    const rest = Math.ceil(wide[kind] / 8) * 8 - bits; if (rest) items.push({ isConstant: true, usages: [], reportSize: rest, reportCount: 1 }); return { reportId: r.reportId, items };
  };
  return all.map((c) => ({ usagePage: c.usagePage, usage: c.usage, type: c.type, children: [], inputReports: c.inputReports!.map((r) => flat(r, "input")), outputReports: c.outputReports!.map((r) => flat(r, "output")), featureReports: c.featureReports!.map((r) => flat(r, "feature")) }));
}

// ---- Being one ------------------------------------------------------------------------------------------------------------------------------------
const NAMES = { effect: 0x21, resist: 0x5f, force: 0x73, run: 0x77, gain: 0x7d, control: 0x96, make: 0xab, made: 0x89, pool: 0x7f } as const;
export type PidReport = keyof typeof NAMES;
export interface PidEffect { type: number; /** -1 to 1 as it was sent. */ strength: number; gain: number; /** Radians, clockwise from "away from the driver". */ angle: number; /** What decides where it points: the angle for all axes, or the X axis alone. */ aimed: "angle" | "axis" | ""; /** Milliseconds, or Infinity. */ lasts: number; resist: number; startedAt: number | undefined }
export interface FakePidOptions { descriptor?: number[]; /** Show the reports as Chrome on Windows does. */ windows?: boolean; /** How many effects fit in. */ slots?: number; /** How many may play at once, as the pool report says it. */ atOnce?: number; /** The wheel's own spring sits in the first place. */ spring?: boolean;
  /** What a start does while the effect plays. Left out: it begins afresh. "after the end": nothing, only one after its time is up counts. "after a stop": nothing, and one clock for the whole wheel runs on, past the end and through a reset, until an effect is stopped. */ restart?: "after the end" | "after a stop"; /** Asking for the pool throws all effects away. */ poolFrees?: boolean;
   vendorId?: number; productId?: number; productName?: string }

export class FakePid extends EventTarget implements HidDevice {
  opened = false; readonly vendorId: number; readonly productId: number; readonly productName: string; readonly collections: readonly HidCollection[];
  /** What the wheel remembers. */
  readonly effects = new Map<number, PidEffect>(); actuators = false; gain = 0;
  /** How fast the rim turns, -1 to 1, clockwise above 0. For the damper. */ spin = 0;
  /** Reports it says no to. */ readonly refuse = new Set<PidReport>(); /** Unplugged: says no to everything. */ gone = false;
  /** What it answers after an effect was asked for: it works, it is an error, or it never gets ready. */ loading: "fine" | "broken" | "never" = "fine"; /** How often it says "not yet" first, or `late`, gives the answer from last time. */ slow = 0; late = 0;
  /** Everything that came in, by name, in order. */ readonly log: { name: PidReport | "other"; at: number; order?: number }[] = [];
  /** The reports it was asked for, in order. */ readonly asked: (PidReport | "other")[] = [];
  /** What a real wheel would have taken badly: numbers out of range, reports too short, unknown effects. Has to stay empty. */ readonly faults: string[] = [];
  private readonly rows: Row[]; private readonly slots: number; private readonly atOnce: number; private readonly first: number; private readonly longest: Record<Kind, number>; private readonly windows: boolean; private readonly restart: FakePidOptions["restart"]; private readonly poolFrees: boolean; private clock: number | undefined; private answer = { block: 0, status: 0, wait: 0 }; private last = { block: 0, status: 0 }; private stale = 0;

  constructor(o: FakePidOptions = {}) {
    super(); const { collections, rows, wide: longest } = parse(o.descriptor ?? small()); this.rows = rows; this.longest = longest; this.windows = !!o.windows; this.restart = o.restart; this.poolFrees = !!o.poolFrees; this.collections = o.windows ? windows(collections, longest) : collections;
    this.slots = o.slots ?? 8; this.atOnce = o.atOnce ?? 4; this.first = o.spring ? 2 : 1; this.vendorId = o.vendorId ?? 0x1234; this.productId = o.productId ?? 1; this.productName = o.productName ?? "Pretend Wheel"; if (o.spring) this.spring();
  }
  private spring(): void { this.effects.set(1, { type: 0x40, strength: 0, gain: 1, angle: 0, aimed: "", lasts: Infinity, resist: 0, startedAt: performance.now() }); }

  /** Does this effect do anything right now? */
  playing(n: number): boolean { const e = this.effects.get(n); return !!e && e.startedAt !== undefined && performance.now() - e.startedAt < e.lasts; }
  /** What the hand feels right now, -1 to 1, clockwise above 0. A steady force comes from where its angle points and pushes away from there. */
  get torque(): number {
    if (!this.actuators || this.gone) return 0; let sum = 0;
    for (const [n, e] of this.effects) if (this.playing(n)) sum += e.gain * (e.type === 0x26 ? (e.aimed ? -e.strength * Math.sin(e.angle) : 0) : e.type === 0x41 ? -e.resist * this.spin : 0);
    return sum * this.gain;
  }
  /** Is a spring of the wheel's own pulling? */
  get springy(): boolean { return [...this.effects].some(([n, e]) => e.type === 0x40 && this.playing(n)); }
  count(name: PidReport): number { return this.log.filter((l) => l.name === name).length; }

  async open(): Promise<void> { this.opened = true; }
  async close(): Promise<void> { this.opened = false; }
  async sendReport(rid: number, data: Uint8Array): Promise<void> { this.take("output", rid, data); }
  async sendFeatureReport(rid: number, data: Uint8Array): Promise<void> { this.take("feature", rid, data); }
  async receiveFeatureReport(rid: number): Promise<DataView> {
    const rows = this.rowsOf("feature", rid), name = this.nameOf(rows); this.guard(name, "Failed to receive the feature report."); this.asked.push(name);
    const out = new Uint8Array(1 + this.length("feature", rid)); out[0] = rid; const set = (u: number, v: number): void => { for (const r of rows) { const k = r.usages.indexOf(0x0f0000 + u); if (k < 0 || r.pad) continue; const at = r.bit + (r.list ? 0 : k * r.size), n = r.list ? (v ? k + r.low : 0) : v; if (r.list && !v) continue; for (let i = 0; i < r.size; i++) if (Math.floor(n / 2 ** i) % 2) out[1 + ((at + i) >> 3)]! |= 1 << ((at + i) & 7); } };
    if (name === "made" && !(this.answer.wait > 0 && this.answer.wait--)) { const a = this.stale > 0 && this.stale-- ? this.last : this.answer; set(0x22, a.block); if (a.status) set(a.status, 1); set(0xac, 512); }
    if (name === "pool") { if (this.poolFrees) this.effects.clear(); set(0x80, 1024); set(0x83, this.atOnce); set(0xa9, 1); }
    return new DataView(out.buffer);
  }

  private rowsOf(kind: Kind, rid: number): Row[] { return this.rows.filter((r) => r.kind === kind && r.id === rid); }
  private nameOf(rows: Row[]): PidReport | "other" { return (Object.keys(NAMES) as PidReport[]).find((k) => rows.some((r) => r.path.includes(0x0f0000 + NAMES[k]))) ?? "other"; }
  private length(kind: Kind, rid: number): number { return Math.ceil((this.windows ? this.longest[kind] : Math.max(0, ...this.rowsOf(kind, rid).map((r) => r.bit + r.size * r.count))) / 8); }
  private guard(name: PidReport | "other", words: string): void { if (!this.opened) throw new DOMException("The device must be opened first.", "InvalidStateError"); if (this.gone || (name !== "other" && this.refuse.has(name))) throw new DOMException(words, "NotAllowedError"); }
  private take(kind: Kind, rid: number, data: Uint8Array): void {
    const rows = this.rowsOf(kind, rid), name = this.nameOf(rows); this.guard(name, "Failed to write the report."); if (!rows.length) this.faults.push(`no ${kind} report ${rid}`);
    if (data.length !== this.length(kind, rid)) this.faults.push(`${name}: ${data.length} bytes, not ${this.length(kind, rid)}`);
    const got = new Map<number, { v: number; row: Row }>(), chosen = new Set<number>(), within = new Map<number, number[]>();
    for (const r of rows) if (!r.pad) for (let k = 0; k < r.count; k++) {
      let v = 0; for (let i = 0; i < r.size; i++) { const at = r.bit + k * r.size + i; if ((data[at >> 3] ?? 0) & (1 << (at & 7))) v += 2 ** i; } if (r.low < 0 && v >= 2 ** (r.size - 1)) v -= 2 ** r.size;
      if (r.list) { const u = r.usages[v - (r.low || (r.high >= r.usages.length ? 1 : 0))]; if (u === undefined) this.faults.push(`${name}: no entry ${v}`); else chosen.add(u % 65536); continue; }
      const u = r.usages[Math.min(k, r.usages.length - 1)]!, none = u === 0x0f0053 ? v === 0 : u === 0x0f0050 && v === 2 ** r.size - 1; if (!none && (v < r.low || v > r.high)) this.faults.push(`${name}: ${u.toString(16)} is ${v}`);
      if (u === 0x0a0001 || u === 0x0a0002) { const near = r.path.at(-1)!; within.set(near, [...(within.get(near) ?? []), v]); } got.set(u, { v, row: r }); if (r.size === 1 && v && u >> 16 === 0x0f) chosen.add(u % 65536);
    }
    const num = (u: number): number => got.get(0x0f0000 + u)?.v ?? 0, share = (u: number): number => { const f = got.get(0x0f0000 + u); return f ? f.v / (f.v < 0 ? -f.row.low : f.row.high) : 0; };
    const order = [...chosen].find((u) => u >= 0x79 && u <= 0x9c && u !== 0x7c); this.log.push({ name, at: performance.now(), order });
    const n = num(0x22), e = this.effects.get(n); if (["effect", "force", "resist", "run"].includes(name) && !e) { this.faults.push(`${name}: no effect ${n}`); return; }
    if (name === "control") {
      if (order === 0x9a) { this.effects.clear(); this.actuators = false; this.gain = 0.5; if (this.first === 2) this.spring(); }
      if (order === 0x99) for (const x of this.effects.values()) if (x.type !== 0x40) { x.startedAt = undefined; this.clock = undefined; }
      if (order === 0x97 || order === 0x98) this.actuators = order === 0x97;
    } else if (name === "gain") this.gain = share(0x7e);
    else if (name === "make") {
      const free = Array.from({ length: this.slots }, (_, k) => k + 1).find((k) => !this.effects.has(k)), type = [...chosen][0] ?? 0; this.last = this.answer; this.stale = this.last.block ? this.late : 0;
      this.answer = this.loading === "never" ? { block: 0, status: 0, wait: 0 } : this.loading === "broken" ? { block: 0, status: 0x8e, wait: 0 } : free === undefined ? { block: 0, status: 0x8d, wait: 0 } : { block: free, status: 0x8c, wait: this.slow };
      if (this.answer.block) this.effects.set(this.answer.block, { type, strength: 0, gain: 0, angle: 0, aimed: "", lasts: 0, resist: 0, startedAt: undefined });
    } else if (name === "effect" && e) {
      const time = got.get(0x0f0050)!, turn = within.get(0x0f0057) ?? [0], all = rows.find((r) => r.path.at(-1) === 0x0f0057)!; if (!chosen.has(e.type)) this.faults.push(`effect ${n} was made as something else`); if ((within.get(0x0f0058) ?? []).some((v) => v)) this.faults.push("effect: wrote into the memory offsets");
      e.gain = share(0x52); e.lasts = time.v === 2 ** time.row.size - 1 ? Infinity : time.v * 10 ** ((time.row.exponent || -3) + 3); e.aimed = chosen.has(0x56) ? "angle" : got.get(X)?.v === 1 ? "axis" : ""; e.angle = (2 * Math.PI * (turn[0]! - all.low)) / (all.high - all.low);
    } else if (name === "force" && e) e.strength = share(0x70);
    else if (name === "resist" && e) e.resist = share(0x61);
    else if (name === "run" && e) {
      if (order === 0x7a) for (const x of this.effects.values()) x.startedAt = undefined; if (order !== 0x7b && !num(0x7c)) this.faults.push("run: zero times");
      if (order === 0x7b) { e.startedAt = undefined; this.clock = undefined; } else if (this.restart === "after a stop") { this.clock ??= performance.now(); e.startedAt = this.clock; for (const x of this.effects.values()) if (x.startedAt !== undefined) x.startedAt = this.clock; } else if (this.restart !== "after the end" || !this.playing(n)) e.startedAt = performance.now();
    }
  }
}
/** An effect stops by itself when its time is up, so `torque` has to be asked with a clock that runs: `vi.useFakeTimers()` in vitest moves `performance.now()` too. */
