/** A polished dark floor: draws the scene upside down into a small picture and lays it, softened, over the ground. */
import * as THREE from "three";

export class Mirror {
  readonly mesh: THREE.Mesh; private rt: THREE.WebGLRenderTarget; private cam = new THREE.PerspectiveCamera(); private M = { value: new THREE.Matrix4() }; private on = { value: 0 }; /** What the quick floor looks like without a reflection. */ private base = { value: new THREE.Vector3(0.0014, 0.0016, 0.0026) }; private quick: boolean; /** A soft pool of light on the floor: x, z, strength, size. Only the quick floor needs to be told. */ readonly pool = { value: new THREE.Vector4(0, 0, 0, 6) }; /** Three painted stripes: colours, centre x of the middle one, spacing, half width. */ readonly stripes = { c: { value: [new THREE.Color(0), new THREE.Color(0), new THREE.Color(0)] }, p: { value: new THREE.Vector4(0, 1, 0, 0) } }; private busy = false;
  readonly y: number;
  /**
   * `quick`: for a phone, which looks at the reflection twice instead of five times and does without the lamps on the floor.
   * `three`: three times instead of five, at places and with weights that make the reflection just as wide, as far down and as bright.
   */
  constructor(y: number, size = 700, given: THREE.MeshStandardMaterial | null = null, scale = 512, quick = false, three = false) {
    this.y = y; this.quick = quick; const mat = given ?? new THREE.MeshStandardMaterial({ color: 0x08090e, roughness: 0.34, metalness: 0.5, envMapIntensity: 0.32 });
    this.rt = new THREE.WebGLRenderTarget(scale * 2, scale, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const looks = three ? "for(int i=-1;i<2;i++){ float k=float(i)*1.667; r+=(i==0?1.4:1.8)*" : "for(int i=0;i<5;i++){ float k=float(i)-2.; r+=";
    /* Or two floors with a different number of looks would share one program. */ mat.customProgramCacheKey = () => `srl-mirror-${three}`;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uMir: { value: this.rt.texture }, uMirM: this.M, uMirOn: this.on, uStC: this.stripes.c, uStP: this.stripes.p });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 uMirM; varying vec4 vMir; varying vec3 vMirW;").replace("#include <project_vertex>", "#include <project_vertex>\nvec4 mw=modelMatrix*vec4(transformed,1.); vMirW=mw.xyz; vMir=uMirM*mw;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform sampler2D uMir; uniform float uMirOn; uniform vec3 uStC[3]; uniform vec4 uStP; varying vec4 vMir; varying vec3 vMirW;
float mh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float mn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mh(i),mh(i+vec2(1,0)),f.x),mix(mh(i+vec2(0,1)),mh(i+vec2(1,1)),f.x),f.y); }`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
if(uStP.z>0.&&vMirW.z>uStP.w){ for(int i=0;i<3;i++){ float d=uStP.z-abs(vMirW.x-uStP.x-(float(i)-1.)*uStP.y), w=fwidth(vMirW.x)+1e-4; float k=smoothstep(-w,w,d); totalEmissiveRadiance+=uStC[i]*k*.72; diffuseColor.rgb*=1.-k; } }`)
        .replace("#include <opaque_fragment>", `if(uMirOn>.01){ vec2 q=vMir.xy/vMir.w; float wear=mn(vMirW.xz*1.7)*.6+mn(vMirW.xz*7.)*.4; float lod=1.6+wear*1.4; vec3 r=vec3(0.); ${looks}min(textureLod(uMir,q+vec2(k*.0016,abs(k)*.002),lod).rgb,vec3(3.)); } float nv=abs(normalize(cameraPosition-vMirW).y); float fr=.12+.55*pow(1.-nv,3.); outgoingLight+=r/5.*fr*uMirOn*(.75+.5*wear); }\n#include <opaque_fragment>`);
    };
    const swift = (): THREE.ShaderMaterial => new THREE.ShaderMaterial({ fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uMir: { value: this.rt.texture }, uMirM: this.M, uMirOn: this.on, uStC: this.stripes.c, uStP: this.stripes.p, uPool: this.pool, uBase: this.base }, vertexShader: "#include <fog_pars_vertex>\nuniform mat4 uMirM; varying vec4 vMir; varying vec3 vMirW; void main(){ vec4 w=modelMatrix*vec4(position,1.), mvPosition=viewMatrix*w; vMirW=w.xyz; vMir=uMirM*w; gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}", fragmentShader: `#include <common>
#include <fog_pars_fragment>
uniform sampler2D uMir; uniform float uMirOn; uniform vec3 uStC[3]; uniform vec4 uStP,uPool; uniform vec3 uBase; varying vec4 vMir; varying vec3 vMirW;
void main(){ vec2 l=(vMirW.xz-uPool.xy)/uPool.w; vec3 c=uBase+uPool.z*(vec3(.052,.043,.056)*exp(-dot(l-vec2(-.9,.3),l-vec2(-.9,.3))*1.1)+vec3(.036,.038,.052)*exp(-dot(l-vec2(1.,-.5),l-vec2(1.,-.5))*1.3)); if(uStP.z>0.&&vMirW.z>uStP.w){ float x=(vMirW.x-uStP.x)/uStP.y+1., i=floor(x+.5), w=fwidth(vMirW.x)+1e-4, k=smoothstep(-w,w,uStP.z-abs(x-i)*uStP.y)*step(-.5,x)*step(x,2.5); c=mix(c,(i<.5?uStC[0]:i<1.5?uStC[1]:uStC[2])*.72,k); }
if(uMirOn>.01){ vec2 q=vMir.xy/vMir.w; float wear=.5+.25*sin(vMirW.x*2.1+sin(vMirW.z*1.7)*1.3)*sin(vMirW.z*2.6+vMirW.x*.7), nv=abs(normalize(cameraPosition-vMirW).y), lod=1.3+wear; vec3 r=min(textureLod(uMir,q+vec2(.0018,.0022),lod).rgb,vec3(3.))+min(textureLod(uMir,q-vec2(.0018,-.0012),lod).rgb,vec3(3.)); c+=r*.5*(.12+.55*pow(1.-nv,3.))*uMirOn*(.75+.5*wear); }
gl_FragColor=vec4(c,1.);
#include <fog_fragment>
}` });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), quick ? swift() : mat); if (quick) mat.dispose(); this.mesh.position.y = y;
  }
  /** Black and polished for the league, painted concrete under bright lamps for a real garage. */
  dress(garage: boolean): void { this.stripes.p.value.z = garage ? 0 : 0.45; if (this.quick) { if (garage) this.base.value.set(0.074, 0.077, 0.083); else this.base.value.set(0.0014, 0.0016, 0.0026); return; } const m = this.mesh.material as THREE.MeshStandardMaterial; m.color.set(garage ? 0x565a61 : 0x08090e); m.metalness = garage ? 0 : 0.5; m.roughness = garage ? 0.42 : 0.34; m.envMapIntensity = garage ? 0.5 : 0.32; }
  /** Call before drawing the picture itself. */
  render(r: THREE.WebGLRenderer, s: THREE.Scene, c: THREE.PerspectiveCamera, strength: number, hide: THREE.Object3D[] = []): void {
    this.on.value = strength; if (strength < 0.01 || this.busy) return; this.busy = true;
    const m = this.cam; m.fov = c.fov; m.aspect = c.aspect; m.near = c.near; m.far = c.far; m.updateProjectionMatrix();
    // Mirrored camera: position and view reflected in the floor, up pointing down.
    const p = c.getWorldPosition(new THREE.Vector3()), f = c.getWorldDirection(new THREE.Vector3()), up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion); p.y = 2 * this.y - p.y; f.y = -f.y; up.y = -up.y; up.negate(); m.position.copy(p); m.up.copy(up); m.lookAt(p.clone().add(f)); m.updateMatrixWorld();
    // Everything under the floor is cut off by an oblique near plane.
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.y - 0.002).applyMatrix4(m.matrixWorldInverse), v = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), P = m.projectionMatrix, e = P.elements, q = new THREE.Vector4((Math.sign(v.x) + e[8]!) / e[0]!, (Math.sign(v.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!); v.multiplyScalar(2 / v.dot(q)); e[2] = v.x; e[6] = v.y; e[10] = v.z + 1; e[14] = v.w;
    this.M.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(P).multiply(m.matrixWorldInverse);
    const was = hide.map((o) => o.visible), old = r.getRenderTarget(), sh = r.shadowMap.autoUpdate; hide.forEach((o) => { o.visible = false; }); this.mesh.visible = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.clear(); r.render(s, m); r.setRenderTarget(old); r.shadowMap.autoUpdate = sh; this.mesh.visible = true; hide.forEach((o, i) => { o.visible = was[i]!; }); this.busy = false;
  }
  dispose(): void { this.rt.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
