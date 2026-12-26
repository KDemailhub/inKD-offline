import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  arrange, blankObject, coreId, facing, fitDistance, fromAngles, galaxyPlace, objectToRow, pathStops, remapSpaceRows, resolveSpace,
  rowToObject, slideId, toAngles, zoomFlight, type Arrangement, type SpaceRow,
} from '@/lib/space/model';

const topics = (n: number, c = 'a') => Array.from({ length: n }, (_, i) => ({ id: `${c}${i}`, title: `T${i}` }));

describe('space model', () => {
  it('gives every topic one place, and keeps saved places', () => {
    const saved = blankObject('slide', 'c', { id: slideId('a1'), topicId: 'a1', pos: [9, 8, 7], order: 5, saved: true });
    const dup = { ...saved, id: 'copy', pos: [0, 0, 0] as [number, number, number] };
    const gone = { ...saved, id: 'x', topicId: 'deleted' };
    const all = resolveSpace([{ id: 'c', title: 'C', topics: topics(4) }], [saved, dup, gone]);
    const slides = all.filter((o) => o.kind === 'slide');
    expect(slides.map((s) => s.topicId).sort()).toEqual(['a0', 'a1', 'a2', 'a3']);
    expect(slides.find((s) => s.topicId === 'a1')!.pos).toEqual([9, 8, 7]);
    expect(slides.find((s) => s.topicId === 'a1')!.label).toBe('T1');
    expect(pathStops(all, 'c').map((o) => o.topicId)).toEqual(['a0', 'a1', 'a2', 'a3']);
  });

  it('finds free spots for slides added later', () => {
    const first = resolveSpace([{ id: 'c', title: 'C', topics: topics(6) }], []).filter((o) => o.kind === 'slide').map((o) => ({ ...o, saved: true }));
    const all = resolveSpace([{ id: 'c', title: 'C', topics: topics(10) }], first).filter((o) => o.kind === 'slide');
    expect(all).toHaveLength(10);
    all.forEach((a, i) => all.slice(0, i).forEach((b) => expect(Math.hypot(...a.pos.map((v, k) => v - b.pos[k]))).toBeGreaterThan(4)));
  });

  it('survives a round trip through the table and damaged rows', () => {
    const o = blankObject('star', 'c', { id: 's', mediaId: 'm', quat: fromAngles(20, 30, 40), pin: [1, 2, 3], parentId: 'p', inPath: false, saved: true });
    const back = rowToObject(JSON.parse(JSON.stringify(objectToRow(o, 't'))))!;
    back.quat.forEach((v, i) => expect(v).toBeCloseTo(o.quat[i], 12));
    expect({ ...back, quat: o.quat }).toEqual(o);
    const bad = rowToObject({ id: 'b', course_id: 'c', kind: 'space-slide', x: null, width: 0, style: { quat: [0, 0, 0, 0], pin: 'no' } } as unknown as SpaceRow)!;
    expect(bad.quat).toEqual([0, 0, 0, 1]);
    expect(bad.pos).toEqual([0, 0, 0]);
    expect(bad.size).toBeGreaterThan(0);
    expect(rowToObject({ kind: 'rect' } as SpaceRow)).toBeNull();
  });

  it('falls back to the galaxy when a planet is gone', () => {
    const s = blankObject('slide', 'c', { id: 's', topicId: 'a0', parentId: 'gone', saved: true });
    expect(resolveSpace([{ id: 'c', title: 'C', topics: topics(1) }], [s]).find((o) => o.id === 's')!.parentId).toBeNull();
    expect(resolveSpace([{ id: 'c', title: 'C', topics: topics(2) }], []).filter((o) => o.parentId === coreId('c'))).toHaveLength(2);
  });

  it('uses the same angles as the 3D engine, both ways', () => {
    for (const [y, p, r] of [[0, 0, 0], [30, -20, 45], [170, 80, -120], [-90, 10, 179]]) {
      const q = fromAngles(y, p, r);
      const e = new THREE.Quaternion().setFromEuler(new THREE.Euler(p * Math.PI / 180, y * Math.PI / 180, r * Math.PI / 180, 'YXZ'));
      expect(Math.abs(e.dot(new THREE.Quaternion(...q)))).toBeCloseTo(1, 6);
      const a = toAngles(q);
      expect([a.yaw, a.pitch, a.roll].map((v) => Math.round(v) + 0)).toEqual([y, p, r]);
    }
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...facing([1, 2, 3], [4, 6, 3])));
    expect(front.toArray().map((v) => +v.toFixed(4))).toEqual([0.6, 0.8, 0]);
  });

  it.each(['halo', 'orbit', 'wall', 'helix', 'sphere'] as Arrangement[])('%s never stacks slides or buries them in the planet', (kind) => {
    for (const n of [1, 2, 5, 12, 40]) {
      const spots = arrange(kind, n, 6.4, 9);
      expect(spots).toHaveLength(n);
      spots.forEach((s, i) => {
        expect([...s.pos, ...s.quat].every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...s.pos)).toBeGreaterThan(4.5);
        for (let j = 0; j < i; j += 1) {
          expect(Math.hypot(...s.pos.map((v, k) => v - spots[j].pos[k]))).toBeGreaterThan(3.4);
        }
      });
    }
  });

  it('re-addresses exported places on import', () => {
    const mk = (k: any, p: any) => objectToRow(blankObject(k, 'c', p), 't');
    const rows = [mk('galaxy', { id: 'space-galaxy-c' }), mk('slide', { id: slideId('a0'), topicId: 'a0', parentId: 'p' }), mk('slide', { id: slideId('a9'), topicId: 'a9' }),
      mk('planet', { id: 'p', mediaId: 'm' }), mk('star', { id: 's', mediaId: 'lost' }), mk('note', { id: 'n', parentId: coreId('c') })];
    const maps = { course: new Map([['c', 'C2']]), topic: new Map([['a0', 'A2']]), media: new Map([['m', 'M2']]) };
    let i = 0;
    const got = remapSpaceRows(rows, maps, () => `new${(i += 1)}`, false).map((r) => rowToObject(r)!);
    expect(got.map((o) => o.kind)).toEqual(['slide', 'planet', 'note']);
    expect(got[0]).toMatchObject({ id: slideId('A2'), topicId: 'A2', courseId: 'C2', parentId: got[1].id });
    expect(got[1].mediaId).toBe('M2');
    expect(got[2].parentId).toBe(coreId('C2'));
    expect(remapSpaceRows(rows, maps, () => 'z', true).some((r) => r.kind === 'space-galaxy')).toBe(true);
  });

  it('keeps courses apart', () => {
    const p = Array.from({ length: 60 }, (_, i) => galaxyPlace(i));
    p.forEach((a, i) => p.slice(0, i).forEach((b) => expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(46)));
  });

  it('leaves courses where they are when others are added, moved or reordered', () => {
    const cs = Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, title: 'T', created_at: `2026-01-0${i + 1}` }));
    const at = (courses: typeof cs, saved: any[] = []) => new Map(resolveSpace(courses, saved).filter((o) => o.kind === 'galaxy').map((o) => [o.courseId, o.pos]));
    const before = at(cs.slice(0, 5));
    const reordered = at([cs[5], ...cs.slice(0, 5).reverse()]);
    before.forEach((pos, id) => expect(reordered.get(id)).toEqual(pos));
    // One course is dragged onto the spot the next new course would get.
    const g = blankObject('galaxy', 'c1', { id: 'space-galaxy-c1', pos: galaxyPlace(5), saved: true } as any);
    const after = at(cs, [g]);
    for (const id of ['c0', 'c2', 'c3', 'c4']) expect(after.get(id)).toEqual(before.get(id));
    const all = [...after.values()];
    all.forEach((a, i) => all.slice(0, i).forEach((b) => expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(40)));
  });

  it('flies from start to finish, pulling back on a long trip', () => {
    for (const [gap, a, b] of [[0, 10, 2], [30, 8, 8], [900, 8, 0.2], [0.001, 5, 500]]) {
      const f = zoomFlight(gap, a, b);
      expect(f.at(0).dist).toBeCloseTo(a, 5);
      expect(f.at(1)).toEqual({ along: 1, dist: b });
      expect(f.at(0.9999).dist / b).toBeCloseTo(1, 1);
      let last = 0;
      for (let t = 0; t <= 1.0001; t += 0.05) {
        const s = f.at(t);
        expect(Number.isFinite(s.dist) && s.dist > 0).toBe(true);
        expect(s.along).toBeGreaterThanOrEqual(last - 1e-9);
        last = s.along;
      }
    }
    expect(zoomFlight(900, 8, 8).at(0.5).dist).toBeGreaterThan(200);
    expect(fitDistance(16, 9, 50, 16 / 9, 1)).toBeCloseTo(9 / 2 / Math.tan((25 * Math.PI) / 180), 4);
  });
});
