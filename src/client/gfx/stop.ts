/** What happens in a pit stop, one thing after the other: which part goes, which comes, when and where. The rules only know how long the whole of it takes. */
import { clamp01, smooth } from "../../sim/math.ts";
import type { CarSpec } from "../../sim/cars.ts";
import type { Damage } from "../../sim/vehicle.ts";

type P3 = readonly [number, number, number];
export interface Step {
  /** For the driver to read. */ name: string; /** Seconds since the car stood. */ from: number; to: number;
  /** Middle of the place in the car's own metres, y from the road, and how far it reaches from there. */ at: P3; size: P3;
  /** 0: everything that lies there. 1, 2: only the front or the rear wing. */ part: number; /** Whose suspension, -1: none. */ wheel: number; /** It is gone already, so there is nothing to take off. */ lost: boolean;
}
/** Off come the wheels, and so long before the end they go on again. */
export const OFF = 0.78, ON = 1.36;

/** In which order the crew works, with the shares of time the rules charge for each part (`fixTime` in sim/pit.ts). */
export function planStop(S: CarSpec, d: Damage, total: number): Step[] {
  const { hx, hz } = S, a = OFF, b = total - ON, W: (Omit<Step, "from" | "to"> & { w: number })[] = [], add = (name: string, w: number, at: P3, size: P3, part = 0, wheel = -1, lost = false): void => void W.push({ name, w, at, size, part, wheel, lost });
  if (d.front > 0.03) add("Nose", d.front * 3, [0, 0.42, -hz + 0.4], [hx + 0.2, 0.62, 0.95]); if (d.wingF) add("Front wing", 2, [0, 0.25, -hz + 0.3], [hx + 0.2, 0.5, 0.9], 1, -1, true);
  ["Front left suspension", "Front right suspension", "Rear left suspension", "Rear right suspension"].forEach((name, w) => { const x = d.susp[w]!, f = w < 2, s = w & 1 ? 1 : -1; if (x > 0.08) add(name, 1 + 2 * x, [s * (f ? S.tf : S.tr) * 0.92, f ? S.rf : S.rr, f ? -S.a : S.b], [0.42, 0.44, 0.46], 0, w, x >= 1); });
  if (d.left > 0.03) add("Left side", d.left * 3, [-hx * 0.82, 0.48, 0], [0.5, 0.62, hz * 0.62]); if (d.right > 0.03) add("Right side", d.right * 3, [hx * 0.82, 0.48, 0], [0.5, 0.62, hz * 0.62]);
  if (d.wingR) add("Rear wing", 2, [0, 0.95, hz - 0.3], [hx + 0.2, 0.6, 0.9], 2, -1, true); if (d.rear > 0.03) add("Tail", d.rear * 3, [0, 0.5, hz - 0.4], [hx + 0.2, 0.66, 0.9]);
  // A scratch is not worth a step of its own when there is no time for it: then the small things go together with their neighbours.
  const all = W.reduce((s, x) => s + x.w, 0); if (!W.length || b - a < 0.35) return []; let t = a; return W.map(({ w, ...x }) => { const from = t; t += ((b - a) * w) / all; return { ...x, from, to: t }; });
}
/** One step at a moment: how much of the part is there (2 solid, 1 light, 0 nothing), and how far away the new one still is, 0 to 1. */
export function look(s: Step, e: number): { there: number; away: number; fresh: boolean } {
  const k = clamp01((e - s.from) / Math.max(0.01, s.to - s.from)), mid = s.lost ? 0.12 : 0.44, fresh = k >= mid; if (!fresh) return { there: s.lost ? 0 : 2 * (1 - smooth(0.02, mid, k)), away: 0, fresh };
  return { there: 2 * smooth(mid, 0.98, k), away: 1 - smooth(mid, 0.86, k), fresh };
}
/** What is being done just now, for the driver: the wheels are part of it. */
export function doing(steps: readonly Step[], e: number, total: number, rubber: string): string { if (e < OFF) return "Old tyres off"; if (e > total - ON) return `${rubber} tyres on`; return steps.find((s) => e < s.to)?.name ?? "Checking everything"; }
