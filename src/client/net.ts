/** The line to the game server. */
import { PROTOCOL, type ClientMsg, type LobbyState, type Profile, type ServerMsg } from "../sim/net.ts";
import { app } from "./shell.ts";
import { persist, save } from "./store.ts";

const paint = () => { const d = save.driver; return { a: d.a, b: d.b, c: d.c, pattern: d.pattern, helmet: d.helmet, helmet2: d.helmet2, finish: d.finish, design: d.design, visor: d.visor, bodies: d.bodies }; };
const assists = () => { const s = save.settings; return { abs: s.abs, tc: s.tc, stability: s.stability, auto: s.auto, pit: s.pit }; };
const about = () => ({ name: save.driver.name.trim() || "Guest", num: save.driver.num, paint: paint(), assists: assists() });
/** The app comes from the phone and not from a server, so it has to be told where one is. Set when the app is built (`SRL_SERVER`). */
const HOME: string = app ? ((import.meta.env.VITE_SERVER as string | undefined) ?? "") : "";
/** Where the server is: the page's own host, unless another address was typed in. */
export function address(): string { const a = save.server.trim() || HOME; if (!a) return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`; const u = /^wss?:\/\//.test(a) ? a : `${/^(localhost|127\.|192\.168\.|10\.)/.test(a) ? "ws" : "wss"}://${a}`; return u.endsWith("/ws") ? u : `${u.replace(/\/$/, "")}/ws`; }
export class Net {
  you!: Profile; online = 1; queues: Record<string, number> = {}; lobby: LobbyState | null = null; waiting: Extract<ServerMsg, { type: "queue" }> | null = null; /** The server has no room for another race. */ full = false; /** Input groups per message, as the server wants them. */ pace = 1; /** The server can send e-mails. */ mails = false; ping = 0; closed = false; /** Closed on purpose: the account was deleted. */ left = false; private ws!: WebSocket; private subs = new Set<(m: ServerMsg) => void>(); onState: ((b: Uint8Array) => void) | null = null; private timer = 0; private why = ""; private told = 0; /** The private lobby to go back to when the line is up again: its code, first while the server may still have a race for us, then while it looks for the lobby. */ private back = ""; private asked = false;
  static open(): Promise<Net> { const n = new Net(); return n.dial().then(() => n); }
  private dial(again = false): Promise<void> {
    return new Promise((ok, no) => {
      let greeted = false, ws: WebSocket; try { ws = this.ws = new WebSocket(address()); } catch { no(new Error("This page may not open a connection.")); return; } ws.binaryType = "arraybuffer"; const late = setTimeout(() => ws.close(), 7000); ws.onopen = () => this.raw({ type: "hello", protocol: PROTOCOL, ...about(), ...(save.token ? { token: save.token } : {}), ...(again ? { back: true } : {}) });
      ws.onmessage = (e) => { if (typeof e.data !== "string") { this.onState?.(new Uint8Array(e.data as ArrayBuffer)); return; } const m = JSON.parse(e.data) as ServerMsg; if (m.type === "hello") { clearTimeout(late); greeted = true; this.asked = false; this.back = again && this.lobby?.kind === "private" ? this.lobby.code : ""; if (!this.back) this.lobby = null; this.waiting = null; this.you = m.you; this.online = m.online; this.queues = m.queues; this.pace = m.pace ?? 1; this.mails = !!m.mails; this.keep(m.token); clearInterval(this.timer); this.timer = window.setInterval(() => this.say({ type: "ping", t: performance.now() }), 3000); /* Whatever race is still on comes before the answer to this. */ if (this.back) this.say({ type: "ping", t: performance.now() }); ok(); } else if (m.type === "profile") { this.you = m.you; this.keep(m.token); } else if (m.type === "lobby") { this.lobby = m.lobby; this.waiting = null; this.back = ""; } else if (m.type === "queue") this.waiting = { ...m, /* By the clock of this device. The server's may say something else. */ since: Date.now() }; else if (m.type === "unqueue" || m.type === "race") this.waiting = null; else if (m.type === "status") { this.online = m.online; this.queues = m.queues; this.full = !!m.full; } else if (m.type === "gone") { this.closed = this.left = true; save.token = ""; save.account = ""; save.ranks = {}; save.card = null; persist(); } else if (m.type === "pong") { this.ping = performance.now() - m.t; if (this.back && !this.asked) { this.asked = true; this.say({ type: "join", code: this.back }); } } else if (m.type === "error") { if (this.asked && this.back) { this.back = ""; this.lobby = null; m.text = "The line broke, and the lobby closed in the meantime."; } this.why = m.text; this.told = performance.now(); } if (m.type === "race") this.back = ""; for (const f of [...this.subs]) f(m); };
      ws.onclose = () => { clearTimeout(late); clearInterval(this.timer); /* Only what the server said just before it hung up is the reason. */ if (performance.now() - this.told > 1500) this.why = ""; if (!greeted) { no(new Error(this.why || "No answer.")); return; } if (!this.closed) void this.redial(); };
    });
  }
  /** The line dropped: the server holds the seat, so try to get it back. */
  private async redial(): Promise<void> { /* A licence test keeps the place for half a minute. */ for (let i = 0, t = performance.now(); (i < 8 || performance.now() - t < 32000) && !/somewhere else|out of date/.test(this.why); i++) { await new Promise((r) => setTimeout(r, Math.min(3000, 400 + i * 500))); if (this.closed) return; try { await this.dial(true); return; } catch { /* once more */ } } if (!this.closed) this.end(); }
  /** The line looks open, but nothing comes. A phone that goes from one network to the next doesn't always notice. So hang up and dial again. */
  again(): void { const ws = this.ws; if (this.closed || ws.readyState !== WebSocket.OPEN) return; ws.onclose = ws.onmessage = null; clearInterval(this.timer); this.why = ""; ws.close(); void this.redial(); }
  private end(): void { this.closed = true; this.lobby = null; for (const f of [...this.subs]) f({ type: "error", text: this.reason }); }
  get reason(): string { return this.why || "The connection to the server is gone."; }
  private keep(token?: string): void { if (token) save.token = token; save.account = this.you.guest ? "" : this.you.name; if (!this.you.guest) save.card = this.you.licence; if (!this.you.guest) save.ranks = Object.fromEntries(Object.entries(this.you.ratings).map(([c, r]) => [c, { tier: r.tier, rating: r.rating, races: r.races, placed: r.placed }])); persist(); }
  private raw(m: ClientMsg): void { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  say(m: ClientMsg): void { this.raw(m); }
  bytes(b: Uint8Array<ArrayBuffer>): void { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(b); }
  look(): void { this.say({ type: "look", ...about() }); }
  on(f: (m: ServerMsg) => void): () => void { this.subs.add(f); return () => this.subs.delete(f); }
  close(): void { this.closed = true; this.ws.close(); }
}
