/** The game server as a library: static files, health check and the live connection on one port. `start.ts` is the command line for it. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { WebSocketServer } from "ws";
import { Store } from "./db.ts";
import { files } from "./files.ts";
import { Hub, welcome } from "./hub.ts";
import { Locker, SAVE_MOST } from "./locker.ts";
import { LETTER_MOST } from "./mailbox.ts";
import { openFile } from "./sqlite.ts";

export interface Options { port: number; /** Address to listen on: 127.0.0.1 behind a proxy. Left out, everybody who can reach the machine gets in. */ host?: string; db: string; dist: string; /** Browser origins allowed to connect, or empty for same-origin only. */ origins: string[]; trustProxy: boolean; patience?: number; /** Most cars driving at once, and most people connected. */ cars?: number; people?: number; /** Names of the accounts that read what players write to the makers of the game, separated by commas. */ makers?: string; /** Build the public circuits ahead of time. */ warm?: boolean }
/** Behind a proxy the last address in the list is the one the proxy saw itself. Everything before it, the visitor could have made up. */
const visitor = (q: IncomingMessage, trust: boolean): string => (trust ? String(q.headers["x-forwarded-for"] ?? "").split(",").at(-1)!.trim() : "") || q.socket.remoteAddress || "?";
export function serve(o: Options): Promise<{ hub: Hub; server: Server; port: number; stop: () => Promise<void> }> {
  const store = new Store(openFile(o.db)), hub = new Hub(store), page = files(o.dist); hub.patience = o.patience ?? hub.patience; hub.cars = o.cars ?? hub.cars; hub.people = o.people ?? hub.people; hub.mailbox.makers = o.makers ?? "";
  const ours = (origin: string | undefined, q: IncomingMessage): boolean => welcome(origin, [q.headers.host, ...(o.trustProxy ? [q.headers["x-forwarded-host"]] : [])], o.origins);
  /** A request that goes wrong ends here. Outside of it, it would end the server and every race on it. */
  const safely = (r: ServerResponse, f: () => void): void => { try { f(); } catch (e) { console.error("request failed", e); if (r.headersSent) r.destroy(); else r.writeHead(500, { "Content-Type": "application/json" }).end("{}"); } };
  const locker = (q: IncomingMessage, r: ServerResponse): void => {
    const from = q.headers.origin, end = (a: { status: number; body: string }): void => { r.writeHead(a.status, Locker.headers(from)).end(a.body); }; if (!ours(from, q)) { r.writeHead(403).end(); return; } if (q.method === "OPTIONS") { end({ status: 204, body: "" }); return; }
    const u = hub.locker.who(q.headers.authorization); if (!u) { end({ status: 401, body: "{}" }); q.resume(); return; } if (q.method === "GET") { end(hub.locker.take(u, Number(new URL(q.url!, "http://x").searchParams.get("have")))); return; } if (q.method !== "PUT") { end({ status: 405, body: "{}" }); return; }
    const parts: Buffer[] = []; let n = 0; q.on("data", (b: Buffer) => { n += b.length; if (n <= SAVE_MOST + 200) parts.push(b); else parts.length = 0; }); q.on("end", () => safely(r, () => { /* An upload takes its time, and the account may have been deleted in the meantime. */ const now = hub.locker.who(q.headers.authorization); end(!now ? { status: 401, body: "{}" } : n > SAVE_MOST + 200 ? { status: 413, body: "{}" } : hub.locker.put(now, Buffer.concat(parts).toString("utf8"))); })); q.on("error", () => r.destroy());
  };
  /** Words for the makers of the game. Whoever has an account may sign with it, and nobody needs one. */
  const mailbox = (q: IncomingMessage, r: ServerResponse): void => {
    const from = q.headers.origin, end = (a: { status: number; body: string }): void => { r.writeHead(a.status, Locker.headers(from)).end(a.body); }; if (!ours(from, q)) { r.writeHead(403).end(); return; } if (q.method === "OPTIONS") { end({ status: 204, body: "" }); return; }
    const u = hub.locker.who(q.headers.authorization); if (q.method === "GET") { end(hub.mailbox.take(u, Number(new URL(q.url!, "http://x").searchParams.get("before")))); return; } if (q.method !== "POST") { end({ status: 405, body: "{}" }); return; }
    const parts: Buffer[] = []; let n = 0; q.on("data", (b: Buffer) => { n += b.length; if (n <= LETTER_MOST) parts.push(b); else parts.length = 0; }); q.on("end", () => safely(r, () => { end(n > LETTER_MOST ? { status: 413, body: "{}" } : hub.mailbox.put(hub.locker.who(q.headers.authorization), visitor(q, o.trustProxy), Buffer.concat(parts).toString("utf8"))); })); q.on("error", () => r.destroy());
  };
  const server = createServer((q, r) => {
    let path: string; try { path = decodeURIComponent((q.url ?? "/").split("?")[0]!); } catch { r.writeHead(400).end(); return; } r.setHeader("X-Content-Type-Options", "nosniff"); r.setHeader("Referrer-Policy", "no-referrer"); if (path === "/api/health") { r.setHeader("Content-Type", "application/json"); r.setHeader("Cache-Control", "no-store"); r.end(JSON.stringify({ ok: true, ...hub.status() })); return; } if (path === "/api/save") { safely(r, () => locker(q, r)); return; } if (path === "/api/feedback") { safely(r, () => mailbox(q, r)); return; } if (q.method !== "GET" && q.method !== "HEAD") { r.writeHead(405).end(); return; }
    page(q, r, path);
  });
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 64 * 1024, perMessageDeflate: false, verifyClient: ({ origin, req }: { origin?: string; req: IncomingMessage }) => ours(origin, req) });
  wss.on("connection", (ws, req) => { const h = hub.connect({ send: (m) => { if (ws.readyState === ws.OPEN && (ws.bufferedAmount < 1.5e6 || typeof m === "string")) ws.send(m); }, close: () => ws.close(), ip: visitor(req, o.trustProxy) }); let alive = true; ws.on("pong", () => { alive = true; }); const beat = setInterval(() => { if (!alive) { ws.terminate(); return; } alive = false; ws.ping(); }, 15000); ws.on("message", (d, bin) => { const b = d as Buffer; h.message(bin ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : b.toString("utf8")); }); ws.on("close", () => { clearInterval(beat); h.close(); }); ws.on("error", () => ws.terminate()); });
  // The step waits until everything that already arrived has been read, so that nobody's steering comes a step late because the timer was first.
  let on = true; const beat = () => { if (on) hub.tick(performance.now()); }, loop = setInterval(() => setImmediate(beat), 1000 / 90), warm = o.warm ? setInterval(() => { if (!hub.warm()) clearInterval(warm); }, 250) : undefined;
  const stop = async () => { hub.farewell(); for (const w of wss.clients) w.close(1012); for (let i = 0; i < 10 && wss.clients.size; i++) await new Promise((r) => setTimeout(r, 30)); on = false; clearInterval(loop); clearInterval(warm); for (const w of wss.clients) w.terminate(); wss.close(); const shut = new Promise((r) => server.close(r)); server.closeAllConnections(); await shut; store.close(); };
  // The sockets pass on what goes wrong with the port, and an error nobody listens to ends the process before `start.ts` can say what it was.
  wss.on("error", () => undefined);
  return new Promise((ok, no) => { const failed = (e: Error): void => { on = false; clearInterval(loop); clearInterval(warm); store.close(); no(e); }; server.once("error", failed); server.listen(o.port, o.host, () => { server.off("error", failed); server.on("error", (e) => console.error("server", e)); const a = server.address(); ok({ hub, server, port: typeof a === "object" && a ? a.port : o.port, stop }); }); });
}
