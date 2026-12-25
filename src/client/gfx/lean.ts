/**
 * The lean path: how surfaces are lit on a phone.
 * A PC works out the light for every dot of the picture. A phone can't, or rather it can, for five minutes, and then it is hot and slow. So here most surfaces get their light at their corners,
 * the way Gouraud did it in 1971, and only what has to shine (cars, glass, water) is still lit dot by dot, with shorter formulas. Colours and light come from the same places as on a PC, so both look like the same evening.
 */
import * as THREE from "three";
import { lean } from "../path.ts";
import { again } from "./photo.ts";

const C = THREE.ShaderChunk as unknown as Record<string, string>;
/** Swaps a passage and complains if it isn't there: after an update of three.js that would go unnoticed otherwise. */
function swap(name: string, pairs: [string | RegExp, string][]): void { let t = C[name]!; for (const [a, b] of pairs) { const n = t.replace(a, b); if (n === t) throw new Error(`The lean path no longer fits three.js: ${name}, ${String(a).slice(0, 60)}`); t = n; } C[name] = t; }
/** Everything of a function from its name to the brace that closes it at the start of a line. */
const whole = (head: string): RegExp => new RegExp(`void ${head}\\([\\s\\S]*?\\n}`);

/** Light that hits a rough or shiny surface: one short formula for the highlight, and none of the bookkeeping for light that bounces twice inside the roughness. */
const DIRECT = /* glsl */ `float shine(float nh, float lh, float r){ float a=r*r, d=nh*nh*(a*a-1.)+1.; return a*a/(d*d*max(.1,lh*lh)*(4.*a+2.)*PI); }
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 h=normalize(directLight.direction+geometryViewDir); float lh=saturate(dot(directLight.direction,h)); vec3 lit=saturate(dot(geometryNormal,directLight.direction))*directLight.color;
	#ifdef USE_CLEARCOAT
		clearcoatSpecularDirect+=saturate(dot(geometryClearcoatNormal,directLight.direction))*directLight.color*.04*shine(saturate(dot(geometryClearcoatNormal,h)),lh,max(material.clearcoatRoughness,.06));
	#endif
	reflectedLight.directSpecular+=lit*material.specularColorBlended*shine(saturate(dot(geometryNormal,h)),lh,max(material.roughness,.06));
	reflectedLight.directDiffuse+=lit*BRDF_Lambert(material.diffuseContribution);
}`;
const AROUND = /* glsl */ `void RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) { reflectedLight.indirectDiffuse+=irradiance*BRDF_Lambert(material.diffuseContribution); }`;
const MIRRORED = /* glsl */ `void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
	#ifdef USE_CLEARCOAT
		{ float k=1.-saturate(dot(geometryClearcoatNormal,geometryViewDir)); k*=k; clearcoatSpecularIndirect+=clearcoatRadiance*(.04+.96*k*k*k); }
	#endif
	reflectedLight.indirectSpecular+=radiance*(material.specularColorBlended*material.dfg.x+material.specularF90*material.dfg.y);
}`;
/** How much a rough surface mirrors, by angle: a curve in place of a look-up in a table. */
const TABLE = "{ vec4 q=material.roughness*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a=min(q.x*q.x,exp2(-9.28*dotNVms))*q.x+q.y; material.dfg=vec2(-1.04,1.04)*a+q.zw; }";

/** Shortens the formulas every shiny material is built from. */
export function shorten(): void {
  swap("lights_physical_pars_fragment", [[whole("RE_Direct_Physical"), DIRECT], [whole("RE_IndirectDiffuse_Physical"), AROUND], [whole("RE_IndirectSpecular_Physical"), MIRRORED]]);
  swap("lights_fragment_begin", [[/material\.dfg = textureLod\([^;]*;/, TABLE], [/float EssMs = [^;]*;/, ""], [/material\.multiScatteringCompensation = [^;]*;/, "material.multiScatteringCompensation = vec3( 1.0 );"]]);
  swap("lights_physical_fragment", [[/vec3 dxy = [^;]*;/, ""], [/float geometryRoughness = [^;]*;/, "float geometryRoughness = 0.0;"]]);
  // One look at the shadow map. The graphics chip mixes four of its dots by itself.
  swap("shadowmap_pars_fragment", [[/float phi = interleavedGradientNoise[^;]*;\s*shadow = \([\s\S]*?\) \* 0\.2;/, "shadow = texture( shadowMap, shadowCoord.xyz );"]]);
}
if (lean) shorten();

// --- Surfaces lit at their corners ---------------------------------------------------------------------
/** Light from the surroundings, seen from six sides: +x -x +y -y +z -z. The picture sets it before it draws a scene. */
export const AMBIENT = { value: Array.from({ length: 6 }, () => new THREE.Vector3()) };
const VERT = /* glsl */ `
{ vec3 n_=normalize(vNormal), w_=transformNormalByInverseViewMatrix(n_,viewMatrix), q_=w_*w_; float k_=0.;
#if NUM_DIR_LIGHTS > 0
k_=dot(n_,directionalLights[0].direction);
#endif
float sun_=max(k_,0.);
#ifdef DOUBLE_SIDED
vFace=vec2(k_,w_.y);
#else
vSun=sun_;
vSky=ambientLightColor+envMapIntensity*(q_.x*uAmb[w_.x<0.?1:0]+q_.y*uAmb[w_.y<0.?3:2]+q_.z*uAmb[w_.z<0.?5:4]);
#if NUM_HEMI_LIGHTS > 0
vSky+=mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,.5*w_.y+.5);
#endif
#endif
// Even dull things shine a little when the light comes in low, grass in the evening more than anything.
vec3 v_=normalize(vViewPosition), m_=transformNormalByInverseViewMatrix(reflect(-v_,n_),viewMatrix), p_=m_*m_; float a_=max(roughness,.3), nv_=max(dot(n_,v_),0.); vec4 t_=a_*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float e_=min(t_.x*t_.x,exp2(-9.28*nv_))*t_.x+t_.y;
vec3 s_=envMapIntensity*(p_.x*uAmb[m_.x<0.?1:0]+p_.y*uAmb[m_.y<0.?3:2]+p_.z*uAmb[m_.z<0.?5:4]);
#if NUM_HEMI_LIGHTS > 0
s_+=mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,.5*m_.y+.5);
#endif
vGlow=s_*.3183*(.04*(-1.04*e_+t_.z)+1.04*e_+t_.w); vHigh=0.;
#if NUM_DIR_LIGHTS > 0
{ vec3 h_=normalize(directionalLights[0].direction+v_); float b_=a_*a_*a_*a_, nh_=max(dot(n_,h_),0.), d_=nh_*nh_*(b_-1.)+1.; vHigh=sun_*(.04+.96*pow(1.-max(dot(v_,h_),0.),5.))*b_/(3.1416*d_*d_)*.5/max(sun_*sqrt(b_+(1.-b_)*nv_*nv_)+nv_*sqrt(b_+(1.-b_)*sun_*sun_),1e-3); }
#endif
#ifdef LOCAL_LAMPS
vNear=vec3(0.);
#ifdef DOUBLE_SIDED
vRear=vec3(0.);
#endif
#if NUM_POINT_LIGHTS > 0
for(int i=0;i<NUM_POINT_LIGHTS;i++){ vec3 d=pointLights[i].position+vViewPosition; float l=length(d), k=pow(max(l,.05),-pointLights[i].decay); if(pointLights[i].distance>0.){ float q=l/pointLights[i].distance; q*=q; q=max(0.,1.-q*q); k*=q*q; } float c=dot(n_,d)/max(l,1e-4); NEAR(pointLights[i].color*k,c) }
#endif
#if NUM_SPOT_LIGHTS > 0
for(int i=0;i<NUM_SPOT_LIGHTS;i++){ vec3 d=spotLights[i].position+vViewPosition; float l=length(d), k=pow(max(l,.05),-spotLights[i].decay); if(spotLights[i].distance>0.){ float q=l/spotLights[i].distance; q*=q; q=max(0.,1.-q*q); k*=q*q; } d/=max(l,1e-4); float c=dot(n_,d); NEAR(spotLights[i].color*k*smoothstep(spotLights[i].coneCos,spotLights[i].penumbraCos,dot(d,spotLights[i].direction)),c) }
#endif
#endif
}`, VERT_HEAD = "uniform vec3 uAmb[6]; uniform float envMapIntensity,roughness;\n#ifdef DOUBLE_SIDED\nvarying vec2 vFace;\n#else\nvarying float vSun; varying vec3 vSky;\n#endif\nvarying float vHigh; varying vec3 vGlow; uniform vec3 ambientLightColor;\n#if NUM_DIR_LIGHTS > 0\nstruct DirectionalLight { vec3 direction; vec3 color; }; uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];\n#endif\n#if NUM_HEMI_LIGHTS > 0\nstruct HemisphereLight { vec3 direction; vec3 skyColor; vec3 groundColor; }; uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];\n#endif\n#if NUM_POINT_LIGHTS > 0 || NUM_SPOT_LIGHTS > 0\n#define LOCAL_LAMPS\nvarying vec3 vNear;\n#ifdef DOUBLE_SIDED\nvarying vec3 vRear;\n#define NEAR(l,c) { vec3 l_=l; vNear+=l_*max(c,0.); vRear+=l_*max(-(c),0.); }\n#else\n#define NEAR(l,c) vNear+=l*max(c,0.);\n#endif\n#if NUM_POINT_LIGHTS > 0\nstruct PointLight { vec3 position; vec3 color; float distance; float decay; }; uniform PointLight pointLights[ NUM_POINT_LIGHTS ];\n#endif\n#if NUM_SPOT_LIGHTS > 0\nstruct SpotLight { vec3 position; vec3 direction; vec3 color; float distance; float decay; float coneCos; float penumbraCos; }; uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];\n#endif\n#endif\n";
const FRAG = /* glsl */ `
uniform vec3 diffuse; uniform vec3 emissive; uniform float roughness; uniform float metalness; uniform float opacity; uniform float envMapIntensity; uniform vec3 uAmb[6];
varying vec3 vViewPosition; varying vec3 vNormal;
#ifdef DOUBLE_SIDED
varying vec2 vFace;
#else
varying float vSun; varying vec3 vSky;
#endif
varying float vHigh; varying vec3 vGlow;
#if NUM_POINT_LIGHTS > 0 || NUM_SPOT_LIGHTS > 0
varying vec3 vNear;
#ifdef DOUBLE_SIDED
varying vec3 vRear;
#endif
#endif
#include <common>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphatest_pars_fragment>
#include <emissivemap_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive, radiance = vec3( 0.0 );
	#include <map_fragment>
	#include <color_fragment>
	#include <alphatest_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <emissivemap_fragment>
	#ifdef DOUBLE_SIDED
		#ifdef USE_ALPHATEST // Leaves and people cut out of a picture say themselves which way they look.
			vec2 face = vFace;
		#else
			vec2 face = gl_FrontFacing ? vFace : -vFace;
		#endif
		float sun = max( face.x, 0.0 ), lit = 1.0; vec3 sky = ambientLightColor + envMapIntensity * mix( uAmb[ 3 ], uAmb[ 2 ], 0.5 * face.y + 0.5 );
		#if NUM_HEMI_LIGHTS > 0
			sky += mix( hemisphereLights[ 0 ].groundColor, hemisphereLights[ 0 ].skyColor, 0.5 * face.y + 0.5 );
		#endif
	#else
		float sun = vSun, lit = 1.0; vec3 sky = vSky;
	#endif
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
		if ( receiveShadow ) lit = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
	#endif
	#if NUM_DIR_LIGHTS > 0
		reflectedLight.directDiffuse = diffuseColor.rgb * RECIPROCAL_PI * ( sun * lit ) * directionalLights[ 0 ].color; reflectedLight.directSpecular = directionalLights[ 0 ].color * ( vHigh * lit );
	#endif
	#if NUM_POINT_LIGHTS > 0 || NUM_SPOT_LIGHTS > 0
		#if defined( DOUBLE_SIDED ) && ! defined( USE_ALPHATEST )
			sky += gl_FrontFacing ? vNear : vRear;
		#else
			sky += vNear;
		#endif
	#endif
	reflectedLight.indirectSpecular = vGlow;
	reflectedLight.indirectDiffuse = diffuseColor.rgb * RECIPROCAL_PI * sky;
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
	#include <opaque_fragment>
	#include <fog_fragment>
}`;
/** Turns the shader of a standard material into one that is lit at its corners. What a surface adds of its own still finds its places. */
export function simple(s: THREE.WebGLProgramParametersWithUniforms): void {
  s.uniforms.uAmb = AMBIENT; if (!s.uniforms.envMapIntensity) s.uniforms.envMapIntensity = { value: 1 };
  s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERT_HEAD}`).replace("#include <fog_vertex>", `#include <fog_vertex>\n${VERT}`); s.fragmentShader = FRAG;
}

// --- Light from the surroundings, as six colours ---------------------------------------------------------
const known = new WeakMap<THREE.Texture, THREE.Vector3[]>(); let asking: { scene: THREE.Scene; cam: THREE.Camera; m: THREE.ShaderMaterial; to: THREE.WebGLRenderTarget } | null = null;
function ask(r: THREE.WebGLRenderer, env: THREE.Texture): THREE.WebGLRenderTarget {
  if (!asking) { const m = new THREE.ShaderMaterial({ uniforms: { e: { value: null } }, vertexShader: "void main(){ gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: "uniform samplerCube e; void main(){ int i=int(gl_FragCoord.x); vec3 d=i==0?vec3(1.,0.,0.):i==1?vec3(-1.,0.,0.):i==2?vec3(0.,1.,0.):i==3?vec3(0.,-1.,0.):i==4?vec3(0.,0.,1.):vec3(0.,0.,-1.); gl_FragColor=vec4(textureLod(e,d,12.).rgb,1.); }", depthTest: false, toneMapped: false }), scene = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; scene.add(q); asking = { scene, cam: new THREE.Camera(), m, to: new THREE.WebGLRenderTarget(6, 1, { type: THREE.HalfFloatType, depthBuffer: false }) }; }
  const old = r.getRenderTarget(); asking.m.uniforms.e!.value = env; r.setRenderTarget(asking.to); r.render(asking.scene, asking.cam); r.setRenderTarget(old); return asking.to;
}
const note = (env: THREE.Texture, px: Uint16Array): THREE.Vector3[] => { const f = THREE.DataUtils.fromHalfFloat, six = Array.from({ length: 6 }, (_, i) => new THREE.Vector3(f(px[i * 4]!), f(px[i * 4 + 1]!), f(px[i * 4 + 2]!)).multiplyScalar(Math.PI)); known.set(env, six); return six; };
const NOTHING = Array.from({ length: 6 }, () => new THREE.Vector3());
/** Looks at an environment from six sides and remembers what it saw. Reading back stops everything until the graphics chip has caught up, so whoever has the time asks `sense` first. */
export function sixSides(r: THREE.WebGLRenderer, env: THREE.Texture): THREE.Vector3[] { const was = known.get(env); if (was) return was; /* Without a chip everything would look black, and stay so. */ if (r.getContext().isContextLost()) return NOTHING; const px = new Uint16Array(24); r.readRenderTargetPixels(ask(r, env), 0, 0, 6, 1, px); return note(env, px); }
/** The same without stopping anything. */
export async function sense(r: THREE.WebGLRenderer, env: THREE.Texture | null): Promise<void> { if (!lean || !env || known.has(env)) return; const px = new Uint16Array(24); await r.readRenderTargetPixelsAsync(ask(r, env), 0, 0, 6, 1, px); if (!r.getContext().isContextLost()) note(env, px); }
/** Sets the surroundings for the scene that is drawn next. */
export function surround(r: THREE.WebGLRenderer, scene: THREE.Scene): void { const env = scene.environment, k = scene.environmentIntensity; if (!env) { for (const v of AMBIENT.value) v.set(0, 0, 0); return; } sixSides(r, env).forEach((v, i) => AMBIENT.value[i]!.copy(v).multiplyScalar(k)); }

// --- The sky as a picture ----------------------------------------------------------------------------------
/** Paints a sky onto six sides, once. Its clouds stand still then, which nobody sees from a car, and every dot of it costs one look instead of eighty rolls of the dice. */
export function paintedSky(r: THREE.WebGLRenderer, sky: THREE.Material, dots = 640): { mesh: THREE.Mesh; dispose(): void } {
  const packed = r.extensions.has("EXT_color_buffer_float"), to = new THREE.WebGLCubeRenderTarget(dots, packed ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, internalFormat: "R11F_G11F_B10F" } : { type: THREE.HalfFloatType }), eye = new THREE.CubeCamera(0.5, 1000, to), s = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 24), sky); ball.frustumCulled = false; s.add(ball);
  const paint = (): void => { const tone = r.toneMapping, old = r.getRenderTarget(); r.toneMapping = THREE.NoToneMapping; eye.update(r, s); r.toneMapping = tone; r.setRenderTarget(old); ball.geometry.dispose(); }; paint(); again(to, paint);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: to.texture } }, vertexShader: "varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }", fragmentShader: "varying vec3 vD; uniform samplerCube t; void main(){ gl_FragColor=vec4(textureCube(t,vD).rgb,1.); }" });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100), m); return { mesh, dispose() { to.dispose(); m.dispose(); mesh.geometry.dispose(); } };
}

// --- Rooms -------------------------------------------------------------------------------------------------
/** The longest side of any face, in metres. */
function coarse(m: THREE.Mesh): number { const g = m.geometry, p = g.attributes.position; if (!p) return 0; const n = Math.min(g.index?.count ?? p.count, 4800), at = (i: number): number => (g.index ? g.index.getX(i) : i), a = new THREE.Vector3(), b = new THREE.Vector3(), k = m.getWorldScale(new THREE.Vector3()); let L = 0; for (let i = 0; i + 2 < n; i += 3) for (let j = 0; j < 3; j++) { a.fromBufferAttribute(p, at(i + j)); b.fromBufferAttribute(p, at(i + ((j + 1) % 3))); L = Math.max(L, a.sub(b).multiply(k).length()); } return L; }
/** Lights everything dull in a room at its corners. What was made with a shader of its own, or has to shine, stays as it is. So does what has faces longer than `most`: a pool of light in the middle of a wall never reaches its corners. */
export function dull(root: THREE.Object3D, most = Infinity): void {
  if (!lean) return; const none = THREE.Material.prototype.onBeforeCompile, fine = new Map<THREE.MeshStandardMaterial, boolean>(); root.updateMatrixWorld(true);
  root.traverse((o) => { const q = o as THREE.Mesh; for (const m of [q.material].flat() as THREE.MeshStandardMaterial[]) if (m?.isMeshStandardMaterial && !(m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial && m.onBeforeCompile === none && m.roughness >= 0.5 && m.metalness < 0.35 && !m.flatShading && !m.bumpMap && !m.normalMap && fine.get(m) !== false) fine.set(m, most === Infinity || coarse(q) <= most); });
  for (const [m, ok] of fine) if (ok) { m.onBeforeCompile = simple; m.customProgramCacheKey = () => "srl-dull"; m.needsUpdate = true; }
}
