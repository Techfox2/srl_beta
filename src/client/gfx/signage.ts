/** Everything with writing or a meaning: boards and bed sheets on fences, big screens, and the flags and lamps of the marshals. */
import * as THREE from "three";
import { rng } from "../../sim/math.ts";
import { NOISE, std, type Stage } from "./shade.ts";

type P3 = readonly [number, number, number];
/** Cloth and boards that share one picture. Corners are named as the reader sees them. */
export class Hangings {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private sw: number[] = []; private idx: number[] = []; private cols: number; private rows: number;
  constructor(cols: number, rows: number) { this.cols = cols; this.rows = rows; }
  /** From the lower left to the lower right corner, `h` high; `sway` is how far the lower or the free edge moves; `turned` runs the writing upwards. */
  hang(a: P3, b: P3, h: number, cell: number, o: { sway?: number; free?: "low" | "right" | "all"; turned?: boolean; lean?: P3 } = {}): this {
    const NX = o.sway ? 6 : 1, NY = o.sway ? 2 : 1, base = this.pos.length / 3, dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, n: P3 = [-dz / L, 0, dx / L], c = cell % this.cols, r = Math.floor(cell / this.cols), up = o.lean ?? [0, 1, 0], e = 0.004;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const u = i / NX, v = j / NY, [s, t] = o.turned ? [v, 1 - u] : [u, v]; this.pos.push(a[0] + dx * u + up[0] * h * v, a[1] + (b[1] - a[1]) * u + up[1] * h * v, a[2] + dz * u + up[2] * h * v); this.nor.push(...n); this.uv.push((c + e + s * (1 - 2 * e)) / this.cols, 1 - (r + 1 - e - t * (1 - 2 * e)) / this.rows); this.sw.push((o.sway ?? 0) * (o.free === "right" ? u : o.free === "all" ? 0.4 + 0.6 * Math.sin(u * Math.PI) : 1 - v));
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = base + j * (NX + 1) + i; this.idx.push(k, k + 1, k + NX + 2, k, k + NX + 2, k + NX + 1); } return this;
  }
  get empty(): boolean { return !this.idx.length; }
  build(tex: THREE.Texture, o: Stage & { lights: number }, glow = 0.1, cast = false): void {
    if (this.empty) return; const g = new THREE.BufferGeometry(); for (const [k, v, n] of [["position", this.pos, 3], ["normal", this.nor, 3], ["uv", this.uv, 2], ["aS", this.sw, 1]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); g.setIndex(this.idx); g.computeBoundingSphere();
    const m = std({ map: tex, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.6 }); m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: o.uTime, uGlow: { value: 0.04 + glow * o.lights } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aS; uniform float uTime; varying float vFold;").replace("#include <begin_vertex>", "float ph_=uTime*4.1+(position.x+position.z)*1.9+position.y*1.2; vFold=cos(ph_)*min(1.,aS*4.); vec3 transformed=position+normal*sin(ph_)*aS;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFold; uniform float uGlow;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb*=1.+.22*vFold;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*uGlow;");
    }; o.add(g, m, cast, true);
  }
}

export interface Fan { name: string; num: number; a: string; b: string }
const LINES = ["SEND IT", "HI MUM!", "WE CAME BY BUS", "DAY 3, NO SHOWER", "LATE BRAKERS CLUB", "RAIN? WHAT RAIN?", "LESS BRAKE MORE CAKE", "HONK IF YOU ARE P22", "TWO NIGHTS NO SLEEP", "MARSHAL 7, MARRY ME", "WE SMELL YOUR CLUTCH", "GRAN IS FASTER", "FLAT OUT SINCE 6 AM", "STILL LOST. NICE TRACK", "MY BOSS THINKS I'M ILL", "SOUP AT TENT 14"];
/** Bed sheets that people painted at home: 2 across, 8 down. The first ones are for drivers of the day. */
export function bedSheets(fans: readonly Fan[], seed: number, own?: string): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 1024; const x = c.getContext("2d")!, r = rng(seed * 7 + 11), pool = [...LINES]; x.textBaseline = "middle"; x.textAlign = "center";
  for (let i = 0; i < 16; i++) {
    const X = (i % 2) * 512, Y = Math.floor(i / 2) * 128, f = i % 3 !== 2 ? fans[Math.floor(i / 3) * 2 + (i % 3)] : undefined, text = i === 5 && own ? own : f ? (r() < 0.5 ? `${f.name.split(" ").at(-1)!.toUpperCase()} ${f.num}` : r() < 0.5 ? `GO ${f.name.split(" ")[0]!.toUpperCase()}!` : `${f.num} ${f.name.split(" ").at(-1)!.toUpperCase()} ${f.num}`) : pool.splice(Math.floor(r() * pool.length), 1)[0]!, ground = f && r() < 0.45 ? f.a : ["#ece7da", "#f1efe6", "#e4dfcf", "#d9dfe2"][Math.floor(r() * 4)]!, dark = ((n: number) => (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255)(parseInt(ground.slice(1), 16)) < 0.5, ink = dark ? "#f4f1e8" : f ? (r() < 0.6 ? "#17181d" : f.b) : ["#17181d", "#a3201a", "#1d3f8c", "#22593a"][Math.floor(r() * 4)]!;
    x.save(); x.beginPath(); x.rect(X, Y, 512, 128); x.clip(); x.fillStyle = ground; x.fillRect(X, Y, 512, 128); x.fillStyle = "rgba(0,0,0,.05)"; for (let k = 0; k < 7; k++) x.fillRect(X + r() * 512, Y, 2 + r() * 10, 128); if (f) { x.fillStyle = f.b; x.fillRect(X, Y + 116, 512, 12); }
    let size = 92; do { x.font = `900 ${size--}px "Archivo Variable", sans-serif`; } while (x.measureText(text).width > 455); let at = X + 256 - x.measureText(text).width / 2; x.fillStyle = ink; x.strokeStyle = ink; x.lineJoin = "round"; x.lineWidth = 3;
    // Letter by letter, none quite straight.
    for (const l of text) { const w = x.measureText(l).width; x.save(); x.translate(at + w / 2, Y + 64 + (r() - 0.5) * 9); x.rotate((r() - 0.5) * 0.11); x.scale(0.96 + r() * 0.08, 0.94 + r() * 0.14); x.fillText(l, 0, 0); x.strokeText(l, 0, 0); x.restore(); at += w; } x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** What a marshal shows. */
export const DARK = 0, GREEN = 1, YELLOW = 2, SAFETY = 3, BLUE = 4, RED = 5, FINISH = 6;
export interface Signals { /** Metres round the lap of each post. */ at: number[]; show(i: number, what: number): void }
export interface Post { s: number; /** Feet of the one with the flag. */ man: P3; /** Which picture stands there, for the hand. */ hand: readonly [number, number]; /** Middle of the lamp panel, and which way it looks. */ lamp: P3; yaw: number }

export function buildSignals(list: readonly Post[], o: Stage & { lights: number }): Signals {
  const n = list.length, what = new Float32Array(n), at = list.map((p) => p.s); if (!n) return { at, show() {} };
  // Lamp panels: 32 by 24 dots.
  const c = document.createElement("canvas"); c.width = 8 * 128; c.height = 96; const x = c.getContext("2d")!; x.fillStyle = "#000"; x.fillRect(0, 0, 1024, 96); x.textAlign = "center"; x.textBaseline = "middle"; const fill = (k: number, col: string): void => { x.fillStyle = col; x.fillRect(k * 128, 0, 128, 96); }; fill(1, "#10ff50"); fill(2, "#ffc800"); fill(3, "#ffc800"); x.fillStyle = "#000"; x.fillRect(3 * 128 + 12, 12, 104, 72); x.fillStyle = "#fff"; x.font = `900 74px "Archivo Variable", sans-serif`; x.fillText("SC", 3 * 128 + 64, 52, 96); fill(4, "#1450ff"); fill(5, "#ff1808"); for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) { x.fillStyle = "#fff"; x.fillRect(6 * 128 + i * 16, j * 16, 16, 16); }
  const tex = o.keep(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; const state = new THREE.InstancedBufferAttribute(what, 1); state.setUsage(THREE.DynamicDrawUsage);
  const box = new THREE.BoxGeometry(1.16, 0.88, 0.14), m = std({ color: 0x14151a, roughness: 0.6 }); box.setAttribute("iS", state); const lamps = new THREE.InstancedMesh(o.keep(box), o.keep(m), n), M = new THREE.Matrix4(); list.forEach((p, i) => lamps.setMatrixAt(i, M.makeRotationY(p.yaw).setPosition(...p.lamp))); lamps.computeBoundingSphere(); lamps.frustumCulled = false; o.put(lamps);
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uTime: o.uTime, uT: { value: tex } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float iS; varying float vS; varying vec2 vQ;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvS=normal.z>.5?iS:-1.; vQ=uv;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vS; varying vec2 vQ; uniform sampler2D uT; uniform float uTime;").replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
if(vS>-.5){ vec2 q=(vQ-.5)*1.06+.5, g=q*vec2(32.,24.), f=fract(g)-.5; vec2 cell=(floor(g)+.5)/vec2(32.,24.); float w=max(fwidth(g.x),fwidth(g.y)), dot_=mix(smoothstep(.5,.3,length(f)),.62,smoothstep(.3,.8,w)); float in_=step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.); float k=floor(vS+.5); vec3 e=texture2D(uT,vec2((k+cell.x)/8.,cell.y)).rgb;
  float blink=k==2.?step(.5,fract(uTime*2.6+step(.5,cell.x)*.5)):k==3.?mix(.35,1.,step(.5,fract(uTime*1.7))):k==4.?step(.5,fract(uTime*3.2)):1.; totalEmissiveRadiance+=e*dot_*in_*blink*5.5; }`); };
  // Flags: they turn with the person who holds them.
  const F = new THREE.InstancedBufferGeometry(), g0 = new THREE.PlaneGeometry(1, 1, 10, 3).translate(0.5, 0.5, 0), stick = new THREE.PlaneGeometry(0.022, 1.12).translate(0, 0.42, -0.002), P = [g0, stick], pos: number[] = [], kind: number[] = [], idx: number[] = []; P.forEach((g, k) => { const b = pos.length / 3, q = g.attributes.position!; for (let i = 0; i < q.count; i++) { pos.push(q.getX(i), q.getY(i), q.getZ(i)); kind.push(k); } for (let i = 0; i < g.index!.count; i++) idx.push(b + g.index!.getX(i)); g.dispose(); });
  F.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); F.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); F.setAttribute("aK", new THREE.Float32BufferAttribute(kind, 1)); F.setIndex(idx); F.setAttribute("iA", new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((p) => [...p.man, 0])), 4)); F.setAttribute("iH", new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((p) => [...p.hand])), 2)); F.setAttribute("iS", state); F.instanceCount = n;
  const fm = std({ side: THREE.DoubleSide, roughness: 0.9 }); fm.onBeforeCompile = (s) => {
    s.uniforms.uTime = o.uTime; s.uniforms.uNight = { value: o.lights };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 iA; attribute vec2 iH; attribute float iS,aK; uniform float uTime; varying vec2 vQ; varying float vS,vK,vF;").replace("#include <beginnormal_vertex>", "vec2 f_=normalize(cameraPosition.xz-iA.xz+1e-4); vec3 objectNormal=normalize(vec3(f_.x*.8,.5,f_.y*.8));")
      .replace("#include <begin_vertex>", `float busy=step(.5,iS)*step(iS,4.5)+step(4.5,iS); float t_=uTime+iA.x*3.7; float sw=sin(t_*(iS>1.5&&iS<2.5?7.5:5.)); float a_=-.25+sw*.62; vQ=position.xy; vS=iS; vK=aK; vec2 q=position.xy; if(aK<.5){ float d=cos(t_*(iS>1.5&&iS<2.5?7.5:5.))>0.?-1.:1.; d=mix(-1.,1.,smoothstep(-.35,.35,-cos(t_*(iS>1.5&&iS<2.5?7.5:5.)))); q=vec2(position.x*.78*d,.30+position.y*.62+sin(position.x*6.-t_*13.)*.075*position.x-position.x*.10*(1.-abs(d))); vF=cos(position.x*6.-t_*13.)*position.x; } else vF=0.;
q=mat2(cos(a_),sin(a_),-sin(a_),cos(a_))*q+iH; vec3 transformed=iA.xyz+(vec3(f_.y,0.,-f_.x)*q.x+vec3(0.,q.y,0.)+vec3(f_.x,0.,f_.y)*.06)*busy;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vQ; varying float vS,vK,vF; uniform float uNight;\n${NOISE}`).replace("#include <color_fragment>", `float k=floor(vS+.5); vec3 fc=k==1.?vec3(.02,.52,.12):k==4.?vec3(.02,.10,.75):k==5.?vec3(.72,.02,.02):k==6.?vec3(mix(.02,.85,step(1.,mod(floor(vQ.x*6.)+floor(vQ.y*4.),2.)))):vec3(.95,.66,.01); diffuseColor.rgb=vK>.5?vec3(.25,.18,.10):fc*(1.+.35*vF);`)
      .replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal; float faceDirection=1.;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*(.16+.35*uNight);");
  }; const flags = new THREE.Mesh(o.keep(F), o.keep(fm)); flags.frustumCulled = false; o.put(flags);
  return { at, show(i, w) { if (what[i] !== w) { what[i] = w; state.needsUpdate = true; } } };
}
