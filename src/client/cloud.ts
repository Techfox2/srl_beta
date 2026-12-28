/**
 * The career, online. Whoever has an account has it on every device: driver, career, settings and tracks travel as one packed save
 * (pack.ts), and the server keeps the last version under a number. A device sends its own only as the successor of the version
 * it knows. If somebody else was faster, both are joined, and that happens in the main menu, where nothing is running.
 */
import { hashString } from "../sim/math.ts";
import { touchy } from "./device.ts";
import { address } from "./net.ts";
import { pack, unpack } from "./pack.ts";
import { type Belongings, furnished, portable, strangers, together, type Two } from "./slots.ts";
import { defaults, elsewhere, type Kept, persist, type Save, save, type Settings, whole, wrote } from "./store.ts";

/** off: no account. saving: there is something new. away: no answer, it stays here for now. behind: another device was here first. big: more than the server takes. */
export type State = "off" | "saved" | "saving" | "away" | "behind" | "big";
/** What a visit to the server brought: a career from another device, other settings, whether it had gone on in two places, and `two` if somebody has to say which of two careers it is. */
export interface Visit { took: boolean; settings: boolean; twice: number; out: boolean; two?: Two }
const watchers = new Set<() => void>();
export const cloud: { state: State; /** When the last version went up or was seen. */ at: number; /** The main menu is open: the career may change under it. */ home: boolean; checked: number; watch(f: () => void): () => void } = { state: "off", at: 0, home: false, checked: 0, watch: (f) => { watchers.add(f); return () => watchers.delete(f); } };
const now = (s: State): void => { if (s === "saved") cloud.at = Date.now(); cloud.state = s; for (const f of [...watchers]) f(); };
export const signedIn = (): boolean => import.meta.env.MODE !== "single" && save.account !== "" && save.token !== "";
/** In a few words, for the corner of the menu. */
export const cloudLine = (): string => (!signedIn() ? "Guest, saved on this device" : { off: "Signed in", saved: "Saved online", saving: "Saving online", away: "No connection, saved here for now", behind: "Something newer is online", big: "Too much to save online" }[cloud.state]);

/** A fingerprint of everything that has to be online. When somebody was last here, and how often, is nothing to send. */
export function keyOf(s: Belongings): string {
  const p = (x: Pick<Belongings, "driver" | "career" | "stats">) => [x.driver, x.career, { ...x.stats, lastSeen: 0, sessions: 0 }]; return print([p(s), s.parked.map(p), s.tracks]);
}
/** The same for the settings that go with the player. */
export const setOf = (s: Settings): string => print(portable(s));
const print = (x: unknown): string => { const t = JSON.stringify(x); return `${t.length}.${hashString(t).toString(36)}`; };
/** The settings of the account come to this device. If nothing was changed here since both were last the same, they count, and if something was, this device's do. Without a common past nothing that somebody has chosen gets lost, and where both have chosen, the account has the last word. */
function tune(theirs: Settings, set: string | undefined): void {
  if (set && set !== setOf(save.settings)) return; const D = defaults(); for (const [k, v] of Object.entries(portable(theirs))) if (set || JSON.stringify(v) !== JSON.stringify(D[k as keyof Settings])) Object.assign(save.settings, { [k]: v });
}
/** What this device knows of the account that is signed in. */
const known = (): Kept => (save.cloud?.who === save.account ? save.cloud : { who: save.account, rev: 0, key: "" });
interface Reply { status: number; rev: number; data?: string }
async function call(method: "GET" | "PUT", have: number, body?: string, last = false): Promise<Reply> {
  const u = address().replace(/^ws/, "http").replace(/\/ws$/, "/api/save"), stop = new AbortController(), late = setTimeout(() => stop.abort(), 15e3);
  try { const r = await fetch(method === "GET" ? `${u}?have=${have}` : u, { method, cache: "no-store", signal: stop.signal, headers: { Authorization: `Bearer ${save.token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body } : {}), ...(last ? { keepalive: true } : {}) }), j = (await r.json().catch(() => ({}))) as Partial<Reply>; return { status: r.status, rev: Number(j.rev) || 0, ...(typeof j.data === "string" ? { data: j.data } : {}) }; } catch { return { status: 0, rev: 0 }; } finally { clearTimeout(late); }
}
/** The sign-in is not known any more. The career stays where it is. */
function forgotten(): void { save.account = ""; save.token = ""; save.card = null; save.ranks = {}; persist(); now("off"); }

let timer = 0, busy: Promise<unknown> | null = null, wait = 20e3;
const later = (ms: number): void => { clearTimeout(timer); timer = globalThis.setTimeout(() => { timer = 0; void push(); }, ms) as unknown as number; };
/** One thing at a time. */
function turn<T>(f: () => Promise<T>): Promise<T> { const p = (busy ?? Promise.resolve()).then(f, f), q = p.finally(() => { if (busy === q) busy = null; }); q.catch(() => undefined); busy = q; return p; }
/** Sends what is new. True when everything is online. */
export const push = (last = false): Promise<boolean> => turn(() => send(last));
async function send(last = false): Promise<boolean> {
  clearTimeout(timer); timer = 0; if (!signedIn() || elsewhere()) return false; if (cloud.state === "behind") return false; const k = known(), key = keyOf(save), set = setOf(save.settings); if (k.rev && k.key === key && k.set === set) { now("saved"); return true; } if (!k.rev && !furnished(save)) { now("saved"); return true; }
  now("saving"); const body = JSON.stringify({ base: k.rev, data: await pack(save, touchy) }), r = await call("PUT", 0, body, last && body.length < 60e3); if (!signedIn() || save.account !== k.who) return false;
  if (r.status === 200) { save.cloud = { who: k.who, rev: r.rev, key, set }; wait = 20e3; now("saved"); persist(); return true; } if (r.status === 401) { forgotten(); return false; } if (r.status === 409) { now("behind"); return false; } if (r.status === 413) { now("big"); return false; }
  /* No line, or the server has too much to do. */ now("away"); wait = Math.min(300e3, wait * 2); later(wait); return false;
}
/** Asks what is online and brings both sides together. The career here changes only while the main menu is open. Where two careers know nothing of each other, nothing happens until the player has said which one to `keep`. */
export const visit = (keep?: "here" | "there"): Promise<Visit> => turn(async () => {
  const none: Visit = { took: false, settings: false, twice: 0, out: false }; if (!signedIn()) { now("off"); return none; } if (elsewhere()) return none; const k = known(), r = await call("GET", k.rev); if (!signedIn() || save.account !== k.who) return none;
  if (r.status === 401) { forgotten(); return { ...none, out: true }; } if (r.status !== 200) { now("away"); later(60e3); return none; } cloud.checked = Date.now();
  if (r.rev === k.rev || !r.rev) { if (!r.rev) save.cloud = null; if (cloud.state === "behind") cloud.state = "off"; await send(); return none; }
  if (!cloud.home || !r.data) { now("behind"); return none; } const { save: theirs } = await unpack(r.data, save, touchy).catch(() => ({ save: null })); if (!theirs) { now("behind"); return none; } if (!cloud.home || !signedIn()) return none;
  const came = whole(theirs, { ...save, heard: [] }), mine = furnished(save), clean = k.rev ? r.rev > k.rev && k.key === keyOf(save) : !mine, bare = !k.rev && !mine, two = clean || keep ? null : strangers(save, came); if (two) { now("behind"); return { ...none, two }; } const was = keyOf(save), tuned = JSON.stringify(save.settings); let twice = 0;
  if (clean) take(came); else { const t = together(save, came, keep); twice = t.twice; take({ ...t, heard: save.heard }); } if (bare) Object.assign(save.settings, came.settings); else tune(came.settings, k.set);
  save.cloud = { who: k.who, rev: r.rev, key: clean ? keyOf(save) : "", set: setOf(came.settings) }; cloud.state = "off"; persist(true); await send(); return { took: keyOf(save) !== was, settings: JSON.stringify(save.settings) !== tuned, twice, out: false };
});
const take = ({ driver, career, stats, parked, tracks, heard }: Belongings & Pick<Save, "heard">): void => { Object.assign(save, { driver, career, stats, parked, tracks, heard }); };

wrote.then = () => { if (signedIn() && !timer && cloud.state !== "behind" && cloud.state !== "big") later(wait); };
if (typeof window !== "undefined") {
  window.addEventListener("online", () => { if (cloud.state === "away") later(500); });
  /* On a phone this is the last thing a page hears for certain. */ document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && signedIn()) { persist(true); void push(true); } });
}
