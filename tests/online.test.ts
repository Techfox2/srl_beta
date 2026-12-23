import { expect, it } from "vitest";
import WebSocket from "ws";
import { driveAi, newAi } from "../src/sim/ai.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { PROTOCOL, type RaceStart, type ServerMsg } from "../src/sim/net.ts";
import { Predictor } from "../src/sim/predict.ts";
import { Race } from "../src/sim/race.ts";
import { rollingStart } from "../src/sim/track.ts";
import { noControls } from "../src/sim/vehicle.ts";
import { serve } from "../server/main.ts";
it("two real clients at 60 Hz race on a real server: clean, in step with it, and both finish", async () => {
  const S = await serve({ port: 0, db: ":memory:", dist: "nowhere", origins: [], trustProxy: false }), paint = { a: "#101219", b: "#75e8f1", c: "#d35faa", pattern: 2, helmet: "#fcf551", helmet2: "#d35faa" };
  const now = () => performance.now() / 1000; let stepMs = 0;
  const client = (name: string) => {
    const ws = new WebSocket(`ws://127.0.0.1:${S.port}/ws`), o = { ws, me: "", code: "", result: null as null | Extract<ServerMsg, { type: "result" }>, slips: [] as number[], margins: [] as number[], P: null as Predictor | null }, bot = newAi(name.length, 0.6, 0.4, 0.95); let R: RaceStart | null = null, last = now(); ws.binaryType = "nodebuffer";
    ws.on("open", () => ws.send(JSON.stringify({ type: "hello", protocol: PROTOCOL, name, num: name.length, paint, assists: { abs: 1, tc: 1, stability: 0.6, auto: true } })));
    ws.on("message", (d: Buffer, bin: boolean) => { if (bin) { o.P?.receive(new Uint8Array(d), now()); return; } const m = JSON.parse(d.toString()) as ServerMsg; if (m.type === "hello") o.me = m.you.id; if (m.type === "lobby" && m.lobby) o.code = m.lobby.code; if (m.type === "result") o.result = m; if (m.type === "race") { R = m; const t = getTrack(m.track), r = new Race(t, { car: m.car, laps: m.laps, seed: 1, mode: "race", damage: m.damage, wet: m.wet, rolling: rollingStart(t), steward: false }, m.racers.map((x) => ({ id: x.id, name: x.name, num: x.num, look: 0, ...(x.ai ? { ai: { skill: 0.5, nerve: 0.5, steady: 0.5 } } : {}) })), getLine(t, m.car)); m.racers.forEach((x, i) => Object.assign(r.assists[i]!, x.assists)); o.P = new Predictor(r, m.you); ws.send(JSON.stringify({ type: "loaded" })); } });
    const t = setInterval(() => { const n = now(), dt = n - last; last = n; const P = o.P; if (!P || !R || o.result) return; const r = P.race, u = P.started ? driveAi(bot, R.you, { track: r.track, line: r.line, cars: r.cars, sp: r.sp, zones: r.zones, ghost: r.ghost, pit: r.view.pit, time: r.time, lapsLeft: 2, racing: r.phase === "run" }, dt) : noControls(), c = P.corrections, b = P.frame(n, dt, u); if (P.corrections > c && r.phase === "run") { o.slips.push(P.slip); o.margins.push(P.margin); } if (b) ws.send(b); stepMs = Math.max(stepMs, S.hub.status().stepMs); }, 16); return { ...o, get o() { return o; }, stop: () => { clearInterval(t); ws.close(); } };
  };
  const until = async (f: () => unknown, ms: number) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error(`waited too long: ${f}`); await new Promise((r) => setTimeout(r, 30)); } };
  const a = client("Ann"), b = client("Boris"); await until(() => a.o.me && b.o.me, 5000); a.ws.send(JSON.stringify({ type: "create", settings: { track: "proving-oval", car: "stock", laps: 2, bots: 10, botSkill: 0.4, damage: 1, contact: true } })); await until(() => a.o.code, 5000); b.ws.send(JSON.stringify({ type: "join", code: a.o.code })); await until(() => b.o.code, 5000); b.ws.send(JSON.stringify({ type: "ready", on: true })); await new Promise((r) => setTimeout(r, 150)); a.ws.send(JSON.stringify({ type: "start" })); await until(() => a.o.result && b.o.result, 150000); a.stop(); b.stop(); await S.stop();
  for (const c of [a.o, b.o]) { const s = [...c.slips].sort((x, y) => x - y), row = c.result!.rows.find((r) => r.id === c.me)!; console.log(`${row.name}: P${row.pos}, ${row.total.toFixed(1)} s, faults ${row.faults}; correction median ${s[s.length >> 1]!.toFixed(3)} m, 95% ${s[Math.floor(s.length * 0.95)]!.toFixed(3)} m; server step ${stepMs.toFixed(3)} ms for 12 cars`); expect(row.out).toBe(false); expect(row.total).toBeGreaterThan(30); expect(s[s.length >> 1]!).toBeLessThan(0.1); expect(s[Math.floor(s.length * 0.95)]!).toBeLessThan(1); }
}, 180000);
