/** The laptop on the desk: four years old, looked after, and used a lot. Its screen is the plane the interface sits on, so its size and place are fixed. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { drawn, tube } from "./bits.ts";
import { lean } from "../path.ts";
import { PAL, SPLASH } from "./looks.ts";

const W = 0.36, D = 0.25, H = 0.0145, U = 0.0188, /** Where the keys begin, seen from the middle of the case. */ KX = -0.1405, KZ = -0.094, KW = 0.281, KD = 0.1035;
/** A plate with round corners and soft edges, lying flat, its upper side at 0. */
function plate(w: number, d: number, h: number, r: number, soft: number): THREE.BufferGeometry {
  const a = w / 2 - soft, b = d / 2 - soft, q = Math.max(0.0005, r - soft), s = new THREE.Shape(); s.moveTo(-a + q, -b); s.lineTo(a - q, -b); s.absarc(a - q, -b + q, q, -Math.PI / 2, 0, false); s.lineTo(a, b - q); s.absarc(a - q, b - q, q, 0, Math.PI / 2, false); s.lineTo(-a + q, b); s.absarc(-a + q, b - q, q, Math.PI / 2, Math.PI, false); s.lineTo(-a, -b + q); s.absarc(-a + q, -b + q, q, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - soft * 2, bevelEnabled: true, bevelSize: soft, bevelThickness: soft, bevelSegments: lean ? 2 : 4, curveSegments: lean ? 5 : 10 }); return g.rotateX(-Math.PI / 2).translate(0, -h + soft, 0);
}
/** Rows of keys: what is on them and how wide they are. */
const ROWS: [string, number][][] = [
  [["esc", 1.1], ...["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"].map((k): [string, number] => [k, 1.06]), ["", 1.08]],
  [["`", 1], ...[..."1234567890-="].map((k): [string, number] => [k, 1]), ["delete", 1.9]], [["tab", 1.5], ...[..."QWERTYUIOP[]"].map((k): [string, number] => [k, 1]), ["\\", 1.4]], [["caps", 1.8], ...[..."ASDFGHJKL;'"].map((k): [string, number] => [k, 1]), ["enter", 2.1]], [["shift", 2.3], ...[..."ZXCVBNM,./"].map((k): [string, number] => [k, 1]), ["shift", 2.6]],
  [["fn", 1], ["ctrl", 1], ["alt", 1], ["cmd", 1.25], [" ", 5.3], ["cmd", 1.25], ["alt", 1], ["\u2190", 1.03], ["\u2191\u2193", 1.03], ["\u2192", 1.04]],
];
interface Key { x: number; z: number; w: number; d: number; name: string }
const KEYS: Key[] = ROWS.flatMap((row, j) => { let x = 0; const top = j ? 0.0125 + (j - 1) * 0.0182 : 0, d = j ? 0.0182 : 0.0115; return row.map(([name, w]) => { const k = { x: x * U, z: top, w: w * U, d, name }; x += w; return k; }); });

/** What is printed on the keys: `light` for the letters alone, as the lamps below them see it. */
const print = (light: boolean): THREE.CanvasTexture => drawn(1536, 566, (c) => {
  const k = 1536 / KW; c.fillStyle = light ? "#000" : "#15161a"; c.fillRect(0, 0, 1536, 566); c.textAlign = "center"; c.textBaseline = "middle";
  for (const q of KEYS) { const X = q.x * k, Y = q.z * k, w = q.w * k, d = q.d * k, i = "WASD".indexOf(q.name), own = q.name.length === 1 && i >= 0; if (!light) { c.fillStyle = own ? [SPLASH[0]!, SPLASH[1]!, SPLASH[2]!, SPLASH[1]!][i]! : "#1a1b20"; c.fillRect(X, Y, w, d); const g = c.createRadialGradient(X + w / 2, Y + d * 0.55, 2, X + w / 2, Y + d * 0.55, w * 0.55); g.addColorStop(0, own ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.05)"); g.addColorStop(1, "rgba(0,0,0,.12)"); c.fillStyle = g; c.fillRect(X, Y, w, d); } if (!q.name.trim()) continue;
    const small = q.name.length > 1; c.fillStyle = light ? (own ? "#1b1b1b" : "#fff") : own ? "#101116" : "#d7d9de"; c.font = `${small ? 560 : 620} ${small ? (q.d < 0.014 ? 19 : 22) : 40}px "Archivo Variable", sans-serif`; c.fillText(q.name, X + w / 2, Y + d / 2 + 2, w * 0.8); }
});
/** Each key a cap with slanted sides. What shows on top of it comes from the print. */
function caps(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], at = (x: number, y: number, z: number, u: number, v: number): number => { pos.push(x, y, z); uv.push(u / KW, 1 - v / KD); return pos.length / 3 - 1; };
  for (const k of KEYS) for (const [z, d] of k.name === "\u2191\u2193" ? [[k.z, k.d / 2], [k.z + k.d / 2, k.d / 2]] : [[k.z, k.d]]) {
    const e = 0.0008, x0 = k.x + e, x1 = k.x + k.w - e, z0 = z! + e, z1 = z! + d! - e, s = 0.0011, y = 0.0019, P = [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]] as const, T = [[x0 + s, y, z0 + s], [x1 - s, y, z0 + s], [x1 - s, y, z1 - s], [x0 + s, y, z1 - s]] as const;
    const t = T.map((p) => at(KX + p[0], p[1], KZ + p[2], p[0], p[2])); idx.push(t[0]!, t[3]!, t[1]!, t[1]!, t[3]!, t[2]!);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, a = at(KX + P[i]![0], 0, KZ + P[i]![2], P[i]![0], P[i]![2]), b = at(KX + P[j]![0], 0, KZ + P[j]![2], P[j]![0], P[j]![2]), f = at(KX + T[i]![0], y, KZ + T[i]![2], T[i]![0], T[i]![2]), g = at(KX + T[j]![0], y, KZ + T[j]![2], T[j]![0], T[j]![2]); idx.push(a, f, b, b, f, g); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const f = g.toNonIndexed(); f.computeVertexNormals(); return f;
}
/** The upper side of the case: brushed metal, holes for the sound, the trackpad, and what somebody stuck onto it. */
const deck = (): THREE.CanvasTexture => drawn(1440, 1000, (c) => {
  const k = 1440 / W, X = (x: number): number => (x + W / 2) * k, Z = (z: number): number => (z + D / 2) * k; c.fillStyle = "#4a4d57"; c.fillRect(0, 0, 1440, 1000); for (let i = 0; i < 1000; i++) { c.fillStyle = `rgba(${i % 2 ? "255,255,255" : "0,0,0"},${0.008 + ((i * 7919) % 100) / 100 * 0.03})`; c.fillRect(0, i, 1440, 1); }
  // The keys lie in a shallow tray.
  const tray = (e: number): void => { c.beginPath(); c.roundRect(X(KX) - e, Z(KZ) - e, KW * k + e * 2, KD * k + e * 2, 12 + e); }; tray(12); c.fillStyle = "rgba(255,255,255,.10)"; c.fill(); tray(9); c.fillStyle = "#1c1d23"; c.fill(); const s = c.createLinearGradient(0, Z(KZ) - 9, 0, Z(KZ) + 40); s.addColorStop(0, "rgba(0,0,0,.65)"); s.addColorStop(1, "rgba(0,0,0,0)"); tray(9); c.fillStyle = s; c.fill();
  for (const q of [-1, 1]) for (let i = 0; i < 6; i++) for (let j = 0; j < 27; j++) { c.fillStyle = "rgba(8,9,12,.85)"; c.beginPath(); c.arc(X(q * 0.1615) + (i - 2.5) * 9, Z(KZ) + 8 + j * 15, 2.6, 0, 7); c.fill(); }
  // Trackpad, with a gloss where the finger goes.
  c.beginPath(); c.roundRect(X(-0.062), Z(0.0245), 0.124 * k, 0.078 * k, 12); c.fillStyle = "#464953"; c.fill(); const g = c.createRadialGradient(X(0.01), Z(0.06), 10, X(0.01), Z(0.06), 190); g.addColorStop(0, "rgba(255,255,255,.09)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fill(); c.lineWidth = 2.5; c.strokeStyle = "rgba(10,11,14,.8)"; c.stroke(); c.lineWidth = 1; c.strokeStyle = "rgba(255,255,255,.22)"; c.beginPath(); c.roundRect(X(-0.062) + 2, Z(0.0245) + 2, 0.124 * k - 4, 0.078 * k - 4, 10); c.stroke();
  // Years of palms.
  for (const q of [-0.11, 0.115]) { const p = c.createRadialGradient(X(q), Z(0.075), 10, X(q), Z(0.075), 170); p.addColorStop(0, "rgba(20,20,26,.22)"); p.addColorStop(1, "rgba(20,20,26,0)"); c.fillStyle = p; c.fillRect(X(q) - 170, Z(0.075) - 170, 340, 340); }
  const stick = (x: number, z: number, a: number, w: number, h: number, bg: string, f: () => void): void => { c.save(); c.translate(X(x), Z(z)); c.rotate(a); c.shadowColor = "rgba(0,0,0,.4)"; c.shadowBlur = 5; c.fillStyle = bg; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, 9); c.fill(); c.shadowBlur = 0; f(); c.restore(); }, word = (t: string, y: number, px: number, col: string): void => { c.fillStyle = col; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `italic 900 ${px}px "Archivo Variable", sans-serif`; c.fillText(t, 0, y); };
  stick(0.123, 0.082, -0.13, 196, 92, "#0b0c12", () => { [PAL.yellow, PAL.cyan, PAL.pink].forEach((q, i) => { c.fillStyle = q; c.save(); c.transform(1, 0, -0.35, 1, 0, 0); c.fillRect(-82, -26 + i * 19, 54, 12); c.restore(); }); c.translate(32, 0); word("SRL", 2, 50, "#f3f0ea"); });
  stick(-0.137, 0.088, 0.09, 128, 128, "#14161f", () => { [PAL.yellow, PAL.cyan, PAL.pink].forEach((q, i) => { c.strokeStyle = q; c.lineWidth = 10; c.beginPath(); c.arc(0, 4, 14 + i * 14, 0.5, 5.8); c.stroke(); }); });
  // One that somebody has tried to peel off.
  c.save(); c.translate(X(-0.085), Z(0.104)); c.rotate(-0.05); c.fillStyle = "rgba(226,222,212,.8)"; c.beginPath(); c.moveTo(-46, -16); c.lineTo(8, -18); c.lineTo(18, -6); c.lineTo(5, 3); c.lineTo(14, 15); c.lineTo(-46, 16); c.fill(); c.restore();
});

export interface Laptop { root: THREE.Group; /** The glass the pictures appear on. */ screen: THREE.Mesh }
/** `lit` is how strongly the keys shine: more when it is dark. */
export function laptop(picture: THREE.Texture, lit: number): Laptop {
  const root = new THREE.Group(), std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o), metal = std({ color: 0x4a4d57, roughness: 0.42, metalness: 0.75 }), black = std({ color: 0x08090c, roughness: 0.16, metalness: 0 }), rubber = std({ color: 0x111216, roughness: 0.9 }), put = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, cast = true): THREE.Mesh => { const q = new THREE.Mesh(g, m); q.castShadow = cast; q.receiveShadow = true; to.add(q); return q; }, one = (l: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(l.map((g) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== "position" && k !== "normal") q.deleteAttribute(k); return q; }))!;
  // --- The case ---
  put(root, plate(W, D, H, 0.012, 0.0016), metal); const top = new THREE.ShapeGeometry(new THREE.Shape(plateLine(W - 0.0034, D - 0.0034, 0.0105)), 8).rotateX(-Math.PI / 2).translate(0, 0.00012, 0), uv = top.attributes.uv!, P = top.attributes.position!; for (let i = 0; i < uv.count; i++) uv.setXY(i, P.getX(i) / W + 0.5, 0.5 - P.getZ(i) / D); put(root, top, std({ map: deck(), roughness: 0.46, metalness: 0.55 }), false);
  const letters = print(true), keys = put(root, caps(), std({ map: print(false), roughness: 0.62, emissive: 0xbfeaf2, emissiveMap: letters, emissiveIntensity: lit }), false); keys.position.y = 0.0002; keys.name = "keys";
  // Sockets on both sides, feet below, and the cable that is always plugged in.
  const hole = (x: number, z: number, d: number, h = 0.0026): THREE.BufferGeometry => new THREE.BoxGeometry(0.0012, h, d).translate(x, -H * 0.48, z); put(root, one([hole(-W / 2 + 0.0004, -0.085, 0.009), hole(-W / 2 + 0.0004, -0.068, 0.009), hole(-W / 2 + 0.0004, -0.04, 0.0145, 0.0048), hole(W / 2 - 0.0004, -0.085, 0.009), hole(W / 2 - 0.0004, -0.062, 0.0036, 0.0036), hole(W / 2 - 0.0004, -0.03, 0.022, 0.0018)]), std({ color: 0x050507, roughness: 0.6 }), false);
  put(root, one([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => new THREE.CylinderGeometry(0.007, 0.008, 0.0036, 12).translate(a! * 0.152, -H - 0.0014, b! * 0.098))), rubber, false);
  put(root, one([new THREE.CylinderGeometry(0.0036, 0.0036, 0.022, 10).rotateZ(Math.PI / 2).translate(-W / 2 - 0.0105, -H * 0.48, -0.085), new THREE.CylinderGeometry(0.0023, 0.0029, 0.012, 8).rotateZ(Math.PI / 2).translate(-W / 2 - 0.027, -H * 0.48, -0.085)]), std({ color: 0xe6e4de, roughness: 0.5 }));
  put(root, tube([[-W / 2 - 0.032, -H * 0.48, -0.085], [-0.25, -0.0145, -0.088], [-0.315, -0.0168, -0.125], [-0.335, -0.0168, -0.2], [-0.27, -0.0168, -0.3], [-0.2, -0.0168, -0.39], [-0.182, -0.0175, -0.436], [-0.175, -0.05, -0.458], [-0.17, -0.4, -0.462], [-0.2, -0.76, -0.46]], 0.0019, lean ? 26 : 70, false, lean ? 4 : 8), std({ color: 0xdedcd6, roughness: 0.7 }));
  const led = put(root, new THREE.CircleGeometry(0.0009, 10).rotateX(-Math.PI / 2).translate(-W / 2 - 0.01, -H * 0.48 + 0.0037, -0.085), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.8, 0.15) }), false); led.receiveShadow = false;
  // --- The hinge and the lid ---
  put(root, new THREE.CylinderGeometry(0.0046, 0.0046, 0.29, 14).rotateZ(Math.PI / 2).translate(0, 0.0006, -0.1235), std({ color: 0x1a1b20, roughness: 0.5, metalness: 0.4 }));
  const lid = new THREE.Group(); lid.position.set(0, 0.0012, -0.125); lid.rotation.x = -0.22; root.add(lid); const stand = (g: THREE.BufferGeometry, z: number): THREE.BufferGeometry => g.rotateX(Math.PI / 2).translate(0, 0.12, z);
  put(lid, stand(plate(W, 0.24, 0.0062, 0.012, 0.0012), 0.001), metal); put(lid, stand(plate(W - 0.003, 0.237, 0.0014, 0.0108, 0.0005), 0.0024), black); put(lid, stand(ring(W - 0.0008, 0.2392, 0.0122, 0.0014), 0.0025), rubber, false);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.344, 0.215), new THREE.MeshBasicMaterial({ map: picture, color: new THREE.Color(1.15, 1.15, 1.15) })); screen.position.set(0, 0.122, 0.0045); lid.add(screen);
  // The camera over the screen, with its little lamp.
  put(lid, one([new THREE.CircleGeometry(0.0021, 16).translate(0, 0.2345, 0.0027)]), std({ color: 0x1b2030, roughness: 0.1 }), false); put(lid, new THREE.CircleGeometry(0.0007, 8).translate(0.0075, 0.2345, 0.0027), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 1.1, 0.35) }), false);
  return { root, screen };
}
function plateLine(w: number, d: number, r: number): THREE.Vector2[] { const a = w / 2 - r, b = d / 2 - r, p: THREE.Vector2[] = []; for (const [x, y, s] of [[a, -b, -0.5], [a, b, 0], [-a, b, 0.5], [-a, -b, 1]] as const) for (let i = 0; i <= 6; i++) { const t = (s + i / 12) * Math.PI; p.push(new THREE.Vector2(x + Math.cos(t) * r, y + Math.sin(t) * r)); } return p; }
/** A thin seal round the edge. */
function ring(w: number, d: number, r: number, thick: number): THREE.BufferGeometry { const s = new THREE.Shape(plateLine(w, d, r)); s.holes.push(new THREE.Path(plateLine(w - thick * 2, d - thick * 2, Math.max(0.001, r - thick)).reverse())); return new THREE.ExtrudeGeometry(s, { depth: 0.0006, bevelEnabled: false }).rotateX(-Math.PI / 2); }
