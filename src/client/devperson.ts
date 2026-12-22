/** People viewer for development: /dev.html?person=1&face=0&hair=0&build=1&view=face */
import * as THREE from "three";
import { makeEnv, MOODS } from "./gfx/env.ts";
import { aiLook } from "./gfx/looks.ts";
import { loadHelmet, lookUniforms, makeHelmet, Person } from "./gfx/people.ts";
import { Post } from "./gfx/post.ts";
const q = new URLSearchParams(location.search), n = (k: string, d: number) => Number(q.get(k) ?? d), hex = (k: string, d: string) => (q.get(k) ? `#${q.get(k)}` : d);
const r = new THREE.WebGLRenderer({ antialias: false }); r.setSize(innerWidth, innerHeight); document.body.append(r.domElement); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
const s = new THREE.Scene(); s.environment = makeEnv(r, MOODS.night, true); s.environmentIntensity = n("env", 0.6); s.background = new THREE.Color(0x101319);
const spot = (x: number, y: number, z: number, c: number, i: number, sh = false) => { const l = new THREE.SpotLight(c, i, 20, 0.5, 0.8, 1.9); l.position.set(x, y, z); l.target.position.set(0, 1.2, 0); if (sh) { l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.012; l.shadow.radius = 4; l.shadow.camera.near = 1; } s.add(l, l.target); return l; };
const key = spot(1.6, 2.6, -2.6, 0xfff1e2, n("key", 30), true); spot(-2.6, 2.0, -1.2, 0xbfd8ff, n("fill", 9)); spot(-1.6, 2.6, 2.4, 0xffd0ea, 26); spot(2.2, 2.2, 2.2, 0xcfe6ff, 24);
const fl = new THREE.Mesh(new THREE.CircleGeometry(6, 64), new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.5 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; s.add(fl);
const count = n("count", 1), gap = n("gap", 0.75), SK = ["#f1c9a5", "#e0a983", "#c98f6b", "#a56a45", "#7b4a2d", "#4d2d1c"], TI = ["#1a1310", "#4a2d1a", "#8a5a2b", "#d9b36a", "#b0402a", "#d9d6d0", "#d35faa", "#5cc2b0"], ps: Person[] = [];
for (let i = 0; i < count; i++) {
  const look = aiLook(n("seed", 3) + i, n("num", 27 + i)); if (q.get("pattern")) look.pattern = n("pattern", 1); if (q.get("design")) look.design = n("design", 1); look.a = hex("a", look.a); look.b = hex("b", look.b); look.c = hex("c", look.c); look.helmet = hex("h", look.helmet); look.helmet2 = hex("h2", look.helmet2);
  const x = (i - (count - 1) / 2) * gap; if (q.get("person") === "helmet") { const g = makeHelmet(await loadHelmet(), lookUniforms({ ...look, design: q.get("design") ? n("design", 0) : i % 8 }, ""), n("lod", 0) as 0); g.position.set(x, 1.6, 0); g.rotation.y = n("turn", 0); s.add(g); continue; }
  const p = new Person(look, q.get("name") ?? "KESTREL"); p.key.copy(key.position).sub(key.target.position).normalize(); await p.set({ face: n("face", 0) + i * n("df", 1), hair: n("hair", 0) + i * n("dh", 1), skin: hex("skin", SK[(n("tone", 1) + i * n("dt", 1)) % 6]!), tint: hex("tint", TI[(n("col", 0) + i) % 8]!), eyes: (n("eyes", 0) + i) % 6, build: (n("build", 1) + i * n("db", 0)) % 3 }); p.group.position.x = x; p.group.rotation.y = n("turn", 0); p.mood = n("mood", 0); s.add(p.group); ps.push(p);
}
const v = q.get("view") ?? "body", cam = new THREE.PerspectiveCamera(n("fov", v === "body" ? 26 : 20), innerWidth / innerHeight, 0.05, 60), az = n("az", 0.25), d = n("r", v === "body" ? 4.2 : 1.35), ty = n("ty", v === "body" ? 0.92 : 1.6); cam.position.set(Math.sin(az) * d, ty + n("up", 0.05) * d, -Math.cos(az) * d); cam.lookAt(0, ty, 0);
const post = new Post(r, 4); post.state.blur = 0; post.state.grain = 0; post.state.bloom = 0.2; post.state.exposure = n("exp", 1); post.size(innerWidth, innerHeight); for (let i = 0; i < 12; i++) for (const p of ps) p.update(0.12, q.get("look") ? cam.position : null); for (const p of ps) p.update(n("lid", 0), null); post.render(s, cam, 1, 0.016); post.render(s, cam, 1, 0.016);
(window as unknown as { ready: boolean }).ready = true;
