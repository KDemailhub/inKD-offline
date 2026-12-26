/* Lower 2x4, torque teaching model. mm, newtons, radians inside.
   The wire is a curved elastic beam in the plane of the arch: it bends up and down and it twists.
   Each slot holds it only after the free play is used up. Each incisor moves as a rigid tooth on an even bed:
   it shifts with the force and turns with the moment about its centre of resistance.
   A path, not a clock: results are given against how far the crowns have been pushed, never against weeks. */
export const IN = 25.4, G = 0.00980665, D2R = Math.PI / 180, R2D = 180 / Math.PI;
export const MAT = {
  NiTi: { name: 'Nickel titanium', E: 40000 },
  TMA: { name: 'Beta titanium', E: 70000 },
  SS: { name: 'Stainless steel', E: 185000 },
};
export const NU = 0.3, EDGE_R = 0.0036;
export const SIZES = ['014', '016', '018', '016x022', '017x025', '019x025', '021x025'];
export const isRound = s => !s.includes('x');
export const dims = s => s.split('x').map(v => +('0.' + v) * IN);           // [height, depth] mm
export function section(size) {
  const [h, w0] = dims(size);
  if (isRound(size)) { const I = Math.PI * h ** 4 / 64; return { h, w: h, Iv: I, J: 2 * I, round: true }; }
  const a = Math.max(h, w0), b = Math.min(h, w0);
  return { h, w: w0, Iv: w0 * h ** 3 / 12, J: a * b ** 3 * (1 / 3 - 0.21 * b / a * (1 - b ** 4 / (12 * a ** 4))), round: false };
}
/* free turn of the wire in the slot, each way, radians. Rounded wire edges. */
export function play(slot, size, r = EDGE_R) {
  if (isRound(size)) return Infinity;
  const [h, w] = size.split('x').map(v => +('0.' + v)), k = 2 * r, d = Math.hypot(h - k, w - k);
  if (h >= slot) return 0; if (slot - k >= d) return Infinity;
  return Math.asin((slot - k) / d) - Math.asin((h - k) / d);
}
export const tipPlay = (slot, size, width) => Math.atan(Math.max(0, slot * IN - dims(size)[0]) / width);

function solve(A, b, n) {                                                    // dense, partial pivoting, in place
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r * n + c]) > Math.abs(A[p * n + c])) p = r;
    if (p !== c) { for (let k = c; k < n; k++) { const t = A[c * n + k]; A[c * n + k] = A[p * n + k]; A[p * n + k] = t; } const t = b[c]; b[c] = b[p]; b[p] = t; }
    const d = A[c * n + c]; for (let r = c + 1; r < n; r++) { const f = A[r * n + c] / d; if (!f) continue; for (let k = c; k < n; k++) A[r * n + k] -= f * A[c * n + k]; b[r] -= f * b[c]; }
  }
  for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r * n + k] * b[k]; b[r] = s / A[r * n + r]; }
  return b;
}
/* stiffness of the whole wire seen from its holding points. pts: [{x, z}] along the wire, held: index of each holding point.
   Per node: w (up), rx, rz (turns about the x and z axes of the jaw). Returned per holding point in its own axes:
   [w, twist about the wire, bend in the vertical plane]. dir: unit vector along the wire at each holding point. */
export function wireStiffness(pts, held, dirs, E, sec) {
  const n = pts.length, N = 3 * n, GJ = E / (2 * (1 + NU)) * sec.J, EI = E * sec.Iv, K = new Float64Array(N * N);
  for (let e = 0; e < n - 1; e++) {
    const dx = pts[e + 1].x - pts[e].x, dz = pts[e + 1].z - pts[e].z, L = Math.hypot(dx, dz), c = dx / L, s = dz / L;
    const t = GJ / L, a = 12 * EI / L ** 3, b = 6 * EI / L ** 2, d = 4 * EI / L, f = 2 * EI / L;
    // local order: w1, T1, B1, w2, T2, B2. T about the wire (c,s). B about q = (-s, c); slope dw/dl = -B (right-handed, y up)
    const k = [[a, 0, -b, -a, 0, -b], [0, t, 0, 0, -t, 0], [-b, 0, d, b, 0, f], [-a, 0, b, a, 0, b], [0, -t, 0, 0, t, 0], [-b, 0, f, b, 0, d]];
    // rotation vector (rx, rz): T = rx*c + rz*s. In a frame with y up, going along l, dw/dl = rx*s - rz*c turned: B defined so that dw/dl = -B
    const R = [[1, 0, 0], [0, c, s], [0, -s, c]];                             // (w, rx, rz) -> (w, T, B); see slope() note below
    const g = [3 * e, 3 * e + 1, 3 * e + 2, 3 * e + 3, 3 * e + 4, 3 * e + 5];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      let v = 0; const bi = i < 3 ? 0 : 3, bj = j < 3 ? 0 : 3;
      for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) v += R[p][i - bi] * k[bi + p][bj + q] * R[q][j - bj];
      K[g[i] * N + g[j]] += v;
    }
  }
  // Schur complement on the holding points
  const h = []; held.forEach(i => h.push(3 * i, 3 * i + 1, 3 * i + 2)); const isH = new Uint8Array(N); h.forEach(i => { isH[i] = 1; });
  const o = []; for (let i = 0; i < N; i++) if (!isH[i]) o.push(i);
  const m = h.length, no = o.length, A = new Float64Array(no * (no + m));     // [Koo | Koh]
  const Wd = no + m; for (let i = 0; i < no; i++) { for (let j = 0; j < no; j++) A[i * Wd + j] = K[o[i] * N + o[j]]; for (let j = 0; j < m; j++) A[i * Wd + no + j] = K[o[i] * N + h[j]]; }
  // banded elimination (each node only touches its neighbours)
  const bw = 6; for (let c = 0; c < no; c++) { const d = A[c * Wd + c]; for (let r = c + 1; r < Math.min(no, c + bw); r++) { const f = A[r * Wd + c] / d; if (!f) continue; for (let q = c; q < Math.min(no, c + bw); q++) A[r * Wd + q] -= f * A[c * Wd + q]; for (let q = 0; q < m; q++) A[r * Wd + no + q] -= f * A[c * Wd + no + q]; } }
  for (let r = no - 1; r >= 0; r--) { for (let c = r + 1; c < Math.min(no, r + bw); c++) { const f = A[r * Wd + c]; if (!f) continue; for (let q = 0; q < m; q++) A[r * Wd + no + q] -= f * A[c * Wd + no + q]; } const d = A[r * Wd + r]; for (let q = 0; q < m; q++) A[r * Wd + no + q] /= d; }
  const Kc = new Float64Array(m * m); for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { let v = K[h[i] * N + h[j]]; for (let p = 0; p < no; p++) { const kh = K[h[i] * N + o[p]]; if (kh) v -= kh * A[p * Wd + no + j]; } Kc[i * m + j] = v; }
  // into the axes of each holding point: q_jaw = B q_local
  const out = new Float64Array(m * m), B = held.map((_, i) => { const { x: c, z: s } = dirs[i]; return [[1, 0, 0], [0, c, -s], [0, s, c]]; });
  for (let a = 0; a < held.length; a++) for (let b = 0; b < held.length; b++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let v = 0; for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) v += B[a][p][i] * Kc[(3 * a + p) * m + 3 * b + q] * B[b][q][j]; out[(3 * a + i) * m + 3 * b + j] = v; }
  return out;
}

/* ---- the run ----
   teeth: four incisors in order along the wire (42, 41, 31, 32), each { c:[x,y,z] centre of resistance, u:[x,z] horizontal unit vector to the lip,
     s:[a,b] slot centre from the centre of resistance (a to the lip, b up), slotAngle (how far the slot is already turned from flat, lip side up = +... see below), root }
   tubes: two molar tubes { p:[x,z], dir:[x,z] }, level = height of the flat wire at the tubes
   Angle sign: + = crown towards the lip. */
const KW = 400, KT = 4000;                                                   // contact stiffness of slot walls (N/mm, N*mm/rad): firm, not infinite
export const SIGMA = 0.1;                                                    // turning resistance of the root bed, per root length squared
export function run(o) {
  const { teeth, tubes, path } = o, mat = MAT[o.material], sec = section(o.size), slot = o.slot, push_N = o.force_g * G, n = teeth.length; let F = 0;
  const pT = play(slot, o.size), pW = Math.max(0, slot * IN - sec.h) / 2, pB = tipPlay(slot, o.size, o.bracketWidth || 2.6), pTube = tipPlay(slot, o.size, o.tubeWidth || 4.5);
  const st = teeth.map(t => ({ x: t.x0 || 0, y: t.y0 || 0, a: t.start || 0 })), sig = teeth.map(t => SIGMA * t.root * t.root);
  const slotOf = (i, q) => { const t = teeth[i], c = Math.cos(q.a), s = Math.sin(q.a), A = t.s[0], B = t.s[1]; return [q.x + A * c + B * s, q.y + B * c - A * s]; };
  const flat = tubes.level, m = 3 * (n + 2), log = [], edge = (u, e) => u <= -e ? [0, 0] : u >= e ? [u, 1] : [(u + e) ** 2 / (4 * e), (u + e) / (2 * e)], EW = .002, ET = .0035,
    wall = (u, e) => u <= -e ? 0 : u >= e ? u * u / 2 + e * e / 6 : (u + e) ** 3 / (12 * e), dead = (d, p, e) => { const a = edge(d - p, e), b = edge(-d - p, e); return [a[0] - b[0], a[1] + b[1]]; };          // free play, then the wall; the corner is rounded by 0.002 mm or 0.2 degrees so the solver can settle
  let q = new Float64Array(m), Kc = null; const SET = 1e-7;
  const shape = () => { // wire path through the slots as they stand now
    const at = teeth.map((t, i) => { const p = slotOf(i, st[i]); return [t.c[0] + t.u[0] * p[0], t.c[2] + t.u[1] * p[0]]; }); return path(tubes, at); };
  function forces(dt) {                                                      // one implicit step of the whole system; dt = 0: just the wire
    const nt = dt ? 3 * n : 0, M = m + nt, x = new Float64Array(M); x.set(q); const base = st.map(s => ({ ...s }));
    let onTooth = null, res = 1e9;
    const W = (d, p, e, k) => k * (wall(d - p, e) + wall(-d - p, e));
    const energy = x => {                                                     // stretch of wire and slot walls + work done on the bed - work of the push
      let E = 0; for (let i = 0; i < m; i++) { let r = 0; for (let j = 0; j < m; j++) r += Kc[i * m + j] * x[j]; E += r * x[i] / 2; }
      for (let i = 0; i < n; i++) { const t = teeth[i], r = 3 * (i + 1), c0 = m + 3 * i, d = dt ? [x[c0], x[c0 + 1], x[c0 + 2]] : [0, 0, 0], s = { x: base[i].x + d[0], y: base[i].y + d[1], a: base[i].a + d[2] }, P = slotOf(i, s);
        E += W(x[r] - (t.c[1] + P[1] - flat), pW, EW, KW) + W(x[r + 1] - t.sgn * (s.a + t.slotAngle), pT, ET, KT) + W(x[r + 2], pB, ET, KT); if (dt) E += (d[0] ** 2 + d[1] ** 2 + sig[i] * d[2] ** 2) / (2 * dt) - F * (P[0] - slotOf(i, base[i])[0]); }
      for (const r of [0, 3 * (n + 1)]) E += W(x[r], 0, EW, KW * 5) + W(x[r + 1], pT, ET, KT) + W(x[r + 2], pTube, ET, KT * 5); return E; };
    for (let it = 0; it < 45; it++) {
      const A = new Float64Array(M * M), b = new Float64Array(M); onTooth = teeth.map(() => ({ V: 0, M: 0, B: 0 }));
      for (let i = 0; i < m; i++) { let r = 0; for (let j = 0; j < m; j++) { A[i * M + j] = Kc[i * m + j]; r += Kc[i * m + j] * x[j]; } b[i] = -r; }
      const now = base.map((s, i) => dt ? { x: s.x + x[m + 3 * i], y: s.y + x[m + 3 * i + 1], a: s.a + x[m + 3 * i + 2] } : s);
      const spring = (row, val, target, p, k, cols, eps) => {                     // wire dof `row` against a wall that sits at target(+/-p)
        const [e, de] = dead(val - target, p, eps); if (!e) return 0; b[row] -= k * e; A[row * M + row] += k * de; for (const [c, d] of cols) A[row * M + c] -= k * de * d; return k * e; };
      for (let i = 0; i < n; i++) {
        const t = teeth[i], s = now[i], c = Math.cos(s.a), sn = Math.sin(s.a), P = slotOf(i, s), a1 = P[0] - s.x, b1 = P[1] - s.y, r = 3 * (i + 1), c0 = m + 3 * i;
        const h = t.c[1] + P[1] - flat, colsW = dt ? [[c0 + 1, 1], [c0 + 2, -a1]] : [], colsT = dt ? [[c0 + 2, 1]] : [];
        const V = spring(r, x[r], h, pW, KW, colsW, EW), Mo = spring(r + 1, x[r + 1], t.sgn * (s.a + t.slotAngle), pT, KT, colsT.map(([c, d]) => [c, d * t.sgn]), ET), Bn = spring(r + 2, x[r + 2], 0, pB, KT, [], ET);
        onTooth[i] = { V, M: t.sgn * Mo, B: Bn };
        if (dt) { // bed: x' = F, y' = V, a' = moment / sigma  (all times dt)
          const Mcr = F * b1 - V * a1 + t.sgn * Mo, E1 = [x[c0] - dt * F, x[c0 + 1] - dt * V, x[c0 + 2] - dt * Mcr / sig[i]];
          const kv = KW * dead(x[r] - h, pW, EW)[1], kt = KT * dead(x[r + 1] - t.sgn * (s.a + t.slotAngle), pT, ET)[1];
          // dV/dx_r = kv, dV/dy = -kv, dV/da = kv*a1 ; dMo/dx = kt, dMo/da = -kt*sgn ; da1/da = b1, db1/da = -a1
          A[c0 * M + c0] = 1; b[c0] = -E1[0];
          const ry = (c0 + 1) * M; A[ry + c0 + 1] = 1 + dt * kv; A[ry + r] = -dt * kv; A[ry + c0 + 2] = -dt * kv * a1; b[c0 + 1] = -E1[1];
          const ra = (c0 + 2) * M, g = dt / sig[i]; A[ra + c0 + 2] = 1 - g * (-F * a1 - (kv * a1 * a1 + V * b1) - kt); A[ra + r] = g * kv * a1; A[ra + c0 + 1] = -g * kv * a1; A[ra + r + 1] = -g * t.sgn * kt; b[c0 + 2] = -E1[2];
        }
      }
      for (const [r, sg] of [[0, 1], [3 * (n + 1), -1]]) { spring(r, x[r], 0, 0, KW * 5, [], EW); spring(r + 1, x[r + 1], 0, pT, KT, [], ET); spring(r + 2, x[r + 2], 0, pTube, KT * 5, [], ET); }
      res = 0; const d = solve(A, b, M); let big = 0; for (let i = 0; i < M; i++) big = Math.max(big, Math.abs(d[i])); let f = big > .5 ? .5 / big : 1; if (big > 1e-6) { const E0 = energy(x), y = new Float64Array(M), tiny = 1e-13 * (Math.abs(E0) + 1e-3); for (let h = 0; h < 14; h++, f /= 2) { for (let i = 0; i < M; i++) y[i] = x[i] + f * d[i]; if (energy(y) < E0 + tiny) break; } }
      for (let i = 0; i < M; i++) x[i] += f * d[i]; if (big < 1e-9) { res = big; break; } res = big;
    }
    const rO = i => { let r = 0; for (let j = 0; j < m; j++) r += Kc[i * m + j] * x[j]; return r; };
    return { x, onTooth, res, now: dt ? base.map((s, i) => ({ x: s.x + x[m + 3 * i], y: s.y + x[m + 3 * i + 1], a: s.a + x[m + 3 * i + 2] })) : base, molar: [[rO(0), rO(2)], [rO(3 * (n + 1)), rO(3 * (n + 1) + 2)]] };
  }
  let from = teeth.map((t, i) => slotOf(i, st[i])[0]);
  const adv = () => st.reduce((s, q1, i) => s + slotOf(i, q1)[0] - from[i], 0) / n;
  const stiff = () => { const p = shape(); Kc = wireStiffness(p.pts, p.held, p.dirs, mat.E, sec); for (let i = 0; i < m; i++) Kc[i * m + i] += i % 3 ? 2e-4 : 2e-5; };   // a wire touching nothing would have no fixed place: hold it by 0.002 g per mm
  const push = (phase, D, w) => log.push({ phase, D, st: st.map((s, i) => ({ ...s, slot: slotOf(i, s), wire: w.x[3 * (i + 1) + 1] * teeth[i].sgn, V: w.onTooth[i].V, M: w.onTooth[i].M })), wireH: teeth.map((_, i) => w.x[3 * (i + 1)] + flat), molar: w.molar, res: w.res });
  // 1. tied in, nothing has moved yet; then the wire works itself out with no push at all
  stiff(); let w = forces(0); q = w.x.slice(0, m); push(1, 0, w); let worst = w.res;
  if (o.level !== false) { let dt = .002, sum = 0, still = 0; const move = (a, b) => Math.max(...a.map((s, i) => Math.hypot(s.x - b[i].x, s.y - b[i].y) + 8 * Math.abs(s.a - b[i].a)));
    for (let k = 0; k < 700 && still < 4; k++) { const keep = st.map(s => ({ ...s })); w = forces(dt); const mv = move(w.now, keep); if ((mv > .25 || w.res > SET) && dt > 1e-9) { dt *= w.res > SET ? .25 : .4; continue; }
      w.now.forEach((s, i) => Object.assign(st[i], s)); q = w.x.slice(0, m); sum += mv; worst = Math.max(worst, w.res); push(1, sum, w); still = mv < .002 && dt > 50 ? still + 1 : 0; dt *= mv < .08 ? 1.8 : 1.15; if (k % 6 === 5) stiff(); }
    const all = sum || 1; log.forEach(e => { e.D = e.D / all; }); }
  // 2. the crowns are pushed towards the lip
  F = push_N; from = teeth.map((t, i) => slotOf(i, st[i])[0]); stiff(); w = forces(0); push(2, 0, w);
  const D = o.maxPush || 4, step = o.step || .1; let dt = .004 / Math.max(F, .05), d0 = 0;
  if (F > 0) for (let k = 0; k < 4000; k++) {
    const keep = st.map(s => ({ ...s })); w = forces(dt); w.now.forEach((s, i) => Object.assign(st[i], s)); const d1 = adv(), gain = d1 - d0;
    if ((gain > step * 1.6 || w.res > SET) && dt > 1e-7) { keep.forEach((s, i) => Object.assign(st[i], s)); dt *= w.res > SET ? .3 : Math.max(.2, step / gain); continue; }
    q = w.x.slice(0, m); d0 = d1; worst = Math.max(worst, w.res); push(2, d1, w); if (d1 >= D) break;
    dt *= Math.min(2, Math.max(.3, step / Math.max(gain, step * .2))); if (k % 4 === 3) stiff();
  }
  return { log, play: pT, tipPlay: pB, sec, worst, teeth, F };
}
