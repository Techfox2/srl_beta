import type { HidCollection, HidDevice, HidItem, Language, Speaker } from "./hid.ts";

/** The usual USB standard for wheels ("Physical Interface Device", page 0x0F). A wheel of this kind plays "effects": the game asks for a steady one once, starts it, and from then on only says how strong it is.
 *  No two makers lay out their reports alike, so nothing here knows a report number or a place in it: all of that is read from what the browser says about the device. */
const PAGE = 0x0f0000, AXIS_X = 0x010030, FIRST = 0x0a0001;
const BLOCK = PAGE | 0x22, STEADY = PAGE | 0x26, DAMPER = PAGE | 0x41, DURATION = PAGE | 0x50, PERIOD = PAGE | 0x51, GAIN = PAGE | 0x52, REPEAT = PAGE | 0x54, BY_ANGLE = PAGE | 0x56, ANGLE = PAGE | 0x57, OFFSETS = PAGE | 0x58, STRENGTH = PAGE | 0x70, DELAY = PAGE | 0xa7;
const PUSH_BACK = [PAGE | 0x61, PAGE | 0x62], LIMIT = [PAGE | 0x63, PAGE | 0x64], WAVE = [PAGE | 0x6f, PAGE | 0x71, PAGE | 0x72, DURATION];
const START = PAGE | 0x79, STOP = PAGE | 0x7b, LOOPS = PAGE | 0x7c, MASTER = PAGE | 0x7e, AT_ONCE = PAGE | 0x83, LOADED = PAGE | 0x8c, FULL = PAGE | 0x8d, BROKEN = PAGE | 0x8e, ON = PAGE | 0x97, ALL_OFF = PAGE | 0x99, RESET = PAGE | 0x9a;
/** The wheel is told to let go by itself after so many milliseconds, and is started afresh well before that. Some wheels may not listen to a start while they play. For them one comes right after the end too (LATE), so that they are not without a force for long. */
const FUSE = 500, RENEW = 170, LATE = 10;
/** Boards for wheels people build themselves. A widespread program for them ignores a start while it plays, and its clock runs on even past the end: only a stop sets it back, and without one the wheel would be dead after half a second. Nobody else gets that stop, because a strong wheel may show it as a tick. "For ever" is no way out either: another program for these boards takes it for 65 seconds. */
const BOARDS = new Set([0x2341, /* the same, sold by SparkFun */ 0x1b4f]);

/** One item of a report: where its first bit is, how many bits a value has, what it may hold, and which usages are in it. `base`: the number of the first entry, if it is a list. */
interface Slot { bit: number; size: number; min: number; max: number; exponent: number; circle: number; array: boolean; base: number; list: number[] }
interface Report { id: number; feature: boolean; bytes: number; slots: Slot[] }
/** Everything needed from a wheel's reports. */
interface Plan { effect: Report; force: Report; run: Report; make?: Report; made?: Report; control?: Report; master?: Report; pool?: Report; feel?: Report; angle?: Slot }

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Chrome on Windows hands the entries of a list over in no order one can rely on (the system stores them backwards, and Chrome sorts them by place only). There the order of the standard is taken, with the rare "custom" effect last. */
const inOrder = (list: number[]): number[] => { const k = (u: number): number => (u === (PAGE | 0x28) ? PAGE | 0x44 : u); return [...list].sort((a, b) => k(a) - k(b)); };
function slotOf(i: HidItem, bit: number, flat: boolean): Slot {
  const size = i.reportSize ?? 0, low = i.logicalMinimum ?? 0, high = i.logicalMaximum ?? 0, half = 2 ** (size - 1);
  // The browser reads 255 written in one byte as -1. A highest value below the lowest one can only be that.
  const top = high < low ? high + 2 ** size : high, from = i.usageMinimum ?? 0, list = i.isRange ? Array.from({ length: clamp((i.usageMaximum ?? 0) - from + 1, 0, 256) }, (_, n) => from + n) : (i.usages ?? []);
  // Entries are counted from the lowest value, 1 by the standard. Windows doesn't pass the limits of lists on as they are, and some wheels write 0 but count from 1: there it is one limit too many.
  const base = low > 0 && high >= low ? low : low === 0 && high > 0 && high < list.length ? 0 : 1;
  // Never more than the bits can carry: a value that runs over would come out with the other sign. A single bit has no limits on Windows.
  return { bit, size, min: size === 1 ? 0 : low < 0 ? Math.max(low, -half) : low, max: size === 1 ? 1 : Math.min(top, low < 0 ? half - 1 : 2 ** size - 1), exponent: i.unitExponent ?? 0, circle: i.physicalMaximum || top, array: !!i.isArray, base, list: flat && i.isArray ? inOrder(list) : list };
}
/** All reports that go to the wheel or can be asked for. The outermost collections list every item with its padding, so places can be counted there. */
function reportsOf(d: HidDevice): Report[] {
  const flat = !d.collections.some((c) => c.children?.length), out: Report[] = [];
  for (const c of d.collections) for (const feature of [false, true]) for (const r of (feature ? c.featureReports : c.outputReports) ?? []) {
    let bit = 0; const slots: Slot[] = [];
    for (const i of r.items ?? []) { if (!i.isConstant) slots.push(slotOf(i, bit, flat)); bit += (i.reportSize ?? 0) * (i.reportCount ?? 0); }
    out.push({ id: r.reportId ?? 0, feature, bytes: Math.ceil(bit / 8), slots });
  }
  return out;
}
const slot = (r: Report, usage: number): Slot | undefined => r.slots.find((s) => s.list.includes(usage));
const has = (r: Report, ...usages: number[]): boolean => usages.every((u) => slot(r, u));
/** The number that stands for an entry of a list. */
const code = (s: Slot, usage: number): number => s.base + s.list.indexOf(usage);

function write(b: Uint8Array, bit: number, size: number, v: number): void {
  for (let i = 0, n = v < 0 ? v + 2 ** size : v; i < size; i++, n = Math.floor(n / 2)) if (n % 2) b[(bit + i) >> 3] |= 1 << ((bit + i) & 7);
}
/** Puts a number where a usage has its place, never outside of what the wheel says it takes. A wheel without that place simply goes without. */
function put(b: Uint8Array, r: Report, usage: number, v: number): void { const s = slot(r, usage); if (s) write(b, s.bit + s.list.indexOf(usage) * s.size, s.size, clamp(Math.round(v), s.min, s.max)); }
/** A part of the whole, 0 to 1. */
const part = (b: Uint8Array, r: Report, usage: number, k: number): void => put(b, r, usage, k * (slot(r, usage)?.max ?? 0));
/** Chooses an entry of a list: by its number, or by its own bit where the maker gave each one a bit. */
function choose(b: Uint8Array, r: Report, usage: number): void { const s = slot(r, usage); if (s?.array) write(b, s.bit, s.size, code(s, usage)); else put(b, r, usage, 1); }
function read(v: DataView, bit: number, size: number): number { let n = 0; for (let i = 0; i < size; i++) { const at = (bit + i) >> 3; if (at < v.byteLength && (v.getUint8(at) >> ((bit + i) & 7)) & 1) n += 2 ** i; } return n; }
const value = (v: DataView, r: Report, usage: number): number => { const s = slot(r, usage)!; return read(v, s.bit + s.list.indexOf(usage) * s.size, s.size); };
const chosen = (v: DataView, r: Report, usage: number): boolean => { const s = slot(r, usage); return !!s && (s.array ? read(v, s.bit, s.size) === code(s, usage) : value(v, r, usage) === 1); };

/** Where the direction goes. It has no usage of its own, only "first, second", and the same words stand for the memory offsets behind it. The collections around them tell the two apart. Windows doesn't pass those on: there it is the one whose highest value is a whole turn, or else the first. */
function angleOf(d: HidDevice, r: Report): Slot | undefined {
  const own = slot(r, ANGLE); if (own) return own;
  const all = r.slots.filter((s) => s.list.includes(FIRST)), names: number[] = [];
  const walk = (c: HidCollection): void => { const u = ((c.usagePage ?? 0) << 16) | (c.usage ?? 0); if ((u === ANGLE || u === OFFSETS) && (c.outputReports ?? []).some((x) => (x.reportId ?? 0) === r.id)) names.push(u); (c.children ?? []).forEach(walk); };
  d.collections.forEach(walk); const at = names.indexOf(ANGLE); if (at >= 0 && names.length === all.length) return all[at];
  return all.find((s) => [255, 359, 360, 3599, 3600, 35999, 36000].includes(s.circle)) ?? all[0];
}
/** Reports are known by what is in them, because Chrome on Windows leaves out the collections that carry their names. */
function planOf(d: HidDevice): Plan | undefined {
  const all = reportsOf(d), of = (test: (r: Report) => boolean): Report | undefined => all.find((r) => !r.feature && test(r)) ?? all.find((r) => r.feature && test(r));
  const effect = of((r) => has(r, STEADY, DURATION)), force = of((r) => has(r, STRENGTH) && !WAVE.some((u) => has(r, u))), run = of((r) => has(r, START, STOP));
  // Without a sign in the strength, a wheel could only ever be pulled to one side.
  if (!effect || !force || !run || slot(force, STRENGTH)!.min >= 0) return undefined;
  return { effect, force, run, make: of((r) => has(r, STEADY) && !has(r, DURATION)), made: all.find((r) => r.feature && has(r, BLOCK, LOADED)), control: of((r) => [ON, ALL_OFF, RESET].some((u) => has(r, u))), master: of((r) => has(r, MASTER)), pool: all.find((r) => r.feature && has(r, AT_ONCE)), feel: of((r) => has(r, PUSH_BACK[0]!)), angle: angleOf(d, effect) };
}
/** The fuse in the wheel's own unit of time, or nothing where it doesn't name one or can't hold it. */
function fuseOf(p: Plan): number | undefined { const s = slot(p.effect, DURATION)!, v = Math.round(FUSE * 10 ** (-3 - s.exponent)); return s.exponent <= -2 && s.exponent >= -6 && v <= s.max && v >= s.min ? v : undefined; }

const REFUSED = "The wheel refused to get its force ready. Close other programs that use it, plug it in again and try once more.";
const MUTE = "The wheel gave no answer. Plug it in again and try once more.";
const NO_ROOM = "The wheel has no room left for a force from the game. Close other programs that use it, or plug it in again.";
const LOST = "The wheel didn't take the force. Is it still plugged in?";
const HELD = "The wheel didn't take the order to let go. Take your hands off it and switch it off.";

function speak(d: HidDevice): Speaker {
  const p = planOf(d); if (!p) throw new Error("The game doesn't understand how this wheel wants to be told about forces.");
  const life = fuseOf(p), renew = life === undefined ? Infinity : RENEW, over = life === undefined ? Infinity : FUSE + LATE;
  /** The numbers the wheel gave its two effects, when the steady one was started last, and when it was started and surely wasn't playing. */
  let steady = 0, soft = 0, since = -Infinity, sure = -Infinity, damping = false;
  const send = async (r: Report, words: string, fill: (b: Uint8Array) => void): Promise<void> => { const b = new Uint8Array(r.bytes); fill(b); try { await (r.feature ? d.sendFeatureReport(r.id, b) : d.sendReport(r.id, b)); } catch (cause) { throw new Error(words, { cause }); } };
  /** Chrome puts the number of the report in front of an answer. */
  const ask = async (r: Report): Promise<DataView> => { const v = await d.receiveFeatureReport(r.id), n = r.id && v.byteLength && v.getUint8(0) === r.id ? 1 : 0; return new DataView(v.buffer, v.byteOffset + n, v.byteLength - n); };
  const works = async (job: Promise<unknown>): Promise<boolean> => { try { await job; return true; } catch { return false; } };
  const order = async (usage: number): Promise<void> => { const c = p.control; if (!c || !has(c, usage)) throw new Error(HELD); await send(c, HELD, (b) => choose(b, c, usage)); };
  const play = (block: number, usage: number, words: string): Promise<void> => send(p.run, words, (b) => { put(b, p.run, BLOCK, block); choose(b, p.run, usage); if (usage === START) put(b, p.run, LOOPS, 1); });
  /** In this standard a direction names the side a force comes from, like a wind: 90 degrees is a push from the right, so a strength above 0 turns the rim to the left. Ours counts to the right, hence the minus. */
  const strength = (force: number, words: string): Promise<void> => send(p.force, words, (b) => { const s = slot(p.force, STRENGTH)!, v = -force; put(b, p.force, BLOCK, steady); put(b, p.force, STRENGTH, v > 0 ? v * s.max : -v * s.min); });
  const resist = (k: number): Promise<void> => send(p.feel!, LOST, (b) => { const r = p.feel!; put(b, r, BLOCK, soft); for (const u of PUSH_BACK) part(b, r, u, k); for (const u of LIMIT) part(b, r, u, 1); });

  /** Asks for an effect and gets its number. */
  async function make(kind: number): Promise<number> {
    const { make: r, made } = p!; if (!r || !made) return 1; // Without these two the game does the counting, and one effect is all it needs.
    await send(r, REFUSED, (b) => choose(b, r, kind));
    for (let i = 0; i < 30; i++, await pause(10)) {
      let v: DataView; try { v = await ask(made); } catch { continue; }
      if (chosen(v, made, FULL)) throw new Error(NO_ROOM);
      if (chosen(v, made, BROKEN)) throw new Error(REFUSED);
      // A number that is taken already is the answer from last time.
      const n = value(v, made, BLOCK); if (chosen(v, made, LOADED) && n > 0 && n !== steady) return n;
    }
    throw new Error(MUTE);
  }
  /** What both effects share: full gain, no button, no delay, the way it points, and how long it lasts. */
  const shape = (n: number, kind: number): Promise<void> => send(p.effect, REFUSED, (b) => {
    const r = p.effect, t = slot(r, DURATION)!, a = p.angle;
    put(b, r, BLOCK, n); choose(b, r, kind); part(b, r, GAIN, 1); for (const u of [PERIOD, REPEAT, DELAY]) put(b, r, u, 0); // The button that could start it stays 0, "none", even where the lowest one allowed is 1.
    // All bits set is "for ever". That may lie outside the range, and is meant to.
    write(b, t.bit + t.list.indexOf(DURATION) * t.size, t.size, life ?? 2 ** t.size - 1);
    if (a) write(b, a.bit, a.size, a.min + Math.floor((a.max - a.min) / 4));
    // An angle, and not single axes, is what other systems send too. The axes stay 0 then.
    if (has(r, BY_ANGLE)) put(b, r, BY_ANGLE, 1); else put(b, r, AXIS_X, 1);
  });
  /** How many effects may play at once. Some wheels give nonsense at the first try. */
  async function room(): Promise<number> { const r = p!.pool; for (let i = 0; r && i < 5; i++, await pause(10)) { try { const n = value(await ask(r), r, AT_ONCE); if (n > 1 || (n && i === 4)) return n; } catch { break; } } return Infinity; }
  /** Resistance by the wheel itself. A wheel that can't do it, or not beside the force, goes without. */
  const able = !!p.feel && !!p.make && !!p.made && has(p.make, DAMPER) && has(p.effect, DAMPER);
  async function soften(): Promise<void> {
    soft = await make(DAMPER); await shape(soft, DAMPER); await resist(0); me.damp = damp;
  }
  async function damp(k: number): Promise<void> {
    const v = Number.isFinite(k) ? clamp(k, 0, 1) : 0; await resist(v);
    if (v && !damping) await play(soft, START, LOST); else if (!v && damping) await play(soft, STOP, LOST);
    damping = v > 0;
  }

  const me: Speaker = {
    ...(life === undefined ? {} : { fuse: FUSE }),
    async start() {
      steady = soft = 0; since = sure = -Infinity; damping = false; delete me.damp;
      // Twice, because some wheels miss the first one. Not every wheel knows every order, so a no is no reason to give up here: if the wheel is really gone, the next step says so.
      for (const u of [RESET, RESET]) await works(order(u));
      await pause(20); for (const u of [ALL_OFF, ON]) await works(order(u));
      const m = p.master; if (m) await works(send(m, REFUSED, (b) => part(b, m, MASTER, 1)));
      // Before the first effect: some wheels throw all effects away when they are asked how many they can play.
      const space = able ? await room() : 0;
      try { steady = await make(STEADY); await shape(steady, STEADY); await strength(0, REFUSED); }
      catch (e) { steady = 0; await works(order(ALL_OFF)); throw e; }
      // The standard has no switch for a spring of the wheel's own. If the first free number isn't the first number, something is built in there, and it may be stopped.
      const n = p.make && p.made ? slot(p.made, BLOCK)!.min : steady; if (steady === n + 1) await works(play(n, STOP, REFUSED));
      if (space > 1 && !(await works(soften()))) soft = 0;
    },
    async push(force) {
      if (!steady) return; // Not started.
      const now = performance.now(); await strength(Number.isFinite(force) ? clamp(force, -1, 1) : 0, LOST);
      // First the strength and then the start: an effect that had run out must not come back with its old force.
      if (now - since < renew && now - sure < over) return;
      if (BOARDS.has(d.vendorId)) await play(steady, STOP, LOST);
      await play(steady, START, LOST); if (damping) await play(soft, START, LOST); since = now; if (now - sure >= over) sure = now;
    },
    async stop() {
      if (!steady) { await works(order(ALL_OFF)); return; }
      since = sure = -Infinity; const quiet = await works(strength(0, HELD)), off = await works(play(steady, STOP, HELD)), loose = !damping || (await works(play(soft, STOP, HELD))); damping = false;
      if (!(quiet && off && loose) && !(await works(order(ALL_OFF))) && !(off && loose)) throw new Error(HELD);
    },
  };
  return me;
}

/** Any interface that can create, feed and start a steady force counts. An old joystick with force feedback does too, there is nothing in its reports that tells it from a wheel. Controllers that only rumble lack the steady force. */
export const pid: Language = { name: "USB standard", fits: (d) => planOf(d) !== undefined, speak };
