import { beforeEach, describe, expect, it } from "vitest";
import { followers, publish, told } from "../src/client/game/fame.ts";
import { newCareer, newSocial, save } from "../src/client/store.ts";
import { APEX, BACK, BINS, CAPTIONS, FANS, FOLK, FRIENDS, HATERS, type How, REPLIES, STATIC, TONED, WALL } from "../src/client/game/wall.ts";

const HOWS: How[] = ["win", "pod", "ok", "bad", "out"];
describe("what people write", () => {
  it("knows everybody who says something", () => {
    const o = { name: "Robin", num: 27, night: 30 }, all = [...HOWS.flatMap((h) => [...FRIENDS[h], ...FANS[h], ...HATERS[h]]), ...Object.values(TONED).flat(), ...STATIC].map(([w]) => w); for (const p of WALL(o)) { all.push(p.who, ...(p.talk ?? []).map(([w]) => w)); for (const s of p.say ?? []) all.push(...s.then.map(([w]) => w)); }
    for (const w of new Set([...all, ...Object.keys(REPLIES), ...Object.keys(BACK)])) if (!["lenn_o"].includes(w)) expect(FOLK, w).toHaveProperty([w]);
  });
  it("has a caption in every tone and an answer for everybody who is unkind", () => {
    for (const h of HOWS) { const c = CAPTIONS(h, { pos: 7, out: h === "out", best: 0, bang: false, track: "Proving Oval" }, 1); expect(c.length).toBe(4); for (const t of c) { expect(t.length).toBeLessThan(141); expect(t).not.toMatch(/undefined|NaN/); } }
    for (const [w] of HOWS.flatMap((h) => HATERS[h])) expect(BACK[w]?.length ?? 0, w).toBeGreaterThan(1); for (const a of APEX) expect(a.say.length).toBeGreaterThan(1);
  });
  it("gives every post of the wall its own name and a night to appear on", () => { const l = WALL({ name: "A", num: 1, night: 1 }); expect(new Set(l.map((p) => p.id)).size).toBe(l.length); for (const p of l) { expect(p.from).toBeGreaterThan(0); if (p.img) expect(p.alt, p.id).toBeTruthy(); } });
});

describe("the feed", () => {
  const night = (pos: number, out = false) => { save.career.totalNights++; told({ pos, out, best: 60, bang: false, track: "Proving Oval" }, 2, 10); };
  beforeEach(() => { save.career = { ...newCareer(), begun: true, seed: 5, social: newSocial() }; save.driver.name = "Robin"; });
  it("brings more people for a win than for a quiet race", () => { night(1); const a = followers(); save.career = { ...newCareer(), begun: true, seed: 5, social: newSocial() }; night(9); expect(a).toBeGreaterThan(followers()); expect(followers()).toBeGreaterThan(63); });
  it("answers a post, never twice with the same words, and only once for each race", () => {
    const old: string[][] = []; for (let i = 0; i < 40; i++) { night(1 + ((i * 7) % 18), i % 6 === 5); expect(save.career.social.last).not.toBeNull(); const p = publish("", "Words", i % 5); expect(p.com.length, `post ${i}`).toBeGreaterThan(2); expect(save.career.social.last).toBeNull(); const who = p.com.map((c) => c.w); expect(new Set(who).size).toBe(who.length); for (const c of p.com) expect(old.slice(-9).flat()).not.toContain(c.t); old.push(p.com.map((c) => c.t)); }
    expect(save.career.social.apex).toBe(APEX.length); expect(save.career.social.bins).toBe(BINS.length);
  });
  it("keeps somebody you blocked away", () => { save.career.social.blocked.push("apex.police"); for (let i = 0; i < 8; i++) { night(3); expect(publish("", "Words", 3).com.map((c) => c.w)).not.toContain("apex.police"); } expect(save.career.social.apex).toBe(0); });
  it("settles a bet by who finished in front", () => { save.career.mem.push("bet:open"); night(4); expect(save.career.mem).toContain("bet"); save.career.mem = ["bet:open"]; night(15); expect(save.career.mem).toContain("bet:lost"); publish("", "A bet is a bet. This is my breakfast.", 1); expect(save.career.mem).toContain("bet:paid"); });
});
