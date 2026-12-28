import { describe, expect, it, vi } from "vitest";
import { type Air, Music, type Scene, SETS, type Tune } from "../src/client/audio/music.ts";
import { CH, deep, hand, hard, type Piece, PIECES, SCALES, step, struck, tone } from "../src/client/audio/pieces.ts";

/** Wrong notes, bars that are too long, and pieces that never come. Nobody hears any of that when a test fails, so it is looked for here. */
const all = Object.entries(PIECES) as [string, Piece][], ROWS = ["kick", "snare", "clap", "hat", "open", "bass", "keys", "arp", "tune"] as const, NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** What a piece may use: its scale, and whatever the chord of the bar brings along. */
const allowed = (p: Piece, bar: number): Set<number> => { const [off, q] = p.prog[bar % p.prog.length]!; return new Set([...SCALES[p.scale], ...CH[q].map((n) => off + n)].map((n) => ((n % 12) + 12) % 12)); };

describe("the written pieces", () => {
  it.each(all)("%s has bars of sixteen and only signs that mean something", (_, p) => {
    for (const row of ROWS) for (const l of p[row] ?? []) { expect(l, row).toHaveLength(16); expect(l, row).toMatch(row === "tune" ? /^[1-9a-e.-]*$/ : row === "arp" ? /^[0-9.-]*$/ : row === "bass" ? /^[03578.-]*$/ : /^[xo.-]*$/); }
    for (const f of p.form) expect(f).toMatch(/^[pkbdam]+$/); expect(p.prog.length % 4).toBe(0); expect(p.tune.length % 4).toBe(0); expect(p.form.length).toBeGreaterThan(4);
  });
  it.each(all)("%s stays in its key", (name, p) => {
    for (let bar = 0; bar < 16; bar++) {
      const ok = allowed(p, bar), [off, q] = p.prog[bar % p.prog.length]!, say = (n: number, what: string): void => { if (!ok.has(((n % 12) + 12) % 12)) expect.fail(`${name}, bar ${bar}: ${what} plays ${NOTES[(((p.root + n) % 12) + 12) % 12]}`); };
      // Chords belong to the scale themselves, but for one leading note in a dominant.
      const own = new Set<number>(SCALES[p.scale]); expect(CH[q].filter((n) => !own.has((((off + n) % 12) + 12) % 12)).length, `${name}, bar ${bar}: chord ${off} ${q}`).toBeLessThanOrEqual(1);
      for (let k = 0; k < 16; k++) { const m = struck(p.tune[bar % p.tune.length]!, k); if (m) say(step(p.scale, m.sign), "the melody"); }
    }
  });
  it.each(all)("%s has no melody that rubs against its chord for long", (name, p) => {
    for (let bar = 0; bar < p.tune.length * p.prog.length; bar++) { const [off, q] = p.prog[bar % p.prog.length]!, pc = CH[q].map((n) => (((off + n) % 12) + 12) % 12); for (let k = 0; k < 16; k++) { const m = struck(p.tune[bar % p.tune.length]!, k); if (!m || m.long < 6) continue; const n = ((step(p.scale, m.sign) % 12) + 12) % 12; /* A long note a semitone above a chord note is the one clash that nobody takes for jazz. */ if (!pc.includes(n) && pc.some((c) => (n - c + 12) % 12 === 1)) expect.fail(`${name}, bar ${bar}, step ${k}: ${NOTES[(p.root + n) % 12]} over ${off} ${q}`); } }
  });
  it("puts hands on the keys that hardly move", () => {
    for (const [name, p] of all) { let was: number[] | null = null; for (const [off, q] of [...p.prog, p.prog[0]!]) { const h = hand(p.root + off, q, 62); expect(h.length, name).toBeGreaterThanOrEqual(3); for (const n of h) { expect(n).toBeGreaterThan(54); expect(n).toBeLessThan(82); } for (let i = 1; i < h.length; i++) expect(h[i]! - h[i - 1]!, `${name}: ${h.join(" ")}`).toBeGreaterThan(1); if (was) { const mid = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length; expect(Math.abs(mid(h) - mid(was)), name).toBeLessThan(6.1); } was = h; } }
  });
  it("reads its signs", () => {
    expect(struck("1--3-5--8-------", 0)).toEqual({ sign: "1", long: 3 }); expect(struck("1--3-5--8-------", 1)).toBeNull(); expect(struck("1--3-5--8-------", 8)).toEqual({ sign: "8", long: 8 }); expect(hard(["x.o-"], 0, 0)).toBe(1); expect(hard(undefined, 0, 0)).toBe(0);
    expect([step("minor", "1"), step("minor", "3"), step("minor", "8"), step("major", "a")]).toEqual([0, 3, 12, 16]); expect([tone("min", "1"), tone("maj", "6")]).toEqual([3, 16]); expect([deep("min", "0"), deep("min", "3"), deep("maj", "5"), deep("min", "8")]).toEqual([0, 3, 7, 12]);
  });
});

/** A sound card that says yes to everything and plays nothing, but fast. */
const param = (): unknown => new Proxy({ value: 0 }, { get: (o, k) => (k === "value" ? o.value : () => undefined), set: () => true });
const node = (): unknown => { const n: unknown = new Proxy({} as Record<string | symbol, unknown>, { get: (o, k) => (k === "connect" ? (x: unknown) => x : k === "start" || k === "stop" ? () => undefined : (o[k] ??= param())), set: () => true }); return n; };
const card = () => { const c = { currentTime: 0, state: "running", sampleRate: 44100, destination: node(), createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(Math.min(n, 64)), length: n }) }; return new Proxy(c as Record<string | symbol, unknown>, { get: (o, k) => (k in o ? o[k] : () => node()), set: (o, k, v) => { o[k] = v; return true; } }); };
/** Lets a scene play for so many seconds and says which pieces came, one after the other. */
function listen(sec: number, go: (m: Music) => void, later?: [number, (m: Music) => void]): Tune[] {
  let tick = (): void => undefined; vi.stubGlobal("window", { setInterval: (f: () => void) => { tick = f; return 1; } }); const c = card(), m = new Music(c as unknown as AudioContext, node() as AudioNode), out: Tune[] = []; go(m);
  for (let t = 0; t < sec; t += 0.1) { c.currentTime = t; if (later && t >= later[0] && t < later[0] + 0.1) later[1](m); tick(); const now = (m as unknown as { tune: Tune }).tune; if (out.at(-1) !== now) out.push(now); } vi.unstubAllGlobals(); return out;
}
describe("taking turns", () => {
  it("goes through all pieces of the menu and starts again", () => { expect(listen(680, (m) => m.play("title"))).toEqual(["title", "dry", "paddock", "parc", "title"]); });
  it("has one piece for places that have one", () => { for (const s of ["beam", "loss", "ending", "fair"] as Scene[]) expect(listen(400, (m) => m.play(s))).toEqual([s]); });
  it("begins every race with another piece, the first with the first", () => {
    const first = (air: Air, car = "gt") => listen(1, (m) => m.play("race", car, air))[0]; expect([0, 1, 2, 3, 4].map((turn) => first({ turn }))).toEqual(["race", "slip", "brake", "blue", "race"]); expect([0, 1, 2, 3, 4, 5].map((turn) => first({ turn, night: true }))).toEqual(["race", "slip", "brake", "blue", "stint", "race"]); expect([0, 1, 2].map((turn) => first({ turn, wet: true }))).toEqual(["rain", "rain", "rain"]);
  });
  it("goes on in a long race, also after the rain piece", () => { expect(listen(700, (m) => m.play("race", "gt", { turn: 1, night: true }))).toEqual(["slip", "brake", "blue", "stint", "race"].slice(0, listen(700, (m) => m.play("race", "gt", { turn: 1, night: true })).length)); expect(listen(300, (m) => m.play("race", "gt", { turn: 2, wet: true })).slice(0, 2)).toEqual(["rain", "brake"]); });
  it("has a piece for the last lap, which stays, and only in a race", () => {
    expect(listen(400, (m) => m.play("race", "cup", { turn: 0 }), [30, (m) => m.last()])).toEqual(["race", "last"]); expect(listen(60, (m) => m.play("quali", "cup", { turn: 0 }), [30, (m) => m.last()])).toEqual(["quali"]);
    expect(listen(60, (m) => m.play("race", "cup", { turn: 0 }), [30, (m) => { m.last(); m.play("podium", "cup", { turn: 0 }); }])).toEqual(["race", "podium"]);
  });
  it("stays with a piece that somebody picked", () => { for (const t of ["title", "slip", "last", "nine"] as Tune[]) expect(listen(500, (m) => m.only(t, "stock"))).toEqual([t]); });
  it("leaves no piece out", () => { const heard = new Set<string>([...Object.values(SETS).flat(), "beam", "loss", "ending", "fair", "stint", "rain", "last"]); for (const n of Object.keys(PIECES)) expect(heard).toContain(n); expect(heard.size).toBe(21); });
});
