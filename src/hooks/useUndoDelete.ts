/**
 * "Deleted. Undo?" instead of "Are you sure?".
 *
 * The thing disappears at once, but is only really deleted when the five
 * seconds are over. Undo simply lets it come back: nothing was lost, so
 * nothing has to be rebuilt.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { useToastContext } from '@/hooks/useToast.tsx';

let gone: ReadonlySet<string> = new Set();
const waiting = new Map<string, () => void>();
const listeners = new Set<() => void>();
const set = (change: (s: Set<string>) => void) => { const next = new Set(gone); change(next); gone = next; listeners.forEach((f) => f()); };
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => [...waiting.values()].forEach((run) => run()));

/** Keys of everything on its way out; leave these out of lists. */
export const useGone = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => gone, () => gone);

export function useUndoDelete() {
  const { addToast } = useToastContext();
  return useCallback((keys: string | string[], message: string, run: () => unknown | Promise<unknown>, options?: { failed?: string; ms?: number }) => {
    const all = Array.isArray(keys) ? keys : [keys];
    const id = all.join('|');
    const ms = options?.ms ?? 5000;
    const finish = async () => {
      if (!waiting.delete(id)) return;
      window.clearTimeout(timer);
      try { await run(); } catch (err) { addToast(options?.failed || (err instanceof Error && err.message) || 'Could not delete it', 'error'); }
      set((s) => all.forEach((k) => s.delete(k)));
    };
    const timer = window.setTimeout(() => { void finish(); }, ms);
    waiting.set(id, () => { void finish(); });
    set((s) => all.forEach((k) => s.add(k)));
    addToast(message, 'info', {
      actionLabel: 'Undo',
      durationMs: ms,
      onAction: () => { if (!waiting.delete(id)) return; window.clearTimeout(timer); set((s) => all.forEach((k) => s.delete(k))); },
    });
  }, [addToast]);
}
