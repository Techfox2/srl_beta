/** The camera: HDR scene, bloom, motion blur from how the camera moved, filmic tone, and the simulation's own glitches. */
import * as THREE from "three";

export interface PostState {
  /** Motion blur 0..1. */ blur: number; bloom: number; exposure: number; vignette: number; grain: number; aberration: number;
  /** Splash light swallowing the picture, 0..1. */ splash: number;
  /** White-out / black-out, 0..1. */ flash: number; fade: number;
  /** Signal loss: scan tearing, 0..1. */ glitch: number; saturation: number;
  /** Cold radial tunnel at speed, 0..1. */ speed: number; warmth: number;
}
export const newPost = (): PostState => ({ blur: 0.6, bloom: 0.55, exposure: 1, vignette: 0.35, grain: 0.35, aberration: 0, splash: 0, flash: 0, fade: 0, glitch: 0, saturation: 1, speed: 0, warmth: 0 });

export const VERT = "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }";
export const pass = (uniforms: Record<string, THREE.IUniform>, frag: string): THREE.ShaderMaterial => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: `varying vec2 vUv;\n${frag}`, depthTest: false, depthWrite: false, toneMapped: false });

/** The film curve every picture goes through. */
export const ACES = /* glsl */ `vec3 aces(vec3 x){ x*=.95; vec3 o=x; float m=max(max(x.r,x.g),x.b)+1e-5; mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); mat3 b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=a*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); x=clamp(b*x,0.,1.); /* On its own the curve turns every bright red into pink. A part of each colour keeps its hue and only gets darker as a whole. */ return mix(x,o/m*clamp((m*(m+.0245786)-.000090537)/(m*(.983729*m+.4329510)+.238081),0.,1.),.34); }`;

/** The last pass: `blur` for streaks from the camera's own movement, `tricks` for what the simulation does to the picture (tearing, colour fringes, the beam). Whoever doesn't need them doesn't carry them along. */
export const closing = (blur: boolean, tricks: boolean): string => /* glsl */ `
uniform sampler2D t,tD,tB; uniform mat4 uInv,uPrev; uniform vec4 uA,uB,uC; uniform float uTime,uAsp,uSat,uWarm;
// uA blur bloom exposure vignette | uB grain aberration splash flash | uC fade glitch speed sharpness
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
${ACES}
vec3 pal(float x){ x=fract(x)*6.; vec3 a=vec3(.97,.91,.09),b=vec3(.18,.80,.88),c=vec3(.65,.11,.40),d=vec3(.11,.54,.45),e=vec3(.28,.22,.93),f=vec3(.49,.03,.56); float k=fract(x); k=k*k*(3.-2.*k); return x<1.?mix(a,b,k):x<2.?mix(b,c,k):x<3.?mix(c,d,k):x<4.?mix(d,e,k):x<5.?mix(e,f,k):mix(f,a,k); }
void main(){
  vec2 uv=vUv, c0=uv-.5; float g=uC.y;
${tricks ? `  if(g>.001){ float row=floor(uv.y*70.); float tt=floor(uTime*18.); float tear=step(1.-g*.5,h(vec2(row,tt)))*(h(vec2(row,tt+3.))-.5); uv.x+=tear*.16*g; uv.y+=(h(vec2(tt,9.))-.5)*.012*g; }` : ""}
  vec4 src=texture2D(t,uv); vec3 col=src.rgb; float still=1.; ${blur ? "float mask=src.a;" : ""}
${blur ? `  vec2 vel=vec2(0.);
  if(uA.x>.001){ float z=texture2D(tD,uv).r; vec4 w=uInv*vec4(uv*2.-1.,z*2.-1.,1.); w/=w.w; vec4 p=uPrev*w; vel=(uv-(p.xy/p.w*.5+.5))*uA.x; float l=length(vel); vel*=min(1.,.06/max(l,1e-5)); vel*=mask; }
  if(dot(vel,vel)>1e-7){ still=1.-smoothstep(1e-7,9e-6,dot(vel,vel)); float j=h(gl_FragCoord.xy+fract(uTime)*61.); vec3 a=vec3(0.); float ws=0.; for(int i=0;i<11;i++){ float k=(float(i)+j)/11.-.5; vec4 q=texture2D(t,uv+vel*k); float wt=mix(.08,1.,q.a); a+=min(q.rgb,vec3(24.))*wt; ws+=wt; } col=a/ws; }` : ""}
${tricks ? `  float ab=uB.y+g*.012+uB.z*.006; if(ab>1e-4){ vec2 o=c0*ab*dot(c0,c0)*4.; col.r=mix(col.r,texture2D(t,uv+o).r,.9); col.b=mix(col.b,texture2D(t,uv-o).b,.9); }` : ""}
  /* Sharper, but never brighter or darker than what lies around: no halos. Smears stay smears. */
  if(uC.w>.01){ vec2 e=1./vec2(textureSize(t,0)); vec3 a=texture2D(t,uv+vec2(e.x,0.)).rgb, b=texture2D(t,uv-vec2(e.x,0.)).rgb, d=texture2D(t,uv+vec2(0.,e.y)).rgb, f=texture2D(t,uv-vec2(0.,e.y)).rgb; vec3 lo=min(min(a,b),min(d,f)), hi=max(max(a,b),max(d,f)), c1=src.rgb, w=clamp(c1+(c1-(a+b+d+f)*.25)*uC.w,min(lo,c1),max(hi,c1)); col+=(w-c1)*still; }
  vec3 bl=texture2D(tB,uv).rgb; col+=bl*uA.y;
  float r2=dot(c0*vec2(1.,.9),c0*vec2(1.,.9)); col*=1.-uA.w*smoothstep(.10,.62,r2*1.6);
  col*=uA.z;
  col=mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,uSat); col*=mix(vec3(1.),vec3(1.1,1.,.86),uWarm);
${tricks ? `  // Splash light: the beam that takes you in and out of the simulation.
  if(uB.z>.001){ float s=uB.z; vec2 q=c0*vec2(uAsp,1.); float rr=length(q), an=atan(q.y,q.x); /* The way to the middle, not the angle: an angle has a beginning and an end, and there you saw a line. */ vec2 o=q/max(rr,1e-4); float f=n(o*1.5+vec2(7.,rr*3.-uTime*2.2))+.55*n(o*3.6+vec2(rr*7.-uTime*4.5,3.))+.3*n(q*14.+uTime); float e=smoothstep(1.75-s*2.3,1.95-s*2.3+.35,f+(1.1-rr)*.55*s+rr*.25); vec3 pc=pal(an/6.283*2.+rr*1.3-uTime*.35+f*.35); float edge=exp(-pow((f+(1.1-rr)*.55*s+rr*.25-(1.95-s*2.3))*5.,2.)); col=mix(col,pc*pc*(1.4+2.2*f),e); col+=pc*edge*1.8*step(.01,s)*step(s,.99); col=mix(col,vec3(3.),smoothstep(.82,1.,s)); }` : ""}
  col=mix(col,vec3(2.4),uB.w); 
  col=aces(col); col=pow(col,vec3(1./2.2));
  float gr=(h(gl_FragCoord.xy+fract(uTime*7.13)*311.)-.5); col+=gr*uB.x*.055*(1.-.6*dot(col,vec3(.333)));
${tricks ? "  if(g>.001) col*=1.-g*.18*step(.5,fract(gl_FragCoord.y*.25));" : ""}
  col*=1.-uC.x; gl_FragColor=vec4(col,1.);
}`;

export const closingUniforms = (inv: THREE.Matrix4 | null, prev: THREE.Matrix4 | null): Record<string, THREE.IUniform> => { const u = (value: unknown) => ({ value }); return { t: u(null), tB: u(null), uA: u(new THREE.Vector4()), uB: u(new THREE.Vector4()), uC: u(new THREE.Vector4()), uTime: u(0), uAsp: u(1), uSat: u(1), uWarm: u(0), ...(inv ? { tD: u(null), uInv: u(inv), uPrev: u(prev) } : {}) }; };
/** Something that is painted over the finished scene, in the light of the scene. */
export interface Over { /** There is something to paint. */ readonly due: boolean; readonly scene: THREE.Scene; readonly cam: THREE.Camera; set(time: number, w: number, h: number): void }
/** What the engine asks of a film, whichever path it is. */
export interface Film { readonly state: PostState; /** Lies over everything and glows with it. */ over: Over | null; /** How many pictures it has made. */ drawn: number; /** How much is done against blur from missing dots, 0 to 1. */ sharp: number; readonly samples: number; size(w: number, h: number): void; cut(): void; render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number, dt: number, view?: { x: number; y: number; w: number; h: number }): void; swapHistory(m: THREE.Matrix4): void; dispose(): void }

export class Post implements Film {
  readonly state = newPost(); over: Over | null = null; drawn = 0; sharp = 0;
  private rt!: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = [];
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private scene = new THREE.Scene();
  private down = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, /* glsl */ `uniform sampler2D t; uniform vec2 px; uniform float first;
    vec3 s(vec2 o){ vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(60.)); if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,2.2,l); c/=1.+l*.06; } return c; }
    void main(){ vec3 c=s(vec2(0.))*.25; c+=(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125; c+=(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625; gl_FragColor=vec4(c,1.); }`);
  private up = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, /* glsl */ `uniform sampler2D t; uniform vec2 px; uniform float k;
    void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.)/16.; c+=texture2D(t,vUv+vec2(float(x),float(y))*px).rgb*w; } gl_FragColor=vec4(c*k,1.); }`);
  private out: THREE.ShaderMaterial; private prevVP = new THREE.Matrix4(); private vp = new THREE.Matrix4(); private inv = new THREE.Matrix4(); private fresh = true;
  private r: THREE.WebGLRenderer; samples: number; private w = 0; private h = 0;

  constructor(r: THREE.WebGLRenderer, samples = 4) {
    this.r = r; this.samples = samples; this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.up.blending = THREE.AdditiveBlending; this.up.transparent = true;
    this.out = pass(closingUniforms(this.inv, this.prevVP), closing(true, true));
  }
  size(w: number, h: number): void {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h)); if (w === this.w && h === this.h) return; this.w = w; this.h = h;
    this.rt?.dispose(); for (const m of this.mips) m.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples }); this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.mips = []; let a = w, b = h; for (let i = 0; i < 6 && Math.min(a, b) > 8; i++) { a = Math.ceil(a / 2); b = Math.ceil(b / 2); this.mips.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false })); }
    this.fresh = true;
  }
  /** Call after a camera cut, or the blur smears across it. */
  cut(): void { this.fresh = true; }
  private blit(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }

  /** views: one full-screen camera, or two for split screen. */
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number, dt: number, view?: { x: number; y: number; w: number; h: number }): void {
    const s = this.state, r = this.r, u = this.out.uniforms; this.drawn++; r.toneMapping = THREE.NoToneMapping;
    const ac = r.autoClear; r.setRenderTarget(this.rt); r.autoClear = true; r.render(scene, cam); r.autoClear = false; if (this.over?.due) { this.over.set(time, this.w, this.h); r.render(this.over.scene, this.over.cam); }
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (this.fresh) { this.prevVP.copy(this.vp); this.fresh = false; }
    this.inv.copy(this.vp).invert();
    let src: THREE.WebGLRenderTarget = this.rt;
    this.mips.forEach((m, i) => { this.down.uniforms.t!.value = src.texture; (this.down.uniforms.px!.value as THREE.Vector2).set(1 / src.width, 1 / src.height); this.down.uniforms.first!.value = i === 0 ? 1 : 0; this.blit(this.down, m); src = m; });
    for (let i = this.mips.length - 1; i > 0; i--) { const m = this.mips[i]!; this.up.uniforms.t!.value = m.texture; (this.up.uniforms.px!.value as THREE.Vector2).set(1 / m.width, 1 / m.height); this.up.uniforms.k!.value = 0.86; this.blit(this.up, this.mips[i - 1]!); }
    u.t!.value = this.rt.texture; u.tD!.value = this.rt.depthTexture; u.tB!.value = this.mips[0]!.texture; u.uTime!.value = time % 600; u.uAsp!.value = this.w / this.h; u.uSat!.value = s.saturation; u.uWarm!.value = s.warmth;
    // Shutter: half a 60 Hz frame whatever the real frame rate is.
    (u.uA!.value as THREE.Vector4).set(s.blur * Math.min(1.5, (1 / 60) / Math.max(dt, 1 / 240)), s.bloom * 0.22, s.exposure, s.vignette + s.speed * 0.1); (u.uB!.value as THREE.Vector4).set(s.grain, s.aberration, s.splash, s.flash); (u.uC!.value as THREE.Vector4).set(s.fade, s.glitch, s.speed, this.sharp);
    if (view) { r.setRenderTarget(null); r.setViewport(view.x, view.y, view.w, view.h); r.setScissor(view.x, view.y, view.w, view.h); r.setScissorTest(true); this.quad.material = this.out; r.render(this.scene, this.cam); r.setScissorTest(false); const z = r.getSize(new THREE.Vector2()); r.setViewport(0, 0, z.x, z.y); }
    else this.blit(this.out, null);
    this.prevVP.copy(this.vp); r.autoClear = ac;
  }
  /** Split screen shares one pipeline: remember each half's last camera. */
  swapHistory(m: THREE.Matrix4): void { const q = this.prevVP.clone(); this.prevVP.copy(m); m.copy(q); }
  dispose(): void { this.rt.dispose(); for (const m of this.mips) m.dispose(); this.down.dispose(); this.up.dispose(); this.out.dispose(); }
}
