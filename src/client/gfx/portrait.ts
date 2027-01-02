/** Photographs of drivers, taken with the same models that stand in the menu. One at a time, between frames. */
import * as THREE from "three";
import { engine } from "../engine.ts";
import type { Driver } from "../store.ts";
import { makeEnv, MOODS } from "./env.ts";
import { meet } from "./late.ts";
import { type Figure, Person } from "./people.ts";
import type { Look } from "./looks.ts";
import { ACES } from "./post.ts";

interface Job { c: HTMLCanvasElement; look: Look; fig: Figure; name: string; /** Face only. */ near: boolean }
interface Studio { scene: THREE.Scene; cam: THREE.PerspectiveCamera; who: Person; hdr: THREE.WebGLRenderTarget; ldr: THREE.WebGLRenderTarget; quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; flat: THREE.OrthographicCamera; stage: THREE.Scene; bg: THREE.CanvasTexture }
const SIZE = 384, jobs = new Map<HTMLCanvasElement, Job>(); let S: Studio | null = null, busy = false;

let dark: THREE.Texture | null = null;
/** The light at night, for the studio and for the floor of the menus. It is caught once and stays: that takes six shaders, and they used to be built while the menu opened, and again after every race. */
export const night = (): THREE.Texture => (dark ??= makeEnv(engine.renderer, MOODS.night, true));
/** The league's three stripes on a dark wall. */
function wall(x: CanvasRenderingContext2D, n: number): void { x.setTransform(n / 200, 0, 0, n / 200, 0, 0); const g = x.createLinearGradient(0, 0, 0, 200); g.addColorStop(0, "#1d2029"); g.addColorStop(1, "#0d0f15"); x.fillStyle = g; x.fillRect(0, 0, 200, 200); ["#fcf551", "#75e8f1", "#d35faa"].forEach((q, i) => { x.strokeStyle = q; x.lineWidth = 11; x.beginPath(); x.moveTo(-10, 34 + i * 16); x.bezierCurveTo(70, 38 + i * 16, 96, 112 + i * 16, 215, 116 + i * 16); x.stroke(); }); x.setTransform(1, 0, 0, 1, 0, 0); }

function studio(l: Look): Studio {
  if (S) return S; const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(17, 1, 0.1, 20), who = new Person(l, ""); who.carry = false; who.U.uLit!.value = 0.7; scene.environment = night(); scene.environmentIntensity = 0.75;
  for (const [x, y, z, c, i] of [[1.5, 2.6, -2.2, 0xfff1e0, 26], [-2.4, 1.9, -1.0, 0xbfd8ff, 9], [-1.5, 2.5, 2.2, 0xffd0ea, 30], [2.0, 2.2, 2.0, 0xcfe6ff, 24]] as const) { const q = new THREE.SpotLight(c, i, 12, 0.5, 0.8, 1.9); q.position.set(x, y, z); q.target.position.set(0, 1.5, 0); scene.add(q, q.target); } who.key.set(1.5, 1.1, -2.2).normalize(); scene.add(who.group);
  const c = document.createElement("canvas"); c.width = c.height = 256; wall(c.getContext("2d")!, 256); const bg = new THREE.CanvasTexture(c); bg.colorSpace = THREE.SRGBColorSpace; scene.background = bg;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: `uniform sampler2D t; varying vec2 v; ${ACES} void main(){ gl_FragColor=vec4(pow(aces(texture2D(t,v).rgb),vec3(1./2.2)),1.); }` })), stage = new THREE.Scene(); quad.frustumCulled = false; stage.add(quad);
  // Somebody may be looking at the menu by now. So everything is made ready beside it, and the wall waits for the person.
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); who.first = (o) => meet(engine.renderer, scene, cam, o); void meet(engine.renderer, stage, flat, [quad]);
  return (S = { scene, cam, who, hdr: new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 }), ldr: new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false }), quad, stage, flat, bg });
}
async function shoot(j: Job): Promise<void> {
  const s = studio(j.look), w = s.who; w.setLook(j.look, j.name); await w.set(j.fig); if (!w.ready) return; await new Promise<void>((res) => { const f = () => { /* A chip that is gone never answers. */ if (engine.renderer.getContext().isContextLost()) return; engine.each.delete(f); res(); }; engine.each.add(f); });
  const f = w.face(new THREE.Vector3()), a = 0.42; w.group.rotation.y = 0; w.mood = 0.12; for (let i = 0; i < 6; i++) w.update(0.2, new THREE.Vector3(Math.sin(a) * 1.6, f.y + 0.02, f.z - Math.cos(a) * 1.6), true);
  const r0 = j.near ? 1.22 : 1.75; s.cam.position.set(Math.sin(a) * r0, f.y + 0.04, f.z - Math.cos(a) * r0); s.cam.lookAt(0, f.y - (j.near ? 0.002 : 0.052), f.z + 0.03); const r = engine.renderer, old = r.getRenderTarget(), tone = r.toneMapping, auto = r.autoClear; r.toneMapping = THREE.NoToneMapping; r.autoClear = true; r.setRenderTarget(s.hdr); r.render(s.scene, s.cam); s.quad.material.uniforms.t!.value = s.hdr.texture; r.setRenderTarget(s.ldr); r.render(s.stage, s.flat); const px = new Uint8Array(SIZE * SIZE * 4);
  // Whoever asks for the dots at once waits until the graphics chip has done everything it was given, the menu included. So it puts them aside, and they are fetched when they are there.
  const there = r.readRenderTargetPixelsAsync(s.ldr, 0, 0, SIZE, SIZE, px); r.setRenderTarget(old); r.toneMapping = tone; r.autoClear = auto; await there;
  const t = document.createElement("canvas"); t.width = t.height = SIZE; const x = t.getContext("2d")!, d = x.createImageData(SIZE, SIZE); for (let y = 0; y < SIZE; y++) d.data.set(px.subarray((SIZE - 1 - y) * SIZE * 4, (SIZE - y) * SIZE * 4), y * SIZE * 4); x.putImageData(d, 0, 0); const o = j.c.getContext("2d")!; o.imageSmoothingQuality = "high"; o.drawImage(t, 0, 0, j.c.width, j.c.height);
}
async function work(): Promise<void> { if (busy) return; busy = true; try { while (jobs.size) { const [c, j] = jobs.entries().next().value!; jobs.delete(c); try { await shoot(j); } catch (e) { console.warn("Portrait", e); } } } finally { busy = false; } }

/** Draws a driver's portrait into a square canvas: the wall at once, the person a moment later. */
export function portrait(c: HTMLCanvasElement, d: Driver, look: Look, fig: Figure, near = false): HTMLCanvasElement {
  const key = JSON.stringify([look, fig, d.name, near]); if (c.dataset.of === key) return c; if (!c.dataset.of) wall(c.getContext("2d")!, c.width); c.dataset.of = key; jobs.set(c, { c, look, fig, name: d.name, near }); if (engine.renderer) void work(); return c;
}
