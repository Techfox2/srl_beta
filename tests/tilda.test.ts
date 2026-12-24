import { describe, expect, it } from "vitest";
import LINES from "../src/client/audio/lines.json";
import { freshest, type Line, remember, wordings, worn } from "../src/client/audio/said.ts";
import { chapter, CHATTER, onTheGrid, outThere, STORY, type Tonight, Watch, wayOut } from "../src/client/game/tilda.ts";
import { rng } from "../src/sim/math.ts";
import { STAGES } from "../src/sim/career.ts";

describe("what Tilda says", () => {
  it("prefers a wording nobody has heard, then the one from longest ago", () => {
    const all = wordings("e_win"), heard: string[] = []; expect(all.length).toBeGreaterThan(5); const first = all.map(() => { const x = freshest(all, heard); remember(heard, x); return x; }); expect(first).toEqual(all); expect(worn("e_win", heard)).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) { const x = freshest(all, heard); expect(heard.slice(-3)).not.toContain(x); remember(heard, x); } expect(heard.length).toBe(all.length);
  });
  /** Every evening of a career, with places as good and bad as they come. */
  const career = (seed: number, seasons = 1): { n: number; when: string; line: Line }[] => {
    const r = rng(seed), heard: string[] = [], out: { n: number; when: string; line: Line }[] = []; let nights = 0; const say = (when: string, id: Line) => { const all = wordings(id), x = all.length > 1 ? freshest(all, heard, r()) : id; if (all.length > 1 || id.startsWith("z_")) remember(heard, x); out.push({ n: nights, when, line: x }); };
    STAGES.forEach((S, stage) => { for (let k = 0; k < seasons; k++) { let before: Tonight["before"] = null, place = 0; S.rounds.forEach((q, round) => {
      const t: Tonight = { track: q.track, nights, stage, round, rounds: S.rounds.length, last: false, place, before }, grid = 1 + Math.floor(r() * 21); let told = false; if (nights) for (const x of wayOut(t, heard, 0, true)) { if (x.startsWith("z_")) told = true; say("quali", x); }
      const z = nights && !told ? chapter(t, heard) : null; for (const x of [...(z ? [z] : []), ...onTheGrid(t, grid, heard, z ? 1 : 2)]) say("grid", x); const pos = 1 + Math.floor(r() * 21); before = { pos, out: r() < 0.1 }; place = 1 + Math.floor(r() * 12); nights++;
    }); } }); return out;
  };
  it("does not repeat itself on the way to the lights", () => { for (let seed = 1; seed < 9; seed++) { const L = career(seed); L.forEach((x, i) => { const again = L.slice(0, i).findLast((q) => q.line === x.line); if (again) expect(x.n - again.n, `${x.line} in night ${again.n} and again in night ${x.n}`).toBeGreaterThanOrEqual(6); }); expect(new Set(L.map((x) => x.line)).size / L.length).toBeGreaterThan(0.7); } });
  it("has something to say every evening, but never a speech", () => { const L = career(4, 2), last = Math.max(...L.map((x) => x.n)); for (let n = 1; n <= last; n++) for (const when of ["quali", "grid"]) { const q = L.filter((x) => x.n === n && x.when === when); expect(q.length, `${when} ${n}`).toBeGreaterThan(0); expect(q.length).toBeLessThanOrEqual(2); expect(q.reduce((s, x) => s + LINES[x.line][1]!.length, 0)).toBeLessThan(260); } });
  it("tells her own story once, in order, a piece a night", () => { const L = career(2).filter((x) => x.line.startsWith("z_")), late = ["z_22", "z_27", "z_30"], calm = L.map((x) => x.line).filter((x) => !late.includes(x)); expect(calm).toEqual([...calm].sort()); expect(new Set(L.map((x) => x.n)).size).toBe(L.length); expect(L.length).toBeGreaterThan(27); expect(STORY.length).toBe(30); expect(L.find((x) => x.line === "z_30")!.n).toBeGreaterThan(26); });
  it("talks about the right circuit", () => { const words: Record<string, RegExp> = { t_proving: /Proving/, t_dustvale: /Dustvale/, t_brinecliff: /Brinecliff/, t_larkmoor: /Larkmoor/, t_fernhallow: /Fernhallow|Same trees/, t_vellamy: /Vellamy|walls/, t_copperbeck: /Copperbeck|Thirty metres/, t_halden: /Halden|Fourteen corners/, t_nordlys: /Nordlys/ }; for (const [id, w] of Object.entries(words)) for (const x of wordings(id as Line)) expect(LINES[x][1]).toMatch(w); for (const S of STAGES) for (const q of S.rounds) expect(wayOut({ track: q.track, nights: 9, stage: 0, round: 0, rounds: 5, last: false, place: 1, before: null }, [], 0)[0]).toMatch(/^t_/); });
  it("knows what the last night of a season means", () => { const t = { track: "nordlys-ring", nights: 9, stage: 1, round: 4, rounds: 5, last: false, before: null }; expect(onTheGrid({ ...t, place: 3 }, 5, [])[0]).toBe("l_lastin"); expect(onTheGrid({ ...t, place: 4 }, 5, [])[0]).toBe("l_lastout"); expect(onTheGrid({ ...t, place: 4, last: true }, 1, [])).toEqual(["g_pole", "e_grid2"]); expect(onTheGrid({ ...t, round: 0, place: 0 }, 21, [])).toEqual(["l_first", "g_back"]); expect(outThere(1, [])).toEqual(["r_grid", "g_pole"]); });
});

describe("what she sees while you drive", () => {
  const eyes = (league = true): { w: Watch; said: string[] } => { const said: string[] = []; return { w: new Watch((id) => { said.push(id); return true; }, league), said }; }, far = { t: 60, pos: 8, of: 21, ahead: 2, behind: 2 };
  it("is quiet when nothing happens", () => { const { w, said } = eyes(); for (let i = 0; i < 6000; i++) w.step(1 / 60, { ...far, t: 60 + i / 60 }); expect(said).toEqual([]); });
  it("names the places that count, and the two who climb with you", () => { const { w, said } = eyes(); w.passed(5, 9, true, "Juno Marsh"); w.passed(60, 1, true, "Juno Marsh"); w.passed(120, 3, true, "Juno Marsh"); w.passed(180, 6, true, "Wren Halloway"); w.passed(240, 7, false, "Casimir Dunlevy"); w.passed(300, 10, true, "Ezra Vell"); w.passed(360, 9, true, "Ezra Vell"); w.passed(420, 12, false, "Ezra Vell"); expect(said).toEqual(["e_p1", "e_p3", "v_wrenup", "v_casdown", "e_ten", "e_up", "e_lost"]); });
  it("says nothing about going up where nobody goes up", () => { const { w, said } = eyes(false); w.passed(60, 3, true, "Juno Marsh"); expect(said).toEqual(["e_up"]); });
  it("sees a run and a slump", () => { const { w, said } = eyes(); for (const [t, p] of [[100, 15], [104, 14], [109, 13], [113, 12]] as const) w.passed(t, p, true, "x"); expect(said).toContain("e_ups"); for (const [t, p] of [[200, 13], [204, 14], [207, 15], [209, 16]] as const) w.passed(t, p, false, "x"); expect(said).toContain("e_losts"); });
  it("waits before it speaks of a car that is close, and stops after a few times", () => { const { w, said } = eyes(); w.step(1, { ...far, ahead: 0.5 }); w.step(1, { ...far, ahead: 0.5 }); w.step(1, far); expect(said).toEqual([]); for (let i = 0; i < 900; i++) w.step(1, { ...far, t: 60 + i, ahead: 0.5 }); expect(said).toEqual(["e_near", "e_near", "e_near"]); for (const x of said) expect(CHATTER.has(x)).toBe(true); });
  it("doesn't praise the top ten where only ten drive", () => { for (const [of, heard] of [[21, true], [10, false]] as const) { const said: string[] = [], w = new Watch((id) => { said.push(id); return true; }, false, of); w.passed(60, 10, true, "x"); expect(said.includes("e_ten")).toBe(heard); } });
  it("a line that was not heard does not count", () => { let n = 0; const w = new Watch(() => { n++; return false; }, true); for (let i = 0; i < 30; i++) w.passed(100 + i * 50, 8, true, "x"); expect(n).toBe(30); });
  it("everybody's fastest lap beats your own", () => { const { w, said } = eyes(); w.lap("best"); w.lap("fast"); w.step(0.1, far); w.step(0.1, far); expect(said).toEqual(["e_fast"]); });
});
