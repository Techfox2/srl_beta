/** What players tell the makers of the game, and what the makers read. It takes a way of its own: the game's connection would throw another device of the same player out of a race. */
import type { Word } from "../sim/net.ts";
import { signedIn } from "./cloud.ts";
import { installed, phone, tablet } from "./device.ts";
import { lean } from "./path.ts";
import { address } from "./net.ts";
import { app } from "./shell.ts";
import { save } from "./store.ts";

/** The version that is one single file has no server. */
export const reachable = import.meta.env.MODE !== "single";
/** What this is played on, in words. Nothing in it says whose it is. */
export const machine = (): string => `${phone ? "Phone" : tablet ? "Tablet" : "Computer"}, ${app ? "app" : installed() ? "from the home screen" : "browser"}, ${lean ? "phone" : "PC"} graphics, ${save.settings.quality}`;
async function call(init: RequestInit, more = ""): Promise<{ status: number; rows?: Word[] }> {
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), 15e3), who: Record<string, string> = signedIn() ? { Authorization: `Bearer ${save.token}` } : {};
  try { const r = await fetch(address().replace(/^ws/, "http").replace(/\/ws$/, `/api/feedback${more}`), { ...init, cache: "no-store", signal: stop.signal, headers: { ...who, ...(init.body ? { "Content-Type": "application/json" } : {}) } }), j = (await r.json().catch(() => ({}))) as { rows?: unknown }; return { status: r.status, ...(Array.isArray(j.rows) ? { rows: j.rows as Word[] } : {}) }; } catch { return { status: 0 }; } finally { clearTimeout(late); }
}
/** Sends it. `full`: that was a lot at once. `away`: nobody answered, so it has not arrived. */
export async function tell(about: Word["about"], text: string, on = machine()): Promise<"sent" | "full" | "away"> { const r = await call({ method: "POST", body: JSON.stringify({ about, text, name: save.driver.name.trim(), on }) }); return r.status === 200 ? "sent" : r.status === 429 ? "full" : "away"; }
/** The newest hundred, or those before number `before`. Null for everybody but the makers. */
export const told = async (before = 0): Promise<Word[] | null> => (signedIn() ? ((await call({ method: "GET" }, before ? `?before=${before}` : "")).rows ?? null) : null);
