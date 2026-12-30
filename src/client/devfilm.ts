/** The sets of the opening for a look: /?dev=scene&set=parlour&v=dad&tv=1. Only in development. */
import { engine } from "./engine.ts";
import type { Speech } from "./gfx/speech.ts";

export async function devFilm(q: URLSearchParams): Promise<void> {
  const n = (k: string, d: number) => Number(q.get(k) ?? d), set = q.get("set") ?? "parlour", wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), hum: Speech = () => ({ loud: n("open", 0.6), round: n("round", 0.2) });
  document.getElementById("ui")!.hidden = !q.has("ui");
  if (set === "parlour") {
    const { Parlour } = await import("./gfx/parlour.ts"), r = new Parlour(); await Promise.all([r.dad.ready, r.mum.ready]); r.go((q.get("v") ?? "behind") as "sofa", 0); if (q.has("in")) r.enter(0.01, n("in", 0));
    if (q.has("say")) (q.get("say") === "mum" ? r.mum : r.dad).says(hum); const e = q.get("eyes"); if (e) r.eyes = { dad: e as "you", mum: e as "you" };
    for (let i = 0; i < 12; i++) r.frame(0.05); if (q.get("tv") !== "0") { /* A postcard stands in for the race. */ const c = engine.renderer; for (let i = 0; i < 16; i++) { c.setRenderTarget(null); c.setClearColor(0x6f8fb8, 1); c.clear(true, false, false); c.setScissorTest(true); c.setScissor(0, 0, innerWidth, innerHeight * 0.55); c.setClearColor(0x55704a, 1); c.clear(); c.setScissor(innerWidth * 0.3, 0, innerWidth * 0.4, innerHeight * 0.5); c.setClearColor(0x4a4c52, 1); c.clear(); c.setScissor(innerWidth * 0.42, innerHeight * 0.2, innerWidth * 0.12, innerHeight * 0.14); c.setClearColor(0xffe030, 1); c.clear(); c.setScissorTest(false); c.setClearColor(0, 1); r.catch(); r.frame(0.03); } } Object.assign(window, { ready: true, room: r, engine }); await wait(1);
  }
  if (set === "booth") { const { Booth } = await import("./gfx/booth.ts"), b = new Booth((q.get("who") ?? "gus") as "gus"); await b.actor.ready; if (q.has("say")) b.actor.says(hum); /* Not in the middle of the first blink. */ for (let i = 0; i < 36; i++) b.draw(engine.post, 0.05, innerWidth, innerHeight, engine.scale); Object.assign(window, { ready: true, engine }); }
  /* The film itself, from a certain scene on: &from=ward, &from=paper. */
  if (set === "film") { document.getElementById("ui")!.hidden = false; const { opening, Reel } = await import("./game/opening.ts"), { dev } = await import("./game/app.ts"), from = q.get("from"); dev.bot = q.has("bot"); dev.speed = Number(q.get("speed") ?? 1); Object.assign(window, { ready: true, engine }); if (from === "ward") { const { ward } = await import("./game/ward.ts"); await ward(new Reel()); } else if (from === "paper") { const { newspaper } = await import("./game/edition.ts"); await newspaper(new Reel(), { crash: "", field: "", speed: 290, led: false, wall: true }); } else await opening(true, (from ?? "sofa") as "sofa"); Object.assign(window, { over: true }); }
  if (set === "ward") { const { Ward } = await import("./gfx/ward.ts"), w = new Ward(); await w.doctor.ready; w.go((q.get("v") ?? "up") as "up", 0); w.here = n("here", 1); if (q.has("say")) w.doctor.says(hum); w.doctor.worry = n("worry", 0); for (let i = 0; i < 40; i++) w.frame(0.05); Object.assign(window, { ready: true, room: w, engine }); }
}
