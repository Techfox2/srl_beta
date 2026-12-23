/** The four numbers people quote about a car, worked out from the same data the physics uses. */
import { CARS } from "./cars.ts";
import { engineForce } from "./line.ts";

export interface Figures { /** Horsepower. */ hp: number; kg: number; /** km/h. */ top: number; /** Seconds from standstill to 100 km/h. */ to100: number }
const known = new Map<string, Figures>();
export function figures(id: string): Figures {
  const old = known.get(id); if (old) return old; const S = CARS[id]!, mu = Math.min(S.muF, S.muR), all = S.driveF > 0 ? 1 : 0.62;
  let w = 0; for (let k = 0; k < S.torque.length - 1; k++) for (let i = 0; i <= 10; i++) { const [r0, a] = S.torque[k]!, [r1, b] = S.torque[k + 1]!, f = i / 10; w = Math.max(w, ((r0 + (r1 - r0) * f) * 2 * Math.PI) / 60 * S.peakTq * (a + (b - a) * f)); }
  let v = 0, t = 0, to100 = 0; const dt = 0.02; for (; t < 90; t += dt) { const down = 0.6 * (S.clF + S.clR) * v * v, a = Math.min(engineForce(S, v), mu * (S.mass * 9.81 + down) * all) / S.mass - (0.6 * S.cdA * v * v) / S.mass - 0.12; if (a < 0.02) break; v += a * dt; if (!to100 && v > 100 / 3.6) to100 = t; }
  const f = { hp: Math.round(w / 735.5 / 5) * 5, kg: S.mass, top: Math.round(v * 3.6), to100: Math.round(to100 * 10) / 10 }; known.set(id, f); return f;
}
