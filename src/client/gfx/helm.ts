/** The helmet of the rig from inside: it comes down over your eyes, the visor shuts, and two projectors under the brow write on it, until the visor is all there is to see. */
import * as THREE from "three";
import { clamp01, lerp, smooth } from "../../sim/math.ts";
import { type HelmetModel, helmetModel } from "./inside.ts";
import { late } from "./late.ts";
import type { Look } from "./looks.ts";
import { SPLASH } from "./swarm.ts";

const D = Math.PI / 180;
/** What the helmet says to itself while it wakes up. */
const WORDS: [text: string, x: number, y: number, size: number, right?: boolean][] = [["SRL 21", 0.09, 0.2, 38], ["seat found", 0.09, 0.265, 19], ["eyes found", 0.09, 0.305, 19], ["driver found", 0.09, 0.345, 19], ["pulse 97", 0.91, 0.2, 26, true], ["It was 61 on the stairs.", 0.91, 0.25, 17, true], ["Hold still.", 0.91, 0.83, 22, true], ["left 1.000", 0.09, 0.79, 17], ["right 1.000", 0.09, 0.83, 17]];
export class Helm {
  /** Hangs in front of the camera. */ readonly root = new THREE.Group(); /** 0 above the head .. 1 on it. */ down = 0; /** The visor closes. */ shut = 0; /** The projectors. */ light = 0;
  private readonly body = new THREE.Group(); private readonly hinge = new THREE.Group(); private model: HelmetModel | null = null; private glass: THREE.ShaderMaterial | null = null; private t = 0; private gone = false; private readonly keep: { dispose(): void }[] = [];
  /** tint: how the visor is coated, 0..4. */
  constructor(look: Look, tint = 1) {
    this.root.add(this.body); this.body.add(this.hinge); this.root.visible = false;
    void late(helmetModel(look).then((m) => { if (!m || this.gone) return; this.model = m; const [x, y, z] = m.meta.at; this.hinge.position.set(x, y, z); this.body.add(m.fix); this.hinge.add(m.turn); for (const g of [m.fix, m.turn]) g.traverse((o) => { const q = (o as THREE.Mesh).material as THREE.Material | undefined; if (q) this.keep.push(q); }); this.pane(m, tint); }));
  }
  setLook(l: Look): void { this.model?.setLook(l); }
  /** The visor itself: a piece of the same egg as the helmet, a little further out, cut to what can be seen through the opening. */
  private pane(m: HelmetModel, tint: number): void {
    const [cx, cy, cz, rx, ry, rz] = m.meta.shell!, edge = m.meta.edge!, n = edge.length, K = 12, pos: number[] = [], dir: number[] = [], idx: number[] = [], V = new THREE.Vector3(), [hx, hy, hz] = m.meta.at;
    const put = (az: number, el: number): void => { V.set(Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), -Math.cos(az * D) * Math.cos(el * D)); const a = (V.x / rx) ** 2 + (V.y / ry) ** 2 + (V.z / rz) ** 2, b = -(V.x * cx) / rx ** 2 - (V.y * cy) / ry ** 2 - (V.z * cz) / rz ** 2, c = (cx / rx) ** 2 + (cy / ry) ** 2 + (cz / rz) ** 2 - 1; V.multiplyScalar((-b + Math.sqrt(b * b - a * c)) / a); pos.push(V.x - hx, V.y - hy, V.z - hz); dir.push(az / 55, el / 30); };
    put(0, 1); for (let k = 1; k <= K; k++) for (const [az, el] of edge) put((az * k) / K, 1 + ((el - 1) * k) / K); for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(0, 1 + i, 1 + j); for (let k = 0; k < K - 1; k++) { const a = 1 + k * n, b = a + n; idx.push(a + i, b + i, a + j, a + j, b + i, b + j); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aD", new THREE.Float32BufferAttribute(dir, 2)); g.setIndex(idx); g.computeVertexNormals();
    const c = document.createElement("canvas"), W = (c.width = 1024), H = (c.height = 512), q = c.getContext("2d")!; q.fillStyle = "#fff"; q.textBaseline = "alphabetic"; for (const [s, x, y, size, right] of WORDS) { q.font = `${size > 40 ? "italic 900" : "600"} ${size}px "Archivo Variable", sans-serif`; q.textAlign = right ? "right" : "left"; q.fillText(s, x * W, y * H); } const tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
    this.glass = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, uniforms: { uL: { value: 0 }, uT: { value: 0 }, uShut: { value: 0 }, tW: { value: tex }, uTint: { value: new THREE.Color([0x10141a, 0x141a24, 0x2a1c08, 0x06202a, 0x260a20][tint] ?? 0x141a24) } },
      vertexShader: "attribute vec2 aD; varying vec2 vD; varying vec3 vN,vV; void main(){ vD=aD; vec4 p=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-p.xyz); gl_Position=projectionMatrix*p; }",
      fragmentShader: /* glsl */ `varying vec2 vD; varying vec3 vN,vV; uniform float uL,uT,uShut; uniform sampler2D tW; uniform vec3 uTint; ${SPLASH}
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float hair(vec2 p, float a, float k){ vec2 q=vec2(cos(a)*p.x+sin(a)*p.y,cos(a)*p.y-sin(a)*p.x)*vec2(3.,k); vec2 i=floor(q); float r=h(i), f=abs(fract(q.y)-.2-.6*r); return step(.80,r)*smoothstep(.05,0.,f)*smoothstep(0.,.3,fract(q.x))*smoothstep(1.,.6,fract(q.x)); }
void main(){ float fr=pow(1.-abs(dot(normalize(vN),normalize(vV))),3.), edge=max(abs(vD.x),abs(vD.y-.03)), scr=hair(vD,.35,34.)+hair(vD+3.,-.6,41.)+hair(vD+7.,1.2,29.);
  // Clear at first, only tinted. The projectors make it dark, and what they draw stays.
  float dark=mix(.30+.25*smoothstep(.2,.95,vD.y)+.25*fr,.985,smoothstep(.05,.55,uL)); vec3 c=uTint*(.10+.9*fr)*(1.-.6*uL)+vec3(.45,.62,.75)*scr*.018*(1.+2.*uL);
  float on=smoothstep(.10,.30,uL), sweep=mix(-1.1,1.1,clamp((uL-.08)*2.2,0.,1.)), seen=smoothstep(sweep+.02,sweep-.02,vD.y*-1.); c+=vec3(.35,.9,1.)*exp(-pow((vD.y+sweep)*60.,2.))*(1.-smoothstep(.45,.6,uL))*step(.02,uL)*2.;
  // A fine grid, so that one sees the glass is round; the three lines of the league; and what the helmet has to say.
  vec2 g=abs(fract(vD*vec2(11.,6.))-.5), w=fwidth(vD*vec2(11.,6.)); float grid=max(smoothstep(.5-w.x*1.2,.5,g.x),smoothstep(.5-w.y*1.2,.5,g.y)); c+=vec3(.10,.30,.36)*grid*.16*on*seen*(1.-smoothstep(.7,1.,uL));
  for(int i=0;i<3;i++){ float q=float(i), far=clamp((uL-.30-q*.07)*2.6,0.,1.), y=(1.-q)*.075+.075*sin(vD.x*7.+q*.35+uT*1.7)*smoothstep(.9,.2,abs(vD.x)); vec3 k=q<.5?vec3(.97,.90,.10):q<1.5?vec3(.16,.80,.86):vec3(.85,.16,.52); c+=k*k*(exp(-pow((vD.y-y)*52.,2.))*2.6+exp(-abs(vD.y-y)*16.)*.28)*smoothstep(far+.02,far-.04,abs(vD.x))*smoothstep(.30,.36,uL); }
  float ink=texture2D(tW,vec2(vD.x/1.5+.5,(vD.y+.04)/1.42+.5)).r*step(abs(vD.x),.75); c+=vec3(.62,.93,1.)*ink*on*seen*(.75+.25*step(.12,h(vec2(floor(uT*14.),floor(vD.y*30.)))))*1.3;
  float a=dark*smoothstep(1.06,1.,edge); gl_FragColor=vec4(c,a); }` });
    const p = new THREE.Mesh(g, this.glass); p.frustumCulled = false; p.renderOrder = 5; this.hinge.add(p); this.keep.push(g, tex, this.glass);
  }
  frame(dt: number): void {
    this.t += dt; const M = this.model; this.root.visible = this.down > 0.001 && !!M; if (!this.root.visible) return; const k = smooth(0, 1, this.down), sit = Math.sin(clamp01(this.down) * Math.PI) * 0.02, L = clamp01(this.light);
    // Over the head it is tipped back a little, and settles when the pads take hold.
    this.body.position.set(sit * 0.4, lerp(0.34, 0, k), lerp(0.035, 0, k)); this.body.rotation.set(lerp(0.42, 0, k), sit * 0.8, 0); this.hinge.rotation.x = lerp(1.02, 0, smooth(0, 1, this.shut)); M!.light(L); if (this.glass) { const u = this.glass.uniforms; u.uL!.value = L; u.uT!.value = this.t; u.uShut!.value = this.shut; }
  }
  dispose(): void { this.gone = true; this.root.removeFromParent(); for (const x of this.keep) x.dispose(); }
}
