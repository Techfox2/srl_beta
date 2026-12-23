import { expect, it } from "vitest";
import { serve } from "../server/main.ts";
import { at, meet } from "../tools/driver.ts";
for (const pace of [1, 2]) it.concurrent(`two real clients at 60 Hz race on a real server${pace > 1 ? " and send half as many messages" : ""}: clean, in step with it, and both finish`, async () => {
  const S = await serve({ port: 0, db: ":memory:", dist: "nowhere", origins: [], trustProxy: false }); S.hub.pace = pace; let step = 0; const look = setInterval(() => { step = Math.max(step, S.hub.status().stepMs); }, 200);
  const D = await meet(`ws://127.0.0.1:${S.port}/ws`, { laps: 2, bots: 10 }); for (const d of D) d.stop(); clearInterval(look); await S.stop();
  for (const d of D) {
    const row = d.row!, rate = d.sent / (d.P!.race.time || 1); console.log(`${row.name}: P${row.pos}, ${row.total.toFixed(1)} s, faults ${row.faults}; correction median ${at(d.slips, 0.5).toFixed(3)} m, 95% ${at(d.slips, 0.95).toFixed(3)} m; ${rate.toFixed(0)} messages a second; server step ${step.toFixed(3)} ms for 12 cars`);
    expect(row.out, d.story()).toBe(false); expect(row.total).toBeGreaterThan(30); expect(at(d.slips, 0.5)).toBeLessThan(0.1); expect(at(d.slips, 0.95)).toBeLessThan(1); expect(rate).toBeLessThan(pace > 1 ? 34 : 64); expect(rate).toBeGreaterThan(pace > 1 ? 20 : 35);
  }
}, 180000);
