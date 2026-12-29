/**
 * The car from above, for the car data: the real model with its own paint, number and dents, in the even light of a studio. It is drawn once into a small picture of its own and read back without making the page wait.
 * The fourth channel says which part of the car a dot belongs to, so that the panel can colour each part by what has happened to it.
 */
import * as THREE from "three";
import { coat, SKIN, SKIN_IN, VERT_BODY, VERT_HEAD, VERT_IN, VERT_SET } from "./carmat.ts";
import { engine } from "../engine.ts";
import type { CarView } from "./fleet.ts";
import type { Look } from "./looks.ts";
import { REGION } from "./regions.ts";

export interface Plan { w: number; h: number; /** Red, green, blue and the part, row by row from the nose. */ px: Uint8Array }
/** What the panel has to know about a car to draw round the picture. x to the right, z to the rear, m from the middle of the car. */
export interface Sketch { x0: number; z0: number; w: number; l: number; seat: { x: number; z: number }; wheel: { x: number; z: number }; helmet: [string, string]; suit: string; shoot: () => Promise<Plan>; dispose: () => void }
/** Dots for one metre. */ const FINE = 112;

const vertex = /* glsl */ `${VERT_IN} uniform vec4 uWheelAt; ${VERT_HEAD} varying vec3 vN; varying float vUp;
void main(){ vec3 transformed=position; ${VERT_SET} ${VERT_BODY}
int part=int(vMat.w+.5); if((part==1&&uHide.x>.5)||((part==2||part==4)&&uHide.y>.5)||(part==3&&uHide.z>.5)) transformed=vec3(0.,-50.,0.);
vN=normal; vUp=transformed.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.); }`;
const fragment = /* glsl */ `varying vec4 vCol; varying vec4 vMat; varying float vShade; varying vec3 vObj,vObjN,vN; varying float vCrush,vUp; uniform float uPaint; uniform vec4 uParts;
float hash31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
${SKIN_IN}
${SKIN}
void main(){
  vec3 n=normalize(vN), c; float gloss=.35; int kind=int(vMat.z+.5), part=int(vMat.w+.5); if(vCrush>.02) n=normalize(mix(n,normalize(cross(dFdx(vObj),dFdy(vObj)))*vec3(1.,1.,1.),clamp(vCrush*6.,0.,.7))); if(n.y<0.) n=-n;
  if(uPaint>1.5){ c=vec3(.012,.018,.028); gloss=1.; } else if(uPaint>.5){ ${coat(0)} c=col; gloss=.8; } else { c=vCol.a>.5?(vCol.a>3.5?uA:vCol.a>2.5?uC:vCol.a>1.5?uB:uA):vCol.rgb; gloss=(1.-vMat.x)*.7; if(kind==1) c=vec3(.75,.02,.015); if(kind==2||kind==6) c=vec3(.85,.87,.9); if(kind==4) c=vec3(.01,.03,.05); }
  /* Light from the front left, a second softer one from behind, and a little from everywhere, so that a black car is still a car. */
  vec3 k=normalize(vec3(-.55,.75,-.45)), b=normalize(vec3(.5,.6,.7)), v=vec3(0.,1.,0.); float sh=clamp(vShade,.15,1.), d=max(dot(n,k),0.)*.95+max(dot(n,b),0.)*.28+.24; vec3 o=c*d*mix(.45,1.,sh);
  o+=gloss*(pow(max(dot(n,normalize(k+v)),0.),60.)*.55+pow(max(dot(n,normalize(b+v)),0.),24.)*.10)*sh; o+=(.018+.10*pow(1.-n.y,2.)*gloss)*sh; o*=mix(.72,1.06,smoothstep(.05,.75,vUp)); if(vCrush>.03) o*=1.-.45*clamp(vCrush*2.2,0.,1.)*hash31(floor(vObj*70.));
  int at=part==1?${REGION.wingF}:(part==2||part==4)?${REGION.wingR}:(part==5||part==6||uPaint>1.5)?${REGION.rest}:vObj.z<uParts.x?${REGION.front}:vObj.z>uParts.y?${REGION.rear}:abs(vObj.x)<uParts.z?${REGION.rest}:vObj.x<0.?${REGION.left}:${REGION.right};
  gl_FragColor=vec4(pow(clamp(o,0.,1.),vec3(1./2.2)),float(at)*30./255.); }`;

/** Takes the picture of one car as it looks now. */
export function sketch(v: CarView, look: Look): Sketch {
  const S = v.shape, L = S.lods[1]!, box = new THREE.Box3(); for (const g of [L.paint, L.trim]) box.union(g.boundingBox!); const s = S.spec, half = Math.max(-box.min.x, box.max.x, s.tf + s.wf / 2, s.tr + s.wr / 2) + 0.05, z0 = Math.min(box.min.z, -s.a - s.rf) - 0.05, z1 = Math.max(box.max.z, s.b + s.rr) + 0.05;
  const w = Math.round(half * 2 * FINE), h = Math.round((z1 - z0) * FINE), parts = new THREE.Vector4(-s.a * (s.openWheel ? 0.62 : 0.52), s.b * (s.openWheel ? 0.5 : 0.62), half * (s.openWheel ? 0.12 : 0.36), 0);
  const make = (paint: number): THREE.ShaderMaterial => new THREE.ShaderMaterial({ uniforms: { ...v.U, uPaint: { value: paint }, uParts: { value: parts } }, vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, toneMapped: false, blending: THREE.NoBlending });
  /* Kept from picture to picture, or the shaders would be built again each time. */ let mats: THREE.ShaderMaterial[] = [];
  const shoot = async (): Promise<Plan> => {
    const r = engine.renderer, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-half, half, (z1 - z0) / 2, -(z1 - z0) / 2, 0.1, 9), rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); if (!mats.length) mats = [make(1), make(0), make(2)]; cam.up.set(0, 0, -1); cam.position.set(0, 5, (z0 + z1) / 2); cam.lookAt(0, 0, (z0 + z1) / 2);
    [L.paint, L.trim, L.glass].forEach((g, i) => { if (!g) return; const m = new THREE.Mesh(g, mats[i]!); m.frustumCulled = false; scene.add(m); });
    try {
      if (r.extensions.has("KHR_parallel_shader_compile")) await r.compileAsync(scene, cam); const was = r.getRenderTarget(), clear = r.getClearAlpha(), tint = r.getClearColor(new THREE.Color()), auto = r.autoClear; r.setClearColor(0x000000, 0); r.autoClear = true; r.setRenderTarget(rt); r.render(scene, cam); r.setRenderTarget(was); r.setClearColor(tint, clear); r.autoClear = auto;
      const raw = new Uint8Array(w * h * 4); await r.readRenderTargetPixelsAsync(rt, 0, 0, w, h, raw); const px = new Uint8Array(raw.length); for (let y = 0; y < h; y++) px.set(raw.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4); for (let i = 3; i < px.length; i += 4) px[i] = Math.round(px[i]! / 30); return { w, h, px };
    } finally { rt.dispose(); }
  };
  return { x0: -half, z0, w: half * 2, l: z1 - z0, seat: { x: S.seat.x, z: S.seat.z }, wheel: { x: S.steer.x, z: S.steer.z }, helmet: [look.helmet, look.helmet2], suit: look.a, shoot, dispose: () => { for (const m of mats) m.dispose(); mats = []; } };
}
