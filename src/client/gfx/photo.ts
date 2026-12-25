/** Takes a photo of a scene: looked at four times for each dot, so that nothing has jagged edges, and only the finished picture is kept. The working copy would need five times as much memory. */
import * as THREE from "three";

const flat = new THREE.Camera(), page = new THREE.Scene(); let leaf: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
/** One picture onto another of the same size, dot by dot. */
export function press(r: THREE.WebGLRenderer, from: THREE.Texture, to: THREE.WebGLRenderTarget): void {
  if (!leaf) { leaf = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, uniforms: { t: { value: null } }, vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: "varying vec2 v; uniform sampler2D t; void main(){ gl_FragColor=texture2D(t,v); }" })); leaf.frustumCulled = false; page.add(leaf); }
  const old = r.getRenderTarget(); to.viewport.set(0, 0, to.width, to.height); to.scissor.set(0, 0, to.width, to.height); leaf.material.uniforms.t!.value = from; r.setRenderTarget(to); r.render(page, flat); leaf.material.uniforms.t!.value = null; r.setRenderTarget(old);
}
/**
 * Pictures that the graphics chip painted once and that exist nowhere else: reflections, the sky of a phone, the ground from close up, the street outside the window. A phone may take the chip away from a game that lies in the background, and
 * then everything on it is gone. Three.js sends over again whatever came from the page. These have to be painted again, so whoever paints one leaves word here how that is done.
 */
const jobs = new Map<THREE.RenderTarget, () => void>();
export function again(to: THREE.RenderTarget, paint: () => void): void { jobs.set(to, paint); to.addEventListener("dispose", () => jobs.delete(to)); }
/** Paints all of them again, in the order they were made in: some of them look at others. */
export function repaint(): void { for (const [to, paint] of [...jobs]) if (jobs.has(to)) paint(); }
export function snap(r: THREE.WebGLRenderer, s: THREE.Scene, cam: THREE.Camera, w: number, h: number, o: THREE.RenderTargetOptions = {}, clear: [THREE.ColorRepresentation, number] = [0, 0]): THREE.Texture {
  const type = o.type ?? THREE.UnsignedByteType, work = new THREE.WebGLRenderTarget(w, h, { type, samples: 4, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), to = new THREE.WebGLRenderTarget(w, h, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
  const old = r.getRenderTarget(), tone = r.toneMapping, col = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(), auto = r.autoClear; r.toneMapping = THREE.NoToneMapping; r.autoClear = true; r.setClearColor(...clear);
  r.setRenderTarget(work); r.render(s, cam); press(r, work.texture, to);
  r.setRenderTarget(old); r.setClearColor(col, a); r.toneMapping = tone; r.autoClear = auto; work.dispose(); to.texture.userData = { to, drop: () => to.dispose() }; return to.texture;
}
/** Lets the graphics driver get everything ready for a photo, beside the running picture. */
export async function prepare(r: THREE.WebGLRenderer, s: THREE.Scene, cam: THREE.Camera, type: THREE.TextureDataType = THREE.HalfFloatType): Promise<void> {
  const t = new THREE.WebGLRenderTarget(4, 4, { type, samples: 4 }), old = r.getRenderTarget(), tone = r.toneMapping; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(t); const p = r.extensions.has("KHR_parallel_shader_compile") ? r.compileAsync(s, cam) : void r.compile(s, cam); r.setRenderTarget(old); r.toneMapping = tone; await p; t.dispose();
}
/** Gives the picture a turn. Work that takes longer than a blink is done in pieces with this in between. */
export const breath = (): Promise<void> => new Promise((r) => { if (document.hidden) setTimeout(r, 0); else requestAnimationFrame(() => setTimeout(r, 0)); });
/** Where a photo was developed. */
export const sheet = (t: THREE.Texture): THREE.WebGLRenderTarget => (t.userData as { to: THREE.WebGLRenderTarget }).to;
/** Throws a photo away. */
export const tear = (t: THREE.Texture | null): void => (t?.userData as { drop?: () => void } | undefined)?.drop?.();
