import { useEffect, useRef } from 'react';

/**
 * Listens for keys on the window with one listener that stays put.
 *
 * A listener that is taken off and put back whenever something it uses changes
 * can miss a press: the first key wakes the controls, the screen is drawn again
 * between two listeners of the same press, and the new one was not there when
 * the press began. The handler here is always the latest; the listener never moves.
 *
 * Handlers must ask `shouldIgnoreShortcut` first, like every other one.
 */
/* first: hears a key before everything else on the page, for a screen that covers the rest. */
export function useWindowKeys(handler: (e: KeyboardEvent) => void, on = true, first = false) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!on) return;
    const listen = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener('keydown', listen, first);
    return () => window.removeEventListener('keydown', listen, first);
  }, [on, first]);
}
