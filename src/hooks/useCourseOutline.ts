import { useCallback, useMemo } from 'react';
import { useCourses, type Course, type Topic } from '@/hooks/useCourses';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import { useSpace } from '@/hooks/useSpace';
import { resolveSpace, rowToObject, objectToRow, remapSpaceRows, type SpaceObject } from '@/lib/space/model';
import { commitSpace, getSpaceState, loadSpace, undoSpace } from '@/lib/space/store';
import {
  LOOSE, addTopicGroup, hasTopics, moveTopicGroup, outlineOf, placePage, plannedOutline, removeTopicGroup, shiftPage,
  type OutlineChange, type OutlineGroup, type OutlinePlan,
} from '@/lib/space/outline';

const sorted = (course: Course): Course => ({ ...course, topics: [...(course.topics ?? [])].sort((a, b) => a.sort_order - b.sort_order) });
const ready = async () => { if (!getSpaceState().loaded) await loadSpace(); };
/** The course's space as it is this moment, including changes made since the last render. */
const spaceOf = (course: Course) => resolveSpace([course], getSpaceState().saved);

/** Save changes to one course; everything that has no saved place yet keeps the one it has now. */
function save(label: string, course: Course, items: (SpaceObject | { id: string; remove: true })[]) {
  if (!items.length) return;
  const own = new Set(items.map((o) => o.id));
  commitSpace(label, [...spaceOf(course).filter((o) => !o.saved && o.kind !== 'galaxy' && !own.has(o.id)), ...items]);
}

/** Give a freshly made course its topics. */
export async function saveOutline(courseId: string, plan: OutlinePlan[]) {
  await ready();
  commitSpace('Add topics', plannedOutline(courseId, plan, () => crypto.randomUUID()));
}

/** Give the copy of a course the same planets, places and floating media. */
export async function copySpace(fromCourseId: string, toCourseId: string, topicIds: Map<string, string>) {
  await ready();
  const own = getSpaceState().saved.filter((o) => o.courseId === fromCourseId);
  const media = new Map(own.filter((o) => o.mediaId).map((o) => [o.mediaId!, o.mediaId!]));
  const rows = remapSpaceRows(own.map((o) => objectToRow(o, null)), { course: new Map([[fromCourseId, toCourseId]]), topic: topicIds, media }, () => crypto.randomUUID(), false);
  commitSpace('Copy course', rows.map(rowToObject).filter((o): o is SpaceObject => !!o));
}

/** Courses as topics with pages, and every way to change that. */
export function useCourseOutline() {
  const { courses, reorderTopics } = useCourses();
  const { mediaItems } = useMedia();
  const { objects, loaded } = useSpace(courses);
  const media = useMemo(() => new Map<string, MediaItem>(mediaItems.map((m: MediaItem) => [m.id, m])), [mediaItems]);

  const outlines = useMemo(() => {
    const byCourse = new Map<string, SpaceObject[]>();
    for (const o of objects) { const l = byCourse.get(o.courseId); if (l) l.push(o); else byCourse.set(o.courseId, [o]); }
    return new Map<string, OutlineGroup[]>(courses.map((c) => [c.id, outlineOf(sorted(c), byCourse.get(c.id) ?? [], media)]));
  }, [courses, objects, media]);

  const apply = useCallback(async (label: string, course: Course, change: OutlineChange | null) => {
    if (!change) return false;
    save(label, course, change.objects);
    const byId = new Map((course.topics ?? []).map((t) => [t.id, t]));
    const next = change.topicIds.map((id) => byId.get(id)).filter((t): t is Topic => !!t);
    if (next.some((t, i) => t.sort_order !== i)) await reorderTopics(course.id, next);
    return true;
  }, [reorderTopics]);

  /** Put a page into a topic. Without one it goes to the end of the course. */
  const place = useCallback(async (given: Course, topicId: string, groupId: string | null, beforeId: string | null = null) => {
    await ready();
    const course = sorted(given);
    const space = spaceOf(course);
    let to = groupId;
    if (!to) {
      const others = outlineOf({ ...course, topics: course.topics!.filter((t) => t.id !== topicId) }, space, media);
      to = others[others.length - 1]?.id ?? LOOSE;
    }
    await apply('Move page', course, placePage(course, space, topicId, to, beforeId));
  }, [apply, media]);

  /** Put a copy right behind the page it was made from. */
  const placeCopy = useCallback(async (given: Course, topicId: string, originalId: string) => {
    await ready();
    const course = sorted(given);
    const others = outlineOf({ ...course, topics: course.topics!.filter((t) => t.id !== topicId) }, spaceOf(course), media);
    const group = others.find((g) => g.topicIds.includes(originalId));
    if (!group || !hasTopics(others)) return;
    await place(course, topicId, group.id, group.topicIds[group.topicIds.indexOf(originalId) + 1] ?? null);
  }, [place, media]);

  const shift = useCallback(async (given: Course, topicId: string, delta: -1 | 1) => {
    await ready();
    const course = sorted(given);
    return apply('Move page', course, shiftPage(course, spaceOf(course), topicId, delta));
  }, [apply]);

  const moveGroup = useCallback(async (given: Course, groupId: string, targetId: string, side: 'before' | 'after') => {
    await ready();
    const course = sorted(given);
    return apply('Move topic', course, moveTopicGroup(course, spaceOf(course), groupId, targetId, side));
  }, [apply]);

  const addGroup = useCallback(async (given: Course, label: string) => {
    await ready();
    const course = sorted(given);
    const made = addTopicGroup(course, spaceOf(course), label, () => crypto.randomUUID());
    save(`Add “${label}”`, course, made.objects);
    return made.id;
  }, []);

  const renameGroup = useCallback(async (given: Course, groupId: string, label: string) => {
    await ready();
    const planet = spaceOf(sorted(given)).find((o) => o.id === groupId);
    if (planet) save('Rename topic', sorted(given), [{ ...planet, label }]);
  }, []);

  /** Returns a way back that works until something else is changed. */
  const removeGroup = useCallback(async (given: Course, groupId: string) => {
    await ready();
    const course = sorted(given);
    save('Remove topic', course, removeTopicGroup(course, spaceOf(course), groupId));
    const mine = getSpaceState().saved;
    return () => getSpaceState().saved === mine && undoSpace();
  }, []);

  /** Make the course play in the order it is listed. */
  const playAsListed = useCallback(async (given: Course) => {
    await ready();
    const course = sorted(given);
    await apply('', course, { topicIds: outlineOf(course, spaceOf(course), media).flatMap((g) => g.topicIds), objects: [] });
  }, [apply, media]);

  return { loaded, outlines, place, placeCopy, shift, moveGroup, addGroup, renameGroup, removeGroup, playAsListed };
}
