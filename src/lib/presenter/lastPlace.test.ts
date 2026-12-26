import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keepPlace, lastPlaces } from './lastPlace';
describe('continue where you left off', () => {
  const kept = new Map<string, string>();
  beforeEach(() => { kept.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }); });
  it('keeps one place per course, newest first, and forgets a finished talk', () => {
    keepPlace('a', 'a3', false); keepPlace('b', 'b2', false); keepPlace('a', 'a5', false);
    expect(lastPlaces().map((p) => p.page)).toEqual(['a5', 'b2']);
    keepPlace('a', 'a9', true);
    expect(lastPlaces().map((p) => p.course)).toEqual(['b']);
  });
  it('survives nonsense', () => { localStorage.setItem('inkd.last.places', '{'); expect(lastPlaces()).toEqual([]); });
});
