import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useSignedUrls } from '@/hooks/useSignedMediaUrl';
import { SLIDE_LOOK_EVENT } from '@/hooks/useTopicFrames';

interface Look { url: string | null; color: string | null }

/** Each slide's own background, as chosen in the editor, for every course at once. */
export function useSlideLooks(enabled = true) {
  const [looks, setLooks] = useState<Map<string, Look>>(new Map());
  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    const load = async () => {
      const next = new Map<string, Look>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await (supabase as any).from('topic_frames').select('topic_id, background_url, background_color').order('id', { ascending: true }).range(from, from + 999);
        if (error || gone) return;
        for (const f of data ?? []) if (f.background_url || f.background_color) next.set(f.topic_id, { url: f.background_url, color: f.background_color });
        if (!data || data.length < 1000) break;
      }
      setLooks(next);
    };
    void load();
    const changed = (e: Event) => {
      const { topicId, updates } = (e as CustomEvent).detail ?? {};
      if (!topicId) return;
      setLooks((prev) => {
        const old = prev.get(topicId) ?? { url: null, color: null };
        return new Map(prev).set(topicId, {
          url: 'background_url' in updates ? updates.background_url : old.url,
          color: 'background_color' in updates ? updates.background_color : old.color,
        });
      });
    };
    window.addEventListener(SLIDE_LOOK_EVENT, changed);
    return () => { gone = true; window.removeEventListener(SLIDE_LOOK_EVENT, changed); };
  }, [enabled]);
  const urls = useMemo(() => [...looks.values()].map((l) => l.url), [looks]);
  const resolve = useSignedUrls(urls);
  return useCallback((topicId: string): string => {
    const l = looks.get(topicId);
    const url = l?.url ? resolve(l.url) : null;
    if (url) return `linear-gradient(hsl(var(--background) / 0.35), hsl(var(--background) / 0.35)), center/cover no-repeat url("${url}")`;
    return l?.color && l.color !== 'transparent' ? l.color : 'hsl(var(--background))';
  }, [looks, resolve]);
}
