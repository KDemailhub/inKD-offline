import { describe, expect, it } from 'vitest';
import { lengthText, pace, plannedMinutes } from './pace';
const M = 60_000;
const pages = [{ id: 'a', extras: { minutes: 2 } }, { id: 'b', extras: { minutes: 3 } }, { id: 'c' }] as any[];
describe('pace', () => {
  it('counts down on a page and says when it is over', () => {
    expect(pace(pages, 'b', M, 3 * M)).toEqual({ here: 2 * M, late: 0 });
    expect(pace(pages, 'b', 4 * M, 6 * M)).toEqual({ here: -M, late: M });
  });
  it('is ahead when pages were quicker, and silent without a plan', () => {
    expect(pace(pages, 'b', 0, M).late).toBe(-M);
    expect(pace(pages, 'c', M, 6 * M)).toEqual({ here: null, late: M });
    expect(pace(pages, null, 0, 9 * M)).toEqual({ here: null, late: 0 });
  });
  it('adds up and reads well', () => {
    expect(plannedMinutes(pages)).toBe(5);
    expect([lengthText(35), lengthText(60), lengthText(70), lengthText(0.5)]).toEqual(['35 min', '1 h', '1 h 10 min', '0.5 min']);
  });
});
