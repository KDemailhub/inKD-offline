import { describe, expect, it } from 'vitest';
import { fillMissingFrames } from '@/lib/frameLayout';

describe('fillMissingFrames', () => {
  it('gives every slide a place of its own when the canvas was never opened', () => {
    const out = fillMissingFrames<{ topic_id: string; x?: number; y?: number }>([], ['a', 'b', 'c', 'd', 'e']);
    expect(out.map((f) => f.topic_id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(new Set(out.map((f) => `${f.x},${f.y}`)).size).toBe(5);
  });

  it('keeps what is already placed and adds only the rest', () => {
    const placed = { topic_id: 'b', x: 7, y: 9, hidden: true };
    const out = fillMissingFrames([placed], ['a', 'b']);
    expect(out[0]).toBe(placed);
    expect(out).toHaveLength(2);
    expect(out[1].topic_id).toBe('a');
  });
});
