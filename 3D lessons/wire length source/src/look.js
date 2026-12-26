/* Materials, light and the hardware. */
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { IN } from './mech.js';
import { INOUT } from './geom.js';
const NOISE = `
precision highp sampler3D;uniform sampler3D uNz;
float vn(vec3 x){x=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6)*x;vec3 i=floor(x),f=fract(x);f=f*f*f*(f*(f*6.-15.)+10.);return texture(uNz,(i+f+.5)/32.).r;}
float fbm(vec3 p){return vn(p)*.5+vn(p*2.03)*.25+vn(p*4.1)*.125+vn(p*8.2)*.0625;}
uniform mat3 normalMatrix;float gPx;
#define BUMP(n,F,p,e) {gPx=length(fwidth(p));float b0=F(p);vec3 bg=normalMatrix*vec3(F(p+vec3(e,0.,0.))-b0,F(p+vec3(0.,e,0.))-b0,F(p+vec3(0.,0.,e))-b0)/e;n=normalize(n-bg+dot(bg,n)*n);}
`;
/* one small block of noise, made once: far cheaper on a laptop than working it out for every dot */
const NZ = (() => { let q = 7; const d = new Uint8Array(32 ** 3).map(() => { q = (q * 1103515245 + 12345) % 2147483648; return q >> 16 & 255; }), t = new THREE.Data3DTexture(d, 32, 32, 32); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return { value: t }; })();
/* gum and cut face ride with the four incisors */
export const ride = { uTM: { value: [0, 1, 2, 3, 4, 5].map(() => new THREE.Matrix4()) } };
const RIDE_HEAD = 'attribute vec4 aW;attribute vec2 aW2;uniform mat4 uTM[6];\n';
const RIDE_POS = 'vec3 transformed=position;{vec3 d=vec3(0.);for(int k=0;k<4;k++)d+=aW[k]*((uTM[k]*vec4(position,1.)).xyz-position);for(int k=0;k<2;k++)d+=aW2[k]*((uTM[k+4]*vec4(position,1.)).xyz-position);transformed+=d;}';
const RIDE_N = 'vec3 objectNormal=normal;{vec3 d=vec3(0.);for(int k=0;k<4;k++)d+=aW[k]*(mat3(uTM[k])*normal-normal);for(int k=0;k<2;k++)d+=aW2[k]*(mat3(uTM[k+4])*normal-normal);objectNormal=normalize(objectNormal+d);}';
const patch = (m, key, fn) => { m.onBeforeCompile = fn; m.customProgramCacheKey = () => key; return m; };
const put = (s, a, b) => { if (!s.includes(a)) throw Error('shader: ' + a); return s.replace(a, b); };

export function toothMat(o = {}) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: .3, metalness: 0, clearcoat: .55, clearcoatRoughness: .16, specularIntensity: .8, envMapIntensity: 1, ...o });
  m.userData.u = { uRootAO: { value: 0 }, uFade: { value: 0 }, uOpen: { value: 0 } };
  return patch(m, 'tooth', sh => {
    Object.assign(sh.uniforms, m.userData.u); sh.uniforms.uNz = NZ;
    sh.vertexShader = 'attribute vec4 aT;varying vec4 vT;varying vec3 vO;\n' + put(sh.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvT=aT;vO=position;');
    let f = 'varying vec4 vT;varying vec3 vO;uniform float uRootAO,uFade,uOpen;float tAO;\n' + NOISE + 'float toothH(vec3 p){float r=1.-smoothstep(.4,.6,vT.y);return vn(p*.8)*.085+vn(p*1.7)*.03+r*vn(p*vec3(3.2,.8,3.2))*.05*(1.-smoothstep(.08,.2,gPx));}\n' + sh.fragmentShader;
    f = put(f, '#include <color_fragment>', `
      float en=smoothstep(.45,.55,vT.y),h=clamp(vT.x,0.,1.);float n1=fbm(vO*.55),n2=fbm(vO*2.6+3.);
      vec3 neck=vec3(.80,.68,.49),body=vec3(.86,.81,.715),tip=vec3(.71,.725,.71);
      vec3 ena=mix(neck,body,smoothstep(-.05,.42,h+(n1-.5)*.22));ena=mix(ena,tip,smoothstep(.72,1.02,h+(n2-.5)*.12)*.8);ena*=.96+.08*n2;
      vec3 root=mix(vec3(.70,.55,.36),vec3(.78,.65,.46),n1*1.4)*(.93+.14*fbm(vO*vec3(3.,.8,3.)));
      vec3 col=mix(root,ena,en);col*=1.-.22*smoothstep(.0,.5,.5-abs(vT.y-.5))*(1.-en*.3);
      tAO=mix(mix(vT.z,vT.w,uRootAO),1.,uOpen*.86);col*=mix(vec3(.58,.40,.31),vec3(1.),smoothstep(.0,.8,tAO));
      diffuseColor.rgb=mix(col,vec3(dot(col,vec3(.33))),uFade);`);
    f = put(f, '#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.62,roughness+.10*(fbm(vO*3.)-.4),en);');
    f = put(f, '#include <normal_fragment_maps>', 'BUMP(normal,toothH,vO,.16)');
    f = put(f, '#include <clearcoat_normal_fragment_begin>', 'nonPerturbedNormal=normal;vec3 clearcoatNormal=normal;');
    f = put(f, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=mix(.45,1.,tAO);reflectedLight.indirectSpecular*=smoothstep(.1,.8,tAO);\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect*=smoothstep(.15,.85,tAO);\n#endif');
    sh.fragmentShader = f;
  });
}
export function gumMat() {
  const m = new THREE.MeshPhysicalMaterial({ roughness: .46, clearcoat: .42, clearcoatRoughness: .34, specularIntensity: .6, side: THREE.FrontSide });
  return patch(m, 'gum', sh => {
    sh.uniforms.uTM = ride.uTM; sh.uniforms.uNz = NZ;
    let v = RIDE_HEAD + 'attribute vec2 aG;varying vec2 vG;varying vec3 vO;\n' + sh.vertexShader;
    v = put(v, '#include <beginnormal_vertex>', RIDE_N); v = put(v, '#include <begin_vertex>', RIDE_POS + 'vG=aG;vO=position;'); sh.vertexShader = v;
    let f = 'varying vec2 vG;varying vec3 vO;\n' + NOISE + 'float gumH(vec3 p){float d=vG.y*24.,a=smoothstep(1.,2.4,d)*(1.-smoothstep(4.8,7.,d));return (vn(p*3.4)*.034+vn(p*5.7)*.013)*a*(1.-smoothstep(.05,.13,gPx))+vn(p*.9)*.11+vn(p*2.1)*.03;}\n' + sh.fragmentShader;
    f = put(f, '#include <color_fragment>', `
      float d=vG.y*24.,n1=fbm(vO*.35),n2=fbm(vO*1.1+7.);
      vec3 margin=vec3(.69,.315,.285),att=vec3(.735,.40,.36),muc=vec3(.555,.205,.185);
      vec3 col=mix(margin,att,smoothstep(.2,1.8,d));col=mix(col,muc,smoothstep(4.6,8.2,d+(n1-.45)*4.));col*=.9+.22*n2;
      float ves=1.-smoothstep(.0,.05,abs(vn(vO*vec3(.9,.45,.9)+n1*2.)-.5));col=mix(col,vec3(.44,.09,.10),ves*.26*smoothstep(6.,9.,d));
      col*=mix(vec3(.42,.14,.13),vec3(1.),smoothstep(0.,.75,vG.x));diffuseColor.rgb=col;`);
    f = put(f, '#include <normal_fragment_maps>', 'BUMP(normal,gumH,vO,.07)');
    f = put(f, '#include <clearcoat_normal_fragment_begin>', 'nonPerturbedNormal=normal;vec3 clearcoatNormal=normal;');
    f = put(f, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=mix(.5,1.,vG.x);reflectedLight.indirectSpecular*=vG.x;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect*=vG.x;\n#endif');
    f = put(f, '#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(.035,.006,.005);');
    sh.fragmentShader = f;
  });
}
export const gumDepth = () => patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'gumDepth', sh => { sh.uniforms.uTM = ride.uTM; sh.vertexShader = put(RIDE_HEAD + sh.vertexShader, '#include <begin_vertex>', RIDE_POS); });
/* the cut: soft tissue, dense outer bone, spongy bone, ligament around the root. A drawing of average layers. */
export function cutMat() {
  return patch(new THREE.MeshStandardMaterial({ roughness: .78, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), 'cut', sh => {
    sh.uniforms.uTM = ride.uTM; sh.uniforms.uNz = NZ; let v = RIDE_HEAD + 'attribute vec3 aC;varying vec3 vC;varying vec3 vO;\n' + sh.vertexShader; v = put(v, '#include <begin_vertex>', RIDE_POS + 'vC=aC;vO=position;'); sh.vertexShader = v;
    let f = 'varying vec3 vC;varying vec3 vO;\n' + NOISE + sh.fragmentShader;
    f = put(f, '#include <color_fragment>', `
      float skin=vC.x*6.375,rt=vC.y*4.25,dp=vC.z*25.5;float n=fbm(vO*1.4),t=fbm(vO*2.1+11.);
      vec3 soft=mix(vec3(.60,.20,.185),vec3(.72,.34,.30),n),cort=vec3(.80,.72,.565)*(.94+.1*n),can=mix(vec3(.52,.27,.17),vec3(.80,.66,.47),smoothstep(.40,.50,t));
      float crest=smoothstep(3.2,3.45,dp),w=crest*smoothstep(1.0,1.12,skin);float cor=max(1.-smoothstep(1.9,2.3,skin+(n-.5)*.4),1.-smoothstep(4.3,4.8,dp));cor=max(cor,1.-smoothstep(.5,.62,rt));
      vec3 col=mix(soft,mix(can,cort,cor),w);col=mix(vec3(.52,.15,.13),col,smoothstep(.20,.27,rt));diffuseColor.rgb=col;`);
    sh.fragmentShader = f;
  });
}
const cap = (m, key, r, g, b) => patch(m, key, sh => { sh.fragmentShader = put(sh.fragmentShader, '#include <opaque_fragment>', `#include <opaque_fragment>\nif(!gl_FrontFacing)gl_FragColor=vec4(${r},${g},${b},1.);`); });
export const steel = (c = 0xc3c8ce, r = .26) => cap(new THREE.MeshStandardMaterial({ color: c, metalness: 1, roughness: r, side: THREE.DoubleSide }), 'steelcap', '.34', '.37', '.41');
export const wireMat = () => cap(new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 1, roughness: .2, side: THREE.DoubleSide }), 'wirecap', '1.', '.62', '.16');
export const plainWire = () => new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 1, roughness: .2 });
export const WIRE = { SS: [0xdfe3e8, .16], NiTi: [0xb9bcbd, .3], TMA: [0x9b9da2, .38] };

export function studio(renderer) {
  const s = new THREE.Scene(), box = (w, h, x, y, z, i, c = 0xffffff) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  const room = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){float u=p.y*.5+.5;vec3 c=mix(vec3(.10,.085,.08),vec3(.42,.45,.5),smoothstep(.1,.9,u));gl_FragColor=vec4(c,1.);}' })); s.add(room);
  box(16, 10, 2, 17, 8, 4.6, 0xfffaf2); box(6, 15, -18, 5, 7, 3.4, 0xeaf2ff); box(5, 13, 18, 4, 5, 2.4, 0xfff0e0); box(12, 3, 0, 2, 20, 1.5); box(20, 4, 0, 9, -18, 2.2, 0xdfe9ff);
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, .025).texture; g.dispose(); return t;
}

/* ---- hardware. x = along the arch, y = up, z = out of the tooth; origin in the middle of the slot ---- */
function rounded(P, r) { const s = new THREE.Shape(), n = P.length, v = i => new THREE.Vector2(...P[(i + n) % n]); for (let i = 0; i < n; i++) { const p = v(i), a = v(i - 1), b = v(i + 1), k = P[i][2] ?? r, da = Math.min(k, p.distanceTo(a) * .48), db = Math.min(k, p.distanceTo(b) * .48), A = p.clone().add(a.sub(p).normalize().multiplyScalar(da)), B = p.clone().add(b.sub(p).normalize().multiplyScalar(db)); i ? s.lineTo(A.x, A.y) : s.moveTo(A.x, A.y); s.quadraticCurveTo(p.x, p.y, B.x, B.y); } s.closePath(); return s; }
const side = new THREE.Matrix4().set(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);       // profile (z, y) pulled out along x
function pull(shape, x0, x1, bevel = .05, seg = 2) { const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: 5 }); g.applyMatrix4(side); g.translate(x1 - bevel, 0, 0); return g; }
export function bracketGeo(slotIn) {
  const s = slotIn * IN / 2, fl = -.356, wing = rounded([[-1.18, -1.15, .1], [-1.18, 1.15, .1], [-.82, 1.02, .12], [-.66, .80, .1], [-.40, .90, .12], [-.22, 1.44, .14], [.10, 1.46, .16], [.44, 1.02, .2], [.50, s, .05], [fl, s, .02], [fl, -s, .02], [.50, -s, .05], [.44, -1.02, .2], [.10, -1.46, .16], [-.22, -1.44, .14], [-.40, -.90, .12], [-.66, -.80, .1], [-.82, -1.02, .12]], .05);
  const mid = rounded([[-1.18, -.95], [-1.18, .95], [-.6, .72], [fl - .06, .72], [fl - .06, -.72], [-.6, -.72]], .08);
  return toCreasedNormals(mergeGeometries([pull(wing, -1.3, -.38), pull(wing, .38, 1.3), pull(mid, -.37, .37, .02, 1)]), .62);
}
export function tubeGeo(slotIn) {
  const s = slotIn * IN / 2, o = rounded([[-1.1, -1.15, .2], [-1.1, 1.15, .2], [.35, 1.15, .45], [.72, .5, .4], [.72, -.5, .4], [.35, -1.15, .45]], .3), h = new THREE.Path(); h.moveTo(-.36, -s); h.lineTo(.36, -s); h.lineTo(.36, s); h.lineTo(-.36, s); h.closePath(); o.holes.push(h);
  const body = pull(o, -2.3, 2.3, .1, 3), c = new THREE.CatmullRomCurve3([[1.5, -.9, .1], [1.7, -1.5, .2], [1.85, -2.0, .5], [1.85, -2.2, .85]].map(p => new THREE.Vector3(...p))), hook = new THREE.TubeGeometry(c, 20, .24, 10), ball = new THREE.SphereGeometry(.34, 16, 12); ball.translate(1.85, -2.22, .9);
  return mergeGeometries([toCreasedNormals(body, .62), ...[hook, ball].map(g => (g.index ? g.toNonIndexed() : g))]);
}
/* bonding pad: its back follows the real crown surface */
export function padGeo(t, br, a, b, inout, flat) {
  const f = t.face, zAt = (X, Y) => { const i = Math.min(f.nx - 2, Math.max(0, (X - f.x0) / f.st)), j = Math.min(f.ny - 2, Math.max(0, (Y - f.y0) / f.st)), i0 = i | 0, j0 = j | 0, u = i - i0, v = j - j0, g = (p, q) => f.z[q * f.nx + p]; const q = [g(i0, j0), g(i0 + 1, j0), g(i0, j0 + 1), g(i0 + 1, j0 + 1)]; if (q.some(z => z == null)) return br.local.P[2] - 1.2; return (q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[2] * (1 - u) + q[3] * u) * v; };
  const { P, side: S, up: U, out: O } = br.local, R = 7, N = 48, pos = [], idx = [], ring = (r, lift, sink) => { for (let k = 0; k < N; k++) { const w = k / N * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w), e = Math.pow(Math.abs(c) ** 5 + Math.abs(s) ** 5, -1 / 5), x = a * r * e * c, y = b * r * e * s, X = P[0] + S[0] * x + U[0] * y, Y = P[1] + S[1] * x + U[1] * y, Z = P[2] + S[2] * x + U[2] * y, n = (zAt(X, Y) - Z) * O[2]; pos.push(x, y, (sink ? n - .15 : Math.max(lift, n + .16)) - inout); } };
  for (let i = 1; i <= R; i++) ring(i / R * .955, flat, false); ring(1, flat - .09, false); ring(1, 0, true); const cIdx = pos.length / 3; pos.push(0, 0, flat - inout);
  for (let i = 0; i < R + 1; i++) for (let k = 0; k < N; k++) { const p = i * N + k, q = i * N + (k + 1) % N; idx.push(p, p + N, q, q, p + N, q + N); } for (let k = 0; k < N; k++) idx.push(cIdx, k, (k + 1) % N);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export function ringGeo() { const h = [[0, 1.02, -.46], [.8, 1.06, -.44], [1.36, .74, -.12], [1.5, .3, .5], [1.5, -.3, .5], [1.36, -.74, -.12], [.8, -1.06, -.44], [0, -1.02, -.46], [-.8, -1.06, -.44], [-1.36, -.74, -.12], [-1.5, -.3, .5], [-1.5, .3, .5], [-1.36, .74, -.12], [-.8, 1.06, -.44]]; return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(h.map(p => new THREE.Vector3(...p)), true), 72, .19, 10, true); }
