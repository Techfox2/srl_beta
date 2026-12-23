/**
 * The kart track where it all begins, and what is taught on it. Only positions and rules: nothing here draws or talks.
 * It is not one of the league's circuits, so it stays out of every list.
 */
import type { TrackNode, TrackSpec } from "./track.ts";

const N = (x: number, z: number, w = 9): TrackNode => ({ x, z, y: 0, b: 0, w });
/** One lap of 790 m: a straight with room to stop, a hairpin that punishes too much speed, cones, a wet corner, and a way back. */
export const KART_TRACK: TrackSpec = {
  v: 1, id: "karting", name: "Birch Lane Karting", author: "SRL", kind: "kart", margin: 5, runoff: "grass", theme: { time: "day", setting: "plain" }, pit: "none",
  nodes: [N(0, 0), N(45, 0), N(90, 0), N(132, 0), N(152, 2), N(165, 9), N(171, 21), N(167, 33), N(155, 40), N(135, 42), N(105, 42), N(78, 43), N(60, 48), N(51, 59), N(53, 71), N(64, 80), N(84, 83), N(108, 84), N(127, 88), N(138, 98), N(139, 112), N(130, 123), N(114, 127), N(88, 127), N(60, 126), N(38, 120), N(20, 110), N(2, 106), N(-18, 107), N(-36, 102), N(-46, 90), N(-49, 74), N(-49, 50), N(-47, 28), N(-40, 12), N(-24, 2)],
};

/** Lap times the AI reaches in a kart by its skill, which may go far below what a race car's driver has. */
const PACE: [number, number][] = [[-2.5, 71.5], [-2, 62.3], [-1.5, 55.3], [-1.2, 51.5], [-0.9, 48.4], [-0.6, 45.7], [-0.3, 43.3], [0, 41.2], [0.3, 39.3], [0.6, 37.8], [1, 37.15]];
/** The skill that laps in so many seconds: at the kart track people of the same speed are put into one race. */
export function skillFor(sec: number): number { for (let i = 1; i < PACE.length; i++) { const [a, ta] = PACE[i - 1]!, [b, tb] = PACE[i]!; if (sec >= tb) return sec >= ta ? a : a + ((b - a) * (ta - sec)) / (ta - tb); } return 1; }
