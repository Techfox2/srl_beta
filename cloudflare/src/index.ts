/**
 * The game on Cloudflare: the built files come from the edge, and one Durable Object is the game server. It runs the same hub
 * as `server/main.ts`, only the doors differ. One object is one thread, which is plenty for a prototype. See docs/hosting.md.
 */
import { DurableObject } from "cloudflare:workers";
import { Store, type Sql } from "../../server/db.ts";
import { Hub, welcome } from "../../server/hub.ts";

const inside = (sql: SqlStorage): Sql => ({ run: (q, ...v) => { sql.exec(q, ...v).toArray(); }, get: (q, ...v) => sql.exec(q, ...v).toArray()[0] as never, all: (q, ...v) => sql.exec(q, ...v).toArray() as never, close: () => undefined });
/** The game server. It is awake while somebody is connected. Accounts and results stay in its own database. */
export class Game extends DurableObject<Env> {
  private readonly hub: Hub; private beat: ReturnType<typeof setInterval> | null = null;
  constructor(ctx: DurableObjectState, env: Env) { super(ctx, env); this.hub = new Hub(new Store(inside(ctx.storage.sql))); this.hub.cars = Number(env.CARS) || 63; this.hub.people = 200; this.hub.pace = 2; }
  /** Ticks only while there is something to do, so that the object can fall asleep and stops counting towards the bill. */
  private run(): void { this.beat ??= setInterval(() => { this.hub.tick(performance.now()); if (this.beat && !this.hub.clients.size && !this.hub.rooms.size) { clearInterval(this.beat); this.beat = null; } }, 1000 / 90); }
  override fetch(q: Request): Response {
    if (new URL(q.url).pathname === "/api/health") return Response.json({ ok: true, ...this.hub.status() }, { headers: { "Cache-Control": "no-store" } });
    const { 0: theirs, 1: ws } = new WebSocketPair(); ws.binaryType = "arraybuffer"; ws.accept(); this.run();
    const h = this.hub.connect({ send: (m) => { if (ws.readyState === WebSocket.OPEN) ws.send(m); }, close: () => ws.close(1000), ip: q.headers.get("CF-Connecting-IP") ?? "?" });
    ws.addEventListener("message", (e) => h.message(typeof e.data === "string" ? e.data : new Uint8Array(e.data as ArrayBuffer))); ws.addEventListener("close", () => h.close()); ws.addEventListener("error", () => h.close());
    return new Response(null, { status: 101, webSocket: theirs });
  }
}
/** Static files come whole or not at all here, but iPhones only play a film they can ask for in parts. */
async function film(q: Request, env: Env): Promise<Response> {
  const r = await env.ASSETS.fetch(new Request(q.url)), m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.get("Range") ?? ""); if (r.status !== 200) return r; const head = new Headers(r.headers); head.set("Accept-Ranges", "bytes"); if (!m || (!m[1] && !m[2])) return new Response(r.body, { headers: head });
  const b = await r.arrayBuffer(), n = b.byteLength, from = m[1] ? Number(m[1]) : Math.max(0, n - Number(m[2])), to = m[1] && m[2] ? Math.min(n - 1, Number(m[2])) : n - 1; if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${n}` } });
  head.set("Content-Range", `bytes ${from}-${to}/${n}`); head.set("Content-Length", String(to - from + 1)); return new Response(b.slice(from, to + 1), { status: 206, headers: head });
}
export default {
  async fetch(q, env) {
    const u = new URL(q.url), live = u.pathname === "/ws"; if (q.method !== "GET" && q.method !== "HEAD") return new Response(null, { status: 405 });
    if (live && q.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("This address is for the running game.", { status: 426 }); if (live && !welcome(q.headers.get("Origin"), [u.host], env.ORIGINS.split(","))) return new Response("Not from that page.", { status: 403 });
    if (live || u.pathname === "/api/health") return env.GAME.getByName("srl", { locationHint: env.REGION as DurableObjectLocationHint }).fetch(q);
    return u.pathname.endsWith(".mp4") ? film(q, env) : new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
