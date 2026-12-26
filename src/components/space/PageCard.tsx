/** One page at its full 1600×900 size, on paper or on glass. */
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Course, Topic } from '@/hooks/useCourses';
import type { MediaItem } from '@/hooks/useMedia';
import { slideFormatWidth } from '@/lib/authoringLayout';
import { SlideBody } from '@/components/presentation/SlideBody';
import { css, glassVars, suitLetters, type Glass } from '@/lib/space/glass';
import { CARD_H, CARD_W } from '@/lib/space/card';

export interface PageCardProps {
  topic: Topic;
  course: Course;
  media: MediaItem[];
  /** CSS background of the page as paper. */
  look: string;
  /** Null: an ordinary page in the colours of the app. */
  glass: Glass | null;
  resolveHtml: (html: string) => string;
  onImageClick?: (e: React.MouseEvent<HTMLElement>) => void;
  onOpenMedia?: (item: MediaItem, list: MediaItem[]) => void;
  hideMedia?: boolean;
  library?: Map<string, MediaItem>;
}

export function PageCard({ topic, course, media, look, glass, ...rest }: PageCardProps) {
  const root = useRef<HTMLDivElement>(null);
  const clear = !!glass && glass.alpha < 1;
  const vars = useMemo(() => (glass ? glassVars(glass) : undefined), [glass]);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !glass || !clear) return;
    let put = suitLetters(el, glass);
    // Pictures and players arrive later and bring their own letters.
    let raf = 0;
    const seen = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { put(); put = suitLetters(el, glass); }); });
    seen.observe(el, { childList: true, subtree: true });
    return () => { seen.disconnect(); cancelAnimationFrame(raf); put(); };
  }, [glass, clear, topic.content]);
  const picture = /url\(/.test(look);
  return (
    <div className="relative overflow-hidden rounded-[67px]" data-page-glass={clear ? (glass!.dark ? 'dark' : 'light') : undefined} style={{ width: CARD_W, height: CARD_H, ...vars } as React.CSSProperties}>
      {clear && <div className="absolute inset-0" style={{ background: css(glass!.tint, glass!.alpha) }} />}
      {(!clear || picture) && <div className="absolute inset-0" style={{ background: look, opacity: clear ? glass!.alpha : undefined }} />}
      <div ref={root} className="absolute inset-0 inkd-text-template">
        <SlideBody topic={topic} media={media} authoredWidth={slideFormatWidth((course as any).slide_format)} showcase {...rest} />
      </div>
    </div>
  );
}
