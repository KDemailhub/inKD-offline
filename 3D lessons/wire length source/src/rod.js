/* A thin elastic wire in space that may bow a long way, tied to rigid teeth that sit in an even bed.
   mm, newtons, radians. Frames: columns = along the wire (1), up (2), out to the cheek or lip (3 = 1 x 2 or its opposite, see below).
   Everything comes from one energy that every accepted step must lower. */
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => mul(a, 1 / (len(a) || 1));
// quaternions [w, x, y, z]
export const qm = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
export const qc = a => [a[0], -a[1], -a[2], -a[3]];
export const qe = (x, y, z) => { const t = Math.sqrt(x * x + y * y + z * z), s = t < 1e-6 ? .5 - t * t / 48 : Math.sin(t / 2) / t; return [Math.cos(t / 2), x * s, y * s, z * s]; };
export const ql = q => { const w = q[0] < 0 ? -1 : 1, s = Math.sqrt(q[1] * q[1] + q[2] * q[2] + q[3] * q[3]), k = s < 1e-9 ? 2 * w / Math.abs(q[0]) : 2 * Math.atan2(s, w * q[0]) / s * w; return [q[1] * k, q[2] * k, q[3] * k]; };
export const qr = (q, v) => { const [w, x, y, z] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
export const qmat = (a, b, c) => { const m = [[a[0], b[0], c[0]], [a[1], b[1], c[1]], [a[2], b[2], c[2]]], t = m[0][0] + m[1][1] + m[2][2]; let q; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [s / 4, (m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s]; } else { let i = 0; if (m[1][1] > m[0][0]) i = 1; if (m[2][2] > m[i][i]) i = 2; const j = (i + 1) % 3, k = (i + 2) % 3, s = Math.sqrt(1 + m[i][i] - m[j][j] - m[k][k]) * 2; q = [0, 0, 0, 0]; q[0] = (m[k][j] - m[j][k]) / s; q[i + 1] = s / 4; q[j + 1] = (m[j][i] + m[i][j]) / s; q[k + 1] = (m[k][i] + m[i][k]) / s; } const l = Math.hypot(...q); return q.map(v => v / l); };

/* one piece of wire: [axial strain, shear, shear, twist, bend, bend] from two nodes; d = 12 small moves (each node: shift, then turn in its own frame) */
const H = new Float64Array(6);
export function strain(r0, q0, r1, q1, l, out) {
  const rel = qm(qc(q0), q1), k = ql(rel), m = qm(q0, qe(k[0] / 2, k[1] / 2, k[2] / 2)), g = qr(qc(m), sub(r1, r0));
  out[0] = g[0] / l - 1; out[1] = g[1] / l; out[2] = g[2] / l; out[3] = k[0] / l; out[4] = k[1] / l; out[5] = k[2] / l; return out;
}
/* quadratic wall with free play p, corner rounded over e: energy, slope, stiffness */
/* one-sided stop: pushes only when x goes above 0, eased over e */
export function stop(x, k, e) { if (x <= -e) return [0, 0, 0]; if (x >= e) return [k * (x * x / 2 + e * e / 6), k * x, k]; return [k * (x + e) ** 3 / (12 * e), k * (x + e) ** 2 / (4 * e), k * (x + e) / (2 * e)]; }
export function wall(d, p, k, e) { if (p < 1e-9) return [k * d * d / 2, k * d, k]; if (e > p) e = p; const s = d < 0 ? -1 : 1, u = Math.abs(d) - p; if (u <= -e) return [0, 0, 0]; if (u >= e) return [k * (u * u / 2 + e * e / 6), s * k * u, k]; return [k * (u + e) ** 3 / (12 * e), s * k * (u + e) ** 2 / (4 * e), k * (u + e) / (2 * e)]; }

/* nickel titanium goes soft past a surface strain es: bending energy per mm, slope and stiffness for the two bends together */
export function soft(k1, k2, C1, C2, w1, w2, es, al) {
  const L = Math.hypot(k1 * w1, k2 * w2) / es; if (L <= 1) return [(C1 * k1 * k1 + C2 * k2 * k2) / 2, C1 * k1, C2 * k2, C1, 0, C2];
  const U = (C1 * k1 * k1 + C2 * k2 * k2) / 2, d = L - 1, N = 1 + 2 * d + al * d * d, g = N / (L * L), gp = (2 + 2 * al * d) / (L * L) - 2 * N / L ** 3, gpp = 2 * al / (L * L) - 4 * (2 + 2 * al * d) / L ** 3 + 6 * N / L ** 4;
  const a = w1 * w1 / (es * es), b = w2 * w2 / (es * es), l1 = a * k1 / L, l2 = b * k2 / L, u1 = C1 * k1, u2 = C2 * k2;
  return [U * g, g * u1 + U * gp * l1, g * u2 + U * gp * l2, g * C1 + 2 * gp * u1 * l1 + U * (gpp * l1 * l1 + gp * (a / L - l1 * l1 / L)), gp * (u1 * l2 + u2 * l1) + U * (gpp * l1 * l2 - gp * l1 * l2 / L), g * C2 + 2 * gp * u2 * l2 + U * (gpp * l2 * l2 + gp * (b / L - l2 * l2 / L))];
}
export class Model {
  constructor() { this.r = []; this.q = []; this.el = []; this.pt = []; this.body = 0; }
  node(r, q) { this.r.push(r.slice()); this.q.push(q.slice()); return this.r.length - 1; }                 // wire points and teeth are both "nodes"
  /* term: nodes it touches, f(positions, frames) -> energy; used for everything that is not wire */
  term(nodes, f) { this.pt.push({ nodes, f }); }
  wire(a, b, l, C, k0, axial, s0 = [0, 0, 0]) { this.el.push({ a, b, l, C, k0, axial, s0 }); }                                 // axial(e) -> [energy per mm, force, stiffness]
  energyEl(e, r0, q0, r1, q1) { const s = strain(r0, q0, r1, q1, e.l, H); for (let i = 0; i < 3; i++) s[i] -= e.s0[i]; let E = e.axial ? e.axial(s[0])[0] : e.C[0] * s[0] * s[0] / 2; const m = this.sup ? 4 : 6; for (let i = 1; i < m; i++) { const v = s[i] - (i > 2 ? e.k0[i - 3] : 0); E += e.C[i] * v * v / 2; } if (this.sup) E += soft(s[4] - e.k0[1], s[5] - e.k0[2], e.C[4], e.C[5], ...this.sup)[0]; return E * e.l; }
  energy(r = this.r, q = this.q) { let E = 0; for (const e of this.el) E += this.energyEl(e, r[e.a], q[e.a], r[e.b], q[e.b]); for (const t of this.pt) E += t.f(t.nodes.map(i => r[i]), t.nodes.map(i => q[i])); return E; }
  assemble() {
    const n = 6 * this.r.length, K = new Float64Array(n * n), g = new Float64Array(n), h = 1e-5;
    const move = (r, q, i, d) => { if (i < 3) { const c = r.slice(); c[i] += d; return [c, q]; } const v = [0, 0, 0]; v[i - 3] = d; return [r, qm(q, qe(...v))]; };
    for (const e of this.el) { // strains to first order by differences, stress part of the stiffness by differencing the slope
      const base = [[this.r[e.a], this.q[e.a]], [this.r[e.b], this.q[e.b]]];
      const slope = P => { const s = new Float64Array(6), p = new Float64Array(6), J = []; strain(P[0][0], P[0][1], P[1][0], P[1][1], e.l, s); for (let i = 0; i < 3; i++) s[i] -= e.s0[i];
        const S = new Float64Array(6); for (let i = 0; i < 6; i++) S[i] = i === 0 && e.axial ? e.axial(s[0])[1] : e.C[i] * (s[i] - (i > 2 ? e.k0[i - 3] : 0));
        let B = null; if (this.sup) { B = soft(s[4] - e.k0[1], s[5] - e.k0[2], e.C[4], e.C[5], ...this.sup); S[4] = B[1]; S[5] = B[2]; }
        const out = new Float64Array(12); for (let i = 0; i < 12; i++) { const w = i < 6 ? 0 : 1, a = move(P[w][0], P[w][1], i % 6, h), b = move(P[w][0], P[w][1], i % 6, -h), Q = [P[0], P[1]], c = new Float64Array(6); Q[w] = a; strain(Q[0][0], Q[0][1], Q[1][0], Q[1][1], e.l, p); Q[w] = b; strain(Q[0][0], Q[0][1], Q[1][0], Q[1][1], e.l, c); const d = new Float64Array(6); let v = 0; for (let j = 0; j < 6; j++) { d[j] = (p[j] - c[j]) / (2 * h); v += d[j] * S[j]; } J.push(d); out[i] = v * e.l; } return { out, J, s, S, B }; };
      const o = slope(base), at = i => 6 * (i < 6 ? e.a : e.b) + i % 6, cx = e.C.slice(); if (e.axial) cx[0] = Math.max(0, e.axial(o.s[0])[2]);
      const M = new Float64Array(144); for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { let v = 0; for (let k = 0; k < 6; k++) v += o.J[i][k] * (o.B && k > 3 ? (k === 4 ? o.B[3] : o.B[5]) : cx[k]) * o.J[j][k]; if (o.B) v += o.B[4] * (o.J[i][4] * o.J[j][5] + o.J[i][5] * o.J[j][4]); M[12 * i + j] = v * e.l; }
      // geometric part: change of J with the stress held
      const geo = P => { const p = new Float64Array(6), c = new Float64Array(6), r = new Float64Array(12); for (let i = 0; i < 12; i++) { const w = i < 6 ? 0 : 1, Q = [P[0], P[1]]; Q[w] = move(P[w][0], P[w][1], i % 6, h); strain(Q[0][0], Q[0][1], Q[1][0], Q[1][1], e.l, p); Q[w] = move(P[w][0], P[w][1], i % 6, -h); strain(Q[0][0], Q[0][1], Q[1][0], Q[1][1], e.l, c); let v = 0; for (let j = 0; j < 6; j++) v += (p[j] - c[j]) * o.S[j]; r[i] = v / (2 * h) * e.l; } return r; };
      const hh = 2e-4; for (let j = 0; j < 12; j++) { const w = j < 6 ? 0 : 1, Q = [base[0], base[1]]; Q[w] = move(base[w][0], base[w][1], j % 6, hh); const a = geo(Q); Q[w] = move(base[w][0], base[w][1], j % 6, -hh); const b = geo(Q); for (let i = 0; i < 12; i++) { const v = (a[i] - b[i]) / (2 * hh); M[12 * i + j] += v / 2; M[12 * j + i] += v / 2; } }
      for (let i = 0; i < 12; i++) { g[at(i)] += o.out[i]; for (let j = 0; j < 12; j++) K[at(i) * n + at(j)] += M[12 * i + j]; }
    }
    for (const t of this.pt) { const m = 6 * t.nodes.length, P = t.nodes.map(i => this.r[i]), Q = t.nodes.map(i => this.q[i]), at = i => 6 * t.nodes[i / 6 | 0] + i % 6, hh = 1e-4;
      const ev = (i, a, j, b) => { const R = P.slice(), W = Q.slice(); const go = (i, a) => { const k = i / 6 | 0, [r, q] = move(R[k], W[k], i % 6, a); R[k] = r; W[k] = q; }; if (a) go(i, a); if (b) go(j, b); return t.f(R, W); };
      const E0 = t.f(P, Q), up = [], dn = []; for (let i = 0; i < m; i++) { up.push(ev(i, hh, 0, 0)); dn.push(ev(i, -hh, 0, 0)); g[at(i)] += (ev(i, 4e-6, 0, 0) - ev(i, -4e-6, 0, 0)) / 8e-6; K[at(i) * n + at(i)] += (up[i] + dn[i] - 2 * E0) / (hh * hh); }
      for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) { const v = (ev(i, hh, j, hh) - up[i] - up[j] + 2 * E0 - dn[i] - dn[j] + ev(i, -hh, j, -hh)) / (2 * hh * hh); K[at(i) * n + at(j)] += v; K[at(j) * n + at(i)] += v; } }
    return { n, K, g };
  }
  /* go downhill to rest. fixed: list of blocked moves [node, move] */
  settle(fixed = [], max = 60, tol = 3e-5) {
    let big = 1, polish = 0; for (let it = 0; it < max; it++) {
      const { n, K, g } = this.assemble(), fx = new Uint8Array(n); fixed.forEach(([a, i]) => { fx[6 * a + i] = 1; }); for (let i = 0; i < n; i++) if (fx[i]) { for (let j = 0; j < n; j++) K[i * n + j] = K[j * n + i] = 0; K[i * n + i] = 1; g[i] = 0; }
      let mu = 0, d = null; for (let t = 0; t < 30 && !d; t++) { d = chol(K, g, n, mu); if (!d) mu = mu ? mu * 6 : 1e-4; }
      if (!d) return { ok: false, big: 9 };
      let gd = 0; big = 0; for (let i = 0; i < n; i++) { gd += g[i] * d[i]; big = Math.max(big, Math.abs(d[i])); }
      if (it > 24 && big < 5e-3 && !fixed.length) { // creeping over the edge of a contact: judge steps by the leftover force instead
        const keep = [this.r, this.q], G = Math.hypot(...g); let hit = false; for (let u = 1; u > .1 && !hit; u /= 2) { this.r = keep[0].map((r, i) => [r[0] + u * d[6 * i], r[1] + u * d[6 * i + 1], r[2] + u * d[6 * i + 2]]); this.q = keep[1].map((q, i) => { const w = qm(q, qe(u * d[6 * i + 3], u * d[6 * i + 4], u * d[6 * i + 5])), l = Math.hypot(...w); return w.map(v => v / l); }); hit = Math.hypot(...this.assemble().g) < G * (1 - .2 * u); }
        if (hit) { if (big < tol) return { ok: true, big, it }; continue; } [this.r, this.q] = keep; }
      let f = big > .4 ? .4 / big : 1; const E0 = this.energy(), tiny = 1e-11 * (1 + Math.abs(E0)); let R, Q, done = false;
      for (let h = 0; h < 24; h++, f /= 2) { R = this.r.map((r, i) => [r[0] + f * d[6 * i], r[1] + f * d[6 * i + 1], r[2] + f * d[6 * i + 2]]); Q = this.q.map((q, i) => { const w = qm(q, qe(f * d[6 * i + 3], f * d[6 * i + 4], f * d[6 * i + 5])), l = Math.hypot(...w); return w.map(v => v / l); }); if (this.energy(R, Q) <= E0 + tiny + 1e-4 * f * gd) { done = true; break; } }
      if (!done) { // energy can no longer tell the difference: finish on the forces themselves
        if (big > 1e-3 || polish > 5 || fixed.length) return { ok: big < 3e-4, big, it }; polish++; const keep = [this.r, this.q], G = Math.hypot(...g); this.r = this.r.map((r, i) => [r[0] + d[6 * i], r[1] + d[6 * i + 1], r[2] + d[6 * i + 2]]); this.q = this.q.map((q, i) => { const w = qm(q, qe(d[6 * i + 3], d[6 * i + 4], d[6 * i + 5])), l = Math.hypot(...w); return w.map(v => v / l); }); if (Math.hypot(...this.assemble().g) < G * .9) continue; [this.r, this.q] = keep; return { ok: big < 3e-4, big, it }; }
      this.r = R; this.q = Q; if (globalThis.TR) console.log("  it", it, "big", big.toExponential(1), "f", f.toFixed(4), "mu", mu.toExponential(0), "E", E0.toPrecision(9), "worst", (i => (i / 6 | 0) + ":" + i % 6)(d.reduce((m, v, i) => Math.abs(v) > Math.abs(d[m]) ? i : m, 0)));
      if (big * f < tol && f === 1) return { ok: true, big, it }; }
    return { ok: big < 6e-5, big, it: max };
  }
}
/* solve (K + mu I) d = -g; null when not positive */
function chol(K, g, n, mu) {
  const L = new Float64Array(n * n), f = new Int32Array(n); for (let i = 0; i < n; i++) { let j = 0; while (j < i && Math.abs(K[i * n + j]) < 1e-14) j++; f[i] = j; }
  for (let i = 0; i < n; i++) for (let j = f[i]; j <= i; j++) { let s = K[i * n + j] + (i === j ? mu : 0); for (let k = Math.max(f[i], f[j]); k < j; k++) s -= L[i * n + k] * L[j * n + k]; if (i === j) { if (s <= 1e-12) return null; L[i * n + i] = Math.sqrt(s); } else L[i * n + j] = s / L[j * n + j]; }
  const d = new Float64Array(n); for (let i = 0; i < n; i++) { let s = -g[i]; for (let k = f[i]; k < i; k++) s -= L[i * n + k] * d[k]; d[i] = s / L[i * n + i]; } for (let i = n - 1; i >= 0; i--) { d[i] /= L[i * n + i]; for (let k = f[i]; k < i; k++) d[k] -= L[i * n + k] * d[i]; } return d;
}
