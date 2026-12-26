import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '@/hooks/useToast.tsx';
import { ToastContainer } from '@/components/ToastContainer';
import { useGone, useUndoDelete } from './useUndoDelete';

function List({ run }: { run: () => unknown }) {
  const gone = useGone();
  const undoDelete = useUndoDelete();
  return <div>{!gone.has('a') && <p>Row</p>}<button onClick={() => undoDelete('a', 'Row deleted', run)}>Delete</button></div>;
}
const show = (run: () => unknown) => render(<ToastProvider><List run={run} /><ToastContainer /></ToastProvider>);

describe('deleting with Undo', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('hides at once and deletes when the time is over', async () => {
    const run = vi.fn();
    show(run);
    fireEvent.click(screen.getByText('Delete'));
    expect(screen.queryByText('Row')).toBeNull();
    expect(run).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    expect(run).toHaveBeenCalledTimes(1);
  });
  it('brings it back on Undo and never deletes', async () => {
    const run = vi.fn();
    show(run);
    fireEvent.click(screen.getByText('Delete'));
    fireEvent.click(screen.getByText('Undo'));
    expect(screen.getByText('Row')).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(9000); });
    expect(run).not.toHaveBeenCalled();
  });
  it('shows it again when the deletion is refused', async () => {
    show(() => Promise.reject(new Error('Not allowed')));
    fireEvent.click(screen.getByText('Delete'));
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    expect(screen.getByText('Row')).toBeTruthy();
    expect(screen.getByText('Not allowed')).toBeTruthy();
  });
});
