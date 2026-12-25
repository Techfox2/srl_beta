/** Track viewer: /dev.html?track=fernhallow-park&s=100&d=0&h=1.4&car=gt&back=8. With pit=1, s and d count along and across the pit lane. */
import * as THREE from "three";
import { getLine, getTrack } from "../sim/catalog.ts";
import { leagueField } from "../sim/career.ts";
import { mod } from "../sim/math.ts";
import { boxU } from "../sim/pit.ts";
import { findZones } from "../sim/special.ts";
import { buildTrack, type Realm, at, type TimeOfDay } from "../sim/track.ts";
import { specOf } from "../sim/cars.ts";
import { KART_TRACK } from "../sim/kart.ts";
import { createVehicle, place, stepVehicle, noControls, FULL_ASSISTS } from "../sim/vehicle.ts";
import { loadCar } from "./gfx/carfile.ts";
import { airOf, loadPlace } from "./gfx/real.ts";
import { Fleet, newPose, poseFrom } from "./gfx/fleet.ts";
import { makeEnv, MOODS } from "./gfx/env.ts";
import { aiLook } from "./gfx/looks.ts";
import { Post } from "./gfx/post.ts";
import { buildWorld } from "./gfx/world.ts";
const q = new URLSearchParams(location.search), n = (k: string, d: number) => Number(q.get(k) ?? d);
const r = new THREE.WebGLRenderer(); r.setSize(innerWidth, innerHeight); document.body.append(r.domElement); r.shadowMap.enabled = true;
/* realm=fjord: the same road in another world. */ const own = getTrack(q.get("track") === "karting" ? KART_TRACK : q.get("track")!), t = q.get("realm") ? buildTrack({ ...own.spec, id: "elsewhere", theme: { time: "night", setting: "void", realm: q.get("realm") as Realm } }) : own, car = q.get("car") ?? "gt"; await loadPlace(t.spec.id); const mood = airOf(MOODS[(q.get("time") as TimeOfDay) ?? t.spec.theme.time], t.spec.id, t.spec.theme.realm);
const s = new THREE.Scene(); s.environment = makeEnv(r, mood); s.fog = new THREE.FogExp2(new THREE.Color(mood.fog), mood.fogD);
const t0 = performance.now(), field = leagueField(3, 0, 1, 0, { name: "Leo Brandt", num: 21 }, 1), P0 = q.get("pit") ? t.pit : null;
const teams = field.map((e, i) => ({ look: aiLook(i + 3, e.num), name: e.name }));
/** Along and across the lane instead of the road. */
const spot = (s: number, d: number, o: Parameters<typeof at>[3]) => (P0 ? at(t, P0.s0 + s, P0.side * (t.hw[mod(Math.round((P0.s0 + s) / t.ds), t.n)]! + d), o) : at(t, s, d, o));
const w = buildWorld(t, { mood, detail: n("detail", 0.7), line: getLine(t, car), zones: findZones(t), shadows: n("shadows", 2048), teams }); s.add(w.group); r.shadowMap.enabled = n("shadows", 1) > 0; if (q.get("zones")) w.zones(q.get("zones")!); w.lights(n("lights", 0));
console.info("world ms", performance.now() - t0);
await loadCar(car); const cars = n("n", 3), f = new Fleet(car, Array.from({ length: cars }, (_, i) => teams[i % 21]!.look), true, n("lod", 1)); s.add(f.root); const poses: ReturnType<typeof newPose>[] = [];
for (let i = 0; i < cars; i++) { const v = createVehicle(specOf(car)!), p = newPose(); const pos = n("s", 100) + i * 7; if (P0) { const u = boxU(P0, i), s1 = P0.s0 + u; place(v, t, s1, P0.side * (t.hw[mod(Math.round(s1 / t.ds), t.n)]! + P0.box), 0); w.pits?.lamp(i, 1 + (i % 2)); } else place(v, t, pos, i ? (i % 2 ? 2.6 : -2.6) : 0, 0); for (let k = 0; k < 240; k++) stepVehicle(v, t, { ...noControls(), brake: 1 }, FULL_ASSISTS); poseFrom(v, p, 0); p.om.fill(120); poses.push(p); }
/** Wheels follow the level of detail the body had in the last frame. */
const dress = () => { poses.forEach((p, i) => { const L = w.lamps, s1 = n("s", 100) + i * 7; if (L) f.lamps(i, (a, b) => L.near(s1, a, b), L.colour, i === 0); f.update(i, p, 1); }); f.flush(); }; dress();
if (q.get("statue")) { const L = f.shape.lods[1]!; w.statue([L.paint, L.trim]); }
const cam = new THREE.PerspectiveCamera(n("fov", 62), innerWidth / innerHeight, 0.1, 40000), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
if (n("guide", -1) >= 0) w.pits?.guide(0, n("guide", 0), 1);
spot(n("s", 100) - n("back", 6.5), n("d", 0), P); cam.position.set(P.x, P.y + n("h", 1.9), P.z); spot(n("s", 100) + n("fwd", 12), n("ld", 0), P); cam.lookAt(P.x, P.y + n("lh", 0.8), P.z);
// at=camps.0&far=30&turn=40&h=8 : from outside, `far` metres away from the first camp, seen from the road's side.
if (q.get("at")) { const [k, i] = q.get("at")!.split("."), l = (w.venue as unknown as Record<string, unknown>)[k!], o = (Array.isArray(l) ? l[Number(i ?? 0)] : l) as { x: number; z: number; yaw: number; s: number } | number | undefined; if (typeof o === "number") { at(t, o - n("far", 30), n("d", 0), P); cam.position.set(P.x, P.y + n("h", 1.6), P.z); at(t, o, n("ld", 0), P); cam.lookAt(P.x, P.y + n("lh", 5), P.z); } else if (o) { const a = o.yaw + Math.PI + (n("turn", 0) * Math.PI) / 180, f = n("far", 14); at(t, o.s, 0, P); const y = P.y; cam.position.set(o.x + Math.sin(a) * f, y + n("h", 1.6), o.z + Math.cos(a) * f); cam.lookAt(o.x, y + n("lh", 1.4), o.z); w.crowd.near.value[0]!.set(cam.position.x, y, cam.position.z, 0.9); } if (q.get("sig")) w.venue!.posts.forEach((_, j) => w.side!.signals.show(j, n("sig", 0))); }
if (q.get("top")) { const b = t.bounds; cam.position.set((b.minX + b.maxX) / 2, n("top", 900), (b.minZ + b.maxZ) / 2 + n("tz", 400)); cam.lookAt((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2); }
const post = new Post(r); post.size(innerWidth, innerHeight); post.state.exposure = mood.exposure * n("exp", 1); post.state.splash = n("splash", 0); post.state.glitch = n("glitch", 0);
{ const run = n("run", 1.3); if (q.get("rockets")) { w.update(cam.position, new THREE.Vector3(P.x, P.y, P.z), 0); w.air?.rockets(30); } for (let k = 0; k <= run; k += 0.1) w.update(cam.position, new THREE.Vector3(P.x, P.y, P.z), k); } s.environmentIntensity = w.day;
if (q.get("look")) { cam.position.y = P.y + n("h", 30); const a = (n("look", 0) * Math.PI) / 180; cam.lookAt(cam.position.x + Math.sin(a), cam.position.y + n("tilt", -0.06), cam.position.z - Math.cos(a)); }
cam.updateMatrixWorld(); post.render(s, cam, 1.2, 1 / 60);
if (q.get("move")) { const d = new THREE.Vector3(); cam.getWorldDirection(d); cam.position.addScaledVector(d, n("move", 1)); cam.updateMatrixWorld(); }
dress(); r.info.autoReset = false; r.info.reset(); post.render(s, cam, 1.3, 1 / 60);
console.info("calls", r.info.render.calls, "tris", r.info.render.triangles);
if (q.get("stat")) { const L: [number, string][] = []; s.traverseVisible((o) => { const m = o as THREE.InstancedMesh, g = m.geometry; if (!m.isMesh || !g) return; const k = (g.drawRange.count < 1e9 ? g.drawRange.count : (g.index?.count ?? g.attributes.position?.count ?? 0)) / 3; let c = m.isInstancedMesh ? m.count : 1; if (m.frustumCulled) { cam.updateMatrixWorld(); const F = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); if (!F.intersectsObject(m)) c = 0; } if (c) L.push([Math.round(k * c), `${m.name || m.parent?.name || (m.material as THREE.Material).type} x${c} ${m.castShadow ? "casts" : ""}`]); }); L.sort((a, b) => b[0] - a[0]); console.info("calls by mesh", L.length, JSON.stringify(L.slice(0, 24))); }
(window as unknown as { ready: boolean }).ready = true;
