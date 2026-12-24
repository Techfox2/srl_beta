/** The line to the game server. */
import { PROTOCOL, type ClientMsg, type LobbyState, type Profile, type ServerMsg } from "../sim/net.ts";
import { persist, save } from "./store.ts";

const paint = () => { const d = save.driver; return { a: d.a, b: d.b, c: d.c, pattern: d.pattern, helmet: d.helmet, helmet2: d.helmet2, finish: d.finish, design: d.design, visor: d.visor, bodies: d.bodies }; };
const assists = () => { const s = save.settings; return { abs: s.abs, tc: s.tc, stability: s.stability, auto: s.auto, pit: s.pit }; };
const about = () => ({ name: save.driver.name.trim() || "Guest", num: save.driver.num, paint: paint(), assists: assists() });
/** Where the server is: the page's own host, unless another address was typed in. */
export function address(): string { const a = save.server.trim(); if (!a) return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`; const u = /^wss?:\/\//.test(a) ? a : `${/^(localhost|127\.|192\.168\.|10\.)/.test(a) ? "ws" : "wss"}://${a}`; return u.endsWith("/ws") ? u : `${u.replace(/\/$/, "")}/ws`; }
export class Net {
  you!: Profile; online = 1; queues: Record<string, number> = {}; lobby: LobbyState | null = null; waiting: Extract<ServerMsg, { type: "queue" }> | null = null; /** The server has no room for another race. */ full = false; /** Input groups per message, as the server wants them. */ pace = 1; ping = 0; closed = false; /** Closed on purpose: the account was deleted. */ left = false; private ws!: WebSocket; private subs = new Set<(m: ServerMsg) => void>(); onState: ((b: Uint8Array) => void) | null = null; private timer = 0; private why = ""; private told = 0;
  static open(): Promise<Net> { const n = new Net(); return n.dial().then(() => n); }
  private dial(): Promise<void> {
    return new Promise((ok, no) => {
      let ws: WebSocket; try { ws = this.ws = new WebSocket(address()); } catch { no(new Error("This page may not open a connection.")); return; } ws.binaryType = "arraybuffer"; const late = setTimeout(() => ws.close(), 7000); ws.onopen = () => this.raw({ type: "hello", protocol: PROTOCOL, ...about(), ...(save.token ? { token: save.token } : {}) });
      ws.onmessage = (e) => { if (typeof e.data !== "string") { this.onState?.(new Uint8Array(e.data as ArrayBuffer)); return; } const m = JSON.parse(e.data) as ServerMsg; if (m.type === "hello") { clearTimeout(late); this.lobby = null; this.waiting = null; this.you = m.you; this.online = m.online; this.queues = m.queues; this.pace = m.pace ?? 1; this.keep(m.token); clearInterval(this.timer); this.timer = window.setInterval(() => this.say({ type: "ping", t: performance.now() }), 3000); ok(); } else if (m.type === "profile") { this.you = m.you; this.keep(m.token); } else if (m.type === "lobby") { this.lobby = m.lobby; this.waiting = null; } else if (m.type === "queue") this.waiting = m; else if (m.type === "unqueue" || m.type === "race") this.waiting = null; else if (m.type === "status") { this.online = m.online; this.queues = m.queues; this.full = !!m.full; } else if (m.type === "gone") { this.closed = this.left = true; save.token = ""; save.account = ""; save.ranks = {}; save.card = null; persist(); } else if (m.type === "pong") this.ping = performance.now() - m.t; else if (m.type === "error") { this.why = m.text; this.told = performance.now(); } for (const f of [...this.subs]) f(m); };
      ws.onclose = () => { clearTimeout(late); clearInterval(this.timer); /* Only what the server said just before it hung up is the reason. */ if (performance.now() - this.told > 1500) this.why = ""; if (!this.you) { no(new Error(this.why || "No answer.")); return; } if (!this.closed) void this.redial(); };
    });
  }
  /** The line dropped: the server holds the seat, so try to get it back. */
  private async redial(): Promise<void> { if (/somewhere else|out of date/.test(this.why)) { this.end(); return; } for (let i = 0; i < 8 && !this.closed; i++) { await new Promise((r) => setTimeout(r, 400 + i * 500)); if (this.closed) return; const you = this.you; this.you = undefined as unknown as Profile; try { await this.dial(); return; } catch { this.you = you; } } this.end(); }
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
