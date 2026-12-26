import { describe, expect, it } from 'vitest';
import { fullWidth } from './FullPicture';

describe('fullWidth', () => {
  it('fills the height for tall pictures and the width for wide ones', () => {
    expect(fullWidth(1000, 2000)).toBe('min(94vw, calc(88dvh * 0.5000), 3000px)');
    expect(fullWidth(4000, 1000)).toContain('* 4.0000');
  });
  it('does not blow up a tiny picture beyond three times', () => {
    expect(fullWidth(200, 200)).toContain('600px');
  });
});
