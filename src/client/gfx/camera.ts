/** Cameras. They lag, lean and shake the way a person strapped to the car would. */
import * as THREE from "three";
import { clamp, clamp01, lerp } from "../../sim/math.ts";
import type { CarSpec } from "../../sim/cars.ts";
import { pitU } from "../../sim/pit.ts";
import { at, locate, newLoc, type Loc, type Track } from "../../sim/track.ts";
import type { Camera } from "../store.ts";

const V = new THREE.Vector3(), W = new THREE.Vector3(), F = new THREE.Vector3(), U = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), TURN = new THREE.Euler(0, 0, 0, "YXZ");
/** An upright phone sees little to the sides, so it gets a taller picture. */
export const tall = (fov: number, aspect: number): number => { const k = Math.min(1.5, Math.max(1, 0.9 / aspect)); return k === 1 ? fov : (Math.atan(Math.tan((fov * Math.PI) / 360) * k) * 360) / Math.PI; };
export interface Ride { p: THREE.Vector3; q: THREE.Quaternion; v: THREE.Vector3; ax: number; ay: number; speed: number; rough: number; /** How far the road has just thrown the car up, m. */ bump?: number; /** How much steeper than under the car the road ahead is: above 0 it rises in front of you. */ ahead?: number; /** How high the road is that many metres behind the car. */ floor?: (back: number) => number; /** The road the car is on, for looking around it. */ road?: { t: Track; loc: Loc } }
/** The slope of the next few seconds of road, less the slope the car stands on. */
export function ahead(t: Track, s: number, v: number): number { const j = Math.floor((((s % t.length) + t.length) % t.length) / t.ds), a = Math.round(20 / t.ds), b = Math.round((80 + v * 1.7) / t.ds), i0 = (j + a) % t.n, i1 = (j + b) % t.n; return (t.py[i1]! - t.py[i0]!) / ((b - a) * t.ds) - t.grade[j % t.n]!; }
const P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
/** The road behind a car at s, d. */
export const behind = (t: Track, s: number, d: number) => (back: number): number => { at(t, (((s - back) % t.length) + t.length) % t.length, d, P); return P.y; };

const SPOT = newLoc();
/** How high the ground is at a place near the car, and how much of the way there is free before a barrier comes, 0..1. */
function near(r: Ride, x: number, z: number): { y: number; free: number } {
  if (!r.road) return { y: 0, free: 1 }; const { t, loc } = r.road, L = SPOT; L.i = Math.max(0, loc.i); locate(t, x, z, L); const w = (L.d > 0 ? t.wallR : t.wallL)[L.i]! - 0.7, d = L.d > 0 ? loc.d : -loc.d, out = Math.abs(L.d);
  /* In the pit lane the barrier is behind the car already. */ return { y: L.h, free: out > w && d < w - 0.6 ? Math.max(0.3, (w - d) / Math.max(0.1, out - d)) : 1 };
}

/** Tarmac is never flat. How far it throws you up at a place on the lap, m: long waves, short ones, and some stretches worse than others. It depends on the place and not on the time, so the faster you go, the faster it comes. */
export function tarmac(s: number): number { const w = (l: number, a: number): number => Math.sin((s * Math.PI * 2) / l + a); return (0.0042 * w(31, 0) + 0.0034 * w(17.3, 1) + 0.0028 * w(9.1, 2) + 0.002 * w(5.3, 0.5)) * (0.75 + 0.55 * w(113, 0) * w(47, 1)); }

/** So far a driver can look over the shoulder, rad. */
const NECK = 1.9;
export class Rig {
  readonly cam: THREE.PerspectiveCamera; mode: Camera = "chase"; /** The driver looks back: what follows the car, and none of the car in the way. */ back = false; /** Films the car from ahead, for replays. */ front = false; /** Where the driver looks with the other stick: right and down are positive, up to 1. */ readonly look = { x: 0, y: 0 }; private lx = 0; private ly = 0; private turned = 0; private room = 1; /** A walk round the car while the crew works. side: 1 the garages are on the right. */ tour = { on: false, side: 1 }; private orbit = 0; private walked = 0; baseFov = 66; shake = 0.7; /** What the rig in your room adds to the views from inside, 0..1 each: it leans, the belts hold you, the seat shakes. */ readonly feel = { lean: 0, belts: 0, shaker: 0 }; private heave = 0; private jolt = 0; private tug = 0; private shift = 0;
  private dir = new THREE.Vector3(0, 0, -1); private y = 0; private want = 0; private rise = 0; private kick = 0; private g = new THREE.Vector2(); private fov = 66; private lean = 0; private fresh = true; private t = 0; private boost = 0; /** What rises ahead gets a longer lens: a wide one makes a molehill out of every mountain. */ private climb = 0;
  constructor(aspect: number) { this.cam = new THREE.PerspectiveCamera(66, aspect, 0.08, 40000); }
  snap(): void { this.fresh = true; }
  /** The gearbox gives you a push in the back. */
  gear(): void { this.shift = 1; }
  hit(dv: number): void { this.kick = Math.min(1.6, this.kick + dv * 0.07); }
  /** The same as `yaw()`, for whoever wants to know afterwards. */ aside = 0;
  /** How far the view is turned to the right, rad. The stick points where the driver wants to look: to the side is to the side, and down is behind. */
  private yaw(dt: number): number {
    const e = 1 - Math.exp(-dt * 9); this.lx += (this.look.x - this.lx) * e; this.ly += (this.look.y - this.ly) * e; const m = Math.hypot(this.lx, this.ly), k = clamp01((m - 0.02) / 0.9); if (!k) { this.turned = this.lx = this.ly = 0; return 0; }
    /* Straight behind is left and right at once. Without this the view would jump from one side to the other there. */ let a = Math.atan2(this.lx, -this.ly); if (k < 1 && this.turned) a += Math.PI * 2 * Math.round((this.turned - a) / (Math.PI * 2)); this.turned = a; return a * k * k * (3 - 2 * k);
  }
  update(r: Ride, eye: THREE.Vector3, hood: THREE.Vector3, S: CarSpec, dt: number, boost = 0, close = 1): void {
    const c = this.cam, sp = clamp01(r.speed / (S.id === "kart" ? 42 : 90)); this.t += dt; this.kick *= Math.exp(-dt * 5); this.boost += (boost - this.boost) * Math.min(1, dt * 4);
    F.set(0, 0, -1).applyQuaternion(r.q); U.set(0, 1, 0).applyQuaternion(r.q);
    this.g.x += (r.ay - this.g.x) * Math.min(1, dt * 5); this.g.y += (r.ax - this.g.y) * Math.min(1, dt * 5);
    const n = (k: number) => Math.sin(this.t * k) * 0.6 + Math.sin(this.t * k * 1.73 + 1.3) * 0.4;
    const amp = this.shake * (0.0013 * sp * sp + r.rough * 0.006 * sp + this.kick * 0.07); /* The road itself, as the springs feel it. No sine wave does what tarmac does. */ this.jolt += ((r.bump ?? 0) * this.shake * (0.4 + 0.6 * sp) - this.jolt) * (1 - Math.exp(-dt * 60));
    if (this.back) {
      // From above the tail, so that a wing is no more than the lower edge of the picture.
      this.turned = this.lx = this.ly = 0; V.set(0, (S.id === "kart" ? 1.25 : S.openWheel ? 1.5 : 1.62) - S.cg + n(47) * amp, S.boxZ + S.hz - 0.3).applyQuaternion(r.q).add(r.p); c.position.copy(V); Q.setFromEuler(TURN.set(-0.1 + n(59) * amp * 0.4, Math.PI, n(43) * amp * 0.5)); c.quaternion.copy(r.q).multiply(Q); c.fov = tall(60, c.aspect); c.updateProjectionMatrix(); c.updateMatrixWorld(); this.fresh = true; return;
    }
    const yaw = (this.aside = this.yaw(dt)), climb = clamp(r.ahead ?? 0, -0.06, 0.2); this.climb = this.fresh ? climb : this.climb + (climb - this.climb) * Math.min(1, dt * 2.2);
    if (this.mode === "chase" || this.mode === "close") {
      const close2 = this.mode === "close", dist = (close2 ? 4.6 : 6.2) * close + (S.hz - 2.3) * 1.2, h = (close2 ? 1.25 : 1.4) * (0.6 + 0.4 * close);
      // Follow where the car is going, not where it points: slides become visible.
      W.copy(r.v); if (r.speed > 4) W.normalize().lerp(F, 0.45); else W.copy(F); if (this.front) W.negate(); W.y *= 0.8; W.normalize();
      if (this.fresh) this.dir.copy(W); else this.dir.lerp(W, 1 - Math.exp(-dt * (8 + sp * 7))).normalize();
      const pull = dist * (1 + clamp(this.g.y, -14, 14) * 0.0035 + sp * 0.05);
      V.copy(r.p).addScaledVector(this.dir, -pull); const want = V.y + h + Math.max(0, -this.dir.y) * 0.25 * pull; if (this.fresh) { this.y = this.want = want; this.rise = 0; }
      // A little late: over a crest the car drops away, in a dip it comes up at you. But only while the slope changes. On a long climb it keeps up, or it would sink further towards the road the faster you go.
      this.rise += ((want - this.want) / dt - this.rise) * (1 - Math.exp(-dt * 6)); this.want = want; this.y += this.rise * dt; this.y += (want - this.y) * (1 - Math.exp(-dt * 12)); const late = want - this.y, most = late > 0 ? 0.3 : 0.5; V.y = want - most * Math.tanh(late / most);
      // In a hollow the road behind is higher than the car.
      if (r.floor) V.y = Math.max(V.y, r.floor(Math.hypot(V.x - r.p.x, V.z - r.p.z)) + h * 0.92);
      V.x += n(41) * amp * 3; V.y += n(53) * amp * 3 - this.jolt * 1.5; c.position.copy(V); this.lean += (clamp(this.g.x * -0.0009, -0.018, 0.018) - this.lean) * Math.min(1, dt * 4);
      const far = 7 + sp * 9; W.copy(r.p).addScaledVector(this.dir, far); /* up the hill */ W.y += Math.max(0, this.dir.y) * (close2 ? 0.08 : 0.2) * far + (close2 ? 0.75 : 0.85) + Math.max(0, this.climb) * (3 + sp * 5); this.orbit = clamp01(this.orbit + (this.tour.on ? dt / 0.8 : -dt / 0.5)); if (this.tour.on) this.walked += dt; else if (!this.orbit) this.walked = 0;
      if (this.orbit > 0) { const k = this.orbit * this.orbit * (3 - 2 * this.orbit), a = Math.min(2.2, 0.55 + this.walked * 0.24), sa = -this.tour.side * Math.sin(a), ca = Math.cos(a), R = 4.7 + (S.hz - 2.3) * 0.8, fx = F.x, fz = F.z; V.set(r.p.x + (-fx * ca - fz * sa) * R, r.p.y + 1.15 - 0.1 * Math.min(3, this.walked), r.p.z + (-fz * ca + fx * sa) * R); c.position.lerp(V, k); V.copy(r.p); V.y += 0.05; W.lerp(V, k); }
      if (yaw) {
        // Round the car, as high above the road as before, and on this side of the barriers.
        const s = Math.sin(yaw), q = Math.cos(yaw), over = c.position.y - near(r, c.position.x, c.position.z).y, x = c.position.x - r.p.x, z = c.position.z - r.p.z, tx = W.x - r.p.x, tz = W.z - r.p.z, nx = x * q - z * s, nz = x * s + z * q; const free = near(r, r.p.x + nx, r.p.z + nz).free; this.room = Math.min(free, this.room + dt * 0.8); const k = this.room, y = near(r, r.p.x + nx * k, r.p.z + nz * k).y;
        /* Where there is little room, from higher up. */ const tight = 1 - k;
        if (r.road) c.position.set(r.p.x + nx * k, y + over + tight * 1.5, r.p.z + nz * k); else c.position.set(r.p.x + nx, c.position.y, r.p.z + nz); W.set(r.p.x + tx * q - tz * s, W.y + this.dir.y * far * (q - 1), r.p.z + tx * s + tz * q).lerp(r.p, tight);
      } else this.room = 1;
      M.lookAt(c.position, W, UP); c.quaternion.setFromRotationMatrix(M).multiply(Q.setFromAxisAngle(V.set(0, 0, 1), this.lean + n(37) * amp)).multiply(Q.setFromAxisAngle(V.set(1, 0, 0), this.jolt * 0.55));
    } else {
      const cock = this.mode === "cockpit", x = cock ? eye.x : hood.x, y = cock ? eye.y : hood.y, z = cock ? eye.z : hood.z;
      // The head is on a neck: braking throws it forward, corners pull it out.
      // What the rig adds: it leans with the car and lifts over crests, the belts stop you early and hum under load, the seat passes on every kerb and every gear.
      // In a kart nothing but the edge of the seat holds you, so the body goes out much further, and the head tips into the bend to make up for it.
      const f = this.feel, k = Math.min(1, this.shake / 0.7), free = S.id === "kart" ? k : 0, L = f.lean * k, slow = clamp01((-this.g.y - 5) / 14) * f.belts * k; this.tug += (slow - this.tug) * Math.min(1, dt * 12); this.heave += (clamp(r.v.y * 0.011, -0.035, 0.035) - this.heave) * Math.min(1, dt * 5); this.shift *= Math.exp(-dt * 17);
      const buzz = f.shaker * k * (r.rough * 0.0042 * sp * n(97) + this.shift * 0.0045 * Math.sin(this.t * 120)) + this.tug * 0.0008 * n(131);
      V.set(x + clamp(this.g.x * -0.0014, -0.03, 0.03) * (1 + free * 1.1), y - S.cg + clamp(-Math.abs(this.g.y) * 0.0006, -0.02, 0) + n(47) * amp + buzz - this.heave * L * 0.5 - this.jolt * 0.55, z + clamp(this.g.y * 0.0018, lerp(-0.045, -0.018, this.tug), 0.03)).applyQuaternion(r.q).add(r.p); c.position.copy(V);
      Q.setFromEuler(new THREE.Euler((cock ? -0.085 : -0.03) + clamp(this.g.y * 0.0012, -0.03, 0.02) + clamp(this.g.y * 0.0016, -0.032, 0.02) * L - this.heave * L * 0.35 - this.tug * 0.009 + n(59) * amp * 0.5 + buzz * 0.8 + this.jolt * 0.8, clamp(-this.g.x * 0.0035, -0.07, 0.07) - /* A neck turns only so far. */ clamp(yaw, -NECK, NECK), clamp(this.g.x * 0.0012, -0.025, 0.025) * (1 - free * 2.4) + clamp(this.g.x * 0.0021, -0.046, 0.046) * L + n(43) * amp * 0.6, "YXZ")); c.quaternion.copy(r.q).multiply(Q);
    }
    const inside = this.mode === "cockpit" || this.mode === "hood", seat = this.mode === "cockpit", target = this.baseFov + (seat ? -4 : inside ? -2 : -12) + sp ** 1.6 * (seat ? 9 : inside ? 13 : 19) - Math.max(0, this.climb) * (inside ? 34 : 46) + this.boost * (seat ? 3 : 5) - (inside ? this.tug * 2.6 : 0); this.fov = this.fresh ? target : lerp(this.fov, target, Math.min(1, dt * 3)); c.fov = tall(this.fov, c.aspect); c.updateProjectionMatrix(); c.updateMatrixWorld(); this.fresh = false;
  }
}

/** Trackside cameras for replays: long lenses that pan, zoom and lose focus for a moment as cars go by. */
export class Tv {
  readonly cam = new THREE.PerspectiveCamera(30, 1, 0.5, 40000); private spots: { s: number; p: THREE.Vector3 }[] = []; private cur = -1; private aim = new THREE.Vector3(); private fov = 30; private len: number;
  constructor(t: Track) {
    this.len = t.length; const n = Math.max(6, Math.round(t.length / 210)), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
    for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n) * t.length, j = Math.floor(s / t.ds) % t.n, k = t.k[j]!, side = t.bowl[j] ? -t.bowl[j]! : Math.abs(k) > 0.002 ? (k > 0 ? 1 : -1) : i % 2 ? 1 : -1, w = (side > 0 ? t.wallR : t.wallL)[j]!; // Along the pits the cameras stand on the pit wall, and nobody films from the middle of the pit lane.
      const L = t.pit, u = L ? pitU(t, s) : -1, wall = L && u > L.w0 && u < L.w1 && side === L.side, turn = L && !wall && u > -40 && u < L.len + 40 && side === L.side ? -1 : 1, d = wall ? L.wall + t.hw[j]! : Math.min((turn < 0 ? (side > 0 ? t.wallL : t.wallR)[j]! : w) - 0.8, t.hw[j]! + 11);
      at(t, s, side * turn * d, P); this.spots.push({ s, p: new THREE.Vector3(P.x, P.y + (wall ? 3 : i % 3 === 0 ? 5.5 : i % 3 === 1 ? 1.1 : 2.6), P.z) }); }
  }
  /** Returns true when it cut to another camera. */
  update(p: THREE.Vector3, s: number, aspect: number, dt: number): boolean {
    let b = this.cur, bd = Infinity; this.spots.forEach((q, i) => { let d = Math.abs(q.s - s - 18); d = Math.min(d, this.len - d); if (d < bd) { bd = d; b = i; } });
    const cut = b !== this.cur; this.cur = b; const c = this.cam; c.position.copy(this.spots[b]!.p); if (cut) this.aim.copy(p); else this.aim.lerp(p, 1 - Math.exp(-dt * 11));
    const d = c.position.distanceTo(p), want = clamp((2 * Math.atan(4.6 / d) * 180) / Math.PI, 7, 62); this.fov = cut ? want : lerp(this.fov, want, 1 - Math.exp(-dt * 3)); c.aspect = aspect; c.fov = tall(this.fov, aspect); c.lookAt(this.aim.x, this.aim.y + 0.3, this.aim.z); c.updateProjectionMatrix(); c.updateMatrixWorld(); return cut;
  }
}
