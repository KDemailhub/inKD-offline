import { describe, expect, it } from 'vitest';
import { clockText, keepsOwnPress, lessonsToKeep, moveOf, pressOf } from '@/lib/presenter/advance';

describe('clicker keys', () => {
  it('every usual key means next or back', () => {
    for (const key of ['ArrowRight', 'PageDown', ' ', 'Enter']) expect(pressOf({ key })).toBe('next');
    for (const key of ['ArrowLeft', 'PageUp', 'Backspace']) expect(pressOf({ key })).toBe('back');
    expect(pressOf({ key: 'ArrowDown' })).toBe('nextPage');
    expect(pressOf({ key: 'ArrowUp' })).toBe('previousPage');
    expect(pressOf({ key: ' ', shiftKey: true })).toBe('back');
  });
  it('leaves combinations and letters alone', () => {
    expect(pressOf({ key: 'ArrowRight', altKey: true })).toBeNull();
    expect(pressOf({ key: 'Enter', ctrlKey: true })).toBeNull();
    for (const key of ['b', '.', 'F5', 'Escape', 'Tab', 'o']) expect(pressOf({ key })).toBeNull();
  });
  it('a clicked film keeps Space, but a clicker still moves on from it', () => {
    const film = document.createElement('video');
    expect(keepsOwnPress({ key: ' ', target: film })).toBe(true);
    expect(keepsOwnPress({ key: 'PageDown', target: film })).toBe(false);
    expect(keepsOwnPress({ key: ' ', target: document.body })).toBe(false);
  });
});

describe('what comes next', () => {
  /** Presses until the page turns. */
  const walk = (count: number) => {
    let open: number | null = null, seen = -1;
    const out: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const m = moveOf(1, { count, open, seen });
      if ('page' in m) return [...out, 'page'];
      if ('open' in m) { open = seen = m.open; out.push(String(m.open)); }
    }
    return [...out, 'stuck'];
  };
  it('a page of text turns at the first press', () => expect(walk(0)).toEqual(['page']));
  it('media one by one, then the next page, never stuck', () => expect(walk(3)).toEqual(['0', '1', '2', 'page']));
  it('closing the last one does not start them again', () => expect(moveOf(1, { count: 2, open: null, seen: 1 })).toEqual({ page: 1 }));
  it('back closes the first one, then turns the page', () => {
    expect(moveOf(-1, { count: 2, open: 1, seen: 1 })).toEqual({ open: 0 });
    expect(moveOf(-1, { count: 2, open: 0, seen: 0 })).toEqual({ close: true });
    expect(moveOf(-1, { count: 2, open: null, seen: -1 })).toEqual({ page: -1 });
  });
  it('a lesson planet has no page behind it', () => expect(moveOf(-1, { count: 1, open: 0, seen: 0, whole: true })).toEqual({ page: -1 }));
});

describe('lessons kept ready', () => {
  const l = (key: string) => ({ key, url: `/${key}`, name: key });
  it('the open one and the next, never more than two, never twice', () => {
    expect(lessonsToKeep(l('b'), [l('b'), l('a'), l('c')]).map((x) => x.key)).toEqual(['a', 'b']);
    expect(lessonsToKeep(null, [])).toEqual([]);
  });
  it('keeps the same order whichever is open, so no frame moves and starts again', () => {
    expect(lessonsToKeep(l('a'), [l('b')]).map((x) => x.key)).toEqual(lessonsToKeep(l('b'), [l('a')]).map((x) => x.key));
  });
});

it('time since the start', () => {
  expect([0, 61_000, 3_725_000, -5].map(clockText)).toEqual(['0:00', '1:01', '1:02:05', '0:00']);
});
