import { useMemo } from 'react';
import type { Course, Topic } from '@/hooks/useCourses';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import { useHtmlMediaResolver } from '@/hooks/useSignedMediaUrl';
import { glassOf, readColour } from '@/lib/space/glass';
import { CARD_W } from '@/lib/space/card';
import { PageCard } from './PageCard';
import { useSlideLooks } from './useSlideLooks';

/** A page as the room sees it, at any width, standing still. */
export function PagePicture({ course, topic, width, className }: { course: Course; topic: Topic; width: number; className?: string }) {
  const { mediaItems, getMediaForTopic } = useMedia();
  const lookOf = useSlideLooks();
  const html = useMemo(() => [topic.content ?? ''], [topic.content]);
  const resolveHtml = useHtmlMediaResolver(html);
  const library = useMemo(() => new Map<string, MediaItem>(mediaItems.map((m: MediaItem) => [m.id, m])), [mediaItems]);
  const look = lookOf(topic.id);
  const own = !look || /url\(|var\(/.test(look) ? null : readColour(look)?.c;
  return (
    <div className={className} style={{ width, height: width * 9 / 16, overflow: 'hidden' }}>
      <div style={{ zoom: width / CARD_W } as React.CSSProperties}>
        <PageCard topic={topic} course={course} media={getMediaForTopic(topic.id)} look={look} glass={own ? glassOf(own, { mean: own, low: 0, high: 1 }, 0) : null} resolveHtml={resolveHtml} library={library} />
      </div>
    </div>
  );
}
