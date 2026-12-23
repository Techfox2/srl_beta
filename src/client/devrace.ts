/** Development: /?dev=race&track=…&car=…&n=…&skip=30&cam=chase&stops=1&until=pit — jumps straight into a race driven by the AI, for pictures and timing. */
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
  const s = new Session({ track: t, cfg: { car: q.get("car") ?? "gt", laps: n("laps", 5), seed: 3, mode: (q.get("mode") as "race") ?? "race", duration: 300, damage: 1, wet: !!q.get("wet"), rolling: rollingStart(t), steward: true, stops: n("stops", 0) }, entrants, looks: entrants.map((_, i) => (i || !q.get("ads") ? aiLook(i + 3, 10 + i) : { ...aiLook(3, 10), ads: q.get("ads")!.split(",").map((m) => adCell(m)) as [number, number, number] })), players: two ? [{ car: 0, device: "keysL" }, { car: 1, device: "keysR" }] : [{ car: 0, device: "keys" }], arrive: n("arrive", 0), real: !!q.get("real"), ...(q.get("target") ? { target: n("target", 90) } : {}) });
  s.race.start(); const bot = newAi(5, 0.75, 0.6, 0.8); s.race.ai[0] = bot; if (q.get("until")) s.race.plan.forEach((p, i) => { if (p.length) p[0] = i % 3 ? 2 : 1; }); const K = n("skip", 20) / DT; for (let i = 0; i < K; i++) s.tick();
  // until=pit runs on until car 0 is in the lane, until=box until the crew has it; `more` adds seconds.
  const until = q.get("until"); if (until) { for (let i = 0; i < 900 / DT && s.race.st[0]!.pit.at < (until === "box" ? 2 : 1); i++) s.tick(); for (let i = 0; i < n("more", 0) / DT; i++) s.tick(); } s.me.rig.snap(); s.players[1]?.rig.snap(); Object.assign(window, { s, engine }); if (q.get("say")) s.me.hud.say("Tilda, race engineer", "Car behind is six tenths back. Keep the exits clean and he never gets a run.", 99); if (q.get("watch")) s.me.hud.watch("Leo. I saw that. One more and it costs you.", true, 99);
  let f = 0; engine.frame = () => { if (q.get("live")) { s.frame(1 / 60); return; } if (f++ < n("frames", 6)) s.frame(1 / 60); else (window as unknown as { ready: boolean }).ready = true; };
}
