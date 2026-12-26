import { describe, expect, it } from 'vitest';
import { hallOf, hang, isMuseum, movedByHand, sparkPlace, unhang } from '@/lib/space/hall';
import { blankObject, objectToRow, resolveSpace, rowToObject, type SpaceObject } from '@/lib/space/model';

const planet = (patch: Partial<SpaceObject> = {}) => blankObject('planet', 'c', { id: 'p', size: 4, saved: true, ...patch });
const page = (i: number, patch: Partial<SpaceObject> = {}) => blankObject('slide', 'c', { id: `s${i}`, topicId: `t${i}`, parentId: 'p', order: i, pos: [i * 10, 1, 2], saved: true, ...patch });
const far = (a: number[], b: number[]) => Math.hypot(...a.map((v, k) => v - b[k]));

describe('museum inside a planet', () => {
  it('hangs pages side by side, never one in front of another', () => {
    for (const n of [1, 2, 3, 7, 12, 30, 80]) {
      const sizes = Array.from({ length: n }, (_, i) => 3 + (i % 3));
      const { spots, radius } = hallOf(sizes, 4);
      expect(spots).toHaveLength(n);
      for (let i = 0; i < n; i += 1) {
        // Outside of what stands in the middle.
        expect(Math.hypot(spots[i].pos[0], spots[i].pos[2])).toBeGreaterThan(2 + 1);
        for (let j = 0; j < i; j += 1) {
          const [a, b] = [spots[i].pos, spots[j].pos];
          // Not the same place, seen from the middle: either beside or clearly above.
          const width = (sizes[i] + sizes[j]) / 2;
          expect(far(a, b) > width * 0.98 || Math.abs(a[1] - b[1]) > Math.min(sizes[i], sizes[j]) * 0.5).toBe(true);
        }
      }
      expect(radius).toBeGreaterThan(0);
    }
  });

  it('walks to the right from page to page', () => {
    const { spots } = hallOf([4, 4, 4, 4]);
    for (let i = 1; i < spots.length; i += 1) expect(spots[i].angle).toBeGreaterThan(spots[i - 1].angle);
  });

  it('remembers where a page stood before, and never writes the hung place to the table', () => {
    const all = hang([planet(), page(0), page(1)]);
    const s = all.find((o) => o.id === 's1')!;
    expect(s.pos).not.toEqual([10, 1, 2]);
    expect(unhang(s).pos).toEqual([10, 1, 2]);
    expect(objectToRow(s, null).x).toBe(10);
    // Hanging again changes nothing.
    expect(hang(all).find((o) => o.id === 's1')).toEqual(s);
  });

  it('leaves a page alone that was put somewhere by hand, and keeps that', () => {
    const all = hang([planet(), page(0), page(1), page(2)]);
    const s = all.find((o) => o.id === 's1')!;
    const moved = movedByHand(s, { ...s, pos: [1, 2, 3] });
    expect(moved.own).toBe(true);
    const back = rowToObject(JSON.parse(JSON.stringify(objectToRow(moved, null))))!;
    expect([back.own, back.pos]).toEqual([true, [1, 2, 3]]);
    expect(hang([planet(), page(0), back, page(2)]).find((o) => o.id === 's1')!.pos).toEqual([1, 2, 3]);
    // Nobody else moves because of it.
    expect(hang([planet(), page(0), back, page(2)]).find((o) => o.id === 's2')!.pos).toEqual(all.find((o) => o.id === 's2')!.pos);
    // Turning counts as well; making it larger does not take it off the wall.
    expect(movedByHand(s, { ...s, quat: [0, 0, 0, 1] }).own).toBe(true);
    expect(movedByHand(s, { ...s, size: s.size * 2 }).own).toBe(false);
  });

  it('is not used where pages were arranged another way, nor for pages without a planet', () => {
    expect(isMuseum(planet({ inside: 'free' }))).toBe(false);
    const free = [planet({ inside: 'free' }), page(0), page(1, { parentId: null })];
    expect(hang(free)).toBe(free);
    const course = { id: 'c', title: 'C', topics: [{ id: 't0', title: 'A' }, { id: 't1', title: 'B' }] } as never;
    const out = resolveSpace([course], [planet({ in_path: true } as never), page(0), page(1, { parentId: null })]);
    expect(out.find((o) => o.id === 's0')!.stored).toBeTruthy();
    expect(out.find((o) => o.id === 's1')!.stored).toBeFalsy();
  });

  it('puts the lights of its pages round a planet, not inside it', () => {
    for (let i = 0; i < 40; i += 1) expect(Math.hypot(...sparkPlace(i, 40))).toBeGreaterThan(0.55);
  });
});
