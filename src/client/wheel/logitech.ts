/** The old Logitech language: Driving Force Pro and GT, G25, G27, G29, the PlayStation G923 and a few older ones. Every command has seven bytes. The first one names the places (upper half, one bit for each of the four forces a wheel can mix) and what to do with them (lower half). The numbers come from the Linux driver (hid-lg4ff.c), those of the damper from the one in SDL. */
import { clamp } from "../../sim/math.ts";
import type { HidCollection, HidDevice, Language, Speaker } from "./hid.ts";

export const LOGITECH = 0x046d;
export const LOST = "The wheel is gone. Plug it in again, then press the button once more.";
export const DEAF = "The wheel does not answer. Pull its plug, put it back in, then press the button once more.";
/** A number that isn't one must never become a force. */
export const safe = (f: number): number => (Number.isFinite(f) ? clamp(f, -1, 1) : 0);
/** Something an interface can be told: the number of the report, how many bytes it takes, and what the part of the device it belongs to is for. */
export interface Outlet { id: number; size: number; page: number; usage: number }
/** Browsers may name a report in a collection, in the one around it, or in both. */
const bits = (c: HidCollection, id: number): number => Math.max((c.outputReports ?? []).filter((r) => (r.reportId ?? 0) === id).flatMap((r) => r.items ?? []).reduce((n, i) => n + (i.reportSize ?? 0) * (i.reportCount ?? 0), 0), (c.children ?? []).reduce((n, k) => n + bits(k, id), 0));
const ids = (c: HidCollection): number[] => [...(c.outputReports ?? []).map((r) => r.reportId ?? 0), ...(c.children ?? []).flatMap(ids)];
export const outlets = (d: HidDevice): Outlet[] => d.collections.flatMap((c) => [...new Set(ids(c))].map((id) => ({ id, size: Math.ceil(bits(c, id) / 8), page: c.usagePage ?? 0, usage: c.usage ?? 0 })));
/** Sends one report. A wheel that has crashed leaves the browser waiting for ever, so somebody has to give up. */
export const post = (d: HidDevice, id: number, data: Uint8Array, ms = 1000): Promise<void> => new Promise((ok, no) => {
  const t = setTimeout(() => no(new Error(DEAF)), ms);
  d.sendReport(id, data).then(() => { clearTimeout(t); ok(); }, () => { clearTimeout(t); no(new Error(LOST)); });
});

/** The simple mode most of these wheels start in, and the number of the real Driving Force: only 200 degrees, no range. */
const SIMPLE = 0xc294, PRO = 0xc298;
/** Two wheels in the mode for a console, where they don't know our commands. The G29 has a switch for it. The PlayStation G923 takes one command, through a report of its own (0x30), that brings it over to the computer. That one is from the driver new-lg4ff, not from Linux itself. */
const PS4 = 0xc260, CONSOLE = 0xc267, OVER = [0xf8, 0x09, 0x07, 0x01, 0x01];
/** These take their range as a number: G25, Driving Force GT, G27, G29. The PlayStation G923 (c266) is not in the Linux driver; that it speaks like a G29 is hearsay until somebody tries it. */
const RANGED = new Set([0xc299, 0xc29a, 0xc29b, 0xc24f, 0xc266]);
/** These know the forces and nothing else: WingMan Formula Force GP, the simple mode, both MOMO wheels. */
const PLAIN = new Set([0xc293, SIMPLE, 0xc295, 0xca03]);
/** Back to the simple mode when the plug is pulled, as other games expect it. */
const FORGET = [0xf8, 0x0a];
/** How to get each wheel out of the simple mode. All of them have the same number there, and browsers don't show the version Linux tells them apart by. So only a wheel that says its own name is switched. */
const FULL: [RegExp, number[][]][] = [[/\bG29\b/i, [FORGET, [0xf8, 0x09, 0x05, 0x01, 0x01]]], [/\bG27\b/i, [FORGET, [0xf8, 0x09, 0x04, 0x01]]], [/Driving Force GT\b/i, [FORGET, [0xf8, 0x09, 0x03, 0x01]]], [/\bG25\b/i, [[0xf8, 0x10]]], [/Driving Force Pro\b/i, [[0xf8, 0x01]]]];
/** Wheels that were told to switch. One that is still here afterwards doesn't want to, and is taken as it is. */
const told = new WeakSet<HidDevice>();
/** The report the commands go through: in the part of the wheel that also steers, never in the maker's own part. */
const gate = (d: HidDevice): Outlet | undefined => outlets(d).find((o) => o.page > 0 && o.page < 0xff00 && o.size >= 7);
const hatch = (d: HidDevice): Outlet | undefined => outlets(d).find((o) => o.id === 0x30 && o.size >= 7);
const switched = (): Error => Object.assign(new Error("The wheel has switched to its full mode and may turn by itself for a moment. Wait until it is still, then press the button once more."), { name: "Switched" });
/** After this many milliseconds the same force is sent again, in case the wheel lost its power for a moment. */
const AGAIN = 1000;

function speak(d: HidDevice): Speaker {
  const model = d.productId, whole = model === PRO || RANGED.has(model), door = model === PS4 || model === CONSOLE ? undefined : gate(d); let last = -1, at = 0, held = 0;
  const tell = (o: Outlet | undefined, b: number[]): Promise<void> => { if (!o) return Promise.reject(new Error(DEAF)); const data = new Uint8Array(o.size); data.set(b); return post(d, o.id, data); }, say = (...b: number[]): Promise<void> => tell(door, b);
  const quiet = async (): Promise<void> => {
    // Both go out before anybody waits: a page that is being closed gets no second turn. x3 ends the force in that place for good; a force of zero would go on running.
    const all = await Promise.allSettled([say(0x13), ...(held ? [say(0x43)] : [])]), bad = all.find((r) => r.status === "rejected"); if (bad) throw bad.reason;
  };
  const w: Speaker = {
    async start(range) {
      if (model === PS4) throw new Error("This wheel is set to PS4. Move the small switch on it to PS3, then press the button once more.");
      if (model === CONSOLE) {
        const out = told.has(d) ? undefined : hatch(d); if (!out) throw new Error("This wheel is in the mode for its console. Open the program that came with it once, so that it changes over to the computer, then press the button once more.");
        told.add(d); await tell(out, OVER).catch(() => undefined); throw switched();
      }
      const way = model === SIMPLE && !told.has(d) ? FULL.find(([name]) => name.test(d.productName)) : undefined;
      if (way) {
        told.add(d); const cmds = way[1]; for (const c of cmds.slice(0, -1)) await say(...c);
        // The wheel pulls its own plug here, so an answer may never come.
        await say(...cmds.at(-1)!).catch(() => undefined);
        throw switched();
      }
      last = -1; held = 0;
      // Whatever another game or a crashed page left running in the four places.
      for (const end of whole ? [0x13, 0x23, 0x43, 0x83] : [0x13]) await say(end);
      // The Formula Force EX hides behind the number of the simple mode and has its own centring: this gives it no strength.
      if (model === SIMPLE) await say(0xfe, 0x03);
      // The wheel's own centring off.
      await say(0xf5);
      await w.range?.(range);
    },
    async push(force) {
      // First place, load and start (0x11), a steady force (0x08) and how strong. 0x80 is none: below it the rim turns clockwise, above it the other way. The 0x80 behind it is a second level nobody uses.
      const level = Math.round(0x80 - safe(force) * 0x7f), now = performance.now(); if (level === last && now - at < AGAIN) return;
      last = -1; await (level === 0x80 ? say(0x13) : say(0x11, 0x08, level, 0x80)); last = level; at = now;
    },
    async stop() { last = -1; try { await quiet(); } catch { await quiet(); } held = 0; },
  };
  // f8 begins the commands that came with later wheels, 81 is the range in degrees, low byte first.
  if (RANGED.has(model)) w.range = (deg) => { const r = Math.round(clamp(deg, 40, 900)); return say(0xf8, 0x81, r & 255, r >> 8); };
  // This one only has two gears, 200 and 900 degrees. In between it can push back at an edge, but its axis goes on counting to 900 and full lock would be out of reach. So the edge (a spring in the fourth place) stays off.
  if (model === PRO) w.range = async (deg) => { await say(0xf8, deg > 200 ? 0x03 : 0x02); await say(0x81, 0x0b); };
  // The third place holds a damper beside our force: how much for each way (0 to 15, the 0 behind it means "against the hand"), and the most it may ever do. Both follow k, so a light one can't grab.
  if (whole) w.damp = async (k) => { const n = Math.round(15 * Math.max(0, safe(k))); if (n === held) return; held = -1; await (n ? say(0x41, 0x0c, n, 0, n, 0, Math.round((255 * n) / 15)) : say(0x43)); held = n; };
  return w;
}
export const classic: Language = { name: "Logitech", fits: (d) => d.vendorId === LOGITECH && (d.productId === CONSOLE ? !!(hatch(d) ?? gate(d)) : (RANGED.has(d.productId) || PLAIN.has(d.productId) || d.productId === PRO || d.productId === PS4) && !!gate(d)), speak };
