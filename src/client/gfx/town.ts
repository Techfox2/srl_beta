/** The buildings of a real place: true outlines from the map, fronts drawn by a shader. Windows, shutters, balconies, shops; at night some lights are on. */
import * as THREE from "three";
import { clamp } from "../../sim/math.ts";
import type { Mood } from "./env.ts";
import { ANY, BALL, FLATS, HALL, HOUSE, OFFICE, STAND, type Building, type Look, type Place } from "./real.ts";
import { Faces, NOISE, std, type Stage } from "./shade.ts";

const rand = (n: number): number => { let v = Math.imul(n + 1, 2654435761) >>> 0; v ^= v >>> 15; v = Math.imul(v, 2246822519) >>> 0; return ((v ^ (v >>> 13)) & 0xffff) / 65536; };
/** The rectangle round an outline, along its longest side: middle, half sizes, direction. */
function box(p: Float32Array): { x: number; z: number; a: number; b: number; ux: number; uz: number; fill: number } {
  const n = p.length / 2; let L = 0, ux = 1, uz = 0, area = 0;
  for (let i = 0; i < n; i++) { const k = (i + 1) % n, dx = p[k * 2]! - p[i * 2]!, dz = p[k * 2 + 1]! - p[i * 2 + 1]!, l = Math.hypot(dx, dz); area += p[i * 2]! * p[k * 2 + 1]! - p[k * 2]! * p[i * 2 + 1]!; if (l > L) { L = l; ux = dx / l; uz = dz / l; } }
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity; for (let i = 0; i < n; i++) { const a = p[i * 2]! * ux + p[i * 2 + 1]! * uz, b = -p[i * 2]! * uz + p[i * 2 + 1]! * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  const a = (a0 + a1) / 2, b = (b0 + b1) / 2, q = { x: a * ux - b * uz, z: a * uz + b * ux, a: (a1 - a0) / 2, b: (b1 - b0) / 2, ux, uz, fill: Math.abs(area / 2) / Math.max(1, (a1 - a0) * (b1 - b0)) };
  return q.b > q.a ? { ...q, a: q.b, b: q.a, ux: -uz, uz: ux } : q;
}

export function buildTown(p: Place, look: Look, ground: (x: number, z: number) => number, road: (x: number, z: number) => number, o: Stage & { mood: Mood; shadows: boolean; /** Beside a permanent circuit the big buildings are pits, control and hospitality. */ circuit: boolean; /** Somebody looks across the street for a while: rooms behind the windows, goods in the shops. */ close?: boolean }): void {
  const tiles = new Map<string, Faces>(), T = 340, tile = (x: number, z: number): Faces => { const k = `${Math.floor(x / T)},${Math.floor(z / T)}`; return tiles.get(k) ?? tiles.set(k, new Faces({ aU: 3, aI: 4 })).get(k)!; }, V: THREE.Vector2[] = [];
  p.buildings.forEach((b, n) => {
    if (b.style === STAND) return; if (b.style === BALL) { globe(b, ground, o); return; }
    const c = b.p.length / 2; let lo = Infinity, sum = 0, mx = 0, mz = 0; for (let i = 0; i < c; i++) { const y = ground(b.p[i * 2]!, b.p[i * 2 + 1]!); lo = Math.min(lo, y); sum += y; mx += b.p[i * 2]! / c; mz += b.p[i * 2 + 1]! / c; }
    const F = tile(mx, mz), B = box(b.p), area = B.a * B.b * 4 * B.fill, seed = rand(n), small = area < 520 && b.h < 14 && B.fill > 0.72 && B.b > 1.8 && (b.style === HOUSE || b.style === ANY || b.style === FLATS), pitched = small && !b.lift && rand(n + 7000) < look.pitched, rise = pitched ? clamp(B.b * 0.72, 1.1, 5) : 0;
    const floor = b.lift ? b.lift : lo - 1.5, top = b.lift ? Math.max(b.lift + 5, sum / c + b.h) : sum / c + Math.max(2.4, b.h - rise), away = Math.min(road(mx, mz), road(b.p[0]!, b.p[1]!)), st = o.circuit && away < 130 && area > 260 && !small && (b.style === ANY || b.style === FLATS) ? (rand(n + 31) < 0.55 ? OFFICE : HALL) : b.style, near = Math.exp(-Math.max(0, away - 20) / 34);
    for (let i = 0; i < c; i++) {
      const k = (i + 1) % c, xa = b.p[i * 2]!, za = b.p[i * 2 + 1]!, xb = b.p[k * 2]!, zb = b.p[k * 2 + 1]!, L = Math.hypot(xb - xa, zb - za); if (L < 0.05) continue; const nx = (zb - za) / L, nz = -(xb - xa) / L, I = [L, top - (b.lift ? floor : sum / c), seed, st], zero = b.lift ? floor : sum / c;
      const v = F.corner(xb, floor, zb, nx, 0, nz, [0, floor - zero, near], I); F.corner(xa, floor, za, nx, 0, nz, [L, floor - zero, near], I); F.corner(xa, top, za, nx, 0, nz, [L, top - zero, near], I); F.corner(xb, top, zb, nx, 0, nz, [0, top - zero, near], I); F.quad(v, v + 1, v + 2, v + 3);
    }
    if (pitched) {
      // Two long slopes, and at the ends either a gable or a hip.
      const hip = rand(n + 900) < 0.45 ? Math.min(B.b, B.a * 0.8) : 0, a = B.a + 0.35, w = B.b + 0.35, at = (u: number, v: number, y: number, nn: [number, number, number], uv: [number, number], I: number[]): number => F.corner(B.x + B.ux * u - B.uz * v, y, B.z + B.uz * u + B.ux * v, nn[0], nn[1], nn[2], [...uv, near], I), I = [a * 2, top, seed, st + 16], sl = Math.hypot(w, rise), eave = top - 0.12, peak = top + rise;
      for (const s of [-1, 1]) { const N: [number, number, number] = [(-B.uz * s * rise) / sl, w / sl, (B.ux * s * rise) / sl], q = [at(-a, w * s, eave, N, [0, 0], I), at(a, w * s, eave, N, [a * 2, 0], I), at(a - hip, 0, peak, N, [a * 2 - hip, sl], I), at(-a + hip, 0, peak, N, [hip, sl], I)] as const; if (s > 0) F.quad(q[1], q[0], q[3], q[2]); else F.quad(q[0], q[1], q[2], q[3]); }
      for (const s of [-1, 1]) { const N: [number, number, number] = hip ? [B.ux * s * 0.6, 0.8, B.uz * s * 0.6] : [B.ux * s, 0, B.uz * s], J = hip ? I : [w * 2, top + rise, seed, 5 + (hip ? 16 : 0)], q = [at(a * s, -w * s, eave, N, [0, top], J), at(a * s, w * s, eave, N, [w * 2, top], J), at((a - hip) * s, 0, peak, N, [w, top + rise], J)] as const; F.tri(q[1], q[0], q[2]); }
    } else {
      V.length = 0; for (let i = 0; i < c; i++) V.push(new THREE.Vector2(b.p[i * 2]!, b.p[i * 2 + 1]!)); const first = F.count, I = [Math.sqrt(area), top, seed, st + 16]; for (const q of V) F.corner(q.x, top, q.y, 0, 1, 0, [q.x, q.y, near], I);
      for (const f of THREE.ShapeUtils.triangulateShape(V, [])) { const [i, j, k] = f as [number, number, number], q = V[i]!, r = V[j]!, s = V[k]!; if ((r.x - q.x) * (s.y - q.y) - (r.y - q.y) * (s.x - q.x) > 0) F.tri(first + k, first + j, first + i); else F.tri(first + i, first + j, first + k); }
    }
  });
  if (!tiles.size) return; const m = fronts(look, o.mood, !!o.close); o.keep(m); for (const F of tiles.values()) if (F.count) o.add(F.done(), m, o.shadows, true);
}

/** Glass for towers, plaster and stone for the rest. Far away the windows melt into their average instead of flickering. */
function fronts(look: Look, mood: Mood, close: boolean): THREE.Material {
  const fill = (l: string[], n: number) => ({ value: Array.from({ length: n }, (_, i) => new THREE.Color(l[i % l.length]!)) }), m = std({ roughness: 0.9, envMapIntensity: 0.75 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uWall: fill(look.walls, 6), uRoof: fill(look.roofs, 3), uLook: { value: new THREE.Vector4(look.glass, look.shutters, look.neon, mood.lights) }, uWet: { value: mood.wet ? 1 : 0 } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aU; attribute vec4 aI; varying float vN; varying vec2 vU; varying vec4 vI; varying vec3 vW,vG;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvU=aU.xy; vN=aU.z; vI=aI; vW=position; vG=normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
varying vec2 vU; varying float vN; varying vec4 vI; varying vec3 vW,vG; uniform vec3 uWall[6],uRoof[3]; uniform vec4 uLook; uniform float uWet;
${NOISE}
float ed(float d,float w){ return smoothstep(-w*.6,w*.6,d); }`)
      .replace("#include <color_fragment>", /* glsl */ `
float L=vI.x,H=vI.y,sd=vI.z,st=floor(vI.w+.5),night=uLook.w,gloss=0.; vec3 em=vec3(0.),c; bool top_=st>15.5; if(top_) st-=16.;
float grime=fb(vec2(vU.x*.35+sd*70.,vU.y*.12)), blot=fb(vW.xz*.21+vW.y*.17);
if(top_){ c=uRoof[int(floor(fract(sd*31.7)*2.99))]; if(vG.y<.995){ float row=fract(vU.y*2.8); c*=.72+.34*smoothstep(.0,.5,row)*smoothstep(1.,.8,row)+.12*h21(floor(vec2(vU.x*3.,vU.y*2.8))); } else c=mix(c,vec3(.30,.29,.28),.6)*(.7+.4*blot); c*=.75+.45*blot; }
else {
  c=uWall[int(floor(fract(sd*17.31)*5.99))]; c*=.9+.2*fract(sd*91.7); float tall=step(38.,H), glassy=(st>3.5&&st<4.5&&fract(sd*3.3)<.75)||(tall>.5&&fract(sd*5.71)<uLook.x)?1.:0.;
  float fh=glassy>.5?3.9:mix(3.,3.6,fract(sd*3.17)), nf=max(1.,floor(H/fh+.3)); fh=H/nf; float cw=glassy>.5?1.75:mix(2.5,3.9,fract(sd*7.73)), nc=max(1.,floor((L-.5)/cw)), mg=(L-nc*cw)*.5;
  vec2 q=vec2((vU.x-mg)/cw,vU.y/fh), id=floor(q), f=fract(q), w=fwidth(q)+1e-4; float fade=1.-smoothstep(.3,.85,max(w.x,w.y)), inside=step(0.,q.x)*step(q.x,nc)*step(1.7,L)*step(0.,q.y); float r1=h21(id+sd*97.), r2=h21(id*1.7+sd*41.);
  if(st>4.5&&st<5.5){ // sheds, halls: ribbed metal, a strip of windows under the roof, a gate now and then
    float ribs=mix(.93,.84+.18*step(.5,fract(vU.x*2.1)),1.-smoothstep(.2,.8,fwidth(vU.x*2.1))); vec3 metal=mix(vec3(.52,.54,.56),c,.45)*ribs; float strip=step(H*.7,vU.y)*step(vU.y,H*.84)*step(7.,H)*step(.12,fract(vU.x/3.)); float gate=step(.55,h21(vec2(floor(vU.x/9.),sd*50.)))*step(.18,fract(vU.x/9.))*step(fract(vU.x/9.),.72)*step(vU.y,min(4.2,H*.6));
    c=mix(metal,vec3(.03,.04,.05),strip); c=mix(c,vec3(.30,.31,.33)*(.8+.2*step(.5,fract(vU.y*2.5))),gate); gloss=strip; em+=vec3(.8,.9,1.)*strip*night*.35*step(.4,h21(vec2(floor(vU.x/3.),sd*9.)));
  } else if(st>5.5){ // stone, with tall narrow windows
    float a=(fract(vU.x/4.6)-.5)*4.6; float win=step(abs(a),.55)*step(H*.22,vU.y)*step(vU.y,H*.74+(.55-abs(a))*1.6); c=mix(c,vec3(.52,.48,.42),.6)*(.75+.35*vn(vU*vec2(1.4,2.6))); c=mix(c,vec3(.03,.035,.05),win); em+=vec3(1.,.66,.3)*win*night*.3;
  } else {
    float ww=glassy>.5?.46:mix(.19,.33,fract(sd*23.9)), wh=glassy>.5?mix(.30,.44,fract(sd*53.)):mix(.25,.36,fract(sd*29.3)), cy=glassy>.5?.5:.50; float dx=abs(f.x-.5), dy=abs(f.y-cy); float win=ed(ww-dx,w.x)*ed(wh-dy,w.y)*inside;
    float shop=step(st,4.5)*step(vU.y,fh)*step(8.,H)*step(.3,fract(sd*61.3))*step(4.,L); 
    // The wall: joints between the floors, streaks below the sills, a ledge under the roof.
    float slab=glassy>.5?0.:smoothstep(.03,.0,abs(f.y-.02))*step(.5,fract(sd*9.1)); vec3 wall=c*(.80+.28*grime)*(1.-.16*smoothstep(.45,.9,vn(vec2(vU.x*1.7+sd*30.,vU.y*.15)))); wall*=1.+.12*slab; wall=mix(wall,wall*.72,ed(ww+.05-dx,w.x)*step(f.y,cy-wh)*step(cy-wh-.10,f.y)*inside*fade);
    float crown=step(H-.55,vU.y); wall=mix(wall,wall*1.18,crown); wall*=1.-.3*step(H-.95,vU.y)*(1.-crown)*(1.-glassy);
    if(glassy>.5) wall=mix(vec3(.30,.32,.34),c,.25)*(.8+.3*grime);
    float sh=step(fract(sd*13.7),uLook.y)*(1.-glassy)*ed(ww+.13-dx,w.x)*ed(dx-ww,w.x)*ed(wh+.01-dy,w.y)*inside; vec3 shc=fract(sd*77.)<.4?vec3(.10,.17,.12):fract(sd*77.)<.65?vec3(.13,.19,.26):fract(sd*77.)<.85?vec3(.42,.40,.36):vec3(.24,.13,.08); wall=mix(wall,shc*(.75+.35*step(.5,fract(f.y*22.))),sh*fade);
    vec3 gl=mix(vec3(.016,.022,.028),vec3(.045,.062,.075),r1); gl=mix(gl,vec3(.30,.28,.25),step(.70,r2)*.5*(1.-glassy)); if(glassy>.5) gl=mix(vec3(.02,.04,.05),vec3(.05,.08,.10),fract(sd*4.7))*(.8+.5*r1); gl*=1.-.55*smoothstep(wh-.10,wh,f.y-cy); 
    float frame=(1.-glassy)*win*max(1.-ed(ww-.035-dx,w.x),1.-ed(.018-dx,w.x)<.5?1.:0.); vec3 wc=mix(gl,vec3(.62,.60,.56),frame*fade);
    float share=(glassy>.5?.24:st>2.5&&st<3.5?.42:.30)*(.55+.9*vn(vec2(sd*80.,id.y*.21))), on=step(1.-share*night,r2)*step(.02,night); vec3 lc=mix(vec3(1.,.64,.32),vec3(.82,.9,1.),glassy>.5?step(.35,fract(sd*6.1)):step(.86,r1));
    float band=step(fract(sd*11.3),.45)*(1.-glassy)*step(1.,id.y)*step(9.,H)*inside; float plate=band*smoothstep(.055,.045,f.y), rail=band*step(.055,f.y)*step(f.y,.33);
    vec3 nearc=mix(wall,wc,win); nearc=mix(nearc,nearc*.42+vec3(.03),rail*.75); nearc=mix(nearc,vec3(.55,.53,.50)*(.8+.3*grime),plate); nearc*=1.-.45*band*smoothstep(.82,1.,f.y);
    float cover_=clamp(4.*ww*wh,0.,1.)*inside; vec3 farc=mix(wall,mix(gl,vec3(.03,.04,.05),.5),cover_)*(1.-.12*band); c=mix(farc,nearc,fade); gloss=mix(cover_*.75,win*(1.-frame),fade)*(1.-.6*rail);
    vec2 q4=q*vec2(.5,1.), i4=floor(q4); float f4=1.-smoothstep(.45,1.3,max(w.x*.5,w.y)), s4=step(1.-share*night,h21(i4+sd*13.))*step(.02,night); ${close ? `vec2 wu=vec2((f.x-.5)/ww,(f.y-cy)/wh); float k1=h21(id*2.3+sd*19.), k2=h21(id*3.1+sd*5.), open_=mix(.10,1.1,k1), cu=smoothstep(open_-.05,open_+.05,abs(wu.x+(k2-.5)*.5)); vec2 lp=wu-vec2((k2-.5)*1.3,.10+.5*k1); vec3 rm=lc*(.10+.62*exp(-dot(lp*vec2(1.,.8),lp*vec2(1.,.8))*2.6));
    rm*=1.-.72*step(wu.y,-.35+.55*h21(vec2(floor(wu.x*3.+k1*9.),sd*31.))*step(.3,k2)); rm=mix(rm,lc*vec3(1.,.74,.52)*(.17+.055*sin(wu.x*46.+k1*30.))*(.55+.6*k2),cu); rm+=vec3(1.,.86,.62)*(1.-smoothstep(.05,.17,length(lp*vec2(1.,1.5))))*.9*(1.-cu); em+=mix(lc*mix(share*.40,s4*.55,f4*.6)*cover_,on*win*(1.-frame)*rm*1.25,fade)*night;` : "em+=lc*mix(mix(share*.40,s4*.55,f4*.6)*cover_,on*win*(.18+1.05*r1*r1)*(1.-.5*smoothstep(.0,wh,cy-f.y)),fade)*night;"}
    if(shop>.5){ float sx=vU.x/4.4, fx=fract(sx), k=h21(vec2(floor(sx),sd*83.)); float aw=max(fwidth(vU.x),fwidth(vU.y)); float gg=ed(fx-.06,aw*.23)*ed(.94-fx,aw*.23)*ed(vU.y-.45,aw)*ed(fh*.72-vU.y,aw), sign_=step(fh*.76,vU.y)*step(vU.y,fh*.96)*step(.05,fx)*step(fx,.95); vec3 sc=k<.2?vec3(.42,.06,.05):k<.4?vec3(.05,.13,.26):k<.55?vec3(.06,.20,.12):k<.75?vec3(.55,.53,.48):vec3(.05); c=mix(wall*.9,vec3(.025,.03,.035),gg); c=mix(c,sc,sign_*.9); gloss=gg; ${close ? "vec2 g_=vec2(vU.x*5.,(vU.y-.45)*2.3), gi=floor(g_), gf=fract(g_); float g1=h21(gi+sd*7.), g2=h21(gi*1.3+sd*3.); vec3 goods=.5+.5*cos(6.28*(g1+vec3(0.,.33,.67))); float it=step(gf.y,.18+.6*g2)*step(.10,gf.x)*step(gf.x,.55+.4*g1), board=step(.93,gf.y); vec3 lit_=vec3(1.,.72,.42)*(.20+.55*exp(-pow(fract(vU.x*.55+k)-.5,2.)*9.)*smoothstep(-.2,2.6,vU.y)); lit_=mix(lit_,lit_*(goods*.8+.1),it*.85); lit_=mix(lit_,vec3(.05,.035,.02),board); if(k<.25) c=mix(c,vec3(.16,.165,.175)*(.75+.35*step(.5,fract(vU.y*7.))),gg);" : "vec3 lit_=vec3(1.,.74,.45)*(.35+.65*vn(vU*vec2(1.7,1.2)));"} em=(lit_*gg*step(.25,k)+(sc+.12)*sign_*step(.45,k)*1.4)*night; }
    if(glassy>.5||st>2.5&&st<3.5){ float edge_=min(vU.x,L-vU.x); vec3 nc_=.5+.5*cos(6.28*(fract(sd*3.9)+vec3(0.,.33,.67))); float line_=max(step(edge_,.45)*step(12.,H),step(H-1.3,vU.y)*step(24.,H)); em+=mix(vec3(.9,.95,1.),nc_,.75)*line_*night*uLook.z*step(fract(sd*47.),.25+.6*uLook.z)*1.7; }
    if(H>90.) em+=vec3(1.,.05,.03)*step(H-.9,vU.y)*night*.5;
  }
  c*=mix(.70,1.,smoothstep(-1.,11.,vU.y));
}
diffuseColor.rgb=c*(1.-.25*uWet);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.92,.10,gloss);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=em;")
      // At night the floodlights reach the first row of houses, not their upper floors; the streets shine up from below.
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n{ float n_=uLook.w, h_=max(0.,vU.y); reflectedLight.directDiffuse*=mix(1.,.04+.9*vN*exp(-h_/22.),n_); reflectedLight.indirectDiffuse*=mix(1.,.55,n_); if(!top_) reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.68,.40)*n_*.55*exp(-h_/9.); }");
  };
  return m;
}

/** A great round building whose whole skin is a screen. */
function globe(b: Building, ground: (x: number, z: number) => number, o: Stage & { mood: Mood }): void {
  const r = b.p[2]! - b.p[0]!, y = ground(b.p[0]!, b.p[1]!), h = b.h, m = std({ roughness: 0.5, color: 0x0a0b10 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = o.uTime; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vP; uniform float uTime;\n${NOISE}`).replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
{ vec3 d=normalize(vP); float a=atan(d.z,d.x), t=uTime*.05; vec2 q=vec2(a*2.2,d.y*3.2); float n=fb(q+t*vec2(1.,.4)), n2=fb(q*2.1-t*1.7+n*2.4); vec3 k=mix(vec3(.02,.05,.35),vec3(.95,.12,.42),smoothstep(.3,.7,n)); k=mix(k,vec3(1.,.72,.18),smoothstep(.55,.85,n2)); k*=.35+1.1*smoothstep(.25,.8,n2+.15*sin(d.y*24.-uTime*.8)); float hz=${(0.35 + 0.65 * o.mood.lights).toFixed(2)}; totalEmissiveRadiance+=k*hz*1.5; }`);
  };
  const g = new THREE.SphereGeometry(r, 56, 36); const s = o.add(g, m, false, false); s.scale.y = h / (r * 1.62); s.position.set(b.p[0]!, y + h - r * s.scale.y, b.p[1]!);
}
