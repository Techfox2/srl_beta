/**
 * Car classes. One entry per SRL series; every car on a grid uses the same numbers, AI included.
 * Units: SI (kg, m, N, rad). Local axes: +x right, +y up, -z forward. z offsets are from the centre of mass.
 */
export type SeriesId = "stock" | "cup" | "gt" | "formula" | "volt" | "proto" | "zenith" | "kart" | "safety" | "shadow";
/** The one trick each series is known for (see special.ts). */
export type SpecialKind = "slingshot" | "push" | "redline" | "drs" | "override" | "surge" | "hybrid" | "vortex" | "none";

export interface CarSpec {
  id: string;
  series: SeriesId;
  mass: number;
  /** Radii of gyration, m: pitch, yaw, roll. */ gyr: [number, number, number];
  /** Centre of mass height, m. */ cg: number;
  /** Distance from the centre of mass to each axle, m. */ a: number; b: number;
  /** Half track width, m. */ tf: number; tr: number;
  rf: number; rr: number;
  /** Wheel width, m (for drawing and contact). */ wf: number; wr: number;
  /** Body box half extents and the box centre height above ground, m. */ hx: number; hy: number; hz: number; boxY: number;
  /** z of the box centre relative to the centre of mass. */ boxZ: number;
  /** Suspension: ride frequency (Hz) and damping ratio, anti-roll stiffness (N/m), bump travel (m). */
  freqF: number; freqR: number; zeta: number; arbF: number; arbR: number; travel: number;
  muF: number; muR: number;
  /** Slip angle (rad) and slip ratio at peak grip; share of grip left when sliding. */
  peakA: number; peakK: number; slide: number;
  steerMax: number;
  /** Torque curve [rpm, share of peak], peak torque Nm. */ torque: [number, number][]; peakTq: number;
  idle: number; redline: number;
  gears: number[]; final: number; shiftTime: number;
  /** Share of drive torque sent to the front axle, and diff locking (Nm per rad/s). */ driveF: number; lock: number; /** The split between the axles follows the weight on them, moment by moment. */ active?: boolean;
  /** Total brake torque Nm and the front share. */ brake: number; bias: number;
  cdA: number; clF: number; clR: number;
  /** How strongly the wake of a car ahead cuts drag (0..1) and front downforce (0..1). */ tow: number; dirty: number;
  special: SpecialKind;
  openWheel: boolean;
  /** AI grip use, calibrated by tools/bench.ts so the fastest driver laps cleanly at the limit. */ aiGrip: number;
  /** Share of the usual inertia of a wheel, for small ones. */ spin?: number; /** One gear and a clutch that slips until the engine turns fast enough. */ clutch?: boolean; /** How quickly its tail comes to rest by itself, 1/s, where it isn't the usual. */ settle?: number; /** For cars that corner far harder than others at speed: keys, sticks and thumbs steer round the middle as if it could only pull this many g. All the way over is still all it has. */ calm?: number;
  /** What is different outside a race: more wing, more drag, and the motors at full power. */ quali?: { cdA: number; clF: number; clR: number; peakTq: number };
}

const V8: [number, number][] = [[0, 0.5], [2000, 0.68], [4000, 0.88], [6000, 1], [7500, 0.98], [8800, 0.9], [9400, 0.72]];
const FLAT6: [number, number][] = [[0, 0.45], [2500, 0.66], [4500, 0.86], [6200, 1], [7600, 0.97], [8600, 0.86], [9000, 0.7]];
const TURBO: [number, number][] = [[0, 0.4], [2500, 0.72], [4000, 0.97], [5500, 1], [6800, 0.95], [7600, 0.84], [8000, 0.6]];
/** Two litres and four cylinders that want to be turned: 530 kW, all of it above eight thousand. */
const V4T: [number, number][] = [[0, 0.36], [3000, 0.66], [4800, 0.94], [6200, 1], [7600, 0.97], [8600, 0.9], [9100, 0.8], [9500, 0.55]];
const V6H: [number, number][] = [[0, 0.4], [4000, 0.7], [7000, 0.92], [10000, 1], [11500, 0.95], [12600, 0.86], [13200, 0.6]];
/** Full pull first, then whatever the power leaves of it: nine tenths at 80 km/h, all of it from 170 up to the limiter. */
const MOTOR: [number, number][] = [[0, 1], [5000, 1], [6000, 0.806], [7000, 0.698], [8300, 0.6], [10000, 0.522], [12200, 0.4365], [15000, 0.355], [18500, 0.2878], [23600, 0.2254]];
/** A turbine that drives motors: all of it from standing still, and it only gives in near the top. */
const TURBINE: [number, number][] = [[0, 1], [5000, 1], [9000, 0.96], [12500, 0.86], [14200, 0.76], [15200, 0.62]];

export const CARS: Record<string, CarSpec> = {
  stock: {
    id: "stock", series: "stock", mass: 1540, gyr: [1.42, 1.5, 0.62], cg: 0.44, a: 1.36, b: 1.43, tf: 0.8, tr: 0.8,
    rf: 0.345, rr: 0.345, wf: 0.3, wr: 0.3, hx: 0.98, hy: 0.62, hz: 2.44, boxY: 0.72, boxZ: 0.02,
    freqF: 3.1, freqR: 2.9, zeta: 0.8, arbF: 34000, arbR: 30000, travel: 0.1,
    muF: 1.56, muR: 1.6, peakA: 0.084, peakK: 0.11, slide: 0.85, steerMax: 0.42,
    torque: V8, peakTq: 660, idle: 1100, redline: 9200, gears: [2.9, 1.95, 1.45, 1.14, 0.92], final: 3.42, shiftTime: 0.09,
    driveF: 0, lock: 260, brake: 10400, bias: 0.67, cdA: 0.92, clF: 0.75, clR: 1.05, tow: 0.42, dirty: 0.16,
    special: "slingshot", openWheel: false, aiGrip: 0.86,
  },
  cup: {
    id: "cup", series: "cup", mass: 1275, gyr: [1.3, 1.34, 0.56], cg: 0.42, a: 1.5, b: 0.96, tf: 0.83, tr: 0.82,
    rf: 0.33, rr: 0.35, wf: 0.3, wr: 0.34, hx: 0.99, hy: 0.55, hz: 2.27, boxY: 0.65, boxZ: 0.2,
    freqF: 3.4, freqR: 3.3, zeta: 0.8, arbF: 48000, arbR: 30000, travel: 0.085,
    muF: 1.58, muR: 1.7, peakA: 0.082, peakK: 0.1, slide: 0.85, steerMax: 0.45,
    torque: FLAT6, peakTq: 470, idle: 1100, redline: 8700, gears: [3.0, 2.1, 1.62, 1.31, 1.08, 0.92], final: 3.9, shiftTime: 0.06,
    driveF: 0, lock: 240, brake: 8400, bias: 0.57, cdA: 0.9, clF: 0.85, clR: 1.35, tow: 0.3, dirty: 0.12,
    special: "push", openWheel: false, aiGrip: 0.95,
  },
  gt: {
    id: "gt", series: "gt", mass: 1310, gyr: [1.32, 1.36, 0.57], cg: 0.41, a: 1.36, b: 1.32, tf: 0.85, tr: 0.84,
    rf: 0.345, rr: 0.355, wf: 0.32, wr: 0.34, hx: 1.01, hy: 0.55, hz: 2.36, boxY: 0.65, boxZ: 0.0,
    freqF: 3.8, freqR: 3.6, zeta: 0.8, arbF: 60000, arbR: 34000, travel: 0.08,
    muF: 1.62, muR: 1.7, peakA: 0.08, peakK: 0.1, slide: 0.84, steerMax: 0.42,
    torque: TURBO, peakTq: 640, idle: 1200, redline: 7700, gears: [2.75, 1.96, 1.52, 1.23, 1.02, 0.87], final: 3.55, shiftTime: 0.05,
    driveF: 0, lock: 260, brake: 9800, bias: 0.64, cdA: 1.06, clF: 1.35, clR: 1.75, tow: 0.27, dirty: 0.18,
    special: "redline", openWheel: false, aiGrip: 0.95,
  },
  // Formula runs in two trims: low downforce on the ovals (with DRS), full wings on road courses (with the override).
  "formula-oval": {
    id: "formula-oval", series: "formula", mass: 790, gyr: [1.25, 1.38, 0.46], cg: 0.3, a: 1.78, b: 1.52, tf: 0.8, tr: 0.77,
    rf: 0.36, rr: 0.36, wf: 0.3, wr: 0.38, hx: 0.95, hy: 0.42, hz: 2.65, boxY: 0.5, boxZ: -0.05,
    freqF: 4.6, freqR: 4.2, zeta: 0.8, arbF: 90000, arbR: 46000, travel: 0.05,
    muF: 1.66, muR: 1.78, peakA: 0.072, peakK: 0.1, slide: 0.82, steerMax: 0.33,
    torque: V6H, peakTq: 600, idle: 3500, redline: 12800, gears: [2.85, 2.2, 1.78, 1.48, 1.26, 1.09, 0.95, 0.84], final: 4.55, shiftTime: 0.03,
    driveF: 0, lock: 180, brake: 9500, bias: 0.57, cdA: 0.84, clF: 1.15, clR: 1.6, tow: 0.32, dirty: 0.22,
    special: "drs", openWheel: true, aiGrip: 0.92,
  },
  formula: {
    id: "formula", series: "formula", mass: 790, gyr: [1.25, 1.38, 0.46], cg: 0.3, a: 1.78, b: 1.52, tf: 0.8, tr: 0.77,
    rf: 0.36, rr: 0.36, wf: 0.3, wr: 0.38, hx: 0.95, hy: 0.42, hz: 2.65, boxY: 0.5, boxZ: -0.05,
    freqF: 5.4, freqR: 4.9, zeta: 0.8, arbF: 110000, arbR: 56000, travel: 0.05,
    muF: 1.66, muR: 1.8, peakA: 0.072, peakK: 0.1, slide: 0.82, steerMax: 0.36,
    torque: V6H, peakTq: 600, idle: 3500, redline: 12800, gears: [2.85, 2.2, 1.78, 1.48, 1.26, 1.09, 0.95, 0.84], final: 4.9, shiftTime: 0.03,
    driveF: 0, lock: 180, brake: 12500, bias: 0.53, cdA: 1.12, clF: 2.0, clR: 2.75, tow: 0.3, dirty: 0.27,
    special: "override", openWheel: true, aiGrip: 0.97,
  },
  // Numbers of the fourth-generation electric cars: 954 kg and a driver, 450 kW in a race, 600 kW with the surge and in every other session, four driven wheels, two sets of bodywork.
  volt: {
    id: "volt", series: "volt", mass: 1036, gyr: [1.3, 1.44, 0.46], cg: 0.3, a: 1.62, b: 1.46, tf: 0.75, tr: 0.732,
    rf: 0.35, rr: 0.36, wf: 0.285, wr: 0.33, hx: 0.895, hy: 0.42, hz: 2.77, boxY: 0.5, boxZ: -0.27,
    freqF: 4.5, freqR: 4.2, zeta: 0.8, arbF: 84000, arbR: 50000, travel: 0.055,
    muF: 1.61, muR: 1.69, peakA: 0.076, peakK: 0.1, slide: 0.84, steerMax: 0.42,
    torque: MOTOR, peakTq: 800, idle: 0, redline: 23000, gears: [1], final: 9.2, shiftTime: 0,
    driveF: 0.36, active: true, lock: 200, brake: 12000, bias: 0.57, cdA: 0.82, clF: 1.15, clR: 1.5, tow: 0.34, dirty: 0.15,
    special: "surge", openWheel: true, aiGrip: 0.97, quali: { cdA: 1.02, clF: 1.6, clR: 2.1, peakTq: (800 * 600) / 450 },
  },
  // The figures of the fastest prototype there has been, the one that was let off the rulebook: 849 kg and a driver, 720 hp behind the driver, 440 more on the front wheels, half as much downforce again as in its racing days.
  proto: {
    id: "proto", series: "proto", mass: 925, gyr: [1.36, 1.42, 0.52], cg: 0.3, a: 1.62, b: 1.52, tf: 0.84, tr: 0.82,
    rf: 0.35, rr: 0.355, wf: 0.32, wr: 0.34, hx: 1.0, hy: 0.5, hz: 2.5, boxY: 0.58, boxZ: 0.0,
    freqF: 5.8, freqR: 5.4, zeta: 0.8, arbF: 112000, arbR: 58000, travel: 0.055,
    muF: 1.8, muR: 1.92, peakA: 0.074, peakK: 0.1, slide: 0.83, steerMax: 0.38,
    torque: V4T, peakTq: 652, idle: 1600, redline: 9200, gears: [3.0, 2.28, 1.82, 1.5, 1.26, 1.08, 0.94], final: 3.42, shiftTime: 0.03,
    driveF: 0, lock: 220, brake: 13500, bias: 0.57, cdA: 1.14, clF: 3.54, clR: 4.58, tow: 0.27, dirty: 0.2,
    special: "hybrid", openWheel: false, aiGrip: 1,
  },
  // As low as possible, as wide as the road allows, black glass on top, and two fans in the tail that hold it down. No rulebook has ever met it.
  zenith: {
    id: "zenith", series: "zenith", mass: 900, gyr: [1.32, 1.38, 0.5], cg: 0.28, a: 1.68, b: 1.46, tf: 0.86, tr: 0.84,
    rf: 0.345, rr: 0.405, wf: 0.32, wr: 0.43, hx: 1.06, hy: 0.46, hz: 2.6, boxY: 0.54, boxZ: -0.16,
    freqF: 5.4, freqR: 5.1, zeta: 0.82, arbF: 112000, arbR: 60000, travel: 0.06,
    muF: 1.86, muR: 1.98, peakA: 0.078, peakK: 0.105, slide: 0.85, steerMax: 0.38,
    torque: TURBINE, peakTq: 1010, idle: 2600, redline: 15000, gears: [2.9, 2.12, 1.64, 1.32, 1.09, 0.9], final: 5.85, shiftTime: 0.02,
    driveF: 0.42, lock: 220, active: true, brake: 15200, bias: 0.55, cdA: 1.1, clF: 3.3, clR: 4.35, tow: 0.3, dirty: 0.18,
    special: "vortex", openWheel: false, aiGrip: 1, calm: 3.4,
  },
};

/** What everybody starts in. Not a series: no league, no rank, and the server does not know it. Rear brake, one gear, no springs worth the name. */
export const KART: CarSpec = {
  id: "kart", series: "kart", mass: 232, gyr: [0.44, 0.52, 0.34], cg: 0.25, a: 0.52, b: 0.53, tf: 0.56, tr: 0.58,
  rf: 0.128, rr: 0.14, wf: 0.115, wr: 0.18, hx: 0.68, hy: 0.24, hz: 0.93, boxY: 0.3, boxZ: 0.0,
  freqF: 6.4, freqR: 6.0, zeta: 0.85, arbF: 9000, arbR: 5000, travel: 0.03,
  muF: 1.36, muR: 1.46, peakA: 0.112, peakK: 0.12, slide: 0.86, steerMax: 0.36,
  torque: [[0, 0.62], [1800, 0.78], [3200, 1], [4600, 0.98], [5600, 0.86], [6300, 0.62]], peakTq: 37, idle: 1700, redline: 6300, gears: [1], final: 3.7, shiftTime: 0,
  driveF: 0, lock: 5, brake: 440, bias: 0.42, cdA: 0.62, clF: 0, clR: 0, tow: 0.12, dirty: 0,
  special: "none", openWheel: true, aiGrip: 0.95, spin: 0.085, clutch: true, settle: 11,
};
/** Twelve cylinders, five litres, nothing that helps them breathe: they pull hardest where others have changed up already. */
const V12: [number, number][] = [[0, 0.42], [2000, 0.6], [4000, 0.8], [5800, 0.94], [7000, 1], [8200, 0.98], [9200, 0.9], [9700, 0.72]];
/** Guests: cars outside the classes, for quick races, split screen and lobbies among friends. No series, no rank, no licence, and nobody has to unlock them. A new one needs its numbers here, a model and a cockpit (tools/cars), and a line in GUEST. */
export const GUESTS: Record<string, CarSpec> = {
  // A wedge from the eighties that somebody widened: a lot of engine, a lot of rubber, very little air on its side. It slides, and it says so beforehand.
  shadow: {
    id: "shadow", series: "shadow", mass: 1160, gyr: [1.26, 1.3, 0.56], cg: 0.4, a: 1.42, b: 1.24, tf: 0.865, tr: 0.84,
    rf: 0.335, rr: 0.36, wf: 0.31, wr: 0.38, hx: 1.03, hy: 0.52, hz: 2.4, boxY: 0.62, boxZ: 0.0,
    freqF: 2.4, freqR: 2.3, zeta: 0.74, arbF: 24000, arbR: 16000, travel: 0.095,
    muF: 1.52, muR: 1.6, peakA: 0.1, peakK: 0.125, slide: 0.9, steerMax: 0.5,
    torque: V12, peakTq: 560, idle: 1100, redline: 9500, gears: [2.75, 1.98, 1.54, 1.24, 1.02], final: 4.05, shiftTime: 0.11,
    driveF: 0, lock: 300, brake: 8600, bias: 0.59, cdA: 0.94, clF: 0.6, clR: 1.05, tow: 0.36, dirty: 0.12,
    special: "none", openWheel: false, aiGrip: 0.94,
  },
};
/** The safety car: a road car from the GT's makers with a bar of lamps on the roof. It runs on rails (pace.ts) and is far too heavy to be pushed about. */
export const SAFETY: CarSpec = { ...CARS.gt!, id: "safety", series: "safety", special: "none", mass: 90000 };
/** What a car looks like is up to its driver: some classes have three bodies for the same car. Nothing under them changes, not even the box that other cars hit. */
export const BODIES: Record<string, readonly (readonly [name: string, about: string])[]> = {
  stock: [["Coupe", "Two doors, slab sides, louvres on the bonnet."], ["Pickup", "The bed has never carried anything. The tailgate says so."], ["Fastback", "A long nose, three bars of light on each side, and hips."]],
  gt: [["Long nose", "The engine in front of you, the cabin set far back."], ["Mid-engine", "The engine behind you, and glass over it."], ["Coupe", "Two tall grilles, square arches, and a boot that would hold a suitcase."]],
  zenith: [["Dart", "One edge from the tip of the nose to the tail, and a fin that stands on it."], ["Hammer", "Flat front, square shoulders, and a wing that grows out of the back."], ["Wave", "Not a single edge, a tail like a boat, and two rudders that lean outwards."]],
  proto: [["Fin", "A fin down the back and a wing as wide as the car."], ["Blade", "No fin, a wing on two floors, one line of light across the nose and one across the tail."], ["Edge", "Straight lines, sharp corners, and lamps that stand upright."]],
};
/** The model for a body, by the number a driver has chosen. */
export const bodyOf = (car: string, n = 0): string => (n > 0 && n < (BODIES[car]?.length ?? 0) ? `${car}-${"abc"[n]}` : car);
/** Which body of which class: only what exists. */
export const cleanBodies = (x: unknown): Record<string, number> => { const q = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>, out: Record<string, number> = {}; for (const k of Object.keys(BODIES)) { const v = q[k]; if (Number.isInteger(v) && (v as number) > 0 && (v as number) < BODIES[k]!.length) out[k] = v as number; } return out; };
/** Whatever people may race against each other: the cars of the league and the guests. */
export const raceable = (id: string): boolean => Object.hasOwn(CARS, id) || Object.hasOwn(GUESTS, id);
/** The numbers of a car by its name, the kart and the safety car included. */
export const specOf = (id: string): CarSpec | undefined => CARS[id] ?? GUESTS[id] ?? (id === "kart" ? KART : id === "safety" ? SAFETY : undefined);

const trims = new Map<string, CarSpec>();
/** A car the way it is bolted together for a session. */
export function trimFor(car: string, mode: "race" | "quali" | "practice"): CarSpec {
  const S = specOf(car)!; if (mode === "race" || !S.quali) return S;
  let q = trims.get(car); if (!q) trims.set(car, (q = { ...S, ...S.quali })); return q;
}
