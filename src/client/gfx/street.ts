/**
 * What you see from the bedroom window: a street two floors down, the houses opposite, a side street that leads away into the rain, and the town behind.
 * It is all really there, once. When the room is built the street is photographed in three layers, near, middle and far. The window then looks at the photos, each at its own distance, so that they shift against each other as you move,
 * and a phone has no more to do than with a poster. Whoever comes back within the same hour gets the same photos.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp, lerp, rng, smooth } from "../../sim/math.ts";
import { lean } from "../path.ts";
import { drawn, tube } from "./bits.ts";
import { makeEnv, MOODS, skyMaterial, type Mood } from "./env.ts";
import { streetLamp } from "./lamps.ts";
import { sense, surround } from "./lean.ts";
import { Mirror } from "./mirror.ts";
import { breath, prepare, snap, tear } from "./photo.ts";
import { loadPictures } from "./pictures.ts";
import { PAL } from "./looks.ts";
import { CAR_PAINT, Heap, propMaterial, shapes } from "./props.ts";
import { type Building, FLATS, HOTEL, HOUSE, lookOf, OFFICE, type Place } from "./real.ts";
import { layers, std, type Stage } from "./shade.ts";
import { park, parked, yard } from "./streetcar.ts";
import { layOut, PATCH, TILE_GLSL, TILES } from "./tiles.ts";
import { buildTown } from "./town.ts";
import { hasTrees, LIME, plant } from "./trees.ts";

/** Height of the street, seen from the floor of the room. */ const Y = -3.4;
/** Where the camera stood. */ const EYE = new THREE.Vector3(-0.9, 1.45, -0.9);
/** What each photo shows: from left to right and from the bottom to the top, in metres at a distance of one metre, and dots for each of them. */ type Frame = [number, number, number, number, number];
const FAR: Frame = [-1.15, 0.8, -0.3, 0.75, 640], MID: Frame = [-1.1, 0.72, -0.62, 0.76, 1000], NEAR: Frame = [-0.95, 0.65, -0.7, 0.75, 520];
/** The front of the houses opposite, and the trees on this side. */ const FRONT = -16, TREES = -4.7;
/** The two lanes, and the places at which somebody driving by was photographed. */ const LANES = [-10.5, -8.3] as const, CAR = { from: -15, step: 6, n: 5, w: 0.3, h: 0.18 } as const;
export interface Outside { far: THREE.Texture; mid: THREE.Texture; near: THREE.Texture; /** Somebody driving by, seen at five places. */ car: THREE.Texture; day: number }

/** The weather over the street: it rains, more or less, whatever time it is. */
function weather(hour: number): { mood: Mood; day: number } {
  const day = smooth(6.2, 8.6, hour) * (1 - smooth(17.2, 19.8, hour)), low = clamp(1 - Math.min(Math.abs(hour - 7.2), Math.abs(hour - 18.6)) / 1.5, 0, 1), N = MOODS.rain, mix = (a: string, b: string, k: number): string => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;
  return { day, mood: { ...N, zenith: mix("#0b0f1d", "#5d7084", day), horizon: mix(mix("#2c2546", "#a9b4bf", day), "#c98a6c", low * 0.5), glow: mix("#6b4a78", "#e8ecf0", day), glowAt: -0.5, glowSize: 0.8, cloud: mix("#1d2234", "#a4aeb8", day), key: mix("#8fa6e0", "#f2f4f6", day), keyI: lerp(0.7, 2.6, day), keyEl: 0.9, keyAz: 2.6, ambient: lerp(0.5, 1.5, day), fog: mix("#171a2c", "#97a3ae", day), fogD: lerp(0.0052, 0.0062, day), stars: 0, clouds: 1, lights: 1 - 0.93 * day, exposure: 1 } };
}
/** One photo of what is visible, from the window. */
function shoot(r: THREE.WebGLRenderer, s: THREE.Scene, [x0, x1, y0, y1, px]: Frame, sharp: number, type: THREE.TextureDataType = THREE.HalfFloatType): THREE.Texture { const cam = new THREE.PerspectiveCamera(), n = 0.4; cam.position.copy(EYE); cam.updateMatrixWorld(); cam.projectionMatrix.makePerspective(x0 * n, x1 * n, y1 * n, y0 * n, n, 1400); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); if (lean) surround(r, s); return snap(r, s, cam, Math.round((x1 - x0) * px * sharp), Math.round((y1 - y0) * px * sharp), { type }); }

let last: { key: string; o: Promise<Outside> } | null = null;
/** `sign` is what the poster at the bus stop says: the number of somebody who races tonight, or nothing yet. */
export async function outside(r: THREE.WebGLRenderer, hour: number, sign: number | null): Promise<Outside> {
  const key = `${Math.round(hour * 1.5)} ${sign}`; if (last?.key === key) return last.o; const old = last?.o; last = { key, o: (async () => { await loadPictures(); if (old) { const o = await old; for (const t of [o.far, o.mid, o.near, o.car]) tear(t); } if (lean) layers(r); layOut(r); await breath(); return build(r, hour, sign); })() }; last.o.catch(() => { last = null; }); return last.o;
}
async function build(r: THREE.WebGLRenderer, hour: number, number: number | null): Promise<Outside> {
  const { mood, day } = weather(hour), s = new THREE.Scene(), own: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(x: T): T => { own.push(x); return x; }, night = mood.lights, q = rng(77), uTime = { value: 3 }, look = { ...lookOf("pau"), walls: ["#c9b79a", "#a9b0ae", "#c78f6b", "#d8cfbd", "#8f9aa6", "#b9a58c"], roofs: ["#4a3a34", "#3a3e46", "#5f3a2e"], shutters: 0.35, glass: 0.55, neon: 0.3, pitched: 0 };
  const env = keep(makeEnv(r, mood)); s.environment = env; s.fog = new THREE.FogExp2(new THREE.Color(mood.fog), mood.fogD); const layer = (): { g: THREE.Group; st: Stage } => { const g = new THREE.Group(); s.add(g); return { g, st: { uTime, keep, put: (x) => void g.add(x), add: (geo, m) => { keep(geo); keep(m); const x = new THREE.Mesh(geo, m); g.add(x); return x; } } }; }, far = layer(), mid = layer(), near = layer(), by = new THREE.Group(); s.add(by);
  const dir = new THREE.Vector3(Math.sin(mood.keyAz) * Math.cos(mood.keyEl), Math.sin(mood.keyEl), -Math.cos(mood.keyAz) * Math.cos(mood.keyEl)), sun = new THREE.DirectionalLight(mood.key, mood.keyI); sun.position.copy(dir).multiplyScalar(50); s.add(sun, new THREE.HemisphereLight(new THREE.Color(mood.horizon).lerp(new THREE.Color(mood.zenith), 0.5), new THREE.Color(night > 0.5 ? "#2b2018" : "#4a4844"), mood.ambient * 1.5));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(900, 32, 24)), keep(skyMaterial(mood))); (sky.material as THREE.ShaderMaterial).uniforms.uHolo!.value = 0; sky.position.copy(EYE); sky.renderOrder = -5; far.g.add(sky);
  /** Things of one colour, put together at the end. */ const bits = new Map<string, THREE.BufferGeometry[]>(), bit = (g: THREE.BufferGeometry, c: string): void => { const f = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(f.attributes)) if (k !== "position" && k !== "normal") f.deleteAttribute(k); (bits.get(c) ?? bits.set(c, []).get(c)!).push(f); }, box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string): void => bit(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
  /** A house from corner to corner, its front towards us. */
  const house = (x0: number, x1: number, z0: number, z1: number, h: number, style: number): Building => ({ p: Float32Array.from([x0, z1, x1, z1, x1, z0, x0, z0]), h, style, lift: 0 }), street = (b: Building[], st: Stage, away: number): void => buildTown({ buildings: b } as unknown as Place, look, () => Y, () => away, { ...st, mood: { ...mood, wet: false }, shadows: false, circuit: false, close: true });
  await breath();
  // --- Opposite: a row of houses, open for a side street ----------------------------------------------
  const row: Building[] = [], tops: { x: number; w: number; h: number }[] = []; for (const [from, to] of [[-52, -8.4], [-2.2, 46]] as const) for (let x: number = from; x < to - 3;) { const w = Math.min(to - x, 7.5 + q() * 5.5), h = 8.9 + Math.floor(q() * 3) * 2.9; row.push(house(x, x + w, FRONT, FRONT - 10.5, h, q() < 0.3 ? HOTEL : q() < 0.5 ? HOUSE : FLATS)); tops.push({ x, w, h }); x += w; }
  // Down the side street, on both sides, and one across its end.
  for (const sd of [-1, 1]) for (let z = -26.5; z > -92;) { const l = 9 + q() * 7, x = sd < 0 ? -8.4 : -2.2; row.push(house(Math.min(x, x + sd * 10), Math.max(x, x + sd * 10), z, z - l, 10 + Math.floor(q() * 4) * 2.9, FLATS)); z -= l; } row.push(house(-22, 12, -104, -116, 19, FLATS)); street(row, mid.st, 6);
  roofs(tops.filter((t) => Math.abs(t.x + 5) < 40), q, night, bit, box, mid.g, keep);
  await breath();
  // --- Down on the street: parked cars, bins, a bench ---------------------------------------------------
  { const H = new Heap(), S = shapes(), Yd = yard(), pick = (): string => CAR_PAINT[Math.floor(q() * CAR_PAINT.length)]!; let n = 0;
    for (const x of [-19.6, -13.2, 7.6]) park(Yd, [2, 0, 1][n++ % 3]!, x + q() * 0.5, Y + 0.02, -12.5, Math.PI / 2 + (q() < 0.3 ? Math.PI : 0), pick()); park(Yd, 3, 13.4, Y + 0.02, -12.4, Math.PI / 2, "#d9d9d4"); for (const x of [-9.4, 3.4]) park(Yd, x < 0 ? 1 : 2, x, Y + 0.02, -6.4, -Math.PI / 2, pick()); for (const [x, z] of [[-7.35, -31], [-7.35, -40], [-3.25, -35.5]] as const) park(Yd, Math.floor(q() * 3), x, Y + 0.02, z, 0, pick());
    // The one that sometimes stands there with its lamps on.
    park(Yd, 1, -5.45, Y + 0.02, -21.5, Math.PI, "#101116"); for (const m of parked(Yd, keep, 1.6)) mid.g.add(m);
    for (const [name, x, z, y] of [["bench", 5.1, -15.2, Math.PI], ["bin", 7.4, -15.2, 0], ["bin", -10.2, -15.2, 0]] as const) if (S[name]) H.stamp(S[name]!, x, Y + 0.14, z, y, {}); mid.g.add(new THREE.Mesh(keep(H.done()), keep(propMaterial({ uTime, lights: night }))));
    const D = yard(); park(D, 0, 0, 0, 0, Math.PI / 2, "#9aa0a8"); for (const m of parked(D, keep, 1.6)) by.add(m); }
  await breath(); stop(number, night, box, mid.g, keep);
  // --- Tarmac and pavements ----------------------------------------------------------------------------
  const walk = keep(std({ color: 0x8d8b86, roughness: 0.8 })); walk.onBeforeCompile = (h) => { Object.assign(h.uniforms, TILES); h.vertexShader = h.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=(modelMatrix*vec4(position,1.)).xyz;"); h.fragmentShader = h.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vP;\n${TILE_GLSL}`).replace("#include <color_fragment>", `vec2 p=vP.xz, c=fract(p/vec2(.62,.4)+vec2(floor(p.y/.4)*.5,0.)); vec2 e=min(c,1.-c)*vec2(.62,.4); float j=1.-smoothstep(.004,.012,min(e.x,e.y)); diffuseColor.rgb*=patchOf(uTarT,p,dFdx(p),dFdy(p),${PATCH.tar.toFixed(2)}).rgb*(.72+.3*fract(sin(dot(floor(p/vec2(.62,.4)+vec2(floor(p.y/.4)*.5,0.)),vec2(12.9,78.2)))*43758.5))*(1.-.6*j)*.42;`); };
  const slab = (x0: number, x1: number, z0: number, z1: number, h: number): void => { const g = keep(new THREE.BoxGeometry(x1 - x0, h, z1 - z0, lean ? 30 : 1, 1, lean ? 8 : 1).translate((x0 + x1) / 2, Y + h / 2, (z0 + z1) / 2)); mid.g.add(new THREE.Mesh(g, walk)); }; slab(-80, 80, -5.2, -2.3, 0.13); slab(-80, -8.4, FRONT, -13.6, 0.13); slab(-2.2, 80, FRONT, -13.6, 0.13);
  const wet = new Mirror(Y, 260, new THREE.MeshStandardMaterial({ color: 0x1c1d21, roughness: 0.5, metalness: 0, envMapIntensity: 0.7 }), lean ? 384 : 768); wet.mesh.position.set(0, Y, -60); mid.g.add(wet.mesh); const paint = keep(new THREE.MeshStandardMaterial({ color: 0x9a9890, roughness: 0.7 })); for (let x = -40; x < 40; x += 4.6) mid.g.add(new THREE.Mesh(keep(new THREE.PlaneGeometry(2.2, 0.11).rotateX(-Math.PI / 2).translate(x, Y + 0.012, -9.45)), paint)); for (let i = 0; i < 9; i++) mid.g.add(new THREE.Mesh(keep(new THREE.PlaneGeometry(0.42, 2.8).rotateX(-Math.PI / 2).translate(-8 + i * 0.72, Y + 0.012, -15.3)), paint));
  // --- Lamps: the post, the light on the ground, the glow in the rain -------------------------------------
  { const [metal, lens] = streetLamp().map(keep) as [THREE.BufferGeometry, THREE.BufferGeometry], steel = keep(std({ color: 0x2c3036, metalness: 0.6, roughness: 0.5 })), warm = new THREE.Color("#ffb060"), glass = keep(new THREE.MeshBasicMaterial({ color: warm.clone().multiplyScalar(0.4 + 9 * night) })), halo = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { c: { value: warm.clone().multiplyScalar(night) } }, vertexShader: "varying vec2 v; void main(){ v=uv*2.-1.; vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.); p.xy+=position.xy; gl_Position=projectionMatrix*p; }", fragmentShader: "varying vec2 v; uniform vec3 c; void main(){ float d=dot(v,v); if(d>1.) discard; float e=1.-d; gl_FragColor=vec4(c*(exp(-d*34.)*1.6+e*e*e*.20),0.); }" }));
    const pool = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { c: { value: warm.clone().multiplyScalar(0.115 * night) } }, vertexShader: "varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying vec2 v; uniform vec3 c; void main(){ float d=dot(v,v); gl_FragColor=vec4(c*max(0.,exp(-d*4.2)-.015),0.); }" }));
    const at = (l: { g: THREE.Group }, x: number, z: number, turn: number): void => { const p = new THREE.Group(); p.position.set(x, Y, z); p.rotation.y = turn; p.add(new THREE.Mesh(metal, steel), new THREE.Mesh(lens, glass)); l.g.add(p); const h = new THREE.Mesh(keep(new THREE.PlaneGeometry(9, 9)), halo), c = Math.cos(turn), k = Math.sin(turn); h.position.set(x + k * 2.62, Y + 9.05, z + c * 2.62); l.g.add(h); const g = new THREE.Mesh(keep(new THREE.PlaneGeometry(17, 13).rotateX(-Math.PI / 2)), pool); g.position.set(x + k * 2.6, Y + 0.02, z + c * 2.6); mid.g.add(g); };
    for (const x of [-30, -12.6, 8.6, 24]) at(mid, x, -13.9, 0); for (const z of [-34, -58, -82]) at(mid, -8.0, z, Math.PI / 2); at(near, 1.35, -5.0, Math.PI); }
  for (const [c, l] of bits) mid.g.add(new THREE.Mesh(keep(mergeGeometries(l)!), keep(std({ color: c, roughness: 0.75 })))), l.forEach((g) => g.dispose());
  // --- The names over two shops, and a sign on a roof that has lost a letter -------------------------------
  { const sign = (t: string, w: number, h: number, x: number, y: number, z: number, col: string, k: number, dead = -1): void => { const c = document.createElement("canvas"); c.width = 1024; c.height = Math.round((1024 * h) / w); const e = c.getContext("2d")!; e.font = `italic 900 ${c.height * 0.78}px "Archivo Variable", sans-serif`; e.textBaseline = "middle"; const L = [...t], W = L.map((l) => e.measureText(l).width), all = W.reduce((a, b) => a + b, 0), f = Math.min(1, 980 / all); e.setTransform(f, 0, 0, 1, (1024 - all * f) / 2, 0); let X = 0; L.forEach((l, i) => { e.fillStyle = i === dead ? "rgba(255,255,255,.10)" : "#fff"; e.fillText(l, X, c.height * 0.54); X += W[i]!; }); const tx = keep(new THREE.CanvasTexture(c)), m = keep(new THREE.MeshBasicMaterial({ map: tx, transparent: true, color: new THREE.Color(col).multiplyScalar(k * (0.25 + 1.5 * night)) })), q2 = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), m); q2.position.set(x, y, z); mid.g.add(q2); };
    // It stands on the highest roof you can see from here.
    const t = tops.filter((v) => v.x > -20 && v.x + v.w < 8).sort((a, b) => b.h - a.h)[0]!, sx = t.x + t.w / 2, w = Math.min(7.4, t.w - 0.8), y = Y + t.h + 3.4; sign("NORRLYS", w, w * 0.18, sx, y, FRONT - 2.3, "#75e8f1", 1.5, 4); sign("Bakery", 1.9, 0.42, -0.95, Y + 2.56, FRONT + 0.06, "#7a3d12", 1.4); sign("Late Shop", 2.3, 0.4, -10.4, Y + 2.56, FRONT + 0.06, "#dffbe8", 1.1); }
  await breath();
  // --- The town behind -----------------------------------------------------------------------------------
  { const B: Building[] = []; for (let i = 0; i < 70; i++) { const z = -70 - q() * 190, x = (q() - 0.5) * 2.6 * -z, w = 13 + q() * 16; B.push(house(x, x + w, z, z - 14, 17 + q() * 17 + Math.max(0, -z - 130) * 0.06, q() < 0.4 ? OFFICE : FLATS)); } for (let i = 0; i < 46; i++) { const z = -330 - q() * 420, x = (q() - 0.5) * 2.5 * -z, w = 20 + q() * 26; B.push(house(x, x + w, z, z - 24, 40 + q() ** 2 * 150, OFFICE)); } street(B, far.st, 90);
    // Red lamps on a crane that never moves.
    const steel = keep(std({ color: 0x8a7a2a, roughness: 0.7 })), bar = (w: number, h: number, x: number, y: number): void => { far.g.add(new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, 0.7).translate(x, y, -168)), steel)); }; bar(0.8, 62, -31, Y + 31); bar(54, 0.7, -20, Y + 60); bar(0.5, 8, -31, Y + 65); for (const e of [-1, 1]) far.g.add(new THREE.Mesh(keep(tube([[-31, Y + 69, -168], [-31 + e * (e > 0 ? 30 : 14), Y + 60.4, -168]], 0.09, 4, false, 4)), steel)); const red = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(5 * (0.2 + night), 0.12, 0.06) })); for (const [x, y] of [[-31, 69.4], [6.6, 60.8], [-46.6, 60.8]] as const) far.g.add(new THREE.Mesh(keep(new THREE.SphereGeometry(0.6, 8, 6).translate(x, Y + y, -167.4)), red)); }
  await breath();
  // --- A tree on this side holds a branch in front of the window ---------------------------------------------
  if (hasTrees()) { const list = [{ x: -5.7, z: TREES, w: 6.2, h: 8.6, kind: LIME }, { x: 5.6, z: TREES, w: 6.0, h: 8.0, kind: LIME }].map((t, i) => ({ ...t, y: Y, turn: i * 2.1 + 0.4, tone: lerp(0.5, 1, day), dry: 0.1 })); plant(list, { ...near.st, detail: 1, shadows: false, lights: night, tint: "#c8d0a8" })?.update(EYE); }
  // --- The photos -----------------------------------------------------------------------------------------
  const sharp = lean ? 0.55 : 1, wide = new THREE.PerspectiveCamera(100, 1.36, 0.4, 1400), all = [far.g, mid.g, near.g, by], show = (...g: THREE.Group[]): void => { for (const l of all) l.visible = g.includes(l); }; wide.position.copy(EYE); wide.updateMatrixWorld();
  await prepare(r, s, wide); await sense(r, env); show(far.g, mid.g); if (lean) surround(r, s); wet.render(r, s, wide, 1.15); await breath(); show(far.g); const tF = shoot(r, s, FAR, sharp); await breath(); show(mid.g); const tM = shoot(r, s, MID, sharp); await breath(); (s.fog as THREE.FogExp2).density *= 0.3; show(near.g); const tN = shoot(r, s, NEAR, sharp); await breath();
  // Somebody driving by: five looks at the same car, side by side in one picture, each from where the window would see it.
  const cars = Array.from({ length: CAR.n }, (_, i) => { const g = new THREE.Group(); for (const m of by.children as THREE.Mesh[]) g.add(new THREE.Mesh(m.geometry, m.material)); g.position.set(CAR.from + i * CAR.step, Y + 0.02, LANES[0]); return g; }); by.clear(); by.add(...cars); show(by); const tC = strip(r, s, cars, sharp);
  wet.dispose(); for (const x of own) x.dispose(); s.traverse((x) => { if (x instanceof THREE.InstancedMesh) x.dispose(); }); return { day, far: tF, mid: tM, near: tN, car: tC };
}
/** The middle of a car on the far lane, as the window sees it. */
const middle = (x: number): [number, number] => { const d = EYE.z - LANES[0]; return [(x - EYE.x) / d, (Y + 0.7 - EYE.y) / d]; };
function strip(r: THREE.WebGLRenderer, s: THREE.Scene, cars: THREE.Group[], sharp: number): THREE.Texture {
  // Five cameras in one picture: each car is moved to where its cell is. The bending of the view does that, not the car.
  const W = Math.round(440 * sharp), shots = cars.map((c, i) => { cars.forEach((q) => { q.visible = q === c; }); const [x, y] = middle(CAR.from + i * CAR.step); return shoot(r, s, [x - CAR.w, x + CAR.w, y - CAR.h, y + CAR.h, W / CAR.w / 2], 1, THREE.UnsignedByteType); });
  const page = new THREE.Scene(), m = shots.map((t, i) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(i + 0.5, 0.5, 0), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, blending: THREE.NoBlending })); page.add(q); return q; }), t = snap(r, page, new THREE.OrthographicCamera(0, CAR.n, 1, 0, -1, 1), W * CAR.n, Math.round((W * CAR.h) / CAR.w)); for (const q of m) { q.geometry.dispose(); q.material.dispose(); } shots.forEach(tear); return t;
}

type Box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => void;
/** Tiles, dormers with somebody still awake, chimneys, gutters, aerials. */
function roofs(tops: { x: number; w: number; h: number }[], q: () => number, night: number, bit: (g: THREE.BufferGeometry, c: string) => void, box: Box, to: THREE.Group, keep: <T extends { dispose(): void }>(x: T) => T): void {
  const tile = keep(drawn(256, 256, (c) => { for (let y = 0; y < 8; y++) for (let x = -1; x < 8; x++) { const v = 150 + q() * 70; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(x * 32 + (y % 2) * 16, y * 32, 31, 32); const g = c.createLinearGradient(0, y * 32, 0, y * 32 + 32); g.addColorStop(0, "rgba(0,0,0,.55)"); g.addColorStop(0.25, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(x * 32 + (y % 2) * 16, y * 32, 31, 32); } })), lit = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffc27a").multiplyScalar(0.25 + 0.85 * night) })), dark = keep(new THREE.MeshStandardMaterial({ color: 0x10151b, roughness: 0.08 })); tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  const skins = ["#6b4a3c", "#4b5058", "#7a4a38", "#5a5350"].map((c) => keep(new THREE.MeshStandardMaterial({ color: c, map: tile, roughness: 0.42, side: THREE.DoubleSide }))), RISE = 2.9, DEEP = 3.3; let n = 0;
  for (const t of tops) {
    const y = Y + t.h, z = FRONT + 0.3, a = t.x, b = t.x + t.w, S = Math.hypot(RISE, DEEP) / 1.6, U = t.w / 1.6, g = keep(new THREE.BufferGeometry()), skinOf = skins[n++ % 4]!; g.setAttribute("position", new THREE.Float32BufferAttribute([a, y - 0.05, z, b, y - 0.05, z, b, y + RISE, z - DEEP, a, y + RISE, z - DEEP], 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, U, 0, U, S, 0, S], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); to.add(new THREE.Mesh(g, skinOf));
    for (const x of [a, b]) { const f = new THREE.BufferGeometry(); f.setAttribute("position", new THREE.Float32BufferAttribute([x, y, z - 0.3, x, y + RISE, z - DEEP, x, y, z - 7, x, y, z - 0.3, x, y, z - 7, x, y + RISE, z - DEEP], 3)); f.computeVertexNormals(); bit(f, "#8a7f70"); } box(t.w, 0.12, 0.16, t.x + t.w / 2, y - 0.03, z + 0.06, "#565a60"); box(0.1, t.h - 0.3, 0.1, t.x + 0.14, Y + t.h / 2, FRONT + 0.08, "#4a4d52");
    const d = Math.max(1, Math.floor(t.w / 3.4)); for (let i = 0; i < d; i++) { if (q() < 0.25) continue; const x = t.x + ((i + 0.5) / d) * t.w, on = q() < 0.18 + 0.32 * night; box(1.34, 1.5, 1.9, x, y + 1.02, z - 1.75, "#b5aea2"); box(1.56, 0.1, 2.2, x, y + 1.82, z - 1.7, "#3d4048"); const p = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.92, 1.06)), on ? lit : dark); p.position.set(x, y + 1.02, z - 0.785); to.add(p); box(0.05, 1.06, 0.03, x, y + 1.02, z - 0.78, "#d9d5cc"); box(0.92, 0.05, 0.03, x, y + 1.2, z - 0.78, "#d9d5cc"); }
    for (let i = 0; i < 1 + q() * 1.6; i++) { const x = t.x + 0.8 + q() * (t.w - 1.6), h = y + RISE; box(1.15, 1.7, 0.6, x, h + 0.45, z - DEEP - 0.1, ["#7a4634", "#6b5a4e", "#584038"][Math.floor(q() * 3)]!); box(1.27, 0.12, 0.72, x, h + 1.3, z - DEEP - 0.1, "#8d8a84"); for (const e of [-0.32, 0, 0.32]) bit(new THREE.CylinderGeometry(0.1, 0.12, 0.42, 10).translate(x + e, h + 1.55, z - DEEP - 0.1), "#9a5b40"); }
    if (q() < 0.55) { const x = t.x + 1 + q() * (t.w - 2), h = y + RISE; box(0.04, 2.2, 0.04, x, h + 1.0, z - DEEP, "#3a3d42"); for (let i = 0; i < 5; i++) box(0.95 - i * 0.14, 0.022, 0.022, x, h + 1.45 + i * 0.15, z - DEEP, "#3a3d42"); }
  }
}
/** The bus stop. Behind the glass hangs a poster, and it isn't about perfume. */
function stop(number: number | null, night: number, box: Box, to: THREE.Group, keep: <T extends { dispose(): void }>(x: T) => T): void {
  const x = 2.05, z = -14.75, h = Y + 0.13, W = 3.6, c = "#23262c"; for (const [a, b] of [[-W / 2, 0.55], [W / 2, 0.55], [-W / 2, -0.55], [W / 2, -0.55]] as const) box(0.07, 2.35, 0.07, x + a, h + 1.17, z + b, c); box(W + 0.4, 0.09, 1.5, x, h + 2.4, z, c); box(W - 1.6, 0.05, 0.36, x + 0.7, h + 0.48, z - 0.25, "#7a5a3a");
  const glass = keep(new THREE.MeshStandardMaterial({ color: 0x9fb4bf, roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false })), pane2 = (w: number, k: number, turn: number, px: number, pz: number): void => { const q = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, k)), glass); q.position.set(px, h + 1.25, pz); q.rotation.y = turn; to.add(q); }; pane2(W - 1.5, 1.9, 0, x + 0.7, z - 0.55); pane2(1.05, 1.9, Math.PI / 2, x + W / 2, z);
  const art = keep(drawn(400, 580, (e) => { const g = e.createLinearGradient(0, 0, 0, 580); g.addColorStop(0, "#141724"); g.addColorStop(1, "#0a0b11"); e.fillStyle = g; e.fillRect(0, 0, 400, 580); [PAL.yellow, PAL.cyan, PAL.pink].forEach((k, i) => { e.fillStyle = k; e.save(); e.transform(1, 0, -0.5, 1, 0, 0); e.fillRect(-60 + (number === null ? 0 : 300), 372 + i * 34, 500, 21); e.restore(); }); e.fillStyle = "#f3f0ea"; e.textAlign = "center"; e.textBaseline = "alphabetic"; e.font = 'italic 900 76px "Archivo Variable", sans-serif'; const big = number === null ? "SRL" : String(number); if (number !== null) e.fillText("SRL", 200, 92); e.font = `italic 900 ${number === null ? 188 : 300}px "Archivo Variable", sans-serif`; e.fillText(big, 192, number === null ? 268 : 340, 370); e.font = '900 58px "Archivo Variable", sans-serif'; e.fillText(number === null ? "ONE SEAT" : "TONIGHT", 200, 546, 360); }));
  box(1.3, 1.9, 0.12, x - 1.15, h + 1.28, z - 0.55, c); const p = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.18, 1.74)), keep(new THREE.MeshBasicMaterial({ map: art, color: new THREE.Color(1, 1, 1).multiplyScalar(0.9 + 0.9 * night) }))); p.position.set(x - 1.15, h + 1.28, z - 0.48); to.add(p);
  // The pole with the timetable that nobody believes.
  box(0.07, 2.9, 0.07, x + 2.7, h + 1.45, z + 0.6, c); box(0.62, 0.5, 0.05, x + 2.7, h + 2.75, z + 0.6, "#e8c332"); box(0.42, 0.6, 0.05, x + 2.7, h + 1.45, z + 0.6, "#dcdad4");
}

const HASH = "float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }";
/** The pane: photos behind, rain in front. `d` how light it is outside, `e` how much of the pane shines by itself, `car` whether somebody stands in the side street with the lamps on, `by` who is driving past: where, on which lane, and whether at all. */
export function pane(): THREE.ShaderMaterial {
  const blank = new THREE.DataTexture(new Uint8Array([6, 8, 14, 0]), 1, 1), f = (v: number): string => v.toFixed(3), span = (F: Frame): string => `vec4(${F.slice(0, 4).map((v) => f(v)).join(",")})`, d0 = EYE.z - LANES[0]; blank.needsUpdate = true;
  return new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, d: { value: 0 }, e: { value: 0 }, car: { value: 0 }, on: { value: 0 }, by: { value: new THREE.Vector3() }, tF: { value: blank }, tM: { value: blank }, tN: { value: blank }, tC: { value: blank } },
    vertexShader: "varying vec3 vW; varying vec2 vU; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: /* glsl */ `varying vec3 vW; varying vec2 vU; uniform float t,d,e,car,on; uniform vec3 by; uniform sampler2D tF,tM,tN,tC; ${HASH}
const vec3 E=vec3(${EYE.toArray().map(f).join(",")}); vec2 seen(vec3 q, vec4 F){ return (q.xy/-q.z-F.xz)/(F.yw-F.xz); }
// Drops that sit, and drops that run and leave a wet line behind. xy: which way they bend the light, z: how wet it is.
vec3 sits(vec2 p, float k){ p*=k; vec2 i=floor(p), f=fract(p)-.5; float r=h(i+k), s=h(i+7.3), life=fract(t*.045*(.5+s)+s*7.); vec2 c=(vec2(h(i+1.7),h(i+3.1))-.5)*.55; vec2 v=f-c; float R=(.10+.24*r*r)*step(.42,s)*smoothstep(0.,.06,life)*(1.-smoothstep(.82,1.,life)); if(R<.01) return vec3(0.); float m=1.-smoothstep(R*.62,R,length(v*vec2(1.,.86))); return vec3(v/R*m,m); }
vec3 runs(vec2 p, float k){ vec2 g=vec2(k,k*.21); vec2 q=p*g; float col=floor(q.x), a=h(vec2(col,k)); q.y+=t*(.05+.09*a)+a*13.; vec2 i=floor(q), f=fract(q); float b=h(i+k), on_=step(.52,b), y=.5+.34*sin(t*(.21+.3*b)+b*40.)*cos(t*.13+b*9.), x=.5+(h(i+5.)-.5)*.5+.05*sin(f.y*21.+b*30.); vec2 v=(f-vec2(x,1.-y))/g*k; float R=.10+.09*b, m=(1.-smoothstep(R*.5,R,length(v*vec2(1.,.8))))*on_; float w=(1.-smoothstep(.02,.055,abs(f.x-x)))*smoothstep(1.-y,1.-y+.06,f.y)*(1.-smoothstep(.35,1.,f.y))*on_; float bead=(1.-smoothstep(.02,.05,length(vec2(f.x-x,(fract(f.y*7.)-.5)*.62))))*w; return vec3(v/R*m+vec2((f.x-x)*9.*w,0.)*.35,max(m,max(w*.62,bead))); }
void main(){
  vec2 p=vU*vec2(1.2,1.15); vec3 a=sits(p,34.), b=runs(p,11.); ${lean ? "" : "vec3 a2=sits(p+5.1,71.), b2=runs(p+3.7,17.); a+=a2*.8*(1.-a.z); b+=b2*.8*(1.-b.z);"} vec3 w=a*(1.-b.z)+b; float wet=clamp(w.z,0.,1.);
  // Close to the glass you see the street, from the bed you see the rain. The rim of the pane is misted up.
  float back=distance(cameraPosition,vW), mist=mix(${lean ? ".2" : ".9"}+1.1*smoothstep(1.2,3.2,back),.0,wet)+1.3*(1.-smoothstep(0.,.16,min(min(vU.x,1.-vU.x),min(vU.y,1.-vU.y)))); vec3 r=normalize(vW-cameraPosition); r.xy-=w.xy*.17;
  // Far away only the direction counts, the houses stand on a plane, the street lies below, and the trees stand in front.
  vec3 c=textureLod(tF,seen(r,${span(FAR)}),mist).rgb; float tm=(${FRONT.toFixed(1)}-vW.z)/r.z; if(r.y<0.) tm=min(tm,(${Y.toFixed(1)}-vW.y)/r.y); vec4 m=textureLod(tM,seen(vW+r*tm-E,${span(MID)}),mist); c=c*(1.-m.a)+m.rgb;
  // Somebody drives past. The far lane goes to the left, the near one to the right.
  if(by.z>0.){ float L=by.y, z=mix(${f(LANES[0])},${f(LANES[1])},L), D=E.z-z, S=L<.5?1.:-1., X=L<.5?by.x:2.*E.x-by.x, F=clamp((X-(${f(CAR.from)}))/${f(CAR.step)},0.,${f(CAR.n - 1)}), i=min(floor(F),${f(CAR.n - 2)}); vec3 g=vW+r*((z-vW.z)/r.z)-E; vec2 k=g.xy/D, k0=vec2(by.x-E.x,${f(Y + 0.7 - EYE.y)})/D, o=(k-k0)*vec2(S,1.)*D/${f(d0)};
    vec3 q=vW+r*((${Y.toFixed(1)}-vW.y)/min(r.y,-1e-3)); float ahead=clamp((by.x-q.x)*S-2.,-40.,40.), lit=mix(1.,.16,d), low=step(r.y,-.08); if(low>0.) c+=vec3(1.,.88,.66)*lit*.55*smoothstep(0.,1.6,ahead)*exp(-max(0.,ahead)*.24)*exp(-(q.z-z)*(q.z-z)/(.5+.22*max(0.,ahead)))+vec3(.9,.04,.02)*lit*.25*smoothstep(-3.6,-4.6,ahead)*exp(min(0.,ahead+4.)*.5)*exp(-(q.z-z)*(q.z-z)); if(low>0.) c*=1.-.55*exp(-pow(min(4.,abs(q.x-by.x)/2.3),4.)-pow(min(4.,abs(q.z-z)/1.05),4.));
    if(abs(o.x)<${f(CAR.w)}&&abs(o.y)<${f(CAR.h)}){ vec2 u=o/vec2(${f(CAR.w)},${f(CAR.h)})*.5+.5; u.x=clamp(u.x,.01,.99); vec4 s=mix(textureLod(tC,vec2((u.x+i)/${f(CAR.n)},u.y),mist),textureLod(tC,vec2((u.x+i+1.)/${f(CAR.n)},u.y),mist),smoothstep(.25,.75,F-i)); c=c*(1.-s.a)+s.rgb; }
    for(int j=0;j<2;j++){ vec2 v=k-vec2(by.x-E.x-S*2.05,${f(Y + 0.62 - EYE.y)}+(float(j)-.5)*.62*.6)/D; c+=vec3(1.,.93,.8)*lit*(.6*exp(-dot(v,v)*5200.)+.10*exp(-dot(v,v)*380.)); v.x-=S*4.05/D; c+=vec3(1.,.07,.03)*lit*(.5*exp(-dot(v,v)*6000.)+.05*exp(-dot(v,v)*500.)); } }
  float tn=(${TREES.toFixed(1)}-vW.z)/r.z; vec3 n=vW+r*tn; n.x+=sin(t*1.1+n.y*.8)*.014*max(0.,n.y+2.); vec4 z=textureLod(tN,seen(n-E,${span(NEAR)}),mist+.4); c=c*(1.-z.a)+z.rgb; c*=1.+.45*d; if(on<1.) c=mix(mix(vec3(.03,.032,.07),vec3(.8,.9,1.),d)*(.7+.5*vU.y),c,on);
  // Somebody stands in the side street and looks up here.
  if(car>.001){ vec3 k=vW+r*((-19.1-vW.z)/r.z); for(int i=0;i<2;i++){ vec2 v=k.xy-vec2(-6.05+float(i)*1.2,${(Y + 0.62).toFixed(2)}); float q=dot(v,v); c+=vec3(1.,.93,.78)*car*(.030/(q+.0045)*.5+exp(-abs(v.y)*11.)*exp(-abs(v.x)*1.5)*.7); } c+=vec3(1.,.85,.62)*car*.12*exp(-abs(k.y+${(-Y - 0.6).toFixed(1)})*.6)*exp(-abs(k.x+5.4)*.42); }
  // The sky in the drops, and the pane itself.
  c+=wet*(mix(vec3(.012,.016,.03),vec3(.22,.25,.28),d)*(1.-.6*smoothstep(-.6,.5,w.y))); c+=vec3(.46,.91,.95)*e; gl_FragColor=vec4(c,1.);
}` });
}
/** The light of a car that drives past below comes in through the window and wanders over the ceiling, against its direction. */
export function sweep(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.58, 3.1).rotateX(Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { by: { value: new THREE.Vector3() }, k: { value: 0 } }, vertexShader: "varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }", fragmentShader: `varying vec3 vW; uniform vec3 by; uniform float k; float edge(float a, float b, float x, float s){ return smoothstep(a-s,a+s,x)*(1.-smoothstep(b-s,b+s,x)); } void main(){ vec3 S=vec3(by.x+(by.y<.5?-6.:6.),${f3(Y + 0.4)},mix(${f3(LANES[0])},${f3(LANES[1])},by.y)), q=mix(S,vW,(-2.2-S.z)/(vW.z-S.z)); float l=edge(-1.53,-.37,q.x,.05)*(1.-.8*edge(-.98,-.92,q.x,.03))*edge(.97,2.08,q.y,.06); gl_FragColor=vec4(vec3(1.,.86,.62)*l*k*exp(-abs(by.x+1.)*.14),1.); }` })); m.position.set(0, 2.594, -0.62); m.visible = false; m.frustumCulled = false; return m;
}
const f3 = (v: number): string => v.toFixed(3);
