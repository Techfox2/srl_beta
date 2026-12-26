/** A player without a picture: connects to a game server like a browser does, predicts, drives like a rival, and writes down how well the line holds. For the tests and for `npm run hostcheck`. */
import { globalAgent } from "node:https";
import WebSocket from "ws";
import { driveAi, newAi } from "../src/sim/ai.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Examiner, raceOf, show, testOf } from "../src/sim/licence.ts";
import { PROTOCOL, START_DELAY, type ClientMsg, type LobbySettings, type LobbyState, type Paint, type Profile, type RaceStart, type ServerMsg } from "../src/sim/net.ts";
import { Predictor } from "../src/sim/predict.ts";
import { Race, type RaceEvent } from "../src/sim/race.ts";
import { rollingStart } from "../src/sim/track.ts";
import { Hands } from "../src/client/hands.ts";
import { noControls, type Assists, type Controls } from "../src/sim/vehicle.ts";

const PAINT: Paint = { a: "#101219", b: "#75e8f1", c: "#d35faa", pattern: 2, helmet: "#fcf551", helmet2: "#d35faa" }, ASSISTS: Assists = { abs: 1, tc: 1, stability: 0.6, auto: true, pit: true };
const now = (): number => performance.now() / 1000;
export const at = (list: number[], share: number): number => { const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * share))] ?? NaN; };
export class Driver {
  readonly ws: WebSocket; readonly name: string; you: Profile | null = null; token = ""; lobby: LobbyState | null = null; race: RaceStart | null = null; result: Extract<ServerMsg, { type: "result" }> | null = null; P: Predictor | null = null; errors: string[] = []; heard: ServerMsg["type"][] = []; closed = false; pace = 1;
  /** How far each correction moved the own car (m), how early inputs reached the server (ticks), round trips (ms), and seconds between two states. */ slips: number[] = []; margins: number[] = []; pings: number[] = []; gaps: number[] = []; sent = 0; events: RaceEvent[] = []; private last = 0; private timers: NodeJS.Timeout[] = [];
  constructor(url: string, name: string, token = "") {
    this.name = name; const ws = (this.ws = new WebSocket(url, /^wss/.test(url) ? { agent: globalAgent /* Reads HTTPS_PROXY when NODE_USE_ENV_PROXY is 1. */ } : {})), bot = newAi(name.length, 0.6, 0.4, 0.95); let was = now();
    ws.on("open", () => this.say({ type: "hello", protocol: PROTOCOL, name, num: name.length, paint: PAINT, assists: ASSISTS, token })); ws.on("error", (e) => { this.errors.push(e.message); this.closed = true; }); ws.on("close", () => { this.closed = true; });
    ws.on("message", (d: Buffer, bin: boolean) => { if (!bin) { this.read(JSON.parse(d.toString()) as ServerMsg); return; } const t = now(); if (this.last && this.P?.race.phase === "run") this.gaps.push(t - this.last); this.last = t; this.P?.receive(new Uint8Array(d), t); });
    this.timers.push(setInterval(() => { if (ws.readyState === WebSocket.OPEN && this.you) this.say({ type: "ping", t: performance.now() }); }, 1000));
    this.timers.push(setInterval(() => {
      const n = now(), dt = n - was; was = n; const P = this.P, R = this.race; if (!P || !R || this.result) return; const r = P.race;
      const u = P.started && this.exam ? this.sit(this.exam) : P.started ? driveAi(bot, R.you, { track: r.track, line: r.line, cars: r.cars, sp: r.sp, zones: r.zones, ghost: r.ghost, pit: r.view.pit, time: r.time, lapsLeft: 2, racing: r.phase === "run" }, dt) : noControls(), c = P.corrections, b = P.frame(n, dt, u); if (P.corrections > c && r.phase === "run") { this.slips.push(P.slip); this.margins.push(P.margin); } if (b && ws.readyState === WebSocket.OPEN) { this.sent++; ws.send(b); }
    }, 16));
  }
  /** A licence test, driven the way it is meant. */ private exam: Examiner | null = null; private hands = new Hands(); private own = noControls();
  private sit(x: Examiner): Controls { const u = this.own, c = x.race.cars[0]!; show(x, u, 16); if (x.course) u.steer = this.hands.move(c, "stick", u.steer, u.throttle, u.brake, 0.8, 0.016); return u; }
  private read(m: ServerMsg): void {
    this.heard.push(m.type); if (m.type === "hello") { this.you = m.you; this.token = m.token; this.pace = m.pace ?? 1; } else if (m.type === "profile") { this.you = m.you; if (m.token) this.token = m.token; } else if (m.type === "lobby") this.lobby = m.lobby; else if (m.type === "result") this.result = m; else if (m.type === "error") this.errors.push(m.text); else if (m.type === "pong") this.pings.push(performance.now() - m.t); else if (m.type === "events") this.events.push(...(m.list as RaceEvent[]));
    else if (m.type === "race") { this.race = m; this.result = null; const t = getTrack(m.track), T = testOf(m.exam ?? ""), r = new Race(t, T ? { ...raceOf(T, m.racers[0]!, START_DELAY).cfg, steward: false } : { car: m.car, laps: m.laps, seed: 1, mode: "race", damage: m.damage, wet: m.wet, rolling: rollingStart(t), steward: false, noContact: !m.contact, stops: m.stops }, m.racers.map((x) => ({ id: x.id, name: x.name, num: x.num, look: 0, ...(x.ai ? { ai: { skill: 0.5, nerve: 0.5, steady: 0.5 } } : {}) })), getLine(t, m.car, m.wet, T && T.kind !== "traffic" ? "practice" : "race")); this.exam = T ? new Examiner(T, r) : null; m.racers.forEach((x, i) => Object.assign(r.assists[i]!, x.assists)); this.P = new Predictor(r, m.you, m.waits); this.P.pace = this.pace; this.say({ type: "loaded" }); }
  }
  say(m: ClientMsg): void { this.ws.send(JSON.stringify(m)); }
  /** Waits for something to become true; `null` in the answer means the time was up. */
  async until<T>(f: () => T, what: string, ms = 8000): Promise<NonNullable<T>> { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw new Error(`${this.name} waited ${ms / 1000} s for ${what}${this.errors.length ? `. The server said: ${this.errors.at(-1)}` : ""}`); if (this.closed) throw new Error(`${this.name} lost the connection while waiting for ${what}${this.errors.length ? `: ${this.errors.at(-1)}` : ""}`); await new Promise((r) => setTimeout(r, 25)); } }
  get row() { return this.result?.rows.find((r) => r.id === this.you?.id); }
  /** What happened to this car, in one line, for a test that wants to know why it did not finish. */
  story(): string { const i = this.race?.you ?? -1, f = (x: number) => x.toFixed(1); return `${this.name}: ${this.events.filter((e) => "car" in e && (e.car === i || (e.type === "hit" && e.other === i)) && ["hit", "out", "dq", "penalty"].includes(e.type)).slice(-9).map((e) => `${f(e.t)} s ${e.type}${e.type === "hit" ? ` ${f(e.dv)} m/s by ${e.other < 0 ? "the wall" : `car ${e.car === i ? e.other : e.car}`}` : ""}`).join(", ") || "nothing"}. Longest wait for a state ${f(Math.max(0, ...this.gaps))} s, inputs early by ${f(at(this.margins, 0.05) / 0.24)} ms at worst`; }
  stop(): void { for (const t of this.timers) clearInterval(t); this.ws.close(); }
}
export const lobbyFor = (o: Partial<LobbySettings>): LobbySettings => ({ track: "proving-oval", car: "stock", laps: 1, wet: false, bots: 0, botSkill: 0.4, damage: 1, contact: true, stops: 0, safetyCar: false, event: false, rounds: 1, minTier: 0, ...o });
/** Two players meet in a private lobby and drive a race to the end. */
export async function meet(url: string, o: Partial<LobbySettings> = {}, names: [string, string] = ["Ann", "Boris"]): Promise<[Driver, Driver]> {
  const a = new Driver(url, names[0]), b = new Driver(url, names[1]); await a.until(() => a.you, "an answer"); await b.until(() => b.you, "an answer"); a.say({ type: "create", settings: lobbyFor(o) }); const code = await a.until(() => a.lobby?.code, "a lobby"); b.say({ type: "join", code }); await b.until(() => b.lobby, "the way in"); b.say({ type: "ready", on: true }); await a.until(() => a.lobby!.members.find((m) => m.id === b.you!.id)?.ready, "the other one to be ready"); a.say({ type: "start" });
  await Promise.all([a, b].map((d) => d.until(() => d.race, "the start", 12000))); await Promise.all([a, b].map((d) => d.until(() => d.result, "the result", 200000))); return [a, b];
}
