/** Track viewer: /dev.html?track=fernhallow-park&s=100&d=0&h=1.4&car=gt&back=8 */
import * as THREE from "three";
import { getLine, getTrack } from "../sim/catalog.ts";
import { findZones } from "../sim/special.ts";
import { at, type TimeOfDay } from "../sim/track.ts";
import { CARS } from "../sim/cars.ts";
import { createVehicle, place, stepVehicle, noControls, FULL_ASSISTS } from "../sim/vehicle.ts";
import { loadCar } from "./gfx/carfile.ts";
import { Fleet, newPose, poseFrom } from "./gfx/fleet.ts";
import { makeEnv, MOODS } from "./gfx/env.ts";
import { aiLook } from "./gfx/looks.ts";
import { Post } from "./gfx/post.ts";
import { buildWorld } from "./gfx/world.ts";
const q = new URLSearchParams(location.search), n = (k: string, d: number) => Number(q.get(k) ?? d);
const r = new THREE.WebGLRenderer(); r.setSize(innerWidth, innerHeight); document.body.append(r.domElement); r.shadowMap.enabled = true;
const t = getTrack(q.get("track")!), car = q.get("car") ?? "gt", mood = MOODS[(q.get("time") as TimeOfDay) ?? t.spec.theme.time];
const s = new THREE.Scene(); s.environment = makeEnv(r, mood); s.fog = new THREE.FogExp2(new THREE.Color(mood.fog), mood.fogD);
const t0 = performance.now();
const w = buildWorld(t, { mood, detail: n("detail", 0.7), line: getLine(t, car), zones: findZones(t), shadows: 2048 }); s.add(w.group); if (q.get("zones")) w.zones(true); w.lights(n("lights", 0));
console.info("world ms", performance.now() - t0);
await loadCar(car); const cars = n("n", 3), f = new Fleet(car, Array.from({ length: cars }, (_, i) => aiLook(i + 3, 10 + i * 7))); s.add(f.root);
for (let i = 0; i < cars; i++) { const v = createVehicle(CARS[car]!), p = newPose(); const pos = n("s", 100) + i * 7; place(v, t, pos, i ? (i % 2 ? 2.6 : -2.6) : 0, 0); for (let k = 0; k < 240; k++) stepVehicle(v, t, { ...noControls(), brake: 1 }, FULL_ASSISTS); poseFrom(v, p, 0); p.om.fill(120); f.update(i, p, 1); }
f.flush();
const cam = new THREE.PerspectiveCamera(n("fov", 62), innerWidth / innerHeight, 0.1, 4000), P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
at(t, n("s", 100) - n("back", 6.5), n("d", 0), P); cam.position.set(P.x, P.y + n("h", 1.9), P.z); at(t, n("s", 100) + n("fwd", 12), n("ld", 0), P); cam.lookAt(P.x, P.y + n("lh", 0.8), P.z);
if (q.get("top")) { const b = t.bounds; cam.position.set((b.minX + b.maxX) / 2, n("top", 900), (b.minZ + b.maxZ) / 2 + n("tz", 400)); cam.lookAt((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2); }
const post = new Post(r); post.size(innerWidth, innerHeight); post.state.exposure = mood.exposure * n("exp", 1); post.state.splash = n("splash", 0); post.state.glitch = n("glitch", 0);
w.update(cam.position, new THREE.Vector3(P.x, P.y, P.z), 1.3);
cam.updateMatrixWorld(); post.render(s, cam, 1.2, 1 / 60);
if (q.get("move")) { const d = new THREE.Vector3(); cam.getWorldDirection(d); cam.position.addScaledVector(d, n("move", 1)); cam.updateMatrixWorld(); }
post.render(s, cam, 1.3, 1 / 60);
console.info("calls", r.info.render.calls, "tris", r.info.render.triangles);
(window as unknown as { ready: boolean }).ready = true;
