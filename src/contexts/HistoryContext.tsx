import { createContext, useContext, ReactNode, useCallback, useRef } from 'react';
import { announcePage } from '@/lib/pageChanged';
import { useHistory, HistoryAction } from '@/hooks/useHistory';
import { useCourses, Course, Topic } from '@/hooks/useCourses';
import { useMedia, MediaItem } from '@/hooks/useMedia';
import { useToastContext } from '@/hooks/useToast.tsx';

interface HistoryContextValue {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  // Course
  recordCourseCreate: (course: Course) => void;
  recordCourseUpdate: (before: Course, after: Course) => void;
  recordCourseDelete: (course: Course) => void;
  // Topic
  recordTopicCreate: (topic: Topic, courseId: string) => void;
  recordTopicUpdate: (before: Topic, after: Topic) => void;
  recordTopicDelete: (topic: Topic, courseId: string) => void;
  // Media
  recordMediaRename: (mediaId: string, before: string, after: string) => void;
  recordMediaTag: (mediaId: string, mediaTitle: string, tag: string) => void;
  recordMediaUntag: (mediaId: string, mediaTitle: string, tag: string) => void;
  recordMediaLink: (mediaId: string, mediaTitle: string, topicId: string) => void;
  recordMediaUnlink: (mediaId: string, mediaTitle: string, topicId: string) => void;
  /** Give several pages new text as one step, with one Undo for all. Returns the pages that were written. */
  rewritePages: (label: string, pages: RewrittenPage[], message: string) => Promise<RewrittenPage[]>;
  recentActions: HistoryAction[];
}
export interface RewrittenPage { id: string; before: string; after: string }

export const HistoryContext = createContext<HistoryContextValue | null>(null);

export function HistoryProvider({ children }: { children: ReactNode }) {
  const {
    canUndo,
    canRedo,
    addAction,
    getUndoAction,
    getRedo,
    moveBack,
    moveForward,
    setUndoingState,
    getRecentActions,
  } = useHistory();

  const { addCourse, updateCourse, deleteCourse, addTopic, updateTopic, deleteTopic, fetchCourses } = useCourses();
  const { updateMediaDisplayName, addTag, removeTag, linkMediaToTopic, unlinkMediaFromTopic, fetchMedia } = useMedia();
  const { addToast } = useToastContext();

  const getActionLabel = (action: HistoryAction | null): string | null => {
    if (!action) return null;

    const verbMap: Record<string, string> = {
      create: 'Create',
      update: 'Edit',
      delete: 'Delete',
      move: 'Move',
      copy: 'Copy',
      tag: 'Tag',
      untag: 'Untag',
      link: 'Link',
      unlink: 'Unlink',
      rewrite: 'Tidy',
    };
    const verb = verbMap[action.action] ?? action.action;

    const typeMap: Record<string, string> = {
      course: 'Course',
      topic: 'Page',
      media: 'Media',
    };
    const type = typeMap[action.type] ?? action.type;

    return `${verb} ${type}: ${action.data.entityTitle || 'Untitled'}`;
  };

  const undoLabel = getActionLabel(getUndoAction());
  const redoLabel = getActionLabel(getRedo());

  // ───────────────────────────── Course record functions ─────────────────────────────
  const recordCourseCreate = useCallback((course: Course) => {
    addAction({
      type: 'course',
      action: 'create',
      data: { after: course, entityId: course.id, entityTitle: course.title },
    });
  }, [addAction]);

  const recordCourseUpdate = useCallback((before: Course, after: Course) => {
    addAction({
      type: 'course',
      action: 'update',
      data: { before, after, entityId: after.id, entityTitle: after.title },
    });
  }, [addAction]);

  const recordCourseDelete = useCallback((course: Course) => {
    addAction({
      type: 'course',
      action: 'delete',
      data: { before: course, entityId: course.id, entityTitle: course.title },
    });
  }, [addAction]);

  // ───────────────────────────── Topic record functions ─────────────────────────────
  const recordTopicCreate = useCallback((topic: Topic, courseId: string) => {
    addAction({
      type: 'topic',
      action: 'create',
      data: { after: topic, entityId: topic.id, entityTitle: topic.title, parentId: courseId },
    });
  }, [addAction]);

  const recordTopicUpdate = useCallback((before: Topic, after: Topic) => {
    addAction({
      type: 'topic',
      action: 'update',
      data: { before, after, entityId: after.id, entityTitle: after.title, parentId: after.course_id },
    });
  }, [addAction]);

  const recordTopicDelete = useCallback((topic: Topic, courseId: string) => {
    addAction({
      type: 'topic',
      action: 'delete',
      data: { before: topic, entityId: topic.id, entityTitle: topic.title, parentId: courseId },
    });
  }, [addAction]);

  // ───────────────────────────── Media record functions ─────────────────────────────
  const recordMediaRename = useCallback((mediaId: string, before: string, after: string) => {
    addAction({
      type: 'media',
      action: 'update',
      data: { before: { display_name: before }, after: { display_name: after }, entityId: mediaId, entityTitle: after },
    });
  }, [addAction]);

  const recordMediaTag = useCallback((mediaId: string, mediaTitle: string, tag: string) => {
    addAction({
      type: 'media',
      action: 'tag',
      data: { entityId: mediaId, entityTitle: mediaTitle, tagValue: tag },
    });
  }, [addAction]);

  const recordMediaUntag = useCallback((mediaId: string, mediaTitle: string, tag: string) => {
    addAction({
      type: 'media',
      action: 'untag',
      data: { entityId: mediaId, entityTitle: mediaTitle, tagValue: tag },
    });
  }, [addAction]);

  const recordMediaLink = useCallback((mediaId: string, mediaTitle: string, topicId: string) => {
    addAction({
      type: 'media',
      action: 'link',
      data: { entityId: mediaId, entityTitle: mediaTitle, topicId },
    });
  }, [addAction]);

  const recordMediaUnlink = useCallback((mediaId: string, mediaTitle: string, topicId: string) => {
    addAction({
      type: 'media',
      action: 'unlink',
      data: { entityId: mediaId, entityTitle: mediaTitle, topicId },
    });
  }, [addAction]);

  // ───────────────────────────── Several pages at once ───────────────────
  const writePages = async (pages: RewrittenPage[], side: 'before' | 'after') => {
    const written: RewrittenPage[] = [];
    let failed: unknown = null;
    for (const p of pages) {
      try { await updateTopic(p.id, { content: p[side] }, true); announcePage(p.id, p[side]); written.push(p); } catch (err) { failed = err; break; }
    }
    await fetchCourses();
    return { written, failed };
  };
  const latest = useRef({ undo: async () => {}, last: (): HistoryAction | null => null, writePages });

  const rewritePages = useCallback(async (label: string, pages: RewrittenPage[], message: string) => {
    const { written, failed } = await latest.current.writePages(pages, 'after');
    if (failed) console.error('Rewriting pages stopped:', failed);
    if (!written.length) { addToast('The pages could not be saved', 'error'); return written; }
    const step = crypto.randomUUID();
    addAction({ type: 'topic', action: 'rewrite', data: { entityId: step, entityTitle: label, pages: written } });
    addToast(failed ? `Only ${written.length} of ${pages.length} pages could be saved` : message, failed ? 'error' : 'success', {
      actionLabel: 'Undo',
      durationMs: 12000,
      onAction: async () => {
        // The usual Undo, unless something else was done in the meantime.
        if (latest.current.last()?.data.entityId === step) await latest.current.undo();
        else addToast('You have changed something since. Use Undo at the top, step by step.', 'info', { durationMs: 6000 });
      },
    });
    return written;
  }, [addAction, addToast]);

  // ───────────────────────────── Undo execution ─────────────────────────────
  const undo = useCallback(async () => {
    const action = getUndoAction();
    if (!action) return;

    setUndoingState(true);
    try {
      if (action.type === 'course') {
        switch (action.action) {
          case 'create':
            await deleteCourse(action.data.entityId!);
            break;
          case 'update':
            await updateCourse(action.data.entityId!, {
              title: action.data.before.title,
              description: action.data.before.description,
            }, true);
            break;
          case 'delete':
            await addCourse(action.data.before.title, action.data.before.description);
            break;
        }
        // Refetch to update UI immediately
        await fetchCourses();
      } else if (action.type === 'topic') {
        switch (action.action) {
          case 'create':
            await deleteTopic(action.data.entityId!);
            break;
          case 'update':
            await updateTopic(action.data.entityId!, {
              title: action.data.before.title,
              content: action.data.before.content,
            }, true);
            announcePage(action.data.entityId!, action.data.before.content ?? '');
            break;
          case 'delete':
            await addTopic(action.data.parentId!, action.data.before.title);
            break;
          case 'rewrite': {
            const { failed } = await latest.current.writePages(action.data.pages!, 'before');
            if (failed) throw failed;
            break;
          }
        }
        // Refetch to update UI immediately
        await fetchCourses();
      } else if (action.type === 'media') {
        switch (action.action) {
          case 'update':
            // Undo rename
            await updateMediaDisplayName(action.data.entityId!, action.data.before.display_name);
            break;
          case 'tag':
            // Undo tag = remove the tag
            await removeTag(action.data.entityId!, action.data.tagValue!);
            break;
          case 'untag':
            // Undo untag = add the tag back
            await addTag(action.data.entityId!, action.data.tagValue!);
            break;
          case 'link':
            // Undo link = unlink
            await unlinkMediaFromTopic(action.data.entityId!, action.data.topicId!);
            break;
          case 'unlink':
            // Undo unlink = link
            await linkMediaToTopic(action.data.entityId!, action.data.topicId!);
            break;
        }
        // Refetch to update UI immediately
        await fetchMedia();
      }

      moveBack();
      addToast(`Undid: ${getActionLabel(action)}`, 'info');
    } catch (err) {
      console.error('Undo failed:', err);
      addToast('Failed to undo action', 'error');
    } finally {
      setUndoingState(false);
    }
  }, [
    getUndoAction,
    setUndoingState,
    deleteCourse,
    updateCourse,
    addCourse,
    deleteTopic,
    updateTopic,
    addTopic,
    updateMediaDisplayName,
    removeTag,
    addTag,
    unlinkMediaFromTopic,
    linkMediaToTopic,
    moveBack,
    addToast,
    fetchCourses,
    fetchMedia,
  ]);

  // ───────────────────────────── Redo execution ─────────────────────────────
  const redo = useCallback(async () => {
    const action = getRedo();
    if (!action) return;

    setUndoingState(true);
    try {
      if (action.type === 'course') {
        switch (action.action) {
          case 'create':
            await addCourse(action.data.after.title, action.data.after.description);
            break;
          case 'update':
            await updateCourse(action.data.entityId!, {
              title: action.data.after.title,
              description: action.data.after.description,
            }, true);
            break;
          case 'delete':
            await deleteCourse(action.data.entityId!);
            break;
        }
        // Refetch to update UI immediately
        await fetchCourses();
      } else if (action.type === 'topic') {
        switch (action.action) {
          case 'create':
            await addTopic(action.data.parentId!, action.data.after.title);
            break;
          case 'update':
            await updateTopic(action.data.entityId!, {
              title: action.data.after.title,
              content: action.data.after.content,
            }, true);
            announcePage(action.data.entityId!, action.data.after.content ?? '');
            break;
          case 'delete':
            await deleteTopic(action.data.entityId!);
            break;
          case 'rewrite': {
            const { failed } = await latest.current.writePages(action.data.pages!, 'after');
            if (failed) throw failed;
            break;
          }
        }
        // Refetch to update UI immediately
        await fetchCourses();
      } else if (action.type === 'media') {
        switch (action.action) {
          case 'update':
            // Redo rename
            await updateMediaDisplayName(action.data.entityId!, action.data.after.display_name);
            break;
          case 'tag':
            // Redo tag = add the tag again
            await addTag(action.data.entityId!, action.data.tagValue!);
            break;
          case 'untag':
            // Redo untag = remove the tag again
            await removeTag(action.data.entityId!, action.data.tagValue!);
            break;
          case 'link':
            // Redo link
            await linkMediaToTopic(action.data.entityId!, action.data.topicId!);
            break;
          case 'unlink':
            // Redo unlink
            await unlinkMediaFromTopic(action.data.entityId!, action.data.topicId!);
            break;
        }
        // Refetch to update UI immediately
        await fetchMedia();
      }

      moveForward();
      addToast(`Redid: ${getActionLabel(action)}`, 'info');
    } catch (err) {
      console.error('Redo failed:', err);
      addToast('Failed to redo action', 'error');
    } finally {
      setUndoingState(false);
    }
  }, [
    getRedo,
    setUndoingState,
    addCourse,
    updateCourse,
    deleteCourse,
    addTopic,
    updateTopic,
    deleteTopic,
    updateMediaDisplayName,
    addTag,
    removeTag,
    linkMediaToTopic,
    unlinkMediaFromTopic,
    moveForward,
    addToast,
    fetchCourses,
    fetchMedia,
  ]);

  latest.current = { undo, last: getUndoAction, writePages };

  return (
    <HistoryContext.Provider
      value={{
        canUndo,
        canRedo,
        undoLabel,
        redoLabel,
        undo,
        redo,
        recordCourseCreate,
        recordCourseUpdate,
        recordCourseDelete,
        recordTopicCreate,
        recordTopicUpdate,
        recordTopicDelete,
        recordMediaRename,
        recordMediaTag,
        recordMediaUntag,
        recordMediaLink,
        recordMediaUnlink,
        rewritePages,
        recentActions: getRecentActions(),
      }}
    >
      {children}
    </HistoryContext.Provider>
  );
}

const noopHistory: HistoryContextValue = {
  canUndo: false,
  canRedo: false,
  undoLabel: null,
  redoLabel: null,
  undo: async () => {},
  redo: async () => {},
  recordCourseCreate: () => {},
  recordCourseUpdate: () => {},
  recordCourseDelete: () => {},
  recordTopicCreate: () => {},
  recordTopicUpdate: () => {},
  recordTopicDelete: () => {},
  recordMediaRename: () => {},
  recordMediaTag: () => {},
  recordMediaUntag: () => {},
  recordMediaLink: () => {},
  recordMediaUnlink: () => {},
  rewritePages: async () => [],
  recentActions: [],
};

export function useHistoryContext() {
  const context = useContext(HistoryContext);
  return context ?? noopHistory;
}
