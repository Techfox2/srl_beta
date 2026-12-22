/** The game server: static files, health check and the live connection. `npm start` builds and runs everything on one port. */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { Store } from "./db.ts";
import { Hub } from "./hub.ts";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webp": "image/webp" };
export interface Options { port: number; db: string; dist: string; /** Browser origins allowed to connect, or empty for same-origin only. */ origins: string[]; trustProxy: boolean; patience?: number }
export function serve(o: Options): Promise<{ hub: Hub; server: Server; port: number; stop: () => Promise<void> }> {
  const store = new Store(o.db), hub = new Hub(store), root = resolve(o.dist); if (o.patience !== undefined) hub.patience = o.patience;
  const server = createServer((q, r) => {
    const path = decodeURIComponent((q.url ?? "/").split("?")[0]!.replace(/%(?![0-9a-f]{2})/gi, "%25")); r.setHeader("X-Content-Type-Options", "nosniff"); r.setHeader("Referrer-Policy", "no-referrer"); if (path === "/api/health") { r.setHeader("Content-Type", "application/json"); r.end(JSON.stringify({ ok: true, ...hub.status() })); return; } if (q.method !== "GET" && q.method !== "HEAD") { r.writeHead(405).end(); return; }
    let f = normalize(join(root, path)); if (f !== root && !f.startsWith(root + "/")) { r.writeHead(404).end(); return; } if (f === root || path.endsWith("/")) f = join(root, "index.html"); if (!existsSync(f) || !statSync(f).isFile()) { r.writeHead(404, { "Content-Type": "text/plain" }).end(existsSync(root) ? "Not found" : "Build the game first: npm run build"); return; } r.setHeader("Content-Type", TYPES[extname(f)] ?? "application/octet-stream"); r.setHeader("Cache-Control", path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache"); if (q.method === "HEAD") { r.end(); return; } createReadStream(f).on("error", () => r.destroy()).pipe(r);
  });
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 64 * 1024, perMessageDeflate: false, verifyClient: ({ origin, req }: { origin?: string; req: import("node:http").IncomingMessage }) => { if (!origin) return true; try { const h = new URL(origin).host; return h === req.headers.host || (o.trustProxy && h === req.headers["x-forwarded-host"]) || o.origins.includes(origin) || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h); } catch { return false; } } });
  wss.on("connection", (ws, req) => { const fwd = o.trustProxy ? String(req.headers["x-forwarded-for"] ?? "").split(",")[0]!.trim() : "", h = hub.connect({ send: (m) => { if (ws.readyState === ws.OPEN && (ws.bufferedAmount < 1.5e6 || typeof m === "string")) ws.send(m); }, close: () => ws.close(), ip: fwd || req.socket.remoteAddress || "?" }); let alive = true; ws.on("pong", () => { alive = true; }); const beat = setInterval(() => { if (!alive) { ws.terminate(); return; } alive = false; ws.ping(); }, 15000); ws.on("message", (d, bin) => { const b = d as Buffer; h.message(bin ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : b.toString("utf8")); }); ws.on("close", () => { clearInterval(beat); h.close(); }); ws.on("error", () => ws.terminate()); });
  const loop = setInterval(() => hub.tick(performance.now()), 1000 / 90);
  return new Promise((ok, no) => { server.once("error", no); server.listen(o.port, () => { const a = server.address(); ok({ hub, server, port: typeof a === "object" && a ? a.port : o.port, stop: async () => { clearInterval(loop); for (const w of wss.clients) w.terminate(); wss.close(); await new Promise((r) => server.close(r)); store.close(); } }); }); });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const E = process.env, s = await serve({ port: Number(E.PORT ?? 8787), db: E.SRL_DB ?? "data/srl.sqlite", dist: E.SRL_DIST ?? "dist", origins: (E.SRL_ORIGINS ?? "").split(",").filter(Boolean), trustProxy: E.SRL_TRUST_PROXY === "1", ...(E.SRL_PATIENCE ? { patience: Number(E.SRL_PATIENCE) } : {}) }); console.log(`SRL server on http://localhost:${s.port}`); for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => void s.stop().then(() => process.exit(0)));
}
