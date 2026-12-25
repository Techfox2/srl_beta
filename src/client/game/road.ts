/** The road behind the last stand. There is no grid on it, nobody counts, and somebody else's lights show the way. */
import * as THREE from "three";
import { getTrack } from "../../sim/catalog.ts";
import { clamp, mod } from "../../sim/math.ts";
import { newAi } from "../../sim/ai.ts";
import { PLACES, ROAD } from "../../sim/road.ts";
import { at as pointAt, type Track } from "../../sim/track.ts";
import { noControls } from "../../sim/vehicle.ts";
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { loadBodies } from "../gfx/carfile.ts";
import { loadInside } from "../gfx/inside.ts";
import { aiLook } from "../gfx/looks.ts";
import { preloadDrivers } from "../gfx/people.ts";
import { dark, lonely, Roadside } from "../gfx/roadside.ts";
import { playerLook } from "../gfx/showroom.ts";
import { ffb, mode, onNav } from "../input.ts";
import { openSession } from "../session.ts";
import { seats } from "./seat.ts";
import { persist, save } from "../store.ts";
import { el } from "../ui/dom.ts";
import { button, layer, type Layer } from "../ui/kit.ts";
import { onPadLost } from "../ui/pad.ts";
import { bedroom, clearLens, cover, dev, fetched, leaveRooms, narrate, seconds, tween } from "./app.ts";
import { send } from "./life.ts";
import { bestDevice } from "./play.ts";
import { settings } from "./settings.ts";

const at2 = (t: Track, s: number, d: number): { x: number; y: number; z: number } => pointAt(t, s, d, { x: 0, y: 0, z: 0, tx: 0, tz: 0 });
/** Returns true if you got to where it ends. `from`: development, metres along. */
export async function theRoad(car: string, from: number = PLACES.start): Promise<boolean> {
  const t = getTrack(ROAD), L = lonely(t), mood = dark(t); let side: Roadside | null = null, menu: Layer | null = null, over: "home" | "there" | null = null, open = false, gone = false, stopping = false; audio.score("off");
  const s = await cover("", async () => { const looks = [playerLook(car), aiLook(501, 8)]; await fetched(() => Promise.all([loadBodies(car, looks), loadInside(car), preloadDrivers()])); leaveRooms(); return openSession({ track: t, cfg: { car, laps: 99, seed: 4, mode: "practice", damage: 0, wet: false, rolling: false, steward: false, gentle: true, noContact: true }, entrants: [{ id: "me", name: save.driver.name || "You", num: save.driver.num, look: 0 }, { id: "wren", name: "Wren Halloway", num: 8, look: 501, ai: { skill: 0, nerve: 0.3, steady: 1 } }], looks, players: [{ car: 0, device: bestDevice() }], mood, lonely: L, real: true, onPause: () => pause(), onFrame: (q, dt) => { side?.step(dt, q.poses); if (open && dt > 0) lead(); } }); });
  side = new Roadside(t, { value: 0 }, mood, engine.q.shadows); s.scene.add(side.root); s.also.push(side); side.beams.forEach((q, i) => s.fleet.views[i]!.group.add(q, q.target)); s.guide = false; const me = s.me, r = s.race, wait = { ...noControls(), hand: 1 }; me.hud.show(false); s.race.put(0, from, 0.4, 0); s.race.put(1, Math.max(PLACES.lead, from + 60), 0.2, 0); r.ai[1] = null; Object.assign(r.ctl[1]!, wait); s.hold = true; me.rig.snap(); s.world.lights(-2); s.slowmo = dev.speed; Object.assign(engine.post.state, { fade: 1, flash: 0, splash: 0, glitch: 0 }); engine.frame = (dt) => s.frame(dt);
  /** Always the same distance ahead: slower when you are slow, and slow at the water. */
  function lead(): void {
    const a = r.cars[0]!, b = r.cars[1]!, sa = a.loc.s, sb = b.loc.s, gap = mod(sb - sa, t.length), left = PLACES.house - 5 - sb, top = r.line.v[b.loc.i]!; if (left < 0.6 || gone) { r.ai[1] = null; Object.assign(r.ctl[1]!, b.speed > 1 ? { ...noControls(), brake: 1 } : wait); gone = true; } else if (gap > 190 || (sa < from + 6 && a.speed < 1.5)) { r.ai[1] = null; Object.assign(r.ctl[1]!, b.speed < 1 ? wait : { ...noControls(), brake: gap > 260 ? 0.5 : 0.2 }); }
    else { r.ai[1] ??= newAi(4, 0, 0.3, 1); let v = Math.max(11, a.speed) + (62 - gap) * 0.3; if (Math.abs(sb - PLACES.lake) < 70) v = Math.min(v, 13); v = Math.min(v, Math.sqrt(2 * 2.4 * Math.max(0.2, left)) + 1.2); r.ai[1].skill = (clamp(v / Math.max(8, top), 0.05, 1) - 0.85) / 0.15; }
    if (!stopping && (sa > PLACES.house - 10 - (a.speed * a.speed) / 13 || (sa > PLACES.house - 60 && a.speed < 1.2)) && sa < PLACES.house + 200 && sa > PLACES.street[0]) { stopping = true; s.hold = true; mode.driving = false; ffb.rest(); over = "there"; }
  }
  function pause(): void { if (over || menu || !mode.driving) return; s.paused = true; mode.driving = false; audio.muffle(true); audio.hush(); ffb.rest(); const back = (): void => { menu?.close(); menu = null; s.tuned(); s.paused = false; mode.driving = true; audio.muffle(false); }; menu = layer("pause", el("h2", {}, "The road"), el("p", { class: "dim" }, "It will be there tomorrow, too."), el("nav", { class: "list" }, button("Drive on", back, { class: "item", first: true }), button("Settings", () => void settings(), { class: "item" }), button("Go home", () => { menu?.close(); menu = null; s.paused = false; audio.muffle(false); over = "home"; }, { class: "item" })), seats(s)); menu.back = back; }
  const off = onNav((n) => { if (n === "menu") pause(); }), hidden = (): void => { if (document.hidden) pause(); }, lost = onPadLost(pause); document.addEventListener("visibilitychange", hidden);
  const at = async (m: number): Promise<boolean> => { while (!over && (r.cars[0]!.loc.s < m || r.cars[0]!.loc.s > PLACES.house + 300)) await seconds(0.1); return !over; }, say = async (id: "w_r1" | "w_r2" | "w_r3"): Promise<void> => { await narrate(id); };
  audio.score("loss"); await tween(2.4, (k) => { engine.post.state.fade = 1 - k; }); if (from === PLACES.start) await narrate("w_r0"); s.hold = false; mode.driving = true; open = true; if (dev.bot) r.ai[0] = newAi(3, -1.6, 0.3, 1);
  void (async () => { if (from === PLACES.start) { await seconds(1.2); if (!over) await say("w_r1"); } if (from < PLACES.lake && (await at(PLACES.lake - 190))) await say("w_r2"); if (from < PLACES.hut && (await at(PLACES.hut - 120))) await say("w_r3"); if (await at(PLACES.street[0] - 30)) audio.score("room"); })();
  while (!over) await seconds(0.05); mode.driving = false; off(); lost(); document.removeEventListener("visibilitychange", hidden); const there = (over as "home" | "there") === "there";
  if (there) {
    // You look up. The window is where it always was.
    await seconds(1.4); const cam = new THREE.PerspectiveCamera(44, 1, 0.1, 6000), from0 = me.rig.cam.position.clone(), p = at2(t, PLACES.house - 17, -1.6), eye = new THREE.Vector3(p.x, p.y + 1.75, p.z), w = side.window, ahead = s.poses[1]!.p.clone(); let k = 0; s.film = { cam, update(dt) { k = Math.min(1, k + dt / 5.5); const e = k * k * (3 - 2 * k); cam.position.lerpVectors(from0, eye, Math.min(1, e * 1.5)); cam.fov = 48 - 20 * e; cam.lookAt(new THREE.Vector3().lerpVectors(ahead, w, e)); } };
    await seconds(1.2); audio.hush(); await narrate("w_r4"); while (k < 1) await seconds(0.1); await seconds(1.3); const q = side; await tween(0.7, (k) => { q.hers = 1 - k; }); await seconds(1.6); } audio.score("off"); await tween(there ? 2.6 : 0.8, (k) => { engine.post.state.fade = k; }); engine.frame = null; s.dispose(); if (!there) return false;
  const room = await cover("", () => { const q = bedroom(); q.street = 1; void q.go("pane", 0); return q; }); audio.score("room"); engine.post.state.fade = 1; await clearLens(1.8); await narrate({ who: "you", text: "About an hour, she had said. The clock says four minutes.", sec: 3.4 }); await tween(0.5, (k) => { room.street = 1 - k; }); await seconds(0.7); await narrate({ who: "you", text: "Across the street somebody has switched off their lights.", sec: 3.2 }); if (!save.career.mem.includes("road")) save.career.mem.push("road"); send("road"); persist(true); return true;
}
