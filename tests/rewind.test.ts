/** Online, twenty rewinds a second cost a slow computer its pictures. Cars that are far away take turns, and nobody may notice. */
import { expect, it } from "vitest";
import { driveAi, newAi } from "../src/sim/ai.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { encodeSnapshot, stampMargin } from "../src/sim/net.ts";
import { Predictor } from "../src/sim/predict.ts";
import { Race } from "../src/sim/race.ts";
import { noControls } from "../src/sim/vehicle.ts";

const N = 21, t = getTrack("fernhallow-park"), line = getLine(t, "gt"), mk = (ai: boolean) => new Race(t, { car: "gt", laps: 5, seed: 5, mode: "race", damage: 1, wet: false, rolling: false, steward: true }, Array.from({ length: N }, (_, i) => ({ id: `${i}`, name: `${i}`, num: i + 1, look: 0, ...(ai || i ? { ai: { skill: 0.9 - i * 0.03, nerve: 0.5, steady: 0.8 } } : {}) })), line);
/** Twenty-two seconds of a full field, 90 ms away. How far each car was from where the server had it at the same tick, and how much of the work was left out. */
function play(): { off: number[]; share: number; P: Predictor; srv: Race } {
  const srv = mk(true), cli = mk(false), P = new Predictor(cli, 0), down: { at: number; b: Uint8Array }[] = [], truth = new Map<number, { x: number; z: number }[]>(), seen: [number, { x: number; z: number }[]][] = [], bot = newAi(4, 0.6, 0.5, 0.9), off: number[] = []; srv.start(); let stood = 0, all = 0; const step = cli.step.bind(cli); cli.step = () => { all += N; if (cli.rest) for (const x of cli.rest) stood += x; step(); };
  for (let ms = 0; ms < 22000; ms += 8) {
    const now = ms / 1000; while (srv.tick < now * 240) { srv.step(); if (srv.tick % 4 === 0) truth.set(srv.tick, srv.cars.map((c) => ({ x: c.p.x, z: c.p.z }))); if (srv.tick % 12 === 0) { const b = encodeSnapshot(srv); stampMargin(b, 14); down.push({ at: ms + 90, b }); } }
    while (down.length && down[0]!.at <= ms) P.receive(down.shift()!.b, now); P.frame(now, 0.008, P.started ? driveAi(bot, 0, { ...cli.view, time: cli.time, lapsLeft: 3, racing: true }, 0.008) : noControls()); if (now > 8 && cli.tick % 4 === 0) seen.push([cli.tick, cli.cars.map((c) => ({ x: c.p.x, z: c.p.z }))]);
  }
  for (const [k, L] of seen) { const T = truth.get(k); if (T) L.forEach((p, i) => { if (i) off.push(Math.hypot(p.x - T[i]!.x, p.z - T[i]!.z)); }); } off.sort((a, b) => a - b); return { off, share: 1 - stood / all, P, srv };
}
it("cars far away are where the server has them, although they go back only every fourth time", () => {
  const { off, share, P, srv } = play(), at = (q: number): number => off[Math.floor(off.length * q)]!; console.log(`off by ${at(0.5).toFixed(3)} m in the middle, ${at(0.95).toFixed(2)} m at 95%, ${at(0.99).toFixed(2)} m at 99%, ${(share * 100).toFixed(0)}% of the work`);
  expect(at(0.5)).toBeLessThan(0.15); expect(at(0.95)).toBeLessThan(1.2); expect(share).toBeLessThan(0.6); expect(P.race.rest).toBeNull();
  expect([...P.race.order].sort((a, b) => a - b)).toEqual(Array.from({ length: N }, (_, i) => i)); P.race.st.forEach((s, i) => { expect(Math.abs(s.prog - srv.st[i]!.prog)).toBeLessThan(i ? 45 : 1e9); });
}, 60000);
