import { useCallback, useMemo } from 'react';
import { create } from 'zustand';
import type { Course } from '@/hooks/useCourses';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import { useLicense } from '@/contexts/LicenseContext';
import { toCheck } from '@/lib/privacy/found';

interface Ask { ids: string[]; go: (() => void) | null; action: string }
export const useAsk = create<{ ask: Ask | null; open: (a: Ask) => void; close: () => void }>((set) => ({
  ask: null, open: (ask) => set({ ask }), close: () => set({ ask: null }),
}));

type Pages = Pick<Course, 'topics'>;
/** Pictures of these pages that may show who a patient is, and that nobody has decided about. */
export function picturesToCheck(courses: Pages[], media: MediaItem[]): MediaItem[] {
  const open = media.filter(toCheck);
  if (!open.length) return [];
  const topics = courses.flatMap((c) => c.topics ?? []);
  const ids = new Set(topics.map((t) => t.id));
  const text = topics.map((t) => t.content ?? '').join('\n');
  return open.filter((m) => m.topic_ids?.some((id) => ids.has(id)) || text.includes(m.id) || text.includes(m.storage_path) || text.includes(encodeURI(m.storage_path)));
}

const PASSED = 'inkd-shown-as-is';
const passed = (): string[] => { try { return JSON.parse(localStorage.getItem(PASSED) || '[]'); } catch { return []; } };
export const showAsIs = (ids: string[]) => { try { localStorage.setItem(PASSED, JSON.stringify([...new Set([...passed(), ...ids])].slice(-2000))); } catch { /* full */ } };

/**
 * Before others see a course: if a picture in it may name a patient, ask once.
 * With nothing to ask, `go` runs at once.
 */
export function useCheckFirst() {
  const { mediaItems } = useMedia();
  const { canManageMedia } = useLicense();
  const open = useAsk((s) => s.open);
  return useCallback((courses: Pages[], go: () => void, action = 'Present') => {
    const known = new Set(passed());
    const left = canManageMedia ? picturesToCheck(courses, mediaItems).filter((m) => !known.has(m.id)) : [];
    if (left.length) open({ ids: left.map((m) => m.id), go, action }); else go();
  }, [mediaItems, canManageMedia, open]);
}

export function usePicturesToCheck(course: Pages | null | undefined) {
  const { mediaItems } = useMedia();
  const { canManageMedia } = useLicense();
  return useMemo(() => (course && canManageMedia ? picturesToCheck([course], mediaItems) : []), [course, mediaItems, canManageMedia]);
}
