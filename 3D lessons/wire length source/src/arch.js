/* Lower 2x4 seen as a whole: wire, sleeve, open coil, chain or utility arch, and the six teeth that carry them.
   Worked out for the patient's left half; the right half mirrors it. x = to the cheek, y = up, z = forward. */
import { Model, strain, qe, qc, qm, ql, qr, qmat, wall, stop, dot, cross, sub, add, mul, len, unit } from './rod.js';
import { MAT, NU, section, play, tipPlay, dims, IN, G, D2R, R2D } from './mech.js';
import { setup, cres, toJaw, PRESC } from './geom.js';
/* root surface, mm2 (textbook averages): a bigger root moves less for the same force */
export const AREA = { 31: 154, 32: 168, 36: 431 };
export const NAMES = { 31: 'central incisor', 32: 'lateral incisor', 36: 'first molar' };
/* tip-back cases only: a lower molar has a front and a back root and a bite above it, so it resists tipping back more than a single root would.
   Raised to come closer to a clinical trial (Janakiraman 2016, upper molars: 6.7 degrees) */
export const ROOTS = 4;
export const SOFT = { strain: .01, left: .12 };                              // nickel titanium: past 1% surface strain only this share of the stiffness is left
const FLARE = 1.6;                                                          // the low part of a utility arch is stepped out, clear of the gum
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const HW = 1.3, HT = 2.3;                                                     // half width of bracket and tube
export function strainLimit(m) { return { NiTi: .08, TMA: .016, SS: .009 }[m]; }   // past this the wire keeps a bend
/* starting positions, before the wire goes in: mm forward / to the side at the crown, degrees of lean and turn */
export const STARTS = {
  level: { name: 'Level arch', teeth: {} },
  upright: { name: 'Upright incisors', teeth: { 31: { lean: -10 }, 32: { lean: -10 } } },
  crowded: { name: 'Laterals tucked in', teeth: { 32: { out: -1.8, turn: 14 } } },
  spaced: { name: 'Spaced and proclined', teeth: { 31: { lean: 14, side: .1 }, 32: { lean: 14 } } },
  molar: { name: 'Molars turned in', teeth: { 36: { turn: -10 } } },
  deep: { name: 'Incisors too high', teeth: { 31: { up: 1.5 }, 32: { up: 1.5 } } },
  lateral1: { name: 'Left lateral tucked in', teeth: { 32: { out: -1.8, turn: 14 } }, right: {} },
  molar1: { name: 'Left molar turned in', teeth: { 36: { turn: -10 } }, right: {} },
};
export function build(jaw, o) {
  const su = setup(jaw, { presc: o.presc || 'MBT', height: o.height }), by = f => jaw.teeth.find(t => t.fdi === f), T = {};
  const it = f => su.teeth.find(t => t.fdi === f);
  for (const f of [31, 32, 36]) { const t = by(f), c = cres(t), tb = su.tb.find(b => b.fdi === f), b = tb ? tb.b : it(f).br, u = unit([t.u[0], 0, t.u[2]]), s = sub(b.slot, c); T[f] = { fdi: f, t, c, s, u, m: unit([t.mes[0], 0, t.mes[2]]), root: t.lr, br: b, area: AREA[f] }; }
  return { su, T, level: su.tubes.level };
}
/* place a tooth at its starting position: crown moves, long axis leans about the root */
function begin(t, s = {}) {
  let q = [1, 0, 0, 0], d = [0, 0, 0]; const side = cross([0, 1, 0], t.u);    // turning about `side` by + moves the crown to the lip
  if (s.lean) q = qm(qe(...mul(side, s.lean * D2R)), q);
  if (s.turn) { const mes = Math.sign(cross(t.u, t.m)[1]) || 1; q = qm(qe(0, -mes * s.turn * D2R, 0), q); }      // + = the mesial corner turns out
  if (s.out) { const k = s.out * .55 / t.s[1]; q = qm(qe(...mul(side, k)), q); d = add(d, mul(t.u, s.out * .45)); }
  if (s.up) d = add(d, [0, s.up, 0]); if (s.side) d = add(d, mul(t.m, -s.side)); if (s.lean) d = add(d, mul(t.u, -s.lean * D2R * t.s[1] * .25));
  return { r: add(t.c, d), q };
}
/* the right half is worked out in the left half's terms: everything is mirrored going in and coming out */
const mp = p => [-p[0], p[1], p[2]], mq = q => [q[0], q[1], -q[2], -q[3]], mv = v => [v[0], -v[1], -v[2]];
const TEETH = [31, 32, 36];
export function run(jaw, o) {
  const { T, su, level } = build(jaw, o), mat = MAT[o.material], sec = section(o.size), E = o.E || mat.E, slot = (o.slot || .022) * IN, w = sec.w;
  const Iin = sec.round ? sec.Iv : sec.h * w ** 3 / 12, C = [3000, 3000, 3000, E / (2 * (1 + NU)) * sec.J, E * Iin, E * sec.Iv];   // turn about `up` = bend in the plane of the arch
  const st = STARTS[o.start || 'level'] || STARTS.level, two = !!(o.one || o.full || st.right), SIDES = two ? [1, -1] : [1], BB = { 1: {}, [-1]: {} }, B = BB[1]; for (const f of TEETH) { B[f] = begin(T[f], st.teeth[f]); BB[-1][f] = begin(T[f], (st.right || st.teeth)[f]); }
  const drives = sd => !o.one || sd === 1;                                    // one-sided: only the left half carries the sleeve, coil or chain
  /* the wire at rest: the shape that would lie in the slots of the level arch without pushing anything */
  const P0 = [31, 32].map(f => (o.drive === 'chain' ? add(B[f].r, qr(B[f].q, T[f].s)) : T[f].br.slot)), yF = o.drive === 'chain' ? (P0[0][1] + P0[1][1]) / 2 : level, tube = T[36].br.slot, lat = P0[1], cen = P0[0];
  const keys = [[0, cen[2] + .32], [cen[0], cen[2]], [lat[0], lat[2]], ...[3, 4, 5].map(n => { const t = jaw.teeth.find(t => t.fdi === 70 + n), k = t.bulge + 1.15; return [t.cej[0] + t.u[0] * k, t.cej[2] + t.u[2] * k]; }), [tube[0], tube[2]]];
  const line = smooth(keys), at = line.at;
  const mo = new Model(); if (o.material === 'NiTi' && !o.linear) mo.sup = [w / 2, sec.h / 2, SOFT.strain, SOFT.left]; const nodes = [], NS = o.pieces || 14, util = o.shape === 'utility', leg = util ? (o.leg || 4) : 0;
  const hook = o.drive === 'chain', S1 = line.key[2], S2 = line.key[6], L0 = S2 - S1;
  // stations along the wire: midline .. central .. lateral .. molar
  const stat = [0, line.key[1] / 2, line.key[1], (line.key[1] + S1) / 2, S1], add2 = [];
  const path = stat.map(s => ({ s, y: yF })); let iL = 4;
  if (!util) for (let i = 1; i <= NS; i++) path.push({ s: S1 + L0 * i / NS, y: yF + (level - yF) * i / NS });
  else { // step down behind the lateral bracket, run low past the milk teeth, step up in front of the tube
    const a = S1 + 2.6, b = S2 - 3.6, legN = 3, n = NS - 4; path.push({ s: a, y: level }); for (let i = 1; i <= legN; i++) path.push({ s: a, y: level - leg * i / legN }); for (let i = 1; i <= n; i++) path.push({ s: a + (b - a) * i / n, y: level - leg }); for (let i = 1; i <= legN; i++) path.push({ s: b, y: level - leg + leg * i / legN }); path.push({ s: S2, y: level }); }
  const pts = path.map(p => { const q = at(p.s), k = util && p.y < level - .1 ? FLARE * (level - p.y) / leg : 0; if (!k) return [q[0], p.y, q[1]]; const h = at(p.s + .01), g = at(p.s - .01), l = Math.hypot(h[0] - g[0], h[1] - g[1]); return [q[0] - (h[1] - g[1]) / l * k, p.y, q[1] + (h[0] - g[0]) / l * k]; }), iM = pts.length - 1;
  // frames: along the wire, out to the cheek, and the third; the wire is formed, so the rest bends are read off the rest shape
  const frame = (i) => { const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(iM, i + 1)]; let t = unit(sub(b, a)); if (i === 0) t = [1, 0, 0]; const h = at(path[i].s + .01), g = at(path[i].s - .01), tan = unit([h[0] - g[0], 0, h[1] - g[1]]); if (!util && i) t = tan; let out = i === 0 ? [0, 0, 1] : [-tan[2], 0, tan[0]]; if (util) { const flat = Math.hypot(t[0], t[2]); if (flat < .3) t = [0, Math.sign(t[1]) || -1, 0]; else if (flat > .95 || i <= iL || i === iM) t = tan; } out = unit(sub(out, mul(t, dot(out, t)))); const up = cross(out, t); return qmat(t, up, out); };
  const q0 = pts.map((_, i) => frame(i)); const WN = { 1: nodes, [-1]: [] }, TN = { 1: {}, [-1]: {} }, teeth = TN[1]; if (two) for (let i = iM; i > 0; i--) WN[-1][i] = mo.node(mp(pts[i]), mq(q0[i])); pts.forEach((p, i) => nodes.push(mo.node(p, q0[i]))); WN[-1][0] = nodes[0];
  const fits = {}; for (const sd of SIDES) for (const f of TEETH) { const b = BB[sd][f]; TN[sd][f] = sd > 0 ? mo.node(b.r, b.q) : mo.node(mp(b.r), mq(b.q)); }
  const term = (sd, ids, f) => { mo.term(ids, sd > 0 ? f : (R, Q) => f(R.map(mp), Q.map(mq))); return mo.pt.at(-1); };
  /* what pushes or pulls along the wire between lateral and molar */
  const a = o.drive === 'sleeve' ? o.extra : 0, Lpath = []; let tot = 0; for (let i = iL; i < iM; i++) { const l = len(sub(pts[i + 1], pts[i])); Lpath.push(l); tot += l; }
  const KS = 60, kc = o.drive === 'coil' ? coil(L0 - HW - HT, o.extra) : null, T0 = hook ? o.force * G : 0;
  // sleeve: cannot be squeezed shorter than its own length, but does not pull. coil: a plain spring. chain: a steady pull that fades as it shortens
  const axialSpan = o.drive === 'sleeve' ? e => { const w0 = stop(a / tot - e, KS * tot, 2e-5); return [w0[0], -w0[1], w0[2]]; }
    : o.drive === 'coil' ? e => { const F = kc.F - kc.k * e * tot; return F > 0 ? [-kc.F * e + kc.k * tot * e * e / 2, -F, kc.k * tot] : [-kc.F * kc.F / (2 * kc.k * tot), 0, .5]; }
    : e => [e * e / 2, e, 1];
  const slide = e => [e * e / 2, e, 1], axialFront = e => [.5 * e * e, e, 1];
  /* tip-back bend just in front of the tube: at rest the front of the wire then lies low in the vestibule */
  const bend = i => i === iM ? qm(q0[i], qe(0, 0, -(o.tip || 0) * D2R)) : q0[i];
  for (const sd of SIDES) for (let i = 0; i < iM; i++) { const l = len(sub(pts[i + 1], pts[i])), onUtil = util && i >= iL, act = drives(sd);
    const law = i < iL ? axialFront : !act || o.tip && i === iM - 1 ? slide : onUtil && o.drive === 'sleeve' ? e => { const v = e - a / tot, K = 1500; return [K * v * v / 2, K * v, K]; } : axialSpan;
    // the wire runs from the right molar round to the left molar
    const [p, q, r, z] = sd > 0 ? [pts[i], q0[i], pts[i + 1], q0[i + 1]] : [mp(pts[i + 1]), mq(q0[i + 1]), mp(pts[i]), mq(q0[i])], [qa, qb] = sd > 0 ? [q0[i], bend(i + 1)] : [mq(bend(i + 1)), mq(q0[i])];
    const k = ql(qm(qc(qa), qb)).map(v => v / l), s0 = Array.from(strain(p, q, r, z, l, new Float64Array(6)).slice(0, 3)); mo.wire(...(sd > 0 ? [nodes[i], nodes[i + 1]] : [WN[-1][i + 1], WN[-1][i]]), l, C, k, law, s0); }
  /* slots: the wire sits in the slot of the real tooth; turning is free until the play is used up */
  const pT = play((o.slot || .022), o.size), holds = [], KW = 300, KT = 3000;
  const tieOf = { 1: {}, [-1]: {} }; const tie = (sd, n, f) => { const t = T[f], id = TN[sd][f], wn = WN[sd][n], molar = f === 36, half = molar ? HT : HW, tip = tipPlay(o.slot || .022, o.size, 2 * half), yaw = molar ? Math.max(0, .028 * IN - w) / (2 * half) : .004;
    // bracket axes in the tooth: along, up, out, turned by the prescription so that the level slot is flat for a tooth in its place
    const b = t.br, alongW = [Math.sign(1) * -t.m[0], 0, -t.m[2]], tq = molar ? null : PRESC[o.presc || 'MBT'].lower * D2R; let out, up, al;
    if (molar) { const h = at(path[iM].s + .01), g = at(path[iM].s - .01); al = unit([h[0] - g[0], 0, h[1] - g[1]]); out = unit([-al[2], 0, al[0]]); up = [0, 1, 0]; }   // tube bonded in line with the passive wire
    else { al = unit(sub(alongW, mul(b.out, dot(alongW, b.out)))); const h = at(path[n].s + .01), g = at(path[n].s - .01), tan = unit([h[0] - g[0], 0, h[1] - g[1]]); al = tan; const lean = b.lean - tq; const o0 = unit([-tan[2], 0, tan[0]]); out = unit(add(mul(o0, Math.cos(lean)), mul([0, 1, 0], -Math.sin(lean)))); }
    up = cross(out, al); const qb = qmat(al, up, out); fits[f] = qb; const u0 = 0, s = t.s; holds.push({ n, f, half });
    const parts = (R, Q) => { const p = add(R[1], qr(Q[1], s)), qq = qm(Q[1], qb), d = qr(qc(qq), sub(R[0], p)), v = ql(qm(qc(qq), Q[0])); return { d, v, p }; };
    const pv = Math.max(0, slot - sec.h) / 2;
    tieOf[sd][f] = term(sd, [wn, id], (R, Q) => { const { d, v } = parts(R, Q); return wall(d[0], 0, KW, .002)[0] + wall(d[1], pv, KW, .002)[0] + wall(d[2], 0, KW, .002)[0] + (pT === Infinity ? 0 : wall(v[0], pT, KT, .004)[0]) + wall(v[1], yaw, KT, .002)[0] + wall(v[2], tip, KT, .004)[0]; });
    mo['p' + sd + f] = () => { const R = [mo.r[wn], mo.r[id]], Q = [mo.q[wn], mo.q[id]]; return sd > 0 ? parts(R, Q) : parts(R.map(mp), Q.map(mq)); }; };
  for (const sd of SIDES) { tie(sd, 2, 31); tie(sd, iL, 32); tie(sd, iM, 36); }
  // the sleeve and coil also press on the bracket and tube faces: same line as the wire there, so the tie carries it
  if (two) mo.pt.push({ nodes: [nodes[0]], f: (R, Q) => { const v = ql(qm(qc(q0[0]), Q[0])); return 1e-2 * v[0] ** 2 + 1e-3 * (R[0][1] - yF) ** 2 + 1e-3 * R[0][0] ** 2; } });
  else mo.pt.push({ nodes: [nodes[0]], f: (R, Q) => { const v = ql(qm(qc(q0[0]), Q[0])); return 300 * R[0][0] ** 2 / 2 + 3000 * (v[1] ** 2 + v[2] ** 2) / 2 + 1e-2 * v[0] ** 2 + 1e-3 * (R[0][1] - yF) ** 2; } });   // mirror line
  for (const sd of SIDES) term(sd, [WN[sd][iM]], (R, Q) => { const v = ql(qm(qc(q0[iM]), Q[0])); return 1e-2 * v[0] ** 2; });
  /* neighbours may not pass through each other */
  const face = (f, sgn) => { const t = T[f], h = t.t.md / 2, p = add(toJaw(t.t, 0, t.t.hc * .72, 0), mul(t.m, sgn * h)); return sub(p, t.c); };
  const m31 = face(31, 1), d31 = face(31, -1), m32 = face(32, 1), n12 = unit(add(T[31].m, T[32].m));
  const gap0 = dot(sub(add(T[31].c, d31), add(T[32].c, m32)), n12), slack = Math.min(gap0, 0), sl2 = Math.min(0, T[31].c[0] + m31[0]);
  for (const sd of SIDES) term(sd, [TN[sd][31], TN[sd][32]], (R, Q) => { const g = dot(sub(add(R[0], qr(Q[0], d31)), add(R[1], qr(Q[1], m32))), n12) - slack; return stop(-g, 60, .004)[0]; });
  if (two) mo.term([TN[1][31], TN[-1][31]], (R, Q) => { const g = R[0][0] + qr(Q[0], m31)[0] - sl2 - R[1][0] + qr(mq(Q[1]), m31)[0] - sl2; return stop(-g, 30, .008)[0]; });
  else mo.term([teeth[31]], (R, Q) => { const g = R[0][0] + qr(Q[0], m31)[0] - sl2; return stop(-g, 60, .004)[0]; });
  /* the wire rests against the cheek side of the milk teeth and cannot pass through them */
  const gfs = [], guardF = sd => { const F = [0, 0, 0]; for (const [s2, i, f] of gfs) if (s2 === sd) for (let k = 0; k < 3; k++) { const g = d => { const r = sd > 0 ? mo.r[i].slice() : mp(mo.r[i]); r[k] += d; return f([r]); }; F[k] += (g(1e-5) - g(-1e-5)) / 2e-5; } return F; };
  const guard = [73, 74, 75].map(n => { const t = jaw.teeth.find(k => k.fdi === n); return { p: add(t.cej, mul([t.u[0], 0, t.u[2]], t.bulge + w / 2)), u: [t.u[0], 0, t.u[2]], m: [t.mes[0], 0, t.mes[2]], h: t.md / 2 }; });
  for (let i = iL + 1; i < iM; i++) { if (util && pts[i][1] < level - 1) continue; for (const g of guard) { if (Math.abs(dot(sub(pts[i], g.p), g.m)) > g.h * 1.6) continue; const f = R => { const d = sub(R[0], g.p), x = dot(d, g.m); return stop(-dot(d, g.u) - x * x / (2 * g.h), 40, .01)[0]; }; for (const sd of SIDES) { term(sd, [WN[sd][i]], f); gfs.push([sd, WN[sd][i], f]); } } }
  /* milk teeth hold the room: the lateral cannot run into the milk canine, nor the molar into the last milk molar */
  const bk = (f, n, s1) => { const t = T[f], q = jaw.teeth.find(k => k.fdi === n), p = sub(face(f, s1), [0, 0, 0]), d = unit(s1 > 0 ? t.m : mul(t.m, -1)), c0 = add(t.c, p), room = Math.max(0, dot(sub(add(toJaw(q, 0, q.hc * .6, 0), mul([q.mes[0], 0, q.mes[2]], -s1 * q.md / 2)), c0), d)); for (const sd of SIDES) term(sd, [TN[sd][f]], (R, Q) => stop(dot(sub(add(R[0], qr(Q[0], p)), c0), d) - room, 30, .004)[0]); return room; };
  const room = { 32: bk(32, 73, -1), 36: bk(36, 75, 1) };
  /* the chain: hooked on every bracket, lying against the milk teeth in between; its pull fades as it shortens */
  let chainF = () => 0; if (hook) { const g = [73, 74, 75].map(n => { const t = jaw.teeth.find(k => k.fdi === n), k = t.bulge + .6; return [t.cej[0] + t.u[0] * k, level, t.cej[2] + t.u[2] * k]; });
    const at2 = f => (r, q) => add(r, qr(q, T[f].s)), A = at2(31), B2 = at2(32), D = at2(36), c0 = len(sub(g[0], g[1])) + len(sub(g[1], g[2])), back = (b, c) => len(sub(b, g[0])) + len(sub(c, g[2])) + c0;
    const ids = two ? [TN[1][31], TN[1][32], TN[1][36], TN[-1][31], TN[-1][32], TN[-1][36]] : [teeth[31], teeth[32], teeth[36]];
    // hooked on every bracket: each stretch pulls by itself, gone after 30% shortening. One-sided: from the left molar across to the right lateral
    const Lc = (R, Q) => { const a = A(R[0], Q[0]), b = B2(R[1], Q[1]), c = D(R[2], Q[2]); if (!two) return [Math.abs(a[0]), len(sub(a, b)), back(b, c)]; const a2 = A(mp(R[3]), mq(Q[3])), b2 = B2(mp(R[4]), mq(Q[4])), c2 = D(mp(R[5]), mq(Q[5])), v = [len(sub(a, mp(a2))), len(sub(a, b)), back(b, c), len(sub(a2, b2))]; if (!o.one) v.push(back(b2, c2)); return v; };
    const L00 = Lc(ids.map(i => mo.r[i]), ids.map(i => mo.q[i])), kk = L00.map(l => T0 / (.3 * l));
    const ph = L => L.reduce((s, l, i) => { const x = l - L00[i], F = T0 + kk[i] * x; return s + (F > 0 ? T0 * x + kk[i] * x * x / 2 : -T0 * T0 / (2 * kk[i])); }, 0); mo.term(ids, (R, Q) => ph(Lc(R, Q))); const tm = mo.pt.at(-1); chainF = () => Math.max(0, T0 + kk[2] * (Lc(tm.nodes.map(i => mo.r[i]), tm.nodes.map(i => mo.q[i]))[2] - L00[2])); chainF.term = tm; }
  /* the bed: shifts with force, turns with moment about the centre of resistance */
  const cheekOf = sd => (sd > 0 ? T[36].u : mp(T[36].u)); const last = {}; let dt = 0; const ALL = SIDES.flatMap(sd => TEETH.map(f => TN[sd][f])); for (const sd of SIDES) for (const f of TEETH) { const t = T[f], id = TN[sd][f], cheek = cheekOf(sd), a2 = t.area / 160, s1 = .1 * t.root ** 2, sy = f === 36 ? 7 : 1.2, side = cross([0, 1, 0], t.u); last[id] = [mo.r[id], mo.q[id]];
    mo.pt.push({ nodes: [id], bed: 1, f: (R, Q) => { const k = dt ? a2 / (2 * dt) : 5e5, d = sub(R[0], last[id][0]), v = ql(qm(Q[0], qc(last[id][1]))); const y = v[1], h2 = v[0] ** 2 + v[2] ** 2 + (f === 36 ? ((o.roots ?? (o.tip ? ROOTS : 1)) - 1) * dot(v, cheek) ** 2 : 0); return k * (dot(d, d) + s1 * h2 + sy * y * y); } }); }
  const half = sd => { const k = {}, L = sd > 0; for (const f of TEETH) { const p = mo['p' + sd + f](), Fv = load(sd, f), id = TN[sd][f]; k[f] = L ? { r: mo.r[id].slice(), q: mo.q[id].slice(), F: Fv.F, M: Fv.M, slot: p.p } : { r: mp(mo.r[id]), q: mq(mo.q[id]), F: mp(Fv.F), M: mv(Fv.M), slot: p.p }; } return { guard: guardF(sd), teeth: k, wire: WN[sd].map(i => L ? [mo.r[i].slice(), mo.q[i].slice()] : [mp(mo.r[i]), mq(mo.q[i])]) }; };
  const snap = (phase, res) => ({ phase, ...half(1), right: two ? half(-1) : null, thrust: hook ? chainF() : thrust(), strain: worst(), ok: res.ok });
  function load(sd, f) { // force and moment of wire on tooth, about its centre of resistance: minus the slope of the tie energy
    const F = [0, 0, 0], M = [0, 0, 0], h = 1e-5; for (const t of [tieOf[sd][f], ...(chainF.term ? [chainF.term] : [])]) { const R = t.nodes.map(i => mo.r[i]), Q = t.nodes.map(i => mo.q[i]), w = t.nodes.indexOf(TN[sd][f]), sw = (L, v) => L.map((q, i) => i === w ? v : q); for (let i = 0; i < 3; i++) { const g = d => { const r = R[w].slice(); r[i] += d; return t.f(sw(R, r), Q); }, u = [0, 0, 0]; u[i] = 1; const m = d => t.f(R, sw(Q, qm(qe(u[0] * d, u[1] * d, u[2] * d), Q[w]))); F[i] += -(g(h) - g(-h)) / 2 / h; M[i] += -(m(h) - m(-h)) / 2 / h; } } return { F, M }; }
  function thrust() { let l = 0; for (let i = iL; i < iM; i++) l += len(sub(mo.r[nodes[i + 1]], mo.r[nodes[i]])); const e = l / tot - 1; const f = mo.el[iL].axial(e); return f[1]; }
  function worst() { let b = 0; for (const e of mo.el) { const k = ql(qm(qc(mo.q[e.a]), mo.q[e.b])); b = Math.max(b, Math.abs(k[1] / e.l - e.k0[1]) * w / 2 + Math.abs(k[2] / e.l - e.k0[2]) * sec.h / 2); } return b; }
  if (o.restOnly) return { fits, rest: pts, q0, T, iL, iM };
  // 1. teeth held still while the wire is tied in: the wire takes its bow
  if (a || kc) for (let i = iL + 1; i < iM; i++) { const u = (i - iL) / (iM - iL), k = .35 * Math.sqrt((a || .5) * tot) * Math.sin(Math.PI * u), o3 = qr(q0[i], [0, 0, 1]), w = mul([o3[0], 0, o3[2]], k); for (const sd of SIDES) if (drives(sd)) { const n = WN[sd][i]; mo.r[n] = add(mo.r[n], sd > 0 ? w : mp(w)); } }
  let res = mo.settle([], 120), log = [snap(0, res)], t = 0, ok = res.ok, bad = ok ? 0 : 1;
  // 2. let the teeth go
  dt = .02; const low = () => { const p = f => log[0].teeth[f].slot[1] - mo['p1' + f]().p[1]; return (p(31) + p(32)) / 2; }; let was = 0, gWas = hook ? gaps() : 0, gTop = 0; let still = 0, steps = 0;
  for (let k = 0; k < (o.max || 160) && still < 3; k++) {
    const keep = [mo.r.map(v => v.slice()), mo.q.map(v => v.slice())]; res = mo.settle([], o.its || 90); let mvd = 0; for (const id of ALL) { const v = ql(qm(mo.q[id], qc(last[id][1]))); mvd = Math.max(mvd, len(sub(mo.r[id], last[id][0])) + 8 * len(v)); }
    if ((!res.ok || mvd > (o.fine ? .35 : .7)) && dt > 1e-5) { mo.r = keep[0]; mo.q = keep[1]; dt *= res.ok ? .5 : .25; continue; }
    if (o.down) { const d = low(); if (d > o.down + .03 && dt > 1e-5) { mo.r = keep[0]; mo.q = keep[1]; dt *= clamp((o.down + .01 - was) / (d - was), .05, .9); continue; } was = d; }   // an intrusion run ends at a set depth
    if (!res.ok) bad++; for (const id of ALL) last[id] = [mo.r[id].slice(), mo.q[id].slice()]; t += dt; const s = snap(1, res); s.t = t; log.push(s); steps++;
    const F = Math.max(...TEETH.flatMap(f => [s, s.right].filter(Boolean).map(h => Math.hypot(...h.teeth[f].F)))); still = F < .025 || mvd < .01 && dt > 3 ? still + 1 : 0; if (o.reach && reachOf(log) >= o.reach || hook && closed(dt) || o.down && was > o.down - .03) break; dt *= o.fine ? (mvd < .12 ? 1.6 : mvd < .2 ? 1.1 : .85) : mvd < .25 ? 1.7 : mvd < .4 ? 1.15 : .9; dt = Math.min(dt, 60);
  }
  /* a chain run ends when the spaces are shut, or when closing has all but stopped because the wire bears on the milk canines */
  function closed(d) { const g = gaps(), r = (gWas - g) / d; gTop = Math.max(gTop, r); gWas = g; return g < .06 || g < .25 && r < gTop * .08; }
  function gaps() { const at = (sd, f) => { const i = TN[sd][f]; return sd > 0 ? [mo.r[i], mo.q[i]] : [mp(mo.r[i]), mq(mo.q[i])]; }, mid = sd => { const [R, Q] = at(sd, 31); return R[0] + qr(Q, m31)[0] - sl2; }; return Math.max(two ? (mid(1) + mid(-1)) / 2 : mid(1), ...SIDES.map(sd => { const [R, Q] = at(sd, 31), [r, q] = at(sd, 32); return dot(sub(add(R, qr(Q, d31)), add(r, qr(q, m32))), n12) - slack; })); }
  function reachOf(L) { return len(sub(L.at(-1).teeth[32].slot, L[0].teeth[32].slot)); }
  return { gap: hook ? Math.max(0, gaps()) : 0, two, room, SOFT, log, T, L0, tot, bad, o, sec, iL, iM, util, level, coil: kc, limit: strainLimit(o.material) };
}
/* NiTi open coil, 0.010 wire. Bench tests: about 25% squeeze 0.7 N, 50% squeeze 1.6 N (middle of 23 springs) */
export function coil(room, extra) { const free = room + extra, x = extra / free, F = x < .25 ? x / .25 * .7 : .7 + (x - .25) / .25 * .9; return { free, x, F, k: Math.max(.05, F / extra) }; }
export function smooth(K) { // even curve through the key points
  const n = K.length, tan = K.map((p, i) => i === 0 ? [1, 0] : (a => { const l = Math.hypot(...a); return a.map(v => v / l); })([K[Math.min(n - 1, i + 1)][0] - K[i - 1][0], K[Math.min(n - 1, i + 1)][1] - K[i - 1][1]])), P = [], S = [0], key = [0]; let s = 0, prev = null;
  for (let i = 0; i < n - 1; i++) { const a = K[i], b = K[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let j = i ? 1 : 0; j <= 40; j++) { const u = j / 40, u2 = u * u, u3 = u2 * u, h = [2 * u3 - 3 * u2 + 1, (u3 - 2 * u2 + u) * l, 3 * u2 - 2 * u3, (u3 - u2) * l], p = [0, 1].map(k => h[0] * a[k] + h[1] * tan[i][k] + h[2] * b[k] + h[3] * tan[i + 1][k]); if (prev) { s += Math.hypot(p[0] - prev[0], p[1] - prev[1]); S.push(s); } P.push(p); prev = p; } key.push(s); }
  return { key, total: s, at: v => { if (v <= 0) return [P[0][0] + v, P[0][1]]; let i = 0, j = S.length - 1; if (v >= s) { const a = P[j - 1], b = P[j], l = S[j] - S[j - 1]; return [0, 1].map(k => b[k] + (b[k] - a[k]) / l * (v - s)); } while (j - i > 1) { const m = (i + j) >> 1; S[m] > v ? j = m : i = m; } const u = (v - S[i]) / (S[j] - S[i]); return [0, 1].map(k => P[i][k] + (P[j][k] - P[i][k]) * u); } };
}
/* what an orthodontist would read off */
export function read(R, k = -1) {
  const A = R.log[0], Z = R.log.at(k), out = { thrust: Z.thrust / G, bow: 0 };
  for (const f of [31, 32, 36]) { const t = R.T[f], a = A.teeth[f], z = Z.teeth[f], d = sub(z.r, a.r), v = ql(qm(z.q, qc(a.q))), side = cross([0, 1, 0], t.u), top = sub(f === 36 ? toJaw(t.t, 0, t.t.edge[1], 0) : toJaw(t.t, ...t.t.edge), t.c), tip = add(t.c, mul(sub(toJaw(t.t, ...t.t.apex), t.c), 1)); const crown = sub(add(z.r, qr(z.q, top)), add(a.r, qr(a.q, top))), apex = sub(add(z.r, qr(z.q, sub(tip, t.c))), add(a.r, qr(a.q, sub(tip, t.c)))), cs = Math.sign(cross(t.u, t.m)[1]) || 1;
    out[f] = { out: dot(crown, t.u), cheek: crown[0], fwd: crown[2], up: crown[1], mes: dot(crown, t.m), apexOut: dot(apex, t.u), apexFwd: apex[2], lean: dot(v, side) * R2D, turn: -cs * v[1] * R2D, F: z.F.map(x => x / G), M: z.M, start: A.teeth[f].F.map(x => x / G) }; }   // turn + = near (mesial) corner out
  return out;
}
/* how far the wire stands out from its rest path */
export function bow(R, k = -1) { const Z = R.log.at(k), a = Z.wire[R.iL][0], b = Z.wire[R.iM][0], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = [-(b[2] - a[2]) / L, (b[0] - a[0]) / L]; let m = 0; for (let i = R.iL; i <= R.iM; i++) { const p = Z.wire[i][0]; m = Math.max(m, (p[0] - a[0]) * n[0] + (p[2] - a[2]) * n[1]); } return m; }
