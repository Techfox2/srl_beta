/**
 * The circuits of the last series, drawn as corners: where, how tight, how high, how steep, and what the road between them runs on.
 * Writes src/sim/realms.data.ts. Usage: node tools/realms.ts [write]   without "write" it only checks and prints.
 */
import { writeFileSync } from "node:fs";
import { getLine } from "../src/sim/catalog.ts";
import { buildTrack, trackProblems, type TrackNode, type TrackSpec } from "../src/sim/track.ts";

/** x, z: where the straights before and after the corner would meet. r: radius. y: height. b: banking in degrees, always into the corner, if it is not the usual one for its radius. w: width of the road. */
interface Bend { x: number; z: number; r: number; y: number; b?: number; w?: number; /** The road after this corner: a bridge with rails close by, or solid ground. */ after?: "bridge" | "land"; /** The corner itself is a bridge as well. */ over?: 1; }
interface Plan { id: string; name: string; realm: string; time: TrackSpec["theme"]["time"]; width: number; /** Room beside the road on solid ground. */ room: number; /** Metres along the straight before the first corner where the line is. */ line: number; /** What lies beside the road on solid ground. Tarmac if left out. */ run?: TrackSpec["runoff"]; bends: Bend[] }
const RAIL = 1.3;
/** These cars take a bend at three times the speed of others, so every bend is banked: ten degrees for the slowest, and the wider, the steeper. */
const leaning = (r: number): number => Math.round(Math.min(24, 10 + Math.max(0, r - 50) * 0.13));
/** Metres more in bends, where the road is needed. */
const WIDER = 3;
export const PLANS: Plan[] = [
  // Seven islands in the sea, seven bridges between them. The road leaves each of them as soon as it knows its way round.
  { id: "seven-isles", name: "Seven Isles", realm: "isles", time: "night", width: 21, room: 12, run: "grass", line: 720, bends: [
    { x: 700, z: 560, r: 105, y: 5, after: "bridge" }, { x: 1040, z: 170, r: 120, y: 17, after: "land" }, { x: 770, z: -30, r: 52, y: 22, after: "bridge" }, { x: 1130, z: -480, r: 115, y: 31, after: "land" }, { x: 820, z: -730, r: 125, y: 24, after: "bridge" },
    { x: 330, z: -540, r: 58, y: 10, after: "land" }, { x: 190, z: -680, r: 58, y: 9, after: "bridge" }, { x: -420, z: -650, r: 140, y: 34, after: "bridge" }, { x: -560, z: -210, r: 85, y: 16, after: "land" }, { x: -300, z: 60, r: 54, y: 8, after: "bridge" }, { x: -900, z: 10, r: 78, y: 13, after: "bridge" }, { x: -1080, z: 560, r: 130, y: 4, after: "land" }] },
  // Out along one shore of a fjord, over it, back along the other one high up in the rock, and over it again.
  { id: "ljosfjord", name: "Ljosfjord", realm: "fjord", time: "night", width: 20.5, room: 12, run: "grass", line: 700, bends: [
    { x: 640, z: 390, r: 330, y: 3, after: "land" }, { x: 1010, z: 470, r: 190, y: 12, after: "land" }, { x: 1390, z: 300, r: 95, y: 26, after: "bridge" }, { x: 1300, z: -330, r: 85, y: 47, after: "land" }, { x: 900, z: -440, r: 190, y: 66, after: "land" }, { x: 560, z: -330, r: 60, y: 60, after: "land" }, { x: 420, z: -520, r: 62, y: 56, after: "land" },
    { x: 20, z: -400, r: 210, y: 44, after: "land" }, { x: -420, z: -500, r: 170, y: 30, after: "land" }, { x: -700, z: -330, r: 48, y: 17, after: "bridge" }, { x: -560, z: 20, r: 60, y: 11, after: "bridge" }, { x: -900, z: 180, r: 75, y: 7, after: "land" }, { x: -900, z: 390, r: 80, y: 2, after: "land" }] },
  // Up through the wood, and then down the slope where people used to ski, gate after gate, into the stadium.
  { id: "nightfall-run", name: "Nightfall Run", realm: "piste", time: "night", width: 20, room: 12, run: "grass", line: 640, bends: [
    { x: 620, z: 640, r: 95, y: 0, after: "land" }, { x: 930, z: 380, r: 130, y: 24, after: "land" }, { x: 860, z: -60, r: 170, y: 72, after: "land" }, { x: 1040, z: -480, r: 120, y: 118, after: "bridge" }, { x: 660, z: -880, r: 105, y: 172, after: "land" }, { x: 180, z: -960, r: 66, y: 206, after: "land" },
    { x: 60, z: -650, r: 108, y: 182, after: "land" }, { x: 360, z: -420, r: 108, y: 143, after: "land" }, { x: 60, z: -190, r: 112, y: 104, after: "land" }, { x: 340, z: 60, r: 100, y: 66, after: "land" }, { x: -60, z: 260, r: 150, y: 33, after: "land" }, { x: -520, z: 230, r: 120, y: 12, after: "land" }, { x: -760, z: 640, r: 122, y: 0, after: "land" }] },
  // Once round the crater, down to the lake of fire, over it, and out again.
  { id: "cinder-rim", name: "Cinder Rim", realm: "magma", time: "night", width: 20.5, room: 11, line: 560, bends: [
    { x: 520, z: 640, r: 140, y: 0, after: "land" }, { x: 860, z: 260, r: 170, y: 26, after: "land" }, { x: 900, z: -260, r: 190, y: 58, after: "land" }, { x: 480, z: -640, r: 130, y: 78, after: "land" }, { x: 160, z: -380, r: 60, y: 50, after: "land" }, { x: 330, z: -80, r: 70, y: 16, after: "bridge" },
    { x: -190, z: 120, r: 65, y: -6, after: "bridge" }, { x: -60, z: -420, r: 80, y: 24, after: "land" }, { x: -480, z: -640, r: 150, y: 52, after: "land" }, { x: -880, z: -240, r: 165, y: 40, after: "land" }, { x: -620, z: 120, r: 48, y: 18, after: "land" }, { x: -840, z: 420, r: 90, y: 8, after: "land" }, { x: -640, z: 640, r: 95, y: 1, after: "land" }] },
  // From platform to platform, and twice down into a tube of glass.
  { id: "glass-deep", name: "Glass Deep", realm: "abyss", time: "night", width: 21, room: 12, line: 700, bends: [
    { x: 640, z: 430, r: 105, y: 4, after: "land" }, { x: 760, z: 60, r: 130, y: 0, after: "bridge" }, { x: 1180, z: -240, r: 165, y: -34, after: "bridge", over: 1 }, { x: 760, z: -560, r: 60, y: 4, after: "land" }, { x: 560, z: -430, r: 60, y: 6, after: "land" }, { x: 260, z: -640, r: 140, y: 12, after: "bridge" },
    { x: -260, z: -520, r: 170, y: -30, after: "bridge", over: 1 }, { x: -640, z: -700, r: 135, y: -14, after: "bridge", over: 1 }, { x: -900, z: -300, r: 110, y: 8, after: "land" }, { x: -560, z: -80, r: 50, y: 14, after: "bridge" }, { x: -880, z: 190, r: 80, y: 7, after: "land" }, { x: -780, z: 430, r: 105, y: 4, after: "land" }] },
  // A motorway that nobody finished: storeys above each other, through a house, round a ramp.
  { id: "skyway-nine", name: "Skyway Nine", realm: "heights", time: "night", width: 22, room: 9, line: 840, bends: [
    { x: 820, z: 560, r: 135, y: 0, after: "bridge" }, { x: 1010, z: 40, r: 170, y: 26, after: "bridge", over: 1 }, { x: 500, z: -160, r: 90, y: 38, after: "bridge" }, { x: 760, z: -620, r: 125, y: 58, after: "bridge" }, { x: 240, z: -760, r: 110, y: 66, after: "bridge" }, { x: 80, z: -300, r: 55, y: 44, after: "land" }, { x: -90, z: -390, r: 55, y: 42, after: "bridge" },
    { x: -480, z: -190, r: 105, y: 28, after: "bridge" }, { x: -420, z: -760, r: 120, y: 14, after: "bridge" }, { x: -980, z: -600, r: 150, y: 20, after: "bridge", over: 1 }, { x: -900, z: 60, r: 95, y: 30, after: "bridge" }, { x: -560, z: 220, r: 60, y: 18, after: "bridge" }, { x: -880, z: 560, r: 120, y: 1, after: "land" }] },
  // Over the cracks of a glacier and once right through it.
  { id: "frostspan", name: "Frostspan", realm: "glacier", time: "night", width: 20, room: 12, line: 620, bends: [
    { x: 560, z: 470, r: 100, y: 0, after: "land" }, { x: 880, z: 180, r: 140, y: 18, after: "bridge" }, { x: 780, z: -340, r: 150, y: 46, after: "bridge" }, { x: 300, z: -540, r: 75, y: 72, after: "land" }, { x: 420, z: -150, r: 85, y: 52, after: "land" }, { x: 40, z: -60, r: 50, y: 40, after: "bridge" }, { x: -120, z: -520, r: 120, y: 60, after: "land" },
    { x: -620, z: -600, r: 130, y: 44, after: "bridge" }, { x: -860, z: -180, r: 110, y: 22, after: "land" }, { x: -470, z: 40, r: 58, y: 12, after: "land" }, { x: -760, z: 300, r: 85, y: 4, after: "land" }, { x: -700, z: 470, r: 80, y: 0, after: "land" }] },
  // Six islands in the sky. The largest has the pits, two have the chicanes, bridges in between.
  { id: "cloudholm", name: "Cloudholm", realm: "islands", time: "night", width: 21, room: 13, line: 760, bends: [
    { x: 700, z: 520, r: 115, y: 0, after: "land" }, { x: 920, z: 110, r: 150, y: 20, after: "bridge" }, { x: 600, z: -70, r: 62, y: 34, after: "bridge" }, { x: 780, z: -450, r: 130, y: 54, after: "bridge" }, { x: 380, z: -700, r: 150, y: 62, after: "bridge" },
    { x: 70, z: -400, r: 58, y: 42, after: "land" }, { x: -70, z: -520, r: 58, y: 38, after: "bridge" }, { x: -470, z: -690, r: 160, y: 48, after: "bridge" }, { x: -840, z: -370, r: 125, y: 30, after: "bridge" }, { x: -500, z: -40, r: 52, y: 13, after: "bridge" }, { x: -860, z: 190, r: 95, y: 3, after: "land" }, { x: -800, z: 520, r: 120, y: 0, after: "land" }] },
  // Long bends in grey dust, faster than anywhere else.
  { id: "tranquil-basin", name: "Tranquil Basin", realm: "lunar", time: "night", width: 22, room: 14, line: 760, bends: [
    { x: 760, z: 600, r: 190, y: 0, after: "land" }, { x: 1120, z: 120, r: 230, y: 14, after: "land" }, { x: 900, z: -480, r: 200, y: 34, after: "bridge" }, { x: 340, z: -640, r: 90, y: 40, after: "land" }, { x: 420, z: -230, r: 100, y: 22, after: "land" }, { x: -20, z: -100, r: 65, y: 10, after: "bridge" }, { x: -160, z: -620, r: 170, y: 28, after: "land" },
    { x: -820, z: -720, r: 210, y: 44, after: "land" }, { x: -1120, z: -160, r: 180, y: 26, after: "bridge" }, { x: -640, z: 100, r: 60, y: 8, after: "land" }, { x: -900, z: 600, r: 150, y: 0, after: "land" }] },
  // A ring above the weather. Two long arcs with the steepest banks of all, and the hub in the middle.
  { id: "zenith-ring", name: "Zenith Ring", realm: "orbit", time: "night", width: 23, room: 10, line: 900, bends: [
    { x: 900, z: 700, r: 260, y: 0, after: "bridge" }, { x: 1300, z: 120, r: 300, y: 22, after: "bridge", over: 1 }, { x: 1060, z: -560, r: 280, y: 40, after: "bridge" }, { x: 420, z: -760, r: 95, y: 30, after: "bridge" }, { x: 330, z: -190, r: 60, y: 12, after: "land" }, { x: 110, z: -290, r: 60, y: 12, after: "land" }, { x: -80, z: -110, r: 75, y: 14, after: "bridge" },
    { x: -380, z: -700, r: 130, y: 36, after: "bridge" }, { x: -1060, z: -660, r: 280, y: 52, after: "bridge" }, { x: -1300, z: 60, r: 290, y: 30, after: "bridge", over: 1 }, { x: -940, z: 330, r: 110, y: 12, after: "bridge" }, { x: -1020, z: 700, r: 150, y: 0, after: "land" }] },
];

/** Straights and arcs, sampled so that the game's own curve through the points stays where it was drawn. */
export function lay(P: Plan): TrackSpec {
  const B = P.bends, n = B.length, unit = (a: Bend, b: Bend): [number, number, number] => { const x = b.x - a.x, z = b.z - a.z, l = Math.hypot(x, z); return [x / l, z / l, l]; };
  // Each corner: where the arc begins and ends.
  const arcs = B.map((c, i) => { const [ax, az] = unit(B[(i + n - 1) % n]!, c), [bx, bz] = unit(c, B[(i + 1) % n]!), th = Math.atan2(ax * bz - az * bx, ax * bx + az * bz), cut = c.r * Math.tan(Math.abs(th) / 2), side = Math.sign(th); return { th, cut, a: [c.x - ax * cut, c.z - az * cut] as const, b: [c.x + bx * cut, c.z + bz * cut] as const, dir: [ax, az] as const, m: [c.x - ax * cut - az * side * c.r, c.z - az * cut + ax * side * c.r] as const, side }; });
  const pts: { x: number; z: number; s: number; corner: number; f: number; free: number }[] = []; let s = 0; const from = { x: 0, z: 0 };
  { const last = arcs[n - 1]!, first = arcs[0]!, [ux, uz, l] = (() => { const x = first.a[0] - last.b[0], z = first.a[1] - last.b[1], L = Math.hypot(x, z); return [x / L, z / L, L] as const; })(), q = Math.min(l - 150, P.line - last.cut); from.x = last.b[0] + ux * q; from.z = last.b[1] + uz * q; }
  const straight = (x0: number, z0: number, x1: number, z1: number, after: number, whole: boolean, o0 = false, o1 = false): void => { const L = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.round(L / 42)); for (let i = 0; i < k; i++) { const f = i / k; pts.push({ x: x0 + (x1 - x0) * f, z: z0 + (z1 - z0) * f, s: s + L * f, corner: -1 - after, f, free: whole ? Math.min(o0 ? 1e4 : f * L, o1 ? 1e4 : (1 - f) * L) : 0 }); } s += L; };
  straight(from.x, from.z, arcs[0]!.a[0], arcs[0]!.a[1], n - 1, false);
  const mid: number[] = [];
  for (let i = 0; i < n; i++) {
    const q = arcs[i]!, c = B[i]!, L = Math.abs(q.th) * c.r, k = Math.max(3, Math.round(L / Math.max(17, Math.min(34, c.r * 0.24)))); mid[i] = s + L / 2;
    for (let j = 0; j < k; j++) { const f = j / k, a = q.th * f, x = q.a[0] - q.m[0], z = q.a[1] - q.m[1]; pts.push({ x: q.m[0] + x * Math.cos(a) - z * Math.sin(a), z: q.m[1] + x * Math.sin(a) + z * Math.cos(a), s: s + L * f, corner: i, f, free: 0 }); } s += L;
    if (i < n - 1) straight(q.b[0], q.b[1], arcs[i + 1]!.a[0], arcs[i + 1]!.a[1], i, true, !!c.over, !!B[i + 1]!.over); else straight(q.b[0], q.b[1], from.x, from.z, i, false);
  }
  const len = s, ease = (f: number): number => f * f * f * (f * (f * 6 - 15) + 10), height = (at: number): number => { /* The line and the pits lie level. */ const K: [number, number][] = [[-(len - mid[n - 1]!) * 0.9, B[n - 1]!.y], [Math.min(250, mid[0]! * 0.5), B[0]!.y], ...mid.map((m, i): [number, number] => [m, B[i]!.y]), [len - (len - mid[n - 1]!) * 0.9, B[n - 1]!.y], [len + 250, B[0]!.y]]; let i = 0; while (i < K.length - 2 && at > K[i + 1]![0]) i++; const [a, y] = K[i]!, [b, z] = K[i + 1]!, f = Math.min(1, Math.max(0, (at - a) / (b - a))); return y + (z - y) * (f * 0.45 + ease(f) * 0.55); };
  // The banking of a bend begins before the wheel is turned and dies out after it. Between two bends that lean against each other it goes through level on its way.
  const step = (x: number): number => { const f = Math.min(1, Math.max(0, x)); return f * f * (3 - 2 * f); };
  // Steep one way and at once steep the other way throws a car off the road. So the closer the next bend to the other side, the flatter both of them, and the wider the road.
  const gap = (i: number): number => { let m = 1e4; for (const [a, b] of [[(i + n - 1) % n, i], [i, (i + 1) % n]] as const) if (arcs[a]!.side !== arcs[b]!.side) m = Math.min(m, Math.hypot(arcs[b]!.a[0] - arcs[a]!.b[0], arcs[b]!.a[1] - arcs[a]!.b[1])); return m; };
  const degs = B.map((c, i) => c.b ?? Math.min(leaning(c.r), 4 + gap(i) * 0.05)), tight = B.map((_, i) => 1 - step((gap(i) - 60) / 200));
  const lean = (at: number): number => { let sum = 0; for (let i = 0; i < n; i++) { const deg = degs[i]!, half = (Math.abs(arcs[i]!.th) * B[i]!.r) / 2, /* The edges of a wide road rise and fall by metres. If that happens at once, they throw the car. */ way = Math.max(70, deg * 7.5); let d = Math.abs(at - mid[i]!); d = Math.min(d, len - d); sum -= arcs[i]!.side * deg * step((half + way * 0.6 - d) / way); } return sum; };
  // The road grows wider well before a bend, and narrow again after it.
  const wide = (at: number): number => { let m = 0; for (let i = 0; i < n; i++) { const half = (Math.abs(arcs[i]!.th) * B[i]!.r) / 2; let d = Math.abs(at - mid[i]!); d = Math.min(d, len - d); m = Math.max(m, ((B[i]!.w ?? P.width + WIDER + 3 * tight[i]!) - P.width) * step((half + 130 - d) / 130)); } return P.width + m; };
  const nodes: TrackNode[] = pts.map((p) => {
    const on = p.corner >= 0, c = on ? B[p.corner]! : null, bridge = on ? !!c!.over : p.free > 34 && B[-1 - p.corner]!.after === "bridge";
    return { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, y: Math.round(height(p.s) * 100) / 100, b: Math.round(lean(p.s) * 10) / 10, w: Math.round(wide(p.s) * 10) / 10, ...(bridge ? { m: RAIL } : {}) };
  });
  return { v: 1, id: P.id, name: P.name, author: "SRL", kind: "road", margin: P.room, runoff: P.run ?? "tarmac", theme: { time: P.time, setting: "void", realm: P.realm as NonNullable<TrackSpec["theme"]["realm"]> }, nodes };
}

const specs = PLANS.map(lay);
for (const s of specs) { const t = buildTrack(s), bad = trackProblems(s), L = getLine(t, "zenith"); let up = 0, dn = 0, bank = 0; for (const g of t.grade) { up = Math.max(up, g); dn = Math.min(dn, g); } for (const q of t.bank) bank = Math.max(bank, Math.abs(q)); console.log(s.id.padEnd(15), `${Math.round(t.length)} m, ${s.nodes.length} nodes, height ${(t.bounds.maxY - t.bounds.minY).toFixed(0)}, slope +${(up * 100).toFixed(0)}/${(dn * 100).toFixed(0)}%, banks up to ${((Math.atan(bank) * 180) / Math.PI).toFixed(0)}, pits ${t.pit ? t.pit.len.toFixed(0) : t.noPit}, zenith ${L.time.toFixed(1)} s, slowest ${(Math.min(...L.v) * 3.6).toFixed(0)} fastest ${(Math.max(...L.v) * 3.6).toFixed(0)}`, bad.join(" | ")); }
if (process.argv[2] === "write") writeFileSync(new URL("../src/sim/realms.data.ts", import.meta.url), `/** The circuits of the last series, written by tools/realms.ts. Don't edit by hand: change the plan there. */\nimport type { TrackSpec } from "./track.ts";\nexport const REALMS: TrackSpec[] = JSON.parse(\`[\n${specs.map((s) => JSON.stringify(s)).join(",\n")}\n]\`) as TrackSpec[];\n`);
