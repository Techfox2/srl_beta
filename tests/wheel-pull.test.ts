import { describe, expect, it } from "vitest";
import { wheelRack } from "../src/client/hands.ts";
import { ForceFeedback } from "../src/client/wheel/force.ts";
import type { Hid, HidDevice } from "../src/client/wheel/hid.ts";
import { pull, Rim } from "../src/client/wheel/pull.ts";
import { type CarSpec, CARS, GUESTS, KART } from "../src/sim/cars.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { KART_TRACK } from "../src/sim/kart.ts";
import { Race } from "../src/sim/race.ts";
import { buildTrack, SURFACE, type Track } from "../src/sim/track.ts";
import { createVehicle, FULL_ASSISTS, noControls, place, stepVehicle, type Vehicle } from "../src/sim/vehicle.ts";

/** An endless flat car park. */
const base = getTrack("larkmoor-superspeedway"), N = base.n, even = (x: number): Float64Array => new Float64Array(N).fill(x);
const flat = { ...base, bank: even(0), grade: even(0), px: Float64Array.from({ length: N }, (_, i) => i * base.ds), pz: even(0), py: even(0), tx: even(1), tz: even(0), wallL: even(9000), wallR: even(9000), hw: even(8000), pit: undefined } as unknown as Track;
const ALL: Record<string, CarSpec> = { kart: KART, ...CARS, ...GUESTS };
/** A car at a speed, with the wheel turned by a share of the rack for some seconds. */
function turned(S: CarSpec, v: number, steer: number, sec = 1.2): Vehicle { const c = createVehicle(S), u = noControls(); place(c, flat, 1500, 0, v); for (let i = 0; i < 240 * (1 + sec); i++) { u.steer = i < 240 ? 0 : steer; u.throttle = c.vx < v ? 0.5 : 0; stepVehicle(c, flat, u, FULL_ASSISTS); } return c; }
const force = (c: Vehicle, o: Partial<Parameters<typeof pull>[1]> = {}): number => pull(c, { strength: 0.7, t: 0, ...o }).force;
const at = (l: number[], share: number): number => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * share))] ?? NaN;

/** Wheels by what decides whether they swing: how strong (Nm), how heavy the rim with its motor is (kg m²), and what rubs in them. The numbers are estimates, on the light side. */
const RIMS = { gears: { T: 2.2, J: 0.03, rub: 0.12 }, direct: { T: 8, J: 0.04, rub: 0.05 }, strong: { T: 20, J: 0.05, rub: 0.05 } } as const;
interface Try { car: CarSpec; v: number; rim: { T: number; J: number; rub: number }; /** The strength in the settings. */ k?: number; /** Milliseconds until the wheel hears something. */ late?: number; fps?: number; /** Degrees from lock to lock. */ range?: number; from?: number; sec?: number; tried?: boolean; /** The wheel does the opposite of what it is told. */ backwards?: boolean; /** Hands that put the rim where they want, in degrees, or let go of it (null). */ hands?: (t: number) => number | null }
/** A rim in front of the real car and behind the real guard. Somebody holds it at `from` degrees on a straight and lets go. `swing`: how far it goes to each side, second by second. */
async function letGo(o: Try): Promise<{ swing: number[]; end: number; rest: number; top: number; calm: number[]; ffb: ForceFeedback; told: number; forces: number[] }> {
  const { car, v, rim, k = 1, late = 30, fps = 60, range = 540, from = 10, sec = 8, tried = true, backwards = false, hands } = o; let now = 0; const jobs = new Set<{ at: number; f: () => void }>(), way: [number, number][] = [], say = (f: number): Promise<void> => { way.push([now + late, f]); return Promise.resolve(); };
  const dev = { vendorId: 1, productId: 1, productName: "", collections: [], opened: true } as unknown as HidDevice, hid = Object.assign(new EventTarget(), { getDevices: async () => [dev] }) as unknown as Hid, later = (f: () => void, ms: number) => { const j = { at: now + ms, f }; jobs.add(j); return () => jobs.delete(j); };
  const ffb = new ForceFeedback({ hid, languages: [{ name: "", fits: () => true, speak: () => ({ start: async () => undefined, push: say, stop: () => say(0) }) }], store: null, page: null, doc: null, barred: () => false, now: () => now, later }); await ffb.wake(range); ffb.tried = tried;
  const c = createVehicle(car), u = noControls(), r = new Rim(), HOLD = 360, end = range / 2, seen: number[] = [], calm: number[] = [], forces: number[] = []; place(c, flat, 1500, 0, v); let a = 0, w = 0, T = 0, motor = 0, top = 0, told = NaN, next = 0, last = -1000 / fps; const past = [0, 0];
  for (let i = -HOLD; i < sec * 240; i++) {
    now += 1000 / 240; const t = i / 240; for (const j of [...jobs]) if (j.at <= now) { jobs.delete(j); j.f(); }
    // The browser saw the rim a few milliseconds ago, and the wheel's motor needs a few to follow.
    if (now >= next) { const deg = past[0]!; r.turn(deg, (now - last) / 1000); last = now; next += 1000 / fps; u.steer = wheelRack(deg / end, range); const p = pull(c, { strength: k, t: now / 1000, rim: r, range, tried: ffb.tried }); ffb.push(p.force, p.damp, p.wrong); if (ffb.astray && !(told > 0)) told = t; if (i >= 0) { calm.push(r.calm); forces.push(p.force); } for (let n = 0; n < 6; n++) await null; }
    while (way[0] && way[0][0] <= now) T = way.shift()![1] * rim.T * (backwards ? -1 : 1);
    const hold = hands && t >= 0 ? hands(t) : i < 0 ? from * Math.min(1, (i + HOLD) / 200) : null;
    if (hold !== null) { w = 0; a = (hold * Math.PI) / 180; } else for (let n = 0; n < 4; n++) { const h = 1 / 960, rub = (rim.rub / rim.J) * h, wall = (end * Math.PI) / 180; motor += (T - motor) * Math.min(1, h / 0.004); w += ((motor - 0.01 * w) / rim.J) * h; w = Math.abs(w) <= rub ? 0 : w - Math.sign(w) * rub; a += w * h; if (Math.abs(a) > wall) { a = Math.sign(a) * wall; w *= -0.2; } top = Math.max(top, Math.abs(w)); }
    u.throttle = c.vx < v ? 0.6 : 0; stepVehicle(c, flat, u, FULL_ASSISTS); const deg = (a * 180) / Math.PI; past.shift(); past.push(deg); if (i >= 0) seen.push(deg);
  }
  const swing = Array.from({ length: sec }, (_, s) => { const q = seen.slice(s * 240, s * 240 + 240); return (Math.max(...q) - Math.min(...q)) / 2; }); return { swing, end: swing.at(-1)!, rest: seen.at(-1)!, top: (top * 180) / Math.PI, calm, ffb, told, forces };
}
const said = (x: { swing: number[] }): string => x.swing.map((s) => s.toFixed(0)).join(" ");
/** A rim that turns so fast, and what it thinks of that. */
const rimAt = (spin: number, calm = 1): Rim => Object.assign(new Rim(), { spin, calm });

describe("which way", () => {
  it("in a right turn the rim pulls to the left, and the other way round, in every car", () => { for (const S of Object.values(ALL)) for (const v of [12, 25, S.id === "kart" ? 30 : 50]) for (const way of [1, -1]) { const c = turned(S, v, way * (v < 20 ? 0.12 : 0.06)); expect(Math.sign(c.ay), `${S.id} goes where the wheel points`).toBe(way); expect(Math.sign(force(c)), `${S.id} at ${v}`).toBe(-way); expect(Math.abs(force(c)), `${S.id} at ${v}`).toBeGreaterThan(0.02); } });
  it("the same comes out for the same car, mirrored for the other side", () => { for (const S of [CARS.gt!, KART]) { const r = turned(S, 25, 0.1), l = turned(S, 25, -0.1); /* The two sides of the simulation differ by a hair themselves. */ expect(Math.abs(force(r) + force(l))).toBeLessThan(0.01); expect(force(r)).toBe(force(r)); } });
  it("straight on there is nothing", () => { for (const S of Object.values(ALL)) expect(Math.abs(force(turned(S, 30, 0))), S.id).toBeLessThan(0.005); });
});

describe("a lap in each car", () => {
  const laps: [string, string][] = [["kart", "karting"], ["stock", "fernhallow-park"], ["cup", "fernhallow-park"], ["gt", "fernhallow-park"], ["volt", "port-vellamy"], ["formula", "fernhallow-park"], ["proto", "copperbeck-ridge"], ["zenith", "fernhallow-park"], ["shadow", "fernhallow-park"]];
  it.each(laps)("%s: a clear pull in corners, light on straights and in slides, and never at the end of its strength for long", (car, tr) => {
    const t = car === "kart" ? buildTrack(KART_TRACK) : getTrack(tr), r = new Race(t, { car, laps: 3, seed: 5, mode: "practice", duration: 400, damage: 0, wet: false, rolling: false, steward: false }, [{ id: "a", name: "A", num: 1, look: 1, ai: { skill: 0.8, nerve: 0.5, steady: 1 } }], car === "kart" ? undefined : getLine(t, car)), c = r.cars[0]!, rim = new Rim();
    const all: number[] = [], straight: number[] = [], corner: number[] = [], slide: number[] = []; let calm = 1, top = 0;
    for (let n = 1; r.st[0]!.lap < 2 && n < 240 * 200; n++) {
      r.step(); if (n % 4) continue; rim.turn(r.ctl[0]!.steer * 270, 1 / 60); calm = Math.min(calm, rim.calm); const x = Math.abs(pull(c, { strength: 0.7, t: n / 240, rim }).force); if (c.vx < 5) continue; all.push(x); top = Math.max(top, x);
      const lean = Math.max(Math.abs(c.sa[0]!), Math.abs(c.sa[1]!)) / c.spec.peakA, slip = (c.slip[0]! + c.slip[1]!) / 2; if (Math.abs(c.ay) < 1.5) straight.push(x); if (lean > 0.35 && lean < 0.7) corner.push(x); if (slip > 1.15) slide.push(x);
    }
    expect(all.length).toBeGreaterThan(1500); expect(at(corner, 0.5), "half of the corners at least").toBeGreaterThan(0.2); expect(at(corner, 0.5)).toBeLessThan(0.55); expect(at(straight, 0.5)).toBeLessThan(0.03); expect(all.filter((x) => x > 0.7 * 0.8).length / all.length, "at the end").toBeLessThan(0.02); expect(top).toBeLessThanOrEqual(0.7);
    if (slide.length > 40) expect(at(slide, 0.5), "the front lets go").toBeLessThan(at(corner, 0.5) * 0.87); expect(calm, "driving is no swinging").toBe(1);
  });
  it("a heavy car in a fast corner still says when its front lets go", () => { for (const id of ["gt", "formula", "proto", "volt"]) { const c = turned(CARS[id]!, 60, 0.1), most = Math.abs(force(c)); c.slip = [1.7, 1.7, 1, 1]; c.ffb *= 0.4; expect(Math.abs(force(c)) / most, id).toBeLessThan(0.45); } });
});

describe("what lies on top", () => {
  const o = { t: 0.013 };
  it("at strength 0 there is nothing at all, whatever happens", () => { const c = turned(CARS.gt!, 50, 0.1); c.surf = [1, 1, 1, 1]; for (const strength of [0, -1, NaN]) expect(pull(c, { strength, t: 0.01, hit: 20, grain: 1, knock: 1, rim: rimAt(500, 0) })).toEqual({ force: 0, damp: 0, wrong: false }); });
  it("the strength is a ceiling, and more of it is more", () => { const c = turned(CARS.proto!, 70, 0.12); c.surf = [1, 1, 1, 1]; for (const strength of [0.1, 0.4, 1]) for (let t = 0; t < 1; t += 0.007) for (const spin of [-2000, 0, 2000]) expect(Math.abs(pull(c, { strength, t, hit: 30, grain: 1, knock: -1, rim: rimAt(spin) }).force)).toBeLessThanOrEqual(strength); expect(Math.abs(force(c, { strength: 1 }))).toBeGreaterThan(Math.abs(force(c, { strength: 0.3 })) * 3); });
  it("kerbs, grass, gravel, a hit and the road all shake it a little, to both sides", () => {
    const c = turned(CARS.gt!, 40, 0), quiet = force(c), shaken = (x: Partial<Parameters<typeof pull>[1]>): [number, number] => { const l = Array.from({ length: 120 }, (_, i) => force(c, { t: i / 60, ...x }) - quiet); return [Math.min(...l), Math.max(...l)]; };
    for (const s of [SURFACE.kerb, SURFACE.grass, SURFACE.gravel]) { c.surf = [s, s, 0, 0]; const [a, b] = shaken({}); expect(a, String(s)).toBeLessThan(-0.03); expect(b).toBeGreaterThan(0.03); expect(Math.max(-a, b)).toBeLessThan(0.15); } c.surf = [0, 0, SURFACE.kerb, SURFACE.kerb]; expect(shaken({})).toEqual([0, 0]); c.surf = [0, 0, 0, 0];
    const [h, H] = shaken({ hit: 12 }); expect(H).toBeGreaterThan(0.15); expect(-h).toBeGreaterThan(0.15); expect(H).toBeLessThan(0.25); expect(shaken({ hit: 1 })).toEqual([0, 0]); const [g, G] = shaken({ grain: 1 }); expect(G).toBeGreaterThan(0.02); expect(g).toBeLessThan(-0.02); expect(G).toBeLessThan(0.05); expect(force(c, { ...o, knock: 1 })).toBeGreaterThan(quiet + 0.1); expect(force(c, { ...o, knock: -0.5 })).toBeLessThan(quiet - 0.05);
  });
  it("on the spot it is alive, but nothing shakes it, and the road is quiet", () => { const c = turned(CARS.gt!, 0, 0.5, 1); c.surf = [1, 1, 1, 1]; const f = force(c, { t: 0.013, grain: 1, knock: 1 }); expect(f).toBeLessThan(-0.05); expect(f).toBeGreaterThan(-0.1); expect(pull(c, { strength: 0.7, t: 0 }).damp).toBeGreaterThan(pull(turned(CARS.gt!, 15, 0), { strength: 0.7, t: 0 }).damp); });
  it("the faster, the more the wheel holds against being turned, and never more than a part of what it can", () => { const d = [10, 40, 80].map((v) => pull(turned(CARS.gt!, v, 0), { strength: 0.7, t: 0 }).damp); expect(d[1]).toBeGreaterThan(d[0]!); expect(d[2]).toBeGreaterThan(d[1]!); expect(d[2]).toBeLessThan(0.45); });
  it("going backwards doesn't throw the rim to its end", () => { const c = createVehicle(CARS.gt!), u = noControls(); place(c, flat, 1500, 0, 0); u.brake = 1; u.steer = 0.3; for (let i = 0; i < 240 * 4; i++) stepVehicle(c, flat, u, FULL_ASSISTS); expect(c.vx).toBeLessThan(-4); expect(force(c)).toBeLessThanOrEqual(0); });
});

describe("the rim", () => {
  it("knows how fast it turns, and forgets it after a break", () => { const r = new Rim(); for (let i = 0; i < 30; i++) r.turn(i * 5, 1 / 60); expect(r.spin).toBeCloseTo(300, 0); r.turn(-200, 1 / 60); expect(r.spin).toBe(0); r.turn(-195, 1 / 60); expect(r.spin).toBeGreaterThan(100); r.turn(NaN, 1 / 60); expect(r.spin).toBe(0); r.turn(-190, 0); expect(r.spin).toBe(0); r.turn(-190, 1 / 60); for (const x of [r.spin, r.calm, r.beat]) expect(Number.isFinite(x)).toBe(true); });
  it("works against the turning before the car has answered, and leaves a fast one alone", () => { const c = turned(CARS.gt!, 50, 0); expect(force(c, { rim: rimAt(200) })).toBeLessThan(-0.05); expect(force(c, { rim: rimAt(-200) })).toBeGreaterThan(0.05); const b = turned(CARS.gt!, 50, 0.1); const still = Object.assign({ ...b }, { vx: 6 }); expect(force(still, { rim: rimAt(-850) }), "it never drives one that is that fast").toBeGreaterThan(-0.02); expect(force(still, { rim: rimAt(0) })).toBeLessThan(-0.1); expect(force(b, { rim: rimAt(850) }), "but it may hold it").toBeLessThan(-0.2); expect(Math.abs(force(b, { tried: false, rim: rimAt(600) })), "nobody knows yet which way it goes").toBeLessThan(0.02); expect(Math.abs(force(b, { rim: rimAt(0, 0.1) }))).toBeLessThan(Math.abs(force(b)) * 0.11); });
  it("a wheel that turns less than the car's own has a softer middle and the same corners", () => { const c = turned(CARS.gt!, 50, 0.01), b = turned(CARS.gt!, 50, 0.1); expect(Math.abs(force(c, { range: 180 }))).toBeLessThan(Math.abs(force(c)) * 0.75); expect(force(c, { range: 900 })).toBe(force(c)); expect(Math.abs(force(b, { range: 180 }) / force(b))).toBeGreaterThan(0.8); });
  it("rubbish in, nothing out", () => { const c = turned(CARS.gt!, 50, 0.1), r = new Rim(); for (const bad of [{ speed: NaN }, { vx: NaN }, { ffb: NaN }, { steer: NaN }, { slip: [NaN, 0, 0, 0] }, { speed: Infinity, vx: Infinity }]) for (const o of [{}, { rim: r, range: 0 }, { range: NaN, tried: false }]) { const p = pull({ ...c, ...bad }, { strength: 1, t: 1, ...o }); expect(Number.isFinite(p.force) && Number.isFinite(p.damp), JSON.stringify(bad)).toBe(true); } r.turn(3, 1 / 60); expect(Number.isFinite(force(c, { rim: r }))).toBe(true); });
});

describe("a wheel that nobody holds", () => {
  const worst: [CarSpec, number][] = [[KART, 25], [CARS.gt!, 80], [CARS.formula!, 90], [GUESTS.shadow!, 100]];
  it.each([[540, 60], [540, 30], [180, 60], [180, 30]])("comes to rest on a straight: %s degrees, %s pictures a second", async (range, fps) => {
    for (const [car, v] of worst) for (const name of ["gears", "direct", "strong"] as const) for (const late of [20, 40]) { const x = await letGo({ car, v, rim: RIMS[name], range, fps, late }), what = `${name} in ${car.id}, ${late} ms late: ${said(x)}`; expect(x.end, what).toBeLessThan(name === "strong" ? 13 : 5); expect(x.swing[3], what).toBeLessThan(name === "strong" ? 45 : 16); expect(x.top, what).toBeLessThan({ gears: 330, direct: 850, strong: 1750 }[name]); if (name === "gears") expect(x.swing[2], what).toBeLessThan(10); }
  });
  it("also with 900 degrees, at the usual strength, and when somebody lets go in the middle of a corner", async () => { for (const [car, v] of [[CARS.stock!, 50], [CARS.proto!, 50], [CARS.volt!, 60]] as const) for (const rim of Object.values(RIMS)) for (const o of [{ range: 900 }, { from: 45 }, { late: 40, from: 45 }]) { const x = await letGo({ car, v, rim, k: 0.7, ...o }); expect(x.end, `${car.id}, ${rim.T} Nm, ${JSON.stringify(o)}: ${said(x)}`).toBeLessThan(3); } });
  it("keeps its pull when it doesn't need any help to calm down", async () => { for (const [car, v] of [[CARS.gt!, 50], [CARS.formula!, 60]] as const) { const x = await letGo({ car, v, rim: RIMS.gears }); expect(Math.min(...x.calm)).toBe(1); expect(x.end).toBeLessThan(0.5); expect(Math.abs(x.rest)).toBeLessThan(8); } });
});

describe("hands at the wheel", () => {
  const car = CARS.gt!, v = 45, rim = RIMS.direct, saw = (hz: number, deg: number, mid = 0) => (t: number): number => mid * Math.min(1, t) + deg * Math.sin(t * hz * 2 * Math.PI);
  /** Seconds with less than four fifths of the pull. */ const gone = (x: { calm: number[] }, fps = 60): number => x.calm.filter((c) => c < 0.8).length / fps;
  it("ordinary driving costs nothing: turning in, correcting, weaving, sawing in the middle of a corner, catching a slide", async () => {
    const ways: Record<string, (t: number) => number> = { weave: saw(1, 60), quick: saw(1.2, 20), corner: saw(2, 12, 60), slide: (t) => 80 * Math.exp(-1.6 * t) * Math.sin(t * 4 * Math.PI), turn: (t) => 110 * (1 - Math.exp(-6 * t)), flick: (t) => (t < 0.45 ? 100 * Math.sin((t / 0.45) * Math.PI) ** 2 : 0) }; for (const [name, hands] of Object.entries(ways)) for (const fps of [30, 60]) { const x = await letGo({ car, v, rim, hands, fps, from: 0, sec: 4 }); expect(Math.min(...x.calm), `${name} at ${fps}`).toBe(1); }
  });
  it("sawing through the middle looks like a loose wheel for a moment, and everything is back within a second and a half", async () => { for (const [hz, deg] of [[1.5, 5], [1.5, 40], [2.5, 20], [3.5, 10]] as const) { const x = await letGo({ car, v, rim, hands: saw(hz, deg), from: 0, sec: 5 }), what = `${hz} Hz, ${deg} degrees`; expect(gone(x), what).toBeLessThan(1.6); expect(x.calm.at(-1), what).toBe(1); } });
  it("whoever takes a loose wheel gets its pull back at once", async () => { for (const r of [RIMS.direct, RIMS.strong]) { const x = await letGo({ car, v: 70, rim: r, sec: 7, hands: (t) => (t < 4 ? null : 40 * Math.sin((t - 4) * 3)) }), i = 4 * 60; expect(x.calm[i - 1]).toBeLessThan(0.7); expect(x.calm.findIndex((c, n) => n > i && c > 0.95) / 60 - 4, `${r.T} Nm`).toBeLessThan(1.3); } });
});

describe("a wheel that takes orders the wrong way round, before the test", () => {
  it("runs off weakly, is noticed, and gets no force until the test is done", async () => {
    for (const [car, v] of [[CARS.gt!, 60], [CARS.proto!, 60], [KART, 20]] as const) for (const rim of [RIMS.direct, RIMS.strong]) for (const range of [900, 540, 180]) { const x = await letGo({ car, v, rim, range, k: 0.7, tried: false, backwards: true, from: 3 }), what = `${car.id}, ${rim.T} Nm, ${range} degrees: ${said(x)}, told after ${x.told}`; expect(x.top, what).toBeLessThan(800); expect(x.told, what).toBeLessThan(range > 180 ? 1 : 5); expect(x.end, what).toBeLessThan(0.5); expect(x.ffb.state).toBe("ready"); expect(x.ffb.words).toMatch(/wrong way/); x.ffb.reversed = true; expect(x.ffb.astray).toBe(false); x.ffb.tried = true; expect(x.ffb.words).toMatch(/pulls/); }
  });
  it("nobody is accused who has the right wheel, loose or in hands", async () => {
    const ways: ((t: number) => number)[] = [(t) => 90 * (1 - Math.exp(-3 * t)), (t) => 60 * Math.sin(t * 7), (t) => 150 * Math.sin(Math.min(1, t / 1.4) * Math.PI), (t) => 40 * Math.sin(t * 3) + 6 * Math.sin(t * 17)]; for (const [car, v] of [[CARS.gt!, 60], [KART, 20]] as const) { for (const hands of ways) for (const fps of [30, 60]) expect((await letGo({ car, v, rim: RIMS.direct, hands, fps, from: 0, sec: 4, tried: false })).told).toBeNaN(); for (const rim of Object.values(RIMS)) for (const range of [180, 540]) { const x = await letGo({ car, v, rim, range, from: 45, sec: 5, tried: false }); expect(x.told).toBeNaN(); expect(x.end).toBeLessThan(5); } }
  });
});
