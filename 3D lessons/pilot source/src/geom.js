/* From measured teeth to what the mechanics needs. */
import { D2R, R2D } from './mech.js';
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const PRESC = { MBT: { name: 'MBT', lower: -6 }, Roth: { name: 'Roth', lower: -1 } };
export const ORDER = [42, 41, 31, 32], TUBES = [46, 36];
export const CREST = 1.5, CRES = .24, INOUT = 1.45;                          // INOUT: tooth surface to the middle of the slot, mm
export const toJaw = (t, X, Y, Z) => [0, 1, 2].map(k => t.cej[k] + t.mes[k] * X + t.axis[k] * Y + t.labial[k] * Z);
/* flat fit of the lip side around a bracket: depth, slope up the crown, slope across */
export function facing(t, Y, X = 0, ry = 1.1, rx = 1.0) {
  const f = t.face, S = { n: 0, z: 0, y: 0, x: 0, yy: 0, xx: 0, zy: 0, zx: 0, xy: 0 };
  for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) { const z = f.z[j * f.nx + i], x = f.x0 + i * f.st - X, y = f.y0 + j * f.st - Y; if (z == null || Math.abs(x) > rx || Math.abs(y) > ry) continue; S.n++; S.z += z; S.y += y; S.x += x; S.yy += y * y; S.xx += x * x; S.zy += z * y; S.zx += z * x; S.xy += x * y; }
  const n = S.n, my = S.y / n, mx = S.x / n, mz = S.z / n, vy = S.yy / n - my * my, vx = S.xx / n - mx * mx, cy = S.zy / n - mz * my, cx = S.zx / n - mz * mx;
  const sy = cy / vy, sx = cx / vx; return { z: mz - sy * my - sx * mx, sy, sx };
}
export function bracket(t, h, inout = INOUT, X = 0) {                         // h: slot height from the biting edge, mm
  const Y = t.edge[1] - h, f = facing(t, Y, X, t.n === 6 ? 1.3 : 1.1, t.n === 6 ? 1.6 : 1.0);
  const norm = v => { const l = Math.hypot(...v); return v.map(a => a / l); };
  const v = norm([0, 1, f.sy]), a = norm([1, 0, f.sx]); let n = norm([a[1] * v[2] - a[2] * v[1], a[2] * v[0] - a[0] * v[2], a[0] * v[1] - a[1] * v[0]]); if (n[2] < 0) n = n.map(q => -q);
  const J = w => [0, 1, 2].map(k => t.mes[k] * w[0] + t.axis[k] * w[1] + t.labial[k] * w[2]);
  const P = [X, Y, f.z], up = J(v), out = J(n), side = J(a), base = toJaw(t, ...P), slot = base.map((q, k) => q + out[k] * inout);
  return { local: { P, up: v, out: n, side: a }, up, out, side, base, slot, lean: Math.atan2(up[0] * t.u[0] + up[2] * t.u[2], up[1]) };
}
export function cres(t) { return toJaw(t, 0, -(CREST + CRES * (t.lr - CREST)), 0); }
export function setup(jaw, o) {
  const by = f => jaw.teeth.find(t => t.fdi === f), h = o.height ?? 3.5, tq = PRESC[o.presc || 'MBT'].lower * D2R;
  const teeth = ORDER.map(f => {
    const t = by(f), c = cres(t), b = bracket(t, h), u = [t.u[0], t.u[2]], pr = p => [(p[0] - c[0]) * u[0] + (p[2] - c[2]) * u[1], p[1] - c[1]];
    const e = pr(toJaw(t, ...t.edge)), ap = pr(toJaw(t, ...t.apex)), s = pr(b.slot), a = (o.start && o.start[f] || 0) * D2R;
    // a tooth that starts more upright or more tipped keeps its biting edge where it was
    const ex = e[0] * Math.cos(a) + e[1] * Math.sin(a), ey = e[1] * Math.cos(a) - e[0] * Math.sin(a);
    return { fdi: f, c, u, s, edge: e, apex: ap, root: t.lr, sgn: -1, slotAngle: b.lean - tq, lean: b.lean, long: Math.atan2(e[0] - ap[0], e[1] - ap[1]), start: a, x0: a ? e[0] - ex : 0, y0: a ? e[1] - ey : 0, br: b };
  });
  const lev = teeth.reduce((s, t) => s + t.c[1] + t.s[1], 0) / 4;
  // the molar tube is bonded level with the incisor slots, so the flat wire lies in it without a bend
  const tb = TUBES.map(f => { const t = by(f); let k = 3.2, b; for (let i = 0; i < 6; i++) { b = bracket(t, k, 1.7, .4); k += b.slot[1] - lev; k = Math.min(5.5, Math.max(1.5, k)); } return { fdi: f, t, b, h: k, p: [b.slot[0], b.slot[2]] }; });
  // the wire runs just outside the teeth it passes
  const pass = q => [5, 4, 3].map(n => { const t = by((q + 4) * 10 + n) || by(q * 10 + n), m = t.bulge + 1.15; return [t.cej[0] + t.u[0] * m, t.cej[2] + t.u[2] * m]; });
  const R = pass(4), L = pass(3).reverse();
  function path(tubes, at, gap = 2) {
    const P = [tb[0].p, ...R, ...at, ...L, tb[1].p], tan = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; return [b[0] - a[0], b[1] - a[1]]; });
    const pts = [], held = [], dirs = [], hold = { 0: 1, 4: 1, 5: 1, 6: 1, 7: 1, 11: 1 };
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(2, Math.ceil(l / gap)), T = [tan[i], tan[i + 1]].map(t => { const m = Math.hypot(...t); return [t[0] / m * l, t[1] / m * l]; });
      for (let j = 0; j < k; j++) { const s = j / k, s2 = s * s, s3 = s2 * s, h1 = 2 * s3 - 3 * s2 + 1, h2 = s3 - 2 * s2 + s, h3 = -2 * s3 + 3 * s2, h4 = s3 - s2; if (!j && hold[i]) held.push(pts.length); pts.push({ x: h1 * a[0] + h2 * T[0][0] + h3 * b[0] + h4 * T[1][0], z: h1 * a[1] + h2 * T[0][1] + h3 * b[1] + h4 * T[1][1] }); } }
    held.push(pts.length); pts.push({ x: P[11][0], z: P[11][1] });
    for (const i of held) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); dirs.push({ x: (b.x - a.x) / l, z: (b.z - a.z) / l }); }
    return { pts, held, dirs };
  }
  return { teeth, tubes: { level: lev }, tb, path };
}
/* readings for one tooth at one moment */
export function reading(t, s) {
  const c = Math.cos(s.a), sn = Math.sin(s.a), at = p => [s.x + p[0] * c + p[1] * sn, s.y + p[1] * c - p[0] * sn], e = at(t.edge), a = at(t.apex);
  return { lean: (t.long + s.a) * R2D, turn: (s.a - t.start) * R2D, edgeF: e[0] - t.edge[0], edgeUp: e[1] - t.edge[1], apexF: a[0] - (t.x0 + t.apex[0] * Math.cos(t.start) + t.apex[1] * Math.sin(t.start)), cresF: s.x - t.x0, cresUp: s.y - t.y0 };
}
