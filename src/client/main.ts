import "@fontsource-variable/archivo/standard.css";
import "@fontsource-variable/archivo/standard-italic.css";
import "@fontsource-variable/martian-mono/index.css";
import "./ui/style.css";
import { engine } from "./engine.ts";
await Promise.all([document.fonts.load('italic 900 40px "Archivo Variable"'), document.fonts.load('700 40px "Archivo Variable"'), document.fonts.load('500 20px "Martian Mono Variable"')]).catch(() => undefined);
engine.start(document.getElementById("view") as HTMLCanvasElement);
const q = new URLSearchParams(location.search);
if (q.get("dev") === "race") (await import("./devrace.ts")).devRace(q);
else if (q.get("dev") === "title") { const { Showroom } = await import("./gfx/showroom.ts"); const s = new Showroom(); const T = Number(q.get("t") ?? 6.5); s.frame(0.01); for (let i = 0; i < T * 20; i++) s.frame(0.05); if (q.get("menu")) { s.setCar(q.get("menu")!); s.toMenu(); for (let i = 0; i < 80; i++) s.frame(0.05); } (window as unknown as { ready: boolean }).ready = true; }
else if (q.get("dev") === "room") { const { Room } = await import("./gfx/room.ts"); const r = new Room(); void r.go((q.get("v") ?? "sit") as "sit", 0); for (let i = 0; i < 3; i++) r.frame(0.05); (window as unknown as { ready: boolean }).ready = true; }
else {
  const { dev } = await import("./game/app.ts"), { title, mainMenu } = await import("./game/menu.ts");
  if (import.meta.env.DEV) { dev.bot = q.has("bot"); dev.speed = Number(q.get("speed") ?? 1); const g = window as unknown as Record<string, unknown>; g.save = (await import("./store.ts")).save; }
  if (!q.has("menu")) await title(); await mainMenu();
}
