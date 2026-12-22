/** Keeps a copy of the built files, so the game starts without a connection. From the home screen it fetches all of them, in a tab only what was used. */
import { installed } from "./device.ts";
export function keepCopies(): void {
  if (!import.meta.env.PROD || import.meta.env.MODE === "single" || !("serviceWorker" in navigator) || !isSecureContext) return;
  void (async () => { try { await navigator.serviceWorker.register("./sw.js"); const sw = (await navigator.serviceWorker.ready).active, r = await fetch("./files.json", { cache: "no-cache" }); if (!r.ok) return; const files = (await r.json()) as string[], base = new URL("./", location.href).href; sw?.postMessage({ files, base, need: installed() ? files : performance.getEntriesByType("resource").map((e) => e.name).filter((n) => n.includes("/assets/")) }); } catch { /* without a connection the copies stay as they are */ } })();
}
