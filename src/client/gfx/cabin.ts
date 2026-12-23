/** Light inside a car: the sun through the windows, the glow of the display, lamps going by. Shared by everything the driver can touch. */
import * as THREE from "three";

/** Uniforms every surface in the cabin shares. */
export interface CabinLight { [k: string]: THREE.IUniform }
const LIGHT_V = /* glsl */ `uniform mat4 uCarM, uSunM; varying vec3 vCar; varying vec3 vSun;`;
const vmain = (p: string, n: string): string => /* glsl */ `{ vec4 cw=uCarM*vec4(${p},1.); vCarN=mat3(uCarM)*${n}; vCar=cw.xyz; vSun=(uSunM*vec4(cw.xyz+normalize(vCarN)*.004,1.)).xyz*.5+.5; }`;
const LIGHT_F = /* glsl */ `
uniform sampler2DShadow uSunMap; uniform float uSunOn,uSunPx,uFill,uWeird; uniform vec3 uSunDir; uniform vec4 uGlow; uniform vec3 uGlowCol; uniform vec4 uLampAt[2]; uniform vec3 uLampCol[2]; varying vec3 vCar; varying vec3 vSun;
/** How much of the sun gets here, 0 to 1. Four looks at the map, placed so that the graphics chip weighs sixteen points for them. n: which way the surface faces, in the car's space. */
float cabinSun(vec3 n){
  if(uSunOn<.5) return 1.; if(dot(n,uSunDir)<=0.) return 0.; if(vSun.x<0.||vSun.x>1.||vSun.y<0.||vSun.y>1.) return 1.; float z=vSun.z-.0016; vec2 q=vSun.xy/uSunPx-.5, f=fract(q), b=floor(q)+.5, wa=2.-f, wb=1.+f, a=(b-1.+1./wa)*uSunPx, c=(b+1.+f/wb)*uSunPx;
  return (texture(uSunMap,vec3(a,z))*wa.x*wa.y+texture(uSunMap,vec3(c.x,a.y,z))*wb.x*wa.y+texture(uSunMap,vec3(a.x,c.y,z))*wa.x*wb.y+texture(uSunMap,vec3(c,z))*wb.x*wb.y)/9.;
}
/** Light that does not come from the sky or the sun: the display, and the lamps outside. n in the car's space. */
vec3 cabinGlow(vec3 n){ vec3 d=uGlow.xyz-vCar; float l=dot(d,d); vec3 c=uGlowCol*max(0.,dot(n,d/sqrt(l+1e-5)))*uGlow.w/(l*26.+.25); for(int i=0;i<2;i++){ vec3 e=uLampAt[i].xyz-vCar; float m=dot(e,e); c+=uLampCol[i]*(.35+.65*max(0.,dot(n,e/sqrt(m))))*uLampAt[i].w/(1.+m*.012); } return c; }`;
/** Puts the cabin's light into a standard material. carM takes the mesh into the car's space, `sky` is the share of open sky. moved: the shader moves its points itself, after which they are called `transformed`. */
export function cabinLit(s: THREE.WebGLProgramParametersWithUniforms, L: CabinLight, carM: { value: THREE.Matrix4 }, sky: string, moved = false): void {
  Object.assign(s.uniforms, L, { uCarM: carM }); s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${LIGHT_V}\nvarying vec3 vCarN;`).replace(moved ? "#include <project_vertex>" : "#include <begin_vertex>", moved ? `${vmain("transformed", "objectNormal")}\n#include <project_vertex>` : `#include <begin_vertex>\n${vmain("position", "normal")}`);
  s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${LIGHT_F}\nvarying vec3 vCarN;`)
    .replace("#include <lights_fragment_begin>", `float cSun=cabinSun(vCarN);\n${THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=cSun;")}`)
    .replace("#include <aomap_fragment>", /* glsl */ `{ float sk=clamp(${sky},0.,1.), op=sk*sk; reflectedLight.indirectDiffuse*=pow(sk,1.35)*1.55+.035; float nv=saturate(dot(normal,normalize(vViewPosition))); float so=clamp(pow(nv+sk,exp2(-16.*roughnessFactor-1.))-1.+sk,0.,1.); reflectedLight.indirectSpecular*=so*(.12+.88*op); reflectedLight.directSpecular*=smoothstep(.0,.3,sk);
reflectedLight.indirectDiffuse+=diffuseColor.rgb*(cabinGlow(normalize(vCarN))*(.25+.75*sk)+uFill*(.3+.7*sk)); }`)
    .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a=0.;");
}
export const NOISE3 = /* glsl */ `
float ih(vec3 p){ p=fract(p*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float in3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(ih(i),ih(i+vec3(1,0,0)),f.x),mix(ih(i+vec3(0,1,0)),ih(i+vec3(1,1,0)),f.x),f.y),mix(mix(ih(i+vec3(0,0,1)),ih(i+vec3(1,0,1)),f.x),mix(ih(i+vec3(0,1,1)),ih(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 bumped(vec3 p, vec3 n, float h){ vec3 a=dFdx(p), b=dFdy(p); vec3 r1=cross(b,n), r2=cross(n,a); float d=dot(a,r1); vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(d)*n-g); }`;
