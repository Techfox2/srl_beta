/** Development: /?dev=race&track=…&car=…&n=…&skip=30&cam=chase&stops=1&until=pit — jumps straight into a race driven by the AI, for pictures and timing. */
import * as THREE from "three";
import { getTrack } from "../sim/catalog.ts";
import { newAi } from "../sim/ai.ts";
import { KART_TRACK } from "../sim/kart.ts";
import { rollingStart } from "../sim/track.ts";
import { DT } from "../sim/vehicle.ts";
import { engine } from "./engine.ts";
import { adCell, aiLook } from "./gfx/looks.ts";
import { Session } from "./session.ts";
import type { Camera } from "./store.ts";
import { save } from "./store.ts";
export function devRace(q: URLSearchParams): void {
  const n = (k: string, d: number) => Number(q.get(k) ?? d), t = getTrack(q.get("track") === "karting" ? KART_TRACK : (q.get("track") ?? "fernhallow-park")), N = n("n", 8), two = n("two", 0); save.settings.camera = (q.get("cam") as Camera) ?? "chase"; save.settings.autoQuality = false; if (q.get("line") === "0") save.settings.line = false;
  const entrants = Array.from({ length: N }, (_, i) => ({ id: `d${i}`, name: ["Leo", "Wren Halloway", "Odile Brackett", "Juno Pettigrove", "Casimir Dunlevy", "Ines Varnholt", "Rufus Kettleby", "Bram Oakenfeld"][i % 8]!, num: 10 + i, look: i, ...(i ? { ai: { skill: 0.5 + (i % 5) * 0.1, nerve: 0.5, steady: 0.7 } } : {}) }));
  const s = new Session({ track: t, cfg: { car: q.get("car") ?? "gt", laps: n("laps", 5), seed: 3, mode: (q.get("mode") as "race") ?? "race", duration: 300, damage: 1, wet: !!q.get("wet"), rolling: rollingStart(t), steward: true, stops: n("stops", 0), safety: q.has("sc") }, entrants, looks: entrants.map((_, i) => (i || !q.get("ads") ? aiLook(i + 3, 10 + i) : { ...aiLook(3, 10), ads: q.get("ads")!.split(",").map((m) => adCell(m)) as [number, number, number] })), players: two ? [{ car: 0, device: "keysL" }, { car: 1, device: "keysR" }] : [{ car: 0, device: "keys" }], arrive: n("arrive", 0), real: !!q.get("real"), ...(q.get("target") ? { target: n("target", 90) } : {}) });
  s.race.start(); const bot = newAi(5, 0.75, 0.6, 0.8); s.race.ai[0] = bot; if (q.get("until")) s.race.plan.forEach((p, i) => { if (p.length) p[0] = i % 3 ? 2 : 1; }); const K = n("skip", 20) / DT; for (let i = 0; i < K; i++) s.tick();
  // sc=5 breaks a car now and runs on until five seconds after the safety car was called; sc=in until it goes home.
  if (q.has("sc")) { const r = s.race, i = r.order[Math.min(5, N - 1)]!; (r as unknown as { dice: () => number }).dice = () => 0; r.cars[i]!.dmg.susp = [1, 1, 1, 1]; for (let k = 0; k < 90 / DT && !(q.get("sc") === "in" ? r.pace.phase === 3 && r.pace.t > n("more", 1) : q.get("sc") === "go" ? r.pace.calls && !r.pace.phase : r.pace.phase && r.time - r.pace.since > 0 && (r.pace.phase === 2 ? 99 : r.pace.t) > n("sc", 5)); k++) s.tick(); s.frame(0.001); for (let k = 0; k < 30; k++) s.frame(0.1);
    // film=1: a camera beside the safety car, turned by az degrees, dist metres away.
    if (q.has("film")) { const cam = new THREE.PerspectiveCamera(n("fov", 38), 1, 0.1, 6000), a = (n("az", 150) * Math.PI) / 180, d = n("dist", 7.5); s.film = { cam, update() { const c = r.safety!, Q = new THREE.Quaternion(c.q.x, c.q.y, c.q.z, c.q.w), at = new THREE.Vector3(c.p.x, c.p.y, c.p.z); cam.position.set(Math.sin(a) * d, n("h", 1.1), -Math.cos(a) * d).applyQuaternion(Q).add(at); cam.lookAt(at.clone().add(new THREE.Vector3(0, n("up", 0.15), 0))); } }; for (const p of s.players) p.hud.show(false); } }
  // see=screens.0&far=20&turn=30&h=2&lh=5: a camera in front of something that stands beside the circuit.
  if (q.get("see")) { const [k, i] = q.get("see")!.split("."), l = (s.world.venue as unknown as Record<string, unknown>)[k!], o = (Array.isArray(l) ? l[Number(i ?? 0)] : l) as { x: number; z: number; yaw: number; s: number }, cam = new THREE.PerspectiveCamera(n("fov", 50), 1, 0.1, 6000), a = o.yaw + Math.PI + (n("turn", 0) * Math.PI) / 180, y = t.py[Math.floor(o.s / t.ds) % t.n]!; s.film = { cam, update() { cam.position.set(o.x + Math.sin(a) * n("far", 14), y + n("h", 1.6), o.z + Math.cos(a) * n("far", 14)); cam.lookAt(o.x, y + n("lh", 1.6), o.z); } }; for (const p of s.players) p.hud.show(false); }
  // until=pit runs on until car 0 is in the lane, until=box until the crew has it; `more` adds seconds.
  const until = q.get("until"); if (until) { for (let i = 0; i < 900 / DT && s.race.st[0]!.pit.at < (until === "box" ? 2 : 1); i++) s.tick(); for (let i = 0; i < n("more", 0) / DT; i++) s.tick(); } s.me.rig.snap(); s.players[1]?.rig.snap(); Object.assign(window, { s, engine }); if (q.get("say")) s.me.hud.say("Tilda, race engineer", "Car behind is six tenths back. Keep the exits clean and he never gets a run.", 99); if (q.get("watch")) s.me.hud.watch("Leo. I saw that. One more and it costs you.", true, 99);
  let f = 0; engine.frame = () => { if (q.get("live")) { s.frame(1 / 60); return; } if (f++ < n("frames", 6)) s.frame(1 / 60); else (window as unknown as { ready: boolean }).ready = true; };
}
