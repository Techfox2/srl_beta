/** Braking boards on both sides of the road. Each distance has its own colour and its own number of light bars, so that one look is enough when rain or night has swallowed the figures. */
import * as THREE from "three";
import type { Mark } from "../../sim/brakes.ts";
import { mod } from "../../sim/math.ts";
import { at, type Track } from "../../sim/track.ts";
import { Faces, std, type Stage } from "./shade.ts";

/** Metres to go, colour of the lights and of the frame, bars. */
const KIND = [[200, "#e8f2ff", 4], [150, "#ffe21a", 3], [100, "#ff8a12", 2], [50, "#ff2a1c", 1]] as const, W = 1.6, H = 2.25;
/** What the meshes are called, for whoever wants a photograph without them. */ export const NAME = "marks";
function sheet(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 370; const x = c.getContext("2d")!;
  KIND.forEach(([m, colour], i) => {
    const X = i * 256; x.fillStyle = "#0a0b0f"; x.fillRect(X, 0, 256, 370); x.fillStyle = colour; x.fillRect(X, 0, 256, 12); x.fillRect(X, 358, 256, 12); x.fillRect(X, 0, 12, 370); x.fillRect(X + 244, 0, 12, 370);
    // Reflective film in the colour of the distance, and the figures as large as they will go.
    x.fillStyle = colour; x.fillRect(X + 20, 20, 216, 188); x.fillStyle = m === 50 ? "#ffffff" : "#07080c"; x.font = `900 ${m === 50 ? 170 : 122}px "Archivo Variable", sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(m), X + 128, m === 50 ? 118 : 114, 204);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** wet: the lights are turned up. Returns the number of boards. */
export function buildMarks(t: Track, marks: Mark[], o: Stage & { wet: boolean; /** Lights of the evening, 0 to 1. */ dark: number; wallH: number; street: boolean; covered(i: number): boolean }): number {
  if (!marks.length) return 0; const face = new Faces({ uv: 2 }), bars = new Faces({ color: 3 }), steel = new Faces({}), glow: number[] = [], tint: number[] = [], P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }; let count = 0;
  for (const q of marks) for (const side of [-1, 1]) {
    const i = Math.floor(mod(q.s, t.length) / t.ds) % t.n, hw = t.hw[i]!, wall = (side > 0 ? t.wallR : t.wallL)[i]!, room = wall - hw, wide = (side > 0 ? t.wideR : t.wideL)[i]! * (1 + t.rim), pits = t.pit && side === t.pit.side && t.pave[i]! > 1; if (pits) continue;
    // In a street they hang over the barrier, elsewhere they stand on two legs beside the kerb.
    const over = room < 4.2, d = over ? wall - 0.12 : Math.min(wall - 1.1, hw + Math.max(2.9, wide + 1.3)), foot = over ? o.wallH + 0.12 : 0.62, kind = KIND.findIndex((e) => e[0] === q.m), [, colour, n] = KIND[kind]!; at(t, q.s, side * d, P);
    // Turned a little towards the road, so that it faces whoever comes.
    const a = Math.atan2(-P.tx, -P.tz) - side * 0.13, cx = Math.cos(a), cz = -Math.sin(a), nx = Math.sin(a), nz = Math.cos(a), at_ = (u: number, y: number, f = 0): [number, number, number] => [P.x + cx * u + nx * f, P.y + foot + y, P.z + cz * u + nz * f];
    { const c = [at_(-W / 2, 0), at_(W / 2, 0), at_(W / 2, H), at_(-W / 2, H)], uv = [[0, 0], [1, 0], [1, 1], [0, 1]]; face.quad(...(c.map((e, j) => face.corner(...e, nx, 0, nz, [(kind + 0.004 + uv[j]![0]! * 0.992) / 4, uv[j]![1]!])) as [number, number, number, number])); const b = [at_(W / 2, 0, -0.05), at_(-W / 2, 0, -0.05), at_(-W / 2, H, -0.05), at_(W / 2, H, -0.05)]; steel.quad(...(b.map((e) => steel.corner(...e, -nx, 0, -nz)) as [number, number, number, number])); }
    if (!over) for (const u of [-W * 0.32, W * 0.32]) for (const [f, s] of [[0.03, 1], [-0.03, -1]] as const) { const c = [at_(u - 0.035 * s, -0.95, f), at_(u + 0.035 * s, -0.95, f), at_(u + 0.035 * s, 0.05, f), at_(u - 0.035 * s, 0.05, f)]; steel.quad(...(c.map((e) => steel.corner(...e, nx * s, 0, nz * s)) as [number, number, number, number])); }
    // Slanted bars of light, one for every fifty metres still to go.
    const C = new THREE.Color(colour), step = 0.32, w = 0.18; for (let b = 0; b < n; b++) { const u = (b - (n - 1) / 2) * step, c = [at_(u - w / 2 - 0.1, 0.16, 0.02), at_(u + w / 2 - 0.1, 0.16, 0.02), at_(u + w / 2 + 0.1, 0.88, 0.02), at_(u - w / 2 + 0.1, 0.88, 0.02)]; bars.quad(...(c.map((e) => bars.corner(...e, nx, 0, nz, [C.r, C.g, C.b])) as [number, number, number, number])); }
    glow.push(...at_(0, H * 0.5, 0.1)); tint.push(C.r, C.g, C.b); count++;
  }
  if (!count) return 0;
  /** Light comes through rain and mist further than paint does. */
  const pierce = (m: THREE.Material, share: number): void => { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <fog_fragment>", THREE.ShaderChunk.fog_fragment.replace("gl_FragColor.rgb = mix(", `fogFactor*=${share.toFixed(2)}; gl_FragColor.rgb = mix(`)); }; };
  const map = o.keep(sheet()), bad = o.wet || o.dark > 0.3, board = std({ map, roughness: 0.55, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: bad ? 0.75 : 0.16 }); pierce(board, 0.7); o.add(face.done(), board, true, true).name = NAME;
  o.add(steel.done(), std({ color: 0x24262c, roughness: 0.6, metalness: 0.4 }), false, true).name = NAME;
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color().setScalar(bad ? 2.6 : 1.9) }); pierce(lit, 0.45); o.add(bars.done(), lit, false, false).name = NAME;
  if (bad) { const g = o.keep(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.Float32BufferAttribute(glow, 3)); g.setAttribute("tint", new THREE.Float32BufferAttribute(tint, 3)); const m = o.keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: o.wet ? 1.3 : 0.8 } }, vertexShader: "attribute vec3 tint; varying vec3 vT; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=clamp(4.6*projectionMatrix[1][1]*620./max(1.,-p.z),6.,190.); vT=tint*smoothstep(520.,240.,-p.z)*smoothstep(3.,14.,-p.z); }", fragmentShader: "uniform float k; varying vec3 vT; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard; float e=1.-d; gl_FragColor=vec4(vT*k*(exp(-d*d*9.)*.45+e*e*e*.35),0.); }" })), p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 6; p.name = NAME; o.put(p); }
  return count;
}
