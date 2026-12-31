import "./trouble.ts";
import "@fontsource-variable/archivo/standard.css";
import "@fontsource-variable/archivo/standard-italic.css";
import "@fontsource-variable/martian-mono/index.css";
import "./ui/style.css";
import "./ui/phone.css";
import { touchy } from "./device.ts";
import { engine } from "./engine.ts";
import { keepCopies } from "./offline.ts";
import { room, save } from "./store.ts";
import { ffb } from "./wheel/force.ts";
import { loadBodies, loadCar, loadCars } from "./gfx/carfile.ts";
import { loadInside } from "./gfx/inside.ts";
import { loadPlace } from "./gfx/real.ts";
await Promise.all([document.fonts.load('italic 900 40px "Archivo Variable"'), document.fonts.load('700 40px "Archivo Variable"'), document.fonts.load('500 20px "Martian Mono Variable"')]).catch(() => undefined);
engine.start(document.getElementById("view") as HTMLCanvasElement);
room.full = () => { room.full = () => undefined; void import("./ui/kit.ts").then((k) => k.toast("This browser has no room left for the game. What you do from now on is not kept. A few tracks less would help.", 9000)); };
engine.onStep = (q) => void import("./ui/kit.ts").then((k) => k.toast(`Picture quality is now ${q}, to keep the frame rate.`, 4000));
engine.onHeavy = () => void Promise.all([import("./ui/kit.ts"), import("./chip.ts")]).then(([k, c]) => { const tip = c.advice(c.judge(c.drawnBy(engine.renderer.getContext()))); k.toast(tip ? `The picture is hard work for this computer. ${tip}` : "The picture is hard work for this computer. It stays as you chose it. Under Settings, Picture, there are lighter ones.", 12000); });
engine.onDark = () => void Promise.all([import("./ui/kit.ts"), import("./store.ts")]).then(([k, { persist }]) => { const l = k.layer("dialog lost", k.el("h2", {}, "The picture is gone"), k.el("p", { class: "dim" }, "This device has taken the graphics away from the game. Everything you have done is saved."), k.el("nav", { class: "row-nav" }, k.button("Load the game again", () => { persist(true); location.reload(); }, { class: "btn main", first: true }))); engine.renderer.domElement.addEventListener("webglcontextrestored", () => l.close(), { once: true }); });
const q = new URLSearchParams(location.search), boot = document.getElementById("boot");
if (import.meta.env.DEV && q.has("dots")) { engine.dots = Number(q.get("dots")); engine.resize(); }
/** The three cars of the title come first, the others follow while you watch it. */
const first = loadCars(["stock", "formula", "gt"]);
try { await first; } catch (e) { console.error(e); if (boot) boot.dataset.failed = "The cars could not be downloaded. Check your connection and reload the page."; throw e; }
/* Two and a half megabytes that most evenings on a phone never need. There each car comes when somebody chooses it. */ if (!touchy) void loadCars(["cup", "volt", "proto", "formula-oval"]).catch((e) => console.error("cars", e));
boot?.remove();
if (import.meta.env.DEV && q.get("dev") === "race") { await Promise.all([loadBodies(q.get("car") ?? "gt", [{}, { body: 1 }, { body: 2 }]), loadInside(q.get("car") ?? "gt"), loadPlace(q.get("track") ?? ""), ...(q.has("sc") ? [loadCar("safety")] : [])]); (await import("./devrace.ts")).devRace(q); }
else if (import.meta.env.DEV && q.get("dev") === "title") { const { Showroom } = await import("./gfx/showroom.ts"); const s = new Showroom(); if (q.get("menu")) await loadCar(q.get("menu")!); const T = Number(q.get("t") ?? 6.5), M = q.get("menu"), K = q.get("key"); s.frame(0.01); s.restart(); if (K !== "0") s.fire(); if (K) { for (let i = 0; i < Number(K) * 30; i++) s.frame(1 / 30, false); } else if (!M) for (let i = 0; i < 100; i++) s.frame(1 / 30, false); if (M) { s.setCar(M); s.toMenu(); if (q.get("real")) { s.real(true, ["Vantry", "Lumbra", "Dingley"]); s.side = 1.55; s.zoom = 1.22; } for (let i = 0; i < 16; i++) s.frame(0.25); } else if (!K) for (let i = 0; i < T * 30; i++) s.frame(1 / 30, false); if (!M) s.frame(0.001); Object.assign(window, { ready: true, room: s, engine }); }
else if (import.meta.env.DEV && q.get("dev") === "room") { const { Room } = await import("./gfx/room.ts"); const r = new Room(); void r.go((q.get("v") ?? "sit") as "sit", 0); for (let i = 0; i < 3; i++) r.frame(0.05); Object.assign(window, { ready: true, room: r, engine: (await import("./engine.ts")).engine }); }
else if (import.meta.env.DEV && q.get("dev") === "kitchen") { const { Kitchen } = await import("./gfx/kitchen.ts"); const r = new Kitchen((q.get("meal") ?? "chicken") as "chicken"); r.on = !!q.get("on"); r.open = !!q.get("open"); r.heat = Number(q.get("heat") ?? 0); r.show = q.get("show") ?? "1:30"; for (let i = 0; i < 30; i++) r.frame(0.2); Object.assign(window, { ready: true, room: r, engine }); }
else if (import.meta.env.DEV && q.get("dev") === "scene") await (await import("./devfilm.ts")).devFilm(q);
else if (import.meta.env.DEV && q.get("dev") === "sunday") { const { dev } = await import("./game/app.ts"); dev.bot = q.has("bot"); dev.speed = Number(q.get("speed") ?? 1); await (await import("./game/school.ts")).sunday(); (window as unknown as { ready: boolean }).ready = true; }
else if (import.meta.env.DEV && q.get("dev") === "league") await (await import("./devscene.ts")).devScene(q);
else {
  const { dev } = await import("./game/app.ts"), { title, mainMenu } = await import("./game/menu.ts");
  if (import.meta.env.DEV) { dev.bot = q.has("bot"); dev.speed = Number(q.get("speed") ?? 1); dev.lesson = Number(q.get("lesson") ?? 0); const g = window as unknown as Record<string, unknown>; g.save = (await import("./store.ts")).save; g.dev = dev; }
  (await import("./ui/pad.ts")).watchPads(); /* A wheel that was allowed before pulls again after every reload. */ void ffb.wake(save.settings.wheelRange); keepCopies(); if (!q.has("menu")) await title(); await mainMenu();
}
