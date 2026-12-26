/**
 * What a key press means while presenting, and what comes next.
 *
 * Clickers are keyboards: most send PageDown/PageUp, others the arrow keys,
 * Space or Enter. All of them mean "next thing" here, so any clicker works.
 * The next thing is the page's own media that is not on the page already, one
 * after another, and then the next page. It never stops half way.
 */
export type Press = 'next' | 'back' | 'nextPage' | 'previousPage';

type KeyLike = { key: string; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean };

export function pressOf(e: KeyLike): Press | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  switch (e.key) {
    case 'ArrowRight':
    case 'PageDown':
      return 'next';
    case ' ':
    case 'Spacebar':
    case 'Enter':
      return e.shiftKey ? 'back' : 'next';
    case 'ArrowLeft':
    case 'PageUp':
    case 'Backspace':
      return 'back';
    case 'ArrowDown':
      return 'nextPage';
    case 'ArrowUp':
      return 'previousPage';
    default:
      return null;
  }
}

/** Something reached with the Tab key, or a film that was clicked, keeps its own Enter and Space. */
export function keepsOwnPress(e: KeyLike & { target?: EventTarget | null }): boolean {
  if (e.key !== ' ' && e.key !== 'Spacebar' && e.key !== 'Enter') return false;
  const el = e.target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  if (e.key !== 'Enter' && el.closest('video, audio')) return true;
  const control = el.closest('button, a[href], summary, [role="button"], [role="slider"]');
  try { return !!control?.matches(':focus-visible'); } catch { return false; }
}

export interface Showing {
  /** How many things this stop shows one by one. */
  count: number;
  /** The one that is open, or null. */
  open: number | null;
  /** The last one that was shown at this stop; -1 before the first. */
  seen: number;
  /** The stop is the thing itself, such as a lesson planet: there is no page behind it. */
  whole?: boolean;
}

export type Move = { open: number } | { close: true } | { page: 1 | -1 };

export function moveOf(dir: 1 | -1, s: Showing): Move {
  if (dir === 1) {
    const to = (s.open ?? s.seen) + 1;
    return to < s.count ? { open: to } : { page: 1 };
  }
  if (s.open === null || s.whole) return { page: -1 };
  return s.open > 0 ? { open: s.open - 1 } : { close: true };
}

/** Minutes and seconds, and hours once there are any. */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

export interface Ahead { key: string; url: string; name: string; posterUrl?: string | null }

/**
 * Which lessons stay loaded: the open one first, then what comes next. Few at a
 * time, because each is a 3D scene of its own. Always in the same order, since a
 * frame that changes its place in the page starts from the beginning.
 */
export function lessonsToKeep(open: Ahead | null, coming: Ahead[], most = 2): Ahead[] {
  const out = new Map<string, Ahead>();
  for (const l of open ? [open, ...coming] : coming) if (out.size < most && !out.has(l.key)) out.set(l.key, l);
  return [...out.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}
