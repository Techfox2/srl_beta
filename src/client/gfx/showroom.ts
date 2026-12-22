/** The title: three cars draw three stripes across the dark and leave a name behind. Also the floor the menus stand on. */
import * as THREE from "three";
import { clamp01, lerp, smooth } from "../../sim/math.ts";
import { engine } from "../engine.ts";
import { save } from "../store.ts";
import { makeEnv, MOODS } from "./env.ts";
import { carLoaded, loadCar } from "./carfile.ts";
import { Fleet, newPose, type Pose } from "./fleet.ts";
import { Fx } from "./fx.ts";
import { PAL, type Look } from "./looks.ts";
import { Mirror } from "./mirror.ts";

const COL = [PAL.yellow, PAL.cyan, PAL.pink], LANE = 3.3, W = 2.35;
export const playerLook = (): Look => { const d = save.driver; return { a: d.a, b: d.b, c: d.c, pattern: d.pattern, num: d.num, helmet: d.helmet, helmet2: d.helmet2, finish: 0 }; };
/** The swoop, as a function of 0..1: in from the top left, down, then away to the right. */
const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(-74, 0, -58), new THREE.Vector3(-48, 0, 2), new THREE.Vector3(-34, 0, 11.5), new THREE.Vector3(86, 0, 8.6));

export class Showroom {
  readonly scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(32, 1, 0.1, 900); private fleets: { f: Fleet; p: Pose; lane: number }[] = []; private ribbons: THREE.ShaderMaterial[] = []; private letters: THREE.ShaderMaterial; private fx: Fx; t = 0; state: "title" | "logo" | "menu" = "title"; private show: Fleet | null = null; private pose = newPose(); private showCar = ""; private az = 0.75; private blend = 0; private from = { p: new THREE.Vector3(), l: new THREE.Vector3() }; private look = new THREE.Vector3(); private env: THREE.Texture; side = 1; private floor: Mirror; private rig: THREE.SpotLight[] = []; zoom = 1;

  constructor() {
    const s = this.scene; s.background = new THREE.Color(0x05060a); this.env = makeEnv(engine.renderer, MOODS.night, true); s.environment = this.env; s.environmentIntensity = 0.95; s.fog = new THREE.FogExp2(0x05060a, 0.0065);
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(30, 60, -20); s.add(key);
    this.floor = new Mirror(-0.02); this.floor.mesh.position.set(0, -0.02, 120); s.add(this.floor.mesh); COL.forEach((q, i) => this.floor.stripes.c.value[i]!.set(q)); this.floor.stripes.p.value.set(0, 1.28, 0.45, 160);
    // Studio lamps over the car in the menu.
    for (const [x, y, z, col, i, ang] of [[3.6, 5.2, -4.2, 0xfff4e6, 150, 0.52], [-5.2, 3.0, -2.4, 0xcfe6ff, 90, 0.55], [2.5, 3.4, 6.2, 0xffd0ea, 110, 0.5]] as const) { const l = new THREE.SpotLight(col, 0, 26, ang, 0.8, 1.9); l.position.set(x, y, 240 + z); l.target.position.set(0, 0.4, 240); l.userData.i = i; this.rig.push(l); s.add(l, l.target); }
    for (let i = 0; i < 3; i++) { const m = this.stripe(i); this.ribbons.push(m); s.add(new THREE.Mesh(this.ribbon((1 - i) * -LANE, i), m)); }
    const c = document.createElement("canvas"); c.width = 2048; c.height = 900; const x = c.getContext("2d")!; x.font = 'italic 900 860px "Archivo Variable", sans-serif'; (x as unknown as { fontStretch: string }).fontStretch = "expanded"; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.lineJoin = "miter"; x.strokeStyle = "#f00"; x.lineWidth = 70; const fit = Math.min(1, 1880 / x.measureText("SRL").width); x.translate(1010, 760); x.scale(fit, 1); x.fillStyle = "#0f0"; x.strokeText("SRL", 0, 0); x.fillText("SRL", 0, 0);
    const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8; this.letters = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: tex }, x: { value: -99 }, k: { value: 1 } }, vertexShader: "varying vec2 vU; varying float vX; void main(){ vU=uv; vX=position.x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "uniform sampler2D t; uniform float x,k; varying vec2 vU; varying float vX; void main(){ vec4 c=texture2D(t,vU); float on=smoothstep(0.,2.5,x-vX); float e=smoothstep(3.,0.,abs(x-vX-1.5)); vec3 col=mix(vec3(.02,.022,.032),vec3(.93,.92,.88),c.g)+vec3(.46,.91,.95)*e*2.; gl_FragColor=vec4(col*k,max(c.r,c.g)*on*k); }" });
    const L = new THREE.Mesh(new THREE.PlaneGeometry(54, 23.7).rotateX(-Math.PI / 2).translate(3, 0.02, -4.6), this.letters); L.renderOrder = 2; s.add(L);
    ["stock", "formula", "gt"].forEach((id, i) => { const f = new Fleet(id, [{ a: "#101219", b: COL[i]!, c: "#f0efe9", pattern: 3, num: [3, 11, 27][i]!, helmet: COL[i]!, helmet2: "#101219", finish: 0 }], false); f.views[0]!.U.uReveal!.value = 2; s.add(f.root); this.fleets.push({ f, p: newPose(), lane: (1 - i) * -LANE }); });
    this.fx = new Fx(MOODS.night, 1, 0.5); s.add(this.fx.group); this.fx.shadow(0, new THREE.Matrix4(), 0.01, 0.01, -99, false); this.setCar("stock");
  }
  private ribbon(off: number, i: number): THREE.BufferGeometry { const n = 200, p: number[] = [], u: number[] = [], idx: number[] = []; for (let k = 0; k <= n; k++) { const t = k / n, a = curve.getPoint(t), d = curve.getTangent(t); for (const s of [-1, 1]) { const o = off + (s * W) / 2; p.push(a.x - d.z * o, 0.004 + i * 0.0002, a.z + d.x * o); u.push(t, s); } if (k < n) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2); } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); return g; }
  private stripe(i: number): THREE.ShaderMaterial { return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(COL[i]!) }, h: { value: 0 } }, vertexShader: "varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying vec2 vU; uniform vec3 c; uniform float h; void main(){ if(vU.x>h) discard; float hot=exp(-(h-vU.x)*26.); gl_FragColor=vec4(c*(.86+hot*2.6),1.); }" }); }
  setCar(id: string): void {
    if (id === this.showCar) return; this.showCar = id; if (!carLoaded(id)) { void loadCar(id).then(() => { if (this.showCar === id && !this.gone) { this.showCar = ""; this.setCar(id); } }); return; }
    if (this.show) { this.scene.remove(this.show.root); this.show.dispose(); } const f = (this.show = new Fleet(id, [playerLook()], false)); f.views[0]!.U.uReveal!.value = 0; this.scene.add(f.root);
  }
  private gone = false;
  relook(): void { this.show?.setLook(0, playerLook()); }
  restart(): void { this.t = 0; (this.scene.fog as THREE.FogExp2).density = 0.0065; this.state = "title"; engine.post.cut(); }
  toLogo(): void { this.t = Math.max(this.t, 6.4); this.state = "logo"; }
  toMenu(): void { if (this.state === "menu") return; this.state = "menu"; this.blend = 0; this.from.p.copy(this.cam.position); this.from.l.copy(this.look); this.show!.views[0]!.U.uReveal!.value = 0; }
  frame(dt: number): void {
    this.t += dt; const s = this.scene, t = this.t, asp = innerWidth / innerHeight, c = this.cam; c.aspect = asp; const u = smooth(0, 1, clamp01((t - 0.35) / 4.7)) * 0.98 + clamp01((t - 0.35) / 4.7) * 0.02;
    this.fleets.forEach((q, i) => { const k = clamp01(u * (1.06 - i * 0.03)), a = curve.getPoint(k), d = curve.getTangent(k), S = q.f.shape.spec, sp = 62; q.p.p.set(a.x - d.z * q.lane, S.cg, a.z + d.x * q.lane); q.p.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-d.x, -d.z)); q.p.steer = -0.12 * (1 - k); for (let w = 0; w < 4; w++) { q.p.om[w] = sp * 2.6; q.p.spin[w] = (q.p.spin[w]! + sp * 2.6 * dt) % 6.283; q.p.comp[w] = 9.81 / (2 * Math.PI * (w < 2 ? S.freqF : S.freqR)) ** 2; } q.f.root.visible = k < 0.999 && this.state !== "menu"; if (q.f.root.visible) { q.f.update(0, q.p, t); q.f.flush(); if (k > 0.02 && k < 0.98) for (let e = 0; e < 2; e++) this.fx.splash(q.p.p.x - d.x * 2.3, 0.25, q.p.p.z - d.z * 2.3, 1, 3, d.x * 14, d.z * 14); } this.ribbons[i]!.uniforms.h!.value = k; if (i === 1) this.letters.uniforms.x!.value = lerp(-34, 46, clamp01((q.p.p.x + 34) / 90)); });
    if (this.state === "title" && t > 6.2) this.state = "logo";
    const lead = this.fleets[1]!.p.p, wide = Math.max(1, 1.62 / asp), pos = V, look = V2;
    // Ride beside the cars, then climb until the stripes become a sign.
    const climb = smooth(1.5, 5.4, t), top = new THREE.Vector3(3, 74 * wide, 24 * wide), topL = new THREE.Vector3(3, 0, -1.5), low = new THREE.Vector3(lead.x + 13, 2.1, lead.z + 11.5); pos.copy(low).lerp(top, climb); look.set(lead.x - 1, 0.6, lead.z).lerp(topL, smooth(1.2, 4.6, t)); pos.x += Math.sin(t * 0.25) * 0.5 * climb; let fov = lerp(46, 32, climb);
    if (this.state === "menu") {
      this.blend = Math.min(1, this.blend + dt * 0.75); const k = smooth(0, 1, this.blend); this.az += dt * 0.05; (this.scene.fog as THREE.FogExp2).density = lerp(0.0065, 0.03, k); const r = (5.1 + this.show!.shape.spec.hz * 1.3) * Math.max(1, 1.3 / asp) * this.zoom, shift = asp > 1.15 ? this.side * 1.4 : 0; const to = new THREE.Vector3(Math.sin(this.az) * r, 1.55, 240 - Math.cos(this.az) * r), right = new THREE.Vector3(Math.cos(this.az), 0, Math.sin(this.az)); const tl = new THREE.Vector3(0, asp > 1.15 ? 0.5 : -0.9, 240).addScaledVector(right, shift); pos.copy(this.from.p).lerp(to, k); look.copy(this.from.l).lerp(tl, k); fov = lerp(32, 34, k);
      const f = this.show!, S = f.shape.spec, U = f.views[0]!.U; s.environmentIntensity = lerp(0.95, 1.25, k); for (const l of this.rig) l.intensity = l.userData.i * k; U.uReveal!.value = Math.min(2, (U.uReveal!.value as number) + dt * (this.blend > 0.45 ? 0.95 : 0)); this.pose.p.set(0, S.cg, 240); this.pose.comp = [0, 1, 2, 3].map((w) => 9.81 / (2 * Math.PI * (w < 2 ? S.freqF : S.freqR)) ** 2); this.pose.steer = 0.35; f.root.visible = true; f.update(0, this.pose, t); f.flush(); this.fx.shadow(0, new THREE.Matrix4().makeTranslation(0, S.cg, 240), S.hx, S.hz, -S.cg + 0.012, (U.uReveal!.value as number) > 1.3);
    } else { if (this.show) this.show.root.visible = false; for (const l of this.rig) l.intensity = 0; }
    c.position.copy(pos); this.look.copy(look); c.lookAt(look); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); engine.eye.copy(pos); this.fx.step(dt, t, pos, ZERO, this.state === "menu" ? 0.3 : 0.12); const st = engine.post.state; st.exposure = 1.05; st.speed = 0; engine.post.size(innerWidth * engine.scale, innerHeight * engine.scale); this.floor.render(engine.renderer, this.scene, c, this.state === "menu" && save.settings.quality !== "low" ? this.blend : 0, [this.fx.group]); engine.post.render(this.scene, c, t, dt);
  }
  dispose(): void { this.gone = true; for (const q of this.fleets) q.f.dispose(); this.show?.dispose(); this.fx.dispose(); this.env.dispose(); this.floor.dispose(); }
}
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), ZERO = new THREE.Vector3();
