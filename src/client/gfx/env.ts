/** Reflections: small painted worlds turned into environment maps. What the bodywork mirrors is half of what makes it read as metal. */
import * as THREE from "three";
import type { TimeOfDay } from "../../sim/track.ts";

export interface Mood {
  zenith: string; horizon: string; glow: string; glowAt: number; glowSize: number; ground: string;
  /** Key light: colour, strength, elevation and azimuth. */ key: string; keyI: number; keyEl: number; keyAz: number;
  ambient: number; fog: string; fogD: number; stars: number; clouds: number; cloud: string; exposure: number;
  /** Floodlight pools and lamps on? */ lights: number; wet: boolean; /** 1: no air at all, stars in every direction. */ space?: number;
}
export const MOODS: Record<TimeOfDay, Mood> = {
  night: { zenith: "#04060f", horizon: "#141c38", glow: "#6b3a78", glowAt: 0.6, glowSize: 0.35, ground: "#0a0b10", key: "#dfe8ff", keyI: 5.2, keyEl: 0.95, keyAz: 0.8, ambient: 0.9, fog: "#0c1124", fogD: 0.00125, stars: 1, clouds: 0.25, cloud: "#1a2038", exposure: 1.15, lights: 1, wet: false },
  dusk: { zenith: "#24489a", horizon: "#f0a070", glow: "#ffc684", glowAt: 2.4, glowSize: 0.5, ground: "#1a1518", key: "#ffbe84", keyI: 6.4, keyEl: 0.24, keyAz: 2.4, ambient: 1.5, fog: "#9a8492", fogD: 0.0006, stars: 0.2, clouds: 0.6, cloud: "#ffb8a0", exposure: 1.24, lights: 0.55, wet: false },
  dawn: { zenith: "#3a72b0", horizon: "#f6cda4", glow: "#ffeabf", glowAt: 1.2, glowSize: 0.55, ground: "#23262a", key: "#ffdca8", keyI: 6.6, keyEl: 0.36, keyAz: 1.2, ambient: 1.0, fog: "#bcc2cc", fogD: 0.001, stars: 0, clouds: 0.5, cloud: "#fff0e4", exposure: 1.32, lights: 0.1, wet: false },
  day: { zenith: "#2468b8", horizon: "#b4d6ec", glow: "#ffffff", glowAt: 0.4, glowSize: 0.3, ground: "#33363a", key: "#fff4e0", keyI: 7.0, keyEl: 0.85, keyAz: 0.4, ambient: 1.0, fog: "#b4cbdc", fogD: 0.0005, stars: 0, clouds: 0.55, cloud: "#ffffff", exposure: 1.12, lights: 0, wet: false },
  rain: { zenith: "#0c1118", horizon: "#2b3644", glow: "#5c7a8c", glowAt: 0.8, glowSize: 0.6, ground: "#0e1013", key: "#cfe0ee", keyI: 3.6, keyEl: 1.0, keyAz: 0.8, ambient: 1.1, fog: "#1f2833", fogD: 0.0026, stars: 0, clouds: 1, cloud: "#26303c", exposure: 1.2, lights: 1, wet: true },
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
export const skyMaterial = (m: Mood, forEnv = false): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uZ: { value: new THREE.Color(m.zenith) }, uH: { value: new THREE.Color(m.horizon) }, uG: { value: new THREE.Color(m.glow) }, uB: { value: new THREE.Color(m.ground) }, uC: { value: new THREE.Color(m.cloud) }, uS: { value: new THREE.Vector4(m.glowAt, m.glowSize, m.stars, m.clouds) }, uK: { value: new THREE.Vector3(m.keyEl, m.keyAz, forEnv ? 1 : 0) }, uT: { value: 0 }, uHolo: { value: forEnv ? 0 : 1 }, uF: { value: new THREE.Color(m.fog) } },
  vertexShader: "varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }",
  fragmentShader: m.space ? SPACE : /* glsl */ `varying vec3 vD; uniform vec3 uZ,uH,uG,uB,uC,uK,uF; uniform vec4 uS; uniform float uT,uHolo;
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
      // Thin veils high up, then heaped clouds: bright towards the sun, blue-grey on the far side.
      vec2 q=d.xz/(e+.13), ks=k.xz/(k.y+.13); float veil=smoothstep(.42,.9,fbm(vec2(q.x*.35+q.y*.2,q.y*1.5-q.x*.4)+9.))*smoothstep(.05,.4,e)*min(1.,uS.w*1.3); c=mix(c,uC*.9+uG*.12*pow(sd,4.),veil*.34);
      vec2 p=q*.8+uT*.004, to=ks-q; to=to/(length(to)+.7)*.30; float f=fbm(p), th=.66-.30*uS.w, dens=smoothstep(th,th+mix(.17,.5,smoothstep(.8,1.,uS.w)),f)*smoothstep(.0,.13,e);
      float lit=clamp(.52+(f-fbm(p+to))*3.1,0.,1.); vec3 shade=mix(hz,uZ,.45)*mix(.74,.9,open_)*.86+uC*.10; vec3 cl=mix(shade,uC*1.06+uG*(.10+.55*pow(sd,5.))*open_,lit); cl*=1.-.16*smoothstep(.45,1.,dens)*(1.-lit); c=mix(c,mix(hz,cl,smoothstep(.0,.26,e)),dens*.93);
    } else c=uK.z<.5&&uHolo<.5?uF:mix(uH*.5,uB,smoothstep(0.,.12,-e)); // out in the world the haze goes on below the horizon
    if(uK.z>.5) c+=uG*pow(sd,350.)*20.;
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
