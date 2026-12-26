import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Course } from '@/hooks/useCourses';
import { useAuth } from '@/hooks/useAuth';
import { resolveSpace, type SpaceObject } from '@/lib/space/model';
import { flushSpace, getSpaceState, loadSpace, resetSpace, setCourseAdminLookup, subscribeSpace } from '@/lib/space/store';

let ownerId: string | null = null;

/**
 * Start afresh only when somebody else signs in. A view that has just opened
 * does not know who is signed in for a moment; that is not another person, and
 * forgetting everything then would lose changes that are still being saved.
 */
export function spaceBelongsTo(userId: string | null) {
  if (!userId || ownerId === userId) return;
  if (ownerId) resetSpace();
  ownerId = userId;
}

/** The whole 3D space for the given courses. `enabled` false costs nothing. */
export function useSpace(courses: Course[], enabled = true) {
  const state = useSyncExternalStore(subscribeSpace, getSpaceState);
  const { user } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!enabled) return;
    spaceBelongsTo(userId);
    void loadSpace();
    const flush = () => { void flushSpace(); };
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, [enabled, userId]);

  useEffect(() => {
    if (!enabled) return;
    const admins = new Map(courses.map((c) => [c.id, (c as any).admin_name ?? null]));
    setCourseAdminLookup((id) => admins.get(id) ?? null);
  }, [courses, enabled]);

  const objects = useMemo<SpaceObject[]>(
    () => (enabled && state.loaded ? resolveSpace(courses, state.saved) : []),
    [enabled, state.loaded, state.saved, courses],
  );
  return { ...state, objects };
}
