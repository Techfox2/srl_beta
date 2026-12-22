import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { afterAll, beforeAll, expect, it } from "vitest";
import { serve } from "../server/main.ts";

const dir = mkdtempSync(join(tmpdir(), "srl-")), page = `<!doctype html>${"<p>21 seats</p>".repeat(200)}`, film = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251)); let S: Awaited<ReturnType<typeof serve>>;
beforeAll(async () => { mkdirSync(join(dir, "dist/assets"), { recursive: true }); writeFileSync(join(dir, "secret.txt"), "no"); writeFileSync(join(dir, "dist/index.html"), page); writeFileSync(join(dir, "dist/assets/ad-1.mp4"), film); S = await serve({ port: 0, db: ":memory:", dist: join(dir, "dist"), origins: [], trustProxy: false }); }); afterAll(async () => { await S.stop(); rmSync(dir, { recursive: true }); });
/** Plain requests: fetch would unpack the answer and tidy up the path. */
const get = (path: string, headers: Record<string, string> = {}, method = "GET") => new Promise<{ status: number; h: Record<string, string>; body: Buffer }>((ok, no) => { request({ port: S.port, path, headers, method }, (r) => { const B: Buffer[] = []; r.on("data", (d: Buffer) => B.push(d)); r.on("end", () => ok({ status: r.statusCode!, h: r.headers as Record<string, string>, body: Buffer.concat(B) })); }).on("error", no).end(); });

it("squeezes text for browsers that can unpack it, and only for those", async () => {
  const a = await get("/", { "Accept-Encoding": "gzip, deflate, br" }), b = await get("/index.html", { "Accept-Encoding": "gzip" }), c = await get("/");
  expect(a.h["content-encoding"]).toBe("br"); expect(brotliDecompressSync(a.body).toString()).toBe(page); expect(a.body.length).toBeLessThan(page.length / 4); expect(b.h["content-encoding"]).toBe("gzip"); expect(gunzipSync(b.body).toString()).toBe(page); expect(c.h["content-encoding"]).toBeUndefined(); expect(c.body.toString()).toBe(page); expect(a.h.vary).toBe("Accept-Encoding");
});
it("sends films as films, whole or in the parts an iPhone asks for", async () => {
  const f = "/assets/ad-1.mp4", all = await get(f), part = await get(f, { Range: "bytes=0-1" }), rest = await get(f, { Range: "bytes=990-" }), tail = await get(f, { Range: "bytes=-5" }), past = await get(f, { Range: "bytes=5000-" }), head = await get(f, {}, "HEAD");
  expect(all.status).toBe(200); expect(all.h["content-type"]).toBe("video/mp4"); expect(all.h["accept-ranges"]).toBe("bytes"); expect(all.h["cache-control"]).toContain("immutable"); expect(all.body.equals(film)).toBe(true);
  expect(part.status).toBe(206); expect(part.h["content-range"]).toBe("bytes 0-1/1000"); expect(part.body.equals(film.subarray(0, 2))).toBe(true); expect(rest.body.equals(film.subarray(990))).toBe(true); expect(tail.body.equals(film.subarray(995))).toBe(true); expect(past.status).toBe(416); expect(head.body.length).toBe(0); expect(head.h["content-length"]).toBe("1000");
});
it("answers 304 to a page the browser already has, and never leaves its folder", async () => {
  const a = await get("/"), b = await get("/", { "If-None-Match": a.h.etag! }); expect(b.status).toBe(304); expect(b.body.length).toBe(0);
  for (const p of ["/../secret.txt", "/assets/../../secret.txt", "/%2e%2e/secret.txt", "/nothing.js"]) { const r = await get(p); expect(r.status, p).toBe(404); expect(r.body.toString()).not.toBe("no"); }
});
it("shrugs off addresses that are not text", async () => { for (const p of ["/%ff", "/%", "/%E0%A4%A", "/a%00b"]) expect((await get(p)).status, p).toBeGreaterThanOrEqual(400); expect((await get("/api/health")).status).toBe(200); });
