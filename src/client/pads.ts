/**
 * Controllers: which kind it is, where its buttons sit and what is printed on them. Browsers hand out some controllers
 * already sorted ("standard") and others exactly as the cable delivers them; here all of them come out the same.
 * No browser code, so tests can feed it.
 */
export type Family = "xbox" | "ps" | "switch";
/** The parts of a gamepad object that matter here. */
export interface RawPad { id: string; mapping: string; axes: readonly number[]; buttons: readonly { value: number; pressed: boolean }[] }
export interface PadState { /** Left x, y, right x, y. */ axes: number[]; /** 17 values 0..1 in the standard order. */ b: number[] }
/** Standard positions. */
export const PB = { south: 0, east: 1, west: 2, north: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15, home: 16 } as const;

const NAMES: Record<Family, readonly string[]> = {
  xbox: ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "L3", "R3", "D-pad ↑", "D-pad ↓", "D-pad ←", "D-pad →", "Home"],
  ps: ["✕", "○", "□", "△", "L1", "R1", "L2", "R2", "Create", "Options", "L3", "R3", "D-pad ↑", "D-pad ↓", "D-pad ←", "D-pad →", "PS"],
  switch: ["B", "A", "Y", "X", "L", "R", "ZL", "ZR", "−", "+", "L3", "R3", "D-pad ↑", "D-pad ↓", "D-pad ←", "D-pad →", "Home"],
};
export const familyOf = (id: string): Family => (/054c|dualshock|dualsense|playstation|ps[345]\b|^wireless controller/i.test(id) ? "ps" : /057e|joy-con|nintendo|switch|pro controller/i.test(id) ? "switch" : "xbox");
export const buttonName = (id: string, i: number): string => NAMES[familyOf(id)][i] ?? `Button ${i + 1}`;
/** A name a person would use, without vendor numbers. */
export const padName = (id: string): string => { const s = id.replace(/\s*\((?=[^)]*(vendor|standard|product|0x)).*$/i, "").replace(/^[0-9a-f]{3,4}-[0-9a-f]{3,4}-/i, "").trim().slice(0, 32); return s || "Controller"; };

const WHEEL = /wheel|g25|g27|g29|g920|g923|pro racing|driving force|t150|t248|t300|t500|tmx|t-gt|ts-pc|ts-xw|thrustmaster|fanatec|csl|clubsport|podium|moza|simagic|simucube|cammus|asetek|pedal|heusinkveld|shifter|handbrake/i;
const PAD = /xbox|x-box|xinput|dualshock|dualsense|wireless controller|joy-con|8bitdo|stadia|pro controller|gamepad|joypad|game ?pad|controller/i;
/** Wheels, pedals, shifters and button boxes. Everything else counts as a controller, also one without a name that has two sticks and about as many buttons as a hand can reach. */
export const isWheel = (g: RawPad): boolean => WHEEL.test(g.id) || (g.mapping !== "standard" && g.axes.length > 0 && !PAD.test(g.id) && !(g.axes.length >= 4 && g.buttons.length >= 10 && g.buttons.length <= 20));

/** Where a raw layout keeps things. `t`: trigger axes that rest at -1. `hat`: one axis that holds the whole D-pad. */
interface Layout { axes: [number, number, number, number]; b: readonly number[]; t?: [number, number]; d?: [number, number]; hat?: number }
const LINUX_X: Layout = { axes: [0, 1, 3, 4], b: [0, 1, 2, 3, 4, 5, -1, -1, 6, 7, 9, 10, -1, -1, -1, -1, 8], t: [2, 5], d: [6, 7] };
const LINUX_P: Layout = { axes: [0, 1, 3, 4], b: [0, 1, 3, 2, 4, 5, 6, 7, 8, 9, 11, 12, -1, -1, -1, -1, 10], t: [2, 5], d: [6, 7] };
const DIRECT_P: Layout = { axes: [0, 1, 2, 5], b: [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11, -1, -1, -1, -1, 12], t: [3, 4], hat: 9 };
const DIRECT: Layout = { axes: [0, 1, 2, 5], b: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, -1, -1, -1, -1, 12], hat: 9 };
const PLAIN: Layout = { axes: [0, 1, 2, 3], b: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] };
const layoutOf = (g: RawPad): Layout => { if (g.mapping === "standard") return PLAIN; const ps = familyOf(g.id) === "ps"; if (g.axes.length >= 10) return ps ? DIRECT_P : DIRECT; if (g.axes.length >= 8) return ps || g.buttons.length >= 13 ? LINUX_P : LINUX_X; return PLAIN; };
/** Trigger axes read 0 until they first move, which would be half throttle. They count from the first time they show something else. */
const awake = new Set<string>();
/** Any controller, sorted into the standard order. */
export function stateOf(g: RawPad): PadState {
  const L = layoutOf(g), ax = (i: number): number => g.axes[i] ?? 0, b = L.b.map((i) => (i < 0 ? 0 : Math.max(g.buttons[i]?.value ?? 0, g.buttons[i]?.pressed ? 1 : 0)));
  L.t?.forEach((i, k) => { const v = ax(i), key = `${g.id}/${i}`; if (v !== 0) awake.add(key); if (awake.has(key)) b[6 + k] = Math.max(b[6 + k]!, (v + 1) / 2); });
  if (L.d) { const x = ax(L.d[0]), y = ax(L.d[1]); if (y < -0.5) b[12] = 1; if (y > 0.5) b[13] = 1; if (x < -0.5) b[14] = 1; if (x > 0.5) b[15] = 1; }
  // Eight directions on one axis, clockwise from up at -1. Let go, it reads beyond 1.
  if (L.hat !== undefined && g.axes.length > L.hat) { const v = ax(L.hat), k = Math.round(((v + 1) * 7) / 2); if (v >= -1.01 && v <= 1.01 && !(v === 0 && !awake.has(`${g.id}/hat`))) { awake.add(`${g.id}/hat`); if (k === 7 || k <= 1) b[12] = 1; if (k >= 1 && k <= 3) b[15] = 1; if (k >= 3 && k <= 5) b[13] = 1; if (k >= 5 && k <= 7) b[14] = 1; } else if (v !== 0) awake.add(`${g.id}/hat`); }
  return { axes: L.axes.map(ax), b };
}
const rested = new Set<string>();
/** A stick counts in menus once it has been seen at rest. On Windows other devices can pass for a controller and hold an axis at its end for ever, and a pedal rests there too: they would keep the menu to themselves. */
export const atHome = (key: string, x: number, y: number): boolean => { if (Math.hypot(x, y) < 0.35) rested.add(key); return rested.has(key); };
/** Stick travel to steering: a dead centre, then a curve that is gentle in the middle. */
export function stick(x: number, dead: number, curve: number): number { const m = Math.min(1, Math.max(0, (Math.abs(x) - dead) / Math.max(0.05, 0.96 - dead))); return Math.sign(x) * m ** curve; }
/** The stick for looking around, as the direction one looks in and how far, 0..1: a round dead centre, and full before the very edge. */
export function gaze(x: number, y: number): [number, number] { const r = Math.hypot(x, y), m = Math.min(1, Math.max(0, (r - 0.2) / 0.7)); return m ? [(x / r) * m, (y / r) * m] : [0, 0]; }
/** A trigger's first few percent are play. */
export const trigger = (v: number): number => Math.min(1, Math.max(0, (v - 0.04) / 0.92));
