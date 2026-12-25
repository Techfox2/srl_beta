/**
 * A circuit as you see it. Close to the road everything is physical; further out the simulation runs
 * out of world, and the land turns into lines of light. Built from the same surface the cars drive on.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp, lerp, loopDiff, mod, rng, smooth } from "../../sim/math.ts";
import type { Line } from "../../sim/line.ts";
import type { SpecialZones } from "../../sim/special.ts";
import { boxOf, pitU } from "../../sim/pit.ts";
import { brakingMarks } from "../../sim/brakes.ts";
import { at, locate, newLoc, rollingStart, soilAt, type Track } from "../../sim/track.ts";
import { buildBeyond, type Beyond } from "./beyond.ts";
import { buildBridges, buildTunnels, LAMP, SLAB, under } from "./bridge.ts";
import { buildRealm, SCAPES, type Terrain } from "./realm.ts";
import { buildSpans } from "./spans.ts";
import { boats } from "./boats.ts";
import { buildGround, type Ground } from "./ground.ts";
import { onBridge } from "./near.ts";
import { buildMarks } from "./marks.ts";
import { clearance, inStand, realWoods, standSpots, woods, type Tree } from "./place.ts";
import { coverAt, FLATS, HALL, HOTEL, lookOf, OFFICE, placeOf, STAND, type Building, type Place } from "./real.ts";
import { lean } from "../path.ts";
import { paintedSky } from "./lean.ts";
import { scatter } from "./spare.ts";
import { grain, NOISE, std } from "./shade.ts";
import { PATCH, TILE_GLSL, TILES } from "./tiles.ts";
import { buildStands, type Front } from "./stands.ts";
import { buildTown } from "./town.ts";
import { hasTrees, plant, species, type Grove, type Planted } from "./trees.ts";
import { Crowd, PLAIN_CLOTHES, rowsOfPeople } from "./crowd.ts";
import { buildAir, type Air } from "./air.ts";
import { buildDistance, madeLook } from "./distance.ts";
import { buildAfar, dressFronts, hologram, type Afar } from "./afar.ts";
import { buildBanks, type Dressing } from "./banks.ts";
import { buildFields } from "./fields.ts";
import { Heap, propMaterial, shapes } from "./props.ts";
import { bedSheets, Hangings } from "./signage.ts";
import { buildTrackside, type Trackside } from "./trackside.ts";
import { buildTurf } from "./turf.ts";
import { occupiedBy, plan, type Venue } from "./venue.ts";
import { MOODS, skyMaterial, type Mood } from "./env.ts";
import { buildKartPark, inYard } from "./kartpark.ts";
import { buildLamps, lampGLSL, type LampKind, type Lamps } from "./lamps.ts";
import { buildPits, byBox, pitPaint, pitPoint, type PitView, type Team } from "./pits.ts";
import { BRANDS, PAL, SPLASH } from "./looks.ts";

export interface World {
  group: THREE.Group; mood: Mood; sun: THREE.DirectionalLight;
  /** Moves the shadow box and sky with the camera. */ update(cam: THREE.Vector3, focus: THREE.Vector3, time: number): void;
  /** Start lights: 0-5 red, -1 green, -2 off. */ lights(n: number): void;
  /** How much of the daylight reaches the camera: less in a tunnel. */ day: number; /** How much darker a place gets when the sun is taken away from it, 0..1. */ dark: number;
  /** The camera is under water: how much, and what that does to the view. */ deep: Beyond["deep"];
  zones(kind: string): void;
  /** Puts water on a stretch of a kart track, in metres round the lap. */ puddle(from: number, to: number): void;
  /** Null where there is no pit lane. */ pits: PitView | null; /** Light that passes overhead, null by day at a race track. */ lamps: Lamps | null; /** The people who watch, and how loud they are. */ crowd: Crowd; /** What a mirror can leave out without anybody missing it. */ small: THREE.Object3D[]; /** Where everything went. */ venue: Venue | null; /** Marshals and big screens; null at a kart track. */ side: Trackside | null; /** What flies over it. */ air: Air | null; /** Puts up a huge car made of light, out of these meshes; only in the league. */ statue(parts: readonly THREE.BufferGeometry[]): void; /** Its colours. */ tint(a: string, b: string): void;
  dispose(): void;
}
/** A road with nobody on it: no stands, no lamps, no boards. `shape` forms the land from its height, the metres along and to the right of the road, and the height of the road there. */
export interface Lonely { shape(x: number, z: number, y: number, s: number, d: number, road: number): number; /** Where no tree stands. */ bare(x: number, z: number): boolean }
export interface WorldOptions { /** Paint the sky once with this, instead of working it out for every picture. */ paint?: THREE.WebGLRenderer | undefined; lonely?: Lonely | undefined; mood?: Mood; detail: number; line?: Line; zones?: SpecialZones; shadows: number; /** Who stops in which box, in the order of the cars. */ teams?: Team[]; /** Hangs on the hut of a kart track. */ banner?: string; /** Somebody's own bed sheet in the crowd. */ sheet?: string; /** Racing in reality: the ground goes on to the horizon, and the gantry carries the circuit's own name. Circuits from the map are always like that. */ real?: boolean }

/** In the league one board in sixteen is its own; out in the world a tyre maker has that place. */
function boardTexture(accent: string, real: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas"), small = lean ? 0.5 : 1; c.width = 4096 * small; c.height = 512 * small; const x = c.getContext("2d")!; x.scale(small, small);
  const bg = [PAL.ink, "#e7e3da", PAL.ink, "#14303a", "#e7e3da", accent, PAL.ink, "#4a1040", PAL.yellow, PAL.ink, "#e7e3da", "#241b4e", PAL.ink, "#0f3f38", PAL.ink, "#e7e3da"];
  for (let i = 0; i < 16; i++) {
    const X = (i % 8) * 512, Y = (i >> 3) * 256, own = BRANDS[i] === "SRL", name = own && real ? "Tarn Tyres" : BRANDS[i]!, b = bg[i]!, light = ["#e7e3da", PAL.yellow, PAL.cyan, PAL.pink, PAL.teal, PAL.peri].includes(b);
    x.fillStyle = b; x.fillRect(X, Y, 512, 256); x.fillStyle = light ? "#0b0c12" : "#f3f0ea"; x.textAlign = "center"; x.textBaseline = "middle";
    /* Letters grow evenly with their size, so one look at them is enough. */ const at = (s: number): void => { x.font = `italic ${i % 2 ? 700 : 900} ${s}px "Archivo Variable", sans-serif`; }; at(150); const wide = x.measureText(name).width; if (wide > 430) at(Math.floor((150 * 430) / wide));
    x.fillText(name, X + 256, Y + 134);
    if (own && !real) SPLASH.slice(0, 3).forEach((q, k) => { x.fillStyle = q; x.fillRect(X + 20, Y + 200 + k * 14, 472, 8); });
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function crowdTexture(real: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 256; const x = c.getContext("2d")!, r = rng(77);
  const skin = ["#e9bf9f", "#c98f6b", "#8f5a3a", "#5d3a26", "#f0d0b4"], cloth = real ? ["#e7e3da", "#d8d4c8", "#30333d", "#1b1d25", "#8c1410", "#b8201c", "#10285a", "#1f4fa8", "#c8541a", "#454955", "#8a8f98", "#c9b487", "#2a4a34", "#e0b414", "#6f7f92", "#a8a49a"] : [...SPLASH, "#e7e3da", "#30333d", "#1b1d25", "#8c1410", "#10285a", "#c8541a", "#454955"];
  for (let row = 0; row < 4; row++) for (let i = 0; i < 58; i++) {
    if (r() < 0.1) continue;
    const px = i * 17.6 + r() * 5 + (row % 2) * 8, base = row * 64 + 62 + r() * 3, h = 30 + r() * 12;
    x.fillStyle = cloth[Math.floor(r() * cloth.length)]!; x.beginPath(); x.roundRect(px, base - h, 14, h, [6, 6, 0, 0]); x.fill();
    if (r() < 0.22) { x.fillRect(px - 2, base - h - 18, 4, 22); x.fillRect(px + 12, base - h - 18, 4, 22); }
    x.fillStyle = skin[Math.floor(r() * 5)]!; x.beginPath(); x.arc(px + 7, base - h - 6, 5.4, 0, 7); x.fill();
    x.fillStyle = ["#1a1310", "#3a2413", "#c79a4e", cloth[Math.floor(r() * 6)]!][Math.floor(r() * 4)]!; x.beginPath(); x.arc(px + 7, base - h - 8, 5.5, Math.PI, 0); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** `birch`: birches in place of the palm. */
function treeTexture(birch = false): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 2048; c.height = 512; const x = c.getContext("2d")!, r = rng(12);
  for (let k = 0; k < 4; k++) {
    const X = k * 512 + 256; x.strokeStyle = "#1d1712"; x.lineCap = "round";
    if (k === 1) {
      // A conifer.
      x.lineWidth = 12; x.beginPath(); x.moveTo(X, 510); x.lineTo(X, 40); x.stroke();
      for (let i = 0; i < 1500; i++) { const t = r(), w = 14 + t * 150, a = (r() * 2 - 1) * w, y = 26 + t * 450; const l = 30 + r() * 36, g = Math.floor(28 + r() * 40 + (1 - Math.abs(a) / w) * 8); x.strokeStyle = `rgba(${g * 0.55},${g},${g * 0.62},.95)`; x.lineWidth = 2 + r() * 3; x.beginPath(); x.moveTo(X + a * 0.6, y); x.lineTo(X + a, y + l * 0.55); x.stroke(); }
    } else if (k === 3 && birch) {
      // A birch: white bark with dark scars, thin arms, leaves you can see the sky through.
      x.lineCap = "round"; const arm = (x0: number, y0: number, a: number, l: number, w: number): void => { const x1 = x0 + Math.cos(a) * l, y1 = y0 + Math.sin(a) * l; x.strokeStyle = w > 5 ? "#b9b4a8" : "#4a3d33"; x.lineWidth = w; x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - l * 0.12, x1, y1); x.stroke(); if (l > 34) for (let q = 0; q < 2; q++) arm(x1, y1, a + (r() - 0.5) * 1.5, l * (0.55 + r() * 0.2), w * 0.6); };
      for (let i = 0; i < 9; i++) arm(X + 2, 350 - i * 30, -Math.PI / 2 + (i % 2 ? 1 : -1) * (0.5 + r() * 0.45), 104 - i * 6, 7 - i * 0.5);
      const bark = x.createLinearGradient(X - 12, 0, X + 12, 0); bark.addColorStop(0, "#8f8b82"); bark.addColorStop(0.35, "#dedad0"); bark.addColorStop(1, "#6f6a62"); x.fillStyle = bark; x.beginPath(); x.moveTo(X - 13, 512); x.quadraticCurveTo(X - 7, 300, X, 60); x.quadraticCurveTo(X + 8, 300, X + 13, 512); x.fill();
      for (let i = 0; i < 46; i++) { const y = 150 + r() * 350, w = 3 + ((y - 60) / 450) * 9; x.fillStyle = "#26211d"; x.beginPath(); x.ellipse(X + (r() - 0.5) * w * 1.6, y, w * (0.3 + r() * 0.6), 1.2 + r() * 2.4, 0, 0, 7); x.fill(); }
      const tufts = Array.from({ length: 30 }, (_, i) => { const q = i / 30; return [X + (r() - 0.5) * (70 + 190 * Math.sin(Math.min(1, q * 1.15 + 0.1) * Math.PI)), 34 + q * 320, 22 + r() * 24]; });
      for (let i = 0; i < 4300; i++) { const b = tufts[i % 30]!, a = r() * 6.28, q = Math.sqrt(r()) * b[2]!, px = b[0]! + Math.cos(a) * q * 1.15, py = b[1]! + Math.sin(a) * q + Math.abs(px - X) * 0.12, sh = clamp(0.9 - (py - 40) / 420 + (r() - 0.5) * 0.6, 0, 1), g2 = 52 + sh * 74; x.fillStyle = `rgb(${g2 * 0.78},${g2},${g2 * 0.36})`; x.beginPath(); x.ellipse(px, py, 1.8 + r() * 2.6, 1.3 + r() * 1.8, a, 0, 7); x.fill(); }
    } else if (k === 3) {
      // A palm: a bare trunk and a head of long leaves.
      x.strokeStyle = "#4a4036"; for (let i = 0; i < 60; i++) { const y = 510 - i * 6.6; x.lineWidth = 15 - i * 0.09 + (i % 2) * 2; x.beginPath(); x.moveTo(X + Math.sin(i / 34) * 8, y); x.lineTo(X + Math.sin((i + 1) / 34) * 8, y - 7); x.stroke(); }
      for (let i = 0; i < 34; i++) { const a = -Math.PI / 2 + ((i % 17) / 16 - 0.5) * 4.6 + (r() - 0.5) * 0.2, l = 130 + r() * 70, x0 = X + 9, y0 = 116, dx = Math.cos(a) * l, dy = Math.sin(a) * l * 0.62, dead = a > 1 || a < -4.1; for (let q = 0; q < 46; q++) { const f = q / 46, px = x0 + dx * f, py = y0 + dy * f + f * f * 92, w = 26 * Math.sin(Math.min(1, f * 1.15 + 0.08) * Math.PI) + 5, g = 44 + r() * 62; x.strokeStyle = dead ? `rgb(${g * 1.25},${g},${g * 0.55})` : `rgb(${g * 0.62},${g},${g * 0.42})`; x.lineWidth = 2.4; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(px, py); x.lineTo(px + s * w * 0.35 + dx * 0.05, py + w * 0.95); x.stroke(); } } }
    } else {
      x.lineWidth = 20; x.beginPath(); x.moveTo(X, 510); x.lineTo(X + 4, 300); x.stroke(); x.lineWidth = 9;
      for (const s of [-1, 1, -0.5, 0.6]) { x.beginPath(); x.moveTo(X, 380); x.quadraticCurveTo(X + s * 40, 300, X + s * 110, 220); x.stroke(); }
      const blobs = Array.from({ length: 13 }, () => [X + (r() - 0.5) * 270, 90 + r() * 220, 50 + r() * 50]);
      for (let i = 0; i < 5200; i++) { const b = blobs[i % 13]!, a = r() * 6.28, q = Math.sqrt(r()) * b[2]!; const px = b[0]! + Math.cos(a) * q, py = b[1]! + Math.sin(a) * q * 0.8; const sh = clamp(1 - (py - 60) / 330 + (r() - 0.5) * 0.5, 0, 1), g = 34 + sh * 62; x.fillStyle = k ? `rgb(${g * 0.8},${g * 0.95},${g * 0.4})` : `rgb(${g * 0.58},${g},${g * 0.46})`; x.beginPath(); x.ellipse(px, py, 3 + r() * 5, 2 + r() * 3, a, 0, 7); x.fill(); }
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function fenceTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d")!;
  x.strokeStyle = "rgba(190,196,206,.95)"; x.lineWidth = 3;
  for (let i = -8; i < 16; i++) { x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32 + 256, 256); x.moveTo(i * 32 + 256, 0); x.lineTo(i * 32, 256); x.stroke(); }
  x.lineWidth = 6; x.strokeStyle = "rgba(215,220,228,1)"; for (const y of [3, 128, 252]) { x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function buildWorld(t: Track, o: WorldOptions): World {
  const mood = o.mood ?? MOODS[t.spec.theme.time], group = new THREE.Group(), spec = t.spec, street = spec.kind === "street", kart = spec.kind === "kart", realm = spec.theme.realm ?? null, scape = realm ? SCAPES[realm] : null, setting = scape ? (scape.trees ?? "void") : spec.theme.setting;
  /** Where it is in the world, or null for the circuits of the league. */ const spot = placeOf(spec.id), look = lookOf(spec.id), real = !!o.real || !!spot, bowl = t.bowl, rolling = rollingStart(t), mixed = bowl.some((b) => b !== 0);
  const rnd = rng(spec.nodes.length * 131 + Math.round(t.length)), accent = kart ? "#b8231a" : scape ? scape.light : spot ? look.accent : SPLASH[Math.round(t.length) % 6]!, accent2 = scape ? scape.light2 : spot ? look.accent2 : SPLASH[(Math.round(t.length) + 2) % 6]!, /* White beside a dark colour, nearly black beside a light one. */ bright = new THREE.Color(accent), kerbs = look.kerb ?? [accent, bright.r * 0.3 + bright.g * 0.6 + bright.b * 0.1 > 0.36 ? "#24262d" : "#ece8dd"];
  const uTime = { value: 0 }, uLights = { value: mood.lights }, uZones = { value: 0 }, uPatch = { value: new THREE.Vector2(-99, -98) }, own: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { own.push(x); return x; };
  const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = false, recv = true): THREE.Mesh => { keep(g); keep(m); const q = new THREE.Mesh(g, m); q.castShadow = cast; q.receiveShadow = recv; group.add(q); return q; };
  /** Land that exists nowhere is made first: it says where there are roofs. */ const terrain: Terrain | null = realm ? buildRealm(t, realm, { add, keep, uTime, put: (x) => void group.add(x), mood, detail: o.detail, rnd }) : null, roofs = terrain?.roofs ?? spot?.tunnels[spec.id] ?? [], covered = (i: number): boolean => roofs.some(([a, b]) => i * t.ds > a - 2 && i * t.ds < b + 2) || !!terrain?.tubes.some(([a, b]) => mod(i * t.ds - a + 6, t.length) < b - a + 12), bulb = realm === "glacier" ? "vec3(.42,.82,1.)" : realm === "heights" ? "vec3(1.,.62,.86)" : "vec3(1.,.8,.54)";
  /** Street lamps in a town, floodlight masts elsewhere, and by day only what stands in a street anyway. */
  const lampKind: LampKind = street || (!!spot && setting === "city") ? "street" : "mast", lone = o.lonely, lamped = !kart && !lone && (lampKind === "street" || mood.lights > (spot ? 0.3 : 0.05)), dark = lamped ? mood.lights : 0;
  const loc = newLoc(), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
  /** Pools of light under the lamps, and what is left of the day under a roof. */
  const warm = lampKind === "street" ? (spot ? 0.62 - 0.45 * look.neon : 0.3) : 0.06, lampCol = { value: new THREE.Color("#eef3ff").lerp(new THREE.Color("#ffb468"), warm).multiplyScalar(dark * (lampKind === "street" ? 6.4 : 2.1)) };
  const poolGLSL = `uniform vec3 uLampCol;
${lampGLSL(t, lampKind)}
float roofed(float s){ ${roofs.length ? `float k=0.; ${roofs.map(([a, b]) => `k=max(k,smoothstep(${(a - 3).toFixed(1)},${(a + 16).toFixed(1)},s)*smoothstep(${(b + 3).toFixed(1)},${(b - 16).toFixed(1)},s));`).join(" ")} return k;` : "return 0.;"} }
float tubes(float s){ return ${roofs.length ? `exp(-pow(abs(fract((s-${roofs[0]![0].toFixed(2)})/${LAMP.toFixed(1)})-.5)*${LAMP.toFixed(1)}*.2,2.))` : "0."}; }`;
  /** For the end of the light sum of a surface at `s` metres round the lap, with its colour in `c`. */
  const lit = (at0: string, d0: string, k = 1) => `reflectedLight.directDiffuse+=diffuseColor.rgb*uLampCol*(lamps(${at0},${d0})*${k.toFixed(2)});${roofs.length ? ` { float r_=roofed(${at0}); reflectedLight.directDiffuse*=1.-r_; reflectedLight.directSpecular*=1.-r_; reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,diffuseColor.rgb*${bulb}*(.22+.95*tubes(${at0})),r_); reflectedLight.indirectSpecular*=1.-.8*r_; }` : ""}`;

  const boxes = byBox(o.teams), paint = pitPaint(t, boxes), pit = t.pit;
  /** Behind the row of garages or halls, where the plain barrier stops. */
  const garaged = (i: number): boolean => { if (!pit || rolling) return false; const u = pitU(t, i * t.ds); return u > pit.first - 17.6 && u < pit.first + 201.6; };

  // --- The surface ---------------------------------------------------------------------------------
  {
    // Outwards from the edge of the road. The pit side has more rows, so that the lane lies true on a banked apron.
    const LANE = [3.2, 4.8, 7, 10, 13.5];
    const cols = (i: number): number[] => {
      const w = t.hw[i]!, out = (wall: number, pits: boolean, kerb: number): number[] => { const k = Math.min(w + Math.max(0.8, kerb), wall), a = [w, w + (k - w) * 0.5, k]; if (!pits) return [...a, lerp(k, wall, 0.15), lerp(k, wall, 0.5), wall]; const f = Math.min(1, (wall - w) / 14); return [...a, ...LANE.map((q) => Math.max(k, w + q * f)), wall]; };
      return [...out(t.wallL[i]!, pit?.side === -1, t.wideL[i]!).reverse().map((q) => -q), -w * 0.5, 0, w * 0.5, ...out(t.wallR[i]!, pit?.side === 1, t.wideR[i]!)];
    };
    const m = cols(0).length, ap = new Float32Array(pit ? (t.n + 1) * m * 3 : 0), n = t.n, pos = new Float32Array((n + 1) * m * 3), nor = new Float32Array((n + 1) * m * 3), a = new Float32Array((n + 1) * m * 4), b = new Float32Array((n + 1) * m * 4), run = new Float32Array((n + 1) * m * 2), idx: number[] = [];
    for (let q = 0; q <= n; q++) {
      const i = q % n, w = t.hw[i]!, c = cols(i), v = o.line ? o.line.v[i]! : 50, vb = o.line ? o.line.v[(i + 12) % n]! : 50, brk = clamp((v - vb) / 7, 0, 1);
      for (let j = 0; j < m; j++) {
        const d = c[j]!, k = (q * m + j) * 3, x = t.px[i]! - t.tz[i]! * d, z = t.pz[i]! + t.tx[i]! * d;
        loc.i = i; at(t, i * t.ds, d, P); locate(t, x, z, loc);
        const same = Math.abs(loopDiff(loc.i, i, n)) < 3;
        pos[k] = x; pos[k + 1] = same ? loc.h : P.y; pos[k + 2] = z; nor[k] = same ? loc.nx : 0; nor[k + 1] = same ? loc.ny : 1; nor[k + 2] = same ? loc.nz : 0;
        const w4 = (q * m + j) * 4; a[w4] = q * t.ds; a[w4 + 1] = d; a[w4 + 2] = t.hw[i]!; a[w4 + 3] = lone ? 0 : d > 0 ? t.wideR[i]! : t.wideL[i]!;
        /* The rubber lies where dry races leave it, also when the best way round is another one tonight. */ b[w4] = o.line && !lone ? (t.rubber && mood.wet ? t.rubber : o.line.d)[i]! : 0; b[w4 + 1] = lone ? 0 : brk; b[w4 + 2] = Math.abs(t.k[i]!) * 100; b[w4 + 3] = d > 0 ? t.wallR[i]! : t.wallL[i]!; { const r = q * m + j, soil = soilAt(t, i, Math.max(0, Math.abs(d) - w), d > 0); run[r * 2] = (d > 0 ? t.runR : t.runL)[i]!; run[r * 2 + 1] = soil === 3 ? 1 : 0; if (soil === 1) b[w4 + 2] = 3; else if (soil === 2) b[w4 + 2] = 0; } if (pit) pitPoint(t, i, ap, (q * m + j) * 3);
        if (q < n && j < m - 1) { const e = q * m + j; idx.push(e, e + 1, e + m, e + 1, e + m + 1, e + m); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("aA", new THREE.BufferAttribute(a, 4)); g.setAttribute("aB", new THREE.BufferAttribute(b, 4)); g.setAttribute("aR", new THREE.BufferAttribute(run, 2)); if (pit) g.setAttribute("aP", new THREE.BufferAttribute(ap, 3)); g.setIndex(idx);
    // Winding: check one triangle faces up.
    const A = new THREE.Vector3().fromArray(pos, idx[0]! * 3), B = new THREE.Vector3().fromArray(pos, idx[1]! * 3), C = new THREE.Vector3().fromArray(pos, idx[2]! * 3);
    if (B.sub(A).cross(C.sub(A)).y < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i]!; idx[i] = idx[i + 1]!; idx[i + 1] = q; } g.setIndex(idx); }
    const mat = std({ color: 0xffffff, roughness: 0.9, envMapIntensity: 0.55 }, /* Only wet tarmac mirrors anything. */ mood.wet || kart), z = o.zones;
    const drs = z?.drs ?? [];
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, TILES, { uGrain: { value: grain() }, uTime, uLights, uLampCol: lampCol, uZones, uPatch, uAcc: { value: new THREE.Color(accent) }, uAcc2: { value: new THREE.Color(accent2) }, uKc: { value: Array.from({ length: 4 }, (_, i) => new THREE.Color(kerbs[i % kerbs.length]!)) }, uKb: { value: new THREE.Vector4(kerbs.length, look.block ?? 1.6, t.rim, look.uneven ?? 0) }, uRim: { value: new THREE.Color(look.rim ?? "#2c6a35") }, uRun: { value: (look.run ?? [accent, "#ece8dd", accent2]).map((c) => new THREE.Color(c)) }, uGrass: { value: new THREE.Color(look.grass) }, uLen: { value: t.length }, uWet: { value: mood.wet ? 1 : 0 }, uDrs: { value: Array.from({ length: 3 }, (_, i) => new THREE.Vector2(...(drs[i] ?? [-1, -1]))) }, uSurge: { value: new THREE.Vector4(z?.surge.s0 ?? -1, z?.surge.s1 ?? -1, z?.surge.d0 ?? 0, z?.surge.d1 ?? 0) }, ...paint?.uniforms });
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute vec4 aA,aB; attribute vec2 aR; varying vec2 vR; varying vec4 vA,vB; varying vec3 vW;${paint ? " attribute vec3 aP; varying vec3 vP;" : ""}${lean ? " varying float vBig; uniform highp sampler2D uLayers;" : ""}`).replace("#include <begin_vertex>", `#include <begin_vertex>\nvA=aA; vB=aB; vR=aR; vW=position;${paint ? " vP=aP;" : ""}${lean ? " vBig=textureLod(uLayers,vW.xz*.000703,0.).r;" : ""}`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
varying vec4 vA,vB; varying vec2 vR; varying vec3 vW;${lean ? " varying float vBig;" : ""} uniform sampler2D uGrain; uniform float uTime,uLights,uLen,uWet,uZones; uniform vec3 uAcc,uAcc2,uGrass; uniform vec2 uDrs[3],uPatch; uniform vec4 uSurge; uniform vec3 uKc[4],uRim,uRun[3]; uniform vec4 uKb;
// Kerbs in the circuit's own colours: two of them, or three, in blocks. Far away they run into one before they can flicker.
vec3 kerbOf(float q){ q=mod(q,uKb.x); return q<.5?uKc[0]:q<1.5?uKc[1]:q<2.5?uKc[2]:uKc[3]; }
vec3 kerbAt(float s){ float u=s/uKb.y; u+=uKb.w*sin(u*1.9); float w=min(1.,fwidth(u)*1.2+1e-3), q=floor(u), f=u-q; return mix(kerbOf(q-1.+uKb.x),kerbOf(q),clamp(f/w,0.,1.)); }
/* Long stripes on the tarmac beside the road. They fan out with it, from the kerb to the barrier. */
vec3 stripes(vec3 c,float u,float wear){ float w=fwidth(u)*.8+1e-4;
#define BAND(A,B,C,K) c=mix(c,C,smoothstep(-w,w,u-(A))*smoothstep(-w,w,(B)-u)*(K)*wear)
BAND(.05,.09,uRun[0],.9); BAND(.13,.27,uRun[0],1.); BAND(.27,.31,mix(uRun[0],uRun[1],.6),.9); BAND(.35,.42,uRun[0],.95); BAND(.42,.45,uRun[1],.95); BAND(.50,.54,uRun[1],.9); BAND(.54,.70,uRun[2],1.); BAND(.73,.75,uRun[2],.9);
return c; }
${NOISE}
${TILE_GLSL}
${poolGLSL}
float aa(float d){ float w=fwidth(d)*.75+1e-5; return smoothstep(-w,w,d); }
${paint?.head ?? ""}`)
        .replace("#include <color_fragment>", lean ? /* glsl */ `
float s=vA.x, d=vA.y, hw=vA.z, ad=abs(d), ed=ad-hw, dist=length(vViewPosition), big=vBig, rough=.86, hgt=0., ew=fwidth(ed)*.75+1e-5, dw=fwidth(d)*.75+1e-5, sw=fwidth(s)*.75+1e-5; vec3 g1=texture2D(uGrain,vW.xz*.42).rgb, g2=g1.brg, c; vec2 gX=dFdx(vW.xz), gY=dFdy(vW.xz); float dl=d-vB.x, isRoad=1.-smoothstep(-ew,ew,ed);
#define aw(D,W) smoothstep(-(W),W,D)
float isKerb=step(.22,vA.w)*(1.-isRoad)*aw(vA.w-ed,ew), isRim=step(.22,vA.w)*(1.-isRoad)*aw(vA.w*(1.+uKb.z)-ed,ew);
// Tarmac: aggregate, laid strips, repairs, rubber.
/* Wet tarmac keeps its grain in the light, so the height is needed further down. */ vec4 tt=vec4(1.); if(isRoad>0.&&dist<26.) tt=near_(patchOf(uTarT,vW.xz,gX,gY,${PATCH.tar.toFixed(2)}),dist,26.); vec3 tar=vec3(.074,.074,.077)*mix(vec3(1.),tt.rgb,.62)*(.90+.20*g2.r)*(.74+.55*big); float lay_=fract(d/7.3+.25); tar*=.95+.1*step(.5,lay_)-.33*exp(-pow((lay_-.5)*7.3,2.)*900.); tar*=1.-.22*step(.86,h21(vec2(floor(s/23.),floor(d/3.6))));
float q_=abs(dl)-.82, groove=exp(-dl*dl*.32)*(.55+.45*vB.y)+exp(-q_*q_*9.)*.5*vB.y; ${lone ? "groove*=.2;" : ""} tar=mix(tar,vec3(.017,.017,.019),clamp(groove*.62*(.72+.55*g1.b),0.,.82)); c=tar;
// Beyond the road. Only here is anything worked out for grass and stones.
if(isRoad<1.){ float ld=log2(dist+1.); vec2 gg=textureLod(uLayers,vW.xz*.00547,max(0.,ld-5.)).rg; float gn=gg.r, gd=gg.g; vec4 gt=vec4(1.); if(dist<48.) gt=near_(patchOf(uGrassT,vW.xz,gX,gY,${PATCH.grass.toFixed(2)}),dist,48.);
  vec3 grass=${spot ? "uGrass*mix(vec3(.80,.90,.80),vec3(1.25,1.12,.88),gn)" : "mix(vec3(.042,.080,.021),vec3(.094,.128,.038),gn)"}*gt.rgb*(.80+.36*gd); grass=mix(grass,vec3(.10,.085,.04)*gt.rgb,smoothstep(.52,.8,big)*${spot ? ".22" : ".55"}); grass*=.85+.3*step(.5,fract(s/16.)); vec3 off;
  ${spec.runoff === "tarmac" ? `off=tar*1.5+vec3(.012); { float st=aw(.38-abs(fract((s+ad)/7.)-.5)*2.,(sw+dw)*.28); off=mix(off,uAcc*.32,st*step(1.8,ed)*step(ed,4.6)*step(.45,vB.z)); }` : spec.runoff === "gravel" ? `float gv=smoothstep(.36,.44,vB.z+.06*(gn-.5))*smoothstep(1.4,2.4,ed+gd*.8); if(gv>0.) off=mix(grass,vec3(.225,.195,.150)*patchOf(uStoneT,vW.xz,gX,gY,${PATCH.stones.toFixed(2)}).rgb*(.75+.4*gn),gv); else off=grass;` : "off=grass;"}
  { float isRun=vR.x>.05?aw(vR.x-ed,ew*1.5):0.; if(isRun>0.){ vec3 rt=vec3(.062,.063,.067)*(.8+.4*g2.r)*(.85+.3*big); if(vR.y>.4) rt=stripes(rt,(ed-vA.w)/max(1.,vB.w-hw-vA.w),.82+.18*g1.g); off=mix(off,rt,isRun); } } if(isRim>isKerb) off=mix(off,uRim*(.72+.45*g2.r),isRim); if(isKerb>0.){ vec3 kc=kerbAt(s)*(.72+.4*g2.r); off=mix(off,mix(kc,vec3(.03),.26*g1.b),isKerb); }
  c=mix(off,tar,isRoad); }
// Paint.
float wear=.78+.3*g1.g, line=aw(.075-abs(ed+.18),ew); ${paint ? `if(d*${pit!.side}.>0.&&vP.x>-2.&&vP.x<${(pit!.len + 2).toFixed(1)}&&vP.z<2.7) line*=step(.5,fract(s/2.4));` : ""} ${lone ? "line=max(line,aw(.055-ad,dw)*step(.5,fract(s/9.)));" : ""}${realm === "heights" ? "line=max(line,aw(.07-abs(ad-hw*.34),dw)*step(.62,fract(s/12.)));" : ""}
float gb=0., back=uLen-s; ${lone ? "" : `if(min(s,back)<${rolling ? "3." : "190."}){ float st=min(s,back); c=mix(c,mix(vec3(.02),vec3(.75,.74,.72),step(.5,abs(step(.5,fract(d))-step(.5,fract(s))))),aw(1.-st,sw)*isRoad);
  ${rolling ? "" : `float slotN=floor((back-4.)/8.2), sl=fract((back-4.)/8.2)*8.2, col=mod(slotN,2.)<.5?-1.:1., gx=min(hw*.45,3.2), inSlot=step(4.,back)*step(slotN,${kart ? "5.5" : "20.5"}); gb=inSlot*max(aw(.07-abs(sl-.8),sw)*aw(1.25-abs(d-col*gx),dw),aw(.07-abs(abs(d-col*gx)-1.25),dw)*step(.8,sl)*step(sl,3.));`} }`}
c=mix(c,vec3(.70,.69,.66)*wear,max(line,gb)*isRoad);
${paint?.body ?? ""}
float wet=${kart ? "max(uWet,smoothstep(.42,.56,min(min(s-uPatch.x,uPatch.y-s)*.22,.75)+.55*(fb(vW.xz*.55)-.5))*isRoad)" : "uWet"}, puddle=0.; if(wet>0.){ puddle=wet*smoothstep(.42,.62,fb(vW.xz*.11)+.12*(1.-abs(dl)*.1)); rough=mix(rough,mix(.42,.06,puddle),wet*max(isRoad,isKerb)); /* Water on rubber shines, and that is where it is slippery. */ rough=mix(rough,.13,wet*isRoad*min(1.,groove*1.1)*.75); }
diffuseColor.rgb=c*mix(1.,.55,wet*isRoad);` : /* glsl */ `
float s=vA.x, d=vA.y, hw=vA.z, ad=abs(d), ed=ad-hw; float dist=length(vViewPosition);
vec3 g1=texture2D(uGrain,vW.xz*.42).rgb, g2=texture2D(uGrain,vW.zx*.071).rgb; vec2 gX=dFdx(vW.xz), gY=dFdy(vW.xz); float far_=finely(gX,gY), big=fq(vW.xz*.045,far_-4.5), gn=fq(vW.xz*.35,far_-1.5), gd=fq(vW.xz*3.7,far_+1.9);
float rough=.86, hgt=0.; vec3 c; vec4 tt=vec4(1.), gt=vec4(1.); /* The photos are looked at only where something of them shows. */ if(dist<34.${spec.runoff === "tarmac" ? "" : "&&ed<.6"}) tt=near_(patchTwice(uTarT,vW.xz,gX,gY,${PATCH.tar.toFixed(2)},vn(vW.xz*.7)),dist,34.); if(ed>-.4&&dist<70.) gt=near_(patchTwice(uGrassT,vW.xz,gX,gY,${PATCH.grass.toFixed(2)},gn),dist,70.);
// Tarmac: aggregate, laid strips, repairs, rubber.
vec3 tar=vec3(.074,.074,.077)*mix(vec3(1.),tt.rgb,.62)*(.90+.20*g2.r)*(.74+.55*big);
float strip=step(.5,fract(d/7.3+.25)); tar*=.95+.1*strip; tar*=1.-.35*exp(-pow(abs(fract(d/7.3+.25)-.5)*7.3-.0,2.)*900.);
float pid=h21(vec2(floor(s/23.),floor(d/3.6))), patchy=step(.86,pid); tar*=1.-(pid>.95?.36:.20)*patchy;
// Where a repair meets the old road there is a black seam, and cracks are filled with tar.
{ vec2 pf=vec2(fract(s/23.)*23.,fract(d/3.6)*3.6), pe=min(pf,vec2(23.,3.6)-pf); tar*=1.-.5*patchy*smoothstep(.09,.03,min(pe.x,pe.y)); if(dist<90.){ float ck=d+.9*(vn(vec2(s*.11,2.))-.5)+.22*(vn(vec2(s*.9,3.))-.5); float cw=abs(fract(ck/9.+.21)-.5)*9.; tar*=1.-.42*smoothstep(.040,.014,cw)*step(.66,vn(vec2(s*.035,floor(ck/9.)*5.+1.)))*(1.-smoothstep(30.,90.,dist)); } }
float dl=d-vB.x; float groove=exp(-dl*dl*.32)*(.55+.45*vB.y)+exp(-pow(abs(dl)-.82,2.)*9.)*.5*vB.y; float streak=.75+.5*vn(vec2(d*9.,s*.05)); ${lone ? "groove*=.2;" : ""}
tar=mix(tar,vec3(.017,.017,.019),clamp(groove*.62*streak,0.,.82)); 
float marbles=exp(-pow(abs(dl)-2.6,2.)*1.6)*step(.86,vn(vW.xz*7.)); tar*=1.-.25*marbles;
// Grass hangs over the edge of the tarmac.
float fringe=(gt.a-.25)*.16*(1.-smoothstep(25.,60.,dist))*step(vA.w,.3); float isRoad=aa(-ed-max(0.,fringe)); float isKerb=aa(ed)*aa(vA.w-ed)*step(.22,vA.w), isRim=aa(ed)*aa(vA.w*(1.+uKb.z)-ed)*step(.22,vA.w);
// Beyond the road.
${spec.runoff === "tarmac" ? "float st_=aa(.38-abs(fract((s+ad)/7.)-.5)*2.);" : ""} c=tar; if(isRoad<1.){ vec3 off, grass=${spot ? "uGrass*mix(vec3(.80,.90,.80),vec3(1.25,1.12,.88),gn)" : "mix(vec3(.042,.080,.021),vec3(.094,.128,.038),gn)"}*gt.rgb*(.80+.36*gd); grass=mix(grass,vec3(.10,.085,.04)*(.6+.6*gd),smoothstep(.52,.8,big)*${spot ? ".22" : ".55"}); grass*=.85+.3*step(.5,fract(s/16.));
${spec.runoff === "tarmac" ? `off=mix(tar*1.5+vec3(.012),uAcc*.32,st_*step(1.8,ed)*step(ed,4.6)*step(.45,vB.z)); rough=.8;` : spec.runoff === "gravel" ? `float gv=smoothstep(.36,.44,vB.z+ .06*(gn-.5))*smoothstep(1.4,2.4,ed+gd*.8); off=grass; if(gv>0.) off=mix(grass,vec3(.225,.195,.150)*patchTwice(uStoneT,vW.xz,gX,gY,${PATCH.stones.toFixed(2)},gn).rgb*(.75+.4*gn),gv); hgt=gt.a*.03;` : `off=grass; hgt=gt.a*.03;`}
c=mix(off,tar,isRoad); }
// Kerbs in the circuit's own colours, worn by tyres.
if(vR.x>.05&&ed>-.1){ float isRun=aa(vR.x-ed)*(1.-isRoad); if(isRun>0.){ vec3 rt=vec3(.062,.063,.067)*(tt.a>0.?tt.rgb:vec3(1.))*(.8+.4*g2.r)*(.85+.3*big); if(vR.y>.4) rt=stripes(rt,(ed-vA.w)/max(1.,vB.w-hw-vA.w),.70+.30*vn(vW.xz*3.1)); c=mix(c,rt,isRun); hgt*=1.-isRun; } } if(isRim>isKerb){ c=mix(c,uRim*(.68+.5*g2.r)*(.86+.28*vn(vW.xz*31.)),isRim); hgt*=1.-isRim; } if(isKerb>0.){ vec3 kc=kerbAt(s)*(.72+.4*g2.r); kc=mix(kc,vec3(.03),.42*smoothstep(.40,.80,vn(vec2(d*6.,s*.23)))); c=mix(c,kc,isKerb); rough=mix(rough,.72,isKerb); /* ribs */ hgt=mix(hgt,.010*abs(sin(s*5.2)),isKerb); }
// Paint.
float wear=.7+.3*step(.28,vn(vW.xz*5.3)); float line=aa(.075-abs(ed+.18)); ${paint ? `if(d*${pit!.side}.>0.&&vP.x>-2.&&vP.x<${(pit!.len + 2).toFixed(1)}&&vP.z<2.7) line*=step(.5,fract(s/2.4));` : ""}
${realm === "heights" ? "line=max(line,aa(.07-abs(ad-hw*.34))*step(.62,fract(s/12.)));" : ""} float st=min(s,uLen-s); float chk=step(.5,fract(d/1.0))*step(.5,fract(s/1.0+.0))+step(fract(d/1.0),.5)*step(fract(s/1.0),.5); float inStart=aa(1.-abs(s-0.)*step(s,uLen*.5)-min(uLen-s,1e4)*step(uLen*.5,s))*isRoad;
float back=uLen-s; float slotN=floor((back-4.)/8.2); float sl=fract((back-4.)/8.2)*8.2; float col=mod(slotN,2.)<.5?-1.:1.; float gx=min(hw*.45,3.2); float inSlot=step(4.,back)*step(slotN,${kart ? "5.5" : "20.5"})*step(0.,slotN);
float gb=inSlot*max(aa(.07-abs(sl-.8))*aa(1.25-abs(d-col*gx)), aa(.07-abs(abs(d-col*gx)-1.25))*step(.8,sl)*step(sl,3.)); ${rolling ? "gb=0.;" : ""}${lone ? "gb=0.; inStart=0.; line=max(line,aa(.055-ad)*step(.5,fract(s/9.)));" : ""}
c=mix(c,vec3(.70,.69,.66)*wear,max(line*isRoad,gb*isRoad)); c=mix(c,mix(vec3(.02),vec3(.75,.74,.72),step(.5,chk)),inStart);
rough=mix(rough,.6,max(line*isRoad,gb));
${paint?.body ?? ""}
float wet=${kart ? "max(uWet,smoothstep(.42,.56,min(min(s-uPatch.x,uPatch.y-s)*.22,.75)+.55*(fb(vW.xz*.55)-.5))*isRoad)" : "uWet"};
diffuseColor.rgb=c*mix(1.,.55,wet*isRoad);
float puddle=wet*smoothstep(.42,.62,fb(vW.xz*.11)+.12*(1.-abs(dl)*.1)); rough=mix(rough,mix(.42,.06,puddle),wet*max(isRoad,isKerb)); /* Water on rubber shines, and that is where it is slippery. */ rough=mix(rough,.13,wet*isRoad*min(1.,groove*streak*1.1)*.75); rough=mix(rough,rough*(.82+.36*g1.g),isRoad);`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=rough;")
        .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
{ float hh=mix(mix(hgt,tt.a*.0022,isRoad)*(1.-puddle), 0., smoothstep(12.,60.,dist)); vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition); vec3 r1=cross(dy,normal), r2=cross(normal,dx); float det=dot(dx,r1); vec3 gr=sign(det)*(dFdx(hh)*r1+dFdy(hh)*r2); normal=normalize(abs(det)*normal-gr); }`)
        // The lamps in the surroundings are there for bodywork. In a puddle they would be white blobs that follow the camera.
        .replace("#include <lights_fragment_end>", `radiance/=1.+wet*3.*max(radiance.r,max(radiance.g,radiance.b));
#include <lights_fragment_end>
${lit("s", "d")}`)
        .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
if(uZones>.5&&uZones<1.5){ float z=0.; for(int i=0;i<3;i++){ vec2 q=uDrs[i]; if(q.x<0.) continue; float inn=q.x<q.y?step(q.x,s)*step(s,q.y):max(step(q.x,s),step(s,q.y)); z=max(z,inn); }
  float chev=aa(.13-abs(fract((s*.5+abs(d)*.35)/7.-uTime*.9)-.5)); totalEmissiveRadiance+=uAcc2*z*chev*aa(.35-abs(ad-hw+.75))*1.6*isRoad; }
if(uZones>1.5){ float su=step(uSurge.x,s)*step(s,uSurge.y)*step(uSurge.z,d)*step(d,uSurge.w); totalEmissiveRadiance+=mix(uAcc,uAcc2,.5+.5*sin(s-uTime*9.))*su*(.35+.9*aa(.12-abs(fract((s+d)/2.-uTime*2.)-.5)))*1.3; }
${paint?.glow ?? ""}`);
    };
    // Cut into pieces that share their corners, so that only the part in view is drawn.
    keep(g); const part = Math.round(420 / t.ds), all = g.index!.array, E = (m - 1) * 6; for (let q = 0; q < n; q += part) { const e = Math.min(n, q + part), h = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(g.attributes)) h.setAttribute(k, v); h.setIndex(new THREE.BufferAttribute(all.slice(q * E, e * E), 1)); h.boundingSphere = sphere(pos, q * m, (e + 1) * m); add(h, mat, false, true); }
  }

  // --- Land, and what the map knows about it --------------------------------------------------------
  const tools = { add, keep, uTime, put: (x: THREE.Object3D) => void group.add(x) }, B = t.bounds, ground = terrain ?? buildGround(t, spot, look, { ...tools, mood, detail: o.detail, real: real || !!lone, accent, accent2, rnd, shape: lone?.shape }), { land, nearest, taken } = ground, soil = (x: number, z: number): number => land(x, z).y;
  // People. Close by everybody is a person; the rows of the stands further off are a picture of the same people.
  const cloths = { cloth: real ? PLAIN_CLOTHES : [...PLAIN_CLOTHES, ...SPLASH], colours: real ? [accent, accent2, "#e7e3da"] : [accent, accent2, ...SPLASH.slice(0, 3)], loyal: spot?.buildings.length && spec.id === "zandvoort" ? 0.75 : real ? 0.3 : 0.42 }, crowd = new Crowd(cloths, o.detail, keep), rows = crowd.sheet ? rowsOfPeople(cloths) : null, drawn = rows ? new THREE.CanvasTexture(rows) : crowdTexture(real);
  if (rows) { drawn.wrapS = THREE.RepeatWrapping; drawn.colorSpace = THREE.SRGBColorSpace; drawn.anisotropy = 4; } const TALL = rows ? 1.95 : 1.25;
  const cm = std({ map: keep(drawn), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.5 });
  cm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime, uCheer: crowd.cheer, uReach: { value: rows ? crowd.reach : 0 } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime,uCheer; varying vec3 vP;").replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\nvP=(instanceMatrix*vec4(position,1.)).xyz;\n#else\nvP=position;\n#endif\ntransformed.y+=sin(uTime*3.+vP.x*.4+vP.z*.7+position.z*2.)*(.03+.09*uCheer);");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vP; uniform float uTime,uReach;\n${NOISE}`).replace("#include <map_fragment>", "if(uReach>0.&&distance(cameraPosition,vP)<uReach) discard;\n#include <map_fragment>").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{ vec2 c=floor(vec2(vP.x+vP.z,vP.y)*1.1); float f=h21(c+floor(uTime*7.)); totalEmissiveRadiance+=diffuseColor.rgb*.06; totalEmissiveRadiance+=vec3(1.,1.,1.1)*step(.9988,f)*9.; }");
  };

  let fronts: Front[] = [];
  if (spot) { buildTown(spot, look, soil, (x, z) => nearest(x, z)[1], { circuit: !street, ...tools, mood, shadows: o.shadows > 0 && o.detail > 0.5 }); fronts = buildStands(t, spot, nearest, soil, cm, { ...tools, crowd, tall: TALL, accent, shadows: o.shadows > 0 && o.detail > 0.5, detail: o.detail }); boats(spot, look, ground, { ...tools, mood, detail: o.detail }); }
  buildBridges(t, ground.crossings, tools); if (!terrain) buildTunnels(t, roofs, tools, ground.built);

  // --- Barriers and fences -------------------------------------------------------------------------
  /** One picture with all the names, for the barriers and for the hoardings behind them. */ let names: THREE.CanvasTexture | null = null; const signs = (): THREE.CanvasTexture => (names ??= keep(boardTexture(accent, real)));
  const wallH = kart ? 0.65 : mixed || street ? 1.05 : 0.95; let pitWall: THREE.Material | null = null;
  const park = kart ? buildKartPark(t, { ...tools, mood, detail: o.detail, shadows: o.shadows > 0, soil, banner: o.banner ?? "" }) : null;
  if (!kart) {
    const boards = signs(), fence = new Uint8Array(t.n * 2), step = Math.max(1, Math.round(4 / t.ds)), PART = 105;
    for (let i = 0; i < t.n; i++) for (const side of [0, 1] as const) fence[i * 2 + side] = !covered(i) && (street || bowl[i] === (side ? 1 : -1)) ? 1 : 0; for (const f of fronts) for (let q = -step * 2; q <= f.n + step * 2; q++) fence[mod(f.a + q, t.n) * 2 + (f.side > 0 ? 1 : 0)] = 1;
    for (const side of [-1, 1] as const) {
      const W = side < 0 ? t.wallL : t.wallR, seg: number[] = [], S = side > 0 ? 1 : 0, walls: THREE.BufferGeometry[] = [], nets: THREE.BufferGeometry[] = []; for (let i = 0; i < t.n; i += step) seg.push(i); seg.push(t.n);
      for (let part = 0; part + 1 < seg.length; part += PART) {
      const pos: number[] = [], uv: number[] = [], cl: number[] = [], idx: number[] = [], fp: number[] = [], fu: number[] = [], fi: number[] = [], last = seg[Math.min(seg.length - 1, part + PART)]!; let q = 0;
      for (const i0 of seg.slice(part, part + PART + 1)) {
        const i = i0 % t.n, d = side * W[i]!; at(t, i * t.ds, d, P); const x = P.x, z = P.z, y = P.y; const ox = -P.tz * side * 0.35, oz = P.tx * side * 0.35;
        const u = i0 * t.ds;
        // inner foot, inner top, outer top, outer foot (deep, to meet the land)
        pos.push(x, y - 0.3, z, x, y + wallH, z, x + ox, y + wallH, z + oz, x + ox * 1.4, y - (terrain?.on[i] ? 0.55 : ground.crossings.length && onBridge(t, ground.crossings, i) ? SLAB : 6), z + oz * 1.4); uv.push(u, -0.3, u, wallH, u, wallH + 0.35, u, -6);
        // Boards where the cameras look; from 2 on it is concrete instead of steel rails.
        const near = Math.min(i0, t.n - i0) * t.ds < 420, b = lone ? 0 : (street || near || bowl[i] ? 1 : Math.abs(t.k[i]!) > 0.004 ? 0.5 : 0) + (street || bowl[i] ? 2 : 0) + /* a belt of tyres in the kerb's colours */ ((side > 0 ? t.soilR : t.soilL)[i] === 3 ? 8 : 0); cl.push(b, b, b, b);
        fp.push(x + ox * 0.6, y + wallH, z + oz * 0.6, x + ox * 0.6, y + wallH + 2.9, z + oz * 0.6, x + ox * 0.6 - ox * 2.4, y + wallH + 3.7, z + oz * 0.6 - oz * 2.4); fu.push(u / 1.6, 0, u / 1.6, 1.8, u / 1.6, 2.4);
        if (i0 !== last && !(pit?.side === side && garaged(i) && garaged((i + step) % t.n))) { for (let k = 0; k < 3; k++) { const a = q * 4 + k; idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); } if (fence[i * 2 + S]) for (let k = 0; k < 2; k++) { const a = q * 3 + k; fi.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } }
        q++;
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("aB", new THREE.Float32BufferAttribute(cl, 1)); g.setIndex(idx);
      const gn = g.toNonIndexed(); gn.computeVertexNormals(); g.dispose(); walls.push(gn);
      if (fi.length) { const f = new THREE.BufferGeometry(); f.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3)); f.setAttribute("uv", new THREE.Float32BufferAttribute(fu, 2)); f.setIndex(fi); f.computeVertexNormals(); nets.push(f); }
      }
      const m = std({ roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.6 });
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, { uBoards: { value: boards }, uAcc: { value: new THREE.Color(lone ? "#4a4d52" : accent) }, uBelt: { value: kerbs.slice(0, 2).map((c) => new THREE.Color(c)) }, uLights, uLampCol: lampCol, uGrain: { value: grain() } });
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aB; varying float vB; varying vec2 vS;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvB=aB; vS=uv;");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vB; varying vec2 vS; uniform sampler2D uBoards,uGrain; uniform vec3 uAcc,uBelt[2]; uniform float uLights;\n${NOISE}\n${poolGLSL}`)
          .replace("#include <color_fragment>", /* glsl */ `float y=vS.y, H=${wallH.toFixed(2)}, belt=step(7.9,vB), vb_=vB-8.*belt, hard=step(1.5,vb_), dens=(vb_-2.*hard)*(1.-belt); vec3 gg=texture2D(uGrain,vS*vec2(.12,.5)).rgb;
vec3 c=vec3(.30,.30,.29)*(.65+.4*gg.r)*(.75+.35*fb(vS*vec2(.2,2.)));
if(hard<.5){ float rail=abs(fract(y*3.1)-.5); c=vec3(.33,.345,.36)*(.55+.8*smoothstep(.1,.4,rail)); }
float bn=floor(vS.x/9.); float on=step(.35,dens)*step(.12,y)*step(y,H-.06)*step(h21(vec2(bn,3.)),.35+dens*.6);
vec2 bu=vec2(fract(vS.x/9.),clamp((y-.12)/(H-.18),0.,1.)); float id=floor(h21(vec2(bn,${side + 5}.))*16.); vec2 cel=vec2(mod(id,8.),1.-floor(id/8.)); ${side > 0 ? "bu.x=1.-bu.x;" : ""}
vec3 bc=texture2D(uBoards,(cel+vec2(.004+bu.x*.992,bu.y*.98+.01))/vec2(8.,2.)).rgb; c=mix(c,bc*.75,on*step(.01,bu.x)*step(bu.x,.99));
c=mix(c,uAcc*.7,step(H-.06,y)*step(y,H+.4)); if(belt>.5){ vec2 ty=vec2(fract(vS.x/.62)-.5,fract(y/.21)-.5); c=mix(uBelt[0],uBelt[1],step(.5,fract(vS.x/7.44)))*(.62+.5*gg.r)*(1.-.55*smoothstep(.30,.5,abs(ty.y)))*(1.-.35*smoothstep(.36,.5,abs(ty.x))); } c*=1.-.5*smoothstep(.28,.0,y); c=mix(c,vec3(.02),.65*smoothstep(.6,.95,vn(vec2(vS.x*.16,y*3.)))*step(y,.7));
diffuseColor.rgb=c;`).replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${lit("vS.x", `${(side * 6).toFixed(1)}`, 0.62)}`);
      };
      for (const w of walls) add(w, m, true); if (pit?.side === side) pitWall = m;
      if (nets.length) {
        const fm = std({ map: keep(fenceTexture()), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.5, metalness: lean ? 0 : 0.6, opacity: 0.8 }, false); for (const f of nets) add(f, fm, false, false).renderOrder = 3;
        const pg = new THREE.CylinderGeometry(0.05, 0.05, 3.2, lean ? 4 : 6, 1, true); pg.translate(0, 1.6, 0); const posts: { x: number; y: number; z: number }[] = []; for (let s = 0; s < t.length - 3; s += 6) { const j = Math.floor(s / t.ds) % t.n; if (fence[j * 2 + S] && !(pit?.side === side && garaged(j))) { at(t, s, side * (W[Math.floor(s / t.ds) % t.n]! + 0.24), P); posts.push({ x: P.x, y: P.y + wallH, z: P.z }); } }
        const M = new THREE.Matrix4(); for (const im of scatter(keep(pg), keep(std({ color: 0x8a8f98, metalness: 0.7, roughness: 0.45 }, !lean)), posts, (im, k, i) => im.setMatrixAt(k, M.makeTranslation(posts[i]!.x, posts[i]!.y, posts[i]!.z)))) group.add(im);
      }
    }
  }

  // --- Things that stand around --------------------------------------------------------------------
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(), V = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const instanced = (g: THREE.BufferGeometry, m: THREE.Material, list: { x: number; y: number; z: number; r: number; s: [number, number, number]; c?: THREE.Color }[], cast = false): void => {
    if (!list.length) return; keep(g); keep(m); for (const im of scatter(g, m, list, (im, k, i) => { const p = list[i]!; im.setMatrixAt(k, M.compose(V.set(p.x, p.y, p.z), Q.setFromAxisAngle(UP, p.r), S1.set(...p.s))); if (p.c) im.setColorAt(k, p.c); }, 320)) { im.castShadow = cast; im.receiveShadow = false; group.add(im); }
  };
  const free = clearance(t); let beyond: Beyond | null = null; if (terrain) { beyond = buildBeyond(t, terrain, { ...tools, mood, detail: o.detail, rnd, free }); buildSpans(t, terrain, { ...tools, mood, detail: o.detail, rnd, shadows: o.shadows > 0 && o.detail > 0.5 }); }

  // Grandstands on the main straight and wherever the outside of a slow corner has room, unless the map knows where the real ones are.
  const stands = !kart && !lone && (spot?.buildings.filter((b) => b.style === STAND).length ?? 0) < 4 ? standSpots(t, free, (i, x, z) => covered(i) || taken(x, z, 9)) : [];
  if (stands.length) {
    const place = stands.map((q) => ({ ...q, s: [1, 1, 1] as [number, number, number] }));
    const parts: THREE.BufferGeometry[] = [], rows14 = 14, seats: THREE.BufferGeometry[] = [];
    // Local axes: +z faces away from the track, x along it.
    for (let r = 0; r < rows14; r++) { parts.push(new THREE.BoxGeometry(24, 0.52 * (r + 1), 0.86).translate(0, 0.26 * (r + 1) + 1.6, r * 0.86 - 5)); const g = new THREE.PlaneGeometry(24, TALL); g.rotateY(Math.PI); g.translate(0, 1.6 + 0.52 * (r + 1) + TALL / 2 - 0.07, r * 0.86 - 4.9); const u = g.attributes.uv!; for (let k = 0; k < 4; k++) u.setXY(k, u.getX(k) * 0.78 + r * 0.37, (Math.floor((r * 7) % 4) + u.getY(k)) / 4); seats.push(g); }
    parts.push(new THREE.BoxGeometry(24.2, 1.8, 0.3).translate(0, 0.9, -5.4), new THREE.BoxGeometry(24.4, 0.25, 13.5).rotateX(-0.09).translate(0, 13.6, 1)); for (const x of [-11.6, 0, 11.6]) parts.push(new THREE.BoxGeometry(0.35, 13.5, 0.35).translate(x, 6.7, 7.2), new THREE.BoxGeometry(0.2, 0.2, 12).rotateX(-0.09).translate(x, 13.2, 1));
    instanced(mergeGeometries(parts)!, std({ color: 0x565a63, roughness: 0.85 }), place, o.detail > 0.6);
    instanced(mergeGeometries(seats)!, cm, place);
    // One person every half metre and a bit, each on their own step.
    for (const [n, q] of stands.entries()) { const c = Math.cos(q.r), w = Math.sin(q.r), full = 0.72 + 0.25 * rnd(); void n; for (let r = 0; r < rows14; r++) for (let x = -11.7; x < 11.7; x += 0.58) { if (rnd() > full * (o.detail < 0.5 ? 0.6 : 1)) continue; const a = x + (rnd() - 0.5) * 0.2, b = r * 0.86 - 4.85 + rnd() * 0.12; crowd.put(q.x + a * c + b * w, q.y + 1.6 + 0.52 * (r + 1), q.z - a * w + b * c, "fan"); } }
    // LED ribbon along the roof line.
    instanced(new THREE.BoxGeometry(24.4, 0.5, 0.12).translate(0, 14.1, -5.7), new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(1.7) }), place);
  }

  // Everything between the barrier and the horizon: planned first, so that no two things want the same spot.
  const off = (x: number, z: number, room: number): boolean => taken(x, z, room) || inStand(stands, x, z, room), venue = kart || lone || !crowd.sheet ? null : plan(t, { free, skip: off, street, covered, rnd, height: ground.drawn }), busy = venue ? occupiedBy(t, venue, nearest) : () => false; let side: Trackside | null = null, air: Air | null = null, afar: Afar | null = null, fields: { update(time: number, cam: THREE.Vector3): void } | null = null;
  /** A town out of the same bricks as the real ones: blocks along the road, towers behind, and in the docks sheds, containers and cranes. */
  const town = (D: Dressing | null): Building[] => {
    const docks = spec.id === "halden-docks" || (spec.id !== "port-vellamy" && Math.round(t.length) % 2 === 1), blocks: Building[] = [], spots: { x: number; z: number; r: number }[] = [], fits = (x: number, z: number, r: number): boolean => free(x, z, r + 4) && !busy(x, z, r) && !inStand(stands, x, z, r) && !spots.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < (q.r + r) ** 2 * 0.72), put = (x: number, z: number, w: number, d: number, yaw: number, h: number, style: number): void => { const c = Math.cos(yaw), s = Math.sin(yaw); blocks.push({ p: Float32Array.from([[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => [x + (a! * w * c - b! * d * s) / 2, z + (a! * w * s + b! * d * c) / 2])), h, style, lift: 0 }); spots.push({ x, z, r: Math.hypot(w, d) / 2 }); };
    for (let i = 0; i < t.n; i += Math.max(1, Math.round(7 / t.ds))) for (const sd of [-1, 1]) { const w = 16 + rnd() * 22, d = 13 + rnd() * 9, off0 = (sd > 0 ? t.wallR : t.wallL)[i]! + 5 + rnd() * rnd() * 14 + d / 2 + (rnd() < 0.3 ? 9 : 0), x = t.px[i]! - t.tz[i]! * sd * off0, z = t.pz[i]! + t.tx[i]! * sd * off0; if (rnd() < 0.18 || !fits(x, z, Math.hypot(w, d) / 2 * 0.86)) continue; const shed = docks && rnd() < 0.5; put(x, z, w * (shed ? 1.25 : 1), d, Math.atan2(t.tz[i]!, t.tx[i]!), shed ? 8 + rnd() * 5 : 11 + rnd() ** 2 * 26, shed ? HALL : rnd() < 0.3 ? OFFICE : rnd() < 0.3 ? HOTEL : FLATS); }
    for (let i = 0; i < 2200 * o.detail && blocks.length < 560; i++) { const x = lerp(B.minX - 380, B.maxX + 380, rnd()), z = lerp(B.minZ - 380, B.maxZ + 380, rnd()), w = 17 + rnd() * 20, d = 17 + rnd() * 20; if (!fits(x, z, Math.hypot(w, d) / 2)) continue; const [, dist] = nearest(x, z), h = (12 + rnd() ** 2.4 * 92) * (0.5 + 0.7 * smooth(40, 260, dist)); put(x, z, w, d, rnd() < 0.8 ? 0.3 : rnd() * 1.5, h, rnd() < 0.45 ? OFFICE : rnd() < 0.3 ? HOTEL : FLATS); }
    if (docks && D) { const S0 = D.shapes, col = ["#a3392c", "#2f5f8a", "#c98a2c", "#3f6f56", "#8a8d92", "#6a3f5a", "#c9c4b6"]; for (let i = 0, stacks = 0; i < 1500 && stacks < 330 * o.detail; i++) { const j = Math.floor(rnd() * t.n), sd = rnd() < 0.5 ? 1 : -1, d = (sd > 0 ? t.wallR : t.wallL)[j]! + 12 + rnd() * 120, x = t.px[j]! - t.tz[j]! * sd * d, z = t.pz[j]! + t.tx[j]! * sd * d; if (!fits(x, z, 7.4)) continue; const yaw = -Math.atan2(t.tz[j]!, t.tx[j]!) + (rnd() < 0.2 ? 1.57 : 0), y = ground.drawn(x, z); for (let e = -1; e <= 1; e++) for (let h = 0, n = 1 + Math.floor(rnd() * 4); h < n; h++) D.heap(x, z).stamp(S0.container!, x + Math.sin(yaw) * e * 2.6, y + h * 2.62, z + Math.cos(yaw) * e * 2.6, yaw, { paint: [col[Math.floor(rnd() * 7)]!] }); spots.push({ x, z, r: 7.4 }); stacks++; }
      for (let i = 0, n = 0; i < 400 && n < 7; i++) { const j = Math.floor(rnd() * t.n), sd = rnd() < 0.5 ? 1 : -1, d = (sd > 0 ? t.wallR : t.wallL)[j]! + 24 + rnd() * 60, x = t.px[j]! - t.tz[j]! * sd * d, z = t.pz[j]! + t.tx[j]! * sd * d; if (!fits(x, z, 9)) continue; D.heap(x, z).stamp(S0.crane!, x, ground.drawn(x, z), z, rnd() * 6.28, { size: 1 + rnd() * 0.5, paint: [rnd() < 0.5 ? "#c9b21e" : "#c2452c"] }); spots.push({ x, z, r: 9 }); n++; } }
    buildTown({ buildings: blocks } as unknown as Place, look, soil, (x, z) => nearest(x, z)[1], { circuit: false, ...tools, mood, shadows: o.shadows > 0 && o.detail > 0.5 }); return blocks;
  };
  if (setting === "city" && !spot && !venue) town(null);
  /** Tents, people at tables, parked cars: one mesh for every square of land. */ const camps: THREE.Mesh[] = [];
  if (venue) {
    const heaps = new Map<string, Heap>(), pm = keep(propMaterial({ uTime, lights: mood.lights })), sheets = new Hangings(2, 8), ads = new Hangings(8, 2), cast = o.shadows > 0 && o.detail > 0.8, teams = (o.teams ?? []).map((q) => ({ name: q.name, num: q.look.num, a: q.look.a, b: q.look.b, c: q.look.c }));
    const D: Dressing = { ...tools, ground, crowd, shapes: shapes(), rnd, detail: o.detail, lights: mood.lights, shadows: cast, colours: cloths.colours, sheets, ads, heap(x, z) { const k = `${Math.floor(x / 230)},${Math.floor(z / 230)}`; return heaps.get(k) ?? heaps.set(k, new Heap()).get(k)!; },
      move(q, n, paint) { const im = new THREE.InstancedMesh(keep(new Heap().stamp(q, 0, 0, 0).done()), pm, n); if (paint) paint.forEach((c, i) => im.setColorAt(i, new THREE.Color(c[0]!))); im.castShadow = cast; group.add(im); return im; },
      solid(g, n) { const im = new THREE.InstancedMesh(keep(g), pm, n); group.add(im); return im; } };
    buildBanks(t, venue, D); side = buildTrackside(t, venue, { ...D, accent }); air = realm === "lunar" || realm === "orbit" ? null : buildAir(t, { ...D, real, night: mood.lights, wet: mood.wet, place: spec.name, screen: side.screen!.tex, over: (x, z) => { const [i] = nearest(x, z); return !covered(i) ? 0 : terrain?.tubes.length ? Math.max(12, terrain.level - t.py[i]! + 9) : realm === "heights" ? 74 : 20; } }); fields = buildFields(venue, { ...D, teams }); afar = buildAfar(t, { ...D, free, busy: (x, z, room) => busy(x, z, room) || off(x, z, room), setting, real, cover: spot ? (x, z) => coverAt(spot, x, z) : null, walls: look.walls, roofs: look.roofs }); if (spot && (street || setting === "city")) dressFronts(t, spot.buildings, D, nearest);
    if (setting === "city" && !spot) dressFronts(t, town(D), D, nearest); for (const h of heaps.values()) camps.push(add(h.done(), pm, cast, true)); const stage = { ...tools, lights: mood.lights };
    ads.build(signs(), stage, 0.55); sheets.build(keep(bedSheets(teams, Math.round(t.length), o.sheet)), stage);
  }

  const lampRowOf = lamped ? buildLamps(t, { ...tools, kind: lampKind, lights: dark, warm, shadows: o.shadows > 0 && o.detail > 0.5, covered, free, taken: off }) : null;

  // The start gantry, timing posts, braking boards.
  let lamps: THREE.MeshBasicMaterial[] = [];
  if (!kart && !lone) {
    const j = Math.round(6 / t.ds) % t.n; at(t, 6, 0, P); const yaw = Math.atan2(-P.tx, -P.tz), pu = pit ? pitU(t, 6) : -1, leg = pit && pu > pit.w0 + 6 && pu < pit.w1 - 6 ? t.hw[j]! + pit.wall : 0, L = leg && pit!.side < 0 ? leg : t.wallL[j]! > 30 ? t.hw[j]! + 4 : t.wallL[j]! + 1, R = leg && pit!.side > 0 ? leg : t.wallR[j]! + 1.1, w = L + R, g = new THREE.Group(); g.position.set(P.x, P.y, P.z); g.rotation.y = yaw; const off = (R - L) / 2;
    const steel = keep(std({ color: 0x1c1e25, metalness: 0.6, roughness: 0.4 })), bx = (a: number, b: number, c: number, x: number, y: number, z: number, m: THREE.Material = steel) => { const q = new THREE.Mesh(keep(new THREE.BoxGeometry(a, b, c)), m); q.position.set(x, y, z); q.castShadow = true; g.add(q); return q; };
    bx(0.7, 7.6, 0.9, -L, 3.8, 0); bx(0.7, 7.6, 0.9, R, 3.8, 0); bx(w + 0.7, 1.7, 0.9, off, 7.6, 0);
    const c = document.createElement("canvas"); c.width = 2048; c.height = 160; const x = c.getContext("2d")!; x.fillStyle = "#07080c"; x.fillRect(0, 0, 2048, 160); x.textBaseline = "middle";
    SPLASH.slice(0, 3).forEach((q, i) => { x.fillStyle = q; x.fillRect(0, 36 + i * 34, 700, 18); x.fillRect(1348, 36 + i * 34, 700, 18); }); x.fillStyle = "#f3f0ea"; x.textAlign = "center"; x.font = `italic 900 150px "Archivo Variable", sans-serif`; x.fillText(real ? spec.name : "SRL", 1024, 88, 620);
    const tx = keep(new THREE.CanvasTexture(c)); tx.colorSpace = THREE.SRGBColorSpace; const face = new THREE.Mesh(keep(new THREE.PlaneGeometry(w - 1, 1.35)), keep(new THREE.MeshBasicMaterial({ map: tx, color: new THREE.Color(1.6, 1.6, 1.6) }))); face.position.set(off, 7.6, 0.47); g.add(face);
    const back = face.clone(); back.rotation.y = Math.PI; back.position.z = -0.47; g.add(back);
    bx(3.6, 1.0, 0.25, 0, 5.95, 0.2);
    for (let i = 0; i < 5; i++) { const m = keep(new THREE.MeshBasicMaterial({ color: 0x120202 })); lamps.push(m); for (const y of [6.15, 5.78]) { const q = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 18)), m); q.rotation.x = Math.PI / 2; q.position.set((i - 2) * 0.62, y, 0.36); g.add(q); } }
    group.add(g);
    // Timing posts at the two sector lines: knee high, at the edge of the road, nothing over it.
    for (const [k, f] of [[0, 1 / 3], [1, 2 / 3]] as const) for (const side of [-1, 1]) { const jj = Math.floor((t.length * f) / t.ds) % t.n; at(t, t.length * f, side * Math.min((side > 0 ? t.wallR : t.wallL)[jj]! - 0.35, t.hw[jj]! + 1.9), P); const post = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.07, 0.09, 0.8, 10)), steel), cap = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.085, 0.085, 0.1, 10)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(SPLASH[k + 1]!).multiplyScalar(1.6) }))); post.position.set(P.x, P.y + 0.4, P.z); cap.position.set(P.x, P.y + 0.82, P.z); post.castShadow = true; group.add(post, cap); }
    if (o.line && spec.kind !== "oval") buildMarks(t, brakingMarks(t, o.line.v), { ...tools, wet: mood.wet, dark: mood.lights, wallH, street, covered });
  }

  // The pits.
  let pits: PitView | null = null;
  if (pit && paint) {
    const { lamp } = buildPits(t, boxes, { group, keep, std, accent, lights: mood.lights, shadows: o.shadows > 0, wall: pitWall!, wallH, crowd: cm, tall: TALL, guest: (x, y, z) => crowd.put(x, y, z, rnd() < 0.6 ? "guest" : "fan"), place: real ? spec.name : null }), G2 = paint.uniforms.uGuide!.value as THREE.Vector2[];
    pits = { lamp, guide: (player, car, on) => { G2[player]?.set(car < 0 ? -1 : boxOf(car), car < 0 ? 0 : on); } };
  }

  // Scenery by setting.
  let grove: Grove | null = null;
  if (spot || setting === "forest" || setting === "plain" || setting === "coast") {
    type Item = { x: number; y: number; z: number; r: number; s: [number, number, number]; c: THREE.Color }; const list = new Map<string, Item[]>(), TILE = 420, /* A tree on a phone is a picture on two triangles, so there can be just as many. */ lush = lean ? Math.max(0.6, o.detail) : o.detail;
    const all: Tree[] = spot ? realWoods(t, spot, look, rnd, lush, free, (x, z, r) => off(x, z, r + 2) || busy(x, z, r), nearest) : woods(t, setting, rnd, lush, stands, (x, z) => (setting !== "plain" || ground.noise(x / 60, z / 60) >= 0.55) && !busy(x, z, 2) && !lone?.bare(x, z) && !terrain?.taken(x, z, 3));
    // Birch Lane has its name from somewhere.
    if (kart) { for (let i = 0; i < 74; i++) { const s = -70 + (i >> 1) * 7.5 + rnd() * 2, d = -(i & 1 ? 47 : 39) - rnd() * 2.5, x = t.px[0]! + t.tx[0]! * s - t.tz[0]! * d, z = t.pz[0]! + t.tz[0]! * s + t.tx[0]! * d, h = 10 + rnd() * 5; if (free(x, z, 4)) all.push({ x, z, w: h * 0.68, h, kind: 3, turn: rnd() * 3, tone: 0.8 + rnd() * 0.4 }); } }
    if (kart) for (const q of all) { if (inYard(t, q.x, q.z)) q.h = 0; if (q.kind === 0 && q.tone > 0.72) { q.kind = 3; q.h *= 1.25; q.w = q.h * 0.72; } }
    if (hasTrees()) {
      const wood = new THREE.Color(look.wood), base = new THREE.Color("#1c2a12"), tone = (a: number, b: number) => clamp((a / b) ** 0.6, 0.72, 1.4), planted: Planted[] = [];
      for (const q of all) { if (!q.h) continue; const h = land(q.x, q.z); if (!spot && setting === "coast" && h.y < B.minY - 16) continue; const sp = kart && q.kind === 3 ? { kind: 2, w: q.w, h: q.h } : species(q, spec.id, ground.noise(q.x / 95 + 7, q.z / 95)), dim = spot ? lerp(1, 0.1 + 0.9 * Math.exp(-Math.max(0, h.far) / 45), mood.lights) : 1; planted.push({ x: q.x, y: h.y - 0.25, z: q.z, ...sp, turn: q.turn, tone: (0.72 + q.tone * 0.28) * dim, dry: ground.noise(q.x / 40, q.z / 40 + 9) - 0.4, road: h.far }); }
      grove = plant(planted, { ...tools, detail: o.detail, shadows: o.shadows > 0 && o.detail > 0.6, lights: mood.lights, tint: `#${new THREE.Color(tone(wood.r, base.r), tone(wood.g, base.g), tone(wood.b, base.b)).multiplyScalar(0.62).getHexString()}` });
    } else {
    for (const q of all) { if (!q.h) continue; const h = land(q.x, q.z); if (!spot && setting === "coast" && h.y < B.minY - 16) continue; const id = `${q.kind},${Math.floor(q.x / TILE)},${Math.floor(q.z / TILE)}`; (list.get(id) ?? list.set(id, []).get(id)!).push({ x: q.x, y: h.y - 0.5, z: q.z, r: q.turn, s: [q.w, q.h, q.w], c: new THREE.Color(q.tone * 0.98, q.tone, q.tone * 0.9).multiplyScalar(spot ? lerp(1, 0.1 + 0.9 * Math.exp(-Math.max(0, h.far) / 45), mood.lights) : 1) }); }
    const tex = keep(treeTexture(kart)), kinds = [0, 1, 2, 3].map((k) => { const gs = [0, 1, 2].map((r) => { const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((r * Math.PI) / 3), u = g.attributes.uv!, nn = g.attributes.normal!; for (let e = 0; e < 4; e++) { u.setX(e, (u.getX(e) + k) / 4); nn.setXYZ(e, 0, 0.85, 0.5); } return g; }); const m = std({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.9 }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal; float faceDirection=1.;"); }; return { g: keep(mergeGeometries(gs)!), m: keep(m) }; });
    // Trees near the road throw their shadow on it.
    for (const [id, l] of list) { const k = kinds[Number(id[0])]!, im = new THREE.InstancedMesh(k.g, k.m, l.length); let far = Infinity; l.forEach((p, i) => { im.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.setFromAxisAngle(UP, p.r), S1.set(...p.s))); im.setColorAt(i, p.c); far = Math.min(far, i % 4 ? Infinity : nearest(p.x, p.z)[1]); }); im.computeBoundingSphere(); im.castShadow = o.shadows > 0 && o.detail > 0.6 && far < 60; group.add(im); }
    }
  }
  if (setting === "desert" && !spot) {
    const g = new THREE.CylinderGeometry(0.62, 1, 1, 14, 5), p = g.attributes.position!; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = 1 + 0.13 * Math.sin(a * 5) + 0.08 * Math.sin(a * 11 + p.getY(i) * 6) + (Math.round(p.getY(i) * 5) % 2 ? 0.05 : 0); p.setXYZ(i, p.getX(i) * r, p.getY(i) + 0.5, p.getZ(i) * r); } g.computeVertexNormals();
    const list = []; for (let i = 0; i < 900 && list.length < 60; i++) { const x = lerp(B.minX - 520, B.maxX + 520, rnd()), z = lerp(B.minZ - 520, B.maxZ + 520, rnd()), r = 20 + rnd() * 50; if (!free(x, z, r + 40)) continue; const h = land(x, z); list.push({ x, y: h.y - 6, z, r: rnd() * 6, s: [r, 14 + rnd() * 46, r * (0.6 + rnd() * 0.8)] as [number, number, number], c: new THREE.Color().setHSL(0.045 + rnd() * 0.02, 0.42, 0.24 + rnd() * 0.1) }); }
    instanced(g, std({ roughness: 1, flatShading: true }), list);
    const rock = new THREE.IcosahedronGeometry(1, 1), rl = []; for (let i = 0; i < 700 * o.detail; i++) { const j = Math.floor(rnd() * t.n), side = rnd() < 0.5 ? -1 : 1; at(t, j * t.ds, side * ((side > 0 ? t.wallR : t.wallL)[j]! + 6 + rnd() * 120), P); if (!free(P.x, P.z, 4)) continue; const s = 0.4 + rnd() ** 3 * 3; rl.push({ x: P.x, y: land(P.x, P.z).y, z: P.z, r: rnd() * 6, s: [s, s * 0.7, s * 1.2] as [number, number, number], c: new THREE.Color().setHSL(0.05, 0.35, 0.22 + rnd() * 0.12) }); }
    instanced(rock, std({ roughness: 1, flatShading: true }), rl);
  }

  /** Everything from there to the horizon. */ const wide = ground as Ground, distance = wide.far && wide.inner && !lone ? buildDistance(t, { ...tools, mood, detail: o.detail, look: spot ? look : madeLook(setting, look), setting, far: wide.far, inner: wide.inner, sea: spot ? (spot.sea >= 0 ? spot.water[spot.sea]! : null) : setting === "coast" ? B.minY - 20 : null, rnd: rng(Math.round(t.length) + 5), free: (x, z, room) => { const [i, d] = nearest(x, z); return d - Math.max(t.wallL[i]!, t.wallR[i]!) > room; }, place: spot ? spec.id : null }) : null;
  // The same green as in the shader of the road, where nothing else covers it.
  const turf = spec.runoff === "tarmac" ? null : buildTurf(t, { ...tools, detail: o.detail, colour: spot ? new THREE.Color(look.grass).multiplyScalar(0.98) : new THREE.Color(0.062, 0.100, 0.028), near: nearest, bare: (i, sd, ed) => (spec.runoff === "gravel" && Math.abs(t.k[i]!) * 100 > 0.35 && ed > 1.7) || covered(i) || (!!pit && pit.side === sd && ((u) => u > 0 && u < pit.len)(pitU(t, i * t.ds))) });
  crowd.build({ ...tools, lights: mood.lights, real });

  let statue: ReturnType<typeof hologram> | null = null;
  // --- Sky and light -------------------------------------------------------------------------------
  /** Light comes back from the fronts of a town. */ const fill = spot && setting === "city" ? 1.5 : 1, open_ = 1 - dark * (lampKind === "street" ? 0.42 : 0.15); const skyM = keep(skyMaterial(mood)); if (real || realm) { skyM.uniforms.uHolo!.value = 0; skyM.uniforms.uF!.value = new THREE.Color(mood.fog); } const painted = o.paint ? keep(paintedSky(o.paint, skyM)) : null, sky = painted?.mesh ?? new THREE.Mesh(keep(new THREE.SphereGeometry(900, 48, 32)), skyM); sky.frustumCulled = false; /* Last of all solid things, so that nobody works out clouds behind a house. */ sky.renderOrder = 90; group.add(sky);
  /** The lamps carry most of a night in a street; at a race track the masts only come on top. */ const sun = new THREE.DirectionalLight(mood.key, mood.keyI * (1 - dark * (lampKind === "street" ? 0.6 : 0.3))), dir = new THREE.Vector3(Math.sin(mood.keyAz) * Math.cos(mood.keyEl), Math.sin(mood.keyEl), -Math.cos(mood.keyAz) * Math.cos(mood.keyEl));
  if (o.shadows > 0) { sun.castShadow = true; sun.shadow.mapSize.set(o.shadows, o.shadows); const r = 56; Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 420 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; }
  sun.position.copy(dir).multiplyScalar(210); group.add(sun, sun.target); const hemi = new THREE.HemisphereLight(new THREE.Color(mood.horizon).lerp(new THREE.Color(mood.zenith), 0.62).multiplyScalar(1.15), new THREE.Color(mood.ground).lerp(new THREE.Color(look.town), spot ? 0.6 : 0), mood.ambient * 1.2 * fill * open_); group.add(hemi);
  const lum = (c: THREE.Color): number => 0.3 * c.r + 0.6 * c.g + 0.1 * c.b, direct = lum(sun.color) * sun.intensity * dir.y, deep = clamp((0.94 * direct) / (direct + hemi.intensity * lum(hemi.color) + 1.3 * lum(new THREE.Color(mood.horizon)) + 0.05), 0, 0.86);
  // Under a roof the lamps pass overhead.
  const bulbs = roofs.length ? [0, 1].map(() => { const l = new THREE.PointLight(realm === "glacier" ? 0x9fe0ff : realm === "heights" ? 0xff9ad0 : 0xffcf94, 0, 26, 2); group.add(l); return l; }) : [];
  // Blades of grass, and things no bigger than a bush that stand about in small numbers. Full stands and tall trees stay.
  const small: THREE.Object3D[] = turf ? [turf.root] : []; group.traverse((o) => { const m = o as THREE.InstancedMesh; if (!m.isMesh || o.parent === turf?.root) return; const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere!.radius < 2.4 && (!m.isInstancedMesh || m.count < 100)) small.push(o); });
  const world: World = {
    group, mood, sun, day: 1, dark: deep, deep: beyond?.deep ?? null, pits, lamps: lampRowOf, crowd, side, venue, air, small,
    statue(parts) { if (real || kart || !venue || o.detail < 0.5) return; const s = venue.fair ? venue.fair.s + 160 : t.length * 0.06; let best: THREE.Vector3 | null = null; for (let q = 0; q < 60 && !best; q++) { const j = Math.floor(mod(s + q * 45, t.length) / t.ds) % t.n, sd = q % 2 ? 1 : -1, d = (sd > 0 ? t.wallR : t.wallL)[j]! + 78, x = t.px[j]! - t.tz[j]! * sd * d, z = t.pz[j]! + t.tx[j]! * sd * d; if (free(x, z, 60)) best = new THREE.Vector3(x, soil(x, z) + 34, z); } if (!best) return; statue = hologram(parts, best, uTime, keep); group.add(statue.root); },
    tint(a, b) { statue?.colours(a, b); },
    puddle(a, b) { uPatch.value.set(a, b); },
    zones(kind) { uZones.value = kind === "drs" ? 1 : kind === "surge" ? 2 : 0; },
    update(cam, focus, time) { uTime.value = time; crowd.update(cam); grove?.update(cam); turf?.update(cam); fields?.update(time, cam); afar?.update(time); distance?.update(time); if (statue) statue.root.rotation.y = time * 0.16; const N0 = crowd.near.value[0]!; V.copy(N0.w > 0 ? V.set(N0.x, N0.y, N0.z) : focus); /* On a phone nobody makes out a tent five hundred metres away, but it would have to be drawn. */ if (lean) for (const m of camps) { const b = m.geometry.boundingSphere ?? (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere!); m.visible = Math.hypot(b.center.x - cam.x, b.center.z - cam.z) < b.radius + 330; } side?.follow(V); air?.update(time, cam, focus); skyM.uniforms.uT!.value = time; sky.position.copy(cam); beyond?.update(time, cam); if (beyond?.deep) { const k = beyond.deep.k; this.day = 1 - 0.5 * k; hemi.intensity = mood.ambient * 1.2 * fill * open_ * (1 - 0.35 * k); sun.intensity = mood.keyI * (1 - dark * 0.3) * (1 - 0.82 * k); }
      if (roofs.length) { const [i, d] = nearest(cam.x, cam.z), [j] = nearest(focus.x, focus.z), k = d < 14 ? under(roofs, i * t.ds) : 0, c = under(roofs, j * t.ds), a = roofs[0]![0]; this.day = 1 - 0.82 * k; hemi.intensity = mood.ambient * 1.2 * fill * open_ * (1 - 0.75 * k); bulbs.forEach((l, q) => { const s = a + (Math.round((j * t.ds - a) / LAMP - 0.5) + 0.5 + (q ? Math.sign(mod((j * t.ds - a) / LAMP, 1) - 0.5) || 1 : 0)) * LAMP; at(t, s, 0, P); l.position.set(P.x, P.y + 5.2, P.z); l.intensity = (realm === "glacier" ? 34 : 95) * c; }); }
      // The shadows reach further ahead of the camera than behind it.
      const g = 112 / Math.max(1, o.shadows); V.set(focus.x - cam.x, 0, focus.z - cam.z); const l = V.length(); if (l > 0.5) V.multiplyScalar(Math.min(26, l * 6) / l); V.add(focus);
      // On a phone nothing that moves is in the shadow map. So it is only painted anew when the car has come a good way along.
      if (o.paint) { const c = 24; V.set(Math.round(V.x / c) * c, Math.round(V.y / 6) * 6, Math.round(V.z / c) * c); if (V.distanceToSquared(sun.target.position) > 1) { sun.target.position.copy(V); sun.position.copy(V).addScaledVector(dir, 210); o.paint.shadowMap.needsUpdate = true; } return; }
      V.x = Math.round(V.x / g) * g; V.z = Math.round(V.z / g) * g; sun.target.position.copy(V); sun.position.copy(V).addScaledVector(dir, 210); },
    lights(n) { park?.lights(n); lamps.forEach((m, i) => (n === -1 ? m.color.setRGB(0.2, 9, 0.8) : n > i ? m.color.setRGB(11, 0.25, 0.12) : m.color.setRGB(0.05, 0.01, 0.01))); },
    dispose() { for (const x of own) x.dispose(); group.traverse((q) => { if (q instanceof THREE.InstancedMesh) q.dispose(); }); },
  };
  return world;
}
/** A ball round some of the corners of a mesh. */
function sphere(pos: Float32Array, a: number, b: number): THREE.Sphere { const q = new THREE.Box3(), v = new THREE.Vector3(); for (let i = a; i < b; i++) q.expandByPoint(v.fromArray(pos, i * 3)); return q.getBoundingSphere(new THREE.Sphere()); }
