/**
 * The film for phones. Changing the canvas is what a phone's graphics chip likes least: it has to put everything it holds into memory and fetch it again. So the scene is painted once, the glow is made from a picture
 * a sixteenth of the size, and one closing pass puts both on the screen. No streaks, no depth picture, no colour fringes unless the simulation is acting up.
 */
import * as THREE from "three";
import { surround } from "./lean.ts";
import { closing, closingUniforms, type Film, newPost, type Over, pass } from "./post.ts";

const STEPS = 4;
export class LeanFilm implements Film {
  readonly state = newPost(); over: Over | null = null; drawn = 0; readonly samples: number; private readonly r: THREE.WebGLRenderer; private readonly packed: boolean; private w = 0; private h = 0; private rt!: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = [];
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private readonly scene = new THREE.Scene();
  /** A quarter of the width at once: four looks, each between four dots, see all sixteen of them. Only what is bright stays. */
  private readonly first = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, "uniform sampler2D t; uniform vec2 px; vec3 s(vec2 o){ vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(60.)); float l=max(c.r,max(c.g,c.b)); return c*smoothstep(.75,2.2,l)/(1.+l*.06); } void main(){ gl_FragColor=vec4((s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.25,1.); }");
  private readonly down = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, "uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture2D(t,vUv).rgb*4.; for(int i=0;i<4;i++) c+=texture2D(t,vUv+(vec2(i&1,i>>1)*2.-1.)*px).rgb; gl_FragColor=vec4(c/8.,1.); }");
  private readonly up = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, "uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++) c+=texture2D(t,vUv+(vec2(i&1,i>>1)*2.-1.)*px*.75).rgb; gl_FragColor=vec4(c*.25*k,1.); }");
  private readonly plain = pass(closingUniforms(null, null), closing(false, false)); private readonly tricks = pass(this.plain.uniforms, closing(false, true));

  constructor(r: THREE.WebGLRenderer, samples = 4) { this.r = r; this.samples = samples; this.quad.frustumCulled = false; this.scene.add(this.quad); this.up.blending = THREE.AdditiveBlending; this.up.transparent = true; /* Bright light in four bytes a dot instead of eight, where the browser can paint into that. */ this.packed = r.extensions.has("EXT_color_buffer_float"); }
  private target(w: number, h: number, main: boolean): THREE.WebGLRenderTarget { return new THREE.WebGLRenderTarget(w, h, { ...(this.packed ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, internalFormat: "R11F_G11F_B10F" as const } : { type: THREE.HalfFloatType }), depthBuffer: main, stencilBuffer: main, samples: main ? this.samples : 0 }); }
  size(w: number, h: number): void {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h)); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.rt?.dispose(); for (const m of this.mips) m.dispose();
    this.rt = this.target(w, h, true); this.mips = []; let a = Math.ceil(w / 4), b = Math.ceil(h / 4); for (let i = 0; i < STEPS && Math.min(a, b) > 6; i++) { this.mips.push(this.target(a, b, false)); a = Math.ceil(a / 2); b = Math.ceil(b / 2); }
  }
  cut(): void { /* Nothing streaks here. */ }
  private blit(m: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget): void { m.uniforms.t!.value = from.texture; (m.uniforms.px!.value as THREE.Vector2).set(1 / from.width, 1 / from.height); this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number, _dt: number, view?: { x: number; y: number; w: number; h: number }): void {
    this.drawn++; const s = this.state, r = this.r, u = this.plain.uniforms, glow = s.bloom > 0.01; r.toneMapping = THREE.NoToneMapping; surround(r, scene);
    const ac = r.autoClear; r.setRenderTarget(this.rt); r.autoClear = true; r.render(scene, cam); r.autoClear = false; if (this.over?.due) { this.over.set(time, this.w, this.h); r.render(this.over.scene, this.over.cam); }
    if (glow) { let from = this.rt; for (const [i, m] of this.mips.entries()) { this.blit(i ? this.down : this.first, from, m); from = m; } for (let i = this.mips.length - 1; i > 0; i--) { this.up.uniforms.k!.value = 0.9; this.blit(this.up, this.mips[i]!, this.mips[i - 1]!); } }
    u.t!.value = this.rt.texture; u.tB!.value = this.mips[0]?.texture ?? null; u.uTime!.value = time % 600; u.uAsp!.value = this.w / this.h; u.uSat!.value = s.saturation; u.uWarm!.value = s.warmth;
    (u.uA!.value as THREE.Vector4).set(0, glow ? s.bloom * 0.34 : 0, s.exposure, s.vignette + s.speed * 0.1); (u.uB!.value as THREE.Vector4).set(s.grain, s.aberration, s.splash, s.flash); (u.uC!.value as THREE.Vector4).set(s.fade, s.glitch, 0, 0);
    this.quad.material = s.splash > 0.001 || s.glitch > 0.001 || s.aberration > 1e-4 ? this.tricks : this.plain; r.setRenderTarget(null);
    if (view) { r.setViewport(view.x, view.y, view.w, view.h); r.setScissor(view.x, view.y, view.w, view.h); r.setScissorTest(true); r.render(this.scene, this.cam); r.setScissorTest(false); const z = r.getSize(new THREE.Vector2()); r.setViewport(0, 0, z.x, z.y); } else r.render(this.scene, this.cam);
    r.autoClear = ac;
  }
  swapHistory(): void { /* No streaks, no history. */ }
  dispose(): void { this.rt?.dispose(); for (const m of this.mips) m.dispose(); for (const m of [this.first, this.down, this.up, this.plain, this.tricks]) m.dispose(); this.quad.geometry.dispose(); }
}
