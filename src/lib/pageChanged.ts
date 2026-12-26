/**
 * The text of a page was replaced from outside its editor (Undo, tidying).
 * An editor that has the page open keeps its own copy and must take the new
 * one, or its next save would bring the old text back.
 */
import { useEffect, useRef } from 'react';

const EVENT = 'inkd:page-changed';
export const announcePage = (id: string, content: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: { id, content } }));

export function usePageChanged(id: string | null | undefined, take: (content: string) => void) {
  const latest = useRef(take);
  latest.current = take;
  useEffect(() => {
    const hear = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.id === id) latest.current(d.content); };
    window.addEventListener(EVENT, hear);
    return () => window.removeEventListener(EVENT, hear);
  }, [id]);
}
