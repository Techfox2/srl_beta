/**
 * What an account keeps online besides its rank: one packed save, exactly as the game wrote it. The server never looks inside.
 * Nothing in there counts for a rank, a level or the licence, so nobody gains anything by writing their own.
 */
import type { Store, User } from "./db.ts";

/** Longest save. The largest there can be with six careers and dozens of tracks is far below it. */ export const SAVE_MOST = 900_000;
export interface Answer { status: number; body: string }
const say = (status: number, o: object = {}): Answer => ({ status, body: JSON.stringify(o) });
export class Locker {
  private readonly store: Store; private taps = new Map<number, { n: number; at: number }>();
  constructor(store: Store) { this.store = store; }
  /** Whose locker it is, from the line `Authorization: Bearer ...`. Asked before anything else of the request is read. */
  who(line: string | null | undefined): User | null { const t = /^Bearer ([\w-]{20,80})$/.exec(line ?? "")?.[1]; return t ? this.store.byToken(t) : null; }
  /** The save, or only its number if the device has that one already. Number 0 means that there is none yet. */
  take(u: User, have: number): Answer { const s = this.store.kept(u.id); return say(200, !s ? { rev: 0 } : s.rev === have ? { rev: s.rev, at: s.at } : s); }
  /** Puts a new one in. It has to follow on the one that is there, otherwise another device was here first and the game has to join the two. */
  put(u: User, body: string): Answer {
    const now = Date.now(), t = this.taps.get(u.id) ?? { n: 0, at: now }; t.n = Math.max(0, t.n - (now - t.at) / 5000) + 1; t.at = now; this.taps.set(u.id, t); if (this.taps.size > 5000) for (const [k, v] of this.taps) if (now - v.at > 60e3) this.taps.delete(k); if (t.n > 12) { t.n = 12; return say(429); }
    if (body.length > SAVE_MOST + 100) return say(413); let m: { base?: unknown; data?: unknown }; try { m = JSON.parse(body) as typeof m; } catch { return say(400); }
    if (!m || typeof m !== "object" || !Number.isInteger(m.base) || typeof m.data !== "string" || !/^SRLSAVE1\.[\w-]{20,}$/.test(m.data)) return say(400); if (m.data.length > SAVE_MOST) return say(413);
    const rev = this.store.keep(u.id, m.base as number, m.data); return rev ? say(200, { rev }) : say(409, { rev: this.store.kept(u.id)?.rev ?? 0 });
  }
  /** What a browser on another page of ours has to be told. */
  static headers(origin: string | null | undefined): Record<string, string> { return { "Content-Type": "application/json", "Cache-Control": "no-store", ...(origin ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "GET, PUT, POST", "Access-Control-Max-Age": "86400", Vary: "Origin" } : {}) }; }
}
