import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as M from './mech.js';
import { setup, reading, bracket, ORDER, INOUT, PRESC, toJaw } from './geom.js';
import * as K from './look.js';
import { STEPS, VALUES } from './words.js';
const $ = s => document.querySelector(s), { R2D, D2R } = M, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), V3 = THREE.Vector3;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- the jaw ---------- */
const raw = JSON.parse($('#jaw').textContent), hd = raw.hd; $('#jaw').remove();
const bin = Uint8Array.from(atob(raw.b64), c => c.charCodeAt(0)).buffer; raw.b64 = null;
const f32 = (o, n) => Float32Array.from(new Int16Array(bin, o, n), v => v / hd.q), n32 = (o, n) => Float32Array.from(new Int8Array(bin, o, n), v => v / 127);
const canvas = $('#c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.02; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.localClippingEnabled = true; renderer.setScissorTest(false);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 5, 400); scene.environment = K.studio(renderer); scene.environmentIntensity = .82;
const key = new THREE.DirectionalLight(0xfff4e6, 1.9); key.position.set(26, 62, 58); key.target.position.set(0, -8, -10); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 3; key.shadow.normalBias = .12; key.shadow.bias = -.0004; Object.assign(key.shadow.camera, { left: -42, right: 42, top: 40, bottom: -40, near: 20, far: 150 }); scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0xcfe2ff, .8); rim.position.set(-40, 20, -40); scene.add(rim);
const lamp = new THREE.DirectionalLight(0xffffff, .55); scene.add(lamp, lamp.target);

const base = setup(hd, {}), pivots = Object.fromEntries(base.teeth.map(t => [t.fdi, t.c]));
const cut = hd.cut, cutN = new V3(...cut.n), cutPlane = new THREE.Plane(cutN.clone().negate(), cutN.dot(new V3(...cut.o))), hwPlane = new THREE.Plane(cutN.clone().negate(), cutN.dot(new V3(...cut.o)) + .86);
const T = {};
/* where enamel ends: a smooth line instead of steps from triangle to triangle */
function soften(cls, ix) { let v = Float32Array.from(cls, c => (c ? 0 : 1)); const s = new Float32Array(v.length), c = new Float32Array(v.length); for (let p = 0; p < 9; p++) { s.fill(0); c.fill(0); for (let k = 0; k < ix.length; k += 3) { const [a, b, d] = [ix[k], ix[k + 1], ix[k + 2]], q = v[a] + v[b] + v[d]; for (const w of [a, b, d]) { s[w] += q; c[w] += 3; } } v = v.map((x, i) => (c[i] ? s[i] / c[i] : x)); } return v; }
for (const t of hd.teeth) {
  const n = t.verts, l = f32(t.pos, n * 3), ln = n32(t.nrm, n * 3), piv = pivots[t.fdi] || t.cej, p = new Float32Array(n * 3), nr = new Float32Array(n * 3), a = new Float32Array(n * 4);
  const cls = new Uint8Array(bin, t.cls, n), ao = new Uint8Array(bin, t.ao, n), ar = new Uint8Array(bin, t.aor, n), top = t.edge[1], en = soften(cls, new Uint16Array(bin, t.idx, t.tris * 3));
  for (let i = 0; i < n; i++) { const q = toJaw(t, l[3 * i], l[3 * i + 1], l[3 * i + 2]); for (let k = 0; k < 3; k++) { p[3 * i + k] = q[k] - piv[k]; nr[3 * i + k] = t.mes[k] * ln[3 * i] + t.axis[k] * ln[3 * i + 1] + t.labial[k] * ln[3 * i + 2]; } a[4 * i] = l[3 * i + 1] / top; a[4 * i + 1] = en[i]; a[4 * i + 2] = ao[i] / 255; a[4 * i + 3] = ar[i] / 255; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.setAttribute('aT', new THREE.BufferAttribute(a, 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, t.idx, t.tris * 3), 1));
  const m = K.toothMat(), mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; const h = new THREE.Group(); h.position.set(...piv); h.add(mesh); scene.add(h); T[t.fdi] = { t, h, mesh, m, piv, side: t.side };
}
const gumG = new THREE.BufferGeometry(); {
  const g = hd.gum, n = g.verts; gumG.setAttribute('position', new THREE.BufferAttribute(f32(g.pos, n * 3), 3)); gumG.setAttribute('normal', new THREE.BufferAttribute(n32(g.nrm, n * 3), 3));
  const a = new Uint8Array(bin, g.ao, n), d = new Uint8Array(bin, g.dep, n), q = new Float32Array(n * 2); for (let i = 0; i < n; i++) { q[2 * i] = a[i] / 255; q[2 * i + 1] = d[i] / 255; } gumG.setAttribute('aG', new THREE.BufferAttribute(q, 2)); gumG.setAttribute('aW', new THREE.BufferAttribute(new Uint8Array(bin, g.w, n * 4), 4, true)); gumG.setIndex(new THREE.BufferAttribute(g.big ? new Uint32Array(bin, g.idx, g.tris * 3) : new Uint16Array(bin, g.idx, g.tris * 3), 1));
}
const gum = new THREE.Mesh(gumG, K.gumMat()); gum.customDepthMaterial = K.gumDepth(); gum.frustumCulled = false; gum.castShadow = gum.receiveShadow = true; scene.add(gum);
const cutG = new THREE.BufferGeometry(); { const n = cut.verts; cutG.setAttribute('position', new THREE.BufferAttribute(f32(cut.pos, n * 3), 3)); const nr = new Float32Array(n * 3); for (let i = 0; i < n; i++) nr.set(cut.n, 3 * i); cutG.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); cutG.setAttribute('aW', new THREE.BufferAttribute(new Uint8Array(bin, cut.w, n * 4), 4, true)); cutG.setAttribute('aC', new THREE.BufferAttribute(new Uint8Array(bin, cut.a, n * 3), 3, true)); cutG.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, cut.idx, cut.tris * 3), 1)); }
const face = new THREE.Mesh(cutG, K.cutMat()); face.frustumCulled = false; face.receiveShadow = true; scene.add(face);

/* ---------- hardware ---------- */
const HW = {}; let hwKey = ''; const dark = () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
function hardware(o, su) {
  const k = o.slot + o.presc; if (k === hwKey) return; hwKey = k; for (const f in HW) { HW[f].removeFromParent(); HW[f].traverse(m => m.geometry && m.geometry.dispose()); }
  const bg = K.bracketGeo(o.slot), tg = K.tubeGeo(o.slot), rg = K.ringGeo();
  const place = (b, turn) => { const x = new V3(...b.side), y = new V3(...b.up), z = new V3(...b.out); if (new V3().crossVectors(x, y).dot(z) < 0) x.negate(); const m = new THREE.Matrix4().makeBasis(x, y, z); return m.multiply(new THREE.Matrix4().makeRotationX(turn)); };
  const add = (f, b, turn, geo, pad, ring) => { const g = new THREE.Group(), c = T[f].piv, sm = K.steel(), body = new THREE.Mesh(geo, sm), pd = new THREE.Mesh(pad, K.steel(0xb4b9bf, .42)); const M4 = place(b, turn), P4 = new THREE.Matrix4().makeBasis(new V3(...b.side), new V3(...b.up), new V3(...b.out)); body.matrixAutoUpdate = pd.matrixAutoUpdate = false; body.matrix.copy(M4); pd.matrix.copy(P4); if (P4.determinant() < 0) pd.material.side = THREE.DoubleSide; g.add(body, pd); if (ring) { const r = new THREE.Mesh(rg, new THREE.MeshPhysicalMaterial({ color: 0x5d666f, roughness: .45, transparent: true, opacity: .9, clearcoat: .4 })); r.matrixAutoUpdate = false; r.matrix.copy(M4); r.userData.ring = 1; g.add(r); } g.children.forEach(m => { m.castShadow = m.receiveShadow = true; m.customDepthMaterial = dark(); }); g.position.set(b.slot[0] - c[0], b.slot[1] - c[1], b.slot[2] - c[2]); T[f].h.add(g); HW[f] = g; };
  su.teeth.forEach(t => add(t.fdi, t.br, PRESC[o.presc].lower * -1 * D2R * -1, bg, K.padGeo(T[t.fdi].t, t.br, 1.45, 1.5, INOUT, .3), true));
  su.tb.forEach(b => add(b.fdi, b.b, b.b.lean * 1, tg, K.padGeo(b.t, b.b, 2.6, 1.55, 1.7, .62), false));
}
/* ---------- wire ---------- */
const NW = 16; function wireMesh() { const m = new THREE.Mesh(new THREE.BufferGeometry(), K.wireMat()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.customDepthMaterial = dark(); scene.add(m); return m; }
const wires = [wireMesh(), wireMesh()];
function drawWire(mesh, res, s) {
  const su = res.su, at = su.teeth.map((t, i) => { const p = s.st[i].slot; return [t.c[0] + t.u[0] * p[0], t.c[2] + t.u[1] * p[0]]; }), w = su.path(null, at, .55), n = w.pts.length, H = [su.tubes.level, ...s.wireH, su.tubes.level], A = [0, ...s.st.map(q => q.wire), 0];
  const P = []; let seg = 0; for (let i = 0; i < n; i++) { while (seg < 4 && i > w.held[seg + 1]) seg++; const a = w.held[seg], b = w.held[seg + 1], u = (i - a) / (b - a), e = u * u * (3 - 2 * u); P.push({ x: w.pts[i].x, z: w.pts[i].z, y: H[seg] + (H[seg + 1] - H[seg]) * e, r: A[seg] + (A[seg + 1] - A[seg]) * e }); }
  const ext = (i, d, l) => ({ ...P[i], x: P[i].x + d.x * l, z: P[i].z + d.z * l }); const d0 = w.dirs[0], d1 = w.dirs[5]; P.unshift(ext(0, d0, -3.1)); P.push(ext(P.length - 1, d1, 3.1));
  const sec = res.sec, prof = []; if (sec.round) for (let k = 0; k < NW; k++) { const q = k / NW * 2 * Math.PI; prof.push([Math.cos(q) * sec.h / 2, Math.sin(q) * sec.h / 2, Math.cos(q), Math.sin(q)]); }
  else { const r = M.EDGE_R * M.IN; for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let j = 0; j < 4; j++) { const q = (a0 + j / 3) * Math.PI / 2; prof.push([sx * (sec.w / 2 - r) + Math.cos(q) * r, sy * (sec.h / 2 - r) + Math.sin(q) * r, Math.cos(q), Math.sin(q)]); } }
  const m = P.length, pos = new Float32Array(m * NW * 3 + 6), nor = new Float32Array(m * NW * 3 + 6);
  for (let i = 0; i < m; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(m - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z), ox = -(b.z - a.z) / l, oz = (b.x - a.x) / l, c = Math.cos(P[i].r), q = Math.sin(P[i].r); // out = to the lip; turning crown-to-lip carries "up" towards "out"
    for (let k = 0; k < NW; k++) { const [d, h, nd, nh] = prof[k], O = d * c + h * q, U = h * c - d * q, no = nd * c + nh * q, nu = nh * c - nd * q, j = 3 * (i * NW + k); pos[j] = P[i].x + ox * O; pos[j + 1] = P[i].y + U; pos[j + 2] = P[i].z + oz * O; nor[j] = ox * no; nor[j + 1] = nu; nor[j + 2] = oz * no; } }
  [0, m - 1].forEach((i, e) => { const j = 3 * (m * NW + e); pos[j] = P[i].x; pos[j + 1] = P[i].y; pos[j + 2] = P[i].z; nor[j + 1] = 1; });
  const g = mesh.geometry; if (!g.index || g.userData.m !== m) { const ix = []; for (let i = 0; i < m - 1; i++) for (let k = 0; k < NW; k++) { const a = i * NW + k, b = i * NW + (k + 1) % NW; ix.push(a, a + NW, b, b, a + NW, b + NW); } for (let k = 0; k < NW; k++) { ix.push(m * NW, k, (k + 1) % NW); ix.push(m * NW + 1, (m - 1) * NW + (k + 1) % NW, (m - 1) * NW + k); } g.setIndex(ix); g.userData.m = m; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); const [c, r] = K.WIRE[res.o.material]; mesh.material.color.set(c); mesh.material.roughness = r;
}

/* ---------- state and results ---------- */
const PH = .22, MAXD = 3;
const S = { material: 'SS', size: '016', slot: .022, force: 30, presc: 'MBT', dev: 0, t: 0, view: 'hero', roots: false, compare: false, light: false, ghost: true, other: { material: 'SS', size: '016' }, step: 0 };
const cache = new Map();
function result(w) {
  const o = { material: w.material, size: w.size, slot: S.slot, force_g: S.force, presc: S.presc, start: S.dev ? { 42: S.dev } : {}, maxPush: MAXD }, k = JSON.stringify(o); if (cache.has(k)) return cache.get(k);
  const su = setup(hd, o), r = M.run({ ...su, ...o }); r.su = su; r.o = o; r.p1 = r.log.filter(e => e.phase === 1); r.p2 = r.log.filter(e => e.phase === 2); if (cache.size > 60) cache.delete(cache.keys().next().value); cache.set(k, r); return r;
}
function sample(r, t) {
  const lv = t < PH, L = lv ? r.p1 : r.p2, d = lv ? t / PH : (t - PH) / (1 - PH) * MAXD; let i = 0; while (i < L.length - 2 && L[i + 1].D < d) i++; const a = L[i], b = L[i + 1] || a, u = b === a || b.D === a.D ? 0 : clamp((d - a.D) / (b.D - a.D), 0, 1), mix = (x, y) => x + (y - x) * u;
  return { D: lv ? 0 : d, lv: lv ? t / PH : 1, st: a.st.map((s, k) => { const q = b.st[k], o = {}; for (const f of ['x', 'y', 'a', 'wire', 'V', 'M']) o[f] = mix(s[f], q[f]); o.slot = [mix(s.slot[0], q.slot[0]), mix(s.slot[1], q.slot[1])]; return o; }), wireH: a.wireH.map((h, k) => mix(h, b.wireH[k])), molar: a.molar.map((m, k) => m.map((v, j) => mix(v, b.molar[k][j]))) };
}
const ax = new V3(), one = new V3(1, 1, 1), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion();
function pose(res, s, wi) {
  res.su.teeth.forEach((t, i) => { const q = s.st[i], g = T[t.fdi]; ax.set(t.u[1], 0, -t.u[0]).normalize(); q4.setFromAxisAngle(ax, q.a); g.h.position.set(t.c[0] + t.u[0] * q.x, t.c[1] + q.y, t.c[2] + t.u[1] * q.x); g.h.quaternion.copy(q4); K.ride.uTM.value[[31, 32, 41, 42].indexOf(t.fdi)].compose(g.h.position, q4, one).multiply(m4.makeTranslation(-t.c[0], -t.c[1], -t.c[2])); });
  wires.forEach((w, k) => { w.visible = k === wi; }); drawWire(wires[wi], res, s);
}
/* the starting place of the cut tooth, as glass */
const ghost = new THREE.Mesh(T[31].mesh.geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color(0x7cc7ff) } }, vertexShader: 'varying vec3 n,v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}', fragmentShader: 'uniform vec3 c;varying vec3 n,v;void main(){float f=1.-abs(dot(normalize(n),normalize(v)));gl_FragColor=vec4(c,.05+.75*pow(f,2.2));}' })); ghost.position.set(...pivots[31]); ghost.renderOrder = 4; scene.add(ghost);

/* ---------- views ---------- */
const orbit = new OrbitControls(cam, canvas); Object.assign(orbit, { enableDamping: true, dampingFactor: .09, minDistance: 12, maxDistance: 190, rotateSpeed: .7, zoomSpeed: .8, panSpeed: .7 }); orbit.addEventListener('change', () => { dirty = true; }); orbit.addEventListener('start', () => { fly = null; });
const c31 = new V3(...pivots[31]), br31 = new V3(...base.teeth[2].br.slot);
const VIEWS = {
  hero: { at: new V3(0, -13, -11), dir: new V3(.52, .42, 1), box: [66, 40], pad: [14, 20, 14, 10] }, front: { at: new V3(0, -8, 0), dir: new V3(0, .06, 1), box: [60, 19], pad: [10, 52, 10, 0] }, top: { at: new V3(0, -6, -13), dir: new V3(0, 1, .22), box: [66, 48], pad: [10, 14, 10, 10] },
  cut: { at: c31.clone().add(new V3(0, 1.4, 4)), dir: cutN.clone().add(new V3(0, .03, 0)), box: [20, 33], pad: [160, 34, 170, 4], pad2: [106, 34, 112, 4], cut: true }, slot: { at: br31.clone().add(new V3(0, 0, -.6)), dir: cutN.clone().add(new V3(0, .02, .03)), box: [9.5, 8.4], pad: [10, 6, 10, 6], cut: true },
};
let fly = null, dirty = true, W = 1, H = 1, padR = 0;
function goView(n, now) { S.view = n; const v = VIEWS[n], p = v.at.clone().addScaledVector(v.dir.clone().normalize(), away(n)); fly = { p0: cam.position.clone(), a0: orbit.target.clone(), p, a: v.at.clone(), t: now || calm ? 1 : 0 }; if (now || calm) { cam.position.copy(p); orbit.target.copy(v.at); fly = null; } mode(); dirty = true; }
function away(n) { const c = cells(n)[0], [bw, bh] = VIEWS[n].box; return c.h / Math.min(c.w / bw, c.h / bh) / (2 * Math.tan(cam.fov * D2R / 2)); }
function mode() {
  const v = VIEWS[S.view], c = !!v.cut, glass = S.roots && !c; face.visible = c; const g = gum.material; g.clippingPlanes = c ? [cutPlane] : null; if (g.transparent !== glass) { g.transparent = glass; g.needsUpdate = true; } g.opacity = glass ? .3 : 1; g.depthWrite = !glass; gum.castShadow = !glass; gum.renderOrder = glass ? 3 : 0;
  for (const f in T) { const hide = c && T[f].side > 0 && +f !== 31; T[f].h.visible = !hide; T[f].m.userData.u.uRootAO.value = +(c || S.roots); T[f].m.userData.u.uOpen.value = +c; T[f].m.userData.u.uFade.value = c && +f !== 31 ? .25 : 0; }
  for (const f in HW) HW[f].traverse(m => { if (m.material) { m.material.clippingPlanes = c && +f === 31 ? [hwPlane] : null; if (m.userData.ring) m.visible = S.view !== 'slot'; } }); wires.forEach(w => { w.material.clippingPlanes = c ? [hwPlane] : null; });
  ghost.visible = c && S.ghost && S.view !== 'slot';
}
const small = c => c.r - c.l < 540;
function cells(n = S.view) { const w = Math.max(200, W - padR), top = padT, bot = Math.max(top + 160, H - padB - (S.compare ? 72 : 0)), one = (l, r, vr) => { const v = VIEWS[n], [a, b, c, d] = (v.pad2 && r - l < 700 && v.pad2) || v.pad; return { l, r, bot, x: l + a, y: top + b, w: Math.max(90, r - l - a - c), h: Math.max(90, bot - top - b - d), vl: l, vw: vr - l, vh: H }; }; return S.compare ? [one(0, w / 2, w / 2), one(w / 2, w, W)] : [one(0, w, W)]; }
let padB = 0, padT = 0, soft = false;
function size() { W = innerWidth; H = innerHeight; const p = $('#panel'), open = !document.body.classList.contains('bare'); padR = open && W > 860 ? p.offsetWidth + 24 : 0; padB = H - $('#foot').getBoundingClientRect().top + 8; padT = $('header').getBoundingClientRect().bottom + 6; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75) * (soft ? .68 : 1)); renderer.setSize(W, H, false); backdrop(); dirty = true; }
function backdrop() { const c = document.createElement('canvas'); c.width = 8; c.height = 256; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256); (S.light ? ['#eef1f4', '#dfe4e9', '#c9d0d7'] : ['#232a33', '#161b22', '#0b0e12']).forEach((k, i) => g.addColorStop(i / 2, k)); x.fillStyle = g; x.fillRect(0, 0, 8, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background?.dispose?.(); scene.background = t; }

/* ---------- drawing over the picture ---------- */
const svg = $('#over'), pv = new V3(); const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const px = (v, c) => { pv.copy(v).project(cam); return [c.vl + (pv.x * .5 + .5) * c.vw, (.5 - pv.y * .5) * c.vh]; };
const ln = (a, b, k) => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" class="${k}"/>`;
const tag = (p, s, k = '', an = 'start') => `<text x="${p[0].toFixed(1)}" y="${p[1].toFixed(1)}" text-anchor="${an}" class="tg ${k}">${esc(s)}</text>`;
const mm = v => Math.abs(v).toFixed(1) + ' mm', name = o => ({ SS: 'steel', NiTi: 'NiTi', TMA: 'TMA' }[o.material]) + ' ' + size2(o.size), size2 = s => s.split('x').map(v => '.' + v).join(' × ');
const who = () => (S.dev && !VIEWS[S.view].cut ? 0 : 2);
export function read31(res, s, n = 2) { const t = res.su.teeth[n], q = s.st[n], r = reading(t, q), rel = q.wire - (q.a + t.slotAngle), held = Math.abs(q.M) > .02; let kind = 'Hardly moved yet'; if (Math.abs(r.turn) > 1.6 || Math.abs(r.edgeF) > .45) { const d = Math.abs(q.a - t.start) < 1e-4 ? 1e9 : (q.x - (t.x0 || 0)) / Math.sin(q.a - t.start), root = Math.hypot(...t.apex); kind = Math.abs(d) > 4 * t.root ? 'Bodily movement' : d < .75 * root ? 'Uncontrolled tipping' : 'Controlled tipping'; } return { ...r, rel, held, couple: q.M, kind, V: q.V }; }
function over(res, s, c, i) {
  let o = ''; const t = res.su.teeth[2], q = s.st[2], P = (a, b) => px(new V3(t.c[0] + t.u[0] * a, t.c[1] + b, t.c[2] + t.u[1] * a), c), rot = p => [q.x + p[0] * Math.cos(q.a) + p[1] * Math.sin(q.a), q.y + p[1] * Math.cos(q.a) - p[0] * Math.sin(q.a)], r = read31(res, s);
  if (S.view === 'cut') {
    const e = t.edge, a = t.apex, L = Math.hypot(e[0] - a[0], e[1] - a[1]), d = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], ext = p => [p[0] + d[0] * 4.6, p[1] + d[1] * 4.6], E1 = rot(e), T1 = rot(ext(e));
    if (Math.abs(r.turn) > .5) { o += ln(P(...a), P(...ext(e)), 'was'); o += ln(P(...rot(a)), P(...T1), 'axis'); const A = P(...ext(e)), B = P(...T1); o += `<path d="M${A[0].toFixed(1)} ${A[1].toFixed(1)}Q${((A[0] + B[0]) / 2).toFixed(1)} ${(Math.min(A[1], B[1]) - 4).toFixed(1)} ${B[0].toFixed(1)} ${B[1].toFixed(1)}" class="arc"/>` + tag([B[0] - 12, B[1] - 8], Math.round(r.turn) + '°', 'big', 'end'); }
    if (Math.abs(r.edgeUp) > .15) { const x0 = E1[0] + 5.2, A = P(e[0] - 6.5, e[1]), B = P(x0 + 1.4, e[1]), a1 = P(x0, e[1]), b1 = P(x0, E1[1]); o += ln(A, B, 'lvl') + ln(P(...E1), P(x0 + 1.4, E1[1]), 'lvl now') + ln(a1, b1, 'gap') + tag([B[0] - 10, (a1[1] + b1[1]) / 2 + 8], mm(r.edgeUp) + (small(c) || S.compare ? '' : r.edgeUp < 0 ? ' lower' : ' higher'), 'big hot', 'end'); }
    const C = P(q.x, q.y); o += `<circle cx="${C[0].toFixed(1)}" cy="${C[1].toFixed(1)}" r="6.5" class="cr"/><circle cx="${C[0].toFixed(1)}" cy="${C[1].toFixed(1)}" r="2" class="cr2"/>`; if ((!S.compare || !i) && c.r - C[0] > 262) o += ln([C[0] + 9, C[1]], [C[0] + 92, C[1]], 'lead') + tag([C[0] + 98, C[1] + 5], 'Centre of resistance');
    const ap = r.apexF; if (Math.abs(ap) > .25) { const A = P(...a), B = P(...rot(a)); o += ln(A, B, 'gap') + tag([Math.max(A[0], B[0]) + 14, B[1] + 6], (small(c) ? '' : 'Root tip ') + mm(ap) + (ap < 0 ? ' back' : ' forward')); }
    const lip = P(11.5, -3); if (lip[0] - c.l > 40) o += tag(lip, 'Lip side', 'dim', 'middle');
  }
  if (S.view === 'front') {
    const E = res.su.teeth.map((t2, k) => { const z = s.st[k], w = [z.x + t2.edge[0] * Math.cos(z.a) + t2.edge[1] * Math.sin(z.a), z.y + t2.edge[1] * Math.cos(z.a) - t2.edge[0] * Math.sin(z.a)]; return new V3(t2.c[0] + t2.u[0] * w[0], t2.c[1] + w[1], t2.c[2] + t2.u[1] * w[0]); }), hi = Math.max(...E.map(v => v.y)), lo = Math.min(...E.map(v => v.y));
    const l = px(new V3(E[0].x - 7, hi, E[0].z), c), rr = px(new V3(E[3].x + 7, hi, E[3].z), c); o += ln(l, rr, 'lvl'); const f = E.reduce((a, v) => (v.y < a.y ? v : a)), a = px(new V3(f.x, hi, f.z), c), b = px(f, c); if (hi - lo > .12) o += ln([a[0], a[1]], b, 'gap') + tag([Math.max(a[0], c.l + 120), a[1] - 14], 'Edge ' + mm(hi - lo) + ' lower', 'big hot', 'middle');
    const Sl = res.su.teeth.map((t2, k) => new V3(t2.c[0] + t2.u[0] * s.st[k].slot[0], t2.c[1] + s.st[k].slot[1], t2.c[2] + t2.u[1] * s.st[k].slot[0])), d = Math.max(...Sl.map(v => v.y)) - Math.min(...Sl.map(v => v.y)); const p = px(Sl[3], c); o += tag([p[0] + 44, p[1] - 16], d < .3 ? 'Brackets level' : 'Brackets ' + mm(d) + ' apart');
  }
  if (S.compare) { const y = c.bot + 6, cw = c.r - c.l; o += `<rect x="${c.l + 16}" y="${y}" width="${cw - 32}" height="58" rx="16" class="plate"/>` + tag([c.l + 34, y + 25], name(res.o), 'head') + tag([c.l + 34, y + 47], r.kind, 'dim') + tag([c.r - 34, y + 38], (r.turn > .4 ? Math.round(r.turn) + '°' + (cw > 330 ? ' tipped' : '') : '0°'), 'big', 'end'); if (i) o += ln([c.l, padT + 8], [c.l, c.bot - 2], 'split'); }
  return o;
}
/* the slot, much enlarged */
function slotCard(res, s) {
  const n = who(), r = read31(res, s, n), t = res.su.teeth[n], q = s.st[n], k = 78, sl = res.o.slot * M.IN / 2, sec = res.sec, slotA = (q.a + t.slotAngle) * R2D, wA = q.wire * R2D; // lip on the left: x = -out
  const pr = [[-1.18, -1.15], [-1.18, 1.15], [-.82, 1.02], [-.66, .80], [-.40, .90], [-.22, 1.44], [.10, 1.46], [.44, 1.02], [.50, sl], [-.356, sl], [-.356, -sl], [.50, -sl], [.44, -1.02], [.10, -1.46], [-.22, -1.44], [-.40, -.90], [-.66, -.80], [-.82, -1.02]].map(p => `${(-p[0] * k).toFixed(1)},${(-p[1] * k).toFixed(1)}`).join(' ');
  const wire = sec.round ? `<circle r="${sec.h / 2 * k}" class="w"/><line x1="${-sec.h / 2 * k}" x2="${sec.h / 2 * k}" y1="0" y2="0" class="wl"/>` : `<rect x="${-sec.w / 2 * k}" y="${-sec.h / 2 * k}" width="${sec.w * k}" height="${sec.h * k}" rx="${M.EDGE_R * M.IN * k}" class="w"/>`;
  const p = res.play * R2D, used = Math.min(1, Math.abs(r.rel) / (res.play || 1e-9)), fit = p < .2;
  $('#slot').innerHTML = `<svg viewBox="-128 -122 256 244"><g transform="rotate(${(-slotA).toFixed(2)})"><polygon points="${pr}" class="b"/></g><g transform="rotate(${(-wA).toFixed(2)})">${wire}</g></svg><div><b class="${r.held ? 'hold' : ''}">${sec.round ? 'Turns freely' : r.held ? 'Slot walls hold it' : 'Still turning freely'}</b><span>${sec.round ? 'A round wire never grips the slot in twist.' : `Free turn ${p.toFixed(0)}° each way${r.held ? ', used up. Twisting couple ' + Math.abs(r.couple).toFixed(1) + ' N·mm a tooth.' : fit ? '.' : `, ${Math.round(used * 100)}% used.`}`}</span></div>`;
}
function numbers(res, s) {
  const r = read31(res, s, who()), row = (a, b, c = '') => `<div class="${c}"><span>${a}</span><b>${b}</b></div>`, sg = v => (Math.abs(v) < .05 ? '0 mm' : mm(v));
  $('#who').textContent = who() ? 'Lower left central' : 'Lower right lateral'; $('#nums').innerHTML = row(r.turn < -.5 ? 'Tipped towards the tongue' : 'Tipped towards the lip', (Math.abs(r.turn) < .5 ? '0' : Math.abs(r.turn).toFixed(0)) + '°', 'lead') + row('Biting edge forward', sg(r.edgeF)) + row(r.edgeUp > .05 ? 'Biting edge higher' : 'Biting edge lower', sg(r.edgeUp)) + row('Centre of resistance' + (Math.abs(r.cresUp) < .05 ? ', height' : r.cresUp > 0 ? ' higher' : ' lower'), Math.abs(r.cresUp) < .05 ? 'same' : mm(r.cresUp)) + row(r.apexF > .05 ? 'Root tip forward' : 'Root tip back', sg(r.apexF)) + `<p>${r.kind}</p>`;
}

/* ---------- controls ---------- */
const seg = (id, list, get, set) => { const e = $(id); e.innerHTML = list.map(([v, l]) => `<button data-v="${v}">${l}</button>`).join(''); e.onclick = x => { const b = x.target.closest('button'); if (b && !b.disabled) { set(b.dataset.v); changed(); } }; e._sync = () => e.querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', String(get()) === b.dataset.v); if (id.startsWith('#size') || id === '#osize') b.disabled = +('0.' + b.dataset.v.split('x')[0]) > S.slot; }); return e; };
const SZ = M.SIZES.map(s => [s, size2(s)]), MT = [['NiTi', 'NiTi'], ['TMA', 'TMA'], ['SS', 'Steel']];
const segs = [seg('#mat', MT, () => S.material, v => { S.material = v; }), seg('#size', SZ, () => S.size, v => { S.size = v; }), seg('#slotw', [['0.018', '.018'], ['0.022', '.022']], () => S.slot, v => { S.slot = +v; for (const w of [S, S.other]) if (+('0.' + w.size.split('x')[0]) > S.slot) w.size = '016x022'; }), seg('#presc', [['MBT', 'MBT −6°'], ['Roth', 'Roth −1°']], () => S.presc, v => { S.presc = v; }),
  seg('#omat', MT, () => S.other.material, v => { S.other.material = v; }), seg('#osize', SZ, () => S.other.size, v => { S.other.size = v; }), seg('#views', [['hero', 'Jaw'], ['front', 'Front'], ['top', 'Top'], ['cut', 'Cut'], ['slot', 'Slot']], () => S.view, v => goView(v))];
const range = (id, k, txt) => { const e = $(id), o = $(id + 'o'); e.oninput = () => { S[k] = +e.value; if (k === 't') stop(); changed(); }; return () => { e.value = S[k]; o.textContent = txt(S[k]); e.style.setProperty('--f', (e.value - e.min) / (e.max - e.min) * 100 + '%'); }; };
const ranges = [range('#force', 'force', v => v + ' g'), range('#dev', 'dev', v => (v ? Math.abs(v) + '° more ' + (v < 0 ? 'upright' : 'tipped') : 'Same as the rest')), range('#time', 't', v => (v < .005 ? 'Tied in' : v < PH - .005 ? 'Levelling' : v < PH + .005 ? 'Levelled' : 'Crowns pushed ' + ((v - PH) / (1 - PH) * MAXD).toFixed(1) + ' mm'))];
const tog = (id, k, f) => { const e = $(id); e.onclick = () => { S[k] = !S[k]; f && f(); changed(); }; return () => e.setAttribute('aria-pressed', S[k]); };
const togs = [tog('#roots', 'roots', () => { if (S.roots && VIEWS[S.view].cut) goView('hero'); mode(); }), tog('#compare', 'compare', () => { goView(S.view, true); }), tog('#light', 'light', () => { document.documentElement.dataset.light = S.light; backdrop(); })];
let anim = null; function stop() { anim = null; $('#play').textContent = 'Play'; }
function play(to = 1, from = null, ms = 3600) { if (from != null) S.t = from; if (S.t >= to - .001) S.t = 0; if (calm) { S.t = to; changed(); return; } anim = { a: S.t, b: to, t0: performance.now(), ms: ms * Math.max(.25, to - S.t) }; $('#play').textContent = 'Pause'; }
$('#play').onclick = () => (anim ? stop() : play());
let ready = false;
function changed() { document.body.classList.toggle('two', S.compare); segs.forEach(e => e._sync()); ranges.forEach(f => f()); togs.forEach(f => f()); dirty = true; }
/* steps */
function step(i, now) { S.step = clamp(i, 0, STEPS.length - 1); const p = STEPS[S.step]; stop(); Object.assign(S, { roots: false, compare: false, dev: 0, slot: .022, force: 30, presc: 'MBT' }, p.set || {}); if (p.other) S.other = { ...p.other }; goView(p.view, now); S.t = p.t ?? 0; if (p.play && !now) play(p.play, p.t ?? 0); else if (p.play) S.t = p.play; $('#st').textContent = p.title; $('#prev').disabled = !S.step; $('#next').disabled = S.step === STEPS.length - 1; $('#dots').innerHTML = STEPS.map((_, k) => `<button aria-label="Step ${k + 1}" aria-current="${k === S.step}"></button>`).join(''); changed(); }
$('#dots').onclick = e => { const k = [...$('#dots').children].indexOf(e.target); if (k >= 0) step(k); }; $('#prev').onclick = () => step(S.step - 1); $('#next').onclick = () => step(S.step + 1);
const bare = () => { document.body.classList.toggle('bare'); $('#hide').textContent = document.body.classList.contains('bare') ? 'Show controls' : 'Hide controls'; size(); goView(S.view, true); }; $('#hide').onclick = bare;
const full = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); $('#full').onclick = full;
$('#vals').onclick = () => $('#values').showModal(); $('#values').onclick = e => { if (e.target === $('#values') || e.target.closest('.x')) $('#values').close(); }; $('#vbody').innerHTML = VALUES;
addEventListener('keydown', e => { if ($('#values').open || e.ctrlKey || e.metaKey || e.altKey) return; const rg = e.target.type === 'range'; const k = e.key.toLowerCase(); if ((k === 'arrowright' && !rg) || k === 'pagedown') step(S.step + 1); else if ((k === 'arrowleft' && !rg) || k === 'pageup') step(S.step - 1); else if (k === ' ' && e.target.tagName !== 'BUTTON') $('#play').click(); else if (k === 'h') bare(); else if (k === 'f') full(); else if (k === 'c') $('#compare').click(); else if (k === 'r') $('#roots').click(); else return; e.preventDefault(); });

/* ---------- picture ---------- */
let last = '', run = 0, pace = 0, prev = 0, rest = 0;            // if the laptop falls behind while things move, draw a little softer until they stop
function pacing(now, drew) { if (drew) { const d = now - prev; run = d < 160 ? run + 1 : 0; pace = run > 1 ? pace * .8 + d * .2 : 16; prev = now; rest = now; if (!soft && run > 6 && pace > 34) { soft = true; size(); } } else if (soft && now - rest > 180) { soft = false; run = 0; size(); } }
function draw() {
  const A = result(S), list = S.compare ? [result(S.other), A] : [A]; hardware(A.o, A.su); mode(); let o = ''; const cs = cells(); renderer.setScissorTest(true); renderer.setViewport(0, 0, W, H); renderer.setScissor(0, 0, W, H); renderer.autoClear = true;
  { const bg = scene.background; const vis = scene.children.map(c => c.visible); scene.children.forEach(c => { c.visible = false; }); renderer.shadowMap.autoUpdate = false; renderer.render(scene, cam); scene.children.forEach((c, i) => { c.visible = vis[i]; }); renderer.shadowMap.autoUpdate = true; scene.background = null; renderer.autoClear = false;
    list.forEach((r, i) => { const c = cs[i], s = sample(r, S.t); pose(r, s, i); cam.aspect = c.w / c.h; cam.setViewOffset(c.w, c.h, c.vl - c.x, -c.y, c.vw, c.vh); renderer.setViewport(c.vl, 0, c.vw, c.vh); renderer.setScissor(c.vl, 0, c.vw, c.vh); renderer.clearDepth(); const t = r.su.teeth[2], q = s.st[2].slot, f = S.view === 'slot' ? new V3(t.c[0] + t.u[0] * q[0], t.c[1] + q[1], t.c[2] + t.u[1] * q[0]).sub(br31) : new V3(); cam.position.add(f); cam.updateMatrixWorld(); lamp.position.copy(cam.position); lamp.target.position.copy(orbit.target).add(f); renderer.render(scene, cam); o += over(r, s, c, i); cam.position.sub(f); cam.updateMatrixWorld(); }); scene.background = bg; }
  svg.innerHTML = o; const s = sample(A, S.t); slotCard(A, s); numbers(A, s); const p = STEPS[S.step], txt = p.say(S.compare ? list : [A], x => read31(x, sample(x, S.t)), x => read31(x, sample(x, 1)), S, x => sample(x, S.t)); if (txt !== last) { last = txt; $('#sc').textContent = txt; }
}
function tick(now) {
  if (anim) { const u = clamp((now - anim.t0) / anim.ms, 0, 1), e = u < .5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2; S.t = anim.a + (anim.b - anim.a) * e; if (u >= 1) stop(); changed(); }
  if (fly) { fly.t = Math.min(1, fly.t + 1 / 52); const e = 1 - (1 - fly.t) ** 3, a = fly.p0.clone().sub(fly.a0), b = fly.p.clone().sub(fly.a), l = a.length() + (b.length() - a.length()) * e, d = a.normalize().lerp(b.normalize(), e).normalize(); orbit.target.lerpVectors(fly.a0, fly.a, e); cam.position.copy(orbit.target).addScaledVector(d, l); if (fly.t >= 1) fly = null; dirty = true; }
  orbit.update(); const d = dirty; if (d) { dirty = false; draw(); } pacing(now, d); requestAnimationFrame(tick);
}
addEventListener('resize', () => { size(); goView(S.view, true); }); size(); step(0, true); size(); goView(S.view, true); requestAnimationFrame(t => { draw(); document.body.classList.add('on'); tick(t); });
window.PILOT = { S, step, goView, changed, result, sample, read31, draw, cam, orbit, renderer, STEPS, M, play, stop, T, soft: () => soft };
