/**
 * The force in a steering wheel: finds the wheel, opens it by itself the next time, feeds it, and watches over it. How to talk to it is in the languages beside this file, what the rim should feel is in pull.ts.
 * A strong wheel can hurt a hand. So a force lives only as long as somebody asks for it many times a second, "off" overtakes everything else, and it begins low each time.
 */
import { clamp, clamp01, smooth } from "../../sim/math.ts";
import type { Hid, HidDevice, HidFilter, Language, Speaker } from "./hid.ts";
import { hidpp } from "./hidpp.ts";
import { classic } from "./logitech.ts";
import { pid } from "./pid.ts";
import { LOW } from "./pull.ts";
export { LOW };

/** Milliseconds without a new wish after which the force goes off. Nine pictures at sixty a second: a short hitch passes, a page that hangs does not. */
export const GUARD = 150;
/** Milliseconds until the force is all there after every rest. Long enough to take hold of a rim that is beginning to pull. */
export const FADE = 1000;
/**
 * How suddenly a force may come. This is about what really goes out to the wheel, at any number of pictures a second and however late the wheel answers: from one order to the next it grows by no more than `BAND`,
 * and in any stretch of t seconds by no more than `BAND` + `PACE` * t. Less is allowed at once, because waiting there only sets a loose wheel swinging. Through the middle it counts from 0 again.
 * `BAND`: kerbs, edges of the road, knocks. On a strong wheel with 10 Nm that is 2 Nm, a little more than a kilogram at the rim. `PACE`: a fifth of a second from nothing to everything, about as long as a surprised hand needs to answer.
 */
export const BAND = 0.2, PACE = 4;
/** Milliseconds: how long a force may be on its way before the wheel is given up, how long an answer may take where nothing pulls meanwhile, and how long "off" waits for its turn before it goes out beside the queue. */
const STUCK = 300, SLOW = 2500, BESIDE = 50;
/** Milliseconds: the longest that a wheel may need to get ready, and the soft edges of a nudge. */
const START = 9000, EDGE = 150;

/** What the browser's list shows: joysticks, controllers and wheels, the pages for simulators and for force feedback, and Logitech's wheels by number, because the part of them that listens may not call itself a joystick. */
export const FILTERS: readonly HidFilter[] = [{ usagePage: 1, usage: 4 }, { usagePage: 1, usage: 5 }, { usagePage: 1, usage: 8 }, { usagePage: 2 }, { usagePage: 0x0f },
  ...[0xc24f, 0xc260, 0xc262, 0xc266, 0xc267, 0xc26d, 0xc26e, 0xc293, 0xc294, 0xc295, 0xc298, 0xc299, 0xc29a, 0xc29b, 0xca03].map((productId) => ({ vendorId: 0x046d, productId }))];

export type WheelState = "unsupported" | "barred" | "none" | "opening" | "ready" | "mute";
/** What it needs from around it. Tests bring their own, and in Node there is nothing at all. */
export interface Around {
  hid: Hid | null; languages: readonly Language[]; store: Pick<Storage, "getItem" | "setItem"> | null; /** The window. */ page: EventTarget | null; doc: (EventTarget & { readonly hidden: boolean }) | null;
  /** The page around the game forbids it. */ barred(): boolean; /** Milliseconds, never backwards. */ now(): number; /** Calls once, later, and gives back how to prevent it. */ later(f: () => void, ms: number): () => void;
}
function around(): Around {
  const W = typeof window !== "undefined" && typeof document !== "undefined";
  return {
    hid: W ? ((navigator as unknown as { hid?: Hid }).hid ?? null) : null, languages: [classic, hidpp, pid], store: W ? { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) } : null, page: W ? window : null, doc: W ? document : null,
    // Like `padsBlocked` in input.ts: a browser that has never heard of the word also says no, so it has to know it.
    barred: () => { if (!W) return false; type Policy = { allowsFeature(f: string): boolean; features?(): string[] }; const p = document as unknown as { permissionsPolicy?: Policy; featurePolicy?: Policy }, q = p.permissionsPolicy ?? p.featurePolicy; try { return !!q && q.allowsFeature("hid") === false && !!q.features?.().includes("hid"); } catch { return false; } },
    now: () => performance.now(), later: (f, ms) => { const t = setTimeout(f, ms); return () => clearTimeout(t); },
  };
}

const UNSUPPORTED = "This browser can't move a steering wheel. Chrome and Edge on a computer can. Steering works here all the same.", BARRED = "The page around the game keeps your wheel to itself. Open the game in a window of its own, and it can pull.", NONE = "Switch your wheel on, plug it in, and choose it in the browser's list.";
const GONE = "Your wheel is gone. Plug it back in, and it pulls again by itself.", STRANGE = "It doesn't speak any of the languages the game knows. You can steer with it all the same.", ASTRAY = "It seems to turn the wrong way, so the force is off. Do the test under Settings, Controls.", HELD = "The browser couldn't open it. Close other games and the wheel's own software, then try again.", SILENT = "It stopped answering, so the force is off. Pull its plug, put it back in, then try again.";

/** What is remembered of a wheel, by maker and product. It belongs to the thing on this desk, so it is no part of the save. */
interface Page { tried?: boolean; reversed?: boolean }
const KEY = "srl.wheel", idOf = (d: HidDevice): string => [d.vendorId, d.productId].map((n) => n.toString(16).padStart(4, "0")).join(":");
/** The wheel in use, and what it has been told. */
interface Link { dev: HidDevice; say: Speaker; id: string; /** Something is on its way to it. */ busy: boolean; /** It still has to hear "off". */ off: boolean; /** The force it was told last, when, and the part of it that jumps are measured from. */ force: number; at: number; base: number; damp: number; dampAt: number; range: number }

export class ForceFeedback {
  /** Called whenever `state`, `name` or `words` has changed. */ readonly onChange = new Set<() => void>();
  private readonly a: Around; private link: Link | null = null; private where: WheelState = "none"; private why = NONE; private called = ""; private shut = false;
  private deg = 540; private asked = false; private opening: Promise<void> | null = null; private readonly gone = new WeakSet<HidDevice>(); private soon: (() => void) | null = null; private again = -Infinity;
  /** The driving: whether it is on, since when, when it last spoke, what it wants now, and whether the wheel has heard that. */ private on = false; private since = 0; private last = 0; private want = 0; private fresh = false; private damping = 0; private guard: (() => void) | null = null; /** The page is going: nothing more until then. */ private until = -Infinity; private strays = false;
  private nudging: { ok: boolean; stop: () => void; done: (ok: boolean) => void } | null = null; private waiting: (() => void)[] = [];
  constructor(o: Partial<Around> = {}) {
    const a = (this.a = { ...around(), ...o }), { hid, page, doc } = a; if (!hid) return; const of = (e: Event): HidDevice | undefined => (e as Event & { device?: HidDevice }).device;
    // One wheel reports several parts, one after the other, and needs a moment itself.
    hid.addEventListener("connect", (e) => { const d = of(e); if (d) this.gone.delete(d); if (!this.asked) return; this.soon?.(); this.soon = a.later(() => { this.soon = null; void this.wake(this.deg); }, 500); });
    hid.addEventListener("disconnect", (e) => { const d = of(e); if (!d) return; this.gone.add(d); if (this.link?.dev === d) { this.link = null; this.hush(); this.flush(); this.set("none", GONE); } });
    // A window that only loses the focus may belong to somebody with a second screen: then the pictures go on, and the force fades back in. A dialog that stops the page finds the wheel at rest.
    page?.addEventListener("blur", () => this.rest());
    for (const n of ["beforeunload", "pagehide"]) page?.addEventListener(n, () => this.leave()); doc?.addEventListener("freeze", () => this.leave()); doc?.addEventListener("visibilitychange", () => { if (doc.hidden) this.leave(); });
    // Back from the browser's memory, and the wheel was closed meanwhile.
    page?.addEventListener("pageshow", () => { const l = this.link; if (l && !l.dev.opened) { this.link = null; this.hush(); this.flush(); void this.wake(this.deg); } });
  }

  // --- What the pages ask -------------------------------------------------------------------------------
  get supported(): boolean { return !!this.a.hid; }
  get barred(): boolean { return this.shut || this.a.barred(); }
  get state(): WheelState { return !this.supported ? "unsupported" : this.barred ? "barred" : this.where; }
  /** What the browser calls the wheel. */ get name(): string { return this.called; }
  /** For the player: what is the matter, and what helps. */
  get words(): string { const s = this.state; return s === "unsupported" ? UNSUPPORTED : s === "barred" ? BARRED : s === "opening" ? "Talking to your wheel." : s === "ready" ? (this.astray ? ASTRAY : this.tried ? "Your wheel pulls." : "Your wheel is ready. Until you have done the test, it only pulls gently.") : this.why; }
  /** This wheel has passed the test page. Until then it never gets more than `LOW`. */
  get tried(): boolean { return !!this.page?.tried; } set tried(v: boolean) { this.note({ tried: v }); }
  /** On the road this wheel seemed to turn the wrong way, and it hasn't passed the test yet. It gets no force from the driving until it has. */
  get astray(): boolean { return this.strays && !this.tried; }
  /** This wheel turns the other way round from what it is told. */
  get reversed(): boolean { return !!this.page?.reversed; } set reversed(v: boolean) { this.note({ reversed: v }); }

  /** Only after a press: the browser shows its list, and the wheel that is chosen there is used from now on, today and after every reload. Whoever closes the list has done nothing wrong. */
  async ask(range: number): Promise<void> {
    this.range(range); this.asked = true; const hid = this.a.hid; if (!hid || this.barred) return; let got: HidDevice[];
    try { got = await hid.requestDevice({ filters: [...FILTERS] }); } catch (e) { this.refused(e); return; } if (!got.length) return;
    while (this.opening) await this.opening; await this.work(async () => { const l = this.link; if (l) { this.link = null; this.hush(); this.flush(); this.set("opening", "", got[0]!.productName); await this.shutDown(l); } await this.take(got); });
  }
  /** Without a press: opens a wheel that was allowed before. Call it as often as you like. */
  wake(range: number): Promise<void> {
    this.range(range); this.asked = true; const hid = this.a.hid; if (!hid || this.barred || this.link) return Promise.resolve();
    return this.opening ?? this.work(async () => { let got: HidDevice[]; try { got = await hid.getDevices(); } catch (e) { this.refused(e, true); return; } if (got.length) await this.take(got); else if (this.where !== "none") this.set("none", NONE); });
  }
  /** Degrees from lock to lock. The wheel hears it as soon as nothing pulls at it. */
  range(deg: number): void { if (!(deg > 0) || deg === this.deg) return; this.deg = deg; if (this.link) void this.pump(this.link); }

  // --- The force ----------------------------------------------------------------------------------------
  /** Once a picture. `force`: -1 to 1 of all the wheel has, above 0 clockwise. `damp`: how much the wheel itself resists being turned, 0 to 1. `wrong`: the rim runs the other way. Only the newest wish counts. */
  push(force: number, damp = 0, wrong = false): void {
    const l = this.link, now = this.a.now(); if (!l || this.nudging || now < this.until || this.a.doc?.hidden) return;
    if (wrong && !this.tried && !this.strays) { this.strays = true; this.rest(); this.tell(); } if (this.astray) return;
    /* The page has hung, and the guard with it. */ if (this.on && now - this.last > GUARD) this.rest();
    if (!this.on) { this.on = true; this.since = now; } this.last = now;
    let f = Number.isFinite(force) ? clamp(force, -1, 1) : 0; if (this.reversed) f = -f; if (!this.tried) f = LOW * Math.tanh(f / LOW);
    this.fresh = true; this.want = f * smooth(0, FADE, now - this.since); this.damping = Number.isFinite(damp) ? clamp01(damp) : 0;
    this.guard?.(); this.guard = this.a.later(() => this.rest(), GUARD); void this.pump(l);
  }
  /** Force off, now. It goes out before anything that still waits, and the next push begins low again. */
  rest(): void {
    this.hush(); const l = this.link; if (!l) { this.flush(); return; } l.off = true; void this.pump(l);
    // Something else is on its way and doesn't arrive. Then "off" goes out beside it, and once more when its turn comes.
    if (l.off) this.a.later(() => { if (l.off && this.link === l) this.halt(l); }, BESIDE);
  }
  /** One gentle pull for the test page, right for 1 and left for -1, with soft edges. `strength` is a share of all the wheel has and never more than `LOW`. Comes back when the wheel is quiet again: false if something has cut it short. */
  nudge(dir: 1 | -1, strength: number, ms: number): Promise<boolean> {
    this.rest(); const l = this.link; if (!l || this.a.doc?.hidden || this.a.now() < this.until) return Promise.resolve(false);
    const top = (dir < 0 ? -1 : 1) * (this.reversed ? -1 : 1) * (Number.isFinite(strength) ? clamp(strength, 0, LOW) : 0), len = Number.isFinite(ms) ? clamp(ms, 60, 3000) : 60, edge = Math.min(EDGE, len / 3), t0 = this.a.now();
    return new Promise((done) => {
      const me = { ok: false, stop: (): void => undefined, done }; this.nudging = me;
      const step = (): void => { const t = this.a.now() - t0; if (t >= len) { me.ok = true; this.rest(); return; } this.fresh = true; this.want = top * smooth(0, edge, t) * smooth(len, len - edge, t); void this.pump(l); me.stop = this.a.later(step, 15); }; step();
    });
  }

  // --- Inside -------------------------------------------------------------------------------------------
  /** Nobody wants anything any more. */
  private hush(): void { this.on = false; this.want = this.damping = 0; this.guard?.(); this.guard = null; const n = this.nudging; this.nudging = null; if (n) { n.stop(); this.waiting.push(() => n.done(n.ok)); } }
  /** Whoever waited for a quiet wheel. */
  private flush(): void { for (const f of this.waiting.splice(0)) f(); }
  /** The page is going, perhaps for good, and gets no second turn: "off" goes out in this very moment, whatever else is on its way. Pictures that still come are no wish any more. */
  private leave(): void { this.until = this.a.now() + 1000; this.rest(); const l = this.link; if (l?.off) this.halt(l); }
  private halt(l: Link): void { try { l.say.stop().catch(() => undefined); } catch { /* it has never heard us */ } }
  /** What the wheel has to hear next, and how long that may take. */
  private next(l: Link): [say: () => Promise<void>, ms: number] | null {
    const w = l.say, now = this.a.now(), deg = this.deg, k = this.damping; if (l.off) { l.off = false; l.force = l.base = l.damp = 0; return [() => w.stop(), SLOW]; }
    // It can do without these two.
    if (w.range && l.range !== deg && l.force === 0) { l.range = deg; return [() => w.range!(deg).catch(() => undefined), SLOW]; }
    if (!this.on && !this.nudging) return null;
    if (w.damp && Math.abs(k - l.damp) >= 0.04 && now - l.dampAt >= 200) { l.damp = k; l.dampAt = now; return [() => w.damp!(k).catch(() => { l.dampAt = Infinity; }), STUCK]; }
    if (!this.fresh) return null; this.fresh = false;
    // What the wheel was told last decides how far this may go. `base` follows it, but never faster than a hand.
    const f0 = this.want, way = Math.sign(f0), had = way === Math.sign(l.force) ? Math.abs(l.force) : 0, base = Math.min(had && l.base + (PACE * (now - l.at)) / 1000, had, Math.abs(f0)), f = way * Math.min(Math.abs(f0), base + BAND) || 0;
    // The same force is said again now and then, for wheels that let go by themselves.
    const same = f === l.force || (f !== 0 && Math.abs(f - l.force) < 0.001); if (same && ((f === 0 && l.damp === 0) || now - l.at < Math.min(100, (w.fuse ?? 300) / 3))) return null; l.force = f; l.base = base; l.at = now; return [() => w.push(f), STUCK];
  }
  /** One thing at a time, and always the newest. */
  private async pump(l: Link): Promise<void> {
    if (l.busy) return; l.busy = true;
    try { for (let n = this.next(l); n && this.link === l; n = this.next(l)) await this.within(n[0](), n[1]); } catch (e) { this.lost(l, e); }
    l.busy = false; if (!l.off) this.flush();
  }
  /** After a hitch of the page the answer may lie there already, unread. So a second, short look before it counts as late. */
  private within<T>(p: Promise<T>, ms: number): Promise<T> { return new Promise((ok, no) => { let stop = this.a.later(() => { stop = this.a.later(() => no(new Error(SILENT)), 60); }, ms); p.then((v) => { stop(); ok(v); }, (e: unknown) => { stop(); no(e instanceof Error ? e : new Error(SILENT)); }); }); }
  /** The wheel doesn't take our words any more. One last "off", then it is closed, and a little later the game tries once more by itself. */
  private lost(l: Link, e: unknown): void {
    if (this.link !== l) return; this.link = null; this.hush(); this.flush(); void this.shutDown(l); this.set("mute", (e as Error).message || SILENT);
    const now = this.a.now(); if (now - this.again > 30000) { this.again = now; this.a.later(() => { if (this.where === "mute") void this.wake(this.deg); }, 2000); }
  }
  private async shutDown(l: Link): Promise<void> { try { await this.within(l.say.stop(), 500); } catch { /* it is closed all the same */ } await this.close(l.dev); }
  private async close(d: HidDevice): Promise<void> { try { await this.within(d.close(), 1000); } catch { /* gone already */ } }
  private work(f: () => Promise<void>): Promise<void> { const p = f().catch(() => this.set("mute", HELD)).finally(() => { if (this.opening === p) this.opening = null; }); return (this.opening = p); }
  /** Finds the part of the wheel that listens and a language it understands. The wheel of last time comes first. */
  private async take(devs: readonly HidDevice[]): Promise<void> {
    const old = this.book().last, fits = (l: Language, d: HidDevice): boolean => { try { return l.fits(d); } catch { return false; } }, pairs = this.a.languages.flatMap((l) => devs.filter((d) => fits(l, d)).map((d) => [l, d] as const)).sort((x, y) => Number(idOf(y[1]) === old) - Number(idOf(x[1]) === old));
    let why = pairs.length ? HELD : STRANGE, name = devs[0]!.productName, here = !pairs.length;
    for (const [lang, dev] of pairs) {
      if (this.gone.has(dev)) continue; name = dev.productName; this.set("opening", "", name); const range = this.deg; let say: Speaker | null = null;
      try {
        if (!dev.opened) await this.within(dev.open(), START).catch(() => { throw new Error(HELD); }); say = lang.speak(dev); await this.within(say.start(range), START); if (this.gone.has(dev)) continue;
        const l = (this.link = { dev, say, id: idOf(dev), busy: false, off: false, force: 0, at: 0, base: 0, damp: 0, dampAt: -Infinity, range }), b = this.book(); this.strays = false; if (b.last !== l.id) { b.last = l.id; this.write(); } this.set("ready", "", name); void this.pump(l); return;
      } catch (e) {
        const { message, name: kind } = e as Error; if (message === SILENT && say) this.halt({ say } as Link); await this.close(dev); /* It has changed into another device, and that one needs a press of its own. */ if (kind === "Switched") { this.set("mute", message, name); return; } if (!this.gone.has(dev)) { here = true; why = message || HELD; }
      }
    }
    if (here) this.set("mute", why, name); else this.set("none", GONE, name);
  }
  /** The browser says no. `quiet`: nobody has pressed anything, so it can only be the page around us. */
  private refused(e: unknown, quiet = false): void { const { name, message } = e as Error; if (name === "SecurityError" && (quiet || /polic/i.test(message))) { this.shut = true; this.tell(); } }
  private set(where: WheelState, why: string, name = this.called): void { if (where === this.where && why === this.why && name === this.called) return; this.where = where; this.why = why; this.called = name; this.tell(); }
  private tell(): void { for (const f of [...this.onChange]) try { f(); } catch (e) { console.error("wheel", e); } }

  // --- What stays on this computer ------------------------------------------------------------------------
  private notes: { last: string; wheels: Record<string, Page> } | null = null;
  private book(): { last: string; wheels: Record<string, Page> } {
    if (this.notes) return this.notes; const b: { last: string; wheels: Record<string, Page> } = (this.notes = { last: "", wheels: {} });
    try { const v = JSON.parse(this.a.store?.getItem(KEY) ?? "{}") as { last?: unknown; wheels?: unknown } | null; if (typeof v?.last === "string") b.last = v.last; for (const [k, p] of Object.entries((v?.wheels ?? {}) as Record<string, Page | null>)) if (/^[\da-f]{4}:[\da-f]{4}$/.test(k) && p && typeof p === "object") b.wheels[k] = { tried: p.tried === true, reversed: p.reversed === true }; } catch { /* then it is a new wheel */ } return b;
  }
  private write(): void { try { this.a.store?.setItem(KEY, JSON.stringify(this.book())); } catch { /* it is remembered until the page closes */ } }
  private get page(): Page | undefined { return this.link ? this.book().wheels[this.link.id] : undefined; }
  private note(p: Page): void { if (!this.link) return; this.strays = false; const w = this.book().wheels; w[this.link.id] = { ...w[this.link.id], ...p }; this.write(); this.tell(); }
}
export const ffb = new ForceFeedback();
