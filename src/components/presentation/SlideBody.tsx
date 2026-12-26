import { memo, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import type { Topic } from '@/hooks/useCourses';
import type { MediaItem } from '@/hooks/useMedia';
import { ResilientMediaImage } from '@/components/media/ResilientMediaImage';
import { isStageHtml } from '@/components/editor/StagePlacementLayer';
import { TextTemplateStyle } from '@/components/presentation/TextTemplateStyle';
import { isLive3d } from '@/lib/media/lessonFile';
import { useTeach } from '@/lib/teach/useTeach';
import { sanitizeHtml } from '@/lib/sanitizeHtml';
import { placedIds, wakePlaced } from '@/lib/placedMedia';
import { authoringScale, markZoomableImages } from '@/lib/authoringLayout';

interface SlideBodyProps {
  topic: Topic;
  media: MediaItem[];
  authoredWidth: number;
  resolveHtml: (html: string) => string;
  onImageClick?: (e: React.MouseEvent<HTMLElement>) => void;
  onOpenMedia?: (item: MediaItem, list: MediaItem[]) => void;
  hideMedia?: boolean;
  /** Give a slide with nothing written on it a face: its media, large, or its title. */
  showcase?: boolean;
  /** Everything on the page can be found here, also what is not attached to it. */
  library?: Map<string, MediaItem>;
}

const isBlank = (html: string) => !/<(img|video|table|hr|iframe|svg)\b/i.test(html) && !html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]*>|&nbsp;|\s/g, '');

/**
 * One slide's content at its fixed 1600×900 authoring size. The 2D canvas and
 * the 3D space both draw slides with this, so a slide looks the same in each;
 * the caller scales it to the size it needs.
 */
export const SlideBody = memo(function SlideBody({ topic, media, authoredWidth, resolveHtml, onImageClick, onOpenMedia, hideMedia, showcase, library }: SlideBodyProps) {
  const html = useMemo(() => markZoomableImages(sanitizeHtml(resolveHtml(topic.content || ''))), [resolveHtml, topic.content]);
  // Players only where they can be used; elsewhere their stills cost nothing.
  const shownHtml = useMemo(() => (onImageClick ? wakePlaced(html, library ?? new Map(media.map((m) => [m.id, m]))) : html), [html, onImageClick, library, media]);
  const inPage = useMemo(() => placedIds(topic.content || ''), [topic.content]);
  const page = useRef<HTMLDivElement>(null);
  useTeach(page, topic, shownHtml);
  const strip = hideMedia ? [] : media.filter((m) => !inPage.has(m.id));
  if (showcase && isBlank(topic.content || '')) {
    const shown = hideMedia ? [] : media.slice(0, 4);
    return (
      <>
        <TextTemplateStyle templateId={(topic as any)?.text_template} />
        <div className="flex h-full w-full flex-col items-center justify-center gap-10 p-16 text-foreground">
          {shown.length > 0 && (
            <div className={`grid min-h-0 w-full flex-1 gap-8 ${shown.length > 1 ? 'grid-cols-2' : ''} ${shown.length > 2 ? 'grid-rows-2' : ''}`}>
              {shown.map((m) => (
                <button key={m.id} onClick={(e) => { e.stopPropagation(); onOpenMedia?.(m, media); }} title={m.display_name} className="inkd-slide-face-tile min-h-0 min-w-0 cursor-zoom-in overflow-hidden rounded-3xl bg-neutral-900">
                  <MediaThumb item={m} fit />
                </button>
              ))}
            </div>
          )}
          <h1 className={`flex-shrink-0 text-center font-bold tracking-tight ${shown.length ? 'text-6xl' : 'text-8xl'}`}>{topic.title}</h1>
        </div>
      </>
    );
  }
  return (
    <>
      <TextTemplateStyle templateId={(topic as any)?.text_template} />
      {isStageHtml(topic.content || '') ? (
        // Free-placement stage: full-bleed, no prose or fixed type size
        // so the authored 16:9 layout is preserved exactly. Images get
        // the same tap-to-enlarge affordance as flowing slides.
        <div className="relative w-full h-full text-foreground">
          <div
            ref={page}
            className="w-full h-full"
            onClick={onImageClick}
            dangerouslySetInnerHTML={{ __html: shownHtml }}
          />
        </div>
      ) : (
        <div className={`relative w-full h-full p-16 ${strip.length || !showcase ? 'pb-44' : ''} flex flex-col text-foreground`}>
          <div className="-mx-4 flex flex-1 flex-col overflow-hidden px-4">
            <h1 className="text-8xl font-bold mb-8 tracking-tight">{topic.title}</h1>
            {/* Flowing content is authored inside a fixed 736px column in
                the editor (images carry pixel widths relative to it), so
                we re-render at that exact width and zoom it up. Anything
                else makes embedded images look smaller than authored. */}
            <Fitted on={!!showcase} width={authoredWidth} html={shownHtml}>
              {(style) => (
                <div
                  ref={page}
                  className="prose prose-invert max-w-none inkd-slide-content cursor-zoom-in"
                  style={style}
                  onClick={onImageClick}
                  dangerouslySetInnerHTML={{ __html: shownHtml }}
                />
              )}
            </Fitted>
          </div>

          {strip.length > 0 && (
            <div className="inkd-page-strip absolute bottom-0 left-0 right-0 p-8 bg-gradient-to-t from-background/95 to-transparent">
              <div className="flex gap-4 overflow-x-auto scrollbar-thin pb-2">
                {strip.map((m, mediaIndex) => (
                  <button
                    key={m.id}
                    onClick={(e) => { e.stopPropagation(); onOpenMedia?.(m, media); }}
                    className="flex-shrink-0 w-56 h-32 rounded-xl overflow-hidden border-2 border-border/50 bg-background/60 cursor-zoom-in relative"
                    title="Click to zoom"
                  >
                    <span className="absolute top-2 left-2 z-10 rounded bg-background/80 px-2 py-0.5 text-xs text-foreground">{mediaIndex + 1}</span>
                    <MediaThumb item={m} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
});

/**
 * A long page is written smaller, down to a size that is still easy to read,
 * so what was written is on screen without scrolling. Only what is longer
 * still scrolls.
 */
const LEAST = 0.58;
/** And a short one larger, so a few lines do not look lost. */
const MOST = 1.4;
function Fitted({ on, width, html, children }: { on: boolean; width: number; html: string; children: (style: React.CSSProperties) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const zoom = authoringScale(1600 - 128, width);
  useLayoutEffect(() => {
    const el = box.current;
    const page = el?.firstElementChild as HTMLElement | null;
    if (!el || !page) return;
    const set = (k: number) => { page.style.width = `${width / k}px`; page.style.zoom = String(zoom * k); };
    // Pictures as wide as the page keep their size however small the text is,
    // so they are held to a share of the page's height instead.
    const hold = (share: number, k: number) => {
      page.classList.toggle('inkd-held', share < 1);
      page.style.setProperty('--held', `${Math.round((share * el.clientHeight) / (zoom * k))}px`);
    };
    const fits = () => el.scrollHeight <= el.clientHeight + 2;
    const fit = () => {
      set(1);
      if (!on) return;
      hold(1, 1);
      if (!fits() && page.querySelector('img, video')) {
        for (const k of [1, 0.86, 0.72, LEAST]) {
          set(k);
          for (const share of [1, 0.84, 0.7, 0.56, 0.44]) { hold(share, k); if (fits()) return; }
        }
        return;
      }
      let [lo, hi] = fits() ? [1, MOST] : [LEAST, 1];
      for (let i = 0; i < 5; i += 1) { const k = (lo + hi) / 2; set(k); if (fits()) lo = k; else hi = k; }
      set(lo);
    };
    fit();
    if (!on) return;
    // Pictures arrive later and take their room then.
    const late = (e: Event) => { if ((e.target as HTMLElement).tagName === 'IMG' || (e.target as HTMLElement).tagName === 'VIDEO') fit(); };
    el.addEventListener('load', late, true);
    el.addEventListener('loadedmetadata', late, true);
    return () => { el.removeEventListener('load', late, true); el.removeEventListener('loadedmetadata', late, true); };
  }, [on, width, zoom, html]);
  return <div ref={box} className="-ml-8 flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin pl-8 pr-4">{children({ width, zoom })}</div>;
}

/** Small picture of a library item. */
export function MediaThumb({ item: m, fit }: { item: MediaItem; /** Whole picture, not cropped. */ fit?: boolean }) {
  const shape = `w-full h-full ${fit ? 'object-contain' : 'object-cover'}`;
  if (m.type === 'image') return <ResilientMediaImage src={m.url || ''} alt={m.display_name} className={shape} />;
  if (m.type === 'video') return <video src={m.url} className={shape} muted playsInline preload="metadata" />;
  if (isLive3d(m.type)) {
    return (
      <div className="relative w-full h-full bg-neutral-900 flex items-center justify-center">
        {m.poster_url ? (
          <img src={m.poster_url} alt={m.display_name} className="w-full h-full object-contain" />
        ) : (
          <span className="text-3xl">🧊</span>
        )}
        <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 text-[11px] text-white">3D</span>
      </div>
    );
  }
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-muted px-2 text-foreground">
      <span className={`leading-none ${fit ? 'text-8xl' : 'text-4xl'}`}>{m.type === 'audio' ? '🎵' : '📄'}</span>
      <span className={`max-w-full truncate ${fit ? 'text-3xl' : 'text-xs'}`}>{m.display_name}</span>
    </div>
  );
}
