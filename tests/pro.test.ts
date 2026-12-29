/** The professional season: sponsors, money, seasons. And the words around it. */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getTrack } from "../src/sim/catalog.ts";
import { beginSeason, buy, endSeason, fameFor, GOALS, meets, met, newPro, proField, type ProResult, proRound, ROUNDS, seasonOver, SERIES, settle, sign, SPONSORS, standing, TREATS, TRUST } from "../src/sim/pro.ts";
import { CARS } from "../src/sim/cars.ts";
import { REAL_IDS } from "../src/sim/real.data.ts";
import { REFLAPS } from "../src/sim/reflaps.ts";

const res = (o: Partial<ProResult> = {}): ProResult => ({ pos: 8, of: 21, grid: 9, out: false, dq: false, penalty: 0, warnings: 0, fastest: false, ahead: false, led: 0, late: 0, condition: "fine", ...o });
const order = (pos: number): number[] => { const o = Array.from({ length: 20 }, (_, i) => i + 1); o.splice(pos - 1, 0, 0); return o; };
describe("the professional season", () => {
  it("has six series with six dates each, all on circuits that exist and have a reference lap", () => { expect(SERIES.length).toBe(6); SERIES.forEach((s, i) => { expect(s.dates.length).toBe(ROUNDS); for (let r = 0; r < ROUNDS; r++) { const q = proRound(i, r); expect(getTrack(q.track).length).toBeGreaterThan(700); expect(REFLAPS[`${q.track}/${q.car}/${q.wet}`]).toBeGreaterThan(10); expect(q.laps).toBeGreaterThan(1); } }); });
  it("puts 21 different drivers on the grid, and no rival above the limit", () => { for (const n of [1, 4, 12]) { const f = proField(5, n, { name: "Robin", num: 27 }, 1); expect(new Set(f.map((e) => e.name)).size).toBe(21); expect(f[0]!.ai).toBeUndefined(); for (const e of f.slice(1)) expect(e.ai!.skill).toBeLessThanOrEqual(1); } });
});
describe("races for strangers", () => {
  it("exist for every car, on the league's circuits and on real ones, with stops only where there is a pit lane", () => { for (const car of Object.keys(CARS)) { const m = meets(car).map((f) => f()); expect(m.length, car).toBeGreaterThan(2); expect(m.some((r) => REAL_IDS.has(r.track)), car).toBe(true); expect(m.some((r) => !REAL_IDS.has(r.track)), car).toBe(true); for (const r of m) { expect(r.car).toBe(car); expect(r.laps).toBeGreaterThan(1); if (r.stops) expect(getTrack(r.track).pit, r.track).toBeTruthy(); if (r.wet) expect(r.time).toBeUndefined(); } } });
});
describe("sponsors", () => {
  it("someone calls on the first day, bigger names wait, and every wish can be met", () => { const p = beginSeason(newPro(), 3); expect(SPONSORS.filter((s) => standing(p, s.id) === "open").length).toBeGreaterThanOrEqual(3); expect(standing(p, "vantry")).toBe("early"); expect(sign(p, 0, "vantry")).toBe(p); const best = res({ pos: 1, grid: 5, fastest: true, ahead: true, led: 300, late: 1 }); for (const s of SPONSORS) { expect(GOALS[s.want]).toBeTruthy(); expect(met(s.want, best)).toBe(true); expect(met(s.want, { ...best, dq: true })).toBe(false); } });
  it("fit on the car once", () => { let p = beginSeason(newPro(), 3); p = sign(sign(p, 0, "halftime"), 2, "halftime"); expect(p.deals.map((d) => d?.id ?? null)).toEqual([null, null, "halftime"]); p = sign(p, 2, "pigeon"); expect(standing(p, "halftime")).toBe("open"); });
  it("pay double for what they asked for, and less on a smaller place", () => { const p = sign(sign(beginSeason(newPro(), 3), 0, "halftime"), 1, "futurepath"), good = settle(p, order(8), new Set(), res()), bad = settle(p, order(8), new Set(), res({ warnings: 1 })); expect(good.reports.map((r) => r.paid)).toEqual([3600, 3120]); expect(bad.reports.map((r) => r.paid)).toEqual([3600, 1560]); expect(good.pro.money).toBe(6720); expect(good.pro.fame).toBe(p.fame + fameFor(res())); });
  it("leave when nothing works out, stay gone for the season, and come back after it. Gran never leaves", () => { let p = sign(sign(beginSeason(newPro(), 3), 0, "futurepath"), 1, "gran"); for (let i = 0; i < TRUST; i++) p = settle(p, order(21), new Set([0]), res({ pos: 21, out: true, condition: "dead" })).pro; expect(p.deals[0]).toBeNull(); expect(standing(p, "futurepath")).toBe("gone"); expect(p.deals[1]!.id).toBe("gran"); expect(standing(beginSeason(p, 1), "futurepath")).toBe("open"); });
  it("a season ends after six weekends, with a place in the table, and a wreck brings no points", () => { let p = beginSeason(newPro(), 2); for (let i = 0; i < ROUNDS; i++) { expect(seasonOver(p)).toBe(false); p = settle(p, order(1), new Set(i ? [] : [0]), res({ pos: 1 })).pro; } expect(seasonOver(p)).toBe(true); expect(p.points[0]).toBe(25 * (ROUNDS - 1)); const e = endSeason(p); expect(e.pos).toBe(1); expect(e.pro.titles).toEqual([{ season: 1, series: 2, pos: 1 }]); });
  it("money buys things once, and only when it is there", () => { const rich = { ...newPro(), money: 700 }, one = buy(rich, "power"); expect(one.money).toBe(60); expect(buy(one, "power")).toBe(one); expect(buy(one, "roof")).toBe(one); expect(new Set(TREATS.map((t) => t.id)).size).toBe(TREATS.length); });
});
describe("the spoken lines", () => {
  const lines = JSON.parse(readFileSync(new URL("../src/client/audio/lines.json", import.meta.url), "utf8")) as Record<string, [string, string]>, cast = ["eng", "stw", "ad", "call", "rc", "mum", "dad", "gran", "mika", "arno", "com", "gus", "doc"];
  it("all have a speaker and a recording", () => { for (const [id, [who, text]] of Object.entries(lines)) { expect(cast).toContain(who); expect(text.length).toBeGreaterThan(4); expect(existsSync(new URL(`../src/client/audio/voice/${id}.mp3`, import.meta.url)), id).toBe(true); } });
  it("have their other wordings numbered without a gap, by the same speaker", () => { for (const id of Object.keys(lines)) { const [base, n] = id.split("~"); if (!n) continue; expect(lines[n === "2" ? base! : `${base}~${+n - 1}`], id).toBeTruthy(); expect(lines[id]![0]).toBe(lines[base!]![0]); } });
});
