/** Small physical manners shared by the whole app. */
import { useCallback, useRef } from 'react';

/** Arrives without passing its goal: for lists, where a bounce would look restless. */
export const SETTLE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Put on a list or grid: when something leaves, arrives or changes places, the
 * others glide to where they now belong instead of jumping.
 */
export function useSettle<T extends HTMLElement = HTMLDivElement>() {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((list: T | null) => {
    stop.current?.();
    stop.current = null;
    if (!list || typeof MutationObserver === 'undefined' || typeof list.animate !== 'function') return;
    let was = new Map<Element, [number, number]>();
    const look = () => {
      const now = new Map<Element, [number, number]>();
      if (list.children.length <= 240) for (const el of Array.from(list.children) as HTMLElement[]) now.set(el, [el.offsetLeft, el.offsetTop]);
      return now;
    };
    was = look();
    const seen = new MutationObserver(() => {
      const now = look();
      if (was.size && now.size && !calm() && list.offsetParent) {
        const fresh = [...now.keys()].filter((el) => !was.has(el));
        for (const [el, [x, y]] of now) {
          const from = was.get(el);
          if (!from) { if (fresh.length <= 3) el.animate([{ opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1 }], { duration: 260, easing: SETTLE }); continue; }
          const [dx, dy] = [from[0] - x, from[1] - y];
          if ((dx || dy) && Math.abs(dx) < 1600 && Math.abs(dy) < 700) el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 380, easing: SETTLE });
        }
      }
      was = now;
    });
    seen.observe(list, { childList: true });
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { was = look(); });
    size?.observe(list);
    stop.current = () => { seen.disconnect(); size?.disconnect(); };
  }, []);
}
