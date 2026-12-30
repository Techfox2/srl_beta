/** Everyone who is connected: who they are, which lobby they sit in, who is waiting for a race, and what a race did to their record. */
import { randomBytes } from "node:crypto";
import { leagueField, nerveOf, STAGES } from "../src/sim/career.ts";
import { CARS, cleanBodies, raceable } from "../src/sim/cars.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { afterRace, CLASSES, covers, fine, letterOf, MOST, newLicence, testOf, testsFor, classOf, verdictOf, type Licence, type Test } from "../src/sim/licence.ts";
import { clamp } from "../src/sim/math.ts";
import { levelOf, PROTOCOL, tierOf, TIERS, type ClientMsg, type LobbySettings, type LobbyState, type Paint, type Profile, type ServerMsg } from "../src/sim/net.ts";
import { meets } from "../src/sim/pro.ts";
import type { Entrant } from "../src/sim/race.ts";
import { deservesStrike, rate, shown, suspension } from "../src/sim/rating.ts";
import { cleanTrack } from "../src/sim/share.ts";
import type { TrackSpec } from "../src/sim/track.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";
import { FULL_ASSISTS, type Assists } from "../src/sim/vehicle.ts";
import { house, near } from "./address.ts";
import { former, type Store, type User } from "./db.ts";
import { Locker } from "./locker.ts";
import { Mailbox } from "./mailbox.ts";
import { Room, type Outcome, type Seat } from "./room.ts";

export interface Wire { send(m: string | Uint8Array): void; close(): void; ip: string }
interface Client { wire: Wire; id: string; name: string; num: number; paint: Paint; assists: Assists; user: User | null; token: string; lobby: Lobby | null; room: Room | null; queue: { car: string; ranked: boolean; since: number } | null; ready: boolean; spectator: boolean; hello: boolean; /** Kept in the database for accounts. Guests lose it with the day. */ licence: Licence; points: number; busy: boolean; chats: () => boolean; /** New tracks of their own. */ roads: () => boolean; heard: number }
interface Lobby { code: string; kind: LobbyState["kind"]; settings: LobbySettings; members: Client[]; host: string; /** A host whose line broke. They have the lobby again as soon as they are back. */ claim?: string; room: Room | null; round: number; log: LobbyState["log"]; points: Map<string, { name: string; points: number }>; /** Something changed that the members do not know yet. */ news: boolean; toldAt: number }
/** A bucket with a hole: `burst` at once, `flow` a second for good. */
const tap = (burst: number, flow: number) => { let n = 0, at = Date.now(); return (): boolean => { const t = Date.now(); n = Math.max(0, n - ((t - at) / 1000) * flow) + 1; at = t; if (n <= burst) return true; n = burst; return false; }; };
const HEX = /^#[0-9a-f]{6}$/i, PAINT: Paint = { a: "#101219", b: "#75e8f1", c: "#d35faa", pattern: 2, helmet: "#fcf551", helmet2: "#d35faa" };
/** Names nobody may carry. */
const LEAGUE = /steward|srl/i;
export const cleanName = (s: unknown): string => (typeof s === "string" ? s : "").normalize("NFKC").replace(/[^\p{L}\p{N} ._'-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 20);
/** An address somebody could have. Whether they have it, only a letter could tell. */
export const cleanMail = (s: unknown): string => { const m = (typeof s === "string" ? s : "").trim(); return m.length <= 254 && /^[^\s@<>"(),;:\\]{1,64}@[^\s@<>"(),;:\\]+\.[^\s@.<>"(),;:\\]{2,}$/.test(m) ? m : ""; };
const guestName = (s: unknown): string => { const n = cleanName(s); return LEAGUE.test(n) ? "" : n; };
const cleanPaint = (p: unknown): Paint => { const q = (p ?? {}) as Partial<Paint>, h = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v) ? v : d); return { a: h(q.a, PAINT.a), b: h(q.b, PAINT.b), c: h(q.c, PAINT.c), pattern: clamp(Math.floor(Number(q.pattern)) || 0, 0, 7), helmet: h(q.helmet, PAINT.helmet), helmet2: h(q.helmet2, PAINT.helmet2), finish: clamp(Math.floor(Number(q.finish)) || 0, 0, 2), design: clamp(Math.floor(Number(q.design)) || 0, 0, 7), visor: clamp(Math.floor(Number(q.visor)) || 0, 0, 4), bodies: cleanBodies(q.bodies) }; };
const n01 = (v: unknown, d: number): number => (Number.isFinite(Number(v)) ? clamp(Number(v), 0, 1) : d);
const cleanAssists = (a: unknown): Assists => { const q = (a ?? {}) as Partial<Assists>; return { abs: n01(q.abs, 1), tc: n01(q.tc, 1), stability: n01(q.stability, 0.6), auto: q.auto !== false, pit: q.pit !== false }; };
/** Fixed for event races, so nobody wins on settings. */
const EVENT_ASSISTS: Assists = { abs: 1, tc: 0.5, stability: 0.3, auto: true, pit: false };
const LIGHT = ["dawn", "day", "dusk", "night"] as const;
/** Checking a foreign track means building it, up to a fifth of a second in which every race stands still. So the last few are remembered: changing the laps costs nothing. */
const checked = new Map<string, TrackSpec>();
function foreign(x: unknown, fresh?: () => void): TrackSpec {
  const key = JSON.stringify(x ?? null); let t = checked.get(key); if (t) return t; fresh?.(); t = cleanTrack(x);
  /* It comes back from the host in the form it was given out. */ for (const k of [key, JSON.stringify(t)]) checked.set(k, t); while (checked.size > 16) checked.delete(checked.keys().next().value!); return t;
}
/** `fresh` runs before a track that nobody has checked yet, and may refuse it. */
export function cleanSettings(x: unknown, fresh?: () => void): LobbySettings {
  const s = (x ?? {}) as Partial<LobbySettings>, i = (v: unknown, a: number, b: number, d: number) => (Number.isFinite(Number(v)) ? clamp(Math.round(Number(v)), a, b) : d); let track: LobbySettings["track"]; if (typeof s.track === "string") { if (!BUILT_IN.some((t) => t.id === s.track)) throw new Error("That circuit does not exist here."); track = s.track; } else track = foreign(s.track, fresh); const event = !!s.event;
  const time = LIGHT.find((x) => x === s.time);
  return { track, car: typeof s.car === "string" && raceable(s.car) ? s.car : "gt", laps: i(s.laps, 1, 60, 5), wet: !!s.wet, ...(time && !s.wet ? { time } : {}), bots: event ? 0 : i(s.bots, 0, 20, 5), botSkill: n01(s.botSkill, 0.5), damage: event ? 1 : n01(s.damage, 1), contact: event || s.contact !== false, stops: i(s.stops, 0, 3, 0), safetyCar: s.safetyCar !== false, event, rounds: event ? i(s.rounds, 1, 12, 3) : 1, minTier: event ? i(s.minTier, 0, 5, 0) : 0 };
}
/** May a page from this origin open a connection? Programs without a browser name none. */
export const welcome = (origin: string | null | undefined, hosts: unknown[], listed: string[]): boolean => { if (!origin) return true; try { const u = new URL(origin); return hosts.includes(u.host) || listed.some((x) => x.replace(/\/$/, "") === u.origin) || /^(localhost|127\.0\.0\.1)$/.test(u.hostname); } catch { return false; } };
/** With so many penalty points you race against others like you. */ const ROUGH = 8;
/** Longest message: the largest track there can be, and room to spare. */ const MOST_BYTES = 64 * 1024;
const MAX_CARS = 21, PUBLIC = 12, FULL = "The server is full right now. Try again when a race has finished.";
/** So many lines from one address: as many as fit into one lobby. */ const HOUSE = 40, CROWD = "Too many players from your address are here already.";
/** Whoever has not even said hello after so long, ms, is no player. */ const MUTE = 10e3;
export class Hub {
  /** Most cars the physics carries at once over all races, and most people connected at once. */ cars = 168; people = 400; /** Input groups a client puts into one message. */ pace = 1; /** Sends an e-mail, on servers that can. */ post: ((to: string, subject: string, text: string) => Promise<unknown>) | null = null;
  readonly store: Store; readonly locker: Locker; readonly mailbox: Mailbox; readonly clients = new Set<Client>(); private lobbies = new Map<string, Lobby>(); readonly rooms = new Set<Room>(); private tries = new Map<string, { n: number; at: number }>(); private recent = new Map<string, Outcome>(); /** Seconds before a public race starts with rivals filling in, and before a ranked one starts short-handed. */ patience = 20; private matchAt = 0; private newsAt = 0; private tidyAt = 0; private boards = new Map<string, { at: number; rows: ReturnType<Store["board"]> }>(); private guests = new Map<string, { id: string; licence: Licence; at: number }>();
  constructor(store: Store) { this.store = store; this.locker = new Locker(store); this.mailbox = new Mailbox(store); }

  /** One address may not fill the server: it gets the seats of one lobby, and never more than half of all. */
  private crowded(ip: string): boolean { if (near(ip)) return false; let n = 0; for (const o of this.clients) if (o.wire.ip === ip) n++; return n >= Math.min(HOUSE, Math.ceil(this.people / 2)); }
  /** May they send one more track that nobody has checked yet? Counted per address: whoever hangs up and dials again has not waited. */ private readonly roads = new Map<string, () => boolean>();
  private road(c: Client): boolean { const ip = c.wire.ip; if (near(ip)) return c.roads(); let t = this.roads.get(ip); if (!t) { if (this.roads.size > 1000) this.roads.clear(); this.roads.set(ip, (t = tap(4, 0.2))); } return t(); }
  connect(wire: Wire): { message(d: string | Uint8Array): void; close(): void } {
    wire = { ...wire, ip: house(wire.ip) };
    const c: Client = { wire, id: "", name: "Guest", num: 27, paint: PAINT, assists: { ...FULL_ASSISTS }, user: null, token: "", lobby: null, room: null, queue: null, ready: false, spectator: false, hello: false, licence: newLicence(), points: 0, busy: false, chats: tap(5, 0.7), roads: tap(4, 0.2), heard: Date.now() }, says = tap(80, 20), drives = tap(400, 130); const no = this.clients.size >= this.people ? FULL : this.crowded(wire.ip) ? CROWD : ""; if (no) { this.to(c, { type: "error", text: no }); wire.close(); return { message: () => undefined, close: () => undefined }; } this.clients.add(c);
    return { message: (d) => { if (c.hello) c.heard = Date.now(); if (d.length > MOST_BYTES) { wire.close(); return; } if (typeof d !== "string") { if (!drives()) wire.close(); else if (c.room) c.room.input(c.id, d); return; } if (!says()) { wire.close(); return; } let m: ClientMsg; try { m = JSON.parse(d) as ClientMsg; if (!m || typeof m !== "object") return; } catch { return; } Promise.resolve().then(() => this.handle(c, m)).catch((e: Error) => this.to(c, { type: "error", text: e.message })); }, close: () => this.gone(c) };
  }
  private to(c: Client, m: ServerMsg | Uint8Array): void { c.wire.send(m instanceof Uint8Array ? m : JSON.stringify(m)); }
  private profile(c: Client): Profile { return c.user ? this.store.profile(c.user) : { id: c.id, name: c.name, guest: true, level: 1, xp: 0, licence: c.licence, banned: 0, strikes: 0, ratings: {} }; }
  private waiting(): Record<string, number> { const q: Record<string, number> = {}; for (const c of this.clients) if (c.queue) { const k = `${c.queue.car}/${c.queue.ranked ? "ranked" : "open"}`; q[k] = (q[k] ?? 0) + 1; } return q; }
  private signIn(c: Client, u: User): void { /* Their line broke while the password was checked. Nobody else is sent away for that. */ if (!this.clients.has(c)) throw new Error("The line is gone."); for (const o of this.clients) if (o !== c && o.user?.id === u.id) { this.to(o, { type: "error", text: "You signed in somewhere else." }); this.shut(o); } c.user = this.store.forgive(u); c.licence = this.store.licence(u.id); c.id = `u${u.id}`; c.name = u.name; }
  /** Hangs up. */
  private shut(c: Client): void { this.gone(c); c.wire.close(); }
  private throttle(key: string): void { const now = Date.now(), t = this.tries.get(key) ?? { n: 0, at: now }; if (now - t.at > 600e3) { t.n = 0; t.at = now; } if (++t.n > 12) throw new Error("Too many tries. Wait ten minutes."); this.tries.set(key, t); }

  private async handle(c: Client, m: ClientMsg): Promise<void> {
    if (m.type === "ping") { this.to(c, { type: "pong", t: Number(m.t) }); return; }
    if (m.type === "hello") {
      if (c.hello) return; if (m.protocol !== PROTOCOL) { this.to(c, { type: "error", text: "Your game is out of date. Reload the page." }); /* Without this, the old copy would wait for an answer and then say there is none. */ this.shut(c); return; } c.hello = true; c.name = guestName(m.name) || "Guest"; c.num = clamp(Math.round(Number(m.num)) || 27, 1, 99); c.paint = cleanPaint(m.paint); c.assists = cleanAssists(m.assists); const tok = typeof m.token === "string" ? m.token.slice(0, 80) : "", u = tok ? this.store.byToken(tok) : null; if (u) { this.signIn(c, u); c.token = tok; } else { const g = this.guests.get(tok), old = g && [...this.clients].find((o) => o !== c && o.id === g.id); /* A line can be dead for a while before anybody here notices. Two windows of one browser, on the other hand, are two guests. */ if (old && m.back === true) this.shut(old); if (g && (!old || m.back === true)) { c.id = g.id; c.licence = g.licence; c.token = tok; } else { c.id = `g${randomBytes(6).toString("hex")}`; c.token = `g.${randomBytes(18).toString("base64url")}`; this.guests.set(c.token, { id: c.id, licence: c.licence, at: Date.now() }); } }
      this.to(c, { type: "hello", protocol: PROTOCOL, you: this.profile(c), token: c.token, online: this.clients.size, queues: this.waiting(), ...(this.pace > 1 ? { pace: this.pace } : {}), ...(this.post ? { mails: true } : {}) }); /* A licence test waits for the window it began in. Whoever comes from another one has given it up. */ if (m.back !== true) for (const r of this.rooms) if (r.s.exam && r.has(c.id)) r.drop(c.id, true); const live = [...this.rooms].reverse().find((r) => !r.over && r.has(c.id)); if (!live && m.back === true && c.user) { const v = this.verdicts.get(c.user.id); if (v && Date.now() - v.at < 60e3) this.to(c, v.m); } if (live) { c.room = live; const l = [...this.lobbies.values()].find((x) => x.room === live); if (l && !l.members.includes(c)) { l.members = l.members.filter((x) => x.id !== c.id); l.members.push(c); c.lobby = l; this.reclaim(c, l); this.tell(l); } live.resume(this.seat(c)); } return;
    }
    if (!c.hello) return;
    /* When the password has been checked, they are somebody else. A lobby would then have a host who no longer exists. */ if (c.busy && (m.type === "create" || m.type === "join" || m.type === "queue" || m.type === "exam")) throw new Error("One moment. Your password is still being checked.");
    switch (m.type) {
      case "register": case "login": {
        if (c.busy) return; c.busy = true; try { const name = cleanName(m.name), pass = typeof m.pass === "string" ? m.pass : ""; if (c.lobby || c.queue || c.room) throw new Error("Leave the lobby first."); if (name.length < 2) throw new Error("Pick a name of two letters or more."); if (pass.length < 8 || pass.length > 200) throw new Error("Use a password of eight characters or more."); this.throttle(`ip:${c.wire.ip}`); if (m.type === "login") this.throttle(`n:${name.toLowerCase()}`); if (LEAGUE.test(name)) throw new Error("That name belongs to the league."); const mail = m.type === "register" ? cleanMail(m.mail) : ""; if (m.type === "register" && !mail) throw new Error("That is not an e-mail address."); const u = m.type === "register" ? await this.store.register(name, pass) : await this.store.login(name, pass); if (mail) this.store.setMail(u.id, mail); this.signIn(c, u); c.token = this.store.issue(u.id); this.to(c, { type: "profile", you: this.profile(c), token: c.token }); if (mail) this.to(c, { type: "rescue", code: this.store.rescue(u.id) }); } finally { c.busy = false; } break;
      }
      case "secure": { if (!c.user || c.busy) break; c.busy = true; try { this.throttle(`ip:${c.wire.ip}`); if (!(await this.store.checks(c.user.id, typeof m.pass === "string" ? m.pass.slice(0, 200) : ""))) throw new Error("That is not the password of this account."); if (m.mail !== undefined && m.mail !== "") { const mail = cleanMail(m.mail); if (!mail) throw new Error("That is not an e-mail address."); this.store.setMail(c.user.id, mail); } this.to(c, { type: "profile", you: this.profile(c) }); this.to(c, { type: "rescue", code: this.store.rescue(c.user.id) }); } finally { c.busy = false; } break; }
      case "lost": {
        if (!this.post) throw new Error("This server can't send e-mails yet. Your recovery code works."); if (c.busy) break; this.throttle(`ip:${c.wire.ip}`); const name = cleanName(m.name), mail = cleanMail(m.mail); this.throttle(`m:${name.toLowerCase()}`); const u = this.store.byName(name);
        /* Whether there is such an account is nobody's business, so the answer is always the same, and it doesn't wait for the letter. */ if (u && mail && this.store.mail(u.id).toLowerCase() === mail.toLowerCase()) void this.post(this.store.mail(u.id), "Your code for the SRL", `Hello ${u.name},\n\nyour code is ${this.store.oneTime(u.id)}. It is good for half an hour. Type it into the game under Racing licence, together with a new password.\n\nIf that wasn't you, there is nothing to do. Your password stays as it is.\n\nThe Steward`).catch((e: Error) => console.error("mail", e.message)); this.to(c, { type: "sent" }); break;
      }
      case "renew": { if (c.busy) break; c.busy = true; try { const name = cleanName(m.name), pass = typeof m.pass === "string" ? m.pass : ""; if (c.lobby || c.queue || c.room) throw new Error("Leave the lobby first."); if (pass.length < 8 || pass.length > 200) throw new Error("Use a password of eight characters or more."); this.throttle(`ip:${c.wire.ip}`); this.throttle(`n:${name.toLowerCase()}`); const u = await this.store.renew(name, typeof m.code === "string" ? m.code.slice(0, 60) : "", pass); this.signIn(c, u); c.token = this.store.issue(u.id); this.to(c, { type: "profile", you: this.profile(c), token: c.token }); this.to(c, { type: "rescue", code: this.store.rescue(u.id) }); } finally { c.busy = false; } break; }
      case "logout": { if (c.user) this.store.revoke(c.token); this.leave(c); this.shut(c); break; }
      case "forget": { if (!c.user || c.busy) break; c.busy = true; try { if (c.lobby || c.queue || c.room) throw new Error("Leave the lobby first."); this.throttle(`ip:${c.wire.ip}`); await this.store.forget(c.user.id, typeof m.pass === "string" ? m.pass.slice(0, 200) : ""); this.boards.clear(); this.verdicts.delete(c.user.id); this.to(c, { type: "gone" }); this.shut(c); } finally { c.busy = false; } break; }
      case "look": { if (!c.user) c.name = guestName(m.name) || c.name; c.num = clamp(Math.round(Number(m.num)) || 27, 1, 99); c.paint = cleanPaint(m.paint); c.assists = cleanAssists(m.assists); if (c.lobby) this.tell(c.lobby); break; }
      case "create": { const s = this.wish(c, m.settings); this.leave(c); const l: Lobby = { code: this.code(), kind: "private", settings: s, members: [], host: c.id, room: null, round: 0, log: [], points: new Map(), news: false, toldAt: 0 }; this.lobbies.set(l.code, l); this.enter(c, l); break; }
      case "join": { const l = this.lobbies.get(String(m.code).trim().toUpperCase()); if (!l || l.kind !== "private") throw new Error("No lobby with that code."); /* The code of the lobby they are in. Leaving it first would close it behind the last one. */ if (l === c.lobby) { this.tell(l); break; } if (l.members.length >= 40) throw new Error("That lobby is full."); this.leave(c); this.enter(c, l); break; }
      case "leave": this.leave(c); break;
      case "set": { const l = this.host(c); if (l.room) throw new Error("Wait until the race is over."); l.settings = this.wish(c, m.settings); l.round = 0; l.points.clear(); for (const q of l.members) q.ready = false; this.tell(l); break; }
      case "ready": if (c.lobby) { c.ready = !!m.on; this.tell(c.lobby); } break;
      case "watch": if (c.lobby && !c.lobby.room) { c.spectator = !!m.on; this.tell(c.lobby); } break;
      case "chat": { if (!c.lobby) break; const t = (typeof m.text === "string" ? m.text : "").replace(/\p{C}/gu, "").trim().slice(0, 200); if (!t) break; if (!c.chats()) throw new Error("Not so fast. Give the others a moment to read."); c.lobby.log.push({ at: Date.now(), name: c.name, text: t }); c.lobby.log.splice(0, Math.max(0, c.lobby.log.length - 40)); this.tell(c.lobby); break; }
      case "kick": { const l = this.host(c), q = l.members.find((x) => x.id === m.id); if (q && q !== c) { this.leave(q); this.to(q, { type: "error", text: "The host removed you from the lobby." }); } break; }
      case "start": { const l = this.host(c); if (l.room) break; const s = l.settings, on = l.members.filter((x) => !x.spectator); if (!on.length) throw new Error("Nobody is racing."); if (s.event) { if (on.length < 2) throw new Error("An event needs two drivers or more."); const low = on.find((x) => this.tier(x, s.car) < s.minTier); if (low) throw new Error(`${low.name} is below ${TIERS[s.minTier]}.`); } if (on.some((x) => !x.ready && x !== c)) throw new Error("Not everyone is ready."); this.begin(l); break; }
      case "queue": this.enqueue(c, m.car, !!m.ranked, Number(m.stage)); break;
      case "exam": this.examine(c, String(m.id), Number(m.stage)); break;
      case "unqueue": c.queue = null; this.to(c, { type: "unqueue" }); break;
      case "loaded": c.room?.ready(c.id); break;
      case "pause": c.room?.pause(c.id, m.on === true); break;
      case "rescue": c.room?.rescue(c.id); break;
      case "report": this.report(c, String(m.race), String(m.id)); break;
      case "board": if (typeof m.car === "string" && Object.hasOwn(CARS, m.car)) this.to(c, { type: "board", car: m.car, rows: this.board(m.car) }); break;
    }
  }
  /** Everyone may ask for the table, so it is worked out at most every ten seconds. */
  private board(car: string): ReturnType<Store["board"]> { let b = this.boards.get(car); if (!b || Date.now() - b.at > 10e3) this.boards.set(car, (b = { at: Date.now(), rows: this.store.board(car) })); return b.rows; }
  /** What a host asks for, checked. */
  private wish(c: Client, x: unknown): LobbySettings { return cleanSettings(x, () => { if (!this.road(c)) throw new Error("That is a lot of new tracks at once. Wait a few seconds."); }); }
  private host(c: Client): Lobby { if (!c.lobby || c.lobby.host !== c.id || c.lobby.kind !== "private") throw new Error("Only the host can do that."); return c.lobby; }
  private code(): string { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; for (;;) { const s = [...randomBytes(5)].map((b) => A[b % 32]).join(""); if (!this.lobbies.has(s)) return s; } }
  private tier(c: Client, car: string): number { return c.user ? this.store.tier(c.user.id, shown(this.store.skill(c.user.id, car))) : 0; }
  private enter(c: Client, l: Lobby): void { c.queue = null; c.lobby = l; c.ready = false; c.spectator = l.members.filter((x) => !x.spectator).length >= MAX_CARS; l.members.push(c); this.reclaim(c, l); this.tell(l); }
  /** Whoever opened the lobby and only lost the line is its host again. Somebody who comes into a lobby that everybody has left looks after it until then. */
  private reclaim(c: Client, l: Lobby): void { if (l.claim === c.id) { l.host = c.id; delete l.claim; } else if (l.kind === "private" && !l.members.some((x) => x.id === l.host)) l.host = c.id; }
  private state(l: Lobby): LobbyState { return { code: l.kind === "private" ? l.code : "", kind: l.kind, settings: l.settings, round: l.round, racing: !!l.room, log: l.log, members: l.members.map((x) => ({ id: x.id, name: x.name, num: x.num, paint: x.paint, ready: x.ready, spectator: x.spectator, host: x.id === l.host, level: x.user ? levelOf(x.user.xp) : 1, letter: letterOf(x.licence), pen: x.licence.pen, tier: this.tier(x, l.settings.car), points: l.points.get(x.id)?.points ?? 0, here: this.clients.has(x) })) }; }
  /** Everyone in the lobby gets the new state with the next heartbeat, however often it changed until then. */
  private tell(l: Lobby): void { l.news = true; }
  private spread(now: number): void { for (const l of this.lobbies.values()) if (l.news && now - l.toldAt > 100) { l.news = false; l.toldAt = now; const s = this.state(l); for (const c of l.members) this.to(c, { type: "lobby", lobby: s }); } }
  /** `lost`: the line broke. Then the car waits, otherwise it is given up. */
  private leave(c: Client, lost = false): void { const l = c.lobby; if (c.room) { c.room.drop(c.id, !lost); c.room = null; } if (!l) return; c.lobby = null; l.members = l.members.filter((x) => x !== c); this.to(c, { type: "lobby", lobby: null }); if (lost && l.host === c.id) l.claim ??= c.id; if (!l.members.length) { if (!l.room) this.lobbies.delete(l.code); return; } if (l.host === c.id) l.host = l.members[0]!.id; this.tell(l); }
  private gone(c: Client): void { if (!this.clients.delete(c)) return; c.queue = null; this.leave(c, true); }

  // --- Public races -----------------------------------------------------------------------------------
  private enqueue(c: Client, car: string, ranked: boolean, stage: number): void {
    if (typeof car !== "string" || !Object.hasOwn(CARS, car)) return; if (c.lobby || c.room) throw new Error("Leave the lobby first."); const u = c.user ? (c.user = this.store.byId(c.user.id)!) : null, L = c.licence; if (u && u.ban_until > Date.now()) throw new Error(`The Steward has shut you out of public races until ${new Date(u.ban_until).toISOString().slice(0, 16).replace("T", " ")} UTC. Private lobbies stay open.`); if (!u && L.held) throw new Error(`${MOST} penalty points. The Steward has shut you out of public races for now.`);
    const need = STAGES.findIndex((s) => s.rounds.some((r) => r.car === car)); if (!(stage >= need)) throw new Error("You reach that series in the career first."); if (ranked) { if (!u) throw new Error("Ranked races need an account, so your rating has somewhere to live."); if (L.held) throw new Error("Your licence is suspended. Pass a test in traffic, and you get it back."); if (!covers(L, car)) { const T = testsFor(classOf(car)); throw new Error(`Ranked needs a licence for this car. ${T.filter((t) => L.tests[t.id]).length} of ${T.length} tests are done.`); } }
    c.queue = { car, ranked, since: Date.now() }; this.to(c, { type: "queue", car, ranked, waiting: this.waiting()[`${car}/${ranked ? "ranked" : "open"}`]!, since: c.queue.since });
  }
  private match(): void {
    const groups = new Map<string, Client[]>(); for (const c of this.clients) if (c.queue) { const k = `${c.queue.car}/${c.queue.ranked}/${c.queue.ranked ? "" : c.licence.held || c.licence.pen >= ROUGH ? "rough" : "clean"}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(c); }
    for (const [k, g] of groups) {
      const [car, rk] = k.split("/") as [string, string], ranked = rk === "true", R = (c: Client) => shown(c.user ? this.store.skill(c.user.id, car) : { mu: 25, sigma: 25 / 3 }), wait = (c: Client) => (Date.now() - c.queue!.since) / 1000; g.sort((a, b) => R(b) - R(a));
      // Ranked: the gap allowed between neighbours widens as people wait.
      let i = 0; while (i < g.length) { const pack = [g[i]!]; let j = i + 1; while (j < g.length && pack.length < PUBLIC && (!ranked || R(pack.at(-1)!) - R(g[j]!) < 120 + Math.max(wait(g[j]!), wait(pack.at(-1)!)) * 14)) pack.push(g[j++]!); i = j; const longest = Math.max(...pack.map(wait)); if (this.free() >= Math.max(pack.length, ranked ? 2 : 6) && (pack.length >= PUBLIC || (longest > this.patience && pack.length >= (ranked ? 2 : 1)))) this.launch(pack, car, ranked); }
    }
  }
  private launch(pack: Client[], car: string, ranked: boolean): void {
    const rounds = meets(car), r = rounds[Math.floor(Math.random() * rounds.length)]!(); const settings: LobbySettings = { track: r.track, car, laps: r.laps, wet: !!r.wet, ...(r.time ? { time: r.time } : {}), bots: ranked ? 0 : Math.max(0, Math.min(10, this.free()) - pack.length), botSkill: 0.5, damage: 1, contact: true, stops: r.stops ?? 0, safetyCar: true, event: false, rounds: 1, minTier: 0 };
    const l: Lobby = { code: this.code(), kind: ranked ? "ranked" : "public", settings, members: [], host: "", room: null, round: 0, log: [], points: new Map(), news: false, toldAt: 0 }; this.lobbies.set(l.code, l); for (const c of pack) { c.queue = null; c.lobby = l; c.ready = true; c.spectator = false; l.members.push(c); } this.tell(l); this.begin(l);
  }

  // --- Races ------------------------------------------------------------------------------------------
  private driving(): number { let n = 0; for (const r of this.rooms) n += r.race.cars.length; return n; }
  /** Cars the server still has room for. */
  private free(): number { return Math.max(0, this.cars - this.driving()); }
  private seat(c: Client): Seat { return { id: c.id, name: c.name, num: c.num, paint: c.paint, assists: c.lobby?.settings.event ? { ...EVENT_ASSISTS, auto: c.assists.auto } : c.assists, send: (m) => this.to(c, m), alive: () => this.clients.has(c) }; }
  private begin(l: Lobby): void {
    const s = l.settings, on = l.members.filter((x) => !x.spectator).slice(0, MAX_CARS), full = Math.min(MAX_CARS, on.length + s.bots); if (full > this.free()) throw new Error(this.driving() ? FULL : `This server carries ${this.cars} cars at once. Take fewer league rivals.`); if (l.round >= s.rounds) { l.round = 0; l.points.clear(); }
    // Clean drivers start in front. In an event's later rounds the standings decide.
    if (l.kind !== "private") on.sort((a, b) => a.licence.pen - b.licence.pen || letterOf(b.licence) - letterOf(a.licence)); else if (l.round > 0) on.sort((a, b) => (l.points.get(b.id)?.points ?? 0) - (l.points.get(a.id)?.points ?? 0)); else on.sort(() => Math.random() - 0.5);
    const stage = Math.max(0, STAGES.findIndex((q) => q.rounds.some((r) => r.car === s.car))), shift = clamp(0.1 + s.botSkill * 0.9, 0, 1) - STAGES[stage]!.skill, bots: Entrant[] = leagueField(Math.floor(Math.random() * 1e9), stage, 1, 1, { name: "x", num: 0 }, 0.5).slice(1, 1 + Math.min(s.bots, MAX_CARS - on.length)).map((e, i) => ({ ...e, id: `b${i}`, ai: { ...e.ai!, skill: clamp(e.ai!.skill + shift, 0.03, 1), nerve: clamp(e.ai!.nerve + nerveOf(s.botSkill), 0.03, 1) } }));
    l.round++; const room = new Room({ kind: l.kind, track: s.track, car: s.car, laps: s.laps, wet: s.wet, time: s.time, damage: s.damage, contact: s.contact, stops: s.stops, safetyCar: s.safetyCar, seats: on.map((c) => this.seat(c)), bots, watchers: l.members.filter((x) => !on.includes(x)).map((c) => this.seat(c)), round: l.round, rounds: s.rounds, done: (o) => this.settle(l, room, o) }); l.room = room; for (const c of l.members) c.room = room; this.rooms.add(room); this.tell(l);
  }
  /** A licence test: one driver in a room of their own. The server drives along, so nobody has to be believed. */
  private examine(c: Client, id: string, stage: number): void {
    const T = testOf(id); if (!T) return; if (c.lobby || c.room || c.queue) throw new Error("Leave the lobby first."); if (!c.user) throw new Error("A licence needs an account, so that it has somewhere to live."); if (!(stage >= CLASSES.indexOf(T.cls))) throw new Error("You reach that series in the career first."); if (T.others + 1 > this.free()) throw new Error(FULL);
    const user = c.user.id, room = new Room({ kind: "exam", exam: id, track: T.track, car: T.car, laps: T.laps, wet: T.wet, ...(T.time ? { time: T.time } : {}), damage: 0, contact: true, stops: 0, safetyCar: false, seats: [this.seat(c)], bots: [], watchers: [], round: 1, rounds: 1, done: (o) => this.passed(user, T, room, o) }); c.room = room; this.rooms.add(room);
  }
  /** How the last test of an account ended, for somebody whose line broke just before they were told. */ private readonly verdicts = new Map<number, { at: number; m: ServerMsg }>();
  private passed(user: number, T: Test, room: Room, o: Outcome): void {
    this.rooms.delete(room); const v = verdictOf(o.exam!, this.store.licence(user)), c = [...this.clients].find((x) => x.user?.id === user); if (v.grade) { this.store.passed(user, T.id, v.grade); this.store.setLicence(user, v.news.licence); } if (v.why !== "gone") this.store.drove(user, o.drives.get(`u${user}`)?.seconds ?? 0);
    const m: ServerMsg = { type: "result", id: o.id, rows: [], round: 1, rounds: 1, standings: [], exam: v }; this.verdicts.delete(user); this.verdicts.set(user, { at: Date.now(), m }); if (this.verdicts.size > 200) this.verdicts.delete(this.verdicts.keys().next().value!);
    if (!c) return; if (c.room === room) c.room = null; c.user = this.store.byId(user); c.licence = v.news.licence; this.to(c, { type: "profile", you: this.profile(c) }); this.to(c, m);
  }
  /** After the flag: ratings, licences, experience, strikes. */
  private settle(l: Lobby, room: Room, o: Outcome): void {
    this.rooms.delete(room); l.room = null; const s = l.settings, people = o.rows.filter((r) => o.drives.has(r.id)), pub = l.kind !== "private", ranked = l.kind === "ranked" && people.length >= 2;
    this.recent.set(o.id, o); if (this.recent.size > 200) this.recent.delete(this.recent.keys().next().value!); const users = people.map((r) => ({ r, u: r.id.startsWith("u") ? this.store.byId(Number(r.id.slice(1))) : null }));
    if (ranked) { const P = users.filter((x) => x.u), old = P.map((x) => this.store.skill(x.u!.id, s.car)), now = rate(old, P.map((x, i) => (x.r.dq ? 900 : x.r.out ? 500 : i + 1))); P.forEach((x, i) => { this.store.setSkill(x.u!.id, s.car, now[i]!, x.r.pos === 1); x.r.rating = shown(now[i]!); x.r.change = shown(now[i]!) - shown(old[i]!); x.r.tier = tierOf(x.r.rating); }); }
    for (const { r, u } of users) {
      const d = { ...o.drives.get(r.id)!, ranked }, c = [...this.clients].find((x) => x.id === r.id), old = u ? this.store.licence(u.id) : c?.licence, xp = d.quit ? 0 : d.seconds; r.xp = Math.round(xp); if (u) this.store.drove(u.id, xp);
      if (pub && old) {
        const N = afterRace(old, d); r.card = { letter: letterOf(N.licence), pen: N.licence.pen, change: N.change, clean: N.clean, up: N.up, lost: N.lost }; if (c) c.licence = N.licence; if (!u) { const g = c && this.guests.get(c.token); if (g) g.licence = N.licence; } else this.store.setLicence(u.id, N.licence);
        if (u && deservesStrike(d, old.held)) { const n = u.strikes + 1, sec = suspension(n); this.store.strike(u.id, Date.now() + sec * 1000); r.note = `Shut out of public races for ${sec < 3600 ? `${sec / 60} minutes` : sec < 86400 ? `${sec / 3600} hour` : `${sec / 86400} day${sec > 86400 ? "s" : ""}`}.`; }
      }
      if (c) { if (u) c.user = this.store.byId(u.id); this.to(c, { type: "profile", you: this.profile(c) }); } if (r.tier !== undefined && u) r.tier = this.store.tier(u.id, r.rating!);
      const p = l.points.get(r.id) ?? { name: r.name, points: 0 }; p.points += r.points; l.points.set(r.id, p);
    }
    /* Whoever has deleted the account since the start goes into the books without a name. */ const lost = new Set(users.filter((x) => !x.u && x.r.id.startsWith("u")).map((x) => x.r.id));
    this.store.saveRace(o.id, l.kind, s.car, typeof s.track === "string" ? s.track : s.track.name, o.rows.map((r) => (lost.has(r.id) ? former(r) : r))); const table = [...l.points].map(([id, p]) => ({ id, ...p })).sort((a, b) => b.points - a.points); for (const c of l.members) { c.room = null; c.ready = false; this.to(c, { type: "result", id: o.id, rows: o.rows, round: l.round, rounds: s.rounds, standings: s.rounds > 1 ? table : [] }); }
    if (pub) { for (const c of [...l.members]) { c.lobby = null; this.to(c, { type: "lobby", lobby: null }); } l.members = []; this.lobbies.delete(l.code); } else if (!l.members.length) this.lobbies.delete(l.code); else this.tell(l);
  }
  /** Reports are checked against what the Steward saw. Only a contact it already blamed on that driver counts. */
  private report(c: Client, race: string, id: string): void {
    const o = this.recent.get(race); if (!o || !o.drives.has(c.id) || !o.drives.has(id) || id === c.id) throw new Error("There is nothing to report there."); const hits = o.blame.get(id)?.get(c.id) ?? 0, ok = hits > 0; if (!this.store.report(race, c.id, id, ok)) { this.to(c, { type: "note", text: "You already reported that driver for this race." }); return; } if (ok && id.startsWith("u")) { const u = this.store.byId(Number(id.slice(1))); if (u) { const L = fine(this.store.licence(u.id), 1); this.store.setLicence(u.id, L); const t = [...this.clients].find((x) => x.id === id); if (t) { t.licence = L; this.to(t, { type: "profile", you: this.profile(t) }); } } } this.to(c, { type: "note", text: ok ? "I saw it too. It has cost them." : "I looked again. I could not find a contact that was their fault." });
  }
  /** A line that fell silent is dead, whatever the network says. In a race that shows in seconds; a browser tab in the background speaks up only once a minute. */
  private hush(): void { const t = Date.now(); for (const c of [...this.clients]) if (t - c.heard > (!c.hello ? MUTE : c.room && !c.room.resting ? 20e3 : 100e3)) this.shut(c); }
  private jobs: (() => void)[] | null = null;
  /** Builds the circuits of the public races one by one while nobody is driving, so that a race which starts never holds up one which is running. False when all are done. */
  warm(): boolean { if (this.rooms.size) return true; this.jobs ??= Object.keys(CARS).flatMap((car) => meets(car).map((f) => () => { const r = f(); getLine(getTrack(r.track), car, !!r.wet); })); this.jobs.pop()?.(); return this.jobs.length > 0; }
  /** The heartbeat: call about 60 times a second. */
  tick(now: number): void { for (const r of [...this.rooms]) { try { r.tick(now); } catch (e) { console.error("room failed", e); r.over = true; this.rooms.delete(r); for (const c of this.clients) if (c.room === r) { c.room = null; this.to(c, { type: "error", text: "That race broke on the server. It does not count." }); } for (const l of this.lobbies.values()) if (l.room === r) { l.room = null; this.tell(l); } } } this.spread(now); if (now - this.matchAt > 1000) { this.matchAt = now; try { this.match(); } catch (e) { console.error("no race could be made", e); } if (now - this.newsAt > 4000) { this.newsAt = now; this.hush(); const m: ServerMsg = { type: "status", online: this.clients.size, queues: this.waiting(), ...(this.free() < 6 ? { full: true } : {}) }; for (const c of this.clients) if (c.hello && !c.lobby && !c.room) this.to(c, m); } if (this.guests.size > 5000) for (const [k, g] of this.guests) if (Date.now() - g.at > 864e5) this.guests.delete(k); if (this.tries.size > 1000) for (const [k, t] of this.tries) if (Date.now() - t.at > 600e3) this.tries.delete(k); if (now - this.tidyAt > 864e5) { this.tidyAt = now; this.store.tidy(); } } }
  /** The last word before the server goes down. */
  farewell(): void { for (const c of this.clients) this.to(c, { type: "error", text: "The server is restarting. Your game reconnects by itself." }); }
  /** `stepMs` is the time one physics step takes (always 0 on Cloudflare, where the clock stands still while code runs), `behind` the seconds a running race has lost because the machine could not keep up. */
  status(): { online: number; rooms: number; cars: number; room: number; queues: Record<string, number>; stepMs: number; behind: number } { const R = [...this.rooms]; return { online: this.clients.size, rooms: R.length, cars: this.driving(), room: this.free(), queues: this.waiting(), stepMs: Math.max(0, ...R.map((r) => r.stepMs)), behind: Math.max(0, ...R.map((r) => r.behind)) }; }
}
