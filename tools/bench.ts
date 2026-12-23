/** Physics and AI bench: straight line, skidpad, solo laps and full grids. Usage: npm run bench -- [car|solo|grid] [car, circuit or "real"] */
import { CARS } from "../src/sim/cars.ts";
import { getLine, getTrack } from "../src/sim/catalog.ts";
import { Race } from "../src/sim/race.ts";
import { VOLT } from "../src/sim/special.ts";
import { createVehicle, DT, FULL_ASSISTS, noControls, place, stepVehicle } from "../src/sim/vehicle.ts";

const what = process.argv[2] ?? "all", only = process.argv[3];
const flat = getTrack("larkmoor-superspeedway");
if (what === "all" || what === "car") for (const [id, mul] of [...Object.keys(CARS).map((k): [string, number] => [k, 1]), ["volt", VOLT.surge / VOLT.race]] as [string, number][]) {
  const c = createVehicle(CARS[id]!), u = noControls(); c.powerMul = mul;
  // A flat, straight stretch: the track's own frame is used with grip limits only.
  const t = { ...flat, k: flat.k, bank: new Float64Array(flat.n), grade: new Float64Array(flat.n), px: Float64Array.from({ length: flat.n }, (_, i) => i * flat.ds), pz: new Float64Array(flat.n), py: new Float64Array(flat.n), tx: new Float64Array(flat.n).fill(1), tz: new Float64Array(flat.n), wallL: new Float64Array(flat.n).fill(900), wallR: new Float64Array(flat.n).fill(900), hw: new Float64Array(flat.n).fill(800) };
  place(c, t, 20, 0, 0);
  for (let i = 0; i < 480; i++) stepVehicle(c, t, { ...u, brake: 0 }, FULL_ASSISTS);
  const rest = c.p.y; let t100 = 0, t200 = 0, x = 0; u.throttle = 1;
  for (let i = 0; i < 240 * 40 && c.p.x < 3700; i++) { stepVehicle(c, t, u, FULL_ASSISTS); x = i * DT; if (!t100 && c.vx > 27.8) t100 = x; if (!t200 && c.vx > 55.6) t200 = x; }
  const top = c.vx; const tel = `yaw ${(c.w.y).toFixed(3)}`;
  place(c, t, 20, 0, 55.6); const x0 = c.p.x; u.throttle = 0; u.brake = 1;
  let pitch = 0; for (let i = 0; i < 2400 && c.vx > 0.5; i++) { stepVehicle(c, t, u, FULL_ASSISTS); pitch = Math.min(pitch, c.ax); }
  const stop = c.p.x - x0;
  // Skidpad: hold 40 m/s, wind on lock, record the best lateral g.
  place(c, t, 1500, 0, 40); let g = 0; u.brake = 0; let roll = 0;
  for (let i = 0; i < 240 * 6; i++) { u.steer = Math.min(1, i / 1800); u.throttle = c.vx < 40 ? 0.6 : 0.1; stepVehicle(c, t, u, FULL_ASSISTS); g = Math.max(g, Math.abs(c.ay) / 9.81); roll = Math.max(roll, Math.abs(c.comp[0]! - c.comp[1]!)); }
  console.log((mul > 1 ? `${id}, surge` : id).padEnd(13), `rest ${rest.toFixed(3)}`, `0-100 ${t100.toFixed(2)}`, `0-200 ${t200.toFixed(2)}`, `top ${(top * 3.6).toFixed(0)}`, `200-0 ${stop.toFixed(0)}m peak ${(pitch / 9.81).toFixed(2)}g`, `lat@40 ${g.toFixed(2)}g`, `roll ${(roll * 1000).toFixed(0)}mm`, tel);
}
const pairs: [string, string][] = [["stock", "dustvale-bowl"], ["stock", "proving-oval"], ["stock", "brinecliff-speedway"], ["stock", "larkmoor-superspeedway"], ["cup", "fernhallow-park"], ["cup", "port-vellamy"], ["gt", "copperbeck-ridge"], ["gt", "fernhallow-park"], ["formula-oval", "brinecliff-speedway"], ["formula-oval", "larkmoor-superspeedway"], ["formula", "copperbeck-ridge"], ["formula", "fernhallow-park"], ["volt", "port-vellamy"], ["proto", "copperbeck-ridge"]];
/** Real circuits, each with a car that belongs there. */
const world: [string, string][] = [["gt", "francorchamps"], ["formula", "monza"], ["formula", "suzuka"], ["formula", "silverstone"], ["cup", "zandvoort"], ["proto", "saopaulo"], ["gt", "bathurst"], ["cup", "monterey"], ["gt", "spielberg"], ["proto", "imola"], ["gt", "nordschleife"], ["formula", "monaco"], ["volt", "monaco"], ["cup", "macau"], ["formula", "baku"], ["formula", "singapore"], ["formula", "lasvegas"], ["volt", "longbeach"], ["volt", "nuremberg"], ["volt", "pau"], ["proto", "daytona"], ["stock", "daytona"], ["stock", "daytonaoval"], ["formula-oval", "speedwayoval"], ["formula", "speedway"], ["stock", "concord"], ["gt", "klettwitz"], ["cup", "loudon"], ["gt", "monza10"]];
const chosen = only === "real" ? world : [...pairs, ...(only ? world : [])].filter(([c, t]) => !only || only.split(",").some((o) => o === c || o === t || o === `${c}@${t}`));
if (what === "all" || what === "solo") for (const [car, tr] of chosen) {
  const t = getTrack(tr), l = getLine(t, car);
  const r = new Race(t, { car, laps: 3, seed: 5, mode: "practice", duration: l.time * 3.3 + 20, damage: 0, wet: false, rolling: false, steward: false }, [{ id: "a", name: "A", num: 1, look: 1, ai: { skill: 1, nerve: 0.5, steady: 1 } }]);
  let off = 0, hits = 0, top = 0, slow = 0;
  for (let i = 0; i < 240 * (l.time * 3.3 + 20); i++) { r.step(); const c = r.cars[0]!; if (Math.abs(c.loc.d) > t.hw[c.loc.i]! + 0.3) off += DT; hits += c.impacts.length ? 1 : 0; top = Math.max(top, c.vx); if (c.vx < 4) slow += DT; }
  const s = r.st[0]!;
  console.log(car.padEnd(13), tr.padEnd(24), `profile ${l.time.toFixed(2)}`, `best ${s.best.toFixed(2)}`, `last ${s.last.toFixed(2)}`, `top ${(top * 3.6).toFixed(0)}`, `off ${off.toFixed(1)}s`, `hits ${hits}`, `slow ${slow.toFixed(1)}`, `temp ${r.cars[0]!.temp.map((x) => x.toFixed(0)).join("/")}`, `wear ${r.cars[0]!.wear.map((x) => x.toFixed(3)).join("/")}`);
}
if (what === "all" || what === "grid") for (const [car, tr] of chosen) {
  const t = getTrack(tr), l = getLine(t, car), laps = Math.max(2, Math.round(200 / l.time));
  const r = new Race(t, { car, laps, seed: 9, mode: "race", damage: 0.5, wet: false, rolling: false, steward: true }, Array.from({ length: 21 }, (_, i) => ({ id: "a" + i, name: "A" + i, num: i, look: i, ai: { skill: 1 - i * 0.02, nerve: 0.5, steady: 0.7 } })));
  r.entrants.reverse;
  r.start(); const t0 = performance.now(); let steps = 0, passes = 0, hits = 0, big = 0, wall = 0;
  while (r.phase !== "done" && steps < 240 * 900) { r.step(); steps++; for (const e of r.events) { if (e.type === "pass") passes++; if (e.type === "hit") { hits++; if (e.dv > 4) { if (e.other < 0) wall++; else big++; } } } r.events.length = 0; }
  const ms = (performance.now() - t0) / steps * 4;
  console.log(car.padEnd(13), tr.padEnd(24), `laps ${laps}`, `passes ${passes}`, `hits ${hits} car>4 ${big} wall>4 ${wall}`, `out ${r.st.filter((s) => s.out).length}`, `spread ${(r.st[r.order.filter((o) => !r.st[o]!.out).at(-1)!]!.finished - r.winnerAt).toFixed(1)}s`, `${ms.toFixed(2)} ms/60Hz frame`, r.order.slice(0, 6).join(","));
}
