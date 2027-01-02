/** The title: three cars wait in the dark until somebody turns the key, draw three stripes and leave a name behind. Also the floor the menus stand on. */
import { win } from "../device.ts";
import * as THREE from "three";
import { clamp01, lerp, smooth } from "../../sim/math.ts";
import { specOf } from "../../sim/cars.ts";
import { audio } from "../audio/audio.ts";
import { engine } from "../engine.ts";
import { lean } from "../path.ts";
import { padAxis } from "../input.ts";
import { type Driver, save } from "../store.ts";
import { MOODS } from "./env.ts";
import { bodyOf } from "../../sim/cars.ts";
import { carLoaded, loadCar, loadCars } from "./carfile.ts";
import { Fleet, newPose, type Pose } from "./fleet.ts";
import { Fx } from "./fx.ts";
import { Garage } from "./garage.ts";
import { PAL, type Look } from "./looks.ts";
import { meet } from "./late.ts";
import { dull } from "./lean.ts";
import { Mirror } from "./mirror.ts";
import { dress, type Figure, loadHelmet, lookUniforms, makeHelmet, Person } from "./people.ts";
import { night } from "./portrait.ts";

/** The floor under something that stands on it. */ const NEAR = { h: -0.018, z: 0, x: 0 };
const COL = [PAL.yellow, PAL.cyan, PAL.pink], LANE = 3.3, W = 2.35;
/** car: with the body this driver has chosen for that class. */
export const lookOf = (d: Driver, car = ""): Look => ({ body: d.bodies?.[car] ?? 0, a: d.a, b: d.b, c: d.c, pattern: d.pattern, num: d.num, helmet: d.helmet, helmet2: d.helmet2, finish: d.finish, design: d.design, visor: d.visor });
export const figureOf = (d: Driver): Figure => ({ face: d.face, hair: d.style, skin: d.skin, tint: d.hair, eyes: d.eyes, build: d.build });
export const playerLook = (car = ""): Look => lookOf(save.driver, car);
/** What the camera in the menu looks at. */
export type Focus = "car" | "driver" | "face" | "helmet";
/** The swoop, as a function of 0..1: in from the top left, down, then away to the right. */
/** Seconds from the key to the start, and when each car changes gear after it. */
export const KEY = 3.3;
const CAST = ["stock", "formula", "gt"], GEARS = [[0, 1.05, 2, 3.1, 4.4, 9], [0, 0.8, 1.35, 1.95, 2.65, 3.5, 4.5, 9], [0, 0.9, 1.65, 2.55, 3.6, 4.9, 9]], CAUGHT = 0.5, at = (i: number): number => 0.25 + i * 0.42;
const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(-74, 0, -58), new THREE.Vector3(-48, 0, 2), new THREE.Vector3(-34, 0, 11.5), new THREE.Vector3(86, 0, 8.6));

export class Showroom {
  readonly scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(32, 1, 0.1, 900); private fleets: { f: Fleet; p: Pose; lane: number }[] = []; private ribbons: THREE.ShaderMaterial[] = []; private readonly own: { dispose(): void }[] = []; private letters: THREE.ShaderMaterial; private fx: Fx; t = 0; state: "wait" | "title" | "logo" | "menu" = "title"; /** Seconds since somebody turned the key; below zero nobody has. */ private burn = -1; private clock = 0; private heard = 0; private far = 0; private show: Fleet | null = null; private pose = newPose(); private showCar = ""; private az = 0.75; private blend = 0; private from = { p: new THREE.Vector3(), l: new THREE.Vector3() }; private look = new THREE.Vector3(); private env: THREE.Texture; side = 1; private floor: Mirror; private rig: THREE.SpotLight[] = []; zoom = 1;
  focus: Focus = "car"; private person: Person | null = null; private helm: { stand: THREE.Group; turn: THREE.Group; U: ReturnType<typeof lookUniforms> } | null = null; private at = { p: new THREE.Vector3(), l: new THREE.Vector3(), fov: 34, set: false }; private turn = { x: 0, y: 0, vx: 0, near: 1 }; private off: (() => void)[] = [];

  private key = new THREE.DirectionalLight(0xffffff, 1.6); /** When the graphics driver was told about everything that stands here, and whether it has all of it ready. */ private told = -1; private known = false;
  constructor() {
    const s = this.scene; s.background = new THREE.Color(0x05060a); this.env = night(); s.environment = this.env; s.environmentIntensity = 0.95; s.fog = new THREE.FogExp2(0x05060a, 0.0065);
    const key = this.key; key.position.set(30, 60, -20); s.add(key);
    this.floor = new Mirror(-0.02, 700, null, lean ? 300 : 512, lean, true); this.floor.mesh.position.set(0, -0.02, 120); s.add(this.floor.mesh); COL.forEach((q, i) => this.floor.stripes.c.value[i]!.set(q)); this.floor.stripes.p.value.set(0, 1.28, 0.45, 160);
    // The floor is the dearest surface here and comes last of all solid things, so that nothing is worked out for where a car or somebody stands in front of it.
    if (!lean) this.floor.mesh.renderOrder = 1;
    // Studio lamps over the car in the menu.
    for (const [x, y, z, col, i, ang] of [[3.6, 5.2, -4.2, 0xfff4e6, 150, 0.52], [-5.2, 3.0, -2.4, 0xcfe6ff, 90, 0.55], [2.5, 3.4, 6.2, 0xffd0ea, 110, 0.5]] as const) { const l = new THREE.SpotLight(col, 0, 26, ang, 0.8, 1.9); l.position.set(x, y, 240 + z); l.target.position.set(0, 0.4, 240); l.userData.p = l.position.clone(); l.userData.i = i; l.userData.c = col; this.rig.push(l); s.add(l, l.target); }
    for (let i = 0; i < 3; i++) { const m = this.stripe(i); this.ribbons.push(m); const g = this.ribbon((1 - i) * -LANE, i); this.own.push(g, m); s.add(new THREE.Mesh(g, m)); }
    const c = document.createElement("canvas"); c.width = 2048; c.height = 900; const x = c.getContext("2d")!; x.font = 'italic 900 860px "Archivo Variable", sans-serif'; (x as unknown as { fontStretch: string }).fontStretch = "expanded"; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.lineJoin = "miter"; x.strokeStyle = "#f00"; x.lineWidth = 70; const fit = Math.min(1, 1880 / x.measureText("SRL").width); x.translate(1010, 760); x.scale(fit, 1); x.fillStyle = "#0f0"; x.strokeText("SRL", 0, 0); x.fillText("SRL", 0, 0);
    const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8; this.letters = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: tex }, x: { value: -99 }, k: { value: 1 } }, vertexShader: "varying vec2 vU; varying float vX; void main(){ vU=uv; vX=position.x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "uniform sampler2D t; uniform float x,k; varying vec2 vU; varying float vX; void main(){ vec4 c=texture2D(t,vU); float on=smoothstep(0.,2.5,x-vX); float e=smoothstep(3.,0.,abs(x-vX-1.5)); vec3 col=mix(vec3(.02,.022,.032),vec3(.93,.92,.88),c.g)+vec3(.46,.91,.95)*e*2.; gl_FragColor=vec4(col*k,max(c.r,c.g)*on*k); }" });
    const L = new THREE.Mesh(new THREE.PlaneGeometry(54, 23.7).rotateX(-Math.PI / 2).translate(3, 0.02, -4.6), this.letters); L.renderOrder = 2; s.add(L); this.own.push(tex, this.letters, L.geometry);
    CAST.forEach((id, i) => { const f = new Fleet(id, [{ a: "#101219", b: COL[i]!, c: "#f0efe9", pattern: 3, num: [3, 11, 27][i]!, helmet: COL[i]!, helmet2: "#101219", finish: 0 }], false); f.views[0]!.U.uReveal!.value = 2; s.add(f.root); this.fleets.push({ f, p: newPose(), lane: (1 - i) * -LANE }); });
    this.fx = new Fx(MOODS.night, 3, 0.5); s.add(this.fx.group); for (let i = 0; i < 3; i++) this.fx.shadow(i, new THREE.Matrix4(), 0.01, 0.01, NEAR, false); this.setCar("stock"); this.hands();
    if (!lean) this.dust = this.fx.group.children.filter((o) => { const a = (o as THREE.Mesh).geometry.attributes; return a.iP || a.aA; });
  }
  /** Smoke, sparks and rubber of the start. */ private dust: THREE.Object3D[] = [];
  /** Drag, wheel and pinch turn whatever stands in the light. */
  private hands(): void {
    const free = (e: Event) => !(e.target as HTMLElement).closest?.("button, a, input, select, .sheet, .list, .account, .dialog"), pts = new Map<number, { x: number; y: number }>(); let gap = 0;
    const on = <K extends keyof WindowEventMap>(k: K, f: (e: WindowEventMap[K]) => void) => { addEventListener(k, f as EventListener); this.off.push(() => removeEventListener(k, f as EventListener)); };
    on("pointerdown", (e) => { if (this.state === "menu" && free(e)) { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); gap = 0; } }); const up = (e: PointerEvent) => { pts.delete(e.pointerId); gap = 0; }; on("pointerup", up); on("pointercancel", up);
    on("pointermove", (e) => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (pts.size === 2) { const [a, b] = [...pts.values()] as [{ x: number; y: number }, { x: number; y: number }], d = Math.hypot(a.x - b.x, a.y - b.y); if (gap) this.closer(gap / d); gap = d; return; } this.turn.vx = (dx / win.w) * 5; this.turn.x += this.turn.vx; this.turn.y = Math.max(-0.35, Math.min(1, this.turn.y + (dy / win.h) * 1.6)); });
    on("wheel", (e) => { if (this.state === "menu" && free(e)) this.closer(Math.exp(e.deltaY * 0.0009)); });
  }
  private closer(k: number): void { this.turn.near = Math.max(0.55, Math.min(1.5, this.turn.near * k)); }
  /** Moves the camera to the car, the driver, the driver's face or the helmet. */
  watch(f: Focus): void { if (f === this.focus) return; this.focus = f; this.turn = { x: 0, y: 0, vx: 0, near: 1 }; if (f !== "car") this.people(); }
  private people(): void {
    if (!this.person) { const p = (this.person = new Person(this.dressed, save.driver.name)); p.U.uLit!.value = 0.62; p.group.visible = false; p.first = (o) => meet(engine.renderer, this.scene, this.cam, o, 8, () => p.gone); this.scene.add(p.group); void p.set(figureOf(save.driver)); }
    if (!this.helm) void loadHelmet().then((H) => {
      if (this.gone || this.helm) return; const U = lookUniforms(this.dressed, ""), stand = new THREE.Group(), turn = makeHelmet(H, U, 0); U.uLit!.value = 0.75; turn.position.y = 1.36;
      const dark = new THREE.MeshStandardMaterial({ color: 0x14161d, roughness: 0.35, metalness: 0.6 }), post = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.19, 0], [0.19, 0.018], [0.045, 0.045], [0.028, 0.10], [0.028, 1.16], [0.06, 1.2], [0.075, 1.25], [0, 1.25]].map(([x, y]) => new THREE.Vector2(x, y)), 48), dark); stand.add(turn, post); stand.visible = false; this.helm = { stand, turn, U };
      void meet(engine.renderer, this.scene, this.cam, [stand], 8, () => this.gone).then(() => { if (!this.gone) this.scene.add(stand); });
    }).catch((e) => console.warn("Helmet", e));
  }
  private ribbon(off: number, i: number): THREE.BufferGeometry { const n = 200, p: number[] = [], u: number[] = [], idx: number[] = []; for (let k = 0; k <= n; k++) { const t = k / n, a = curve.getPoint(t), d = curve.getTangent(t); for (const s of [-1, 1]) { const o = off + (s * W) / 2; p.push(a.x - d.z * o, 0.004 + i * 0.0002, a.z + d.x * o); u.push(t, s); } if (k < n) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2); } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); return g; }
  private stripe(i: number): THREE.ShaderMaterial { return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(COL[i]!) }, h: { value: 0 } }, vertexShader: "varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying vec2 vU; uniform vec3 c; uniform float h; void main(){ if(vU.x>h) discard; float hot=exp(-(h-vU.x)*26.); gl_FragColor=vec4(c*(.86+hot*2.6),1.); }" }); }
  setCar(id: string): void {
    if (id === this.showCar) return; this.showCar = id; const all = [id, bodyOf(id, this.dressed.body)]; if (!all.every(carLoaded)) { void loadCars(all).then(() => { if (this.showCar === id && !this.gone) { this.showCar = ""; this.setCar(id); } }, (e) => { console.warn("car", id, e); if (this.showCar === id) this.showCar = ""; }); return; }
    if (this.show) { this.scene.remove(this.show.root); this.show.dispose(); } const f = (this.show = new Fleet(id, [this.dressed], false)); f.views[0]!.U.uReveal!.value = this.bay ? 2 : 0; this.scene.add(f.root);
  }
  private next = "";
  /** The car stands there at once, without being drawn first. */ present(): void { if (this.show) this.show.views[0]!.U.uReveal!.value = 2; }
  /** While the cars wait each one gets a lamp of its own, which jumps on when its engine catches. */
  private spot(l: THREE.SpotLight, i: number): void { const c = this.state === "wait" ? this.burn - at(i) - CAUGHT : 9, q = this.fleets[i]!.p.p, d = curve.getTangent(0), k = c < 0 ? 0 : c < 0.42 ? (Math.sin(c * 57) > 0.1 ? 0.75 : 0.06) : 1; l.intensity = this.t < 1.9 ? 165 * k * (1 - smooth(0.7, 1.9, this.t)) : 0; if (l.intensity) { l.color.set(COL[i]!).lerp(WHITE, 0.62); l.position.set(q.x - d.x * 2.6, 5.4, q.z - d.z * 2.6); l.target.position.set(q.x + d.x * 0.9, 0.3, q.z + d.z * 0.9); } }
  /** The car that is there comes apart, and another one takes its place. */ swap(id: string): void { this.next = id; void loadCar(id).catch((e) => console.warn("car", id, e)); }
  private gone = false; private bay: Garage | null = null; /** What the car and driver wear instead of the player's own paint. */ wear: Look | null = null;
  private get dressed(): Look { return this.wear ?? lookOf(save.driver, this.showCar); }
  /** Moves the floor out of the league and into a real garage, or back. `names` go on the wall. */
  real(on: boolean, names: string[] = []): void {
    if (on && !this.bay) { this.bay = new Garage(engine.renderer); this.bay.group.position.set(0, -0.015, 240); this.scene.add(this.bay.group); dull(this.bay.group); this.scene.environment = this.bay.env; this.blend = 1; this.at.set = false; engine.post.cut(); } if (!on && this.bay) { this.scene.remove(this.bay.group); this.bay.dispose(); this.bay = null; this.scene.environment = this.env; engine.post.cut(); } this.bay?.names(names);
    this.floor.dress(on); this.key.intensity = on ? 0 : 1.6; for (const l of this.rig) l.color.set(on ? 0xfff6ea : l.userData.c); if (!on) this.wear = null;
  }
  relook(): void { const l = this.dressed, id = bodyOf(this.showCar, l.body); if (this.show && !carLoaded(id)) void loadCar(id).then(() => { if (!this.gone) this.relook(); }); this.show?.setLook(0, l); this.redress(); }
  /** Only the driver and the helmet, while the car is on its way out. */ redress(): void { const l = this.dressed; if (this.person) { this.person.setLook(l, save.driver.name); void this.person.set(figureOf(save.driver)); } if (this.helm) dress(this.helm.U, l, ""); }
  /** What stands there, or will in a moment. */ get car(): string { return this.next || this.showCar; }
  /** A short smile, when something was chosen. */
  cheer(): void { if (this.person) { this.person.mood = 0.7; setTimeout(() => { if (this.person) this.person.mood = 0.12; }, 1400); } }
  /** From the beginning: cars standing in the dark. `fire` turns the key. */
  restart(): void { this.t = 0; this.burn = -1; this.heard = 0; this.far = 0; (this.scene.fog as THREE.FogExp2).density = 0.0065; this.state = "wait"; engine.post.cut(); /* Nothing moves until the key is turned, so the sound of the three engines is made now. */ void audio.ahead(CAST); }
  fire(): void { if (this.state === "wait" && this.burn < 0) this.burn = 0; }
  toLogo(): void { this.t = Math.max(this.t, 6.4); this.state = "logo"; }
  /** What car i's engine does: turned over, caught, blipped, held at the line, and up through the gears. Revs from idle (0) to the limiter (1). */
  private act(i: number): { f: number; thr: number; level: number } {
    if (this.state === "wait") {
      const b = this.burn, c = b - at(i) - CAUGHT; if (b < 0 || c < 0) return { f: -1, thr: 0, level: 0 }; const flare = 0.56 * Math.min(1, c / 0.13) * Math.exp(-Math.max(0, c - 0.13) * 3), q = b - 1.78 - i * 0.09, blip = q > 0 ? 0.72 * Math.min(1, q / 0.11) * Math.exp(-Math.max(0, q - 0.13) * 4.4) : 0, hold = 0.66 * smooth(KEY - 0.95, KEY - 0.3, b);
      const f = Math.max(0.03 + 0.012 * Math.sin(this.clock * 31 + i * 2), flare, blip, hold); return { f, thr: c < 0.14 || (q > 0 && q < 0.13) || hold > 0.03 ? 1 : 0.12, level: 0.95 + 0.35 * Math.max(flare, blip, hold) };
    }
    const t = this.t, G = GEARS[i]!, n = Math.max(0, G.findIndex((x) => x > t) - 1), a = G[n]!, k = clamp01((t - a) / (G[n + 1]! - a)) ** 0.8; return { f: lerp(n ? 0.68 : 0.6, 0.97, k), thr: n && t - a < 0.07 ? 0.2 : 1, level: 1.15 };
  }
  toMenu(): void { this.side = 1; this.zoom = 1; if (this.state === "menu") return; audio.perform(null, null, 0); this.state = "menu"; if (!this.bay) this.key.intensity = 1.6; for (const l of this.rig) { l.position.copy(l.userData.p); l.target.position.set(0, 0.4, 240); l.color.set(this.bay ? 0xfff6ea : l.userData.c); } this.blend = 0; this.from.p.copy(this.cam.position); this.from.l.copy(this.look); this.show!.views[0]!.U.uReveal!.value = 0; }
  frame(dt: number, draw = true): void {
    /* The car in the menu comes down the beam as soon as it can be drawn without stopping the picture, and after a second and a half in any case. */ if (this.told >= 0 && this.clock - this.told > 1.5) this.known = true;
    this.clock += dt; if (this.state === "wait") { if (this.burn >= 0) { const was = this.burn; this.burn += dt; CAST.forEach((_, i) => { if (was <= at(i) && this.burn > at(i)) audio.crank(this.fleets[i]!.p.p, [0.86, 1.22, 1][i]!); }); if (this.burn >= KEY) this.state = "title"; } } else this.t += dt;
    const s = this.scene, t = this.t, asp = win.w / win.h, c = this.cam; c.aspect = asp; const x01 = clamp01((t - 0.05) / 5), u = x01 ** 1.5, lit = this.state === "wait" ? 0.42 * smooth(0.3, KEY, this.burn) : 0.42 + 0.58 * smooth(0, 1.6, t);
    this.fleets.forEach((q, i) => { const k = clamp01(u * (1.06 - i * 0.03)), a = curve.getPoint(k), d = curve.getTangent(k), S = q.f.shape.spec, sp = 62; q.p.p.set(a.x - d.z * q.lane, S.cg, a.z + d.x * q.lane); q.p.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-d.x, -d.z)); q.p.steer = -0.12 * (1 - k) * Math.min(1, t); const roll = sp * 2.6 * x01 ** 0.55; for (let w = 0; w < 4; w++) { q.p.om[w] = roll * (w > 1 && t < 0.9 && t > 0 ? 2 : 1) + (w > 1 && t > 0 && t < 0.7 ? 40 : 0); q.p.spin[w] = (q.p.spin[w]! + q.p.om[w]! * dt) % 6.283; q.p.comp[w] = 9.81 / (2 * Math.PI * (w < 2 ? S.freqF : S.freqR)) ** 2; } q.f.root.visible = k < 0.999 && this.state !== "menu"; const on = this.state === "wait" ? this.burn - at(i) - CAUGHT : 9; q.f.views[0]!.U.uHead!.value = on < 0 ? 0 : on < 0.5 ? (Math.sin(on * 61) > -0.2 ? 0.35 + on : 0.05) : 1; if (q.f.root.visible) { q.f.update(0, q.p, this.clock); q.f.flush(); if (t > 0.05 && t < 1 && dt > 0) for (const e of [-1, 1]) this.fx.tyreSmoke(q.p.p.x - d.x * 1.5 - d.z * e * 0.8, 0.05, q.p.p.z - d.z * 1.5 + d.x * e * 0.8, -d.x * 5, 0, -d.z * 5, 0.8); if (k > 0.02 && k < 0.98) for (let e = 0; e < 2; e++) this.fx.splash(q.p.p.x - d.x * 2.3, 0.25, q.p.p.z - d.z * 2.3, 1, 3, d.x * 14, d.z * 14); } this.ribbons[i]!.uniforms.h!.value = k; if (i === 1) this.letters.uniforms.x!.value = lerp(-34, 46, clamp01((q.p.p.x + 34) / 90)); });
    if (this.state === "title" && t > 6.2) this.state = "logo";
    if (this.state !== "menu") { this.far += this.fleets[1]!.f.root.visible ? 0 : 62 * dt; const gone = curve.getTangent(1); audio.perform(this.fleets.map((q, i) => { const a = this.act(i), S = specOf(CAST[i]!)!, idle = Math.max(S.idle, S.redline * 0.1); return { id: CAST[i]!, p: q.f.root.visible ? q.p.p : V3[i]!.copy(q.p.p).addScaledVector(gone, this.far), rpm: a.f < 0 ? 0 : idle + (S.redline - idle) * a.f, thr: a.thr, level: a.level * (1 + 1.6 * smooth(2, 5, t)) * (1 - smooth(6.2, 8.6, t)) }; }), c, dt); if (t > 5.35 && !this.heard) { this.heard = 1; audio.boom(); } if (t > 9 && this.heard === 1) { this.heard = 2; audio.perform(null, null, 0); } }
    const lead = this.fleets[1]!.p.p, wide = Math.max(1, 1.62 / asp), pos = V, look = V2;
    // Ride beside the cars, then climb until the stripes become a sign.
    const climb = smooth(2, 5.5, t), top = new THREE.Vector3(3, 74 * wide, 24 * wide), topL = new THREE.Vector3(3, 0, -1.5), low = new THREE.Vector3(lead.x + 13, 2.1, lead.z + 11.5); if (t < 1.7) { const h = curve.getTangent(0), near = smooth(0, KEY, Math.max(0, this.burn)), back = (9.4 - 1.3 * near) * Math.max(1, 1.45 / asp) ** 0.85; low.lerp(V2.set(curve.v0.x + h.x * back - h.z * 1.9, 0.72 + 0.35 * near, curve.v0.z + h.z * back + h.x * 1.9), 1 - smooth(0, 1.6, t)); } pos.copy(low).lerp(top, climb); look.set(lead.x - 1 + 1.1 * (1 - smooth(0, 1.6, t)), 0.6, lead.z).lerp(topL, smooth(2.3, 5, t)); pos.x += Math.sin(t * 0.25) * 0.5 * climb; let fov = lerp(46, 32, climb);
    if (this.state === "wait" || t < 1.4) { const k = this.state === "wait" ? 0.012 * this.act(1).f : 0.016 * (1 - t / 1.4); if (k > 0) { pos.x += Math.sin(this.clock * 71) * k; pos.y += Math.sin(this.clock * 83 + 1) * k; } }
    if (this.state === "menu") {
      this.blend = Math.min(1, this.blend + dt * 0.75); const k = smooth(0, 1, this.blend), f = this.show!, S = f.shape.spec, U = f.views[0]!.U, T = this.turn; this.az += dt; if (this.blend > 0.5) this.people(); T.x += padAxis(2) * dt * 2.2; T.y = Math.max(-0.35, Math.min(1, T.y + padAxis(3) * dt * 0.9)); T.vx *= Math.exp(-dt * 5); T.x += T.vx * dt * 6;
      (this.scene.fog as THREE.FogExp2).density = this.bay ? 0 : lerp(0.0065, 0.03, k); const roomy = asp > 1.15, narrow = Math.max(1, 1.3 / asp), F = this.focus, swing = 0.72 + Math.sin(this.az * 0.13) * 0.3, stand = new THREE.Vector3(S.hx + 0.62, 0, 240 + Math.min(1.1, S.hz * 0.42)), post = new THREE.Vector3(S.hx + 0.75, 0, 239.1);
      // Camera: a place on a circle round the subject, and a point beside it so the panel has room.
      let a = 0.74, r = 1, h = 1.5, up = 0.5, fv = 34, move = 1.4; const mid = new THREE.Vector3(0, 0, 240);
      if (F === "car") {
        // Far enough that neither the nose nor the tail leaves the picture on the free side of the panel.
        a = swing + T.x; const sin = Math.sin(a), cos = Math.cos(a), half = 0.95 * Math.tan((fv * Math.PI) / 360) * asp, out = (roomy ? Math.abs(this.side) * move : 0) + S.hx * Math.abs(cos), ends = [1, -1].map((e) => e * S.hz * cos + (out + e * S.hz * sin * (this.side < 0 ? -1 : 1)) / half);
        r = Math.max((4.7 + S.hz * 1.25) * narrow * this.zoom, ...ends) * T.near; h = 1.45 + T.y * 3.4; up = 0.52; } else if (F === "helmet") { mid.copy(post); r = 1.25 * narrow * T.near; h = 1.40 + T.y * 0.7; up = 1.355; fv = 26; move = 0.24; } else { mid.copy(stand); const face = F === "face"; r = (face ? 1.42 : 3.9) * narrow * T.near; h = face ? 1.62 + T.y * 0.4 : 1.25 + T.y * 1.2; up = face ? 1.585 : 0.93; fv = face ? 24 : 31; move = face ? 0.25 : 0.86; }
      // Indoors the camera stays between the walls and takes a wider lens instead of a step back.
      const far = r; if (this.bay) { const q = Math.min(1, 6.7 / Math.max(0.1, Math.abs(Math.sin(a) * r)), (mid.z - 233.4) / Math.max(0.1, Math.cos(a) * r)); if (q > 0 && q < 1) { r *= q; fv = Math.min(66, (2 * Math.atan(Math.tan((fv * Math.PI) / 360) / q) * 180) / Math.PI); } }
      const right = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), to = new THREE.Vector3(mid.x + Math.sin(a) * r, h, mid.z - Math.cos(a) * r), tl = new THREE.Vector3(mid.x, roomy ? up : up - far * 0.17, mid.z).addScaledVector(right, roomy ? (F === "car" ? this.side : Math.max(-1.08, Math.min(1.08, this.side)) * T.near) * move : 0), C = this.at, e = C.set ? 1 - Math.exp(-dt * 3.6) : 1; C.set = true; C.p.lerp(to, e); C.l.lerp(tl, e); C.fov += (fv - C.fov) * e; pos.copy(this.from.p).lerp(C.p, k); look.copy(this.from.l).lerp(C.l, k); fov = lerp(32, C.fov, k);
      s.environmentIntensity = this.bay ? 0.9 : lerp(0.95, 1.25, k); for (const l of this.rig) l.intensity = l.userData.i * k * (this.bay ? 0.4 : 1); if (this.next && ((U.uReveal!.value as number) > 0 || !carLoaded(this.next))) U.uReveal!.value = Math.max(0, Math.min(1.35, U.uReveal!.value as number) - dt * 1.15); else if (this.next) { const n = this.next; this.next = ""; this.setCar(n); } else U.uReveal!.value = Math.min(2, (U.uReveal!.value as number) + dt * (this.blend > 0.45 && this.known ? 0.95 : 0)); const full = (U.uReveal!.value as number) > 1.3; this.pose.p.set(0, S.cg, 240); this.pose.comp = [0, 1, 2, 3].map((w) => 9.81 / (2 * Math.PI * (w < 2 ? S.freqF : S.freqR)) ** 2); this.pose.steer = 0.35; f.root.visible = this.known || (U.uReveal!.value as number) > 0; f.update(0, this.pose, t); if (f.views[0]!.driver) f.views[0]!.driver!.show(false); f.flush(); this.fx.shadow(0, new THREE.Matrix4().makeTranslation(0, S.cg, 240), S.hx, S.hz, { h: -S.cg - 0.018, z: 0, x: 0 }, full, S.boxZ);
      if (this.person) { const P = this.person; P.group.position.copy(stand); P.group.rotation.y = -0.74 - 0.12 * Math.sign(this.side) + (F === "car" ? 0 : -T.x); P.group.visible = P.ready && (full || F !== "car") && k > 0.35; P.key.set(3.6 - stand.x, 3.7, 235.8 - stand.z).normalize(); P.update(dt, P.group.visible && Math.abs(T.x) < 0.9 && F !== "helmet" ? pos : null); this.fx.shadow(1, M.makeTranslation(stand.x, 0, stand.z), 0.2, 0.2, NEAR, P.group.visible); }
      if (this.helm) { const H = this.helm; H.stand.position.copy(post); H.stand.visible = F === "helmet" && k > 0.35 && !!H.stand.parent; H.turn.rotation.y = -0.74 + 0.55 + Math.sin(this.az * 0.5) * 0.35 - T.x; this.fx.shadow(2, M.makeTranslation(post.x, 0, post.z), 0.15, 0.15, NEAR, H.stand.visible); }
    } else { this.at.set = false; if (this.show) this.show.root.visible = false; if (this.person) this.person.group.visible = false; if (this.helm) this.helm.stand.visible = false; s.environmentIntensity = 0.95 * (0.16 + 0.84 * lit); this.key.intensity = 0.4 + 1.2 * lit; this.rig.forEach((l, i) => this.spot(l, i)); }
    c.position.copy(pos); this.look.copy(look); c.lookAt(look); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); engine.eye.copy(pos); this.fx.step(dt, t, pos, ZERO, this.state === "menu" ? 0.3 : 0.12); if (!draw) return; const st = engine.post.state; st.exposure = this.bay ? 1.55 : 1.05; st.speed = 0; engine.post.size(win.w * engine.scale, win.h * engine.scale);
    // A phone draws the menu at half the pace while nobody touches it, and the floor reflects a simpler car.
    const idle = lean && this.state === "menu" && this.blend >= 1 && !this.next && Math.abs(this.turn.vx) < 0.02; engine.fine = this.state === "menu"; if (idle) engine.lazy = 2; if (lean) this.floor.pool.value.set(0, 240, this.state === "menu" && !this.bay ? this.blend : 0, 5.5); if (lean && this.show && this.state === "menu") this.show.fix(2);
    // Nothing smokes in the menu, and what a start left in the air is gone before the camera has arrived. What is hidden isn't sent to the chip again with every picture.
    for (const o of this.dust) o.visible = this.state !== "menu" || (this.burn >= 0 && this.blend < 1);
    this.floor.render(engine.renderer, this.scene, c, save.settings.quality === "low" ? 0 : this.state === "menu" ? this.blend : 0.9 * (1 - smooth(1, 2.2, this.t)), [this.fx.group]); if (lean && this.show && this.state === "menu") this.show.fix(0); engine.post.render(this.scene, c, t, dt);
    // The first picture is there. Beside it the driver gets to know the rest, which the camera only reaches later. On a PC the people are ready before anybody looks for them, a phone fetches them in the menu.
    if (this.told < 0) { this.told = this.clock; void meet(engine.renderer, this.scene, c, [this.scene], 8, () => this.gone).then(() => { this.known = true; }); if (!lean) this.people(); }
  }
  dispose(): void { this.gone = true; for (const f of this.off) f(); this.person?.dispose(); for (const q of this.fleets) q.f.dispose(); this.bay?.dispose(); this.show?.dispose(); this.fx.dispose(); this.floor.dispose(); for (const x of this.own) x.dispose(); for (const l of this.rig) l.dispose(); }
}
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = [0, 1, 2].map(() => new THREE.Vector3()), ZERO = new THREE.Vector3(), M = new THREE.Matrix4(), WHITE = new THREE.Color(0xffffff);
