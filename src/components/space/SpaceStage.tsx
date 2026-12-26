/**
 * The 3D space on screen: hands data to the engine and puts each slide's real
 * content where the engine wants it. Both the space editor and the presenter
 * use this component; neither knows about WebGL.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Course, Topic } from '@/hooks/useCourses';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import { useHtmlMediaResolver } from '@/hooks/useSignedMediaUrl';
import { ResilientMediaImage } from '@/components/media/ResilientMediaImage';
import type { Backdrop, SpaceObject } from '@/lib/space/model';
import { describeObject } from '@/lib/space/describe';
import { wallMedia } from '@/lib/space/walls';
import { cn } from '@/lib/utils';
import { CARD_H, CARD_W, SpaceEngine, type EngineEvents, type MediaInfo, type Target, type ToolMode } from './engine';
import { CARD_CORNER } from './visuals';
import { css, glassOf, glassVars, readColour, type Glass, type RGB } from '@/lib/space/glass';
import type { Tone } from '@/lib/space/walls';
import { PageCard } from './PageCard';
import { useSlideDepth } from './useSlideDepth';
import { useSlideLooks } from './useSlideLooks';

export interface SpaceStageProps {
  courses: Course[];
  objects: SpaceObject[];
  /** Where to fly. Goes again whenever `flightKey` changes. */
  target: Target | null;
  flightKey: string | number;
  events?: EngineEvents;
  canEdit?: boolean;
  frozen?: boolean;
  selectedId?: string | null;
  tool?: ToolMode;
  boost?: number;
  /** Flight time: 1 = normal, less = quicker. */
  pace?: number;
  /** Presenting: overviews and models sway slowly instead of standing still. */
  sway?: boolean;
  /** Presenting: what the camera rests on is in focus and the rest falls out of it. */
  softFocus?: boolean;
  /** Keep the surroundings visible around a slide instead of filling the screen. */
  roomy?: boolean;
  /** Presenting: glide to a neighbour, pass a wormhole to an unrelated course. */
  journeys?: boolean;
  /** Skies and weather of planets. */
  air?: boolean;
  /** Presenting: how far pages are see-through right now, instead of what the course says. */
  glass?: number | null;
  engineRef?: React.MutableRefObject<SpaceEngine | null>;
  /** Presenting: the slide the camera rests on becomes fully interactive. */
  face?: {
    onImageClick: (e: React.MouseEvent<HTMLElement>) => void;
    onOpenMedia: (item: MediaItem, list: MediaItem[]) => void;
    hideMedia?: boolean;
  };
  /** The page being worked on: once the camera rests on it, it can be edited there. */
  surface?: { objectId: string; onReady: (el: HTMLDivElement | null) => void } | null;
  className?: string;
}

const BACKDROPS: Record<Backdrop, string> = {
  space: 'radial-gradient(ellipse at 50% 40%, #14213d 0%, #0a1020 45%, #04060c 100%)',
  fabric: 'radial-gradient(ellipse at 50% 35%, #3b4a63 0%, #1f2a3d 55%, #111827 100%)',
  light: 'radial-gradient(ellipse at 50% 35%, #ffffff 0%, #e6edf5 55%, #cbd8e6 100%)',
  // Seen from afar only; the wallpaper itself covers it (wallpaper.ts).
  wallpaper: 'radial-gradient(ellipse at 50% 40%, #14213d 0%, #0a1020 45%, #04060c 100%)',
};

/** While a page is written it stays on solid paper; only its letters follow the colour of the paper. */
const paperVars = (look: string) => { const own = /url\(|var\(/.test(look) ? null : readColour(look)?.c; return own ? glassVars(glassOf(own, { mean: own, low: 0, high: 1 }, 0)) as React.CSSProperties : {}; };

/** Soft, in layers and a little blue: how a sheet lies in light. */
const PAGE_SHADOW = '0 1px 2px rgb(18 30 62 / 0.10), 0 10px 26px -8px rgb(18 30 62 / 0.18), 0 38px 76px -26px rgb(18 30 62 / 0.30)';
const plain = new Map<string, string>();
/** Readable text of a slide, remembered per version of the slide. */
function plainText(html: string) {
  const known = plain.get(html);
  if (known !== undefined) return known;
  const doc = new DOMParser().parseFromString(html.replace(/<\/(p|h[1-6]|li|div|tr)>/gi, '$&\n'), 'text/html');
  doc.querySelectorAll('style,script').forEach((n) => n.remove());
  const text = (doc.body.textContent ?? '').replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, 420);
  if (plain.size > 2000) plain.clear();
  plain.set(html, text);
  return text;
}

export default function SpaceStage({
  courses, objects, target, flightKey, events, canEdit = false, frozen = false, selectedId = null, tool = 'move', boost = 1, pace = 1, sway = false, softFocus = false, roomy = false, journeys = false, air = true, glass = null, engineRef, face, surface = null, className,
}: SpaceStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engine = useRef<SpaceEngine | null>(null);
  const eventsRef = useRef(events);
  eventsRef.current = events;
  const objectsRef = useRef(objects);
  objectsRef.current = objects;
  const [live, setLive] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [backdrop, setBackdrop] = useState<Backdrop>('space');
  const [nearest, setNearest] = useState<string | null>(null);
  const [resting, setResting] = useState<{ id: string; left: number; top: number; width: number; height: number } | null>(null);
  const { mediaItems, getMediaForTopic, fetchReferencedMedia } = useMedia();
  const lookOf = useSlideLooks();
  const [tone, setTone] = useState<Tone>({ mean: [12, 18, 34], low: 0.002, high: 0.03 });

  const topics = useMemo(() => {
    const map = new Map<string, { topic: Topic; course: Course }>();
    courses.forEach((course) => course.topics?.forEach((topic) => map.set(topic.id, { topic, course })));
    return map;
  }, [courses]);
  const mediaById = useMemo(() => new Map<string, MediaItem>(mediaItems.map((m: MediaItem) => [m.id, m])), [mediaItems]);

  const dataRef = useRef({ courses, media: mediaById });
  dataRef.current = { courses, media: mediaById };

  // The engine lives as long as this component.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let e: SpaceEngine;
    try { e = new SpaceEngine(host); } catch (err) { console.error('[space] 3D could not start', err); setFailed(true); return; }
    engine.current = e;
    if (engineRef) engineRef.current = e;
    e.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const rest = (id: string) => { const r = e.restingRect(id); setResting(r ? { id, ...r } : null); };
    e.events = {
      onPress: (id, ev) => eventsRef.current?.onPress?.(id, ev),
      onOpen: (id) => eventsRef.current?.onOpen?.(id),
      onEdit: (p, l) => eventsRef.current?.onEdit?.(p, l),
      onLive: setLive,
      describe: (id) => {
        const o = objectsRef.current.find((x) => x.id === id);
        return o ? describeObject(o, objectsRef.current, dataRef.current.courses, dataRef.current.media) : null;
      },
      onFree: () => { setResting(null); eventsRef.current?.onFree?.(); },
      onArrive: (t) => { if (t.kind === 'object') rest(t.id); else setResting(null); eventsRef.current?.onArrive?.(t); },
      onTone: (t) => { setTone(t); eventsRef.current?.onTone?.(t); },
      onCamera: (info) => { setNearest(info.nearestGalaxy); eventsRef.current?.onCamera?.(info); },
    };
    const before = () => e.beginCapture();
    const after = () => e.endCapture();
    window.addEventListener('inkd-before-capture', before);
    window.addEventListener('inkd-after-capture', after);
    return () => {
      window.removeEventListener('inkd-before-capture', before);
      window.removeEventListener('inkd-after-capture', after);
      engine.current = null;
      if (engineRef) engineRef.current = null;
      e.dispose();
    };
  }, [engineRef]);

  // Something floating here may belong to another part of the library.
  useEffect(() => {
    const ids = [...new Set(objects.flatMap((o) => [o.mediaId, wallMedia(o.wall)]).filter((id): id is string => !!id && !mediaById.has(id)))];
    if (ids.length) void fetchReferencedMedia(ids);
  }, [objects, mediaById, fetchReferencedMedia]);

  const media = useMemo(() => {
    const map = new Map<string, MediaInfo>();
    objects.forEach((o) => [o.mediaId, wallMedia(o.wall)].forEach((id) => {
      const m = id ? mediaById.get(id) : undefined;
      if (m) map.set(m.id, { id: m.id, type: m.type, name: m.display_name || m.name, fileName: m.name, url: m.url, poster: m.poster_url ?? null });
    }));
    return map;
  }, [objects, mediaById]);
  const topicText = useMemo(() => {
    const map = new Map<string, string>();
    topics.forEach(({ topic }, id) => map.set(id, plainText(topic.content || '')));
    return map;
  }, [topics]);

  /** How far a page is see-through: right now, its own choice, its planet's, its course's. */
  const seeOf = useMemo(() => {
    const map = new Map<string, number>();
    const by = new Map(objects.map((o) => [o.id, o]));
    const course = new Map(objects.filter((o) => o.kind === 'galaxy').map((o) => [o.courseId, o.glass]));
    objects.forEach((o) => { if (o.kind === 'slide' && o.topicId) map.set(o.topicId, glass ?? o.glass ?? by.get(o.parentId ?? '')?.glass ?? course.get(o.courseId) ?? 0); });
    return map;
  }, [objects, glass]);
  /** Colours of a page: none for plain paper of the app, which already suits its letters. */
  const glassFor = useMemo(() => {
    const known = new Map<string, Glass | null>();
    const app = readColour(`hsl(${getComputedStyle(document.documentElement).getPropertyValue('--background').trim()})`)?.c ?? [15, 23, 42] as RGB;
    return (topicId: string): Glass | null => {
      const see = seeOf.get(topicId) ?? 0;
      const look = lookOf(topicId);
      const key = `${see}|${look}`;
      if (!known.has(key)) {
        const own = /url\(|var\(/.test(look) ? null : readColour(look)?.c ?? null;
        known.set(key, see > 0 || own ? glassOf(own ?? app, tone, see) : null);
      }
      return known.get(key)!;
    };
  }, [seeOf, lookOf, tone]);
  const topicInk = useCallback((topicId: string) => {
    const g = glassFor(topicId);
    if (g) return { paper: css(g.tint).replace(/ \/ 1\)$/, ')').replace(/(\d) (?=\d)/g, '$1, '), ink: css(g.ink).replace(/ \/ 1\)$/, ')').replace(/(\d) (?=\d)/g, '$1, '), alpha: g.alpha };
    const style = getComputedStyle(document.documentElement);
    const look = lookOf(topicId);
    return {
      paper: /url\(|var\(/.test(look) ? `hsl(${style.getPropertyValue('--background').trim()})` : look,
      ink: `hsl(${style.getPropertyValue('--foreground').trim()})`,
    };
  }, [lookOf, glassFor]);

  const placed = useRef(false);
  const flown = useRef<string | number | null>(null);
  useEffect(() => { engine.current?.setScene({ objects, media, topicText, topicInk }); }, [objects, media, topicText, topicInk]);
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    e.canEdit = canEdit;
    e.setFrozen(frozen);
    e.sway = sway;
    e.setSoftFocus(softFocus);
    e.setRoomy(roomy);
    e.journeys = journeys;
    e.setAir(air);
    e.setTool(tool);
    e.select(selectedId);
  }, [canEdit, frozen, tool, selectedId, sway, softFocus, roomy, journeys, air]);

  // First arrival is instant; after that the camera always travels.
  useEffect(() => {
    const e = engine.current;
    if (!e || !target || !objects.length || flown.current === flightKey) return;
    if (!e.poseFor(target)) return;
    flown.current = flightKey;
    if (!placed.current) { placed.current = true; e.jump(target); } else { setResting(null); e.fly(target, pace); }
  }, [flightKey, target, objects, pace]);
  useEffect(() => { engine.current?.setBoost(boost); }, [boost]);

  // The course you are in decides what surrounds it.
  const wanted = useMemo(() => objects.find((o) => o.kind === 'galaxy' && o.courseId === nearest)?.backdrop ?? 'space', [objects, nearest]);
  useEffect(() => { setBackdrop(wanted); engine.current?.setBackdrop(wanted); }, [wanted]);

  const htmls = useMemo(() => {
    const ids = new Set([...live, resting?.id]);
    return objects.filter((o) => ids.has(o.id) && o.topicId).map((o) => topics.get(o.topicId!)?.topic.content || '');
  }, [live, resting?.id, objects, topics]);
  const resolveHtml = useHtmlMediaResolver(htmls);

  const card = useCallback((o: SpaceObject, interactive: boolean) => {
    const hit = o.topicId ? topics.get(o.topicId) : undefined;
    if (!hit) return null;
    return (
      <PageCard
        topic={hit.topic}
        course={hit.course}
        media={getMediaForTopic(hit.topic.id)}
        look={lookOf(hit.topic.id)}
        glass={glassFor(hit.topic.id)}
        resolveHtml={resolveHtml}
        onImageClick={interactive ? face?.onImageClick : undefined}
        onOpenMedia={interactive ? face?.onOpenMedia : undefined}
        hideMedia={face?.hideMedia}
        library={mediaById}
      />
    );
  }, [topics, lookOf, glassFor, getMediaForTopic, resolveHtml, face, mediaById]);

  const byId = useMemo(() => new Map(objects.map((o) => [o.id, o])), [objects]);
  const restingObject = face && resting ? byId.get(resting.id) : undefined;
  // The page at rest is drawn by the browser; what the 3D picture has of it would only look out from behind.
  const faced = restingObject?.kind === 'slide' ? restingObject.id : null;
  useEffect(() => { engine.current?.setFaced(faced); }, [faced]);
  const faceRef = useRef<HTMLDivElement>(null);
  useSlideDepth(faceRef, restingObject?.kind === 'slide' ? restingObject.id : null, frozen || !softFocus);
  const restingMedia = restingObject?.kind === 'star' && restingObject.mediaId ? mediaById.get(restingObject.mediaId) : undefined;

  if (failed) {
    return (
      <div className={cn('flex items-center justify-center p-8 text-center text-sm text-muted-foreground', className)}>
        3D could not start on this computer. You can still present and listen: the Presenter and the Podcast show flat pages here.
      </div>
    );
  }
  return (
    <div className={cn('relative overflow-hidden', className)} style={{ background: BACKDROPS[backdrop] }}>
      <div ref={hostRef} data-space-stage="1" className="absolute inset-0 overflow-hidden select-none" style={{ touchAction: 'none' }}>
        {live.map((id) => {
          const o = byId.get(id);
          const el = engine.current?.cardElement(id);
          return o && el ? createPortal(card(o, false), el, id) : null;
        })}
        {restingObject && resting && restingObject.kind === 'slide' && (
          <div
            key={restingObject.id}
            ref={faceRef}
            data-topic-card="1"
            data-space-face="1"
            className="absolute z-10 overflow-hidden rounded-[1px]"
            style={{ transform: 'translateY(var(--space-give, 0px))', left: resting.left, top: resting.top, width: resting.width, height: resting.height, borderRadius: resting.width * CARD_CORNER, boxShadow: PAGE_SHADOW }}
          >
            <div style={{ width: CARD_W, height: CARD_H, transform: `scale(${resting.width / CARD_W})`, transformOrigin: '0 0' }}>
              {card(restingObject, true)}
            </div>
          </div>
        )}
        {/* A floating picture or film plays in place once you are in front of it. */}
        {restingObject && resting && restingMedia && ['image', 'video', 'audio'].includes(restingMedia.type) && (
          <div
            data-topic-card="1"
            data-space-face="1"
            className="absolute z-10 overflow-hidden rounded-[1px]"
            style={{ transform: 'translateY(var(--space-give, 0px))', left: resting.left, top: resting.top, width: resting.width, height: resting.height, borderRadius: resting.width * CARD_CORNER }}
          >
            {restingMedia.type === 'image' ? (
              <button className="h-full w-full cursor-zoom-in" title="Click to enlarge" onClick={() => face!.onOpenMedia(restingMedia, [restingMedia])}>
                <ResilientMediaImage src={restingMedia.url} alt={restingMedia.display_name} className="h-full w-full object-fill" />
              </button>
            ) : restingMedia.type === 'audio' ? (
              <audio src={restingMedia.url} controls preload="metadata" className="absolute inset-x-[6%] bottom-[5%] w-[88%]" />
            ) : (
              <video src={restingMedia.url} controls preload="metadata" className="h-full w-full bg-black" />
            )}
          </div>
        )}
      </div>
      {surface && resting?.id === surface.objectId && byId.get(surface.objectId)?.topicId && (
        <div
          ref={surface.onReady}
          data-page-surface="1"
          className="inkd-text-template absolute overflow-hidden shadow-xl ring-2 ring-primary/50"
          style={{ left: resting.left, top: resting.top, width: resting.width, height: resting.height, borderRadius: resting.width * CARD_CORNER, background: lookOf(byId.get(surface.objectId)!.topicId!), ...paperVars(lookOf(byId.get(surface.objectId)!.topicId!)) }}
        />
      )}
    </div>
  );
}
