/**
 * A save as text, to carry to another browser or another web address. The sign-in stays behind. Anybody may have written what
 * comes back, so only what fits is taken, and the game fills every gap with its default on the next start.
 */
import { LEAGUES, STAGES } from "../sim/career.ts";
import { cleanBodies } from "../sim/cars.ts";
import { cleanLicence } from "../sim/licence.ts";
import { SERIES, SPONSORS, TRUST_MAX } from "../sim/pro.ts";
import { cleanTrack } from "../sim/share.ts";
import { BUILT_IN } from "../sim/tracks.data.ts";
import { SPOTS } from "./laps.ts";
import { BEDS } from "./slots.ts";
import { CAMERAS, defaults, lineFrom, type Save } from "./store.ts";

type Rule = (x: unknown) => unknown;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x), there = (v: unknown): boolean => v !== undefined;
const num = (a: number, b: number): Rule => (x) => (typeof x === "number" && x >= a && x <= b ? x : undefined), int = (a: number, b: number): Rule => (x) => (Number.isInteger(x) ? num(a, b)(x) : undefined), count = int(0, 1e13), sum = num(0, 1e13), share = num(0, 1);
const bool: Rule = (x) => (typeof x === "boolean" ? x : undefined), str = (max: number): Rule => (x) => (typeof x === "string" ? x.slice(0, max) : undefined), one = (...v: unknown[]): Rule => (x) => (v.includes(x) ? x : undefined), colour: Rule = (x) => (typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined);
const maybe = (r: Rule): Rule => (x) => (x === null ? null : r(x)), list = (r: Rule, max = 500): Rule => (x) => (Array.isArray(x) ? x.slice(0, max).map((v) => r(v)).filter(there) : undefined), row = (...r: Rule[]): Rule => (x) => { if (!Array.isArray(x)) return undefined; const v = r.map((f, i) => f(x[i])); return v.every(there) ? v : undefined; };
/** A car that was called something else for a day. */
const called = (r: Rule): Rule => (x) => r(isObj(x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k.replace("/silhouette", "/shadow"), v])) : x);
const map = (r: Rule, max = 1000): Rule => (x) => (isObj(x) ? Object.fromEntries(Object.entries(x).slice(0, max).map(([k, v]) => [k, r(v)]).filter(([, v]) => there(v))) : undefined);
const some = (rules: Record<string, Rule>): Rule => (x) => (isObj(x) ? Object.fromEntries(Object.entries(rules).map(([k, r]) => [k, r(x[k])]).filter(([, v]) => there(v))) : undefined);
/** Like `some`, but one missing part spoils it. */
const whole = (rules: Record<string, Rule>): Rule => (x) => { const v = some(rules)(x); return isObj(v) && Object.keys(v).length === Object.keys(rules).length ? v : undefined; };

const night: Rule = (x) => part({ pos: int(1, 99), points: sum, best: sum }, { out: bool, track: one(...BUILT_IN.map((t) => t.id)) })(x), sponsor = one(...SPONSORS.map((s) => s.id)), key = list(str(24), 4), D = defaults();
const SETTINGS = some({
  ...Object.fromEntries(Object.entries(D).filter(([, v]) => typeof v === "boolean").map(([k]) => [k, bool])), ...Object.fromEntries(["blur", "shake", "bloom", "master", "music", "engine", "effects", "voice", "abs", "tc", "stability", "help", "rumble", "ffb", "difficulty", "damage"].map((k) => [k, share])),
  quality: one("low", "medium", "high", "ultra"), path: one("auto", "lean", "full"), pace: one("smooth", "steady"), units: one("kmh", "mph"), camera: one(...CAMERAS), hud: one("full", "race", "none"), map: one("auto", "ahead", "whole", "off"), line: lineFrom, touch: one("slide", "tilt", "arrows"), padStick: one("left", "right"), chat: one("lots", "some", "little"), fov: num(50, 95), textSize: num(0.8, 1.6), aids: int(0, 99), deadzone: num(0, 0.4), curve: num(1, 3), wheelRange: num(180, 1080), reach: num(0.4, 2.5),
  pad: map(list(int(0, 40), 4), 40), keys: map(key, 40), rig: map(maybe(whole({ dev: str(200), kind: one("axis", "button"), index: int(0, 200), from: num(-10, 10), to: num(-10, 10) })), 40),
});
const DRIVER = some({ name: str(20), pronoun: one("they", "she", "he"), num: int(1, 99), face: int(0, 11), style: int(0, 40), eyes: int(0, 5), build: int(0, 2), skin: colour, hair: colour, a: colour, b: colour, c: colour, pattern: int(0, 7), finish: int(0, 2), helmet: colour, helmet2: colour, design: int(0, 7), visor: int(0, 4), bodies: (x) => (isObj(x) ? cleanBodies(x) : undefined) });
const PRO = some({
  signed: bool, season: int(0, 9999), series: int(0, SERIES.length - 1), round: int(0, 99), points: list(sum, 30), seed: count, grid: int(0, 21), qualiTime: sum, deals: row(...[0, 1, 2].map(() => maybe(whole({ id: sponsor, trust: int(0, TRUST_MAX) })))),
  left: list(sponsor), money: num(-1e9, 1e12), fame: sum, bought: list(str(60)), nights: list(night, 99), titles: list(whole({ season: int(0, 9999), series: int(0, SERIES.length - 1), pos: int(1, 99) })), wear: bool, raced: count,
});
/** Some parts have to be there, others may. */
const part = (must: Record<string, Rule>, may: Record<string, Rule>): Rule => (x) => { const a = whole(must)(x), b = some(may)(x); return isObj(a) && isObj(b) ? { ...a, ...b } : undefined; };
const lap: Rule = (x) => { const l = whole({ t: sum, v: list(int(0, 999), SPOTS), p: str(SPOTS) })(x) as { v: number[]; p: string } | undefined; return l && l.v.length === SPOTS && /^[0-9a-j]+$/.test(l.p) && l.p.length === SPOTS ? l : undefined; };
const comment = part({ w: str(40), t: str(300), k: int(0, 3) }, { r: str(200), b: str(300), h: bool }), how = one("win", "pod", "ok", "bad", "out");
const SOCIAL = some({
  fans: count, posts: list(whole({ n: count, pic: str(60), t: str(200), tone: int(0, 4), how, likes: count, com: list(comment, 20) }), 40), hearts: list(str(40), 200), blocked: list(str(40), 60), said: map(int(0, 9), 200), news: count, apex: int(0, 9), bins: int(0, 9),
  last: maybe(whole({ n: count, how, pos: int(1, 99), track: str(80), gained: int(-40, 40) })),
});
const CAREER = some({
  begun: bool, stage: int(0, STAGES.length - 1), league: int(1, LEAGUES), round: int(0, 99), attempt: int(1, 1e6), points: list(sum, 30), nights: list(night, 99), seed: count, grid: int(0, 21), qualiTime: sum, last: bool, cups: list(int(0, STAGES.length - 1), 60), again: count, done: bool, ended: bool, totalNights: count, seen: list(str(80)), hold: sum,
  chat: map(list(row(one(0, 1), str(1000)), 600), 60), inbox: list(list(str(80), 9), 99), fresh: list(str(40), 60), mem: list(str(80)), pro: PRO, social: SOCIAL, wall: str(80), lights: num(0, 99),
  paper: list(part({ n: count, h: str(200), t: str(1200) }, { pic: str(60) }), 40), mail: list(part({ id: str(24), n: count, a: list(str(80), 6) }, { read: bool, said: list(int(0, 9), 9) }), 60), purse: int(0, 1e6), things: list(str(24), 60), kit: list(str(24), 30), parcels: list(str(24), 30),
});
const STATS = some({ ...Object.fromEntries(["firstSeen", "lastSeen", "sessions", "seconds", "metres", "races", "wins", "crashes", "topSpeed", "warnings", "rescues", "kart"].map((k) => [k, sum])), bests: called(map(sum, 5000)), laps: called(map(lap, 60)), licence: (x) => (isObj(x) ? cleanLicence(x) : undefined) });
const PARKED: Rule = (x) => { const p = some({ driver: DRIVER, career: CAREER, stats: STATS, at: count })(x); return isObj(p) && p.driver && p.career ? p : undefined; };
const TRACK: Rule = (x) => { try { const t = cleanTrack(x), id = isObj(x) && typeof x.id === "string" && /^mine-[\w-]{1,60}$/.test(x.id) ? x.id : `mine-${t.id}`; return { ...t, id }; } catch { return undefined; } };
const PARCEL = some({ at: count, touch: bool, settings: SETTINGS, driver: DRIVER, career: CAREER, stats: STATS, parked: list(PARKED, BEDS - 1), tracks: list(TRACK, 300), heard: list(str(24), 900) });

const HEAD = "SRLSAVE1.", MOST = 12e6, DAMAGED = "This save is damaged. Copy it again, whole.";
async function through(b: Uint8Array<ArrayBuffer>, by: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const r = new Blob([b]).stream().pipeThrough(by).getReader(), parts: Uint8Array<ArrayBuffer>[] = []; let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MOST) { void r.cancel(); throw new Error("too big"); } parts.push(value); } return new Uint8Array(await new Blob(parts).arrayBuffer());
}
export async function pack(s: Save, touch: boolean, at = Date.now()): Promise<string> {
  const { settings, driver, career, stats, parked, tracks, heard } = s, b = await through(new TextEncoder().encode(JSON.stringify({ at, touch, settings, driver, career, stats, parked, tracks, heard })), new CompressionStream("deflate-raw")); let t = ""; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192)); return HEAD + btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export interface Parcel { /** When it was packed. */ at: number; name: string; save: Partial<Save> }
/** Reads a packed save. `here` is what this browser has now: picture settings stay when the save comes from the other kind of device. */
export async function unpack(text: string, here: Save, touch: boolean): Promise<Parcel> {
  const m = /SRLSAVE1\.([\w-]{20,})/.exec(text.replace(/\s+/g, "")); if (!m) throw new Error("That is not a save. It starts with SRLSAVE1."); let raw: unknown; try { raw = JSON.parse(new TextDecoder().decode(await through(Uint8Array.from(atob(m[1]!.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), new DecompressionStream("deflate-raw")))); } catch { throw new Error(DAMAGED); }
  const p = PARCEL(raw) as { at?: number; touch?: boolean; settings?: Partial<Save["settings"]>; driver?: Partial<Save["driver"]>; career?: Partial<Save["career"]>; stats?: Save["stats"]; parked?: Save["parked"]; tracks?: Save["tracks"]; heard?: string[] } | undefined; if (!p?.driver || !p.career) throw new Error(DAMAGED);
  // Rounds are counted within a series, so a number past its end would point at nothing.
  for (const c of [p.career, ...(p.parked ?? []).map((q) => q.career)] as Partial<Save["career"]>[]) { const { stage = 0, round = 0, pro } = c; if (round >= STAGES[stage]!.rounds.length) c.round = 0; if (pro && pro.round >= (SERIES[pro.series]?.dates.length ?? 0)) pro.round = 0; }
  if (p.touch !== touch && p.settings) { const { quality, autoQuality, blur, path, pace } = here.settings; Object.assign(p.settings, { quality, autoQuality, blur, path, pace }); }
  return { at: p.at ?? 0, name: p.driver.name || "Unnamed", save: { v: 1, settings: p.settings, driver: p.driver, career: p.career, stats: p.stats, parked: p.parked ?? [], tracks: p.tracks ?? [], heard: p.heard ?? [], ranks: here.ranks, card: here.card, token: here.token, account: here.account, server: here.server } as Partial<Save> };
}
