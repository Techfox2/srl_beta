/** Reflections: small painted worlds turned into environment maps. What the bodywork mirrors is half of what makes it read as metal. */
import * as THREE from "three";
import type { TimeOfDay } from "../../sim/track.ts";
import { again } from "./photo.ts";
/** Ultra on a PC: the surroundings are kept four times as finely, so that paint and glass mirror shapes and not only colours. */
export const fine = { on: false };
import { picture } from "./pictures.ts";

export interface Mood {
  zenith: string; horizon: string; glow: string; glowAt: number; glowSize: number; ground: string;
  /** Key light: colour, strength, elevation and azimuth. */ key: string; keyI: number; keyEl: number; keyAz: number;
  ambient: number; fog: string; fogD: number; stars: number; clouds: number; cloud: string; exposure: number;
  /** Floodlight pools and lamps on? */ lights: number; wet: boolean; /** 1: no air at all, stars in every direction. */ space?: number;
}
export const MOODS: Record<TimeOfDay, Mood> = {
  night: { zenith: "#04060f", horizon: "#141c38", glow: "#6b3a78", glowAt: 0.6, glowSize: 0.35, ground: "#0a0b10", key: "#dfe8ff", keyI: 5.2, keyEl: 0.95, keyAz: 0.8, ambient: 0.9, fog: "#0c1124", fogD: 0.00125, stars: 1, clouds: 0.25, cloud: "#1a2038", exposure: 1.15, lights: 1, wet: false },
  dusk: { zenith: "#24489a", horizon: "#e8b08c", glow: "#ffc684", glowAt: 2.4, glowSize: 0.5, ground: "#1a1518", key: "#ffca98", keyI: 7.8, keyEl: 0.24, keyAz: 2.4, ambient: 1.1, fog: "#9c93a4", fogD: 0.0006, stars: 0.2, clouds: 0.6, cloud: "#ffd6c4", exposure: 1.24, lights: 0.55, wet: false },
  dawn: { zenith: "#3a72b0", horizon: "#f6cda4", glow: "#ffeabf", glowAt: 1.2, glowSize: 0.55, ground: "#23262a", key: "#ffd9a0", keyI: 8.0, keyEl: 0.36, keyAz: 1.2, ambient: 0.8, fog: "#bcc2cc", fogD: 0.001, stars: 0, clouds: 0.5, cloud: "#fff0e4", exposure: 1.32, lights: 0.1, wet: false },
  day: { zenith: "#2468b8", horizon: "#b4d6ec", glow: "#ffffff", glowAt: 0.4, glowSize: 0.3, ground: "#33363a", key: "#fff2da", keyI: 8.6, keyEl: 0.85, keyAz: 0.4, ambient: 0.8, fog: "#b4cbdc", fogD: 0.0005, stars: 0, clouds: 0.55, cloud: "#ffffff", exposure: 1.12, lights: 0, wet: false },
  rain: { zenith: "#3a4650", horizon: "#76838d", glow: "#8a9aa4", glowAt: 0.8, glowSize: 0.6, ground: "#17191c", key: "#d6e2ec", keyI: 2.6, keyEl: 1.0, keyAz: 0.8, ambient: 1.5, fog: "#66727c", fogD: 0.0017, stars: 0, clouds: 1, cloud: "#8d9aa4", exposure: 1.12, lights: 0.55, wet: true },
};
/** Where there is no air: stars all round, the milky way, a hard sun. For reflections, light from what lies below. */
const SPACE = /* glsl */ `varying vec3 vD; uniform vec3 uZ,uH,uG,uB,uC,uK,uF; uniform vec4 uS; uniform float uT,uHolo;
  float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,r=0.; for(int i=0;i<4;i++){ r+=a*n2(p); p=p*2.03+17.; a*=.5; } return r; }
  float sky3(vec3 d){ vec3 w=pow(abs(d),vec3(4.)); w/=w.x+w.y+w.z; return fbm(d.yz*3.1)*w.x+fbm(d.zx*3.1+7.)*w.y+fbm(d.xy*3.1+3.)*w.z; }
  void main(){ vec3 d=normalize(vD), k=vec3(sin(uK.y)*cos(uK.x),sin(uK.x),-cos(uK.y)*cos(uK.x)), a=abs(d), c=vec3(.0015,.0018,.003); float sd=max(dot(d,k),0.);
    vec2 u; float f; if(a.x>a.y&&a.x>a.z){ u=d.yz/a.x; f=d.x>0.?1.:2.; } else if(a.y>a.z){ u=d.xz/a.y; f=d.y>0.?3.:4.; } else { u=d.xy/a.z; f=d.z>0.?5.:6.; }
    if(uK.z<.5){ for(int i=0;i<2;i++){ vec2 g=u*(i==0?46.:104.)+f*19.7, id=floor(g); float s=h2(id); vec2 o=fract(g)-.5-(vec2(h2(id+7.),h2(id+13.))-.5)*.7; c+=mix(vec3(1.,.82,.66),vec3(.7,.84,1.),h2(id+5.))*step(.90,s)*smoothstep(i==0?.075:.12,0.,length(o))*(i==0?.35+3.2*pow(h2(id+3.),5.):.5); }
      float b=dot(d,normalize(vec3(.42,.70,-.58))), band=exp(-b*b*11.), n=sky3(d*1.4), m=sky3(d*3.7+2.); c+=band*(mix(vec3(.07,.09,.17),vec3(.20,.18,.22),smoothstep(.35,.7,n))*smoothstep(.25,.75,n)*.22)*(1.-.85*smoothstep(.46,.60,m)*exp(-b*b*60.));
      c+=uG*(smoothstep(.99976,.99988,sd)*60.+pow(sd,2600.)*6.+pow(sd,90.)*.12+pow(sd,14.)*.02); }
    else { c+=uB*smoothstep(.25,-.7,d.y)*.55+uG*(pow(sd,350.)*26.+pow(sd,12.)*.12); }
    gl_FragColor=vec4(c,1.); }`;
/** Clouds are worked out by tools/sky/clouds.py: heaps on a fine day, the same with the sun low, and a grey lid. Which of them hangs there: */
const cover = (m: Mood): "fair" | "low" | "grey" => (m.wet || m.clouds > 0.8 ? "grey" : m.keyEl < 0.6 ? "low" : "fair"), skies = new Map<string, THREE.Texture>();
function clouds(m: Mood): THREE.Texture | null { const k = cover(m), i = picture(`sky-${k}`); if (!i) return null; let t = skies.get(k); if (!t) { t = new THREE.Texture(i); t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; skies.set(k, t); } return t; }
/** By day the sky is brighter than anything on the ground. */ const liftOf = (m: Mood): number => (m.lights < 0.5 && !m.wet && !m.space ? 1.32 : 1);
/** How bright the sun makes them, and the rest of the sky. */ const SHINE = { fair: [15, 0.95], low: [12, 0.8], grey: [9, 1.0] } as const;
export const skyMaterial = (m: Mood, forEnv = false): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uZ: { value: new THREE.Color(m.zenith) }, uH: { value: new THREE.Color(m.horizon) }, uG: { value: new THREE.Color(m.glow) }, uB: { value: new THREE.Color(m.ground) }, uC: { value: new THREE.Color(m.cloud) }, uS: { value: new THREE.Vector4(m.glowAt, m.glowSize, m.stars, m.clouds) }, uK: { value: new THREE.Vector3(m.keyEl, m.keyAz, forEnv ? 1 : 0) }, uT: { value: 0 }, uHolo: { value: forEnv ? 0 : 1 }, uF: { value: new THREE.Color(m.fog) }, uSky: { value: m.space ? null : clouds(m) }, uKey: { value: new THREE.Color(m.key).multiplyScalar(Math.min(1, m.keyI / 7)) }, uCl: { value: new THREE.Vector4(...SHINE[cover(m)], m.space || !clouds(m) ? 0 : Math.min(1, m.clouds * 1.9), cover(m) === "grey" ? 1 : 0) }, uLift: { value: forEnv ? 1 : liftOf(m) } },
  vertexShader: "varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }",
  fragmentShader: m.space ? SPACE : /* glsl */ `varying vec3 vD; uniform vec3 uZ,uH,uG,uB,uC,uK,uF,uKey; uniform vec4 uS,uCl; uniform float uT,uHolo,uLift; uniform sampler2D uSky;
  float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,r=0.; for(int i=0;i<5;i++){ r+=a*n2(p); p=p*2.03+17.; a*=.5; } return r; }
  void main(){ vec3 d=normalize(vD); float e=d.y, az=atan(d.x,-d.z); vec3 k=vec3(sin(uK.y)*cos(uK.x),sin(uK.x),-cos(uK.y)*cos(uK.x)); float sd=max(dot(d,k),0.), open_=1.-smoothstep(.8,1.,uS.w);
    float da=abs(mod(az-uS.x+3.14159,6.28318)-3.14159);
    // The colour of a sunset lies on the sun's side; opposite, the horizon is pale and cool.
    float hl=dot(uH,vec3(.3,.6,.1)); vec3 hz=mix(mix(uH,hl*vec3(.86,.98,1.22),.62*step(uS.z,.5)),uH,exp(-da*da*.55)); vec3 c=mix(hz,uZ,pow(clamp(e,0.,1.),.42));
    c+=uG*exp(-da*da/(uS.y*2.2))*exp(-abs(e)*7.)*.85;
    // Light round the sun, or a small moon at night.
    float night=smoothstep(.5,1.,uS.z); c+=uG*(pow(sd,7.)*.16+pow(sd,60.)*.32)*open_*(1.-.9*night);
    if(e>0.){
      if(uS.z>0.){ vec2 g=vec2(az*42.,asin(e)*60.); vec2 id=floor(g); float s=h2(id); vec2 o=fract(g)-.5-(vec2(h2(id+7.),h2(id+13.))-.5)*.7; c+=vec3(.8,.87,1.)*step(.93,s)*smoothstep(.08,0.,length(o))*uS.z*(.3+2.*h2(id+3.))*smoothstep(.02,.3,e); }
      if(uK.z<.5) c+=mix(uG,vec3(.9,.95,1.),night)*open_*(smoothstep(mix(.99978,.99990,night),mix(.99990,.99996,night),sd)*mix(26.,2.6,night)+pow(sd,1400.)*mix(3.,.35,night));
      // Clouds: sunlight thrown at you, light of the sky, and how much of the blue they hide. Far away the haze takes them.
      if(uCl.z>0.){ vec2 s=vec2(fract((az-uK.y)/6.283185+.5+uT*.00005),pow(asin(min(e,1.))/1.570796,1./1.7)); s.y=clamp(s.y,.002,.998); vec3 cl=vec3(texture2D(uSky,vec2(s.x,(s.y+2.)/3.)).r,texture2D(uSky,vec2(s.x,(s.y+1.)/3.)).r,texture2D(uSky,vec2(s.x,s.y/3.)).r);
        vec2 q=d.xz/(e+.10); float n=fbm(q*9.+uT*.01)-.5; float a=clamp(cl.z+n*cl.z*(1.-cl.z)*2.2,0.,1.), sh=cl.x*cl.x*1.2*uCl.x; /* The shady side of a cloud sees the blue above it, not the glow behind it. */ vec3 am=mix(mix(hz,uZ,.55+.30*step(uK.x,.6))*(1.+.5*step(uK.x,.6)),uC,uCl.w);
        vec3 cc=mix(vec3(1.),uC,.35+.65*uCl.w)*uKey*sh*(1.+n*.35)*(1.-.82*night)+am*cl.y*uCl.y*(1.+n*.2)+uG*(.06*night)*cl.y; float far=exp(-e*7.); cc=mix(cc,hz*cl.z,far); a*=uCl.z*(1.-.8*pow(sd,900.)*open_); c=c*(1.-a)+cc*uCl.z*(cl.z>.001?a/(cl.z*uCl.z+1e-4):0.); }
      c*=uLift;
    } else c=uK.z<.5&&uHolo<.5?uF:mix(uH*.5,uB,smoothstep(0.,.12,-e)); // out in the world the haze goes on below the horizon
    if(uK.z>.5){ c+=uG*pow(sd,350.)*20.; /* What stands on the horizon is dark. It is that edge in the bodywork that makes it look like metal. */ float top=.045+.075*fbm(vec2(az*3.3,2.))+.035*n2(vec2(az*23.,5.)); vec3 wood=mix(uB*.8+vec3(.012,.020,.008)*(1.-night),uH*.22,.35); c=mix(c,wood,smoothstep(top+.012,top-.004,e)*smoothstep(-.03,.0,e)); }
    gl_FragColor=vec4(c,1.); }`,
});

/** The colour of the sky at the horizon, on the side somebody looks to. Everything far away fades into it. */
export const HAZE = /* glsl */ `uniform vec3 uHH,uHG,uHK; uniform vec4 uHS;
vec3 hazeAt(vec3 w){ vec3 d=normalize(w); float az=atan(d.x,-d.z), da=abs(mod(az-uHS.x+3.14159,6.28318)-3.14159), hl=dot(uHH,vec3(.3,.6,.1)), sd=max(dot(d,uHK),0.); vec3 c=mix(mix(uHH,hl*vec3(.86,.98,1.22),.62*step(uHS.z,.5)),uHH,exp(-da*da*.55)); return (c*.94+uHG*(exp(-da*da/(uHS.y*2.2))*.62+pow(sd,7.)*.12))*uHS.w; }`;
export const hazeOf = (m: Mood): Record<string, THREE.IUniform> => ({ uHH: { value: new THREE.Color(m.horizon) }, uHG: { value: new THREE.Color(m.glow) }, uHK: { value: new THREE.Vector3(Math.sin(m.keyAz) * Math.cos(m.keyEl), Math.sin(m.keyEl), -Math.cos(m.keyAz) * Math.cos(m.keyEl)) }, uHS: { value: new THREE.Vector4(m.glowAt, m.glowSize, m.stars, liftOf(m)) } });
/** The surroundings as reflections need them. The texture belongs to a render target with three dozen parts, and three.js only lets go of all that with the target itself. So the two go together. `set` puts up the scene, `after` clears it away. */
export function blurred(r: THREE.WebGLRenderer, set: () => THREE.Scene, sigma: number, near: number, far: number, after: () => void = () => undefined): THREE.Texture {
  const once = (): THREE.WebGLRenderTarget => { const gen = new THREE.PMREMGenerator(r), to = gen.fromScene(set(), sigma, near, far, fine.on ? { size: 512 } : {}); gen.dispose(); after(); return to; }, to = once();
  to.texture.addEventListener("dispose", () => to.dispose()); again(to, () => { const n = once(), gen = new THREE.PMREMGenerator(r); gen.fromCubemap(n.texture as THREE.CubeTexture, to as THREE.WebGLCubeRenderTarget); gen.dispose(); n.dispose(); }); return to.texture;
}
/** The light in a room where everything stands, caught for its own reflections. */
export function caught(r: THREE.WebGLRenderer, s: THREE.Scene, far: number): THREE.Texture { let was: THREE.Texture | null = null; return blurred(r, () => { was = s.environment; s.environment = null; return s; }, 0.02, 0.05, far, () => { s.environment = was; }); }
/** Paints the reflection world: sky, a dark ground, and rows of lamps for the clearcoat to catch. */
export function makeEnv(renderer: THREE.WebGLRenderer, m: Mood, studio = false): THREE.Texture {
  let s!: THREE.Scene; return blurred(renderer, () => (s = surroundings(m, studio)), 0.012, 0.1, 200, () => s.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }));
}
function surroundings(m: Mood, studio: boolean): THREE.Scene {
  const s = new THREE.Scene();
  if (!studio) {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 24), skyMaterial(m, true)); s.add(sky);
  } else s.background = new THREE.Color(0x050609);
  const lamp = (x: number, y: number, z: number, w: number, h: number, i: number, c = 0xffffff) => {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); q.position.set(x, y, z); q.lookAt(0, 0, 0); s.add(q);
  };
  if (studio) {
    // Two long softboxes overhead with a dark gap between them draw the car's spine; strips at the sides draw its shoulders.
    lamp(-1.7, 7, 0, 2.0, 13, 8.5); lamp(1.9, 7, 0, 1.1, 13, 6, 0xeaf4ff); lamp(-7, 3.1, 0, 0.9, 12, 11, 0xe4f4ff); lamp(7, 2.7, 0, 0.7, 12, 9, 0xffeede); lamp(-8, 1.25, 0, 0.22, 11, 5, 0x9fd8ff); lamp(8, 1.15, 0, 0.22, 11, 5, 0xffc7e4);
    lamp(0, 3.6, -10, 9, 0.9, 6); lamp(0, 3.0, 10, 9, 0.7, 5, 0xffd9ea); lamp(-9, 0.7, 7, 6, 1.0, 1.4, 0x9082f7); lamp(9, 0.7, -7, 6, 1.0, 1.4, 0x75e8f1);
    const wash = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 9, 40, 1, true), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: "varying float y; void main(){ y=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying float y; void main(){ float k=pow(1.-y,2.5); gl_FragColor=vec4(vec3(.16,.17,.23)*k,1.); }" })); wash.position.y = 4.4; s.add(wash);
    const under = new THREE.Mesh(new THREE.CircleGeometry(20, 32), new THREE.MeshBasicMaterial({ color: 0x0b0c12 })); under.rotation.x = -Math.PI / 2; under.position.y = -0.8; s.add(under);
  } else if (m.lights > 0.05) {
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; lamp(Math.sin(a) * 26, 11 + (i % 3) * 2, Math.cos(a) * 26, 5, 1.5, 15 * m.lights); }
    lamp(0, 30, 0, 26, 5, 2.4 * m.lights);
  }
  // The far barrier line keeps the lower half of the bodywork from going flat.
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 0.9, 40, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(m.horizon).multiplyScalar(0.4), side: THREE.BackSide })); wall.position.y = 0.1; if (!studio) s.add(wall);
  return s;
}
