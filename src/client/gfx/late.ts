/**
 * What a place that has just been built still waits for: models and pictures that come over the line. Whoever hangs something up that is not there yet says so here, and the curtain (`cover` in game/app.ts) stays closed until it
 * is. Before, everybody saw to it alone, and the wheels on the wall, the one on the rig and the street outside turned up one after the other while somebody was already looking.
 */
import type * as THREE from "three";
import { prepare } from "./photo.ts";

const open = new Set<Promise<unknown>>();
/** This comes later, but it belongs to the place. */
export function late<T>(p: Promise<T>): Promise<T> { open.add(p); p.then(() => void open.delete(p), (e) => { open.delete(p); console.warn("late", e); }); return p; }
/** Another place: nobody is interested in what the last one was still waiting for. */
export const forget = (): void => open.clear();
/** Settles when everything is there, and also whatever that has asked for in turn. */
export async function arrived(): Promise<void> { while (open.size) await Promise.allSettled([...open]); }
/**
 * Shows a whole place to the graphics driver, once. A shader is built when something is drawn with it for the first time, and a model goes over to the graphics chip then as well: without this the picture stops whenever somebody
 * turns round to something new. The shaders are built side by side, then everything is drawn, no matter where the camera looks.
 */
export async function introduce(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, draw: () => void, end: Promise<unknown>): Promise<void> {
  await Promise.race([prepare(r, scene, cam), end]); const all: THREE.Object3D[] = []; scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; all.push(o); } }); try { draw(); } finally { for (const o of all) o.frustumCulled = true; }
}
