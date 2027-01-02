/** A session on screen: steps the race, draws it for one or two local players, and turns what happens into light, smoke and sound. */
import { bodyOf } from "../sim/cars.ts";
import { win } from "./device.ts";
import * as THREE from "three";
import { getLine } from "../sim/catalog.ts";
import { driveAi, newAi, type AiDriver } from "../sim/ai.ts";
import { clamp, clamp01, lerp, mod, smooth } from "../sim/math.ts";
import { boxU, LANE_IN, LEAVING, orders, pitU, ROAD, SERVICE } from "../sim/pit.ts";
import { Race, type Entrant, type RaceConfig, type RaceEvent } from "../sim/race.ts";
import { at, type Loc, locate, nearestIndex, newLoc, sample, type TimeOfDay, type Track } from "../sim/track.ts";
import { DT, place, type Impact, type Vehicle } from "../sim/vehicle.ts";
import { engine } from "./engine.ts";
import { lean } from "./path.ts";
import { ahead, behind, Rig, tall, Tv, type Ride, tarmac } from "./gfx/camera.ts";
import { makeEnv, MOODS, type Mood } from "./gfx/env.ts";
import { Crews, jackUp, wheelsOn, type Job } from "./gfx/crew.ts";
import { Inside, insideOf, loadInside } from "./gfx/inside.ts";
import { PaceCar } from "./gfx/pacecar.ts";
import { loadCar } from "./gfx/carfile.ts";
import { Rear } from "./gfx/rear.ts";
import { sense } from "./gfx/lean.ts";
import { layOut, rush } from "./gfx/tiles.ts";
import { turned } from "./gfx/driver3d.ts";
import { atRest, Fleet, newPose, poseFrom, type Pose } from "./gfx/fleet.ts";
import { Rubber } from "./rubber.ts";
import { look, planStop, type Step } from "./gfx/stop.ts";
import { Fx } from "./gfx/fx.ts";
import { Arrival, besideAt, CLOSING, DONE, FALL, reveal } from "./gfx/arrival.ts";
import { Guide } from "./gfx/guide.ts";
import type { Look } from "./gfx/looks.ts";
import { Direction } from "./direction.ts";
import { airOf, placeOf } from "./gfx/real.ts";
import { buildWorld, type Lonely, type World } from "./gfx/world.ts";
import { bestDevice, mode, Slot, type Device } from "./input.ts";
import { Recorder, type Clip } from "./replay.ts";
import { tilt } from "./tilt.ts";
import { save } from "./store.ts";
import { Hud } from "./ui/hud.ts";
import { waitForTurn } from "./ui/turn.ts";
import { audio } from "./audio/audio.ts";

export interface LocalPlayer { car: number; gear: number; slot: Slot; rig: Rig; hud: Hud; hit: number; lastV: THREE.Vector3; prevVP: THREE.Matrix4; auto: AiDriver | null; /** What this player sees from the seat, and the mirrors that go with it. */ cockpit: Inside | null; rear: Rear | null; /** Light on the way to the box. */ guide: number; /** How far the springs are pressed in when nothing shakes them, m. */ slow: number; /** How far the roof over the seat is closed, 0..1. */ lid: number }
export interface SessionOptions {
  track: Track; cfg: RaceConfig; entrants: Entrant[]; looks: Look[]; players: { car: number; device: Device }[]; time?: TimeOfDay;
  /** Lap time the hologram drives, for qualifying and time attack. */ target?: number; /** What the display calls a drive that is no race and has no end. */ call?: string;
  /** How long the arrival takes, seconds: the particles come apart, a beam of them builds the car, you get in. 0 = already there. */ arrive?: number;
  onEvent?: (e: RaceEvent, s: Session) => void; onFrame?: (s: Session, dt: number) => void; onPause?: () => void;
  /** A driver called the crew, or called it off (0). */ onCall?: (order: number, car: number) => void;
  /** After every step of the physics. */ onStep?: (s: Session) => void;
  /** Runs the physics itself (online play). */ drive?: (s: Session, dt: number) => void; /** The phone is held upright, or no longer. Says whether that race can wait for it. */ onTurn?: (waits: boolean) => boolean;
  spectate?: boolean;
  /** Another sky than the usual one, and a road without a race on it. */ mood?: Mood; lonely?: Lonely;
  /** Racing in reality: no beam, no holograms, race control instead of the Steward. */ real?: boolean; /** What hangs on the hut of the kart track. */ banner?: string;
}
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), M = new THREE.Matrix4(), R = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** Where the side mirrors of a closed car are seen from the seat, left and right: m from the eye to the right, up and back, turned to the right, and how much larger. There the pillar stands beside them and not in front. The right one is far away and has to face the driver. */
const MIRRORS: Record<string, readonly (readonly [x: number, y: number, z: number, turn: number, size: number])[]> = { gt: [[-0.525, -0.151, -0.54, 0.12, 1], [1.185, -0.1, -0.34, -1.15, 1.25]], "gt-c": [[-0.525, -0.128, -0.52, 0.12, 1], [1.185, -0.085, -0.33, -1.15, 1.25]], stock: [[-0.546, -0.145, -0.57, 0.12, 1], [1.2, -0.105, -0.4, -1, 1.2]], cup: [[-0.525, -0.151, -0.54, 0.12, 1], [1.18, -0.1, -0.34, -1.15, 1.25]] };
/** The arrival, in seconds: how long it takes at its full length, and when the beam is called. */
const LEN = 4.8, CALL = 1;
/** What the springs do that is neither weight nor wind: the bumps of the road, m. */
const bumps = (c: Vehicle, was: { slow: number }, dt: number): number => { const now = (c.comp[0]! + c.comp[1]! + c.comp[2]! + c.comp[3]!) / 4; was.slow += (now - was.slow) * (1 - Math.exp(-dt * 9)); return clamp(now - was.slow, -0.03, 0.03); };
const DUST = { grass: [0.075, 0.07, 0.035], gravel: [0.36, 0.3, 0.21] } as const;

export class Session {
  readonly o: SessionOptions; readonly race: Race; readonly scene = new THREE.Scene(); readonly world: World; readonly fleet: Fleet; readonly fx: Fx; private crews: Crews | null = null; readonly players: LocalPlayer[] = []; readonly poses: Pose[]; readonly rec: Recorder;
  /** Time not yet stepped, s: the picture runs ahead by this much. */ acc = 0; private evAt = 0; private readonly direct: Direction; time = 0; paused = false; private env: THREE.Texture; private ghostT: Float64Array | null = null; private ghostAt = 0; private lost: { wF: boolean; wR: boolean; s: boolean[] }[]; private line: Guide | null = null;
  /** Arrival: 0 = not begun, 1 = done. */ arrive = 1; private arriveFor: number; slowmo = 1; private tv: Tv; watching = -1; private watchCut = 0; readonly errP: THREE.Vector3[]; readonly errQ: THREE.Quaternion[];
  private playing: { clips: Clip[]; i: number; t: number; done: () => void; cap: (c: Clip | null) => void; speed: number } | null = null; disposed = false; private rainSpray = 0; private readonly human = new Set<number>();
  clock = 0; /** For a phone that is held upright. */ waiting = false; private halts = true; /** Somebody has seen the arrival often enough. */ rush = 1;
  /** Speed limit for the car driving itself in, m/s, so the engineer can finish talking. */ autoCap = 99;
  /** Hands off: the car stands on its brakes, or somebody else drives it. */ hold: ((s: Session) => void) | boolean = false;
  /** Whether the line on the road may show, for those who have it switched on. */ guide = true;
  /** Things that were put round this track and go with it. */ readonly also: { dispose(): void }[] = [];
  /** Somebody else holds the camera for a while. */ film: { cam: THREE.PerspectiveCamera; update(dt: number): void } | null = null;

  constructor(o: SessionOptions) {
    this.o = o; const t = o.track, q = engine.q, mood = o.mood ?? airOf(MOODS[o.time ?? (o.cfg.wet ? "rain" : t.spec.theme.time)], t.spec.id, t.spec.theme.realm);
    if (lean) { const S = engine.renderer.shadowMap; S.autoUpdate = false; S.needsUpdate = true; } this.race = new Race(t, o.cfg, o.entrants, getLine(t, o.cfg.car, o.cfg.wet, o.cfg.mode)); const n = o.entrants.length, ghost = o.target ? 1 : 0;
    layOut(engine.renderer); this.world = buildWorld(t, { paint: lean ? engine.renderer : undefined, mood, detail: q.detail, line: this.race.line, zones: this.race.zones, shadows: q.shadows, teams: o.entrants.map((e, i) => ({ look: o.looks[i]!, name: e.name })), real: !!o.real, lonely: o.lonely, banner: o.banner ?? "", sheet: o.real ? "IS THAT MY CHICKEN?" : undefined }); this.direct = new Direction(o.looks, o.real || placeOf(t.spec.id) ? t.spec.name : "SRL"); this.env = makeEnv(engine.renderer, mood); this.scene.environment = this.env; this.scene.fog = new THREE.FogExp2(new THREE.Color(mood.fog), mood.fogD); this.scene.add(this.world.group);
    this.fleet = new Fleet(o.cfg.car, ghost ? [...o.looks, { ...o.looks[0]!, a: "#75e8f1", num: 0 }] : o.looks, q.shadows > 0 && !lean, engine.lod); this.scene.add(this.fleet.root); if (lean) this.fleet.press(V.copy(this.world.sun.position).sub(this.world.sun.target.position).normalize(), /* A shadow under clouds has no edge. This one always has, so it is fainter then. */ this.world.dark * (mood.wet ? 0.45 : 1)); { const L = this.fleet.shape.lods[engine.lod > 0.9 ? 1 : 2]!; if (o.cfg.mode === "race") this.world.statue([L.paint, L.trim]); } this.fx = new Fx(mood, n + 1, q.detail); this.scene.add(this.fx.group); if (t.pit && o.cfg.mode !== "quali") { this.crews = new Crews(q.detail > 0.6 ? 3 : 2, q.detail > 0.6 ? 1 : 2, !!o.real); this.scene.add(this.crews.root); }
    this.poses = Array.from({ length: n + ghost }, newPose); this.errP = this.poses.map(() => new THREE.Vector3()); this.errQ = this.poses.map(() => new THREE.Quaternion()); this.rec = new Recorder(n); this.rubber = new Rubber(n); if (this.race.safety) { this.pacecar = new PaceCar(t, !!o.real, q.shadows > 0, engine.lod, n); this.scene.add(this.pacecar.root); } this.lost = o.entrants.map(() => ({ wF: false, wR: false, s: [false, false, false, false] })); this.tv = new Tv(t);
    if (o.target) { const L = this.race.line, T = (this.ghostT = new Float64Array(t.n + 1)); for (let i = 0; i < t.n; i++) T[i + 1] = T[i]! + t.ds / Math.max(6, (L.v[i]! + L.v[(i + 1) % t.n]!) / 2); const k = o.target / T[t.n]!; for (let i = 0; i <= t.n; i++) T[i]! *= k; }
    engine.post.state.exposure = mood.exposure; this.arriveFor = o.arrive ?? 0; if (this.arriveFor > 0) this.arrive = 0; if (o.real) { this.arrive = Math.min(1, this.arrive); if (this.arriveFor > 0) this.watching = o.players[0]?.car ?? 0; }
    o.players.forEach((p, i) => { this.human.add(p.car); const rig = new Rig(win.w / win.h); rig.mode = save.settings.camera; this.players.push({ car: p.car, slot: new Slot(p.device), rig, hud: new Hud(this, p.car, i, o.players.length), hit: 0, lastV: new THREE.Vector3(), prevVP: new THREE.Matrix4(), auto: null, cockpit: null, rear: null, guide: 0, slow: 0, lid: 0, gear: 1 }); }); this.tuned();
    if (o.spectate) this.watching = 0; else if (insideOf(o.cfg.car)) for (const p of this.players) this.seat(p); else if (this.players.length) void loadInside(o.cfg.car).then(() => { if (!this.disposed) for (const p of this.players) this.seat(p); });
    if (o.cfg.mode !== "race" && this.arriveFor > 0) for (const p of this.players) { place(this.race.cars[p.car]!, t, t.length - Math.min(780, t.length * 0.42), sample(t, this.race.line.d, t.length - Math.min(780, t.length * 0.42)), /* What the beam delivers stands. A real car is already rolling. */ o.real ? Math.min(38, sample(t, this.race.line.v, t.length - Math.min(780, t.length * 0.42)) * 0.8) : 0); const st = this.race.st[p.car]!; st.lastS = this.race.cars[p.car]!.loc.s; st.prog = st.lastS - t.length; p.auto = newAi(7, 0.35, 0.3, 1); }
    if (save.settings.line !== "off" && this.players.length === 1) this.scene.add((this.line = new Guide(t, this.race.line)).mesh);
    if (this.arrive < 1 && !o.real) for (let i = Math.max(1, this.players.length); i > 0; i--) { const x = new Arrival(this.fleet.views[this.players[this.arrivals.length]?.car ?? 0]!.shape); this.arrivals.push(x); this.scene.add(x.root); }
    if (this.arrive >= 1 || o.real) for (const v of this.fleet.views) v.U.uReveal!.value = 2; if (ghost) this.fleet.views[n]!.U.uReveal!.value = 0.95;
    this.fleet.views.forEach((v) => { v.U.uRain!.value = o.cfg.wet || o.cfg.car === "formula" ? (o.cfg.wet ? 1 : 0) : 0; }); this.world.zones((o.cfg.mode === "race" && o.cfg.wet) || (o.cfg.mode !== "race" && this.race.spec.special === "surge") ? "" : this.race.spec.special); audio.enter(this.race, o.players.map((p) => p.car), mood.lights === 1);
    this.frame(0); this.dark = false;
  }
  /** Takes over what the settings say: at the start, and again after a pause, because somebody may have changed them in it. `help` is the driving help. A server and a kart lesson have their own. */
  tuned(help = true): void {
    const S = save.settings, o = this.o, /* A real car does all by itself what Gus builds for the rig. */ has = (x: string): number => (S.feel && o.cfg.car !== "kart" && (o.real || save.career.kit.includes(x)) ? 1 : 0); audio.fans = has("wind"); audio.shaker = !!has("shaker");
    for (const p of this.players) { p.rig.baseFov = S.fov - (this.players.length > 1 ? 4 : 0); p.rig.shake = S.shake * (S.calm ? 0.3 : 1); Object.assign(p.rig.feel, { lean: has("legs"), belts: has("belts"), shaker: has("shaker") }); p.slot.shaker = !!has("shaker"); p.slot.back(); p.hud.tuned(); if (help) Object.assign(this.race.assists[p.car]!, { abs: S.abs, tc: S.tc, stability: S.stability, auto: S.auto, pit: S.pit }); }
  }
  /** Nothing is drawn while everything is put in its place. The graphics driver would have to build every shader on the spot, one after the other; `prime` lets it build them side by side. */ private dark = true;
  /** A kart has no springs and one big cylinder, and all of that ends in the steering wheel. */
  private shiver(c: Vehicle, p: LocalPlayer): number { if (c.spec.id !== "kart") return 0; const t = this.time, rough = c.onGround ? c.surf.reduce((n, x) => n + (x === 1 ? 0.35 : x ? 0.6 : 0), 0) : 0, k = p.rig.shake * (0.005 + 0.004 * clamp01(c.rpm / c.spec.redline) + 0.012 * clamp01(c.speed / 25) * (0.35 + rough)); return k * (Math.sin(t * 83) * 0.55 + Math.sin(t * 131 + 1.7) * 0.45); }
  /** Builds the cockpit a player looks at from inside, once its file has arrived. */
  private seat(p: LocalPlayer): void {
    const I = insideOf(this.o.cfg.car); if (!I || p.cockpit) return; const v = this.fleet.views[p.car]!, S = v.shape, /* Another body may put the driver somewhere else. The cockpit goes along. */ at = V.copy(S.seat).sub(this.fleet.shape.seat).clone(), q = engine.q, many = this.players.length > 1; p.cockpit = new Inside(I, S.spec, this.o.looks[p.car]!, this.fleet.shape.seat, [S.lods[1]!.paint, S.lods[1]!.trim], q.shadows ? (many ? 768 : save.settings.quality === "ultra" ? 2048 : 1024) : 0, at); p.cockpit.group.position.set(at.x, at.y - S.spec.cg, at.z); v.group.add(p.cockpit.group); { const [w, y, a, b] = I.meta.box; (v.U.uBox!.value as THREE.Vector4).set(w, y + at.y, a + at.z, b + at.z); }
    const m = S.mirrors, k = p.cockpit, g = k.mirrorAt; if (!m && !g) return;
    /* On some bodies a pillar would stand in front of them. */ const seen = m && (MIRRORS[bodyOf(this.o.cfg.car, this.o.looks[p.car]!.body)] ?? MIRRORS[this.o.cfg.car])?.map(([x, y, z, turn, size], i) => { const g = m[i]!, to = new THREE.Vector3(x, y, z).add(k.seen); (v.U.uMirMid!.value as THREE.Vector4[])[i]!.set(g.x + g.z / 2, g.y + g.w / 2, S.mirrorZ, size); (v.U.uMirBy!.value as THREE.Vector4[])[i]!.set(to.x, to.y, to.z, turn); return to.setY(to.y - S.spec.cg); });
    p.rear = new Rear({ mirrors: m && new THREE.Vector3(m[1].x + m[1].z / 2, m[1].y + m[1].w / 2 - S.spec.cg, S.mirrorZ + 0.02), seen, mid: g && { glass: g.clone().setY(g.y - S.spec.cg), tail: new THREE.Vector3(0, (S.spec.openWheel ? 1.35 : 1.42) - S.spec.cg, S.spec.boxZ + S.spec.hz - 0.25) }, hide: [k.group, ...this.world.small], across: win.w * engine.scale, quality: save.settings.quality, split: many });
    if (m) (v.U.uMirAt!.value as THREE.Vector4[]).forEach((a, i) => { a.copy(m[i]!); (v.U.uMirTo!.value as THREE.Vector4[])[i]!.copy(p.rear!.at[i ? "right" : "left"]); });
  }
  /** Everything the driver sees from the seat, brought up to date for this picture. */
  private aboard(p: LocalPlayer, dt: number, inside: boolean): void {
    const k = p.cockpit, v = this.fleet.views[p.car]!; if (p === this.me || inside) this.fleet.mirrors = inside; this.fleet.setInside(p.car, inside, inside && !!k); if (!k) return; k.group.visible = inside; p.hud.aboard(inside); if (!inside) return;
    /* The roof closes as the head turns. */ { const b = v.U.uBox!.value as THREE.Vector4; p.lid = clamp01(p.lid + (Math.abs(p.rig.aside) > (p.lid > 0.5 ? 0.24 : 0.34) ? dt : -dt) * 5); v.U.uLid!.value = lerp(k.seen.z + 0.1, b.z - 0.2, smooth(0, 1, p.lid)); }
    const r = this.race, c = this.car(p.car), a = turned(c.spec, this.poses[p.car]!.steer) + this.shiver(c, p), m = this.world.mood, E = engine.post.state.exposure, day = clamp01(1 - m.lights) * this.world.day; k.update(this.time, a, { rev: clamp01((c.rpm / c.spec.redline - 0.45) / 0.53), day, exposure: E, stop: r.limited(p.car), ay: c.ay, ax: c.ax, rear: p.rear, lamps: this.overhead(p.car) }); k.dash.update(this.paused ? 0 : dt, r, p.car);
    // The light in the cabin changes slowly: every other picture is enough.
    if (this.beat++ % 2 === 0) k.sun(engine.renderer, V.copy(this.world.sun.position).sub(this.world.sun.target.position), this.poses[p.car]!.q); if (!p.rear) return; /* The car is in the picture too, and may not look into the mirror that is being drawn. */ v.U.uMir!.value = null; p.rear.draw(engine.renderer, this.scene, v.group, v.body, p.rig.cam, this.line?.mesh ?? null, engine.fps < 50); v.U.uMir!.value = p.rear.tex; v.U.uMirOn!.value = p.rear.ready ? 1 : 0;
  }
  private beat = 0;
  /**
   * Prepares whatever may turn up later while the curtain is still closed: the view from the seat with its mirrors, the pit crew, the safety car.
   * A shader is built the first time something is drawn with it, and with the cockpit that used to stop the picture for a moment.
   */
  async prime(): Promise<void> {
    const r = engine.renderer, box = new THREE.WebGLRenderTarget(64, 36, { type: THREE.HalfFloatType }), cam = this.me?.rig.cam ?? this.tv.cam, late = new Promise((res) => setTimeout(res, 6000)), old = r.getRenderTarget();
    try {
      await Promise.race([Promise.all([this.crews?.gather(), this.race.safety ? loadCar("safety") : null, ...this.players.map((p) => p.cockpit?.ready)]), late]); if (this.disposed) return;
      await sense(r, this.scene.environment); if (this.disposed) return;
      // The shaders depend on where the picture goes, so this is done for a small picture of the same kind.
      r.setRenderTarget(box); const all = r.extensions.has("KHR_parallel_shader_compile") ? r.compileAsync(this.scene, cam) : Promise.resolve(void r.compile(this.scene, cam)); r.setRenderTarget(old); await Promise.race([all, late]); if (this.disposed) return;
      // Then the real thing, once for each mirror, because the graphics driver also prepares itself only when it has to.
      const seats = this.players.filter((p) => p.cockpit), was = seats.map((p) => p.rig.mode), show = this.watching; if (!seats.length) return; this.watching = -1; for (const p of seats) { p.rig.mode = "cockpit"; p.rig.snap(); } for (let i = 0; i < 3; i++) this.draw(0, 0); this.watching = show; seats.forEach((p, i) => { p.rig.mode = was[i]!; p.rig.snap(); }); this.draw(0, 0); engine.post.cut();
    } catch (e) { console.warn("Warming up", e); } finally { r.setRenderTarget(old); box.dispose(); }
  }
  private over = [0, 1].map(() => ({ w: new THREE.Vector4(), at: new THREE.Vector3(), col: new THREE.Color(), k: 0 }));
  /** The two nearest lamps as somebody in the car sees them: places in the car's own space. */
  private overhead(i: number): readonly { at: THREE.Vector3; col: THREE.Color; k: number }[] {
    const L = this.world.lamps, o = this.poses[i]!; if (!L) return []; const [a, b] = this.over as [typeof this.over[0], typeof this.over[0]]; L.near(this.car(i).loc.s, a!.w, b!.w); Q.copy(o.q).invert(); for (const x of [a!, b!]) { x.at.set(x.w.x, x.w.y, x.w.z).sub(o.p).applyQuaternion(Q); x.at.y += this.fleet.shape.spec.cg; const m = x.at.lengthSq(); x.col.copy(L.colour); x.k = x.w.w > 0 ? (0.42 * x.w.w * (1 + m * 0.012)) / (m * 9) : 0; } return this.over;
  }
  get me(): LocalPlayer { return this.players[0]!; }
  car(i: number): Vehicle { return this.race.cars[i]!; }

  /** Advances and draws one frame. */
  frame(dt: number): void {
    if (this.disposed) return; const wait = waitForTurn(!this.paused && !this.playing && !this.film && this.watching < 0 && this.hold !== true && this.me?.slot.device === "touch"); if (wait !== this.waiting) { this.waiting = wait; audio.muffle(wait); this.halts = !this.o.drive || !!this.o.onTurn?.(wait); } if (wait && this.halts) dt = 0; const sim = this.paused ? 0 : dt * this.slowmo; this.time += sim;
    if (this.playing) { this.replayFrame(dt); return; }
    if (!this.paused) {
      this.adopt(); if (this.arrive < 1) { this.arrive = Math.min(1, this.arrive + (dt * this.rush) / this.arriveFor); if (this.arrive >= 1 && this.o.real) { this.watching = -1; for (const p of this.players) p.rig.snap(); engine.post.cut(); } }
      const hold = this.arrive < 1 && (this.race.cfg.mode === "race" || !this.o.real) && !this.o.drive;
      for (const p of this.players) { const u = this.race.ctl[p.car]!; if (p.auto) { u.up = u.down = u.boost = false; } p.slot.read(this.car(p.car), dt, p.auto || this.hold || this.race.st[p.car]!.finished ? SPARE : u); if (this.hold === true) Object.assign(u, { steer: 0, throttle: 0, brake: 1, hand: 1 }); this.buttons(p); }
      if (!hold) { if (this.o.drive) this.o.drive(this, sim); else { this.acc += Math.min(sim, 0.1 * Math.max(1, this.slowmo)); while (this.acc >= DT) { this.acc -= DT; this.tick(); } } }
      this.events();
    }
    this.o.onFrame?.(this, dt); if (this.disposed) return; this.draw(dt, sim);
  }
  /** One physics step plus what the drawing needs from it. */
  tick(quiet = false): void {
    const r = this.race; for (const p of this.players) if (p.auto && r.tick % 4 === 0) { const c = driveAi(p.auto, p.car, { track: r.track, line: r.line, cars: r.cars, sp: r.sp, zones: r.zones, ghost: r.ghost, pit: r.view.pit, time: r.time, lapsLeft: 1, racing: false }, DT * 4); Object.assign(r.ctl[p.car]!, { ...c, throttle: r.cars[p.car]!.speed > this.autoCap ? 0 : Math.min(c.throttle, 0.72), brake: r.cars[p.car]!.speed > this.autoCap + 6 ? 0.35 : c.brake, boost: false }); }
    if (typeof this.hold === "function") this.hold(this); r.step(); this.o.onStep?.(this); if (!quiet) this.witness();
  }
  /** Turns the step just taken into sparks, dents, sound and replay footage. */
  witness(): void { this.race.cars.forEach((c, i) => { for (const h of c.impacts) this.impact(i, h, c); }); this.rec.add(this.race); }
  // Online corrections: the cars jump to the truth, the picture eases there.
  private seenP: THREE.Vector3[] = []; private seenQ: THREE.Quaternion[] = [];
  beforeCorrection(): void { this.race.cars.forEach((c, i) => { (this.seenP[i] ??= new THREE.Vector3()).set(c.p.x, c.p.y, c.p.z).add(this.errP[i]!); (this.seenQ[i] ??= new THREE.Quaternion()).copy(this.errQ[i]!).multiply(Q.set(c.q.x, c.q.y, c.q.z, c.q.w)); }); }
  afterCorrection(): void { this.race.cars.forEach((c, i) => { const e = this.errP[i]!.copy(this.seenP[i]!).sub(V.set(c.p.x, c.p.y, c.p.z)); this.errQ[i]!.copy(this.seenQ[i]!).multiply(Q.set(c.q.x, c.q.y, c.q.z, c.q.w).invert()); if (e.lengthSq() > 49) { e.set(0, 0, 0); this.errQ[i]!.identity(); } }); }
  /** Hands the wheel to the player and starts the clock. */
  release(): void { for (const p of this.players) { p.auto = null; p.slot.reset(); } this.race.startAt = this.race.time; }
  private buttons(p: LocalPlayer): void {
    const s = p.slot, back = s.held("look") && !p.auto; [p.rig.look.x, p.rig.look.y] = s.gaze; if (back !== p.rig.back) { p.rig.back = back; p.rig.snap(); engine.post.cut(); p.hud.behind(back); } if (s.pressed("camera")) { const m = ["chase", "close", "hood", "cockpit"] as const; p.rig.mode = m[(m.indexOf(p.rig.mode) + 1) % 4]!; p.rig.snap(); engine.post.cut(); if (p === this.me) { save.settings.camera = p.rig.mode; } } if (s.pressed("data")) p.hud.data();
    if (s.pressed("rescue") && !p.auto && this.race.phase === "run" && !this.race.st[p.car]!.finished && !this.race.st[p.car]!.out) { if (!this.race.stranded(p.car)) { if (!this.race.held(p.car)) p.hud.driveOn(); } else { if (this.o.drive) this.o.onFrame?.(this, -1); else if (this.race.callRescue(p.car)) save.stats.rescues++; p.rig.snap(); } }
    const st = this.race.st[p.car]!, q = st.pit, C = this.race.cfg; if (q.at > LANE_IN || st.finished) s.order = 0;
    if (s.pressed("pit") && this.race.track.pit && C.mode !== "quali" && q.at === ROAD && !p.auto && !st.finished && !st.out && this.race.phase === "run") { if (C.mode === "race" && st.lap >= C.laps) p.hud.shout("Too late to stop", "", 1.4); else { const o = orders(C.wet, C.car); s.order = o[(o.indexOf(s.order) + 1) % o.length]!; this.o.onCall?.(s.order, p.car); } }
    /* Escape works by itself, see input.ts. Whoever has put the pause on another key gets it from here. */ if (s.pressed("pause") && (p.slot.device === "keys" ? !save.settings.keys.pause.includes("Escape") : !p.slot.device.startsWith("keys"))) this.o.onPause?.();
  }
  /** Alone at the wheel, whatever you touched last is what you drive with. */
  /** Another seat, chosen in a menu. */
  sit(m: typeof save.settings.camera): void { save.settings.camera = m; const p = this.me; if (!p) return; p.rig.mode = m; p.rig.snap(); engine.post.cut(); }
  private adopt(): void { const p = this.players[0]; if (!p || this.players.length > 1) return; const d = bestDevice(); if (d !== p.slot.device) { p.slot.device = d; p.slot.reset(); } p.hud.touch(d === "touch"); }
  impact(i: number, h: Impact, c: Vehicle): void {
    const me = this.players.find((p) => p.car === i); if (h.dv > 0.8 && me) { me.rig.hit(h.dv); me.hit = Math.max(me.hit, h.dv); }
    V.set(h.x, h.y, h.z).applyQuaternion(Q.set(c.q.x, c.q.y, c.q.z, c.q.w)).add(V2.set(c.p.x, c.p.y, c.p.z)); const near = V.distanceTo(engine.eye) < 160;
    if (h.dv > 1.9) { this.fleet.dent(i, h, this.race.cfg.damage); this.rec.hits.push({ t: this.race.time, car: i, ...h }); if (near && h.dv > 3.2) this.fx.shards(V.x, V.y, V.z, c.v.x, 1, c.v.z, Math.min(26, h.dv * 1.6)); }
    if (near && (h.slide > 7 || h.dv > 2)) this.fx.sparks(V.x, V.y, V.z, c.v.x, 0.5, c.v.z, Math.ceil(clamp(h.dv * 1.3 + h.slide * 0.06, 1, 24)), 4 + h.dv * 0.4);
    if (near || me) audio.impact(h.dv, h.slide, h.other >= 0, V, !!me);
  }
  private events(): void {
    const E = this.race.events; while (this.evAt < E.length) { const e = E[this.evAt++]!; this.rec.events.push(e); if (e.type === "lights") this.world.lights(e.n); if (e.type === "go") this.world.lights(-1); if (e.type === "pit" && e.what === "box") this.begin(e.car); if (e.type === "pit" && e.what === "go") this.mend(e.car); for (const p of this.players) p.hud.event(e); audio.event(e, this); this.stir(e); this.direct.event(e, this.race.time, this); this.o.onEvent?.(e, this); if (this.disposed) return; }
  }
  /** How loud the people are, 0 to 1, whatever comes past them. */ private noise = 0.1;
  private stir(e: RaceEvent): void { const up = (k: number) => { this.noise = Math.min(1.1, this.noise + k); }; if (e.type === "go" || e.type === "finish") up(1); else if (e.type === "pass") up(e.pos <= 3 ? 0.45 : 0.12); else if (e.type === "hit" && e.dv > 7) up(0.3); else if (e.type === "safety" && e.what === "green") up(0.8); else if (e.type === "lap" && e.best && this.human.has(e.car)) up(0.3); }
  private readonly by: { i: number; d: number }[] = [];
  /** The people by the road notice whoever is near the camera. */
  private audience(cam: THREE.Vector3, dt: number): void {
    const r = this.race, C = this.world.crowd, calm = r.cfg.mode !== "race" ? 0.05 : r.pace.phase ? 0.03 : r.phase === "run" ? 0.15 : 0.3; this.noise += (calm - this.noise) * Math.min(1, dt * 0.22); C.cheer.value = this.noise; const L = this.by; L.length = 0;
    for (let i = 0; i < r.cars.length; i++) { const p = this.poses[i]!.p, d = Math.hypot(p.x - cam.x, p.z - cam.z); if (d < 240 && !r.st[i]!.out) L.push({ i, d }); } L.sort((a, b) => a.d - b.d); C.near.value.forEach((v, k) => { const q = L[k]; if (!q) { v.w = 0; return; } const o = this.poses[q.i]!.p; v.set(o.x, o.y, o.z, r.pace.phase ? 0.35 : clamp01((r.cars[q.i]!.speed - 9) / 26) * (r.cfg.mode === "race" ? 1.05 : 0.6)); });
  }
  /** What the crews have to do, for every car that stands in its box. */ readonly plans = new Map<number, { steps: Step[]; done: number; now: Step | null }>();
  private begin(i: number): void { this.plans.set(i, { steps: planStop(this.fleet.shape.spec, this.race.cars[i]!.dmg, this.race.st[i]!.pit.total), done: 0, now: null }); }
  /** Part by part: the old one turns to light and is gone, the new one glides in and gets solid. */
  private work(i: number, e: number, o: Pose): void {
    const P = this.plans.get(i); if (!P) return; P.now = P.steps.find((s) => e >= s.from && e < s.to) ?? null; P.steps.forEach((s, k) => { if (k === P.done && look(s, e).fresh) { this.fleet.renew(i, s); P.done++; } if (k < P.done && s.wheel >= 0) o.susp[s.wheel] = 0; }); if (P.now) { const q = look(P.now, e); this.fleet.fixing(i, P.now, q.there, q.away); } else this.fleet.fixing(i, null);
  }
  /** Online play delivers events from the server instead. */
  push(e: RaceEvent): void { this.race.events.push(e); }

  private parts(): void {
    this.race.cars.forEach((c, i) => {
      if (this.race.st[i]!.pit.at === SERVICE) return; const L = this.lost[i]!, d = c.dmg, vel = V.set(c.v.x, c.v.y, c.v.z), floor = c.loc.h;
      if (d.wingF && !L.wF) { L.wF = true; this.fleet.shed(i, 1, vel, floor); } if (d.wingR && !L.wR) { L.wR = true; this.fleet.shed(i, 2, vel, floor); }
      for (let w = 0; w < 4; w++) { if (d.susp[w]! >= 1 && !L.s[w]) { L.s[w] = true; this.fleet.shed(i, 10 + w, vel, floor); } else if (d.susp[w]! < 0.9 && L.s[w]) { L.s[w] = false; this.fleet.views[i]!.lost[w] = false; } }
      if (!d.wingF && !d.wingR && (L.wF || L.wR || L.s.includes(true)) && !d.susp.some((x) => x > 0)) this.mend(i);
    });
  }
  /** Straightens a car and gives it back what it lost. */
  private mend(i: number): void { this.plans.delete(i); this.lost[i] = { wF: false, wR: false, s: [false, false, false, false] }; this.fleet.repair(i); }
  /** Lamps, crews and the light on the lane. */
  private pitLane(dt: number): void {
    const r = this.race, t = r.track, P = t.pit, view = this.world.pits; if (!P || !view) return; const jobs: Job[] = [], A = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
    r.cars.forEach((c, i) => {
      const q = r.st[i]!.pit, mine = this.human.has(i) || this.watching === i; if (q.at === ROAD) { view.lamp(i, 0); return; } const u = pitU(t, c.loc.s), b = boxU(P, i), near = u > b - 90 && u < b + 25; view.lamp(i, q.at === SERVICE ? 1 : q.at === LEAVING && u < b + 25 ? 2 : 0); if (!near || !this.crews) return;
      const look = this.o.looks[i]!, work = q.at === SERVICE; if (work) { const o = this.poses[i]!; V.set(0, 0, -1).applyQuaternion(o.q); jobs.push({ car: i, look, p: new THREE.Vector3(o.p.x, c.loc.h, o.p.z), yaw: Math.atan2(-V.x, -V.z), done: q.total - q.t, total: q.total, gone: false, mine, step: this.plans.get(i)?.now ?? null }); return; }
      const s = P.s0 + b; at(t, s, P.side * (sample(t, t.hw, s) + P.box), A); jobs.push({ car: i, look, p: new THREE.Vector3(A.x, A.y, A.z), yaw: Math.atan2(-A.tx, -A.tz), done: -1, total: 0, gone: q.at === LEAVING, mine, step: null });
    });
    this.crews?.update(jobs, this.fleet.shape.spec, engine.eye, dt, this.time);
    this.players.forEach((p, k) => { const q = r.st[p.car]!.pit, on = !r.st[p.car]!.finished && (q.at === LANE_IN || (q.at === ROAD && (p.slot.order > 0 || q.want > 0))); p.guide += ((on ? 1 : 0) - p.guide) * Math.min(1, dt * 4); view.guide(k, p.guide > 0.01 ? p.car : -1, p.guide); const e = q.total - q.t; p.rig.tour.on = q.at === SERVICE && e > 0.1 && q.t > 0.4 && !save.settings.calm; p.rig.tour.side = P.side; });
  }
  private readonly rubber: Rubber;
  private wheels(dt: number): void {
    const wet = this.race.cfg.wet, S = this.fleet.shape.spec, eye = engine.eye; this.rainSpray += dt;
    this.race.cars.forEach((c, i) => {
      const dist = Math.hypot(c.p.x - eye.x, c.p.z - eye.z); if (dist > 170) return; Q.set(c.q.x, c.q.y, c.q.z, c.q.w); R.set(1, 0, 0).applyQuaternion(Q); const far = dist > 70 ? 0.4 : 1;
      for (let w = 0; w < 4; w++) {
        const key = i * 4 + w, f = w < 2, side = w & 1 ? 1 : -1; if (c.load[w]! < 60 || c.dmg.susp[w]! >= 1) { this.fx.skid(key, 0, 0, 0, 0, 0, 0, 0, 0); continue; }
        V.set(side * (f ? S.tf : S.tr), -S.cg + 0.015, f ? -S.a : S.b).applyQuaternion(Q); const x = c.p.x + V.x, y = c.p.y + V.y, z = c.p.z + V.z, sl = c.slip[w]!, su = c.surf[w]!, road = su === 0 || su === 1 || su > 3, over = clamp01((sl - 1.15) / 1.6) * clamp01((c.speed + Math.abs(c.om[w]! * S.rr - c.speed)) / 8);
        this.fx.skid(key, x, y, z, R.x, R.y, R.z, (f ? S.wf : S.wr) * 0.42, road && !wet ? over * 0.75 : su === 2 && c.speed > 4 ? 0.3 : 0);
        const hot = this.rubber.step(i, w, c, road && !wet, dt); if (hot > 0 && Math.random() < (0.25 + hot) * dt * 20 * far) this.fx.tyreSmoke(x, y, z, c.v.x, c.v.y, c.v.z, hot);
        if (!road && c.speed > 7 && Math.random() < dt * 20 * far) this.fx.dust(x, y, z, c.v.x, c.v.z, su === 3 ? DUST.gravel : DUST.grass, clamp01(c.speed / 30));
        if (wet && road && !f && c.speed > 14 && Math.random() < dt * 60 * clamp01(c.speed / 60) * far) this.fx.spray(x, y, z, c.v.x, c.v.z, clamp01(c.speed / 55));
      }
      // Floors strike the road over crests and kerbs.
      if (S.openWheel || S.id === "proto" || S.id === "zenith") { const hard = Math.max(...c.comp); if (hard > S.travel * 0.93 && c.speed > 45 && Math.random() < 0.5) { V.set(0, -S.cg + 0.03, S.b).applyQuaternion(Q); this.fx.sparks(c.p.x + V.x, c.p.y + V.y, c.p.z + V.z, c.v.x, 1, c.v.z, 2, 3); } }
      if (c.dmg.engine > 0.7 && Math.random() < dt * 14) { V.set(0, 0.35, S.id === "stock" || S.id === "gt" ? -S.a : S.b).applyQuaternion(Q); this.fx.tyreSmoke(c.p.x + V.x, c.p.y + V.y, c.p.z + V.z, c.v.x, c.v.y, c.v.z, c.dmg.engine); }
    });
  }
  /** The line on the road, for one player. Built when it is first wanted: it can be switched on in the middle of a race. */
  private updateLine(p: LocalPlayer, dt: number): void {
    const how = save.settings.line, on = how !== "off" && this.guide && !this.playing && this.arrive >= 1 && this.watching < 0 && this.players.length === 1; if (on && !this.line) this.scene.add((this.line = new Guide(this.race.track, this.race.line)).mesh);
    if (this.line) this.line.mesh.visible = on; if (on) this.line!.update(this.car(p.car), how === "full", dt);
  }
  /** From now on the hologram drives this time. */
  chase(time: number): void { const T = this.ghostT; if (!T) return; const k = time / this.o.target!; for (let i = 0; i < T.length; i++) T[i]! *= k; this.o.target = time; }
  private ghost(dt: number): void {
    const T = this.ghostT; if (!T) return; const i = this.poses.length - 1, t = this.race.track, U = this.fleet.views[i]!.U; this.ghostAt += dt; const st = this.race.st[this.me.car]!, lapT = st.lap > 0 ? this.race.time - st.lapStart : -1; const o = this.poses[i]!; U.uReveal!.value = lapT < 0 || lapT > this.o.target! + 1 ? 0 : 0.75 + 0.15 * Math.sin(this.time * 3);
    if (lapT < 0) { o.p.set(0, -900, 0); return; } const tt = mod(lapT, this.o.target!); let a = 0, b = t.n; while (b - a > 1) { const m = (a + b) >> 1; if (T[m]! <= tt) a = m; else b = m; } const s = (a + (tt - T[a]!) / Math.max(1e-6, T[b]! - T[a]!)) * t.ds; const G = this.spare ??= structuredCloneCar(this.car(0)); place(G, t, s, sample(t, this.race.line.d, s), 60); o.p.set(G.p.x, G.p.y, G.p.z); o.q.set(G.q.x, G.q.y, G.q.z, G.q.w); o.om.fill(160); for (let w = 0; w < 4; w++) o.spin[w] = (o.spin[w]! + 160 * dt) % 6.283;
  }
  /** The camera of the last picture. */ private seenBy: THREE.Camera | null = null; private spare: Vehicle | null = null; private pacecar: PaceCar | null = null;

  private draw(dt: number, sim: number): void {
    const r = this.race, n = r.cars.length, S = this.fleet.shape, lead = this.acc; this.ghost(sim); this.parts(); if (this.seenBy) this.fleet.look(this.players.length > 1 && this.watching < 0 ? null : this.seenBy.position, this.seenBy.getWorldDirection(V2));
    r.cars.forEach((c, i) => {
      const o = poseFrom(c, this.poses[i]!, sim); o.p.addScaledVector(V.set(c.v.x, c.v.y, c.v.z), lead); if (this.o.drive) { const e = this.errP[i]!, k = Math.exp(-dt * 9); e.multiplyScalar(k); o.p.add(e); this.errQ[i]!.slerp(IDENT, 1 - k); o.q.premultiply(this.errQ[i]!); }
      o.flap = r.sp[i]!.kind === "drs" && r.sp[i]!.active ? 1 : S.spec.quali && r.cfg.mode === "race" ? -1 : 0; const q = r.st[i]!.pit; o.on = 1; if (q.at === SERVICE) { const e = q.total - q.t; o.on = wheelsOn(e, q.total); o.p.y += jackUp(e, q.total); if (q.t < 1.3) o.tyre = q.want - 1; this.work(i, e, o); }
      if (this.arrive < 1 && !this.o.real) this.fleet.views[i]!.U.uReveal!.value = this.human.has(i) ? reveal(this.came - CALL) : /* The others are already there, or nearly. */ clamp((this.came + 1.2 - (i % 7) * 0.2) / 1.15, 0, 2); else if ((this.fleet.views[i]!.U.uReveal!.value as number) < 2 && !r.st[i]!.out) this.fleet.views[i]!.U.uReveal!.value = Math.min(2, (this.fleet.views[i]!.U.uReveal!.value as number) + dt * 0.7);
      // Out of the race: the simulation lets the wreck go.
      if (r.st[i]!.out && r.time - r.st[i]!.touchedT > (this.o.real ? 20 : 1.2)) this.fleet.views[i]!.U.uReveal!.value = Math.max(0, (this.fleet.views[i]!.U.uReveal!.value as number) - dt * 0.9);
      const hx = this.fleet.views[i]!.U.uReveal!.value as number, Lp = this.world.lamps; if (Lp) this.fleet.lamps(i, (a, b) => Lp.near(c.loc.s, a, b), Lp.colour, i === (this.me?.car ?? 0)); this.fleet.update(i, o, this.time); this.fx.shadow(i, M.compose(o.p, o.q, ONE), S.spec.hx, S.spec.hz, o.floor, hx > 1.4 && c.onGround > 2, S.spec.boxZ);
    });
    if (this.ghostT) this.fleet.update(n, this.poses[n]!, this.time); this.fleet.flush(); this.fleet.stepDebris(sim); this.pitLane(sim); this.pacecar?.update(r, lead, sim, this.time, this.world.mood.lights, this.fx, this.world.lamps);
    /* A race that waits for the server keeps the forces of its last moment, and no hand should hold against those. */ const went = r.tick !== this.felt; this.felt = r.tick;
    const views = this.watching >= 0 ? 1 : this.players.length || 1, W = win.w, H = win.h; this.arrival();
    for (let i = 0; i < views; i++) {
      const p = this.players[i]; const target = this.watching >= 0 || !p ? this.watching : p.car, c = this.car(Math.max(0, target)); if (i === 0) { this.fx.floor = c.loc.h; }
      let cam: THREE.PerspectiveCamera; const asp = views > 1 ? W / (H / 2) : W / H;
      if (this.film) { this.film.update(dt); cam = this.film.cam; cam.aspect = asp; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); if (p) this.aboard(p, dt, false); V2.set(0, 0, 0); }
      else if (this.watching >= 0 || !p) { this.watchCut += dt; if (this.tv.update(this.poses[Math.max(0, target)]!.p, c.loc.s, asp, dt)) engine.post.cut(); cam = this.tv.cam; V2.set(0, 0, 0); }
      else {
        const o = this.poses[p.car]!, B = this.fleet.views[p.car]!.shape, vel = V2.set(c.v.x, c.v.y, c.v.z), ride: Ride = { p: o.p, q: o.q, v: vel, ax: c.ax, ay: c.ay, speed: c.speed, bump: bumps(c, p, dt) + (c.onGround ? tarmac(c.loc.s) * clamp01(c.speed / (c.spec.id === "kart" ? 26 : 55)) : 0), rough: c.surf.some((x) => x === 1) ? 0.5 : c.surf.some((x) => x === 2 || x === 3) ? 1 : 0, ahead: ahead(this.race.track, c.loc.s, c.speed), floor: behind(this.race.track, c.loc.s, c.loc.d), road: { t: this.race.track, loc: c.loc } }; cam = p.rig.cam; cam.aspect = asp; { const g = c.gear; if (g !== p.gear) { p.gear = g; p.rig.gear(); } } p.rig.update(ride, p.cockpit?.seen ?? B.eye, B.hood, S.spec, Math.max(1e-4, dt), r.sp[p.car]!.active ? 1 : 0); const there = this.stand(p, cam); this.lean(p, cam, dt); if (!this.dark) this.aboard(p, dt, there && p.rig.mode === "cockpit" && !p.rig.back);
        if (!this.paused && !r.st[p.car]!.finished) { p.slot.feel(c, dt, p.hit, r.track, !went || this.handsOff(p)); p.hit *= Math.exp(-dt * 9); }
      }
      if (i === 0) { this.seenBy = cam; engine.view(p && this.watching < 0 && !this.film && p.rig.mode === "cockpit" ? "seat" : "road"); engine.eye.copy(cam.position); if (!this.paused) this.wheels(sim); this.fx.step(sim, this.time, cam.position, V2, save.settings.calm ? 0.12 : 0.34 * this.world.mood.lights + 0.05); if (p) this.updateLine(p, dt); }
      if (i === 0) { this.audience(cam.position, sim); this.direct.update(this, sim); } this.world.update(cam.position, this.poses[Math.max(0, target)]!.p, this.time); this.scene.environmentIntensity = this.world.day; if (this.world.deep) { const w = this.world.deep, f = this.scene.fog as THREE.FogExp2, m = this.world.mood; f.color.set(m.fog).lerp(w.colour, w.k); f.density = lerp(m.fogD, w.density, w.k); }
      if (i === 0) rush.value = p && this.watching < 0 && !this.film ? Math.max(0, c.speed) / 90 : 0;
      const st = engine.post.state, fast = p && this.watching < 0 ? clamp01((c.speed - 45) / 50) : 0; st.speed += (fast * (save.settings.calm ? 0.3 : 1) - st.speed) * Math.min(1, dt * 3);
      if (this.dark) { p?.hud.update(dt); continue; }
      if (views > 1) { const h = Math.floor(H / 2); engine.post.size(W * engine.scale, h * engine.scale); engine.post.swapHistory(p!.prevVP); engine.post.render(this.scene, cam, this.time, dt, { x: 0, y: i === 0 ? H - h : 0, w: W, h }); engine.post.swapHistory(p!.prevVP); }
      else { engine.post.size(W * engine.scale, H * engine.scale); engine.post.render(this.scene, cam, this.time, dt); }
      p?.hud.update(dt);
    }
    try { audio.frame(this, dt); } catch (e) { if (!this.deaf) { this.deaf = true; console.error("sound", e); } }
  }
  // --- Getting onto the road -------------------------------------------------------------------------
  /** Seconds into the arrival, as if it took its full time. */ private get came(): number { return this.arrive * LEN; }
  private readonly arrivals: Arrival[] = []; private away = false; private dimmed = false; private deaf = false; private heardOf = 0; /** How strong the beam is just now, for the ears. */ beam = 0;
  /** The particles come apart, a beam comes down, and in it a car takes shape. */
  private arrival(): void {
    if (!this.arrivals.length) return; const st = engine.post.state, w = engine.swarm, calm = save.settings.calm, t = this.came, s = t - CALL, done = this.arrive >= 1; if (this.away !== !done) { this.away = !done; for (const p of this.players) p.hud.show(done); }
    if (calm) { if (!done || st.fade) st.fade = 1 - clamp01(t / 0.8); } else if (w.form > 0) { w.form = 1; w.gone = clamp01(t / 1.4); if (w.gone >= 1) w.form = w.gone = 0; } this.beam = s > 0 && !done ? clamp01(s / FALL) * (1 - smooth(CLOSING, DONE, s)) : 0; /* The world holds its breath, and its light. */ if (!done || this.dimmed) { this.dimmed = !done; st.exposure = this.world.mood.exposure * (1 - (calm ? 0.1 : 0.34) * this.beam * this.world.day); }
    this.arrivals.forEach((x, i) => { const o = this.poses[this.players[i]?.car ?? 0]!; x.update(done ? 99 : s, this.time, o.p, o.q, calm, 1 + 1.3 * this.world.day); });
    if (this.dark || done) return; if (this.heardOf < 1 && s > -0.02) { this.heardOf = 1; audio.fall(FALL); } if (this.heardOf < 2 && s > FALL) { this.heardOf = 2; audio.boom(calm ? 0.25 : 0.6); for (const p of this.players) p.rig.hit(calm ? 2 : 7); } if (this.heardOf < 3 && s > DONE - 0.12) { this.heardOf = 3; audio.thud(); audio.three(0.08); }
  }
  /** While the car arrives, its driver stands on the road by its rear corner and looks: from there it is seen growing to both ends. At the end they are drawn to their place. True once they are there. */
  private stand(p: LocalPlayer, cam: THREE.PerspectiveCamera): boolean {
    if (this.arrive >= 1 || this.o.real) return true; const t = this.came, s = t - CALL, k = smooth(3.62, LEN - 0.05, t), o = this.poses[p.car]!, S = this.fleet.shape.spec, seat = p.rig.mode === "cockpit"; if (k >= 1) return true;
    const c = this.car(p.car).loc, x = besideAt(this.race.track, c.s, c.d) * /* a narrow picture has no room for its length */ clamp(cam.aspect / 1.2, 0.3, 1), sway = save.settings.calm ? 0 : 1; V.set(x, 1.74 - S.cg, S.hz + 4.7 - (Math.abs(x) - 1.1) * 0.95).applyQuaternion(o.q).add(o.p); V.x += Math.sin(t * 1.3) * 0.012 * sway; V.y += Math.sin(t * 1.9 + 1) * 0.014 * sway;
    // Up to where the light comes from, and down with it.
    V3.set(0, lerp(3.1, 0.35, smooth(0.05, FALL + 0.7, s)) - lerp(0, 0.15, smooth(1, 2.4, s)), lerp(-14, 0, smooth(-0.5, 0.5, s))).applyQuaternion(o.q).add(o.p); M.lookAt(V, V3, UP); Q.setFromRotationMatrix(M); if (s > FALL) { const j = Math.exp(-(s - FALL) * 5) * 0.012 * sway; Q.multiply(Q2.setFromEuler(E.set(Math.sin(t * 91) * j, Math.sin(t * 77) * j, 0))); }
    cam.position.lerpVectors(V, V3.copy(cam.position), k); cam.position.y += Math.sin(Math.PI * k) * (seat ? 0.9 : 0.12); cam.quaternion.slerpQuaternions(Q, Q2.copy(cam.quaternion), k); cam.fov = lerp(tall(56, cam.aspect), cam.fov, k); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); return k > 0.9;
  }

  private rested = 0; /** The car has driven off. From then on it may stand still, after a crash for example, with the phone turned any which way. */ private off = false;
  private felt = -1;
  /** Nobody's hands steer this car just now: a menu is open, or somebody else drives. A steering wheel has to be still then, whoever holds it. */
  private handsOff(p: LocalPlayer): boolean { const r = this.race; return !mode.driving || !!this.hold || !!p.auto || !!r.ai[p.car] || (r.assists[p.car]!.pit && r.st[p.car]!.pit.at !== ROAD); }
  /** Steering by turning the phone. As long as there is nothing to steer, however you hold it is straight ahead. And the picture leans against the phone like the view out of a window, so that the horizon stays where it is while you turn the wheel round it. */
  private lean(p: LocalPlayer, cam: THREE.PerspectiveCamera, dt: number): void {
    if (p.slot.device !== "touch" || save.settings.touch !== "tilt" || !tilt.live) return; const c = this.car(p.car); this.rested = this.paused ? this.rested + dt : 0; const waits = this.arrive < 1 || this.race.phase !== "run" || !!p.auto; if (!waits && c.speed > 3) this.off = true;
    if (this.paused ? this.rested > 0.8 : waits || !this.off) tilt.learn(dt); const a = tilt.lean(dt); if (!save.settings.level) return; cam.rotateZ(-a); cam.updateMatrixWorld();
  }

  private readonly spots: Loc[] = [];
  /** A recording only knows where the car was. The road says how far each spring gave way, so that the tyres don't sink into it. */
  private stands(i: number, o: Pose): void {
    const S = this.fleet.shape.spec, t = this.race.track, L = (this.spots[i] ??= newLoc(-1)); if (L.i < 0 || (o.p.x - t.px[L.i]!) ** 2 + (o.p.z - t.pz[L.i]!) ** 2 > 3600) L.i = nearestIndex(t, o.p.x, o.p.z); V3.set(0, 1, 0).applyQuaternion(o.q);
    for (let w = 0; w < 4; w++) { V.set((w & 1 ? 1 : -1) * (w < 2 ? S.tf : S.tr), 0, w < 2 ? -S.a : S.b).applyQuaternion(o.q).add(o.p); locate(t, V.x, V.z, L); const up = V3.x * L.nx + V3.y * L.ny + V3.z * L.nz; o.comp[w] = up > 0.25 ? clamp(S.cg - ((V.y - L.h) * L.ny) / up + atRest(S, w), -0.2, 0.35) : 0; }
  }
  // --- Replays -------------------------------------------------------------------------------------
  /** Plays clips through trackside cameras; `cap` gets each clip's title. */
  play(clips: Clip[], cap: (c: Clip | null) => void, done: () => void): void {
    if (!clips.length) { done(); return; } for (let i = 0; i < this.rec.n; i++) { this.fleet.repair(i); this.fleet.views[i]!.U.uReveal!.value = 2; this.fleet.setInside(i, false); } this.fx.clear(); this.pacecar?.hide(); this.playing = { clips, i: 0, t: clips[0]!.from, done, cap, speed: 1 }; this.paused = false; if (this.line) this.line.mesh.visible = false; for (const p of this.players) p.hud.show(false); cap(clips[0]!); engine.post.cut(); engine.post.state.speed = 0;
  }
  /** The race once more, as somebody with a long lens at the fence saw it. The car is sharp, the world behind it runs. */
  photograph(list: readonly { t: number; car: number; title: string }[]): { title: string; src: string }[] {
    const out: { title: string; src: string }[] = [], E = engine.renderer.domElement, c = document.createElement("canvas"), W = (c.width = 480), H = (c.height = 600), x = c.getContext("2d")!, cam = new THREE.PerspectiveCamera(20, win.w / win.h, 0.3, 6000), S = this.fleet.shape.spec, t = this.race.track, at0 = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, st = engine.post.state, was = { speed: st.speed, fade: st.fade, splash: st.splash, flash: st.flash }, lined = this.line?.mesh.visible ?? false; if (!this.rec.times.length) return out;
    Object.assign(st, { speed: 0, fade: 0, splash: 0, flash: 0 }); if (this.line) this.line.mesh.visible = false; this.pacecar?.hide(); for (let i = 0; i < this.rec.n; i++) this.fleet.setInside(i, false); this.fx.clear();
    list.forEach((m, k) => {
      for (let i = 0; i < this.rec.n; i++) { this.fleet.repair(i); this.fleet.views[i]!.U.uReveal!.value = 2; } for (const h of this.rec.hits) if (h.t <= m.t) this.fleet.dent(h.car, { ...h, other: 0, slide: 0 }, this.race.cfg.damage);
      const pose = (time: number): THREE.Vector3 => { for (let i = 0; i < this.rec.n; i++) { const o = this.poses[i]!; this.rec.pose(time, i, o, 1 / 60); this.stands(i, o); this.fleet.update(i, o, time); this.fx.shadow(i, M.compose(o.p, o.q, ONE), S.hx, S.hz, o.floor, true, S.boxZ); } if (this.ghostT) this.poses[this.rec.n]!.p.y = -900; this.fleet.flush(); return this.poses[m.car]!.p; };
      // Where they stand: ahead of the car, just inside the barrier, low. The first picture is taken from further away, to get the field in.
      pose(m.t); const s0 = this.rec.pose(m.t, m.car, this.poses[m.car]!, 0)[1], wide = k === 0, D = wide ? 34 : 15 + (k % 2) * 6, j = Math.floor((((s0 + D) % t.length) + t.length) % t.length / t.ds) % t.n, here = this.poses[m.car]!.p, d0 = (here.z - t.pz[Math.floor(s0 / t.ds) % t.n]!) * t.tx[Math.floor(s0 / t.ds) % t.n]! - (here.x - t.px[Math.floor(s0 / t.ds) % t.n]!) * t.tz[Math.floor(s0 / t.ds) % t.n]!, side = (t.k[j]! !== 0 && Math.abs(t.k[j]!) > 0.004 ? Math.sign(t.k[j]!) : d0 > 0 ? -1 : 1) || 1, room = Math.min((side > 0 ? t.wallR : t.wallL)[j]! - 0.7, t.hw[j]! + 5); at(t, s0 + D, side * room, at0); const eye = new THREE.Vector3(at0.x, at0.y + (wide ? 3.2 : 0.75 + (k % 2) * 0.5), at0.z);
      for (const back of [2, 1, 0]) { const p = pose(m.t - back / 60), far = eye.distanceTo(p), high = (S.hz * 2 * (wide ? 2.5 : 1.28)) / (W / H); cam.position.copy(eye); cam.fov = (2 * Math.atan(high / 2 / far) * 180) / Math.PI; cam.updateProjectionMatrix(); cam.lookAt(p.x, p.y + high * (wide ? 0.17 : 0.09), p.z); cam.updateMatrixWorld(); if (back === 2) engine.post.cut(); this.world.crowd.cheer.value = 0.8; this.world.crowd.near.value[0]!.set(p.x, p.y, p.z, 1); this.world.update(eye, p, m.t); this.scene.environmentIntensity = this.world.day; engine.post.size(win.w * engine.scale, win.h * engine.scale); engine.post.render(this.scene, cam, m.t, 1 / 60); }
      const h = E.height, w = Math.min(E.width, (h * W) / H), hh = (w * H) / W; x.drawImage(E, (E.width - w) / 2, (h - hh) / 2, w, hh, 0, 0, W, H); let src = c.toDataURL("image/webp", 0.72); if (!src.startsWith("data:image/webp")) src = c.toDataURL("image/jpeg", 0.74); out.push({ title: m.title, src });
    });
    Object.assign(st, was); if (this.line) this.line.mesh.visible = lined; engine.post.cut(); return out;
  }
  /** Moments worth a picture: the start, your best pass or hit, the flag. */
  moments(me: number, names: string[]): { t: number; car: number; title: string }[] { const all = this.rec.highlights(me, names, 9).filter((c) => c.car === me), start = all.find((c) => c.title === "Lights out"), end = [...all].reverse().find((c) => c.title.startsWith("Across")), best = all.filter((c) => c !== start && c !== end).sort((a, b) => b.score - a.score); return [...(start ? [start] : []), ...best.slice(0, start && end ? 1 : 2), ...(end ? [end] : [])].map((c) => ({ t: c === start ? c.from + 5.2 : c === end ? c.to - 3.1 : (c.from + c.to) / 2, car: me, title: c.title })); }
  skipClip(): void { const p = this.playing; if (p) p.t = p.clips[p.i]!.to + 1; }
  stopReplay(): void { const p = this.playing; if (!p) return; this.playing = null; p.cap(null); p.done(); }
  get replaying(): boolean { return !!this.playing; }
  private rcam = new Rig(1);
  private replayFrame(dt: number): void {
    this.fleet.look(null, V2); this.seenBy = null;
    const p = this.playing!; let c = p.clips[p.i]!; const mid = (c.from + c.to) / 2, slow = c.score > 6 && Math.abs(p.t - mid) < 0.55 ? 0.35 : 1, prev = p.t; p.speed += (slow - p.speed) * Math.min(1, dt * 7); const d = dt * p.speed; p.t += d; let cut = false;
    if (p.t > c.to) { cut = true; p.i++; if (p.i >= p.clips.length) { this.stopReplay(); return; } c = p.clips[p.i]!; p.t = c.from; p.cap(c); engine.post.cut(); this.fx.clear(); this.rcam.snap(); }
    for (const h of this.rec.hits) if (h.t > prev && h.t <= p.t) { this.fleet.dent(h.car, { ...h, other: 0, slide: 0 }, this.race.cfg.damage); /* What happened between two clips leaves its dents, and nobody hears it. */ if (cut) continue; const o = this.poses[h.car]!; V.set(h.x, h.y, h.z).applyQuaternion(o.q).add(o.p); this.fx.sparks(V.x, V.y, V.z, 20, 1, 0, 12, 7); this.fx.shards(V.x, V.y, V.z, 10, 1, 0, 10); audio.impact(h.dv, 0, true, V, false); }
    let focus: [number, number] = [0, 0]; const S = this.fleet.shape.spec; for (let i = 0; i < this.rec.n; i++) { const o = this.poses[i]!, r = this.rec.pose(p.t, i, o, d); if (i === c.car) focus = r; this.stands(i, o); this.fleet.update(i, o, p.t); this.fx.shadow(i, M.compose(o.p, o.q, ONE), S.hx, S.hz, o.floor, true, S.boxZ); }
    if (this.ghostT) { const g = this.poses[this.rec.n]!; g.p.y = -900; this.fleet.update(this.rec.n, g, p.t); }
    this.fleet.flush(); const o = this.poses[c.car]!; let cam: THREE.PerspectiveCamera; const asp = win.w / win.h;
    if (p.i % 3 === 1) { this.rcam.mode = "chase"; this.rcam.front = true; this.rcam.cam.aspect = asp; V2.set(0, 0, -1).applyQuaternion(o.q).multiplyScalar(focus[0]); this.rcam.update({ p: o.p, q: o.q, v: V2, ax: 0, ay: 0, speed: focus[0], rough: 0 }, this.fleet.shape.eye, this.fleet.shape.hood, S, dt); cam = this.rcam.cam; } else { if (this.tv.update(o.p, focus[1], asp, dt)) engine.post.cut(); cam = this.tv.cam; }
    engine.eye.copy(cam.position); this.fx.step(d, p.t, cam.position, V2.set(0, 0, 0), 0.05); this.world.crowd.near.value[0]!.set(o.p.x, o.p.y, o.p.z, 1); this.world.update(cam.position, o.p, p.t); this.scene.environmentIntensity = this.world.day; engine.post.size(win.w * engine.scale, win.h * engine.scale); engine.post.render(this.scene, cam, p.t, dt); audio.replay(focus[0], o.p, dt);
  }
  dispose(): void { if (this.disposed) return; this.disposed = true; engine.renderer.shadowMap.autoUpdate = true; for (const x of this.also) x.dispose(); waitForTurn(false); for (const p of this.players) { p.hud.dispose(); p.cockpit?.dispose(); p.rear?.dispose(); } audio.leave(); this.world.dispose(); this.fx.dispose(); for (const x of this.arrivals) x.dispose(); this.crews?.dispose(); this.pacecar?.dispose(); this.env.dispose(); this.fleet.dispose(); this.line?.dispose(); engine.post.cut(); Object.assign(engine.post.state, { speed: 0, glitch: 0 }); }
}
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1), IDENT = new THREE.Quaternion();
const SPARE = { steer: 0, throttle: 0, brake: 0, hand: 0, boost: false, up: false, down: false, pit: 0 };
const structuredCloneCar = (c: Vehicle): Vehicle => ({ ...structuredClone({ ...c, spec: null }), spec: c.spec }) as unknown as Vehicle;
/** Builds a session and gets everything ready for it. The curtain can open when this is done. */
export async function openSession(o: SessionOptions, /** Puts out whatever else will stand on the road, so that it is made ready with the rest. */ furnish?: (s: Session) => void): Promise<Session> { const s = new Session(o); furnish?.(s); await s.prime(); return s; }
