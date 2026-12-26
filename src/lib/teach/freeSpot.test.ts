import { describe, expect, it } from 'vitest';
import { freeSpot } from './freeSpot';
describe('freeSpot', () => {
  it('goes below a title', () => expect(freeSpot([{ x: 5, y: 5, w: 90, h: 14 }], 52)).toMatchObject({ y: 21, w: 84 }));
  it('goes beside a tall picture', () => { const s = freeSpot([{ x: 5, y: 5, w: 90, h: 10 }, { x: 5, y: 20, w: 44, h: 75 }], 52)!; expect(s.x).toBe(52); expect(s.y).toBeGreaterThan(14); });
  it('says so when a page is full', () => expect(freeSpot([{ x: 0, y: 0, w: 100, h: 100 }], 60)).toBeNull());
  it('is lower when there is little room below', () => expect(freeSpot([{ x: 5, y: 5, w: 90, h: 55 }], 52, 32)).toMatchObject({ y: 62, h: 34 }));
});
