/** Hands out the built game: squeezed for slow lines, kept forever where the name carries a hash, and in parts, because iPhones ask for films in parts. */
import { createReadStream, existsSync, statSync, type Stats } from "node:fs";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".png": "image/png", ".webp": "image/webp" };
/** Models, pictures and sound are small already. */
const TEXT = new Set([".html", ".js", ".css", ".json", ".webmanifest", ".svg"]);
const br = promisify(brotliCompress), gz = promisify(gzip);

export function files(dist: string): (q: IncomingMessage, r: ServerResponse, path: string) => void {
  const root = resolve(dist), kept = new Map<string, Promise<Buffer>>();
  const look = (f: string): Stats | null => { try { const s = statSync(f); return s.isFile() ? s : null; } catch { return null; } };
  const squeeze = (f: string, tag: string, how: "br" | "gzip"): Promise<Buffer> => {
    const k = `${how} ${tag} ${f}`; let p = kept.get(k); if (p) return p; if (kept.size > 300) kept.clear();
    p = readFile(f).then((b) => (how === "br" ? br(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : gz(b))); kept.set(k, p); p.catch(() => kept.delete(k)); return p;
  };
  return (q, r, path) => {
    let f = normalize(join(root, path)); if (f !== root && !f.startsWith(`${root}/`)) { r.writeHead(404).end(); return; } if (f === root || path.endsWith("/")) f = join(root, "index.html");
    const s = look(f); if (!s) { r.writeHead(404, { "Content-Type": "text/plain" }).end(existsSync(root) ? "Not found" : "Build the game first: npm run build"); return; }
    const ext = extname(f), tag = `"${s.size.toString(36)}-${Math.round(s.mtimeMs).toString(36)}"`, head = q.method === "HEAD";
    r.setHeader("Content-Type", TYPES[ext] ?? "application/octet-stream"); r.setHeader("Cache-Control", path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache"); r.setHeader("ETag", tag);
    if (q.headers["if-none-match"] === tag) { r.writeHead(304).end(); return; }
    if (TEXT.has(ext)) {
      r.setHeader("Vary", "Accept-Encoding"); const want = String(q.headers["accept-encoding"] ?? ""), how = /\bbr\b/.test(want) ? "br" : /\bgzip\b/.test(want) ? "gzip" : null;
      if (how) { squeeze(f, tag, how).then((b) => { r.setHeader("Content-Encoding", how); r.setHeader("Content-Length", b.length); r.end(head ? undefined : b); }, () => r.destroy()); return; }
    } else r.setHeader("Accept-Ranges", "bytes");
    let from = 0, to = s.size - 1; const m = TEXT.has(ext) ? null : /^bytes=(\d*)-(\d*)$/.exec(q.headers.range ?? "");
    if (m && (m[1] || m[2])) {
      if (m[1]) { from = Number(m[1]); if (m[2]) to = Math.min(to, Number(m[2])); } else from = Math.max(0, s.size - Number(m[2]));
      if (from > to) { r.writeHead(416, { "Content-Range": `bytes */${s.size}` }).end(); return; } r.statusCode = 206; r.setHeader("Content-Range", `bytes ${from}-${to}/${s.size}`);
    }
    r.setHeader("Content-Length", to - from + 1); if (head || s.size === 0) { r.end(); return; } createReadStream(f, { start: from, end: to }).on("error", () => r.destroy()).pipe(r);
  };
}
