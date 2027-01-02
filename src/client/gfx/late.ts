/**
 * What a place that has just been built still waits for: models and pictures that come over the line. Whoever hangs something up that is not there yet says so here, and the curtain (`cover` in game/app.ts) stays closed until it
 * is. Before, everybody saw to it alone, and the wheels on the wall, the one on the rig and the street outside turned up one after the other while somebody was already looking.
 */
import * as THREE from "three";
import { breath, prepare } from "./photo.ts";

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

/** What is asked of a shader program here. The types of Three.js leave half of it out. */
interface Built { isReady?(): boolean; getUniforms(): unknown }
let nowhere: THREE.WebGLRenderTarget | null = null, since = 0, next: Promise<void> | null = null;
/** Several can join at the same time, and all of them share the few thousandths of a second that one picture has for this. So whoever has waited looks again before doing anything. */
const pause = (): Promise<void> => (next ??= breath().then(() => { next = null; since = performance.now(); })), full = (): boolean => performance.now() - since > 4;
/**
 * The same for somebody who joins a place that is already being looked at, where no curtain can close. `who` is not shown yet. Their shaders are built beside the running picture, the way `scene` lights them, then their pictures go over
 * to the graphics chip, and never more than a few thousandths of a second of it in one picture. When this is over they can be shown. It never fails and never takes longer than `most` seconds: whatever is missing then is built
 * at first sight, as it always was, because one long picture is better than somebody who never turns up. `gone` says that the place or the person has been cleared away in the meantime: what is built after that, nobody would clear away.
 */
export async function meet(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, who: THREE.Object3D[], most = 8, gone = (): boolean => false): Promise<void> {
  const end = performance.now() + most * 1000, parts: THREE.Mesh[] = [], maps = new Set<THREE.Texture>(), own = new Set<Built>();
  for (const o of who) o.traverse((q) => { if (q instanceof THREE.Mesh) parts.push(q); });
  try {
    // Everything here is drawn into a picture first and not onto the page. A program for the page would be another one.
    nowhere ??= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    for (const m of parts) {
      while (full()) await pause(); if (gone()) return; const old = r.getRenderTarget(); r.setRenderTarget(nowhere); try { r.compile(m, cam, scene); } finally { r.setRenderTarget(old); }
      for (const q of [m.material].flat()) { const map = (q as THREE.MeshStandardMaterial).map; if (map) maps.add(map); for (const p of (r.properties.get(q) as { programs?: Map<string, Built> }).programs?.values() ?? []) own.add(p); }
    }
    // The first question about a program waits until it is finished, so it is asked when the driver says so. Not every driver can say it. Then it has had at least this one picture of time.
    await pause(); while (own.size && performance.now() < end) { if (gone()) return; const p = [...own].find((q) => q.isReady?.() ?? true); if (!p) { await pause(); continue; } own.delete(p); p.getUniforms(); while (full()) await pause(); }
    for (const t of maps) { while (full()) await pause(); if (gone()) return; r.initTexture(t); }
  } catch (e) { console.warn("meet", e); }
}
