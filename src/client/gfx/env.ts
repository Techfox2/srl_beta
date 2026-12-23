/** Reflections: small painted worlds turned into environment maps. What the bodywork mirrors is half of what makes it read as metal. */
import * as THREE from "three";
import type { TimeOfDay } from "../../sim/track.ts";

export interface Mood {
  zenith: string; horizon: string; glow: string; glowAt: number; glowSize: number; ground: string;
  /** Key light: colour, strength, elevation and azimuth. */ key: string; keyI: number; keyEl: number; keyAz: number;
  ambient: number; fog: string; fogD: number; stars: number; clouds: number; cloud: string; exposure: number;
  /** Floodlight pools and lamps on? */ lights: number; wet: boolean;
}
export const MOODS: Record<TimeOfDay, Mood> = {
  night: { zenith: "#04060f", horizon: "#141c38", glow: "#6b3a78", glowAt: 0.6, glowSize: 0.35, ground: "#0a0b10", key: "#dfe8ff", keyI: 5.2, keyEl: 0.95, keyAz: 0.8, ambient: 0.9, fog: "#0c1124", fogD: 0.00125, stars: 1, clouds: 0.25, cloud: "#1a2038", exposure: 1.15, lights: 1, wet: false },
  dusk: { zenith: "#23407e", horizon: "#e2a27a", glow: "#ffcf96", glowAt: 2.4, glowSize: 0.5, ground: "#1a1518", key: "#ffc592", keyI: 5.2, keyEl: 0.24, keyAz: 2.4, ambient: 1.5, fog: "#93808c", fogD: 0.0007, stars: 0.2, clouds: 0.62, cloud: "#d9a9a4", exposure: 1.1, lights: 0.55, wet: false },
  dawn: { zenith: "#3d6a94", horizon: "#f2c9a8", glow: "#fff0cf", glowAt: 1.2, glowSize: 0.55, ground: "#23262a", key: "#ffe0b4", keyI: 5.5, keyEl: 0.36, keyAz: 1.2, ambient: 0.95, fog: "#b9b9bd", fogD: 0.0012, stars: 0, clouds: 0.55, cloud: "#ffe9dc", exposure: 1.15, lights: 0.1, wet: false },
  day: { zenith: "#2a66ac", horizon: "#b9d6e6", glow: "#ffffff", glowAt: 0.4, glowSize: 0.3, ground: "#33363a", key: "#fff4e0", keyI: 6.2, keyEl: 0.85, keyAz: 0.4, ambient: 1.05, fog: "#b6cad6", fogD: 0.0005, stars: 0, clouds: 0.6, cloud: "#ffffff", exposure: 0.78, lights: 0, wet: false },
  rain: { zenith: "#0c1118", horizon: "#2b3644", glow: "#5c7a8c", glowAt: 0.8, glowSize: 0.6, ground: "#0e1013", key: "#cfe0ee", keyI: 3.6, keyEl: 1.0, keyAz: 0.8, ambient: 1.1, fog: "#1f2833", fogD: 0.0026, stars: 0, clouds: 1, cloud: "#26303c", exposure: 1.2, lights: 1, wet: true },
};
export const skyMaterial = (m: Mood, forEnv = false): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uZ: { value: new THREE.Color(m.zenith) }, uH: { value: new THREE.Color(m.horizon) }, uG: { value: new THREE.Color(m.glow) }, uB: { value: new THREE.Color(m.ground) }, uC: { value: new THREE.Color(m.cloud) }, uS: { value: new THREE.Vector4(m.glowAt, m.glowSize, m.stars, m.clouds) }, uK: { value: new THREE.Vector3(m.keyEl, m.keyAz, forEnv ? 1 : 0) }, uT: { value: 0 }, uHolo: { value: forEnv ? 0 : 1 }, uF: { value: new THREE.Color(m.fog) } },
  vertexShader: "varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }",
  fragmentShader: /* glsl */ `varying vec3 vD; uniform vec3 uZ,uH,uG,uB,uC,uK,uF; uniform vec4 uS; uniform float uT,uHolo;
  float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,r=0.; for(int i=0;i<5;i++){ r+=a*n2(p); p=p*2.03+17.; a*=.5; } return r; }
  void main(){ vec3 d=normalize(vD); float e=d.y, az=atan(d.x,-d.z);
    vec3 c=mix(uH,uZ,pow(clamp(e,0.,1.),.42));
    float da=abs(mod(az-uS.x+3.14159,6.28318)-3.14159);
    c+=uG*exp(-da*da/(uS.y*2.2))*exp(-abs(e)*7.)*.85;
    if(e>0.){
      vec2 q=d.xz/(e+.13); float f=fbm(q*.85+uT*.004); float cl=smoothstep(1.-uS.w*.72,1.12,f+.18)*smoothstep(.0,.16,e);
      vec3 lit=mix(uC*.35,uC,smoothstep(.35,.75,fbm(q*1.7+3.))); lit+=uG*exp(-da*da/1.2)*exp(-e*3.)*.6; c=mix(c,lit,cl*.85);
      if(uS.z>0.){ vec2 g=vec2(az*42.,asin(e)*60.); vec2 id=floor(g); float s=h2(id); vec2 o=fract(g)-.5-(vec2(h2(id+7.),h2(id+13.))-.5)*.7; c+=vec3(.8,.87,1.)*step(.93,s)*smoothstep(.08,0.,length(o))*uS.z*(1.-cl)*(.3+2.*h2(id+3.))*smoothstep(.02,.3,e); }
    } else c=uK.z<.5&&uHolo<.5?uF:mix(uH*.5,uB,smoothstep(0.,.12,-e)); // out in the world the haze goes on below the horizon
    if(uK.z>.5){ vec3 k=vec3(sin(uK.y)*cos(uK.x),sin(uK.x),-cos(uK.y)*cos(uK.x)); c+=uG*pow(max(dot(d,k),0.),350.)*20.; }
    gl_FragColor=vec4(c,1.); }`,
});

/** Paints the reflection world: sky, a dark ground, and rows of lamps for the clearcoat to catch. */
export function makeEnv(renderer: THREE.WebGLRenderer, m: Mood, studio = false): THREE.Texture {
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
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 2.2, 40, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(m.horizon).multiplyScalar(0.55), side: THREE.BackSide })); wall.position.y = 0.4; if (!studio) s.add(wall);
  const gen = new THREE.PMREMGenerator(renderer), t = gen.fromScene(s, 0.012, 0.1, 200).texture; gen.dispose();
  return t;
}
