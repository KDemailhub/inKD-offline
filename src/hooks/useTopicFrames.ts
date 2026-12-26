import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getAdminName, getLicenseFromSession } from '@/lib/license';
import { newId, offlineWrite } from '@/lib/offline/mutations';
import { readSnapshot, saveSnapshot } from '@/lib/offline/db';
import { getSnapshotUserId } from '@/lib/offline/identity';
import { isOffline } from '@/lib/offline/state';
import { mutate, commitReorder } from '@/lib/db/write';
import { autoLayoutPos } from '@/lib/frameLayout';


/** Sent when a slide's background changes, for views that show many courses. */
export const SLIDE_LOOK_EVENT = 'inkd-slide-look';

export type FrameTransition = 'zoom' | 'pan' | 'fade';

export interface TopicFrame {
  id: string;
  topic_id: string;
  course_id: string;
  admin_name: string | null;
  x: number;
  y: number;
  zoom: number;
  rotation: number;
  width: number;
  height: number;
  order_index: number;
  enter_transition: FrameTransition;
  hold_ms: number;
  hidden: boolean;
  background_url?: string | null;
  background_color?: string | null;
  opacity?: number;
  transparent_card?: boolean;
  parent_frame_id?: string | null;
}

const DEFAULT_CANVAS_W = 8000;
const DEFAULT_CANVAS_H = 5000;

export function useTopicFrames(
  courseId: string | null,
  topicIds: string[] = []
) {
  const [frames, setFrames] = useState<TopicFrame[]>([]);
  const [loading, setLoading] = useState(false);

  /** The course whose frames have arrived. Until then nothing counts as missing. */
  const loadedFor = useRef<string | null>(null);

  const fetchFrames = useCallback(async () => {
    if (!courseId) {
      setFrames([]);
      return;
    }
    setLoading(true);
    const userId = await getSnapshotUserId();
    const snapshotName = `topic-frames:${courseId}`;
    if (isOffline() && userId) {
      const cached = await readSnapshot<TopicFrame[]>(userId, snapshotName);
      loadedFor.current = courseId;
      setFrames(cached ?? []);
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await (supabase as any)
        .from('topic_frames')
        .select('*')
        .eq('course_id', courseId)
        .order('order_index', { ascending: true });
      if (error) throw error;
      const next = (data as TopicFrame[]) ?? [];
      loadedFor.current = courseId;
      setFrames(next);
      if (userId) void saveSnapshot(userId, snapshotName, next);
    } catch (err) {
      console.error('[useTopicFrames] fetch failed', err);
      if (userId) {
        const cached = await readSnapshot<TopicFrame[]>(userId, snapshotName);
        if (cached) setFrames(cached);
      }
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    fetchFrames();
  }, [fetchFrames]);

  /** Ensure every topic in `topicIds` has a frame, auto-laying missing ones. */
  const ensureFrames = useCallback(async () => {
    if (!courseId || topicIds.length === 0) return [] as TopicFrame[];
    if (loadedFor.current !== courseId) return frames;
    const existing = new Set(frames.map((f) => f.topic_id));
    const missing = topicIds.filter((id) => !existing.has(id));
    if (missing.length === 0) return frames;
    const adminName = getAdminName(getLicenseFromSession());
    const startIndex = frames.length;
    const rows = missing.map((topicId, i) => {
      const pos = autoLayoutPos(startIndex + i);
      return {
        id: newId(),
        topic_id: topicId,
        course_id: courseId,
        admin_name: adminName || null,
        x: pos.x,
        y: pos.y,
        zoom: 1,
        rotation: 0,
        width: 1600,
        height: 900,
        order_index: startIndex + i,
        enter_transition: 'zoom' as FrameTransition,
        hold_ms: 0,
        hidden: false,
        background_url: null,
        background_color: null,
      };
    });
    setFrames((prev) => {
      const known = new Set(prev.map((frame) => frame.topic_id));
      const next = [...prev, ...rows.filter((row) => !known.has(row.topic_id))] as TopicFrame[];
      void getSnapshotUserId().then((userId) => userId && saveSnapshot(userId, `topic-frames:${courseId}`, next));
      return next;
    });
    await Promise.all(rows.map(async (row) => {
      try {
        await offlineWrite(
          { entity: 'topic_frame', op: 'insert', entityId: row.id, patch: row, label: 'Slide appearance' },
          async () => {
            const { data, error } = await (supabase as any).from('topic_frames').insert(row).select().single();
            if (error) throw error;
            return data;
          },
        );
      } catch (error) {
        // Another view may have created the frame first; refresh when online.
        if ((error as { code?: string })?.code === '23505') {
          // Or the page came from another course and left its frame registered there.
          await (supabase as any).from('topic_frames').update({ course_id: courseId }).eq('topic_id', row.topic_id).select('id');
          await fetchFrames();
        }
        else console.error('[useTopicFrames] ensure failed', error);
      }
    }));
    return [...frames, ...(rows as TopicFrame[])];
  }, [courseId, topicIds, frames]);

  const updateFrame = useCallback(
    async (id: string, updates: Partial<TopicFrame>) => {
      const current = frames.find((frame) => frame.id === id);
      setFrames((prev) => {
        const next = prev.map((f) => (f.id === id ? { ...f, ...updates } : f));
        if (courseId) void getSnapshotUserId().then((userId) => userId && saveSnapshot(userId, `topic-frames:${courseId}`, next));
        return next;
      });
      try {
        await offlineWrite(
          {
            entity: 'topic_frame', op: 'update', entityId: id,
            patch: updates as Record<string, unknown>,
            baseUpdatedAt: null,
            label: 'Slide appearance',
          },
          async () => {
            await mutate({ table: 'topic_frames', op: 'update', id, label: 'Slide appearance' }, () =>
              (supabase as any).from('topic_frames').update(updates).eq('id', id).select('id'));
          },
        );
        if (current) window.dispatchEvent(new CustomEvent(SLIDE_LOOK_EVENT, { detail: { topicId: current.topic_id, updates } }));
      } catch (error) {
        if (current) setFrames((prev) => prev.map((frame) => frame.id === id ? current : frame));
        throw error;
      }
    },
    [courseId, frames]
  );

  const reorderFrames = useCallback(async (orderedIds: string[]) => {
    setFrames((prev) => {
      const map = new Map(prev.map((f) => [f.id, f]));
      return orderedIds.map((id, i) => ({ ...(map.get(id) as TopicFrame), order_index: i }));
    });
    // Independent updates; a partial commit is possible, so refetch on refusal
    // rather than rolling the UI back over a half-written order.
    await commitReorder({
      ctx: { table: 'topic_frames', label: 'Slide order' },
      table: 'topic_frames',
      ids: orderedIds,
      fallbackBuilds: orderedIds.map((id, i) => () =>
        (supabase as any).from('topic_frames').update({ order_index: i }).eq('id', id).select('id')),
      refetch: fetchFrames,
    });
  }, [fetchFrames]);

  return {
    frames,
    loading,
    fetchFrames,
    ensureFrames,
    updateFrame,
    reorderFrames,
    setFrameParent: async (id: string, parentId: string | null) => {
      // Prevent trivial self-nesting.
      if (id === parentId) return;
      let before: TopicFrame[] = [];
      setFrames((prev) => { before = prev; return prev.map((f) => (f.id === id ? { ...f, parent_frame_id: parentId } : f)); });
      try {
        await mutate({ table: 'topic_frames', op: 'update', id, label: 'Slide nesting' }, () =>
          (supabase as any).from('topic_frames').update({ parent_frame_id: parentId }).eq('id', id).select('id'));
      } catch (err) {
        setFrames(before);
        throw err;
      }
    },

    DEFAULT_CANVAS_W,
    DEFAULT_CANVAS_H,
  };
}
