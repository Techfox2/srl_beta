/** Everything kept on this device: settings, driver, career, tracks. The server keeps its own record for online play. */
import { shell } from "./shell.ts";
import type { Licence } from "../sim/licence.ts";
import { newPro, type Pro } from "../sim/pro.ts";
import type { TrackSpec } from "../sim/track.ts";
import type { Lap } from "./laps.ts";
import { apple, phone, touchy } from "./device.ts";

export const CAMERAS = ["chase", "close", "hood", "cockpit"] as const; export type Camera = (typeof CAMERAS)[number];
export type Quality = "low" | "medium" | "high" | "ultra";
/** One physical control: a gamepad axis or button. `from` is the resting value, `to` the full value. */
export interface Source { dev: string; kind: "axis" | "button"; index: number; from: number; to: number }
export interface Rig { steerL: Source | null; steerR: Source | null; throttle: Source | null; brake: Source | null; hand: Source | null; up: Source | null; down: Source | null; boost: Source | null; look: Source | null; camera: Source | null; pause: Source | null; rescue: Source | null; pit: Source | null; data: Source | null }
export const noRig = (): Rig => ({ steerL: null, steerR: null, throttle: null, brake: null, hand: null, up: null, down: null, boost: null, look: null, camera: null, pause: null, rescue: null, pit: null, data: null });
export type Action = "steerL" | "steerR" | "throttle" | "brake" | "hand" | "boost" | "up" | "down" | "look" | "camera" | "rescue" | "pause" | "pit" | "data";
export type Keys = Record<Action, string[]>;
export const KEYS1: Keys = { steerL: ["KeyA", "ArrowLeft"], steerR: ["KeyD", "ArrowRight"], throttle: ["KeyW", "ArrowUp"], brake: ["KeyS", "ArrowDown"], hand: ["Space"], boost: ["ShiftLeft", "ShiftRight"], up: ["KeyE"], down: ["KeyQ"], look: ["KeyX", "KeyB"], camera: ["KeyC"], rescue: ["KeyR"], pause: ["Escape"], pit: ["KeyF"], data: ["Tab", "F3"] };
/** Split screen halves the keyboard. */
export const KEYS_L: Keys = { ...KEYS1, steerL: ["KeyA"], steerR: ["KeyD"], throttle: ["KeyW"], brake: ["KeyS"], boost: ["ShiftLeft"] };
export const KEYS_R: Keys = { steerL: ["ArrowLeft"], steerR: ["ArrowRight"], throttle: ["ArrowUp"], brake: ["ArrowDown"], hand: ["Enter"], boost: ["ShiftRight"], up: ["Period"], down: ["Comma"], look: ["Slash"], camera: ["KeyP"], rescue: ["Backspace"], pause: ["Escape"], pit: ["KeyO"], data: ["KeyI"] };

export interface Settings {
  quality: Quality; /** Which graphics path: see path.ts. */ path: "auto" | "lean" | "full"; /** Pictures a second on a phone: as smooth as the screen, or steady and cool. */ pace: "smooth" | "steady"; autoQuality: boolean; blur: number; shake: number; fov: number; bloom: number;
  /** Softens beams, flashes and glitches. */ calm: boolean; /** What the rig does to you in the views from inside, once it can. */ feel: boolean;
  master: number; music: number; engine: number; effects: number; voice: number; captions: boolean; /** How much Tilda talks when nothing is wrong. */ chat: "lots" | "some" | "little";
  units: "kmh" | "mph"; camera: Camera; /** The line on the road: not at all, only where to brake, or all the way round. */ line: "off" | "brake" | "full"; hud: "full" | "race" | "none"; /** The map: the road ahead where the lap is long, always the road ahead, always the lap, or none. */ map: "auto" | "ahead" | "whole" | "off"; textSize: number;
  abs: number; tc: number; stability: number; /** Which driving aids the three numbers were chosen for, see `aidsFrom`. */ aids: number; auto: boolean; /** The car drives itself from the pit entry to the exit. */ pit: boolean;
  /** Controller buttons the driver has changed, in the standard order. */ pad: Partial<Record<Action, number[]>>; padStick: "left" | "right"; /** The set-up under `rig` is a controller with a stick, not a wheel. */ rigStick: boolean;
  /** Steering help for keys and pads, 0..1. */ help: number; deadzone: number; curve: number; rumble: number; ffb: number; wheelRange: number;
  /** Fingers: a sliding thumb, turning the phone, or two arrows. */ touch: "slide" | "tilt" | "arrows"; /** How far to slide or turn for full lock, 1 is normal. */ reach: number; /** Turning the phone: the picture leans against it, so that the horizon stays level. */ level: boolean; /** The car accelerates by itself. */ autoGas: boolean; /** Steering right, pedals left. */ lefty: boolean;
  keys: Keys; rig: Rig; difficulty: number; /** Ask after a race that was too easy or too hard. */ askLevel: boolean; damage: number;
}
/** What "Sim driver" sets, now and before the driving aids were built anew. With the old numbers the car now spins without warning. */
export const SIM = { abs: 0.5, tc: 0.4, stability: 0.2 } as const, SIM_OLD = { abs: 0.4, tc: 0.2, stability: 0 } as const, AIDS = 2;
/** Whoever still has exactly the old numbers gets the new ones, once. What somebody chose for themselves stays, and so does everything chosen since. `aids` is 0 until the driver has been told. */
export function aidsFrom(old: Partial<Settings> = {}): Partial<Settings> { const v = old.aids ?? 1; return v === 1 && old.abs === SIM_OLD.abs && old.tc === SIM_OLD.tc && old.stability === SIM_OLD.stability ? { ...SIM, aids: 0 } : { aids: v === 0 ? 0 : AIDS }; }
export const defaults = (): Settings => ({
  quality: phone && !apple && ((navigator as { deviceMemory?: number }).deviceMemory ?? 4) < 8 ? "low" : touchy ? "medium" : "high", path: "auto", pace: "smooth", autoQuality: true, blur: touchy ? 0.3 : 0.6, shake: 0.7, fov: 66, bloom: 0.55, feel: true, calm: typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  master: 0.85, music: 0.7, engine: 0.75, effects: 0.8, voice: 1, captions: true, chat: "some", units: "kmh", camera: "chase", line: "full", hud: "full", map: "auto", textSize: 1,
  abs: 1, tc: 1, stability: 0.6, aids: AIDS, auto: true, pit: true, pad: {}, padStick: "left", rigStick: false, help: 1, deadzone: 0.08, curve: 1.5, rumble: 0.8, ffb: 0.7, wheelRange: 540, touch: "slide", reach: 1, level: true, autoGas: false, lefty: false, keys: structuredClone(KEYS1), rig: noRig(), difficulty: 0.5, askLevel: true, damage: 1,
});

export interface Driver {
  name: string; pronoun: "they" | "she" | "he"; num: number;
  /** Who you see in the mirror: one of twelve faces, a hair style, eye colour, build. */ face: number; style: number; eyes: number; build: number; skin: string; hair: string;
  /** Car and suit. */ a: string; b: string; c: string; pattern: number; finish: number;
  helmet: string; helmet2: string; design: number; visor: number; /** The body chosen for each class that has several. */ bodies: Record<string, number>;
}
export const newDriver = (): Driver => ({ name: "", pronoun: "they", num: 27, face: 3, style: 0, eyes: 0, build: 1, skin: "#c98f6b", hair: "#1a1310", a: "#101219", b: "#75e8f1", c: "#d35faa", pattern: 2, finish: 0, helmet: "#fcf551", helmet2: "#d35faa", design: 2, visor: 1, bodies: {} });
/** The first version knew six drawn figures; each becomes the closest hair style. */
export function driverFrom(old: (Partial<Driver> & { figure?: number }) | undefined): Driver { const { figure, ...rest } = old ?? {}, d: Driver = { ...newDriver(), ...rest }; if (figure !== undefined && old!.style === undefined) d.style = [0, 13, 5, 9, 7, 14][figure] ?? 0; return d; }

export interface NightResult { pos: number; points: number; best: number; /** Where it was. */ track?: string; /** The car did not make it. */ out?: boolean }
// --- What you put on the feed, and what came of it ---
/** r: what you wrote back, b: what came back to that, h: you liked it. */
export interface Comment { w: string; t: string; k: number; r?: string; b?: string; h?: boolean }
export interface MyPost { n: number; pic: string; t: string; tone: number; how: "win" | "pod" | "ok" | "bad" | "out"; likes: number; com: Comment[] }
export interface Social {
  fans: number; posts: MyPost[]; /** Posts of others you like. */ hearts: string[]; blocked: string[]; /** Post of somebody else → which of your answers is under it. */ said: Record<string, number>; /** Things you haven't seen yet. */ news: number;
  /** How far two people have come: the one who can't stand you, and the one who pretends not to know you. */ apex: number; bins: number; /** The race people are waiting to hear about. */ last: { n: number; how: "win" | "pod" | "ok" | "bad" | "out"; pos: number; track: string; gained: number } | null;
}
export const newSocial = (): Social => ({ fans: 63, posts: [], hearts: [], blocked: [], said: {}, news: 0, apex: 0, bins: 0, last: null });
/** A piece in the paper, a letter in the inbox (with what it was sent with, and which answers you gave). */
export interface Item { n: number; h: string; t: string; pic?: string }
export interface Letter { id: string; n: number; a: string[]; read?: boolean; said?: number[] }
export interface Career {
  begun: boolean; /** 0..5 */ stage: number; /** 1..8 */ league: number; round: number; attempt: number;
  /** Points per entrant index; 0 is the player. */ points: number[]; nights: NightResult[]; seed: number;
  /** Grid position from qualifying for this round; 0 = not done. */ grid: number; qualiTime: number;
  /** The season is over, and one race for the last seats is left. */ last: boolean; /** Leagues won outright, by stage. */ cups: number[]; /** Nights of this season that were driven a second time. */ again: number;
  done: boolean; ended: boolean; totalNights: number; seen: string[]; hold: number;
  /** The phone: conversations, chats that have not been opened (id and its details), people with something new, and what was said that still matters. */ chat: Record<string, [me: 0 | 1, text: string][]>; inbox: string[][]; fresh: string[]; mem: string[];
  /** The seasons after the call. */ pro: Pro;
  /** The feed. */ social: Social; /** What is behind the icons on the phone: a name, or p: and a photo. */ wall: string; /** Your best at the five lights, in seconds; 0 for none. */ lights: number;
  /** The laptop: what the paper writes, your letters, vouchers from the league, and what they became in your room (or somebody gave you). */ paper: Item[]; mail: Letter[]; purse: number; things: string[];
  /** The rig: what is mounted on it, and what has been delivered and still waits in its box. See game/kit.ts. */ kit: string[]; parcels: string[];
}
export const newCareer = (): Career => ({ begun: false, stage: 0, league: 1, round: 0, attempt: 1, points: [], nights: [], seed: Math.floor(Math.random() * 1e9), grid: 0, qualiTime: 0, last: false, cups: [], again: 0, done: false, ended: false, totalNights: 0, seen: [], hold: 0, chat: {}, inbox: [], fresh: [], mem: [], pro: newPro(Math.floor(Math.random() * 1e9)), social: newSocial(), wall: "stripes", lights: 0, paper: [], mail: [], purse: 30, things: [], kit: [], parcels: [] });

export interface Stats { firstSeen: number; lastSeen: number; sessions: number; seconds: number; metres: number; races: number; wins: number; crashes: number; topSpeed: number; warnings: number; rescues: number; bests: Record<string, number>; /** Best lap in the kart, 0 for none. */ kart: number; /** Your best laps, place by place. */ laps: Record<string, Lap>; }
export const newStats = (): Stats => ({ firstSeen: Date.now(), lastSeen: 0, sessions: 0, seconds: 0, metres: 0, races: 0, wins: 0, crashes: 0, topSpeed: 0, warnings: 0, rescues: 0, bests: {}, kart: 0, laps: {} });
/** What the server last said about your rank, for the menu. Never sent back. */
export interface KnownRank { tier: number; rating: number; races: number; placed: boolean }
/** A career with its driver and numbers. A save from before there was only one may hold several of them: see `single`. */
export interface Parked { driver: Driver; career: Career; stats: Stats; /** When it was last played. */ at: number }
export interface Save { v: 1; ranks: Record<string, KnownRank>; /** The racing licence as the server last showed it, or null without an account. Like the ranks: for the menu, never sent back. */ card: Licence | null; settings: Settings; driver: Driver; career: Career; stats: Stats; parked: Parked[]; tracks: TrackSpec[]; /** Which wordings this browser has heard, the latest at the end, so that nobody says the same thing twice in a row. */ heard: string[]; token: string; account: string; server: string; /** What the account has online. See cloud.ts. */ cloud: Kept | null }
/** Which version of the online save this device has seen, whose it is, and what the career and the settings here looked like then. */
export interface Kept { who: string; rev: number; key: string; set?: string }

const KEY = "srl.save";
/** Older saves lack the newer actions. A new default never takes a key the driver already uses for something else. */
function keysFrom(old: Partial<Keys> = {}): Keys { const taken = new Set(Object.values(old).flat()), k = structuredClone(KEYS1); for (const a of Object.keys(k) as Action[]) k[a] = old[a] ?? k[a].filter((x) => !taken.has(x)); /* Looking back used to be out of reach of the hand on W A S D. */ if (old.look?.join() === "KeyB" && !taken.has("KeyX")) k.look = ["KeyX", "KeyB"]; return k; }
/** The line used to be on or off. */
export const lineFrom = (x: unknown): Settings["line"] | undefined => (x === true ? "full" : x === false ? "off" : x === "off" || x === "brake" || x === "full" ? x : undefined);
/** Older saves lack what is newer; every gap gets its default. */
export function mend(p: { driver?: Partial<Driver> | undefined; career?: Partial<Career> | undefined; stats?: Partial<Stats> | undefined; at?: number | undefined }): Parked { const c = newCareer(); return { driver: driverFrom(p.driver), career: { ...c, ...p.career, pro: { ...c.pro, ...p.career?.pro }, social: { ...c.social, ...p.career?.social } }, stats: { ...newStats(), ...p.stats }, at: p.at ?? 0 }; }
/** Worth keeping: somebody has a name, or has driven something. */
export function started(p: { driver: Driver; career: Career; stats: Stats }): boolean { return p.career.begun || p.driver.name.trim() !== "" || p.stats.kart > 0 || p.stats.races > 0; }
/** Which of two careers has come further: one that has begun, and then the one with more time at the wheel. */
export function ahead(a: Parked, b: Parked): boolean { return a.career.begun === b.career.begun ? a.stats.seconds > b.stats.seconds : a.career.begun; }
/** One player, one career. An older save may hold several: the one that was played last goes on, or, if no night was raced in it yet, the one that has come furthest. The others stay in the save and out of sight, so that nothing is lost, and the cars they opened stay open. */
function single(own: Parked, rest: Parked[]): Pick<Save, "driver" | "career" | "stats" | "parked"> {
  let me = own; if (!own.career.totalNights) for (const p of rest) if (ahead(p, me)) me = p;
  return { driver: me.driver, career: me.career, stats: me.stats, parked: me === own ? rest : [own, ...rest].filter((p) => p !== me && started(p)) };
}
function read(): Save {
  const fresh: Save = { v: 1, ranks: {}, card: null, settings: defaults(), driver: newDriver(), career: newCareer(), stats: newStats(), parked: [], tracks: [], heard: [], token: "", account: "", server: "", cloud: null };
  try {
    const raw = localStorage.getItem(KEY); return raw ? whole(JSON.parse(raw) as Partial<Save>, fresh) : fresh;
  } catch { return fresh; }
}
/** Fills every gap of a save that was stored or came from somewhere else. */
export function whole(s: Partial<Save>, fresh: Save): Save {
  return { ...fresh, ...s, settings: { ...fresh.settings, ...s.settings, ...aidsFrom(s.settings), line: lineFrom(s.settings?.line) ?? fresh.settings.line, keys: keysFrom(s.settings?.keys), rig: { ...fresh.settings.rig, ...s.settings?.rig } }, ...single(mend(s), (Array.isArray(s.parked) ? s.parked : []).map(mend)), heard: (Array.isArray(s.heard) ? s.heard : []).filter((x) => typeof x === "string") };
}
export const save = read();
/** Has `aidsFrom` changed something the driver doesn't know about yet? Says so once. */
export const tellAids = (): boolean => { if (save.settings.aids !== 0) return false; save.settings.aids = AIDS; persist(); return true; };
/** Seconds since the last visit, measured before this one is noted. */
export let awayFor = save.stats.lastSeen ? (Date.now() - save.stats.lastSeen) / 1000 : 0; export const cameBack = (sec: number): void => { awayFor = sec; };
save.stats.sessions++; save.stats.lastSeen = Date.now();
let timer = 0, over = false;
/** Called after every time something was written. */
export const wrote: { then: () => void } = { then: () => undefined };
/** Gives up something less important when the browser has no room left. False when there is nothing more to give. */
export const room: { make: () => boolean; /** Nothing can be kept any more, although it could before. */ full: () => void } = { make: () => false, full: () => undefined };
/** Another window of this browser has written since this one did, so what is in here is older. */
let theirs = false; export const elsewhere = (): boolean => theirs;
/** Writes, and gives up photographs if there is no room. */
function put(text: string): boolean { for (;;) { try { localStorage.setItem(KEY, text); theirs = false; shell.keep(text); return true; } catch { if (!room.make()) return false; } } }
export function persist(now = false): void {
  const go = () => { timer = 0; if (over) return; save.stats.lastSeen = Date.now(); if (put(JSON.stringify(save))) { wrote.then(); return; } /* In a private window the game still runs, it just forgets. */ try { if (localStorage.getItem(KEY)) room.full(); } catch { /* blocked */ } };
  if (now) go(); else if (!timer) timer = window.setTimeout(go, 400);
}
/** Both of these need the page to be loaded anew. Until then nothing is written, or the page would save the old state on its way out. */
export function wipe(): void { over = true; shell.keep(""); try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } }
export function replace(s: Partial<Save>): boolean { if (!put(JSON.stringify(s))) return false; over = true; return true; }
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => { if (e.key === KEY || e.key === null) theirs = true; });
  // A window that was only left open must not put its old state over what was played in another one.
  window.addEventListener("pagehide", () => { if (!theirs || timer) persist(true); });
}
