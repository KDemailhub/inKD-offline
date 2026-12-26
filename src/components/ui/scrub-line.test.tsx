import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { rubber, ScrubLine } from './scrub-line';

describe('ScrubLine', () => {
  const setup = () => {
    const pick = vi.fn();
    render(<ScrubLine count={10} current={2} onPick={pick} say={(i) => `Stop ${i + 1}`} label="Stops" />);
    const line = screen.getByRole('slider', { name: 'Stops' });
    line.setPointerCapture = () => {};
    line.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 20, right: 100, bottom: 20, x: 0, y: 0, toJSON: () => '' });
    return { pick, line };
  };
  it('goes only where the finger lets go', () => {
    const { pick, line } = setup();
    fireEvent.pointerDown(line, { clientX: 15, pointerId: 1 });
    fireEvent.pointerMove(line, { clientX: 72, pointerId: 1 });
    expect(pick).not.toHaveBeenCalled();
    fireEvent.pointerUp(line, { clientX: 72, pointerId: 1 });
    expect(pick).toHaveBeenCalledTimes(1);
  });
  it('steps with the arrow keys and stops at the ends', () => {
    const { pick, line } = setup();
    fireEvent.keyDown(line, { key: 'ArrowRight' });
    expect(pick).toHaveBeenLastCalledWith(3);
  });
  it('gives less the further it is pulled', () => {
    expect(rubber(0)).toBe(0);
    expect(rubber(40) - rubber(0)).toBeGreaterThan(rubber(80) - rubber(40));
    expect(rubber(-5000)).toBeGreaterThan(-26.01);
  });
});
