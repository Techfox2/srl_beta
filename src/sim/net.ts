/** What travels between client and server while cars are moving: inputs one way, the state of every car the other. */
import type { Licence, Verdict } from "./licence.ts";
import { clamp, len3 } from "./math.ts";
import { rail } from "./pace.ts";
import type { Race } from "./race.ts";
import { locate, type TimeOfDay, type TrackSpec } from "./track.ts";
import { DT, type Assists, type Controls } from "./vehicle.ts";

export const PROTOCOL = 9;
/** Inputs are sampled every 4 physics ticks (60 Hz); snapshots go out every 12 (20 Hz). */
export const GROUP = 4, SNAP = 12;
/** Seconds between the moment everybody is there and the lights, while the cars arrive. */
export const START_DELAY = 5.2;
export const groupOf = (tick: number): number => Math.floor(tick / GROUP);

const flags = (u: Controls): number => (u.boost ? 1 : 0) | (u.up ? 2 : 0) | (u.down ? 4 : 0) | ((u.pit & 3) << 4);
/** Rounds controls to what the wire can carry, so both ends simulate the same thing. */
export const quantize = (u: Controls): Controls => ({ steer: Math.round(clamp(u.steer, -1, 1) * 32767) / 32767, throttle: Math.round(clamp(u.throttle, 0, 1) * 255) / 255, brake: Math.round(clamp(u.brake, 0, 1) * 255) / 255, hand: u.hand > 0.5 ? 1 : 0, boost: !!u.boost, up: !!u.up, down: !!u.down, pit: u.pit & 3 });
const putCtl = (d: DataView, o: number, u: Controls): number => { d.setInt16(o, Math.round(u.steer * 32767)); d.setUint8(o + 2, Math.round(u.throttle * 255)); d.setUint8(o + 3, Math.round(u.brake * 255)); d.setUint8(o + 4, flags(u) | (u.hand > 0.5 ? 8 : 0)); return o + 5; };
const getCtl = (d: DataView, o: number): Controls => { const f = d.getUint8(o + 4); return { steer: clamp(d.getInt16(o) / 32767, -1, 1), throttle: d.getUint8(o + 2) / 255, brake: d.getUint8(o + 3) / 255, hand: f & 8 ? 1 : 0, boost: !!(f & 1), up: !!(f & 2), down: !!(f & 4), pit: (f >> 4) & 3 }; };

export function encodeInputs(first: number, list: readonly Controls[]): Uint8Array<ArrayBuffer> { const n = Math.min(255, list.length), b = new Uint8Array(6 + n * 5), d = new DataView(b.buffer); d.setUint8(0, 1); d.setUint32(1, first); d.setUint8(5, n); let o = 6; for (let i = 0; i < n; i++) o = putCtl(d, o, list[i]!); return b; }
export function decodeInputs(b: Uint8Array): { first: number; list: Controls[] } | null { if (b.length < 6 || b[0] !== 1 || b.length !== 6 + b[5]! * 5) return null; const d = new DataView(b.buffer, b.byteOffset, b.byteLength), list: Controls[] = []; for (let i = 0; i < b[5]!; i++) list.push(getCtl(d, 6 + i * 5)); return { first: d.getUint32(1), list }; }

const HEAD = 24, CAR = 30 * 4 + 1 + 5 + 16 + 14 + 38 + 11 + 6, PACE = 18;
const PHASE = ["grid", "lights", "run", "done"] as const;
/** The whole race at one tick. The last two header bytes are filled in per receiver: how early their inputs arrive. */
export function encodeSnapshot(r: Race): Uint8Array<ArrayBuffer> {
  const n = r.cars.length, b = new Uint8Array(HEAD + n * CAR + PACE), d = new DataView(b.buffer); d.setUint8(0, 2); d.setUint32(1, r.tick); d.setUint8(5, PHASE.indexOf(r.phase)); d.setFloat64(6, r.startAt); d.setFloat32(14, r.fastest); d.setUint8(18, n); d.setInt16(20, 0); let o = HEAD; const f = (v: number) => { d.setFloat32(o, v); o += 4; }, u8 = (v: number) => { d.setUint8(o, clamp(Math.round(v), 0, 255)); o++; }, u16 = (v: number) => { d.setUint16(o, clamp(Math.round(v), 0, 65535)); o += 2; };
  for (let i = 0; i < n; i++) {
    const c = r.cars[i]!, s = r.st[i]!, q = r.sp[i]!, D = c.dmg; for (const v of [c.p.x, c.p.y, c.p.z, c.v.x, c.v.y, c.v.z, c.w.x, c.w.y, c.w.z, c.q.x, c.q.y, c.q.z, c.q.w, ...c.om, ...c.comp, ...c.sa, c.steer, c.rpm, c.shift, c.throttle, c.brake]) f(v); /* Reverse is -1, and a byte knows no minus. */ u8(c.gear + 1); o = putCtl(d, o, quantize(r.ctl[i]!));
    for (const v of c.temp) u16(v * 100); for (const v of c.wear) u16(v * 65535); f(q.charge); f(q.energy); f(q.timer); u8(q.count); u8((q.ready ? 1 : 0) | (q.active ? 2 : 0) | (q.held ? 4 : 0));
    f(s.prog); f(s.lapStart); f(s.last); f(s.best); f(s.finished); f(s.ghostUntil); f(s.penalty); f(s.blame); u8(s.lap); u8(s.pos); u8(s.offs); u8((s.out ? 1 : 0) | (s.dq ? 2 : 0) | (s.valid ? 4 : 0) | (r.ghost[i] ? 8 : 0) | (c.wreck ? 16 : 0)); u16(Math.max(0, s.touchedT * 20)); for (const v of [D.front, D.rear, D.left, D.right, ...D.susp, D.engine]) u8(v * 255); u8((D.wingF ? 1 : 0) | (D.wingR ? 2 : 0)); const P = s.pit; u8(P.want | (P.at << 2) | (c.tyre << 4) | (P.late ? 64 : 0)); u8(P.stops); f(P.t); u8(P.total * 10);
  }
  const C = r.pace; u8(C.phase); u8(C.calls); f(C.s); f(C.v); f(C.t); f(C.gate); return b;
}
export const snapshotTick = (b: Uint8Array): number => new DataView(b.buffer, b.byteOffset).getUint32(1);
export const stampMargin = (b: Uint8Array, ticks: number): void => new DataView(b.buffer, b.byteOffset).setInt16(20, clamp(ticks, -30000, 30000));
export const readMargin = (b: Uint8Array): number => new DataView(b.buffer, b.byteOffset).getInt16(20);
/** Where in the record of a car its controls, its place and its flags stand. */ const AT_CTL = 121, AT_PLACE = 156 + 33, AT_FLAGS = 156 + 35;
/** Puts a race exactly where the server says it was. `rest`: these cars stay where they are, and only their controls, their place and whether they are out are taken over. */
export function applySnapshot(r: Race, b: Uint8Array, rest: Uint8Array | null = null): boolean {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), n = r.cars.length; if (b[0] !== 2 || d.getUint8(18) !== n || b.length !== HEAD + n * CAR + PACE) return false; r.tick = d.getUint32(1); r.time = r.tick * DT; r.phase = PHASE[d.getUint8(5)]!; r.startAt = d.getFloat64(6); r.fastest = d.getFloat32(14); let o = HEAD; const f = () => { const v = d.getFloat32(o); o += 4; return v; }, u8 = () => d.getUint8(o++), u16 = () => { const v = d.getUint16(o); o += 2; return v; }, order = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    if (rest?.[i]) { const s = r.st[i]!, g = d.getUint8(o + AT_FLAGS); r.ctl[i] = getCtl(d, o + AT_CTL); s.pos = d.getUint8(o + AT_PLACE); s.out = !!(g & 1); s.dq = !!(g & 2); r.ghost[i] = !!(g & 8); if (s.pos >= 1 && s.pos <= n) order[s.pos - 1] = i; o += CAR; continue; }
    const c = r.cars[i]!, s = r.st[i]!, q = r.sp[i]!, D = c.dmg; c.p.x = f(); c.p.y = f(); c.p.z = f(); c.v.x = f(); c.v.y = f(); c.v.z = f(); c.w.x = f(); c.w.y = f(); c.w.z = f(); c.q.x = f(); c.q.y = f(); c.q.z = f(); c.q.w = f(); for (const a of [c.om, c.comp, c.sa]) for (let k = 0; k < 4; k++) a[k] = f(); c.steer = f(); c.rpm = f(); c.shift = f(); c.throttle = f(); c.brake = f(); c.gear = u8() - 1; r.ctl[i] = getCtl(d, o); o += 5;
    for (let k = 0; k < 4; k++) c.temp[k] = u16() / 100; for (let k = 0; k < 4; k++) c.wear[k] = u16() / 65535; q.charge = f(); q.energy = f(); q.timer = f(); q.count = u8(); const qf = u8(); q.ready = !!(qf & 1); q.active = !!(qf & 2); q.held = !!(qf & 4);
    s.prog = f(); s.lapStart = f(); s.last = f(); const best = f(); s.best = best > 1e20 ? Infinity : best; s.finished = f(); s.ghostUntil = f(); s.penalty = f(); s.blame = f(); s.lap = u8(); s.pos = u8(); s.offs = u8(); const sf = u8(); s.out = !!(sf & 1); s.dq = !!(sf & 2); s.valid = !!(sf & 4); r.ghost[i] = !!(sf & 8); c.wreck = !!(sf & 16); s.touchedT = u16() / 20; D.front = u8() / 255; D.rear = u8() / 255; D.left = u8() / 255; D.right = u8() / 255; for (let k = 0; k < 4; k++) D.susp[k] = u8() / 255; D.engine = u8() / 255; const w = u8(); D.wingF = !!(w & 1); D.wingR = !!(w & 2); const P = s.pit, pf = u8(); P.want = pf & 3; P.at = (pf >> 2) & 3; c.tyre = Math.min(2, (pf >> 4) & 3); P.late = !!(pf & 64); P.stops = u8(); P.t = f(); P.total = u8() / 10;
    locate(r.track, c.p.x, c.p.z, c.loc); s.lastS = c.loc.s; c.speed = len3(c.v.x, c.v.y, c.v.z); if (s.pos >= 1 && s.pos <= n) order[s.pos - 1] = i;
  }
  const C = r.pace; C.phase = u8(); C.calls = u8(); C.s = f(); C.v = f(); C.t = f(); C.gate = f(); if (r.safety && C.phase) rail(r.safety, r.track, r.line, C);
  for (let i = 0; i < n; i++) if (order[i] === undefined) return true; r.order = order; return true;
}

// --- Messages ----------------------------------------------------------------------------------------
export interface Paint { a: string; b: string; c: string; pattern: number; helmet: string; helmet2: string; finish?: number; /** Helmet pattern and visor coating. */ design?: number; visor?: number; /** Which body, by class. */ bodies?: Record<string, number> }
export interface LobbySettings { track: TrackSpec | string; car: string; laps: number; wet: boolean; /** Light to race in, if not the circuit's own. */ time?: TimeOfDay; bots: number; botSkill: number; damage: number; contact: boolean; /** Pit stops everyone has to make. */ stops: number; /** A safety car comes out after crashes. */ safetyCar: boolean; /** Esports: fixed driving help, no bots, points over several races. */ event: boolean; rounds: number; /** Lowest rank tier allowed in, 0..5 (events). */ minTier: number }
export interface Member { id: string; name: string; num: number; paint: Paint; ready: boolean; spectator: boolean; host: boolean; level: number; /** The letter on the licence, 0 for none, and the penalty points on it. */ letter: number; pen: number; tier: number; points: number; here: boolean }
export interface LobbyState { code: string; kind: "private" | "public" | "ranked" | "exam"; settings: LobbySettings; members: Member[]; round: number; racing: boolean; log: { at: number; name: string; text: string }[] }
export interface Racer { id: string; name: string; num: number; paint: Paint | null; look: number; ai: boolean; assists: Assists }
export interface RaceStart { type: "race"; id: string; kind: LobbyState["kind"]; track: TrackSpec | string; car: string; laps: number; wet: boolean; time?: TimeOfDay; damage: number; contact: boolean; stops: number; safetyCar: boolean; racers: Racer[]; /** Your car, or -1 to watch. */ you: number; round: number; rounds: number; /** A licence test: which one. */ exam?: string; /** The server goes no further than the driver's inputs, so a slow line holds the race up instead of spoiling it. */ waits?: boolean; /** Nobody else is in it, so it stands still while its driver has the menu open. */ alone?: boolean }
export interface ResultRow { car: number; id: string; name: string; pos: number; total: number; /** Finished so many laps down. */ down?: number; best: number; out: boolean; dq: boolean; penalty: number; points: number; faults: number; rating?: number; change?: number; tier?: number; /** What the race did to the licence. */ card?: { letter: number; pen: number; change: number; clean: boolean; up: boolean; lost: boolean }; xp?: number; note?: string }
export interface Profile { id: string; name: string; guest: boolean; level: number; xp: number; licence: Licence; /** Your own e-mail address, most of it hidden. Empty if there is none. */ mail?: string; banned: number; strikes: number; ratings: Record<string, { rating: number; tier: number; races: number; wins: number; placed: boolean }> }
export type ServerMsg =
  | { type: "hello"; protocol: number; you: Profile; token: string; online: number; queues: Record<string, number>; /** Input groups to put into one message, if not one. */ pace?: number; /** This server can send e-mails. */ mails?: boolean } | { type: "gone" } | /** A new recovery code. It is shown once and never again. */ { type: "rescue"; code: string } | { type: "sent" } | { type: "profile"; you: Profile; token?: string } | { type: "lobby"; lobby: LobbyState | null } | RaceStart
  | { type: "events"; list: unknown[]; /** Said again after a broken line, beginning with this one. */ from?: number } | { type: "result"; id: string; rows: ResultRow[]; round: number; rounds: number; standings: { id: string; name: string; points: number }[]; /** How a licence test ended. */ exam?: Verdict } | { type: "queue"; car: string; ranked: boolean; waiting: number; since: number } | { type: "unqueue" }
  | { type: "status"; online: number; queues: Record<string, number>; /** No room for another race right now. */ full?: boolean } | { type: "board"; car: string; rows: { name: string; rating: number; tier: number; races: number; wins: number }[] } | { type: "error"; text: string } | { type: "note"; text: string } | { type: "pong"; t: number };
export type ClientMsg =
  | { type: "hello"; protocol: number; token?: string; /** The line had dropped, and this is the same window again. */ back?: boolean; name: string; num: number; paint: Paint; assists: Assists } | { type: "register"; name: string; pass: string; mail: string } | { type: "login"; name: string; pass: string } | /** Another e-mail address, if there is one in it, and a new recovery code. */ { type: "secure"; pass: string; mail?: string } | /** Please send me a code. */ { type: "lost"; name: string; mail: string } | /** A new password, with the recovery code or the one that was sent. */ { type: "renew"; name: string; code: string; pass: string } | { type: "logout" } | { type: "forget"; pass: string } | { type: "look"; name: string; num: number; paint: Paint; assists: Assists }
  | { type: "create"; settings: LobbySettings } | { type: "join"; code: string } | { type: "leave" } | { type: "set"; settings: LobbySettings } | { type: "ready"; on: boolean } | { type: "watch"; on: boolean } | { type: "start" } | { type: "kick"; id: string } | { type: "chat"; text: string }
  | { type: "queue"; car: string; ranked: boolean; stage: number } | { type: "unqueue" } | { type: "exam"; id: string; stage: number } | { type: "loaded" } | /** The driver has opened the menu, or closed it. */ { type: "pause"; on: boolean } | { type: "rescue" } | { type: "report"; race: string; id: string } | { type: "board"; car: string } | { type: "ping"; t: number };
/** What somebody writes to the makers of the game. It goes over `POST /api/feedback` and not over the line, so that nobody has to be in a lobby for it. */
export const ABOUT = ["idea", "broken", "good"] as const, /** Most letters. */ WORDS = 1500;
export interface Word { id: number; at: number; name: string; /** Somebody without an account. */ guest: boolean; about: (typeof ABOUT)[number]; /** What it was played on, where in the game it was, and which version. */ on: string; text: string }
export const TIERS = ["Street", "Club", "National", "International", "World", "Apex"] as const;
export const TIER_FROM = [0, 1000, 1200, 1400, 1600, 1800] as const;
export const tierOf = (rating: number): number => { let t = 0; TIER_FROM.forEach((f, i) => { if (rating >= f) t = i; }); return t; };
/** Level comes from time at the wheel and nothing else; rank never reads it. */
export const levelOf = (xp: number): number => Math.floor((-1 + Math.sqrt(1 + (8 * Math.max(0, xp)) / 300)) / 2) + 1;
export const xpFor = (level: number): number => (300 * (level - 1) * level) / 2;
