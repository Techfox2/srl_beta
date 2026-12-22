/** Lets the game start without a connection. Built files carry a hash in their name, so a copy is always right; the page itself is asked for first. */
const STORE = "srl-files", HOLD = "srl-page";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const q = e.request, u = new URL(q.url); if (q.method !== "GET" || u.origin !== location.origin || u.pathname.includes("/api/") || u.pathname.endsWith("/ws")) return;
  if (q.mode === "navigate") { e.respondWith((async () => { const c = await caches.open(HOLD); try { const r = await fetch(q); if (r.ok) await c.put("page", r.clone()); return r; } catch (err) { const old = await c.match("page"); if (old) return old; throw err; } })()); return; }
  // A film asked for in pieces goes straight through.
  if (!u.pathname.includes("/assets/") || q.headers.has("range")) return;
  e.respondWith((async () => { const c = await caches.open(STORE), had = await c.match(q.url); if (had) return had; const r = await fetch(q); if (r.status === 200) e.waitUntil(c.put(q.url, r.clone()).catch(() => undefined)); return r; })());
});
/** The page sends the names of the current build and those it needs: older copies go, missing ones are fetched. The first visit began before this worker did, so the page itself is fetched too. */
self.addEventListener("message", (e) => {
  const { files, need, base } = e.data ?? {}; if (!Array.isArray(files) || !Array.isArray(need)) return; const want = new Set(files.map((f) => new URL(f, base).href));
  e.waitUntil((async () => { const c = await caches.open(STORE); for (const k of await c.keys()) if (!want.has(k.url)) await c.delete(k); const h = await caches.open(HOLD); if (!(await h.match("page"))) { const r = await fetch(base); if (r.ok) await h.put("page", r); } for (const n of need) { const f = new URL(n, base).href; if (!want.has(f) || (await c.match(f))) continue; const r = await fetch(f); if (r.status === 200) await c.put(f, r); } })().catch(() => undefined));
});
