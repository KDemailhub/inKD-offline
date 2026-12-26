import { describe, expect, it } from 'vitest';
import { canCover, judge, toCheck, type Looked } from './found';

const line = (t: string, y = 0.1): Looked['lines'][number] => ({ t, b: [0.1, y, 0.3, 0.02] });
const face = (rows: number): Looked['faces'][number] => [0.2, 0.2, 0.2, 0.3, rows];

describe('judge', () => {
  it('covers every stamp on an X-ray that carries a name', () => {
    const found = judge({ faces: [], lines: [line('JANE EXAMPLE 10 F'), line('02-03-2026', 0.2), line('Imaging centre', 0.9)] });
    expect(found.map((f) => f.why)).toEqual(['text', 'text', 'text']);
  });
  it('leaves teaching text alone', () => {
    for (const t of ['9 years, Class I', 'Patient 15', 'Dr. Example', '0.3 mm per contact', 'Treatment duration 18 months', '8 F']) {
      expect(judge({ faces: [], lines: [line(t)] })).toEqual([]);
    }
  });
  it('covers only the matching lines on a page of text', () => {
    const lines = Array.from({ length: 30 }, (_, i) => line(`Plain sentence number ${i}`, i / 40));
    lines[4] = line('Patient name: Jane Example');
    expect(judge({ faces: [], lines })).toHaveLength(1);
  });
  it('covers the eyes of an open face', () => {
    const [f] = judge({ faces: [face(0)], lines: [] });
    expect(f.why).toBe('face');
    expect(f.box[1]).toBeGreaterThan(0.2);
    expect(f.box[1] + f.box[3]).toBeLessThan(0.4);
  });
  it('does not ask about faces that already wear a bar', () => {
    expect(judge({ faces: [face(6)], lines: [] })).toEqual([]);
    expect(judge({ faces: [face(6), face(5), face(1)], lines: [] })).toEqual([]);
  });
  it('keeps every cover inside the picture', () => {
    for (const { box: [x, y, w, h] } of judge({ faces: [[0.9, 0.9, 0.3, 0.3, 0]], lines: [{ t: 'Name: X', b: [0, 0, 1, 0.05] }] })) {
      expect(Math.min(x, y, w, h)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + w, y + h)).toBeLessThanOrEqual(1.0001);
    }
  });
});

describe('toCheck', () => {
  const found = [{ why: 'face', box: [0, 0, 1, 1] }];
  it('asks once', () => {
    expect(toCheck({ type: 'image', metadata: { privacy: { v: 1, found } } })).toBe(true);
    expect(toCheck({ type: 'image', metadata: { privacy: { v: 1, found, fine: true } } })).toBe(false);
    expect(toCheck({ type: 'image', metadata: { privacy: { v: 1, found }, covers: { boxes: [[0, 0, 1, 1]] } } })).toBe(false);
    expect(toCheck({ type: 'image', metadata: null })).toBe(false);
  });
  it('knows which files can be covered', () => {
    expect(canCover({ type: 'image', name: 'a.jpg' })).toBe(true);
    expect(canCover({ type: 'image', name: 'a.gif' })).toBe(false);
    expect(canCover({ type: 'video', name: 'a.mp4' })).toBe(false);
  });
});
