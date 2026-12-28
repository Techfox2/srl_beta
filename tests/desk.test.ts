import { readdirSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { KNOWN, STAGES } from "../src/sim/career.ts";
import { ATTIC, GIFTS, thing } from "../src/client/game/attic.ts";
import { cash, euro, gather, spend } from "../src/client/game/cash.ts";
import { print } from "../src/client/game/paper.ts";
import { newLicence, testsFor } from "../src/sim/licence.ts";
import { buy, deliver, fill, FORM, gift, MAIL, owns, POPS, reply, TALK, unopened, wages } from "../src/client/game/post.ts";
import { newCareer, newDriver, save } from "../src/client/store.ts";

const HOWS = ["win", "pod", "ok", "bad", "out"] as const, files = (d: string): string[] => readdirSync(new URL(`../src/client/assets/${d}`, import.meta.url)).map((f) => f.replace(/\.webp$/, ""));
beforeEach(() => { save.career = { ...newCareer(), begun: true, seed: 5 }; save.driver = { ...newDriver(), name: "Robin", num: 27 }; });
const flags = ["applied", "talked", "phones", "neighbour", "emil", "chain", "nochain", "drawing", "glove", "prize"];
describe("the post", () => {
  it("has letters that can be read from top to bottom, whatever you have done before", () => {
    for (const mem of [[], flags]) { save.career.mem = [...mem]; for (const [id, f] of Object.entries(MAIL)) { const m = f([]), all = [m.from, m.sub, ...m.text, m.sign ?? "", ...(m.pick ?? []).flatMap((p) => [p.say, p.then])]; expect(m.text.length, id).toBeGreaterThan(0); for (const t of all) expect(t, id).not.toMatch(/undefined|NaN|\bnull\b|—/); } }
  });
  it("brings one letter before the first race and two at most after each, and every letter in the end", () => {
    expect(deliver()).toBe(1); expect(save.career.mail[0]!.id).toBe("seat"); expect(unopened()).toBe(1); save.career.seen.push("gran2", "apex", "wren3", "arno"); save.career.mem.push("glove");
    save.card = { ...newLicence(), tests: Object.fromEntries(testsFor("stock").map((t) => [t.id, 1])) }; for (let n = 1; n < 34; n++) { save.career.totalNights = n; expect(deliver(HOWS[n % 5])).toBeLessThanOrEqual(2); for (const l of save.career.mail) if (!l.said) { const m = MAIL[l.id]!(l.a); if (m.pick) reply(l, n % m.pick.length); if (m.go?.[1] === "form") fill(l, [2, 1, 0], "applied"); if (m.go?.[1] === "talk") fill(l, [0, 1, 2], "talked"); if (m.go?.[1] === "prize" && !l.said) { save.career.mem.push("prize", "prize:8.1"); l.said = [0]; } } print({ n, track: "Proving Oval", how: "ok", pos: 7, of: 21, winner: "Ada Vell", second: "Bram Quillon", out: 2, bang: false, pic: "", place: 6, leader: "Ada Vell" }); }
    expect(save.career.mail.map((m) => m.id).sort()).toEqual(Object.keys(MAIL).sort()); expect(MAIL.prize2!(save.career.mail.find((m) => m.id === "prize2")!.a).text.join()).toContain("8.1 seconds");
  });
  it("answers once and gives what it promised", () => { save.career.mail = [{ id: "emil2", n: 9, a: [] }]; const l = save.career.mail[0]!; expect(reply(l, 0)?.then).toMatch(/stamp/); expect(reply(l, 1)).toBeNull(); expect(owns("drawing")).toBe(true); });
  it("asks questions that all have answers", () => { for (const s of [FORM, TALK]) for (const [q, a] of s.qs) { expect(q.length).toBeGreaterThan(9); expect(a.length).toBe(3); } expect(POPS.length).toBeGreaterThan(6); });
});
describe("the paper", () => {
  it("writes about every kind of night, in the words you chose for yourself", () => {
    for (const p of ["they", "she", "he"] as const) for (const how of HOWS) for (let n = 1; n < 30; n++) { save.driver.pronoun = p; save.career.paper = []; print({ n, track: "Copperbeck Ridge", how, pos: how === "win" ? 1 : 9, of: 21, winner: "Ada Vell", second: "Bram Quillon", out: n % 3, bang: false, pic: "", place: 1 + (n % 14), leader: "Ada Vell" }); expect(save.career.paper.length).toBeGreaterThan(2); for (const x of save.career.paper) { expect(x.h + x.t).not.toMatch(/undefined|NaN|1 cars/); expect(x.h.length).toBeLessThan(90); if (p === "she") expect(x.t).not.toMatch(/\b(they|them)\b(?= (do|sat|stood))/); } }
  });
  it("prints the interview word for word, once", () => { save.career.mail = [{ id: "ask", n: 6, a: [], said: [1, 1, 0] }]; const o = { track: "X", how: "ok" as const, pos: 7, of: 21, winner: "Ada Vell", second: "Bram Quillon", out: 0, bang: false, pic: "", place: 6, leader: "Ada Vell" }; print({ n: 7, ...o }); print({ n: 8, ...o }); const l = save.career.paper.filter((x) => x.h === "\"Somebody has to have number 21\""); expect(l.length).toBe(1); expect(l[0]!.t).toContain("throw a ball at the ceiling"); });
});
describe("Attic", () => {
  it("takes money, once for each thing", () => { save.career.purse = 45; expect(buy("lava", 40)).toBe(true); expect(buy("lava", 40)).toBe(false); expect(buy("frame", 45)).toBe(false); expect(save.career.purse).toBe(5); gift("gerald"); gift("gerald"); expect(save.career.things).toEqual(["lava", "gerald"]); });
  it("takes what a sponsor paid as well: there is one currency and one account", () => {
    const c = save.career; c.purse = 30; c.pro = { ...c.pro, money: 3600 }; expect(cash()).toBe(3630); expect(euro(cash())).toBe("€3,630"); expect(buy("fish", 75)).toBe(true); expect(cash()).toBe(3555); expect(c.purse).toBe(0);
    c.purse = 45; expect(spend(4000)).toBe(false); expect(cash()).toBe(3600); gather(); expect([c.purse, c.pro.money]).toEqual([0, 3600]); gather(); expect(cash()).toBe(3600); expect(spend(3600)).toBe(true); expect(cash()).toBe(0);
  });
  it("can be emptied within one career", () => { const nights = STAGES.slice(0, KNOWN).reduce((s, x) => s + x.rounds.length, 0), all = ATTIC.reduce((s, x) => s + x.price, 0); expect(all).toBeLessThan(nights * wages(13, false) + 30); expect(all).toBeGreaterThan(nights * 12); });
  it("has a picture of every thing", () => { const pics = files("things"); for (const t of [...ATTIC, ...GIFTS]) { expect(pics).toContain(t.id); expect(thing(t.id)).toBe(t); } });
});
describe("Tonight", () => { it("has a picture of every circuit with every car that goes there", () => { const pics = files("circuits"); for (const r of STAGES.flatMap((s) => s.rounds)) expect(pics).toContain(`${r.track}-${r.car}`); }); });
