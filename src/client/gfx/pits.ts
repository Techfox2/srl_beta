/**
 * The pits as you see them: paint on the lane, the wall with its stands, garages on road courses and
 * canopies on ovals, every box in the colours of the driver who stops there, and the lamp that sends them off.
 */
import * as THREE from "three";
import { fit } from "./bits.ts";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mod } from "../../sim/math.ts";
import { BOX_GAP, BOXES, boxOf, GARAGE, pathO, pitU } from "../../sim/pit.ts";
import { at, rollingStart, type Track } from "../../sim/track.ts";
import { BRANDS, CELL_W, decalAtlas, numberCell, PAL, type Look } from "./looks.ts";

export interface Team { look: Look; name: string }
export interface PitView {
  /** The lamp over a car's box: 0 dark, 1 stay, 2 go. */ lamp(car: number, state: number): void;
  /** Lights the way to a car's box for one of two local players; -1 puts it out. */ guide(player: number, car: number, on: number): void;
}

// --- The lane, painted by the road's own shader ----------------------------------------------------------
/** What the road mesh needs along the lane: metres since the entry, how far the tarmac reaches, the way through. */
export function pitPoint(t: Track, i: number, out: Float32Array, at4: number): void {
  const P = t.pit!, u = pitU(t, i * t.ds); out[at4] = u; out[at4 + 1] = t.pave[i]!; out[at4 + 2] = pathO(P, u);
}
export interface PitPaint { uniforms: Record<string, THREE.IUniform>; head: string; body: string; glow: string }
export function pitPaint(t: Track, teams: (Team | undefined)[]): PitPaint | null {
  const P = t.pit; if (!P) return null; const f = (x: number) => x.toFixed(3), cols = teams.map((q) => { const c = new THREE.Color(q ? q.look.a : "#8a8f98"), b = new THREE.Color(q ? q.look.b : "#8a8f98"), l = (k: THREE.Color) => 0.3 * k.r + 0.6 * k.g + 0.1 * k.b, m = l(c) > l(b) ? c : b; return new THREE.Vector4(m.r, m.g, m.b, q ? numberCell(q.look.num) : -1); });
  return {
    uniforms: { uBox: { value: cols }, uInk: { value: decalAtlas().tex }, uEighty: { value: numberCell(80) }, uGuide: { value: [new THREE.Vector2(-1, 0), new THREE.Vector2(-1, 0)] } },
    head: /* glsl */ `varying vec3 vP; uniform vec4 uBox[${BOXES}]; uniform sampler2D uInk; uniform float uEighty; uniform vec2 uGuide[2];
float inkP(float id, vec2 uv){ if(id<0.||uv.x<.02||uv.x>.98||uv.y<.02||uv.y>.98) return 0.; vec2 c=vec2(mod(id,8.),7.-floor(id/8.)); float w=length(fwidth(uv))*.9+.002; float q=textureLod(uInk,(c+uv)/8.,max(0.,log2(length(fwidth(uv))*${CELL_W.toFixed(1)})-1.)).r; return smoothstep(.5-w*4.,.5+w*4.,q); }`,
    body: /* glsl */ `
float pu=vP.x, po=d*${f(P.side)}-hw, way=vP.z, lane0=step(-.001,pu)*step(pu,${f(P.len)}); float isPave=lane0*step(.02,vP.y)*aa(po)*aa(vP.y-po);
float slab=isPave*smoothstep(${f(P.a - 1)},${f(P.a)},pu)*smoothstep(${f(P.c + 1)},${f(P.c)},pu)*aa(po-${f(P.box - 2)});
if(isPave>0.){
  vec3 lay=vec3(.060,.061,.065)*(.62+.55*g1.r+.18*g2.r)*(.85+.35*big); lay*=1.-.35*exp(-pow(abs(po-${f(P.lane)})-.8,2.)*7.)*step(${f(P.w0)},pu)*step(pu,${f(P.w1)});
  vec3 con=vec3(.155,.153,.147)*(.72+.4*g1.r+.12*g2.r)*(.8+.4*big); float jx=abs(mod(pu-${f(P.first + BOX_GAP / 2)},${f(BOX_GAP)})-${f(BOX_GAP / 2)}); con*=1.-.5*smoothstep(.05,.0,abs(${f(BOX_GAP / 2)}-jx))-.4*smoothstep(.04,.0,abs(po-${f(P.box + 1.75)}));
  float bi=floor((pu-${f(P.first)})/${f(BOX_GAP)}+.5), bx=pu-${f(P.first)}-bi*${f(BOX_GAP)}, by=po-${f(P.box)}, has=step(-.5,bi)*step(bi,${f(BOXES - 0.5)});
  // Where the tyres land, night after night.
  con=mix(con,vec3(.022),has*.72*exp(-pow(abs(by)-.8,2.)*11.)*smoothstep(-4.2,-1.,bx)*smoothstep(2.6,1.2,bx)*(.5+.7*vn(vec2(by*9.,pu*.5))));
  vec3 f0=mix(lay,con,slab); float ends=step(6.,pu)*step(pu,${f(P.w0)})+step(${f(P.w1)},pu)*step(pu,${f(P.len - 6)}); float wearP=.72+.28*step(.28,vn(vW.xz*5.3));
  float ln=ends*max(aa(.07-abs(po-way+2.3))*step(2.45,way),aa(.07-abs(po-way-2.3)));
  // Solid ground between the road and the lane that nobody should cross.
  float gore=ends*step(2.9,way)*aa(way-2.5-po)*aa(po-.25)*aa(.2-abs(fract((pu+po*1.3)/3.6)-.5)); ln=max(ln,gore*.8);
  float in1=step(${f(P.w0)},pu)*step(pu,${f(P.w1)}); ln=max(ln,in1*aa(.06-abs(po-${f(P.wall + 0.75)}))); ln=max(ln,step(${f(P.a)},pu)*step(pu,${f(P.c)})*aa(.07-abs(po-${f(P.box - 2.05)})));
  float lim=max(aa(.22-abs(pu-${f(P.a)})),aa(.22-abs(pu-${f(P.c)})))*step(${f(P.wall)},po); ln=max(ln,lim);
  for(int k=0;k<2;k++){ vec2 e=vec2(${f(P.side)}*(po-${f(P.lane)})/2.6+.5,(pu-${f(P.a - 9)}+(k==1?14.:0.))/4.4+.5); ln=max(ln,inkP(uEighty,e)); }
  f0=mix(f0,vec3(.72,.71,.68)*wearP,ln);
  if(has>.5){ vec4 bc=uBox[int(bi)]; vec2 q=vec2(abs(bx)-3.05,abs(by)-1.42); float rim=aa(.06-abs(max(q.x,q.y))), bar=aa(.09-abs(bx-3.05))*aa(1.42-abs(by)); vec3 pc=max(bc.rgb,vec3(.03));
    f0=mix(f0,pc*wearP,max(rim,bar)); f0=mix(f0,mix(vec3(.72,.71,.68),pc,.35)*wearP,inkP(bc.a,vec2(${f(P.side)}*by/2.4+.5,(bx+.2)/2.6+.5))*.85); ln=max(ln,max(rim,bar)); }
  c=mix(c,f0,isPave); rough=mix(rough,mix(.84,.6,ln),isPave); hgt*=1.-isPave;
}
isRoad=max(isRoad,isPave);`,
    glow: /* glsl */ `
if(isPave>0.) totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.93,.80)*uLights*.55*smoothstep(${f(P.a - 4)},${f(P.a + 12)},pu)*smoothstep(${f(P.c + 4)},${f(P.c - 10)},pu)*smoothstep(${f(P.wall + 1)},${f(P.front)},po);
for(int k=0;k<2;k++){ float g=uGuide[k].y; if(g<=0.||pu>${f(P.c)}||pu<-160.) continue; float goal=${f(P.first)}+uGuide[k].x*${f(BOX_GAP)}; float turn=smoothstep(goal-26.,goal-7.,pu), mid=mix(way,${f(P.box)},turn), e=abs(po-mid);
  float ch=smoothstep(.0,.10,.20-abs(fract((pu+e*.9)/5.-uTime*1.5)-.5))*aa(.95-e)*step(pu,goal-4.); vec2 q=vec2(abs(pu-goal)-3.3,abs(po-${f(P.box)})-1.65); float m=max(q.x,q.y); float ring=smoothstep(.16,.0,abs(m))+.35*smoothstep(.0,-1.6,m)*(.5+.5*sin(uTime*5.));
  totalEmissiveRadiance+=mix(vec3(.05,.75,.95),uAcc2,.25)*g*(ch*smoothstep(-160.,-60.,pu)*.9+ring*1.1); }`,
  };
}

// --- Building blocks --------------------------------------------------------------------------------------
type Piece = { x: number; y: number; z: number; r: number };
/** Boxes and tubes collected into one mesh. tint 1-3 takes the team's colours; 4 and 5 are the red and green lamps; 6 is the circuit's own colour; 7 a window with a room behind it. */
export class Kit {
  private g: THREE.BufferGeometry[] = [];
  put(g0: THREE.BufferGeometry, hex: string, tint = 0, glow = 0): this {
    const g = g0.index ? g0.toNonIndexed() : g0, n = g.attributes.position!.count, k = new THREE.Color(hex), c = new Float32Array(n * 3), x = new Float32Array(n * 2); for (let i = 0; i < n; i++) { c.set([k.r, k.g, k.b], i * 3); x[i * 2] = tint; x[i * 2 + 1] = glow; }
    g.deleteAttribute("uv"); g.setAttribute("aC", new THREE.BufferAttribute(c, 3)); g.setAttribute("aX", new THREE.BufferAttribute(x, 2)); this.g.push(g); return this;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: string, tint = 0, glow = 0): this { return this.put(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex, tint, glow); }
  /** axis: 0 lies along x, 1 stands, 2 lies along z. */
  tube(r: number, l: number, axis: number, x: number, y: number, z: number, hex: string, tint = 0, glow = 0, n = 12): this { const g = new THREE.CylinderGeometry(r, r, l, n); if (axis === 0) g.rotateZ(Math.PI / 2); if (axis === 2) g.rotateX(Math.PI / 2); return this.put(g.translate(x, y, z), hex, tint, glow); }
  done(): THREE.BufferGeometry { return mergeGeometries(this.g)!; }
  /** The same with ordinary vertex colours, for things that move. */
  plain(): THREE.BufferGeometry { const g = this.done(), c = g.attributes.aC!, x = g.attributes.aX!; for (let i = 0; i < c.count; i++) { const k = 1 + x.getY(i) * 2; c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); } g.setAttribute("color", c); g.deleteAttribute("aC"); g.deleteAttribute("aX"); return g; }
}
/** Tyres on their sides in a stack, or on edge in a rack along z. */
function tyres(k: Kit, x: number, z: number, n: number, high: number): void { for (let i = 0; i < n; i++) for (let j = 0; j < high; j++) { k.tube(0.33, 0.29, 0, x, 0.36 + j * 0.7, z + i * 0.7, "#0e0f11", 0, 0, 14); k.tube(0.2, 0.3, 0, x, 0.36 + j * 0.7, z + i * 0.7, "#7c818b", 0, 0, 10); } }
function garage(f: number): THREE.BufferGeometry {
  const k = new Kit(), W = BOX_GAP, D = GARAGE;
  k.box(W, 0.3, D, 0, -0.13, D / 2, "#80848b").box(W, 6, D - 0.3, 0, -3.25, D / 2 + 0.1, "#23252b").box(0.22, 4, D, -W / 2 + 0.11, 2, D / 2, "#c9ccd3").box(W, 4, 0.2, 0, 2, D - 0.1, "#ffffff", 1).box(W, 0.3, D, 0, 4.12, D / 2, "#2a2c33");
  k.box(0.24, 0.5, D - 0.8, -W / 2 + 0.12, 1.55, D / 2, "#fff", 2).box(0.03, 0.5, D - 0.8, W / 2 - 0.02, 1.55, D / 2, "#fff", 2);
  for (const z of [1.5, 4.4, 7.3]) k.box(7.4, 0.06, 0.2, 0, 3.9, z, "#f4f7ff", 0, 5);
  // Front: pillars, roller door housing, the board's backing, lamps shining on it.
  for (const s of [-1, 1]) k.box(0.62, 3.3, 0.36, s * (W / 2 - 0.31), 1.65, 0.12, "#fff", 1).box(0.07, 3.3, 0.38, s * (W / 2 - 0.68), 1.65, 0.12, "#fff", 3); k.box(W, 0.92, 0.5, 0, 3.76, 0.2, "#16181e").box(7.4, 0.22, 0.24, 0, 3.24, 0.3, "#9aa0aa");
  // Work benches one side, wheels the other, screens above.
  k.box(0.7, 0.95, 5.2, -3.85, 0.5, 5.6, "#fff", 2).box(0.76, 0.06, 5.3, -3.85, 1.0, 5.6, "#1a1c21"); for (let i = 0; i < 4; i++) k.box(0.72, 0.03, 1.2, -3.84, 0.28 + i * 0.2, 4.0 + (i % 2) * 2.6, "#0c0d10");
  for (const z of [3.8, 5.0, 6.2, 7.4]) k.box(0.05, 0.56, 0.94, -W / 2 + 0.28, 2.25, z, "#0a0b0e").box(0.02, 0.48, 0.86, -W / 2 + 0.32, 2.25, z, z > 5.5 ? "#2f8f9a" : "#5a50b0", 0, 1.1);
  tyres(k, 3.85, 3.4, 7, 2); k.box(0.42, 0.05, 5.0, 3.85, 0.74, 5.5, "#8f949e").box(1.5, 0.9, 0.7, 1.6, 0.46, 8.9, "#23262e").box(1.5, 0.08, 0.72, 1.6, 0.95, 8.9, "#fff", 3);
  // Upstairs: a terrace, a glass front with people behind it, a roof with a line of light.
  k.box(W, 0.3, D + 0.5, 0, 4.42, D / 2 - 0.25, "#9fa3aa").box(W, 2.6, 0.08, 0, 5.85, 3.0, "#ffd6a0", 7, 0.8).box(W, 2.7, D - 3.4, 0, 5.9, D / 2 + 1.8, "#24262d"); for (let i = 0; i < 4; i++) k.box(0.08, 2.6, 0.14, -W / 2 + (i + 0.5) * (W / 4), 5.85, 2.94, "#14161b"); k.box(W, 0.1, 0.16, 0, 6.55, 2.94, "#14161b");
  k.box(W, 0.28, D + 1.6, 0, 7.3, D / 2 - 0.7, "#3b3e47").box(W, 0.12, 0.05, 0, 7.3, -1.53, "#fff", 6, 2.4).box(W, 0.02, 4.3, 0, 7.14, 0.75, "#e9dcc6", 0, 0.16).box(W, 0.05, 0.05, 0, 5.62, -0.42, "#c9ccd3").box(W, 0.03, 0.03, 0, 5.2, -0.42, "#c9ccd3"); for (let i = 0; i < 3; i++) k.box(0.04, 1.05, 0.04, -W / 2 + (i + 0.5) * 3, 5.1, -0.42, "#c9ccd3"); k.box(0.16, 2.8, 0.16, -W / 2 + 0.1, 5.9, -1.1, "#3b3e47");
  boom(k, f, false); return k.done();
}
/** An arm over the box: hoses, the driver's number, the lamps. */
function boom(k: Kit, f: number, post: boolean): void {
  const x = f * 3.7; if (post) k.box(0.16, 3.4, 0.16, x, 1.7, 0.75, "#7e838d"); k.box(0.14, 0.14, post ? 5.2 : 4.4, x, 3.32, post ? -1.75 : -2.1, "#7e838d").box(0.05, 0.05, post ? 5 : 4.2, x, 3.18, post ? -1.7 : -2.0, "#fff", 3);
  k.box(0.2, 0.86, 0.34, x, 2.86, -4.2, "#101116"); for (const s of [-1, 1]) { k.tube(0.12, 0.03, 0, x + s * 0.11, 3.07, -4.2, "#ff1606", 4, 9).tube(0.12, 0.03, 0, x + s * 0.11, 2.72, -4.2, "#10ff5a", 5, 7); }
  k.box(0.06, 0.52, 1.02, x, 2.98, -3.2, "#101116"); for (const z of [-1.2, -1.45, -1.7]) k.tube(0.035, 1.5, 1, x, 2.55, z, "#1c1d22", 0, 0, 6).tube(0.06, 0.16, 1, x, 1.76, z, "#fff", 2, 0, 8);
}
/** Ovals: a box behind the wall with a toolbox you can sit on, a canopy, and wheels in rows. */
function stall(f: number): THREE.BufferGeometry {
  const k = new Kit(), W = BOX_GAP; k.box(W, 6, 9.4, 0, -3.02, 5.1, "#34363c");
  k.box(4.6, 1.35, 1.5, 0, 0.9, 2.3, "#fff", 1).box(4.62, 0.22, 1.52, 0, 1.2, 2.3, "#fff", 2).box(4.62, 0.07, 1.52, 0, 1.0, 2.3, "#fff", 3).box(4.8, 0.08, 1.7, 0, 1.62, 2.3, "#1a1c21"); for (const s of [-1, 1]) k.tube(0.24, 0.2, 2, s * 1.6, 0.24, 1.7, "#0e0f11").tube(0.24, 0.2, 2, s * 1.6, 0.24, 2.9, "#0e0f11");
  for (const x of [-1.3, 0, 1.3]) k.box(0.5, 0.08, 0.45, x, 2.1, 2.5, "#22252c").box(0.5, 0.6, 0.07, x, 2.4, 2.75, "#22252c").tube(0.04, 0.45, 1, x, 1.85, 2.5, "#8f949e", 0, 0, 6); for (const x of [-1.3, 0, 1.3]) k.box(0.8, 0.46, 0.05, x, 2.35, 1.62, "#0a0b0e").box(0.72, 0.38, 0.02, x, 2.35, 1.66, x ? "#2f8f9a" : "#5a50b0", 0, 1.1);
  for (const x of [-2.5, 2.5]) for (const z of [1.2, 4.4]) k.box(0.08, 3.75, 0.08, x, 1.87, z, "#8f949e"); k.put(roof(5.4, 3.7, 0.55).translate(0, 3.75, 2.8), "#fff", 1); for (const z of [0.95, 4.65]) k.box(5.4, 0.42, 0.03, 0, 3.6, z, "#fff", z < 2 ? 1 : 2); k.box(5.0, 0.05, 0.12, 0, 3.66, 2.0, "#f4f7ff", 0, 4).box(5.42, 0.06, 0.04, 0, 3.38, 0.94, "#fff", 3);
  tyres(k, f * -3.5, 1.5, 5, 2); k.box(0.42, 0.05, 3.6, f * -3.5, 0.74, 2.9, "#8f949e").box(1.1, 1.1, 0.8, f * 3.5, 0.55, 2.6, "#b43a20").tube(0.22, 1.2, 1, f * 3.4, 0.6, 4.0, "#c9ccd3"); boom(k, f, true); return k.done();
}
function roof(w: number, d: number, h: number): THREE.BufferGeometry { const g = new THREE.BufferGeometry(), a = w / 2, b = d / 2, p = [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b], [-a, h, 0], [a, h, 0]], t = [[0, 4, 5], [0, 5, 1], [2, 5, 4], [2, 4, 3], [3, 4, 0], [1, 5, 2], [0, 1, 2], [0, 2, 3]]; g.setAttribute("position", new THREE.Float32BufferAttribute(t.flat().flatMap((i) => p[i]!), 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(48), 2)); g.computeVertexNormals(); return g; }
/** Where the engineers sit: on the wall, screens towards the lane. */
function perch(): THREE.BufferGeometry {
  const k = new Kit(); k.box(3.3, 0.5, 0.56, 0, 0.25, 0, "#fff", 1).box(3.32, 0.09, 0.58, 0, 0.36, 0, "#fff", 3).box(3.4, 0.06, 0.7, 0, 0.52, 0, "#1a1c21"); for (const x of [-1.62, 1.62]) k.box(0.07, 1.75, 0.07, x, 1.1, 0, "#8f949e"); k.box(3.7, 0.09, 1.15, 0, 2.02, 0.05, "#fff", 1).box(3.72, 0.05, 1.17, 0, 1.95, 0.05, "#fff", 6, 1.6);
  for (let i = 0; i < 4; i++) { const x = -1.17 + i * 0.78; k.box(0.72, 0.44, 0.05, x, 1.28, 0.12, "#0a0b0e").box(0.66, 0.38, 0.02, x, 1.28, 0.155, ["#2f8f9a", "#5a50b0", "#8a7a20", "#2f8f9a"][i]!, 0, 1.2); } return k.done();
}
/** Both ends of the row: a plain hall, and race control with its three floors of glass. */
function hall(w: number, floors: number): THREE.BufferGeometry {
  const k = new Kit(), D = GARAGE, H = floors * 3.6; k.box(w, H + 6, D, 0, (H - 6) / 2, D / 2 + 0.05, "#2a2c34").box(w + 0.02, 3.2, 0.1, 0, 1.6, 0.02, "#1a1c22"); for (let i = 0; i < 9; i++) k.box(w - 1.2, 0.05, 0.05, 0, 0.35 + i * 0.33, -0.04, "#3a3d46");
  for (let q = 1; q < floors; q++) { const y = q * 3.6 + 1.85; k.box(w - 0.6, 2.3, 0.08, 0, y, -0.02, "#ffe2b8", 7, 0.8).box(w + 0.3, 0.2, 0.5, 0, y + 1.5, -0.1, "#9fa3aa"); for (let i = 0; i <= Math.round(w / 1.8); i++) k.box(0.07, 2.3, 0.1, -w / 2 + 0.4 + (i * (w - 0.8)) / Math.round(w / 1.8), y, -0.06, "#14161b"); }
  k.box(w + 0.4, 0.14, 0.06, 0, H + 0.1, -0.4, "#fff", 6, 2.4).box(w + 0.4, 0.3, D + 0.6, 0, H + 0.1, D / 2, "#3b3e47"); return k.done();
}

const CW = 1024, CH = 96;
/** One strip per box: number, name, a sponsor, in the driver's colours. */
function stripes(teams: (Team | undefined)[], place: string | null): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = CW * 2; c.height = CH * 11; const x = c.getContext("2d")!, lum = (h: string) => { const k = new THREE.Color(h); return 0.3 * k.r + 0.6 * k.g + 0.1 * k.b; }, on = (h: string) => (lum(h) > 0.2 ? "#0b0c12" : "#f3f0ea"); x.textBaseline = "middle";
  for (let b = 0; b < 22; b++) {
    const q = teams[b], X = (b % 2) * CW, Y = (b >> 1) * CH, a = q?.look.a ?? "#14161c", k = q ? (Math.abs(lum(q.look.b) - lum(a)) > 0.06 ? q.look.b : q.look.c) : "#f3f0ea"; x.save(); x.beginPath(); x.rect(X, Y, CW, CH); x.clip(); x.fillStyle = a; x.fillRect(X, Y, CW, CH); x.fillStyle = k; x.fillRect(X, Y, 192, CH); if (q) { x.beginPath(); x.moveTo(X + 192, Y); x.lineTo(X + 236, Y); x.lineTo(X + 192, Y + CH); x.fill(); x.fillStyle = q.look.c; x.fillRect(X, Y + CH - 8, CW, 8); }
    x.textAlign = "center"; x.fillStyle = on(k); x.font = `italic 900 82px "Archivo Variable", sans-serif`; x.fillText(q ? String(q.look.num) : place ? "" : "SRL", X + 94, Y + 47, 172); x.textAlign = "left"; x.fillStyle = on(a); const name = (q?.name ?? "").toUpperCase(); fit(x, name, (s) => `italic 800 ${s}px "Archivo Variable", sans-serif`, 58, 500, 22); x.fillText(name, X + 256, Y + 47);
    x.textAlign = "right"; x.globalAlpha = 0.8; x.font = `italic 700 34px "Archivo Variable", sans-serif`; x.fillText(q ? BRANDS[(q.look.num * 7) % 16]! : "", X + CW - 26, Y + 47, 200); x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** The league's colours across a whole wall, or the name of the place. */
function poster(place: string | null): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 768; c.height = 560; const x = c.getContext("2d")!; x.fillStyle = "#101218"; x.fillRect(0, 0, 768, 560); x.save(); x.translate(384, 300); x.rotate(-0.42); [PAL.yellow, PAL.cyan, PAL.pink].forEach((q, i) => { x.fillStyle = q; x.fillRect(-700, 96 + i * 62, 1400, 34); }); x.restore();
  x.fillStyle = "#f3f0ea"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `italic 900 ${place ? 150 : 300}px "Archivo Variable", sans-serif`; if (place) place.split(" ").forEach((w, i) => x.fillText(w, 384, 120 + i * 150, 700)); else x.fillText("SRL", 366, 190); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function signs(place: string | null): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 256; const x = c.getContext("2d")!; x.textAlign = "center"; x.textBaseline = "middle"; const text = (s: string, X: number, y: number, q: number, col = "#f3f0ea") => { x.fillStyle = col; x.font = `italic 900 ${q}px "Archivo Variable", sans-serif`; x.fillText(s, X, y); };
  for (let i = 0; i < 4; i++) { x.fillStyle = "#07080c"; x.fillRect(i * 256, 0, 256, 256); } text("PIT", 128, 92, 120); x.fillStyle = PAL.yellow; for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(52 + i * 56, 168); x.lineTo(84 + i * 56, 168); x.lineTo(112 + i * 56, 200); x.lineTo(84 + i * 56, 232); x.lineTo(52 + i * 56, 232); x.lineTo(80 + i * 56, 200); x.fill(); }
  for (const k of [1, 2]) { const X = k * 256 + 128; x.fillStyle = "#f3f0ea"; x.beginPath(); x.arc(X, 128, 116, 0, 7); x.fill(); x.lineWidth = 22; x.strokeStyle = k === 1 ? "#d3281c" : "#5a5f69"; x.beginPath(); x.arc(X, 128, 104, 0, 7); x.stroke(); text("80", X - 4, 134, 116, "#0b0c12"); if (k === 2) { x.lineWidth = 16; x.beginPath(); x.moveTo(X - 74, 202); x.lineTo(X + 74, 54); x.stroke(); } }
  text(place ? "BOX" : "SRL", 896, 134, 116); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export interface PitTools {
  group: THREE.Group; keep: <T extends { dispose(): void }>(x: T) => T; std: (o: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial; accent: string; lights: number; shadows: boolean;
  /** The barrier's own material, for a wall that matches. */ wall: THREE.Material; wallH: number; /** People, for the terrace: the picture of them for far away with the height of its rows, and somebody at a spot for close by. */ crowd: THREE.Material; tall: number; guest: (x: number, y: number, z: number) => void; /** Out in the world the circuit signs its own walls, not the league. */ place: string | null;
}
/** Puts everything beside the lane. teams: by box. */
export function buildPits(t: Track, teams: (Team | undefined)[], o: PitTools): Pick<PitView, "lamp"> {
  const P = t.pit!, { group, keep, std } = o, oval = rollingStart(t), side = P.side, G = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, hw = (u: number) => t.hw[mod(Math.round((P.s0 + u) / t.ds), t.n)]!;
  /** A spot beside the lane; local x runs along it, z away from the road. */
  const spot = (u: number, off: number, up = 0): Piece => { at(t, P.s0 + u, side * (hw(u) + off), G); return { x: G.x, y: G.y + up, z: G.z, r: Math.atan2(-side * G.tz, side * G.tx) }; };
  const shell = (roughness: number, inside: number) => {
    const m = std({ roughness, envMapIntensity: 0.8, metalness: 0.05 }); m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uAccent: { value: new THREE.Color(o.accent) }, uRoom: { value: 0.35 + 0.65 * o.lights } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aC,iA,iB,iC; attribute vec2 aX; attribute float iL; uniform vec3 uAccent; varying vec3 vC,vL; varying float vE,vK; varying vec2 vR;").replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat q=aX.x; vK=q; vL=position; vR=vec2(position.x+fract(instanceMatrix[3].x*.37)*90.,position.y); vC=q<.5?aC:q<1.5?iA:q<2.5?iB:q<3.5?iC:q>5.5&&q<6.5?uAccent:aC; vE=q<3.5||q>5.5?aX.y:q<4.5?aX.y*step(.5,iL)*step(iL,1.5):aX.y*step(1.5,iL);");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vC,vL; varying float vE,vK; varying vec2 vR; uniform float uRoom; float h2(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }").replace("#include <color_fragment>", "diffuseColor.rgb=vC*.9; if(vE>0.) diffuseColor.rgb*=vK>6.5?.03:.2;").replace("#include <roughnessmap_fragment>", "float roughnessFactor=vK>6.5?.12:roughness;").replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\nif(vK>6.5){ vec2 q=vR/vec2(2.25,2.6), id=floor(q), f=fract(q); float on=.25+.75*h2(id); // a lamp under the ceiling, things and people standing before the glass
  float g=(.35+.9*smoothstep(.35,.95,f.y))*on; float px=fract(vR.x*.9+id.x*.37), h=.32+.34*h2(vec2(floor(vR.x*.9+id.x*.37),7.)); float man=step(h2(vec2(floor(vR.x*.9+id.x*.37),3.)),.5)*smoothstep(.16,.13,abs(px-.5)*(1.+1.3*smoothstep(h-.10,h,f.y)))*step(f.y,h+.02); g*=1.-.8*man; g*=.8+.35*h2(floor(vR*vec2(3.,2.))); totalEmissiveRadiance+=vC*g*vE*uRoom; }
else totalEmissiveRadiance+=vC*vE;${inside ? `\nif(vL.y<3.95&&vL.y>-.05&&vL.z>.32) totalEmissiveRadiance+=vC*vec3(1.,.97,.92)*(.10+.34*smoothstep(0.,3.6,vL.y))*smoothstep(.3,2.4,vL.z)*${inside.toFixed(2)};` : ""}`);
    }; return m;
  };
  const colours = (list: (Team | undefined)[]): Float32Array[] => ["a", "b", "c"].map((k) => { const v = new Float32Array(list.length * 3); list.forEach((q, i) => { const c = new THREE.Color(q ? (q.look as unknown as Record<string, string>)[k]! : k === "a" ? "#2b2d36" : k === "b" ? "#6d727c" : o.accent); v.set([c.r, c.g, c.b], i * 3); }); return v; });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  const place = (g: THREE.BufferGeometry, m: THREE.Material, list: Piece[], cast: boolean): THREE.InstancedMesh => { keep(g); keep(m); const im = new THREE.InstancedMesh(g, m, list.length); list.forEach((p, i) => im.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.setFromAxisAngle(UP, p.r), ONE))); im.computeBoundingSphere(); im.castShadow = cast && o.shadows; im.receiveShadow = true; group.add(im); return im; };
  const dress = (g: THREE.BufferGeometry, list: (Team | undefined)[]): THREE.InstancedBufferAttribute => { const [a, b, c] = colours(list) as [Float32Array, Float32Array, Float32Array]; g.setAttribute("iA", new THREE.InstancedBufferAttribute(a, 3)); g.setAttribute("iB", new THREE.InstancedBufferAttribute(b, 3)); g.setAttribute("iC", new THREE.InstancedBufferAttribute(c, 3)); const l = new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1); g.setAttribute("iL", l); return l; };

  const boxes = Array.from({ length: BOXES }, (_, b) => spot(P.first + b * BOX_GAP, P.front)), by = boxes.map((_, b) => teams[b]);
  const unit = oval ? stall(side) : garage(side), lamps = dress(unit, by); place(unit, shell(0.55, oval ? 0.8 * o.lights : 1), boxes, true);
  // Boards: over the door, over the car, on the back wall.
  const cell = (g: THREE.BufferGeometry, part: number) => { const u = g.attributes.uv!; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * part); return g; }, x = side * 3.7, face = (w: number, h: number) => new THREE.PlaneGeometry(w, h), boards = [cell(face(1, 0.5), 0.1875).rotateY(Math.PI / 2).translate(x + 0.04, 2.98, -3.2), cell(face(1, 0.5), 0.1875).rotateY(-Math.PI / 2).translate(x - 0.04, 2.98, -3.2)];
  if (oval) boards.push(face(4.5, 0.42).rotateY(Math.PI).translate(0, 3.6, 0.92)); else boards.push(face(8.6, 0.806).rotateY(Math.PI).translate(0, 3.76, -0.06), cell(face(3.4, 1.7), 0.1875).rotateY(Math.PI).translate(-0.2, 2.25, GARAGE - 0.24));
  const bg = mergeGeometries(boards)!, iu = new Float32Array(BOXES * 2); for (let b = 0; b < BOXES; b++) { iu[b * 2] = (b % 2) / 2; iu[b * 2 + 1] = 1 - ((b >> 1) + 1) / 11; } bg.setAttribute("iU", new THREE.InstancedBufferAttribute(iu, 2));
  const bm = std({ roughness: 0.45, envMapIntensity: 0.6 }), tex = keep(stripes(by, o.place)); bm.onBeforeCompile = (s) => { s.uniforms.uT = { value: tex }; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 iU; varying vec2 vB;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvB=iU+(uv*vec2(.998,.96)+vec2(.001,.02))*vec2(.5,1./11.);"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uT; varying vec2 vB;").replace("#include <color_fragment>", "diffuseColor.rgb=texture2D(uT,vB).rgb;").replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*${(0.12 + 0.5 * o.lights).toFixed(2)};`); }; place(bg, bm, boxes, false);

  // The wall between lane and road.
  {
    const pos: number[] = [], uv: number[] = [], b: number[] = [], H = o.wallH, half = 0.25, n = Math.ceil((P.w1 - P.w0) / 3), quad = (p: number[][], t2: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]!); uv.push(...t2[i]!); b.push(3); } };
    const row = Array.from({ length: n + 1 }, (_, i) => { const u = P.w0 + ((P.w1 - P.w0) * i) / n; return [-half, half].map((h) => { const q = spot(u, P.wall + h); return [q.x, q.y, q.z, u + P.s0]; }); }), up = (q: number[], y: number) => [q[0]!, q[1]! + y, q[2]!];
    for (let i = 0; i < n; i++) { const [a, c] = row[i]! as [number[], number[]], [d, e] = row[i + 1]! as [number[], number[]], u0 = a[3]!, u1 = d[3]!; quad([up(a, -0.3), up(d, -0.3), up(d, H), up(a, H)], [[u0, -0.3], [u1, -0.3], [u1, H], [u0, H]]); quad([up(c, -0.3), up(e, -0.3), up(e, H), up(c, H)], [[-u0, -0.3], [-u1, -0.3], [-u1, H], [-u0, H]]); quad([up(a, H), up(d, H), up(e, H), up(c, H)], [[u0, H], [u1, H], [u1, H + 0.3], [u0, H + 0.3]]); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("aB", new THREE.Float32BufferAttribute(b, 1)); g.computeVertexNormals(); keep(g); const m = new THREE.Mesh(g, o.wall); m.castShadow = o.shadows; m.receiveShadow = true; m.frustumCulled = false; group.add(m);
    // Something soft at both ends, painted so that nobody misses it.
    const k = new Kit(); for (let i = 0; i < 6; i++) k.tube(0.42 - i * 0.025, 1.12, 1, i * 0.62, 0.5, 0, i % 2 ? "#101116" : "#d9c21e", 0, i % 2 ? 0 : 0.12, 16); k.box(0.06, 0.5, 0.9, 3.72, 0.75, 0, "#d9c21e", 0, 0.5); const nose = k.done(); dress(nose, [undefined, undefined]); const A = spot(P.w0 - 0.4, P.wall), Z = spot(P.w1 + 0.4, P.wall); if (side > 0) A.r += Math.PI; else Z.r += Math.PI; place(nose, shell(0.8, 0), [A, Z], true);
    const seats: Piece[] = [], who: (Team | undefined)[] = []; for (let i = 0; i < BOXES; i += 2) { seats.push(spot(P.first + i * BOX_GAP + 2.5, P.wall, H)); who.push(by[i]); } const pg = perch(); dress(pg, who); place(pg, shell(0.5, 0), seats, true);
  }
  if (!oval) {
    // Guests on the terrace, more of them near race control.
    const rows: THREE.BufferGeometry[] = []; for (const [r, z] of [0.05, 0.9].entries()) { const g = new THREE.PlaneGeometry(BOX_GAP, o.tall).rotateY(Math.PI).translate(0, 4.52 + o.tall / 2, z), u = g.attributes.uv!; for (let i = 0; i < 4; i++) u.setXY(i, u.getX(i) * 0.29 + r * 0.41, (r * 2 + u.getY(i)) / 4); rows.push(g); }
    const g = mergeGeometries(rows)!, open_ = boxes.filter((_, b) => b % 5 !== 3), im = place(g, o.crowd, open_, false); im.receiveShadow = false; open_.forEach((q, b) => { const c = Math.cos(q.r), s = Math.sin(q.r); for (let i = 0; i < 13; i++) { const f = Math.sin(b * 37.7 + i * 91.3) * 0.5 + 0.5, a = (i / 12 - 0.5) * (BOX_GAP - 0.6) + f * 0.4, z = i % 2 ? 0.95 : 0.05; if (f > 0.2) o.guest(q.x + a * c + z * s, q.y + 4.57, q.z - a * s + z * c); } });
  }
  if (!oval) { const w0 = 13, w1 = 17, a = hall(w0, 2), b = hall(w1, 4); for (const [g, u] of [[a, P.first - BOX_GAP / 2 - w0 / 2], [b, P.first + (BOXES - 0.5) * BOX_GAP + w1 / 2]] as const) { dress(g, [undefined]); place(g, shell(0.6, 0), [spot(u, P.front)], true); }
    // The end wall is the first thing a driver sees on the way in.
    const m = keep(std({ map: keep(poster(o.place)), roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0.06 + 0.3 * o.lights })); m.emissiveMap = m.map; const q = new THREE.Mesh(keep(new THREE.PlaneGeometry(GARAGE - 0.4, 7)), m), at0 = spot(P.first - BOX_GAP / 2 - w0 - 0.03, P.front + GARAGE / 2 + 0.05, 3.55); q.position.set(at0.x, at0.y, at0.z); q.rotation.y = at0.r + (side > 0 ? -Math.PI / 2 : Math.PI / 2); group.add(q);
  }

  // Gantries at the two speed limit lines, and a sign where the lane begins.
  {
    const steel = keep(std({ color: 0x1c1e25, metalness: 0.6, roughness: 0.4 })), tx = keep(signs(o.place)), sign = (w: number, k: number) => { const g = new THREE.PlaneGeometry(w, w), u = g.attributes.uv!; for (let i = 0; i < 4; i++) u.setX(i, (u.getX(i) + k) / 4); const m = new THREE.Mesh(keep(g), face1); return m; }, face1 = keep(new THREE.MeshBasicMaterial({ map: tx, color: new THREE.Color(1, 1, 1).multiplyScalar(0.75 + 0.75 * o.lights), side: THREE.DoubleSide }));
    const stand = (u: number, off: number) => { at(t, P.s0 + u, side * (hw(u) + off), G); const g = new THREE.Group(); g.position.set(G.x, G.y, G.z); g.rotation.y = Math.atan2(-G.tx, -G.tz); group.add(g); return g; }, bar = (g: THREE.Group, w: number, h: number, d: number, x2: number, y: number, z: number) => { const m = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), steel); m.position.set(x2, y, z); m.castShadow = o.shadows; g.add(m); };
    const mid = (P.wall + P.front) / 2, wide = P.front - P.wall - 0.3; for (const [u, k] of [[P.a, 1], [P.c, 2]] as const) { const g = stand(u, mid); bar(g, 0.3, 4.6, 0.3, -wide / 2, 2.3, 0); bar(g, 0.3, 4.6, 0.3, wide / 2, 2.3, 0); bar(g, wide + 0.3, 0.35, 0.35, 0, 4.6, 0); const s = sign(1.35, k); s.position.set(side * (P.lane - mid), 4.6, 0.24); g.add(s); bar(g, 1.5, 1.5, 0.3, side * (P.lane - mid), 4.6, 0.05); for (const q of [-1, 1]) { const m = new THREE.Mesh(keep(new THREE.BoxGeometry(0.2, 0.2, 0.06)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(k === 1 ? 0xffa21a : 0x2dff6a).multiplyScalar(2.2) }))); m.position.set(side * (P.lane - mid) + q * 1.05, 4.6, 0.22); g.add(m); } }
    const g = stand(14, Math.max(3.4, pathO(P, 14) + 4)); bar(g, 0.1, 1.7, 0.1, 0, 0.85, 0); const s = sign(1.2, 0); s.position.set(0, 2.1, 0.06); g.add(s); bar(g, 1.26, 1.26, 0.08, 0, 2.1, 0);
  }
  return { lamp: (car, state) => { const b = boxOf(car); if (lamps.getX(b) !== state) { lamps.setX(b, state); lamps.needsUpdate = true; } } };
}
/** Teams in the order of their boxes. */
export function byBox(teams: Team[] | undefined): (Team | undefined)[] { const out: (Team | undefined)[] = new Array(BOXES).fill(undefined); teams?.forEach((q, car) => { if (car < BOXES) out[boxOf(car)] = q; }); return out; }
