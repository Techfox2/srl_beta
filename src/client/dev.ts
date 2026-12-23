/** Model viewer for development: /dev.html?car=gt&az=0.7&el=0.2&r=6&reveal=2&pattern=1 */
import * as THREE from "three";
import { loadCars } from "./gfx/carfile.ts";
import { Fleet, newPose } from "./gfx/fleet.ts";
import { makeEnv, MOODS } from "./gfx/env.ts";
import { adCell, aiLook } from "./gfx/looks.ts";
import { preloadDrivers } from "./gfx/people.ts";
const q = new URLSearchParams(location.search), n = (k: string, d: number) => Number(q.get(k) ?? d);
await (document as Document).fonts.ready;
if (q.get("track")) await import("./devworld.ts"); else if (q.get("person")) await import("./devperson.ts"); else {
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(innerWidth, innerHeight); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = n("exp", 0.9); document.body.append(r.domElement);
r.shadowMap.enabled = true;
const s = new THREE.Scene(); s.environment = makeEnv(r, MOODS.night, q.get("env") !== "track"); s.background = new THREE.Color(0x07080c);
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(3, 7, -3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; s.add(sun);
const fl = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.42, metalness: 0.1 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; s.add(fl);
const ids = (q.get("car") ?? "gt").split(","); await Promise.all([loadCars(ids), preloadDrivers()]);
ids.forEach((id, i) => {
  const look = aiLook(n("seed", 3) + i, n("num", 27)); if (q.get("pattern")) look.pattern = n("pattern", 1);
  if (q.get("ads")) look.ads = q.get("ads")!.split(",").map((m) => adCell(m)) as [number, number, number]; if (q.get("finish")) look.finish = n("finish", 0); if (q.get("plain")) Object.assign(look, { plain: true, helmet: "#f1efe9", helmet2: "#22252c", design: 0 }); if (q.get("a")) look.a = "#" + q.get("a"); if (q.get("b")) look.b = "#" + q.get("b"); if (q.get("c")) look.c = "#" + q.get("c");
  const f = new Fleet(id, [look]); s.add(f.root); const p = newPose(), S = f.shape.spec;
  p.p.set(i * 3.2 - (ids.length - 1) * 1.6, S.cg, 0); p.steer = n("steer", 0); p.flap = n("flap", 0); p.comp = [0, 1, 2, 3].map((w) => 9.81 / (2 * Math.PI * (w < 2 ? S.freqF : S.freqR)) ** 2); p.om = Array(4).fill(n("om", 0)); p.brake = n("brake", 0); p.heat = n("heat", 0);
  f.views[0]!.U.uReveal!.value = n("reveal", 2);
  if (q.get("dent")) for (const [x, z, nx, nz, dv] of [[0.5, -S.hz, -0.2, 1, 16], [S.hx, 0.6, -1, 0, 10]] as const) f.dent(0, { other: 0, x, y: 0.1, z, nx, ny: 0, nz, dv, slide: 0 });
  f.update(0, p, 1.3); f.flush();
  if (q.get("wire")) f.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m) m.wireframe = true; });
  (window as unknown as { f: Fleet }).f = f;
});
const cam = new THREE.PerspectiveCamera(n("fov", 28), innerWidth / innerHeight, 0.05, 200), az = n("az", 0.7), el = n("el", 0.18), d = n("r", 9);
cam.position.set(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d + n("ty", 0.5), -Math.cos(az) * Math.cos(el) * d); cam.lookAt(n("tx", 0), n("ty", 0.5), n("tz", 0));
await new Promise((q) => setTimeout(q, 60)); if (q.get("in")) for (const o of [(window as unknown as { f: Fleet }).f]) o.setInside(0, true); for (const o of [(window as unknown as { f: Fleet }).f]) { const p = newPose(); p.p.set(0, o.shape.spec.cg, 0); p.steer = n("steer", 0); p.flap = n("flap", 0); p.comp = [0, 1, 2, 3].map((w) => 9.81 / (2 * Math.PI * (w < 2 ? o.shape.spec.freqF : o.shape.spec.freqR)) ** 2); if (q.get("lod")) o.fix(n("lod", 0)); if (ids.length === 1) { o.update(0, p, 1.3); o.flush(); } }
f0(); r.render(s, cam); f0(); r.render(s, cam);
function f0() { s.traverse((o) => { if ((o as THREE.LOD).isLOD) (o as THREE.LOD).update(cam); }); }
(window as unknown as { ready: boolean }).ready = true;
}
