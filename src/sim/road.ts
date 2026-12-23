/**
 * A road that leaves the circuit behind the last stand. Not in any list, no lap to win, and it ends where somebody lives.
 * Only positions: what stands there is in src/client/gfx/roadside.ts.
 */
import type { TrackNode, TrackSpec } from "./track.ts";

const N = 64, nodes: TrackNode[] = Array.from({ length: N }, (_, i) => {
  const a = (i / N) * Math.PI * 2, r = 470 + 74 * Math.sin(2 * a + 0.4) + 46 * Math.sin(3 * a + 1.1) + 17 * Math.sin(7 * a);
  return { x: Math.cos(a) * r, z: Math.sin(a) * r, y: 12 + 6.5 * Math.sin(2 * a + 2) + 3.6 * Math.sin(5 * a + 1) + 1.5 * Math.sin(9 * a + 0.5), b: 0, w: 6.8 };
});
/** Three kilometres of wood in one loop, so that it can be a track like any other. Nobody ever drives all of it. */
export const ROAD: TrackSpec = { v: 1, id: "theroad", name: "The road", author: "", kind: "road", margin: 2.6, runoff: "grass", theme: { time: "night", setting: "forest" }, pit: "none", nodes };
/** Metres along it. The lake lies on the right, the closed kart track on the left, then the street, and the house with a light on. */
export const PLACES = { start: 60, lead: 130, lake: 860, hut: 1420, street: [1880, 2230], house: 2140 } as const;
/** The lake: metres to the right of the road at its middle, half its width, half its length. */
export const LAKE = { d: 92, wide: 70, long: 150 } as const;
