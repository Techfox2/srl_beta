import { describe, expect, it } from "vitest";
import { pack, unpack } from "../src/client/pack.ts";
import { defaults, newCareer, newDriver, type Save } from "../src/client/store.ts";
import { SPOTS } from "../src/client/laps.ts";
import { STAGES } from "../src/sim/career.ts";
import { newPro, sign, SPONSORS } from "../src/sim/pro.ts";
import { BUILT_IN } from "../src/sim/tracks.data.ts";

const oval = () => ({ ...structuredClone(BUILT_IN[0]!), id: "mine-abc", name: "My oval" });
const mine = (): Save => ({
  v: 1, ranks: { gt: { tier: 3, rating: 1900, races: 12, placed: true } }, settings: { ...defaults(), quality: "high", fov: 70, camera: "cockpit", master: 0.4, pad: { boost: [2] }, rig: { ...defaults().rig, steerL: { dev: "Wheel", kind: "axis", index: 0, from: 0, to: -1 } } }, driver: { ...newDriver(), name: "Robin", num: 44, a: "#ABCDEF" },
  career: { ...newCareer(), begun: true, stage: 2, league: 3, round: 1, points: [25, 18, 0], nights: [{ pos: 1, points: 25, best: 61.2 }], seen: ["ad"], chat: { mum: [[0, "Dinner?"], [1, "In a minute"]] }, inbox: [["won", "3"]], mem: ["ate"], wall: "p:5-3-1", lights: 0.231, paper: [{ n: 3, h: "Seat 21 wins", t: "It was tried.", pic: "5-3-1" }, { n: 3, h: "Weather", t: "Dry." }], mail: [{ id: "seat", n: 0, a: [], read: true }, { id: "emil", n: 2, a: [], said: [1] }], purse: 88, things: ["lava", "glove"], social: { ...newCareer().social, fans: 812, posts: [{ n: 3, pic: "5-3-1", t: "First. I'm going to write that again.", tone: 0, how: "win", likes: 340, com: [{ w: "mika.loud", t: "THAT'S MY PERSON", k: 0 }, { w: "apex.police", t: "you dont belong", k: 2, r: "Thanks for watching", b: "by accident. twice", h: true }] }], hearts: ["dog"], blocked: ["ex.champion.98"], said: { dog: 1 }, news: 2, apex: 1, bins: 1, last: { n: 4, how: "pod", pos: 3, track: "Copperbeck Ridge", gained: -2 } }, pro: sign({ ...newPro(5), fame: 900 }, 0, SPONSORS[0]!.id) },
  stats: { firstSeen: 1, lastSeen: 2, sessions: 3, seconds: 4, metres: 5, races: 6, wins: 7, crashes: 8, topSpeed: 9, warnings: 10, rescues: 11, kart: 43.21, bests: { "mine-abc/gt": 61.2 }, laps: { "mine-abc/gt": { t: 61.2, v: Array.from({ length: SPOTS }, (_, i) => 100 + i), p: "9".repeat(SPOTS - 1) + "c" } } }, tracks: [oval()], token: "a-secret-sign-in", account: "Robin", server: "game.example.org",
});
const here = (): Save => ({ ...mine(), token: "of-this-browser", account: "Someone", server: "", settings: { ...defaults(), quality: "low" }, ranks: {} });
/** A save made by hand, the way a stranger would. */
const forged = async (x: unknown): Promise<string> => { const b = new Uint8Array(await new Response(new Blob([JSON.stringify(x)]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); return `SRLSAVE1.${Buffer.from(b).toString("base64url")}`; };

describe("a save that travels", () => {
  // Whole parts are compared on purpose: a new field in the save has to get a rule in pack.ts, or it stays behind.
  it("brings driver, career, tracks and settings along", async () => {
    const m = mine(), { save: s, name, at } = await unpack(`  ${(await pack(m, false, 1234)).replace(/(.{70})/g, "$1\n")} `, here(), false); expect(name).toBe("Robin"); expect(at).toBe(1234); expect(s.driver).toEqual(m.driver); expect(s.career).toEqual(m.career); expect(s.settings).toEqual(m.settings);
    expect(s.stats).toEqual(m.stats); expect(s.tracks![0]).toMatchObject({ id: "mine-abc", name: "My oval" }); expect(s.tracks![0]!.nodes.length).toBe(m.tracks[0]!.nodes.length);
  });
  it("leaves the sign-in and the server behind", async () => {
    const code = await pack(mine(), false), inside = new TextDecoder().decode(new Uint8Array(await new Response(new Blob([Buffer.from(code.slice(9), "base64url")]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer())); expect(inside).toContain("Robin"); expect(inside).not.toMatch(/a-secret-sign-in|game\.example\.org|token|1900/);
    const { save: s } = await unpack(await forged({ ...mine(), token: "stolen", server: "evil.example.org" }), here(), false); expect(s.token).toBe("of-this-browser"); expect(s.server).toBe(""); expect(s.account).toBe("Someone");
  });
  it("keeps this device's picture settings when it comes from the other kind", async () => { const { save: s } = await unpack(await pack(mine(), true), here(), false); expect(s.settings!.quality).toBe("low"); expect(s.settings!.fov).toBe(70); });
  it("takes only what fits", async () => {
    const m = mine(), { save: s } = await unpack(await forged({ at: "now", touch: false, settings: { ...m.settings, quality: "cinema", fov: 100000, camera: { x: 1 }, keys: { throttle: "KeyW", brake: [7, "KeyS"] }, rig: { steerL: { dev: "x" }, brake: null } }, driver: { ...m.driver, name: 7, face: 99, a: "red;}", num: 12 }, career: { ...m.career, stage: 1, round: 98, league: 0, points: "all", chat: { mum: [[0, "Hi"], [2, "no"], "x"] }, wall: 7, lights: -1, mail: [{ id: "seat", n: 0, a: [], said: "yes" }, { id: 4 }], paper: [{ h: "No date" }], purse: -3, things: ["lava", 9], social: { ...m.career.social, fans: "all", posts: [{ n: 1, t: "half a post" }, { ...m.career.social.posts[0]!, com: [{ w: "x" }, { w: "a", t: "b", k: 0, r: 5 }] }], last: { n: 1 } }, pro: { ...m.career.pro, series: 5, round: 77, deals: [{ id: "nobody", trust: 3 }, null, null] } }, tracks: [oval(), { nodes: [] }, 4], stats: { ...m.stats, wins: -1, bests: { a: "fast", b: 3 }, laps: { a: { t: 3, v: [1, 2], p: "99" }, b: { ...m.stats.laps["mine-abc/gt"]!, p: "<".repeat(SPOTS) }, c: m.stats.laps["mine-abc/gt"]! } } }), here(), false);
    expect(s.settings!.quality).toBeUndefined(); expect(s.settings!.fov).toBeUndefined(); expect(s.settings!.camera).toBeUndefined(); expect(s.settings!.keys).toEqual({ brake: ["KeyS"] }); expect(s.settings!.rig).toEqual({ brake: null }); expect(s.driver).toMatchObject({ num: 12 }); for (const k of ["name", "face", "a"]) expect(s.driver).not.toHaveProperty(k);
    expect(s.career!.stage).toBe(1); expect(s.career!.round).toBe(0); expect(s.career!.round).toBeLessThan(STAGES[1]!.rounds.length); expect(s.career).not.toHaveProperty("league"); expect(s.career).not.toHaveProperty("points"); expect(s.career!.chat).toEqual({ mum: [[0, "Hi"]] }); expect(s.career!.pro.round).toBe(0); expect(s.career).not.toHaveProperty("wall"); expect(s.career).not.toHaveProperty("lights"); expect(s.career!.social).not.toHaveProperty("fans"); expect(s.career!.social).not.toHaveProperty("last"); expect(s.career!.social.posts.length).toBe(1); expect(s.career!.social.posts[0]!.com).toEqual([{ w: "a", t: "b", k: 0 }]); expect(s.career!.pro).not.toHaveProperty("deals"); expect(s.tracks!.length).toBe(1); expect(s.stats).not.toHaveProperty("wins"); expect(s.stats!.bests).toEqual({ b: 3 }); expect(Object.keys(s.stats!.laps)).toEqual(["c"]); expect(s.career!.mail).toEqual([{ id: "seat", n: 0, a: [] }]); expect(s.career!.paper).toEqual([]); expect(s.career).not.toHaveProperty("purse"); expect(s.career!.things).toEqual(["lava"]);
  });
  it("says what is wrong", async () => {
    const code = await pack(mine(), false); await expect(unpack("hello", here(), false)).rejects.toThrow(/not a save/); await expect(unpack(code.slice(0, 200), here(), false)).rejects.toThrow(/damaged/); await expect(unpack(await forged(["not", "an", "object", "at", "all"]), here(), false)).rejects.toThrow(/damaged/); await expect(unpack(await forged({ driver: {}, career: {}, x: "0".repeat(13e6) }), here(), false)).rejects.toThrow(/damaged/);
  });
});
