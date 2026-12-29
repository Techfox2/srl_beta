/**
 * What players write to the people who make the game. Anybody may put something in, with an account or without. Only the makers
 * may take something out, and who they are the server is told when it starts: names of accounts, so that no key lies around.
 */
import { ABOUT, WORDS, type Word } from "../src/sim/net.ts";
import { house } from "./address.ts";
import type { Store, User } from "./db.ts";
import type { Answer } from "./locker.ts";

/** Longest request. What is in it may be written in letters that take four bytes each. */ export const LETTER_MOST = 8_000;
/** What goes along with a report: the version, the moment in the race, the browser and what it complained about. */ const ALONG = 700;
/** So many at once, and then one more every three minutes. */ const BURST = 5, PAUSE = 180e3;
const say = (status: number, o: object = {}): Answer => ({ status, body: JSON.stringify(o) });
/** One line of plain letters. */
const line = (x: unknown, n: number): string => (typeof x === "string" ? x : "").replace(/\p{C}+/gu, " ").trim().slice(0, n);
export class Mailbox {
  private readonly store: Store; private taps = new Map<string, { n: number; at: number }>(); private readers = new Set<string>();
  constructor(store: Store) { this.store = store; }
  /** Names of the accounts that may read, separated by commas. */
  set makers(names: string) { this.readers = new Set(names.split(",").map((n) => n.trim().toLowerCase()).filter(Boolean)); }
  /** `u` is null for somebody without an account. They are told apart by the address they come from, and that is not kept. */
  put(u: User | null, ip: string, body: string): Answer {
    let m: { text?: unknown; about?: unknown; name?: unknown; on?: unknown }; try { m = JSON.parse(body) as typeof m; } catch { return say(400); } if (!m || typeof m !== "object") return say(400);
    const text = (typeof m.text === "string" ? m.text : "").replace(/\r\n?/g, "\n").replace(/[^\P{C}\n]+/gu, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, WORDS); if (text.length < 2) return say(400);
    const key = u ? `u${u.id}` : house(ip), now = Date.now(), t = this.taps.get(key) ?? { n: 0, at: now }; t.n = Math.max(0, t.n - (now - t.at) / PAUSE); t.at = now; if (t.n > BURST - 1) { this.taps.set(key, t); return say(429); }
    t.n++; this.taps.set(key, t); if (this.taps.size > 5000) for (const [k, v] of this.taps) if (now - v.at > BURST * PAUSE) this.taps.delete(k);
    this.store.tell(u?.id ?? null, u?.name ?? line(m.name, 20), ABOUT.find((a) => a === m.about) ?? ABOUT[0], line(m.on, ALONG), text); return say(200);
  }
  /** The newest hundred, or those before number `before`. */
  take(u: User | null, before: number): Answer { if (!u) return say(401); if (!this.readers.has(u.name.toLowerCase())) return say(403); const rows: Word[] = this.store.told(before > 0 ? Math.floor(before) : Infinity); return say(200, { rows }); }
}
