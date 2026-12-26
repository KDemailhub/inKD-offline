import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion, useAnimation, AnimatePresence } from 'framer-motion';
import type { Course, Topic } from '@/hooks/useCourses';
import { useCourseCanvas } from '@/hooks/useCourseCanvas';
import { useTopicFrames } from '@/hooks/useTopicFrames';
import { useTopicSubframes } from '@/hooks/useTopicSubframes';
import { useFreeFrames } from '@/hooks/useFreeFrames';
import { usePresentationSteps } from '@/hooks/usePresentationSteps';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import { useSignedUrls, useHtmlMediaResolver } from '@/hooks/useSignedMediaUrl';
import { MonitorPlay, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, X, Maximize, Minimize, Plus, Minus, ChevronsRight, ChevronsLeft, Image as ImageIcon, Pencil, MousePointer2, Eye, Pin, PinOff, Play, Pause, Presentation, SkipBack, SkipForward, LayoutGrid, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DrawingCanvas } from '@/components/presenter/DrawingCanvas';
import { ModelViewer } from '@/components/media/ModelViewer';
import { AudioPlayer } from '@/components/media/AudioPlayer';
import { DocumentFrame } from '@/components/media/DocumentFrame';
import { ResilientMediaImage } from '@/components/media/ResilientMediaImage';
import { FullPicture } from '@/components/media/FullPicture';
import { PresenterOverlays } from '@/components/presenter/PresenterOverlays';
import { supabase } from '@/integrations/supabase/client';
import { getAdminName, getLicenseFromSession } from '@/lib/license';
import { useLicense } from '@/contexts/LicenseContext';
import { slideFormatWidth } from '@/lib/authoringLayout';
import { isStageHtml } from '@/components/editor/StagePlacementLayer';
import { MediaThumb, SlideBody } from '@/components/presentation/SlideBody';
import { useSpace } from '@/hooks/useSpace';
import { pathStops } from '@/lib/space/model';
import { openList as listOf, placedIds } from '@/lib/placedMedia';
import type { Target } from '@/components/space/engine';
import { SpaceNavigator, type Destination } from '@/components/space/SpaceNavigator';
import { describeObject, nameOf } from '@/lib/space/describe';
import { useEdgeNudge } from '@/components/presentation/EdgeNudge';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { isLive3d } from '@/lib/media/lessonFile';
import { storagePathFromUrl } from '@/lib/mediaUrl';
import { keepPlace } from '@/lib/presenter/lastPlace';
import { stepsIn } from '@/lib/teach/steps';
import { useShow } from '@/lib/teach/show';
import { keepsOwnPress, moveOf, pressOf, type Ahead } from '@/lib/presenter/advance';
import { LessonDeck } from './LessonDeck';
import { usePresenterScreen } from '@/components/presenter/usePresenterScreen';
import type { Scene } from '@/components/presenter/PresenterScreen';

// 3D is heavy; only decks presented in the space pay for it.
import { SpaceTitle, type SpaceTitleText } from '@/components/space/SpaceTitle';
import { PresenterDock } from '@/components/presenter/PresenterDock';
import { LookMenu, nextGlass } from '@/components/space/LookMenu';
import { PlanetMap } from '@/components/space/PlanetMap';
import { ScrubLine } from '@/components/ui/scrub-line';
import { commitSpace } from '@/lib/space/store';
import type { Tone } from '@/lib/space/walls';
import type { SpaceEngine } from '@/components/space/engine';
const SpaceStage = lazy(() => import('@/components/space/SpaceStage'));
const PresenterScreen = lazy(() => import('@/components/presenter/PresenterScreen').then((m) => ({ default: m.PresenterScreen })));
const NO_COURSES: Course[] = [];
/** The same file keeps its key when its address is signed again. */
const lessonOf = (m: { url?: string | null; display_name?: string; name?: string; poster_url?: string | null; posterUrl?: string | null }): Ahead =>
  ({ key: storagePathFromUrl(m.url) ?? m.url ?? '', url: m.url ?? '', name: m.display_name ?? m.name ?? '', posterUrl: m.poster_url ?? m.posterUrl ?? null });




/**
 * The world is hidden ONLY while an external driver (Podcast Canvas) asked for
 * a topic the camera has not reached yet. Hand-driven decks (Presenter
 * Cinematic) must never hide — that is what made the stage go black when the
 * presenter pressed the arrow keys.
 */
export function isCameraPending(
  controlledTopicId: string | null | undefined,
  activeStep: { kind?: string; topicId?: string } | null | undefined,
): boolean {
  if (!controlledTopicId) return false;
  return activeStep?.kind !== 'topic' || activeStep?.topicId !== controlledTopicId;
}

interface CinematicPresenterProps {
  course: Course;
  onExit: () => void;
  onSwitchToRegular?: () => void;
  /** This course never had a flat canvas. */
  onNoCanvas?: () => void;
  /** The host opened its own drawing tools over this view: hold 3D still. */
  hostDrawing?: boolean;
  /** Offer "save to library" for drawings. Resolves true once saved. */
  onSaveDrawing?: (blob: Blob, tags: string[], topic: Topic | null, course: Course) => Promise<boolean>;
  /** External driver — when set, index is locked to the topic frame for that topic id. */
  controlledTopicId?: string | null;
  /** Seed only: open the deck on this topic, then let the presenter navigate
   *  freely. Unlike `controlledTopicId` this never locks or hides the world. */
  initialTopicId?: string | null;
  /** Reports the topic the deck moved to (hand-driven navigation). */
  onTopicChange?: (topicId: string) => void;
  /** External driver — when set, opens the media zoom overlay to the given media. */
  controlledMedia?: { id?: string; url: string; type: string; name: string } | null;
  /** Lets the driver start, stop and follow a film it asked for. */
  controlledVideo?: { ref: React.RefObject<HTMLVideoElement>; onEnded: () => void; onPlay: () => void; onPause: () => void };
  /** Tells the driver when somebody handles something themselves: opened a model, or plays a film with sound. */
  onHands?: (hands: { busy: boolean; sounding: boolean }) => void;
  /** Hides the right-rail, step badge and bottom hint. Keyboard nav (except Esc) is disabled. */
  hideChrome?: boolean;
  /** Override the outermost container class (default fullscreen fixed overlay). */
  containerClassName?: string;
  /** Optional strict media scope for podcast canvas: only these media ids render/open. */
  allowedMediaIds?: string[] | null;
  /** Hide the in-card media strip rendered inside every topic frame. Used by
   *  Podcast Canvas so the bottom "Linked media · click to enlarge" carousel
   *  is the single source of truth for thumbnails. */
  hideFrameMedia?: boolean;
  /** Bump to force the zoom overlay to re-sync to `controlledMedia` even when
   *  the URL/type/name are identical to the previous value. Needed for podcast
   *  replays where the same sentence-linked media should re-enlarge. */
  mediaSyncKey?: number;
  /** Present inside the 3D space instead of on the flat canvas. */
  space?: {
    /** Every course that may be flown to, in order. Drafts already left out. */
    courses: Course[];
    /** Every course the person has: automatic places depend on all of them. */
    allCourses: Course[];
    onCourseChange: (courseId: string) => void;
  };
}

/** Shown only when opening takes long enough to notice. */
const SpaceOpening = () => (
  <div role="status" className="absolute inset-0 flex items-center justify-center text-sm text-white/70 animate-fade-in [animation-delay:350ms] [animation-fill-mode:both]">Opening the 3D space…</div>
);

/**
 * Cinematic (Prezi-style) presenter. Renders the entire canvas world and
 * animates transform between the current frame and the next. Left/right
 * arrows and space walk the path.
 */
export function CinematicPresenter({ course, onExit, onSwitchToRegular, onNoCanvas, controlledTopicId, initialTopicId, onTopicChange, controlledMedia, hideChrome, containerClassName, allowedMediaIds, hideFrameMedia, mediaSyncKey, controlledVideo, onHands, hostDrawing = false, onSaveDrawing, space }: CinematicPresenterProps) {
  const { objects: allObjects, loaded: spaceLoaded, error: spaceError } = useSpace(space?.allCourses ?? NO_COURSES, !!space);
  const { canvas, missing: noCanvas, updateCanvas } = useCourseCanvas(course.id);
  const tellNoCanvas = useRef(onNoCanvas);
  tellNoCanvas.current = onNoCanvas;
  useEffect(() => { if (noCanvas && !space) tellNoCanvas.current?.(); }, [noCanvas, space]);
  // End-of-media cue for ←/→ (works in Presenter Cinematic and Podcast Canvas).
  const edgeNudge = useEdgeNudge();
  const edgeNudgeRef = useRef(edgeNudge.nudge);
  useEffect(() => { edgeNudgeRef.current = edgeNudge.nudge; }, [edgeNudge.nudge]);

  /** Authoring column width for this course's slide format (see authoringLayout). */
  const authoredWidth = slideFormatWidth((course as any).slide_format);
  const { canEdit } = useLicense();
  const topicIds = useMemo(() => (course.topics || []).map((t) => t.id), [course.topics]);
  const { frames: storedFrames } = useTopicFrames(course.id, topicIds);
  const { subframes } = useTopicSubframes(course.id);
  const { freeFrames } = useFreeFrames(course.id);
  const { steps } = usePresentationSteps(course.id);
  const { getMediaForTopic, mediaItems } = useMedia();
  /**
   * A topic only gets a `topic_frames` row once someone opens it in the editor
   * or the canvas editor. Presenting must never depend on that: synthesise an
   * in-memory frame (same auto-layout grid the editor uses) for every topic
   * without one, so no topic can silently vanish from Cinematic / Podcast Canvas.
   */
  const frames = useMemo(() => {
    const placed = new Set(storedFrames.map((f) => f.topic_id));
    const missing = (course.topics || []).filter((t) => !placed.has(t.id));
    if (missing.length === 0) return storedFrames;
    const start = storedFrames.length;
    const virtual = missing.map((t, i) => {
      const n = start + i;
      return {
        id: `virtual-frame-${t.id}`,
        topic_id: t.id,
        course_id: course.id,
        admin_name: null,
        x: (n % 4) * 1800 + 400,
        y: Math.floor(n / 4) * 1100 + 400,
        zoom: 1,
        rotation: 0,
        width: 1600,
        height: 900,
        order_index: n,
        enter_transition: 'zoom' as const,
        hold_ms: 0,
        hidden: false,
        background_url: null,
        background_color: null,
      };
    });
    return [...storedFrames, ...virtual] as typeof storedFrames;
  }, [storedFrames, course.topics, course.id]);

  /** Only what this audience may see: published slides of the given courses. */
  const objects = useMemo(() => {
    if (!space) return [];
    const courseIds = new Set(space.courses.map((c) => c.id));
    const shown = new Set(space.courses.flatMap((c) => (c.topics || []).map((t) => t.id)));
    return allObjects.filter((o) => courseIds.has(o.courseId) && (o.kind !== 'slide' || shown.has(o.topicId ?? '')));
  }, [space, allObjects]);

  const seedTopicId = controlledTopicId ?? initialTopicId ?? null;
  const [index, setIndex] = useState(() => {
    if (!seedTopicId) return 0;
    const initialFrame = frames.find((frame) => frame.topic_id === seedTopicId && !(frame as any).parent_frame_id && !frame.hidden);
    if (!initialFrame) return 0;
    if (steps.length > 0) {
      const ordered = steps.filter((step) => !step.hidden).sort((a, b) => a.step_index - b.step_index);
      const stepIndex = ordered.findIndex((step) => step.kind === 'topic' && step.ref_id === initialFrame.id);
      return stepIndex >= 0 ? stepIndex + 1 : 0;
    }
    const orderedFrames = frames.filter((frame) => !(frame as any).parent_frame_id && !frame.hidden).sort((a, b) => a.order_index - b.order_index);
    const frameIndex = orderedFrames.findIndex((frame) => frame.id === initialFrame.id);
    return frameIndex >= 0 ? frameIndex + 1 : 0;
  });
  const controls = useAnimation();
  const viewportRef = useRef<HTMLDivElement>(null);
  // 0×0 means "not measured yet" — the camera must never animate from a
  // guessed window size, that is what made the first slide render tiny.
  const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 });
  const cameraPlacedRef = useRef(false);
  const [zoomMedia, setZoomMedia] = useState<{ url: string; type: string; name: string; fileName?: string; posterUrl?: string | null; list: { url: string; type: string; name: string }[]; idx: number; manual?: boolean } | null>(null);
  /** Latest narration-driven media instruction received while a manual zoom
   *  was open (`value: null` = "the current sentence has no linked media"). */
  const pendingControlledRef = useRef<{ value: { url: string; type: string; name: string; list: { url: string; type: string; name: string }[]; idx: number } | null } | null>(null);
  /** One-per-session "tap any image to enlarge" hint. */
  const [zoomHint, setZoomHint] = useState(false);

  const [isFs, setIsFs] = useState(false);
  const [chromeHidden, setChromeHidden] = useState(false);
  const idleTimer = useRef<number | null>(null);
  const [zoomBoost, setZoomBoost] = useState(1);
  const [railOpen, setRailOpen] = useState(true);
  const [drawing, setDrawing] = useState(false);
  /** Notes, what comes next and the time, in a window of the presenter's own. */
  const screen = usePresenterScreen(!hideChrome);

  const [pinned, setPinned] = useState<boolean>(() => {
    try { return localStorage.getItem('inkd.presenter.rail.pinned') === '1'; } catch { return false; }
  });
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [autoSecs, setAutoSecs] = useState(6);
  const [bgOpen, setBgOpen] = useState(false);
  const [topicNavOpen, setTopicNavOpen] = useState(false);

  const [canvasBgNatural, setCanvasBgNatural] = useState<number | null>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const zoomVideoRef = useRef<HTMLVideoElement>(null);
  const allowedMediaIdSet = useMemo(
    () => (allowedMediaIds ? new Set(allowedMediaIds) : null),
    [allowedMediaIds]
  );
  const canvasBgTile = useMemo(() => {
    if (!canvas) return 2400;
    const density = Math.max(1, Math.sqrt(Math.max(1, frames.length)));
    const base = Math.sqrt(canvas.width * canvas.height) / (density * 0.64);
    if (canvasBgNatural) return Math.round(Math.max(320, Math.min(canvasBgNatural, base, 2600)));
    return Math.round(Math.max(640, Math.min(2600, base)));
  }, [canvas, frames.length, canvasBgNatural]);

  // Files live in a private bucket: sign every stored background for display.
  const bgAddresses = useMemo(
    () => [canvas?.background_url, ...frames.map((f: any) => f.background_url)],
    [canvas?.background_url, frames],
  );
  const resolveBg = useSignedUrls(bgAddresses);
  const canvasBg = resolveBg(canvas?.background_url);
  // Pictures typed into slide text: signed in one batch for the whole deck.
  const contentHtmls = useMemo(() => (course.topics || []).map((t) => t.content || ''), [course.topics]);
  const resolveHtml = useHtmlMediaResolver(contentHtmls);

  useEffect(() => {
    const url = canvasBg;
    setCanvasBgNatural(null);
    if (!url) return;
    const img = new Image();
    img.onload = () => setCanvasBgNatural(Math.max(img.naturalWidth || 0, img.naturalHeight || 0) || null);
    img.src = url;
  }, [canvasBg]);

  // Persist pin preference
  useEffect(() => {
    try { localStorage.setItem('inkd.presenter.rail.pinned', pinned ? '1' : '0'); } catch {}
  }, [pinned]);

  // Measure the actual stage box. The root element only exists once `canvas`
  // has loaded (there is an early return before it), so this must re-run when
  // the canvas arrives — otherwise the ResizeObserver is never attached and
  // the camera keeps using a stale/guessed viewport.
  useLayoutEffect(() => {
    const measure = () => {
      const el = viewportRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setViewportSize((prev) =>
          Math.abs(prev.w - r.width) < 1 && Math.abs(prev.h - r.height) < 1 ? prev : { w: r.width, h: r.height }
        );
      }
    };
    measure();
    const el = viewportRef.current;
    const ro = el ? new ResizeObserver(measure) : null;
    if (el && ro) ro.observe(el);
    window.addEventListener('resize', measure);
    const raf = window.requestAnimationFrame(measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); window.cancelAnimationFrame(raf); };
  }, [canvas?.id]);



  useEffect(() => {
    const onFs = () => setIsFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const bumpIdle = useCallback(() => {
    setChromeHidden(false);
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    if (pinned) return;
    idleTimer.current = window.setTimeout(() => setChromeHidden(true), 2500);
  }, [pinned]);
  useEffect(() => { bumpIdle(); return () => { if (idleTimer.current) window.clearTimeout(idleTimer.current); }; }, [bumpIdle]);

  const toggleFs = useCallback(async () => {
    try {
      if (!document.fullscreenElement) await viewportRef.current?.requestFullscreen();
      else await document.exitFullscreen();
    } catch {}
  }, []);

  type PathStep =
    | { kind: 'overview' }
    | { kind: 'topic'; topicId: string; objectId?: string; x: number; y: number; w: number; h: number; zoom: number; rotation: number; transition: 'zoom' | 'pan' | 'fade' }
    | { kind: 'subframe'; topicId: string | null; label: string | null; x: number; y: number; w: number; h: number; zoom: number; rotation: number; transition: 'zoom' | 'pan' | 'fade' }
    | { kind: 'object'; objectId: string; mediaId: string | null; label: string }
    | { kind: 'free'; label: string | null; x: number; y: number; w: number; h: number; zoom: number; rotation: number; transition: 'zoom' | 'pan' | 'fade' };

  const path = useMemo<PathStep[]>(() => {
    const out: PathStep[] = [{ kind: 'overview' }];
    if (space) {
      pathStops(objects, course.id).forEach((o) => {
        if (o.kind === 'slide') out.push({ kind: 'topic', topicId: o.topicId!, objectId: o.id, x: 0, y: 0, w: 1600, h: 900, zoom: 1, rotation: 0, transition: 'zoom' });
        else out.push({ kind: 'object', objectId: o.id, mediaId: o.mediaId, label: o.label });
      });
      return out;
    }
    // Frames whose parent is set are reached by zooming INTO the parent —
    // they must never appear as their own top-level step in the path or the
    // Cinematic playthrough will visit the same card twice.
    const topLevelFrames = frames.filter((f) => !(f as any).parent_frame_id);
    const topLevelFrameIds = new Set(topLevelFrames.map((f) => f.id));
    if (steps.length > 0) {
      steps
        .filter((s) => !s.hidden)
        .sort((a, b) => a.step_index - b.step_index)
        .forEach((s) => {
          if (s.kind === 'topic') {
            const f = frames.find((x) => x.id === s.ref_id);
            if (!f || f.hidden) return;
            if (!topLevelFrameIds.has(f.id)) return;
            out.push({ kind: 'topic', topicId: f.topic_id, x: f.x, y: f.y, w: (f.width || 1600), h: (f.height || 900), zoom: f.zoom, rotation: f.rotation, transition: (s.enter_transition as any) || 'zoom' });
          } else if (s.kind === 'subframe') {
            const sf = subframes.find((x) => x.id === s.ref_id);
            if (!sf) return;
            out.push({ kind: 'subframe', topicId: sf.topic_id, label: sf.label, x: sf.x, y: sf.y, w: (sf.width || 1200), h: (sf.height || 700), zoom: sf.zoom, rotation: sf.rotation, transition: (s.enter_transition as any) || 'zoom' });
          } else {
            const ff = freeFrames.find((x) => x.id === s.ref_id);
            if (!ff) return;
            out.push({ kind: 'free', label: ff.label, x: ff.x, y: ff.y, w: ff.width, h: ff.height, zoom: ff.zoom, rotation: ff.rotation, transition: (s.enter_transition as any) || 'zoom' });
          }
        });
      // Topics added after the path was saved have no step yet — append them
      // in frame order so they are still reachable and can be driven by the
      // podcast player instead of being skipped entirely.
      const covered = new Set(
        steps.filter((s) => s.kind === 'topic').map((s) => s.ref_id)
      );
      topLevelFrames
        .filter((f) => !f.hidden && !covered.has(f.id))
        .sort((a, b) => a.order_index - b.order_index)
        .forEach((f) => {
          out.push({ kind: 'topic', topicId: f.topic_id, x: f.x, y: f.y, w: (f.width || 1600), h: (f.height || 900), zoom: f.zoom, rotation: f.rotation, transition: (f.enter_transition as any) || 'zoom' });
        });
    } else {

      // Fallback: legacy behaviour when no explicit path exists yet
      topLevelFrames.filter((f) => !f.hidden).sort((a, b) => a.order_index - b.order_index).forEach((f) => {
        out.push({ kind: 'topic', topicId: f.topic_id, x: f.x, y: f.y, w: (f.width || 1600), h: (f.height || 900), zoom: f.zoom, rotation: f.rotation, transition: f.enter_transition as any });
      });
    }
    return out;
  }, [steps, frames, subframes, freeFrames, space, objects, course.id]);

  const activeStep = path[index];

  /** Index of the externally driven topic in the path, -1 while its frame /
   *  presentation step has not loaded yet. */
  const controlledIndex = useMemo(
    () => (controlledTopicId ? path.findIndex((s) => s.kind === 'topic' && s.topicId === controlledTopicId) : -1),
    [controlledTopicId, path]
  );

  /** True while a driver asked for a topic we cannot place yet. Rendering the
   *  overview in that window is what produced the "slide is tiny" flash. */
  const awaitingControlledTopic = !!controlledTopicId && controlledIndex < 0;
  const controlledCameraPending = isCameraPending(controlledTopicId, activeStep);

  // External driver: lock index to a specific topic's frame in the path.
  useEffect(() => {
    if (controlledIndex >= 0) setIndex(controlledIndex);
  }, [controlledIndex]);

  // Self-heal: if the driver has a topic but the camera drifted to the
  // overview (late data, remount, path rebuild), re-target the topic.
  useEffect(() => {
    if (controlledIndex >= 0 && path[index]?.kind === 'overview') setIndex(controlledIndex);
  }, [controlledIndex, index, path]);

  // Seed mode (Presenter Cinematic): jump to the requested topic once the path
  // exists, then never touch the index again — the presenter drives.
  const seedDoneRef = useRef(false);
  useEffect(() => {
    if (controlledTopicId || !initialTopicId || seedDoneRef.current) return;
    const i = path.findIndex((s) => s.kind === 'topic' && s.topicId === initialTopicId);
    if (i >= 0) { seedDoneRef.current = true; setIndex(i); }
  }, [controlledTopicId, initialTopicId, path]);

  // Report hand-driven slide changes upward so the host stays in sync.
  useEffect(() => {
    if (controlledTopicId || !onTopicChange) return;
    if (activeStep?.kind === 'topic' && activeStep.topicId) onTopicChange(activeStep.topicId);
  }, [activeStep, controlledTopicId, onTopicChange]);

  /* ---- Narrated inside the 3D space: the voice decides where to look ---- */
  const narratedPage = useMemo(() => (space && controlledTopicId ? objects.find((o) => o.kind === 'slide' && o.topicId === controlledTopicId) ?? null : null), [space, controlledTopicId, objects]);
  /** The picture or model being spoken about, when it floats in this course: the camera goes there instead of opening it on top. */
  const narratedStar = useMemo(() => {
    if (!narratedPage || !controlledMedia?.id || !/^(image|model)$/.test(controlledMedia.type)) return null;
    return objects.find((o) => o.courseId === narratedPage.courseId && o.mediaId === controlledMedia.id && !o.hidden && (o.kind === 'star' || o.kind === 'planet')) ?? null;
  }, [narratedPage, controlledMedia?.id, controlledMedia?.type, objects]);
  /** A new topic is introduced by its planet before its first page. */
  const [intro, setIntro] = useState<string | null>(null);
  const introduced = useRef<string | null>(null);
  const narratedPlanet = narratedPage?.parentId ? objects.find((o) => o.id === narratedPage.parentId && o.kind === 'planet' && !o.hidden && (o.label || o.mediaId))?.id ?? null : null;
  const narrating = !!narratedPage;
  useLayoutEffect(() => {
    if (!narrating || narratedPlanet === introduced.current) return;
    introduced.current = narratedPlanet;
    setIntro(narratedPlanet);
  }, [narrating, narratedPlanet]);
  useEffect(() => {
    if (!intro) return;
    const t = window.setTimeout(() => setIntro(null), 4200);
    return () => window.clearTimeout(t);
  }, [intro]);

  // External driver: sync the media zoom overlay from a parent controller.
  useEffect(() => {
    if (controlledMedia === undefined) return;
    const instruction = controlledMedia?.url && !narratedStar
      ? { url: controlledMedia.url, type: controlledMedia.type, name: controlledMedia.name, list: [] as { url: string; type: string; name: string }[], idx: 0 }
      : null;
    setZoomMedia((prev) => {
      if (prev?.manual) {
        // Never yank away an image the viewer opened by hand — but remember
        // the instruction so narration-driven media resumes the moment the
        // manual image is closed.
        pendingControlledRef.current = { value: instruction };
        return prev;
      }
      pendingControlledRef.current = null;
      return instruction;
    });
  }, [controlledMedia?.url, controlledMedia?.type, controlledMedia?.name, mediaSyncKey, narratedStar]);

  /** Single close path for a manually enlarged slide image: hands control
   *  straight back to the narration driver. */
  const closeZoom = useCallback(() => {
    const pending = pendingControlledRef.current;
    pendingControlledRef.current = null;
    setZoomMedia(pending ? pending.value : null);
  }, []);



  // What the listener does with their own hands, for the voice to go along with.
  const tellHands = useRef(onHands);
  tellHands.current = onHands;
  const handOpen = !!zoomMedia?.manual;
  useEffect(() => {
    const root = viewportRef.current;
    if (!root || !hideChrome || !tellHands.current) return;
    let last = '';
    const look = () => {
      const playing = [...root.querySelectorAll<HTMLMediaElement>('video, audio')].filter((m) => m !== controlledVideo?.ref.current && !m.paused && !m.ended);
      const hands = { busy: handOpen || playing.length > 0, sounding: playing.some((m) => !m.muted && m.volume > 0) };
      const key = `${hands.busy}|${hands.sounding}`;
      if (key !== last) { last = key; tellHands.current?.(hands); }
    };
    look();
    // An event that comes just before the element goes away is looked at again afterwards.
    const later = () => { look(); window.setTimeout(look, 60); };
    const events = ['play', 'pause', 'ended', 'volumechange', 'emptied'];
    events.forEach((e) => root.addEventListener(e, later, true));
    return () => { events.forEach((e) => root.removeEventListener(e, later, true)); };
  }, [handOpen, hideChrome, controlledVideo, activeStep]);

  const pressRef = useRef<(dir: 1 | -1) => void>(() => {});
  // Auto-advance timer — advances step every N seconds when enabled
  useEffect(() => {
    if (!autoAdvance || (path.length <= 1 && !space)) return;
    const t = window.setInterval(() => {
      if (space) { pressRef.current(1); return; }
      setIndex((i) => (i >= path.length - 1 ? 0 : i + 1));
    }, Math.max(2, autoSecs) * 1000);
    return () => window.clearInterval(t);
  }, [autoAdvance, autoSecs, path.length, space]);

  const activeTopicId = activeStep && 'topicId' in activeStep ? activeStep.topicId : null;
  const activeTopic = useMemo(
    () => (course.topics || []).find((t) => t.id === activeTopicId),
    [activeTopicId, course.topics]
  );
  const activeMedia = useMemo(
    () => {
      // A floating item or a planet's model is its own one-item list.
      const own = activeStep?.kind === 'object' && activeStep.mediaId ? mediaItems.find((m) => m.id === activeStep.mediaId) : undefined;
      if (own) return [own];
      const media = activeTopic ? getMediaForTopic(activeTopic.id) : [];
      return allowedMediaIdSet ? media.filter((m) => allowedMediaIdSet.has(m.id)) : media;
    },
    [activeTopic, activeStep, mediaItems, getMediaForTopic, allowedMediaIdSet]
  );

  // One-per-session cue that slide images can be tapped to enlarge. Shown the
  // first time a viewer lands on a topic whose slide actually has images.
  useEffect(() => {
    if (!activeTopic || zoomMedia) return;
    if (!/<img/i.test(activeTopic.content || '')) return;
    try {
      if (sessionStorage.getItem('inkd.zoomHint.seen') === '1') return;
      sessionStorage.setItem('inkd.zoomHint.seen', '1');
    } catch { /* private mode — show once per mount instead */ }
    setZoomHint(true);
    const t = window.setTimeout(() => setZoomHint(false), 4500);
    // Moving on before the time is up takes the hint away as well.
    return () => { window.clearTimeout(t); setZoomHint(false); };
  }, [activeTopic?.id]);

  /* ---- 3D space: from one course to the next ---- */
  const [universe, setUniverse] = useState(false);
  /** Something looked at on the side; the next key returns to the path. */
  const [detour, setDetour] = useState<string | null>(null);
  const [spaceHop, setSpaceHop] = useState(0);
  /** Slides one after another, each filling the screen, still flown in 3D. */
  const [slidesOnly, setSlidesOnly] = useState(() => { try { return localStorage.getItem('inkd.space.slidesOnly') === '1'; } catch { return false; } });
  /** The surroundings go out of focus around whatever you arrive at. */
  const [softFocus, setSoftFocus] = useState(() => { try { return localStorage.getItem('inkd.space.focus') !== '0'; } catch { return true; } });
  const toggleFocus = () => { const on = !softFocus; setSoftFocus(on); try { localStorage.setItem('inkd.space.focus', on ? '1' : '0'); } catch { /* lasts for this session only */ } };
  const [air, setAir] = useState(() => { try { return localStorage.getItem('inkd.space.air') !== '0'; } catch { return true; } });
  const toggleAir = () => { const on = !air; setAir(on); try { localStorage.setItem('inkd.space.air', on ? '1' : '0'); } catch { /* lasts for this session only */ } };
  /** The small map: where in the planet you are. */
  const [mapOn, setMapOn] = useState(() => { try { return localStorage.getItem('inkd.space.map') !== '0'; } catch { return true; } });
  const toggleMap = () => { const on = !mapOn; setMapOn(on); try { localStorage.setItem('inkd.space.map', on ? '1' : '0'); } catch { /* lasts for this session only */ } };
  /** See-through pages: what the presenter sets now, else what the course says. */
  const galaxy = objects.find((o) => o.kind === 'galaxy' && o.courseId === course.id);
  const [glassNow, setGlassNow] = useState<number | null>(null);
  const [behind, setBehind] = useState<Tone | null>(null);
  const glass = glassNow ?? galaxy?.glass ?? 0;
  const glassRef = useRef(glass);
  glassRef.current = glass;
  const keepGlass = () => { if (galaxy) { commitSpace('See-through pages', [{ ...galaxy, glass }]); setGlassNow(null); } };
  const spaceEngine = useRef<SpaceEngine | null>(null);
  /** The flight that has finished; the title of a stop waits for it. */
  const [landed, setLanded] = useState('');
  const [finding, setFinding] = useState(false);
  /** The magnifier enlarges a still, so the space holds still for it. */
  const [magnifying, setMagnifying] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setMagnifying(!!(e as CustomEvent).detail?.magnifier);
    window.addEventListener('presenter-overlay-state', on);
    return () => window.removeEventListener('presenter-overlay-state', on);
  }, []);
  const openOnArrival = useRef<string | null>(null);
  const arriveAtRef = useRef<{ courseId: string; end: boolean; objectId?: string } | null>(null);
  const firstStop = slidesOnly && path.length > 1 ? 1 : 0;
  /** Go to one thing in this course, on the path or beside it. */
  const goObject = useCallback((objectId: string) => {
    const i = path.findIndex((s) => (s.kind === 'topic' || s.kind === 'object') && s.objectId === objectId);
    if (i >= 0) { setDetour(null); setIndex(i); } else setDetour(objectId);
  }, [path]);
  const goCourse = useCallback((courseId: string, end = false, objectId?: string) => {
    if (!space) return;
    setUniverse(false); setDetour(null); setSpaceHop((n) => n + 1);
    if (courseId === course.id) { if (objectId) goObject(objectId); else setIndex(end ? Math.max(0, path.length - 1) : firstStop); return; }
    arriveAtRef.current = { courseId, end, objectId };
    space.onCourseChange(courseId);
  }, [space, course.id, path.length, goObject, firstStop]);
  useLayoutEffect(() => {
    const a = arriveAtRef.current;
    if (!a || a.courseId !== course.id) return;
    arriveAtRef.current = null;
    if (a.objectId) goObject(a.objectId);
    else setIndex(a.end ? Math.max(0, path.length - 1) : firstStop);
  }, [course.id, path.length, goObject, firstStop]);
  const courseAt = space ? space.courses.findIndex((c) => c.id === course.id) : -1;
  const nextCourse = space && courseAt >= 0 ? space.courses[courseAt + 1] : undefined;
  const prevCourse = space && courseAt > 0 ? space.courses[courseAt - 1] : undefined;

  const goFrame = useCallback((dir: 1 | -1) => {
    closeZoom();
    if (space) {
      setDetour(null); setSpaceHop((n) => n + 1);
      if (universe) { setUniverse(false); return; }
      const to = index + dir;
      if (to >= firstStop && to < path.length) { setIndex(to); return; }
      const other = dir === 1 ? nextCourse : prevCourse;
      if (other) goCourse(other.id, dir === -1);
      else if (dir === 1 && slidesOnly) { spaceEngine.current?.nudge(1); edgeNudgeRef.current('right', 'Last slide', false); }
      else if (dir === -1) { spaceEngine.current?.nudge(-1); edgeNudgeRef.current('left', slidesOnly ? 'First slide' : 'Start of the first course', false); }
      else if (dir === 1) { setUniverse(true); edgeNudgeRef.current('right', 'End of the last course', false); }
      return;
    }
    setIndex((i) => {
      const cur = path[i];
      const sig = (s: PathStep | undefined) =>
        !s ? '' : s.kind === 'overview'
          ? 'overview'
          : s.kind === 'object' ? s.objectId
          : `${Math.round(s.x)}:${Math.round(s.y)}:${Math.round(s.w)}:${Math.round(s.h)}:${s.zoom}:${s.rotation}`;
      const curSig = sig(cur);
      // Walk forward/back skipping any adjacent steps that would land the
      // camera on the exact same viewport (subframes stacked on top of the
      // parent frame, etc.) — otherwise the badge counter increments while
      // the view stays put.
      let n = i + dir;
      while (n >= 0 && n <= path.length - 1 && sig(path[n]) === curSig) {
        n += dir;
      }
      if (n < 0 || n > path.length - 1) return i;
      return n;
    });
  }, [path, closeZoom, space, universe, index, nextCourse, prevCourse, goCourse, firstStop, slidesOnly]);
  const goFrameRef = useRef(goFrame);
  goFrameRef.current = goFrame;

  /** Back onto the path after wandering off it in the 3D space. */
  const rejoin = useCallback(() => {
    if (!space) return;
    setUniverse(false); setDetour(null); setSpaceHop((n) => n + 1);
  }, [space]);

  const goStart = useCallback(() => {
    closeZoom(); rejoin();
    setIndex(space ? firstStop : 0);
  }, [closeZoom, rejoin, space, firstStop]);

  const setView = useCallback((only: boolean) => {
    setSlidesOnly(only);
    try { localStorage.setItem('inkd.space.slidesOnly', only ? '1' : '0'); } catch { /* lasts for this session only */ }
    closeZoom(); rejoin();
    // From an overview, "Slides" starts with the first slide.
    if (only) setIndex((i) => (i === 0 && path.length > 1 ? 1 : i));
  }, [closeZoom, rejoin, path.length]);
  const startedRef = useRef(false);
  useEffect(() => {
    if (!space || startedRef.current || path.length < 2) return;
    startedRef.current = true;
    if (slidesOnly) setIndex((i) => Math.max(1, i));
  }, [space, path.length, slidesOnly]);

  const goTo = useCallback((to: Destination) => {
    setFinding(false); closeZoom();
    openOnArrival.current = to.mediaId ?? null;
    const o = objects.find((x) => x.id === to.objectId);
    goCourse(to.courseId, false, o?.kind === 'galaxy' ? undefined : to.objectId);
  }, [closeZoom, goCourse, objects]);

  const goOverview = useCallback(() => {
    closeZoom();
    // Overview of the course first, then of all courses.
    if (space && !universe && !detour && path[index]?.kind === 'overview') { setUniverse(true); setSpaceHop((n) => n + 1); return; }
    rejoin();
    const oi = path.findIndex((s) => s.kind === 'overview');
    setIndex(oi >= 0 ? oi : 0);
  }, [path, closeZoom, space, universe, detour, index, rejoin]);

  const jumpToTopic = useCallback((topicId: string) => {
    closeZoom(); rejoin();
    const i = path.findIndex((s) => s.kind === 'topic' && s.topicId === topicId);
    if (i >= 0) setIndex(i);
  }, [path, closeZoom, rejoin]);

  /** Prezi-style "click outside to zoom out". If we're inside a subframe,
   *  step up to that subframe's parent topic. Otherwise fall back to the
   *  Overview step. */
  const zoomOutToParent = useCallback(() => {
    closeZoom();
    if (space) { goOverview(); return; }
    const cur = path[index];
    if (!cur) return;
    if (cur.kind === 'subframe' && cur.topicId) {
      const pi = path.findIndex((s) => s.kind === 'topic' && s.topicId === cur.topicId);
      if (pi >= 0) { setIndex(pi); return; }
    }
    const oi = path.findIndex((s) => s.kind === 'overview');
    setIndex(oi >= 0 ? oi : 0);
  }, [path, index, closeZoom, space, goOverview]);

  const goEnd = useCallback(() => {
    closeZoom(); rejoin();
    setIndex(Math.max(0, path.length - 1));
  }, [path.length, closeZoom, rejoin]);

  // What already stands on the page is not shown a second time below it.
  const loose = useMemo(() => { const on = placedIds(activeTopic?.content || ''); return activeMedia.filter((m) => !on.has(m.id)); }, [activeMedia, activeTopic?.content]);
  const showZoomMediaAt = useCallback((idx: number) => {
    if (activeMedia.length === 0 || idx < 0 || idx >= activeMedia.length) return false;
    const m = activeMedia[idx];
    setZoomMedia({ url: m.url, type: m.type, name: m.display_name, fileName: (m as any).name, posterUrl: (m as any).poster_url ?? null, list: activeMedia, idx });
    return true;
  }, [activeMedia]);

  /** Open an arbitrary list (used by click-to-enlarge on embedded images). */
  const showZoomList = useCallback((list: { url: string; type: string; name: string }[], idx: number) => {
    if (!list.length) return;
    const i = Math.min(Math.max(idx, 0), list.length - 1);
    setZoomMedia({ ...list[i], list, idx: i, manual: true });
  }, []);

  const goMedia = useCallback((dir: 1 | -1) => {
    const side = dir === 1 ? 'right' : 'left';
    // Navigate inside a manually opened list (embedded slide images) first.
    if (zoomMedia?.manual && zoomMedia.list.length > 0) {
      const next = zoomMedia.idx + dir;
      if (next < 0 || next >= zoomMedia.list.length) {
        edgeNudgeRef.current(side, dir === 1 ? 'Last image on this slide' : 'First image on this slide');
        return;
      }
      setZoomMedia({ ...zoomMedia.list[next], list: zoomMedia.list, idx: next, manual: true });
      return;
    }
    if (activeMedia.length === 0) {
      edgeNudgeRef.current(side, 'No media on this slide');
      return;
    }
    if (!zoomMedia || zoomMedia.list.length === 0) {
      showZoomMediaAt(dir === 1 ? 0 : activeMedia.length - 1);
      return;
    }
    const nextIdx = zoomMedia.idx + dir;
    if (nextIdx < 0 || nextIdx >= activeMedia.length) {
      edgeNudgeRef.current(side, dir === 1 ? 'Last media on this slide' : 'First media on this slide');
      return;
    }
    showZoomMediaAt(nextIdx);
  }, [activeMedia.length, showZoomMediaAt, zoomMedia]);

  /** What this stop shows one after another: everything that is not on the page already, and what only comes alive when it is opened. */
  const shows = useMemo<MediaItem[]>(() => {
    if (activeStep?.kind === 'object') return activeMedia.filter((m) => m.type === 'lesson');
    const on = placedIds(activeTopic?.content || '');
    return activeMedia.filter((m) => !on.has(m.id) || isLive3d(m.type));
  }, [activeMedia, activeStep?.kind, activeTopic?.content]);
  const openShow = zoomMedia && !zoomMedia.manual ? shows.findIndex((m) => m.id === (zoomMedia.list[zoomMedia.idx] as { id?: string } | undefined)?.id) : -1;
  /** The last one shown at this stop, so closing it does not start them again. */
  const seenRef = useRef<{ stop: string; at: number }>({ stop: '', at: -1 });
  const stopKey = `${course.id}|${index}`;
  if (seenRef.current.stop !== stopKey) seenRef.current = { stop: stopKey, at: -1 };
  useEffect(() => { if (openShow >= 0) seenRef.current = { stop: stopKey, at: openShow }; }, [openShow, stopKey]);
  const aside = !!space && (universe || !!detour);
  const showing = () => ({ count: shows.length, open: openShow >= 0 ? openShow : null, seen: seenRef.current.at, whole: activeStep?.kind === 'object' });

  // Where to go on another day.
  const placeNow = useRef<[string, string | null, boolean]>([course.id, null, false]);
  if (activeTopicId) placeNow.current = [course.id, activeTopicId, index >= path.length - 1];
  useEffect(() => { if (hideChrome) return; return () => keepPlace(...placeNow.current); }, [hideChrome, course.id]);

  // Points, answers and comparisons on the page itself come before anything else.
  const show = useShow();
  const pageSteps = useMemo(() => stepsIn(activeTopic), [activeTopic]);
  const stepsHere = useRef({ stop: '', made: 0 });
  if (stepsHere.current.stop !== stopKey) stepsHere.current = { stop: stopKey, made: 0 };
  useEffect(() => { if (hideChrome) return; show.start(); return show.stop; }, [hideChrome, show.start, show.stop]);

  /** One press of a clicker: the next thing, whatever it is; or one back. */
  const press = useCallback((dir: 1 | -1) => {
    if (aside) { goFrame(dir); return; }
    if (activeTopic && pageSteps && !zoomMedia && seenRef.current.at < 0) {
      const at = useShow.getState().done[activeTopic.id] ?? 0;
      if (dir === 1 && at < pageSteps) { stepsHere.current.made += 1; show.set(activeTopic.id, at + 1); return; }
      if (dir === -1 && at > 0 && stepsHere.current.made > 0) { stepsHere.current.made -= 1; show.set(activeTopic.id, at - 1); return; }
    }
    if (zoomMedia?.manual && zoomMedia.list[zoomMedia.idx + dir]) { goMedia(dir); return; }
    // A picture opened by hand from the page closes on the way back.
    if (zoomMedia && openShow < 0 && dir === -1) { closeZoom(); return; }
    const move = moveOf(dir, showing());
    if ('open' in move) {
      seenRef.current = { stop: stopKey, at: move.open };
      showZoomMediaAt(activeMedia.indexOf(shows[move.open]));
    } else if ('close' in move) {
      seenRef.current = { stop: stopKey, at: -1 };
      closeZoom();
    } else {
      if (!space && (dir === 1 ? index >= path.length - 1 : index <= 0)) edgeNudgeRef.current(dir === 1 ? 'right' : 'left', dir === 1 ? 'Last page' : 'Start', false);
      goFrame(dir);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aside, goFrame, goMedia, zoomMedia, openShow, closeZoom, shows, activeMedia, showZoomMediaAt, stopKey, space, index, path.length, activeStep?.kind, activeTopic, pageSteps, show.set]);
  pressRef.current = press;

  /** Delegated click handler: any <img> inside slide HTML opens the lightbox. */
  const handleSlideImageClick = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    // The visible magnifier is a ::after pseudo-element on `.inkd-zoomable`.
    // Browsers report that click as targeting the wrapper, not the <img>, so
    // accepting IMG-only targets made the affordance itself inert.
    const clickedImage = target.tagName === 'IMG'
      ? target as HTMLImageElement
      : target.closest('.inkd-zoomable')?.querySelector('img');
    if (!clickedImage) return;
    const root = e.currentTarget;
    const imgs = Array.from(root.querySelectorAll('img'));
    const list = listOf(imgs, (id) => mediaItems.find((m) => m.id === id));
    const idx = imgs.indexOf(clickedImage);
    if (!list.length) return;
    e.preventDefault();
    e.stopPropagation();
    showZoomList(list, Math.max(0, idx));
  }, [showZoomList, mediaItems]);

  const canPrevFrame = index > firstStop || !!prevCourse;
  const canNextFrame = index < path.length - 1 || !!nextCourse || (!!space && !universe && !slidesOnly);

  const spaceTarget = useMemo<Target | null>(() => {
    if (!space) return null;
    if (narratedPage) return { kind: 'object', id: narratedStar?.id ?? intro ?? narratedPage.id };
    if (universe) return { kind: 'universe' };
    if (detour) return { kind: 'object', id: detour };
    if (activeStep?.kind === 'topic' || activeStep?.kind === 'object') return activeStep.objectId ? { kind: 'object', id: activeStep.objectId } : null;
    const galaxy = objects.find((o) => o.kind === 'galaxy' && o.courseId === course.id);
    return galaxy ? { kind: 'object', id: galaxy.id } : null;
  }, [space, universe, detour, activeStep, objects, course.id, narratedPage, narratedStar, intro]);

  const openZoom = useCallback((m: any, list: any[]) => {
    const idx = list.findIndex((x) => x.id === m.id);
    setZoomMedia({ url: m.url, type: m.type, name: m.display_name, fileName: m.name, posterUrl: m.poster_url ?? null, list, idx: Math.max(0, idx) });
  }, []);
  const arrived = useCallback(() => {
    // A planet that is a lesson opens it by itself: that is what you came for.
    const own = activeStep?.kind === 'object' && activeMedia[0]?.type === 'lesson' && !hideChrome && !drawing && !hostDrawing ? activeMedia[0].id : null;
    const id = openOnArrival.current ?? own;
    if (!id) return;
    openOnArrival.current = null;
    const i = activeMedia.findIndex((m) => m.id === id);
    if (i >= 0) showZoomMediaAt(i);
  }, [activeMedia, showZoomMediaAt, activeStep, hideChrome, drawing, hostDrawing]);
  /** Universe, course, planet, slide: where you are, and the way back out. */
  const crumbs = useMemo(() => {
    if (!space) return [];
    const out: { label: string; go: () => void }[] = [{ label: 'Universe', go: () => { closeZoom(); setDetour(null); setUniverse(true); setSpaceHop((n) => n + 1); } }];
    if (universe) return out;
    out.push({ label: course.title, go: () => { closeZoom(); rejoin(); setIndex(0); } });
    const id = detour ?? (activeStep?.kind === 'topic' || activeStep?.kind === 'object' ? activeStep.objectId : undefined);
    const o = id ? objects.find((x) => x.id === id) : undefined;
    if (!o) return out;
    const names = new Map<string, MediaItem>(mediaItems.map((m: MediaItem) => [m.id, m]));
    const planet = o.parentId ? objects.find((x) => x.id === o.parentId && x.kind === 'planet' && !x.hidden) : undefined;
    if (planet && (planet.label || planet.mediaId)) out.push({ label: nameOf(planet, names), go: () => { closeZoom(); rejoin(); goObject(planet.id); } });
    out.push({ label: nameOf(o, names), go: () => { closeZoom(); rejoin(); goObject(o.id); } });
    return out;
  }, [space, universe, detour, activeStep, objects, mediaItems, course.title, closeZoom, rejoin, goObject]);
  const visited = useMemo(() => new Set(path.slice(0, index).flatMap((s) => (s.kind === 'topic' || s.kind === 'object') && s.objectId ? [s.objectId] : [])), [path, index]);
  const flightKey = narratedPage ? `voice|${spaceTarget?.kind === 'object' ? spaceTarget.id : ''}` : `${course.id}|${index}|${universe}|${detour ?? ''}|${spaceHop}`;
  /** A course or a topic planet is announced as the camera settles on it. */
  const stopTitle = useMemo<SpaceTitleText | null>(() => {
    if (!space || landed !== flightKey || spaceTarget?.kind !== 'object') return null;
    const o = objects.find((x) => x.id === spaceTarget.id);
    if (!o || (o.kind !== 'galaxy' && o.kind !== 'planet') || (o.kind === 'planet' && !o.label && !o.mediaId)) return null;
    const { title, detail } = describeObject(o, objects, space.courses, new Map<string, MediaItem>(mediaItems.map((m: MediaItem) => [m.id, m])));
    const [first, ...rest] = detail.split(' · ');
    return o.kind === 'galaxy'
      ? { key: o.id, kind: 'Course', title, detail: rest.join(' · ') }
      : { key: o.id, kind: 'Topic', title, detail: [first === 'Planet' ? '' : first, ...rest].filter(Boolean).join(' · ') };
  }, [space, landed, flightKey, spaceTarget, objects, mediaItems]);
  const stopName = (i: number) => {
    const s = path[i];
    if (!s || s.kind === 'overview') return course.title;
    if (s.kind === 'topic') return (course.topics || []).find((t) => t.id === s.topicId)?.title || 'Page';
    const o = s.kind === 'object' ? objects.find((x) => x.id === s.objectId) : undefined;
    return o ? nameOf(o, new Map<string, MediaItem>(mediaItems.map((m: MediaItem) => [m.id, m]))) : s.label || 'Stop';
  };
  const face = useMemo(() => ({ onImageClick: handleSlideImageClick, onOpenMedia: openZoom, hideMedia: hideFrameMedia }), [handleSlideImageClick, openZoom, hideFrameMedia]);

  /** A press in the 3D space, already told apart from turning the view. */
  const pressSpace = useCallback((id: string | null) => {
    if (hideChrome || drawing || zoomMedia) return;
    const o = id ? objects.find((x) => x.id === id) : null;
    if (!o) { zoomOutToParent(); return; }
    if (o.kind === 'galaxy') { goCourse(o.courseId); return; }
    if (o.courseId !== course.id) { goCourse(o.courseId, false, o.id); return; }
    const i = path.findIndex((s) => (s.kind === 'topic' || s.kind === 'object') && s.objectId === o.id);
    const here = !universe && !detour && i === index;
    // Pressing what you are already looking at opens its media.
    if (here && o.mediaId && activeMedia.length) { showZoomMediaAt(0); return; }
    rejoin();
    if (i >= 0) setIndex(i); else setDetour(o.id);
  }, [hideChrome, drawing, zoomMedia, objects, zoomOutToParent, goCourse, course.id, path, universe, detour, index, activeMedia.length, showZoomMediaAt, rejoin]);
  // Arrow guards follow whichever list is actually open: the manually opened
  // slide-image list when the viewer tapped an image, otherwise the topic's
  // attached media.
  const openList = zoomMedia?.manual && zoomMedia.list.length > 0 ? zoomMedia.list : null;
  const canPrevMedia = openList
    ? zoomMedia!.idx > 0
    : activeMedia.length > 0 && (!zoomMedia || zoomMedia.idx > 0);
  const canNextMedia = openList
    ? zoomMedia!.idx < openList.length - 1
    : activeMedia.length > 0 && (!zoomMedia || zoomMedia.idx < activeMedia.length - 1);

  useEffect(() => {
    if (!activeStep || !canvas) return;
    // Never place the camera from an unmeasured viewport — that is what made
    // the first paint land at overview scale in Podcast Canvas.
    if (viewportSize.w <= 0 || viewportSize.h <= 0) return;
    // Hold still while the driver's topic frame is still loading.
    if (awaitingControlledTopic) return;
    let tx: number, ty: number, finalScale: number, rot = 0;
    if (activeStep.kind === 'object') return; // the 3D stage flies by itself
    if (activeStep.kind === 'overview') {
      const scale = Math.min(viewportSize.w / canvas.width, viewportSize.h / canvas.height) * 0.85;
      finalScale = scale * zoomBoost;
      tx = viewportSize.w / 2 - (canvas.width / 2) * finalScale;
      ty = viewportSize.h / 2 - (canvas.height / 2) * finalScale;
    } else {
      const w = activeStep.w * activeStep.zoom;
      const h = activeStep.h * activeStep.zoom;
      const scale = Math.min(viewportSize.w / w, viewportSize.h / h) * 0.9;
      finalScale = scale * zoomBoost;
      // Correct camera math for rotated ("angulated") frames.
      // The world div uses origin-top-left; framer-motion composes transforms
      // as translate → rotate → scale, so the frame's world-space center
      // (cx, cy) is first rotated around (0,0) by `rot`. We compute where
      // that rotated point lands and translate so it hits viewport center —
      // otherwise rotated frames drift off-screen and appear blank.
      const cx = activeStep.x + w / 2;
      const cy = activeStep.y + h / 2;
      rot = -activeStep.rotation;
      const θ = (rot * Math.PI) / 180;
      const cosT = Math.cos(θ);
      const sinT = Math.sin(θ);
      const rx = cx * cosT - cy * sinT;
      const ry = cx * sinT + cy * cosT;
      tx = viewportSize.w / 2 - rx * finalScale;
      ty = viewportSize.h / 2 - ry * finalScale;
    }
    const first = !cameraPlacedRef.current;
    cameraPlacedRef.current = true;
    const dur = activeStep.kind !== 'overview' && activeStep.transition === 'fade'
      ? 0.7
      : (canvas.default_transition_ms ?? 1400) / 1000;
    // First placement is instant so the deck never flashes at overview scale.
    controls.start({
      x: tx, y: ty, scale: finalScale, rotate: rot,
      transition: first ? { duration: 0 } : { duration: dur, ease: [0.22, 1, 0.36, 1] },
    });
  }, [activeStep, canvas, viewportSize, controls, zoomBoost, awaitingControlledTopic]);


  // Registered once. Revealing hidden controls re-renders the host during the
  // very key press that revealed them; a listener swapped at that moment never
  // runs, which lost the first arrow or clicker press after every pause.
  const onKeyRef = useRef<((e: KeyboardEvent) => void) | null>(null);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => onKeyRef.current?.(e);
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (shouldIgnoreShortcut(e)) return;
      const turn = hideChrome || drawing ? null : pressOf(e);
      // Turning a page does not bring the buttons up in front of the audience.
      if (!turn && !screen.open) bumpIdle();
      // Ignore keys typed into inputs/textareas (rail has no inputs, but be safe).
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) return;
      // In controlled mode (e.g. Podcast Canvas) narration drives the deck.
      // Esc closes a manual zoom / exits; ←/→ only browse a manually opened
      // image list and nudge at its edges instead of stealing slide control.
      if (hideChrome) {
        if (e.key === 'Escape') {
          e.preventDefault();
          // A manually enlarged slide image closes first, then we exit.
          if (zoomMedia?.manual) { closeZoom(); return; }
          onExit();
          return;
        }
        if (space && (e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.metaKey) { setGlassNow(nextGlass(glassRef.current)); return; }
        if (zoomMedia?.manual && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          e.preventDefault();
          goMedia(e.key === 'ArrowRight' ? 1 : -1);
        }
        return;

      }

      // Shift+D / Shift+L toggles (drawing / laser)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'D' || e.key === 'd')) { e.preventDefault(); setDrawing((v) => !v); return; }
      if (drawing && ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z')) return;
      if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); screen.toggle(); return; }
      // The start button of a clicker.
      if (e.key === 'F5') { e.preventDefault(); if (!document.fullscreenElement && !screen.open) toggleFs(); return; }
      if (e.key === '.') { e.preventDefault(); window.dispatchEvent(new CustomEvent('presenter-toggle-blackout')); return; }
      // Escape: exit zoom first, then fullscreen, then close cinematic
      if (e.key === 'Escape') {
        e.preventDefault();
        if (drawing) { setDrawing(false); return; }
        if (zoomMedia) { closeZoom(); return; }
        if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
        onExit();
        return;
      }
      if (drawing) return;
      // Any clicker: the next thing on this page, then the next page. ↑ and ↓ go straight to a page.
      if (turn) {
        if (keepsOwnPress(e)) return;
        e.preventDefault();
        if (turn === 'next') press(1);
        else if (turn === 'back') press(-1);
        else goFrame(turn === 'nextPage' ? 1 : -1);
        return;
      }
      if (zoomMedia) return;
      if (e.key === 'Home') {
        e.preventDefault(); goStart();
      } else if (e.key === 'End') {
        e.preventDefault(); goEnd();
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFs();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoomBoost((z) => Math.min(3, +(z + 0.15).toFixed(2)));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setZoomBoost((z) => Math.max(0.4, +(z - 0.15).toFixed(2)));
      } else if (e.key === '0') {
        e.preventDefault(); setZoomBoost(1);
      } else if (e.key === 'o' || e.key === 'O') {
        e.preventDefault(); goOverview();
      } else if (space && (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))) {
        e.preventDefault(); setFinding(true);
      } else if (space && (e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.metaKey) {
        setGlassNow(nextGlass(glassRef.current));
      } else if (space && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault(); setView(!slidesOnly);
      } else if (space && /^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // A number picks a course from the universe, or a slide within a course.
        e.preventDefault();
        const n = Number(e.key);
        if (universe) { if (space.courses[n - 1]) goCourse(space.courses[n - 1].id); } else if (n < path.length) { rejoin(); setIndex(n); }
      }
    };
    onKeyRef.current = onKey;
  }, [path.length, onExit, zoomMedia, closeZoom, bumpIdle, toggleFs, goFrame, goMedia, press, screen, goStart, goEnd, goOverview, drawing, hideChrome, space, slidesOnly, setView, universe, goCourse, rejoin]);

  /* ---- 3D lessons: the open one, and those that come next ---- */
  const calm = space ? landed === flightKey : true;
  const openLesson = useMemo(() => (zoomMedia?.type === 'lesson' ? lessonOf({ url: zoomMedia.url, name: zoomMedia.name, posterUrl: zoomMedia.posterUrl }) : null), [zoomMedia]);
  const comingLessons = useMemo<Ahead[]>(() => {
    if (hideChrome || aside) return [];
    const of = (list: MediaItem[]) => list.filter((m) => m.type === 'lesson').map(lessonOf);
    const at = (i: number) => {
      const s = path[i];
      if (!s) return [];
      if (s.kind === 'object') return of(mediaItems.filter((m) => m.id === s.mediaId));
      const media = 'topicId' in s && s.topicId ? getMediaForTopic(s.topicId) : [];
      return of(allowedMediaIdSet ? media.filter((m) => allowedMediaIdSet.has(m.id)) : media);
    };
    return [...of(shows.slice(openShow + 1)), ...at(index + 1), ...at(index + 2), ...of(shows)];
  }, [hideChrome, aside, path, index, mediaItems, getMediaForTopic, allowedMediaIdSet, shows, openShow]);

  /* ---- the presenter's own screen ---- */
  const scenes = useMemo<{ now: Scene; next: Scene }>(() => {
    const blank: Scene = { kind: 'title', title: '' };
    if (!screen.open) return { now: blank, next: blank };
    const names = new Map<string, MediaItem>(mediaItems.map((m: MediaItem) => [m.id, m]));
    const stop = (i: number): Scene => {
      const s = path[i];
      if (!s || s.kind === 'overview') return { kind: 'title', title: course.title, detail: 'The whole course' };
      const topic = 'topicId' in s && s.topicId ? (course.topics || []).find((t) => t.id === s.topicId) : undefined;
      if (topic) return { kind: 'page', topic, course, media: getMediaForTopic(topic.id) };
      const o = s.kind === 'object' ? objects.find((x) => x.id === s.objectId) : undefined;
      const m = o?.mediaId ? names.get(o.mediaId) : undefined;
      if (m) return { kind: 'media', item: m };
      return { kind: 'title', title: o ? nameOf(o, names) : 'label' in s && s.label ? s.label : 'Stop', detail: o?.kind === 'planet' ? 'Topic' : undefined };
    };
    const held = detour ? objects.find((x) => x.id === detour) : undefined;
    const now: Scene = zoomMedia
      ? { kind: 'media', item: { id: zoomMedia.url, url: zoomMedia.url, type: zoomMedia.type, display_name: zoomMedia.name, poster_url: zoomMedia.posterUrl ?? null } as unknown as MediaItem }
      : universe ? { kind: 'title', title: 'All courses' }
      : held ? { kind: 'title', title: nameOf(held, names), detail: 'Beside the path' }
      : stop(index);
    let next: Scene;
    const more = zoomMedia?.manual ? zoomMedia.list[zoomMedia.idx + 1] : undefined;
    const move = moveOf(1, showing());
    if (universe) next = stop(index);
    else if (!aside && more) next = { kind: 'media', item: { ...more, id: more.url, display_name: more.name } as unknown as MediaItem };
    else if (!aside && 'open' in move) next = { kind: 'media', item: shows[move.open] };
    else if (index < path.length - 1) next = stop(index + 1);
    else if (nextCourse) next = { kind: 'title', title: nextCourse.title, detail: 'Next course' };
    else next = { kind: 'title', title: 'The end', detail: 'Nothing comes after this' };
    return { now, next };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen.open, mediaItems, path, index, course, objects, getMediaForTopic, zoomMedia, universe, detour, aside, shows, openShow, nextCourse]);
  // From now on the buttons are on the presenter's screen, not in front of the audience.
  useEffect(() => {
    if (!screen.open) return;
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    setChromeHidden(true);
    setFinding(false); setTopicNavOpen(false);
  }, [screen.open]);

  // Copy-guard: disable right-click and drag inside the presenter
  useEffect(() => {
    const block = (e: Event) => e.preventDefault();
    const el = viewportRef.current;
    if (!el) return;
    el.addEventListener('contextmenu', block);
    el.addEventListener('dragstart', block);
    return () => { el.removeEventListener('contextmenu', block); el.removeEventListener('dragstart', block); };
  }, []);

  const uploadBackground = useCallback(async (file: File) => {
    try {
      const adminName = getAdminName(getLicenseFromSession()) || 'inkd';
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id || 'anon';
      const { optimizeUploadFile } = await import('@/lib/mediaOptimize');
      const ready = await optimizeUploadFile(file, { maxDimension: 2560, quality: 0.86, minBytesToOptimize: 450_000 });
      const ext = ready.file.name.split('.').pop() || 'webp';
      const objPath = `${adminName}/${uid}/canvas-bg-${Date.now()}.${ext}`;
      const { data: upData, error } = await supabase.storage.from('media').upload(objPath, ready.file, {
        contentType: ready.file.type || undefined,
        upsert: true,
      });
      if (error) throw error;
      if (upData?.signedUrl) {
        const { primeSignedMediaUrl } = await import('@/lib/mediaUrl');
        primeSignedMediaUrl(objPath, upData.signedUrl);
      }
      const { data: pub } = supabase.storage.from('media').getPublicUrl(objPath);
      await updateCanvas({ background_url: pub.publicUrl });
    } catch (err) {
      console.error('[cinematic] background upload failed', err);
    }
  }, [updateCanvas]);

  if (space ? !spaceLoaded && !!spaceError : !canvas || path.length === 0) {
    return (
      <div className="fixed inset-0 z-50 bg-black flex items-center justify-center text-white">
        <div className="text-center">
          <p className="mb-4">{space ? spaceError : noCanvas ? 'This course has no cinematic canvas yet.' : 'Opening…'}</p>
          <Button onClick={onExit} variant="secondary">Exit</Button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={viewportRef}
      data-drawing-stage="1"
      data-presenting="1"
      className={containerClassName ?? "fixed inset-0 z-[100] overflow-hidden"}

      onMouseMove={bumpIdle}
      onClick={(e) => {
        bumpIdle();
        if (hideChrome || drawing || space) return;
        // Prezi-style: click on empty canvas area zooms out to parent or overview.
        const target = e.target as HTMLElement | null;
        if (!target) return;
        if (target.closest('[data-topic-card]') || target.closest('[data-presenter-chrome]')) return;
        if (zoomMedia) return;
        if (activeStep?.kind === 'overview') return;
        zoomOutToParent();
      }}
      style={{
        background: space ? '#04060c' : canvas?.background_color || '#0a0a0a',
        cursor: chromeHidden ? 'none' : 'default',
      }}
    >
      {edgeNudge.element}

      {space && (
        <Suspense fallback={<SpaceOpening />}>
          <SpaceStage
            className="absolute inset-0"
            courses={space.courses}
            objects={objects}
            target={spaceTarget}
            flightKey={flightKey}
            frozen={drawing || hostDrawing || magnifying || !!zoomMedia}
            boost={slidesOnly && !universe ? zoomBoost / 0.9 : zoomBoost}
            pace={slidesOnly ? 0.6 : 1}
            sway={!finding}
            softFocus={softFocus}
            roomy={softFocus && !slidesOnly}
            journeys
            air={air}
            glass={glassNow}
            engineRef={spaceEngine}
            events={{ onTone: setBehind, onPress: pressSpace, onArrive: () => { setLanded(flightKey); arrived(); } }}
            face={face}
          />
        </Suspense>
      )}
      {space && (!hideChrome || (intro && !narratedStar)) && <SpaceTitle tone={behind} text={drawing || hostDrawing || finding || zoomMedia ? null : stopTitle} />}
      {space && hideChrome && (
        <div data-presenter-chrome="1" className="dock absolute right-24 top-3 z-[60]">
          <LookMenu down glass={glass} onGlass={setGlassNow} onKeep={canEdit && galaxy ? keepGlass : undefined} kept={glassNow === null || glassNow === (galaxy?.glass ?? 0)} focus={softFocus} onFocus={toggleFocus} map={mapOn} onMap={toggleMap} air={objects.some((o) => o.kind === 'planet' && !o.hidden) ? air : null} onAir={toggleAir} />
        </div>
      )}
      {space && mapOn && !zoomMedia && !drawing && !hostDrawing && !finding && !magnifying && !universe && spaceTarget?.kind === 'object' && (
        <PlanetMap objects={objects} currentId={spaceTarget.id} engine={spaceEngine} seen={visited} onGo={hideChrome ? undefined : (id) => { closeZoom(); rejoin(); goObject(id); }} awake={landed !== flightKey || (!hideChrome && !chromeHidden)} className={`absolute left-4 z-[58] ${hideChrome ? 'top-16' : 'top-4'}`} />
      )}
      {space && !hideChrome && !zoomMedia && !drawing && path.length > 2 && (
        <div data-presenter-chrome="1" onMouseDown={(e) => e.preventDefault()} className={`absolute inset-x-3 bottom-[-3px] z-[65] before:absolute before:inset-x-[-5px] before:top-1/2 before:h-[9px] before:-translate-y-1/2 before:rounded-full before:bg-black/45 before:content-[''] transition-opacity duration-500 ${chromeHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
          <ScrubLine dark count={path.length} current={universe ? -1 : index} label="Stops of the presentation" big={(i) => i === 0 || path[i].kind === 'object'} say={stopName} onPick={(i) => { closeZoom(); rejoin(); setIndex(i); }} />
        </div>
      )}

      {!space && canvas && (
      <motion.div
        className="absolute top-0 left-0 origin-top-left"
        style={{
          width: canvas.width,
          height: canvas.height,
          background: canvas.background_color || '#0a0a0a',
          visibility: controlledCameraPending ? 'hidden' : 'visible',
        }}
        animate={controls}
        initial={false}
      >
        {canvasBg && (
          <div
            aria-hidden
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage: `url(${canvasBg})`,
              backgroundRepeat: 'repeat',
              backgroundPosition: 'center',
              backgroundSize: `${canvasBgTile}px auto`,
              filter: 'saturate(1.04) brightness(0.9)',
              opacity: 1,
            }}
          />
        )}
        {canvas.background_url && (
          <div
            aria-hidden
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage:
                "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.5'/></svg>\"), radial-gradient(ellipse at center, transparent 0%, transparent 58%, rgba(0,0,0,0.48) 100%)",
              backgroundSize: '220px 220px, cover',
              mixBlendMode: 'soft-light',
              opacity: 0.12,
            }}
          />
        )}
        {(course.topics || []).map((topic) => {
          const frame = frames.find((f) => f.topic_id === topic.id);
          if (!frame || frame.hidden) return null;
          // Nested (child) topic frames are rendered inside their parent's
          // cinematic step, not as standalone overlapping cards.
          if ((frame as any).parent_frame_id) return null;
          const w = (frame.width || 1600) * frame.zoom;
          const h = (frame.height || 900) * frame.zoom;
          const topicMedia = getMediaForTopic(topic.id);
          const media = allowedMediaIdSet ? topicMedia.filter((m) => allowedMediaIdSet.has(m.id)) : topicMedia;
          const frameOpacity = typeof frame.opacity === 'number' ? frame.opacity : 1;
          const isTransparent = frame.transparent_card || frame.background_color === 'transparent';
          const frameBgUrl = resolveBg(frame.background_url);
          const frameBg = frameBgUrl
            ? `center/cover no-repeat url(${frameBgUrl})`
            : isTransparent
              ? 'transparent'
              : (frame.background_color || 'hsl(var(--background) / 0.88)');
          return (
            <div
              key={topic.id}
              data-topic-card="1"
              className="absolute rounded-3xl overflow-hidden shadow-2xl cursor-pointer"
              onClick={(e) => {
                // Only intercept when the camera isn't already focused on
                // this topic — lets nested buttons (media thumbs) keep working.
                if (activeStep?.kind === 'topic' && (activeStep as any).topicId === topic.id) {
                  e.stopPropagation();
                  return;
                }
                e.stopPropagation();
                jumpToTopic(topic.id);
              }}
              title="Jump to this page"
              style={{
                left: frame.x,
                top: frame.y,
                width: w,
                height: h,
                transform: `rotate(${frame.rotation}deg)`,
              }}
            >
              <div
                className="absolute inset-0"
                style={{
                  background: frameBg,
                  opacity: frameOpacity,
                  backdropFilter: isTransparent && !frame.background_url ? 'blur(6px)' : undefined,
                }}
              />
              {frame.background_url && <div className="absolute inset-0 bg-background/35" />}
              {/* Prezi-style viewport scaler — inner content is authored at a
                  fixed 1600×900 base, then uniformly scaled to fill the frame's
                  actual size. Enlarging or shrinking the frame proportionally
                  scales every child (text, media, padding). */}
              {(() => {
                const baseW = 1600, baseH = 900;
                const s = Math.min(w / baseW, h / baseH);
                return (
              <div
                className="absolute top-0 left-0 origin-top-left inkd-text-template"
                style={{ width: baseW, height: baseH, transform: `scale(${s})` }}
              >
              <SlideBody
                topic={topic}
                media={media}
                authoredWidth={authoredWidth}
                resolveHtml={resolveHtml}
                onImageClick={handleSlideImageClick}
                onOpenMedia={openZoom}
                hideMedia={hideFrameMedia}
              />
              </div>

                );
              })()}
            </div>
          );
        })}
      </motion.div>
      )}

      {/* Chrome — floating collapsible rail on the right, never covers the card.
          Hidden entirely when the presenter is externally driven (Podcast Canvas). */}
      {!hideChrome && (
      <div data-presenter-chrome="1" className={`transition-opacity duration-500 ${chromeHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
        {/* Bottom-left cluster — step badge + regular-view toggle, out of the
            way of the topic card. Everything else lives in the right rail. */}
        <div
          className="absolute bottom-3 left-3 z-[70] flex items-center gap-2"
          onMouseDown={(e) => e.preventDefault()}
        >
          {onSwitchToRegular && (
            <button
              onClick={onSwitchToRegular}
              tabIndex={-1}
              className="flex items-center gap-1.5 text-[11px] text-white bg-black/70 hover:bg-black/80 px-2.5 py-1.5 rounded-full"
              title="Switch to regular presenter"
            >
              <Presentation className="h-3.5 w-3.5" />
              <span>Regular view</span>
            </button>
          )}
          <div className={`text-xs text-white/85 bg-[rgb(16_20_34/0.92)] border border-white/10 px-3 h-9 leading-[34px] squircle-sm tabular-nums truncate ${space ? "max-w-[calc(50vw-300px)]" : "max-w-[55vw]"}`}>
            {space && !universe && index > 0 ? `${index}/${path.length - 1}` : !space ? `${index + 1}/${path.length}` : ''}
            {crumbs.map((c, i) => (
              <span key={i}>
                {(i > 0 || !space || (!universe && index > 0)) && <span aria-hidden className="mx-1 text-white/45">›</span>}
                <button tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={c.go} className={i === crumbs.length - 1 ? 'font-semibold' : 'text-white/70 hover:text-white hover:underline'}>{c.label}</button>
              </span>
            ))}
            {!space && activeStep?.kind === 'overview' ? ' · Overview' : ''}
            {!space && activeStep?.kind === 'topic' && activeTopic ? ` · ${activeTopic.title}` : ''}
            {activeStep?.kind === 'subframe' ? ` · ${activeTopic?.title ?? ''} › ${activeStep.label || 'sub'}` : ''}
            {activeStep?.kind === 'free' ? ` · ${activeStep.label || 'Free'}` : ''}
            {!space && activeMedia.length > 0 ? ` · ${activeMedia.length} media` : ''}
          </div>
        </div>

        {space && (
          <PresenterDock
            slidesOnly={slidesOnly} onView={setView}
            canBack={index > 0 || canPrevMedia} canNext={canNextFrame || canNextMedia || pageSteps > 0} onBack={() => press(-1)} onNext={() => press(1)}
            onStart={goStart} onEnd={goEnd} onFind={() => setFinding(true)}
            drawing={drawing} onDraw={() => setDrawing((v) => !v)}
            screen={screen.open} onScreen={screen.toggle}
            full={isFs} onFull={toggleFs}
            auto={autoAdvance} onAuto={() => setAutoAdvance((v) => !v)} autoSecs={autoSecs} onAutoSecs={setAutoSecs}
            pinned={pinned} onPin={() => setPinned((v) => !v)}
            onExit={onExit}
            look={<LookMenu glass={glass} onGlass={setGlassNow} onKeep={canEdit && galaxy ? keepGlass : undefined} kept={glassNow === null || glassNow === (galaxy?.glass ?? 0)} focus={softFocus} onFocus={toggleFocus} map={mapOn} onMap={toggleMap} air={objects.some((o) => o.kind === 'planet' && !o.hidden) ? air : null} onAir={toggleAir} />}
          />
        )}

        {/* Floating rail — collapsible, right edge, works in portrait/landscape.
            Rail navigation and keyboard hotkeys are mapped to the same actions. */}
        {!space && <div
          className="absolute top-1/2 right-2 -translate-y-1/2 z-[70] flex items-center gap-1.5"
          onMouseDown={(e) => e.preventDefault() /* keep focus off buttons so Space stays a hotkey */}
        >
          <button
            onClick={() => setRailOpen((o) => !o)}
            className="h-9 w-6 rounded-l-lg bg-black/70 hover:bg-black/80 text-white flex items-center justify-center"
            title={railOpen ? 'Hide controls' : 'Show controls'}
            aria-label={railOpen ? 'Hide controls' : 'Show controls'}
            tabIndex={-1}
          >
            {railOpen ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
          </button>
          {railOpen && (
            <div className="flex items-start gap-1.5">
              {/* Secondary column — appears when auto-advance is on (settings) */}
              {autoAdvance && (
                <div className="flex flex-col gap-1 bg-black/70 p-2 rounded-2xl shadow-2xl text-white text-[11px] w-24">
                  <div className="opacity-80">Every</div>
                  <input
                    type="number" min={2} max={120} value={autoSecs}
                    onChange={(e) => setAutoSecs(Math.max(2, Math.min(120, parseInt(e.target.value || '6', 10))))}
                    className="bg-white/10 rounded px-1.5 py-1 text-white text-center tabular-nums"
                    tabIndex={-1}
                  />
                  <div className="opacity-60 text-center">seconds</div>
                </div>
              )}
                {/* Secondary column — background swap */}
              {bgOpen && (
                <div className="flex flex-col gap-1.5 bg-black/70 p-2 rounded-2xl shadow-2xl text-white text-[11px] w-40">
                  <div className="opacity-80">Canvas background</div>
                  <input
                    ref={bgInputRef} type="file" accept="image/*" className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadBackground(f); e.target.value = ''; }}
                  />
                  <Button size="sm" variant="secondary" tabIndex={-1} onClick={() => bgInputRef.current?.click()}>Upload image</Button>
                  <input
                    type="url" placeholder="or paste URL"
                    className="bg-white/10 rounded px-1.5 py-1 text-white placeholder:text-white/40"
                    onKeyDown={(e) => { if (e.key === 'Enter') { updateCanvas({ background_url: (e.target as HTMLInputElement).value || null }); (e.target as HTMLInputElement).value=''; } }}
                  />
                  <Button size="sm" variant="ghost" tabIndex={-1} className="text-white/80" onClick={() => updateCanvas({ background_url: null })}>Clear</Button>
                </div>
              )}
              {/* Primary column */}
              <div className="flex max-h-[96vh] flex-col gap-0.5 overflow-y-auto bg-black/70 [scrollbar-width:none] p-1 rounded-2xl shadow-2xl [&_button]:shrink-0 [@media(max-height:1240px)]:[&_button]:!h-9 [@media(max-height:1240px)]:[&_button]:!min-h-0 [@media(max-height:1060px)]:[&_button]:!h-[30px]">
                {/* Mode dropdown — quick switch back to regular presenter */}
                {onSwitchToRegular && (
                  <>
                    <select
                      tabIndex={-1}
                      value="cinematic"
                      onChange={(e) => { if (e.target.value === 'regular') onSwitchToRegular(); }}
                      onMouseDown={(e) => e.stopPropagation()}
                      className="text-[11px] bg-white/10 text-white rounded-md px-1.5 py-1 border-0 focus:outline-none w-24"
                      title="Presentation mode"
                    >
                      <option value="cinematic">{space ? '3D space' : 'Cinematic'}</option>
                      <option value="regular">Regular</option>
                    </select>
                    <div className="h-px bg-white/10 mx-1 my-1" />
                  </>
                )}
                {/* Navigation: rail and hotkeys mirror these actions. */}
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} disabled={!canPrevFrame} onClick={goStart} title="Start (Home)">
                  <SkipBack className="h-4 w-4 text-white" />
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={goOverview} title="Zoom out to overview (O)">
                  <LayoutGrid className="h-4 w-4 text-white" />
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} disabled={!canPrevFrame} onClick={() => goFrame(-1)} title="Previous page (↑)">
                  <ChevronUp className="h-4 w-4 text-white" />
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} disabled={!canNextFrame} onClick={() => goFrame(1)} title="Next page (↓)">
                  <ChevronDown className="h-4 w-4 text-white" />
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} disabled={!canNextFrame} onClick={goEnd} title="End">
                  <SkipForward className="h-4 w-4 text-white" />
                </Button>
                <div className="h-px bg-white/10 mx-1" />
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} disabled={!canPrevMedia} onClick={() => goMedia(-1)} title="Previous media">
                  <ChevronLeft className="h-4 w-4 text-white" />
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} disabled={!canNextMedia} onClick={() => goMedia(1)} title="Next media">
                  <ChevronRight className="h-4 w-4 text-white" />
                </Button>
                <div className="h-px bg-white/10 mx-1" />
                {/* Pin */}
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => setPinned((p) => !p)} title={pinned ? 'Unpin controls' : 'Pin controls'} aria-pressed={pinned}>
                  {pinned ? <Pin className="h-4 w-4 text-amber-300" /> : <PinOff className="h-4 w-4 text-white" />}
                </Button>
                <div className="h-px bg-white/10 mx-1" />
                {/* Zoom */}
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => setZoomBoost((z) => Math.min(3, +(z + 0.15).toFixed(2)))} title="Zoom in (+)">
                  <Plus className="h-4 w-4 text-white" />
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => setZoomBoost((z) => Math.max(0.4, +(z - 0.15).toFixed(2)))} title="Zoom out (−)">
                  <Minus className="h-4 w-4 text-white" />
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => setZoomBoost(1)} title="Reset zoom (0)">
                  <span className="text-white text-[11px] leading-none">1:1</span>
                </Button>
                <div className="h-px bg-white/10 mx-1" />
                {/* Tools */}
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => setDrawing((v) => !v)} title="Toggle draw (D)" aria-pressed={drawing}>
                  <Pencil className={`h-4 w-4 ${drawing ? 'text-amber-300' : 'text-white'}`} />
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => window.dispatchEvent(new CustomEvent('presenter-toggle-laser'))} title="Laser pointer (L)" aria-label="Laser pointer (L)">
                  <MousePointer2 className="h-4 w-4 text-white" />
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => window.dispatchEvent(new CustomEvent('presenter-toggle-blackout'))} title="Blackout (B)" aria-label="Blackout (B)">
                  <Eye className="h-4 w-4 text-white" />
                </Button>
                <div className="h-px bg-white/10 mx-1" />
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => window.dispatchEvent(new CustomEvent('presenter-toggle-spotlight'))} aria-label="Spotlight (S)" title="Spotlight (S)"><span className="text-white">S</span></Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => window.dispatchEvent(new CustomEvent('presenter-toggle-magnifier'))} aria-label="Magnifier (M)" title="Magnifier (M)"><span className="text-white">M</span></Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => window.dispatchEvent(new CustomEvent('presenter-toggle-whiteout'))} aria-label="Whiteout (W)" title="Whiteout (W)"><span className="text-white">W</span></Button>
                {/* Auto-advance */}
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => setAutoAdvance((v) => !v)} title={autoAdvance ? 'Stop auto-advance' : 'Start auto-advance'} aria-pressed={autoAdvance}>
                  {autoAdvance ? <Pause className="h-4 w-4 text-amber-300" /> : <Play className="h-4 w-4 text-white" />}
                </Button>
                {/* Background */}
                {canEdit && !space && (
                  <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => setBgOpen((v) => !v)} title="Change canvas background" aria-pressed={bgOpen}>
                    <ImageIcon className={`h-4 w-4 ${bgOpen ? 'text-amber-300' : 'text-white'}`} />
                  </Button>
                )}
                {/* Topic nav — jump to any topic frame while presenting */}
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={() => setTopicNavOpen((v) => !v)} title="Page navigator" aria-pressed={topicNavOpen}>
                  <LayoutGrid className={`h-4 w-4 ${topicNavOpen ? 'text-amber-300' : 'text-white'}`} />
                </Button>
                <div className="h-px bg-white/10 mx-1" />
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={screen.toggle} title="Presenter screen: notes, next page and time (P)" aria-label="Presenter screen (P)" aria-pressed={screen.open}>
                  <MonitorPlay className={`h-4 w-4 ${screen.open ? 'text-amber-300' : 'text-white'}`} />
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={toggleFs} title="Fullscreen (F)">
                  {isFs ? <Minimize className="h-4 w-4 text-white" /> : <Maximize className="h-4 w-4 text-white" />}
                </Button>
                <Button size="icon" className="min-h-[44px] min-w-[44px]" variant="ghost" tabIndex={-1} onClick={onExit} title="Exit (Esc)">
                  <X className="h-4 w-4 text-white" />
                </Button>
              </div>
            </div>
          )}
        </div>}

        {/* Key hint — bottom-center, out of the way of topic cards. In the space
            it would run into the longer path, so it shows on arrival only. */}
        {!space && <div className="hidden md:block absolute bottom-3 left-1/2 -translate-x-1/2 z-20 text-[11px] text-white/60 bg-black/45 px-2.5 py-1 rounded-full">
          → Space Enter next · ← back · ↑/↓ page · P presenter screen · F full · Esc
        </div>}
      </div>
      )}

      {/* Topic navigator pane — floating list of every topic step so the
          presenter can jump directly. Hidden in hideChrome mode so podcast
          canvas viewers only see the cinematic camera. */}
      {!hideChrome && topicNavOpen && (
        <div data-presenter-chrome="1" className="absolute top-16 left-3 z-[75] w-64 max-h-[70vh] overflow-y-auto scrollbar-thin rounded-2xl bg-black/75 backdrop-blur border border-white/10 shadow-2xl p-2 text-white">
          <div className="flex items-center justify-between px-2 py-1 mb-1">
            <span className="text-[11px] uppercase tracking-wider text-white/60">Pages</span>
            <button onClick={() => setTopicNavOpen(false)} className="text-white/60 hover:text-white" aria-label="Close">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            onClick={() => { goOverview(); }}
            className={`w-full text-left px-2 py-1.5 rounded-md text-xs flex items-center gap-2 ${activeStep?.kind === 'overview' ? 'bg-primary/40 text-white' : 'hover:bg-white/10 text-white/85'}`}
          >
            <LayoutGrid className="h-3.5 w-3.5" /> Overview
          </button>
          <div className="h-px bg-white/10 my-1" />
          {(course.topics || []).map((t, i) => {
            const isActive = activeTopicId === t.id;
            const hasFrame = space ? path.some((s) => s.kind === 'topic' && s.topicId === t.id) : frames.some((f) => f.topic_id === t.id && !(f as any).parent_frame_id);
            return (
              <button
                key={t.id}
                onClick={() => { if (hasFrame) jumpToTopic(t.id); }}
                disabled={!hasFrame}
                className={`w-full text-left px-2 py-1.5 rounded-md text-xs flex items-center gap-2 truncate ${isActive ? 'bg-primary/40 text-white' : hasFrame ? 'hover:bg-white/10 text-white/85' : 'text-white/40 cursor-not-allowed'}`}
                title={hasFrame ? t.title : `${t.title} — not on the path`}
              >
                <span className="tabular-nums text-white/50 w-5">{i + 1}</span>
                <span className="truncate">{t.title}</span>
              </button>
            );
          })}
          {space && space.courses.length > 1 && (
            <>
              <div className="h-px bg-white/10 my-1" />
              <span className="block px-2 py-1 text-[11px] uppercase tracking-wider text-white/60">Other courses</span>
              {space.courses.filter((c) => c.id !== course.id).map((c) => (
                <button key={c.id} onClick={() => goCourse(c.id)} className="w-full truncate rounded-md px-2 py-1.5 text-left text-xs text-white/85 hover:bg-white/10" title={c.title}>{c.title}</button>
              ))}
            </>
          )}
        </div>
      )}

      {/* Slides laid out freely have no strip of their own, so in the 3D space
          their media waits at the bottom edge instead of being keys-only. */}
      {space && !hideChrome && !zoomMedia && !drawing && loose.length > 0 && !universe && !detour && (!activeTopic || isStageHtml(activeTopic.content || '')) && (
        <div data-presenter-chrome="1" className={`absolute bottom-10 left-1/2 z-[60] flex max-w-[70vw] -translate-x-1/2 gap-2 overflow-x-auto rounded-xl bg-black/55 p-1.5 backdrop-blur transition-opacity duration-500 ${chromeHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
          {loose.map((m) => (
            <button key={m.id} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => openZoom(m, activeMedia)} title={`Open ${m.display_name}`} className="h-14 w-24 flex-shrink-0 overflow-hidden rounded-lg border border-white/25 bg-black/40">
              <MediaThumb item={m as any} />
            </button>
          ))}
        </div>
      )}

      {/* Tap-to-enlarge cue (once per session) */}
      <AnimatePresence>
        {zoomHint && !space && !zoomMedia && !intro && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-40 rounded-full bg-background/85 backdrop-blur px-4 py-1.5 text-xs text-foreground shadow-lg border border-border/60"
          >
            Tap any image to enlarge
          </motion.div>
        )}
      </AnimatePresence>

      {space && finding && !hideChrome && (
        <SpaceNavigator courses={space.courses} objects={objects} mediaItems={mediaItems} currentTopicId={activeTopicId} onGo={goTo} onClose={() => setFinding(false)} />
      )}

      {/* Click-to-zoom media overlay */}
      <AnimatePresence>
      {zoomMedia && (
        <motion.div
          key={zoomMedia.url}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45, ease: [0.4, 0, 0.2, 1] }}
          className={`absolute inset-0 z-40 flex items-center justify-center ${hideChrome && !zoomMedia.manual ? 'cursor-default' : 'cursor-zoom-out'}`}
          onClick={() => { if (!hideChrome || zoomMedia.manual) closeZoom(); }}
        >
          {/* Dim backdrop is screen-only; never captured into drawing exports. */}
          <div
            aria-hidden
            data-capture-ignore="1"
            className={`absolute inset-0 pointer-events-none ${space ? (drawing || hostDrawing ? 'bg-[#05070d]/90' : hideChrome && !zoomMedia.manual ? 'bg-[#05070d]/45' : 'bg-[radial-gradient(ellipse_at_center,rgb(18_26_44/0.80),rgb(3_5_10/0.93))]') : hideChrome && !zoomMedia.manual ? 'bg-black/80' : 'bg-black/95'}`}
          />
          {(!hideChrome || zoomMedia.manual) && (
            <button
              onClick={(e) => { e.stopPropagation(); closeZoom(); }}
              className="absolute top-4 right-4 p-3 bg-white/10 hover:bg-white/20 rounded-lg text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
          {zoomMedia.list.length > 1 && (
            <>
              <button
                disabled={zoomMedia.idx === 0}
                onClick={(e) => { e.stopPropagation(); goMedia(-1); }}
                className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-white/10 hover:bg-white/20 disabled:opacity-30 rounded-full text-white"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                disabled={zoomMedia.idx === zoomMedia.list.length - 1}
                onClick={(e) => { e.stopPropagation(); goMedia(1); }}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white/10 hover:bg-white/20 disabled:opacity-30 rounded-full text-white"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}
          {/* A lesson stands in the deck below, where it was loaded before. */}
          {zoomMedia.type !== 'lesson' && <motion.div
            key={`inner-${zoomMedia.url}`}
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            data-drawing-capture-target="active"
            className="relative z-10 flex flex-col items-center justify-center max-w-[96vw] max-h-[98dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            {zoomMedia.type === 'image' ? (
              <FullPicture key={zoomMedia.url} data-capture-media="1" src={zoomMedia.url} alt={zoomMedia.name} referrerPolicy="no-referrer" className={`rounded-xl shadow-2xl ${hideChrome && !zoomMedia.manual ? 'inkd-breathe' : ''}`} />
            ) : zoomMedia.type === 'model' ? (
              <ModelViewer
                url={zoomMedia.url}
                name={zoomMedia.fileName || zoomMedia.name}
                posterUrl={zoomMedia.posterUrl ?? null}

                cameraLocked={drawing || hostDrawing}
                className={space && !drawing && !hostDrawing ? 'relative w-[92vw] max-w-full h-[80vh]' : 'relative w-[85vw] h-[78vh] rounded-xl shadow-2xl bg-neutral-900'}
              />
            ) : zoomMedia.type === 'audio' ? (
              <AudioPlayer url={zoomMedia.url} name={zoomMedia.name} />
            ) : zoomMedia.type === 'video' ? (
              <video data-capture-media="1" ref={hideChrome && !zoomMedia.manual && controlledVideo ? controlledVideo.ref : zoomVideoRef} src={zoomMedia.url} controls autoPlay {...(hideChrome && !zoomMedia.manual && controlledVideo ? { onEnded: controlledVideo.onEnded, onPlay: controlledVideo.onPlay, onPause: (e: React.SyntheticEvent<HTMLVideoElement>) => { if (!e.currentTarget.ended) controlledVideo.onPause(); } } : {})} className="h-[86dvh] max-h-[86dvh] w-auto max-w-[94vw] rounded-xl object-contain shadow-2xl" />
            ) : (
              <DocumentFrame url={zoomMedia.url} title={zoomMedia.name} fileName={zoomMedia.fileName} className="w-[85vw] h-[78vh] bg-white rounded-xl shadow-2xl" />
            )}
            {!hideChrome && <p className="text-center text-white/80 text-sm mt-3">{zoomMedia.name}</p>}
          </motion.div>}
        </motion.div>
      )}
      </AnimatePresence>
      <LessonDeck open={openLesson} coming={comingLessons} calm={calm} frozen={drawing || !!hostDrawing} caption={!hideChrome} />

      {screen.open && (
        <Suspense fallback={null}><PresenterScreen
          screen={screen}
          course={course}
          now={scenes.now}
          next={scenes.next}
          topic={!aside && activeStep?.kind === 'topic' ? activeTopic ?? null : null}
          place={space && !universe && index > 0 ? `Stop ${index} of ${path.length - 1}` : !space ? `Stop ${index + 1} of ${path.length}` : ''}
          canEdit={canEdit}
          resolveHtml={resolveHtml}
          onNext={() => press(1)}
          onBack={() => press(-1)}
          onEnd={onExit}
          film={zoomMedia?.type === 'video' ? zoomVideoRef : null}
        /></Suspense>
      )}

      <PresenterOverlays enabled={!hideChrome && !drawing} />
      {/* Drawing overlay — movable dock, exports as PNG or GIF. */}
      {drawing && (
        <div className="absolute inset-0 z-[55]">
          <DrawingCanvas
            onClose={() => setDrawing(false)}
            onSave={onSaveDrawing ? async (blob, tags) => { if (await onSaveDrawing(blob, tags, activeTopic ?? null, course)) setDrawing(false); } : undefined}
            currentTopic={activeTopic ? { title: activeTopic.title, courseTitle: course.title } : undefined}
          />
        </div>
      )}
    </div>
  );
}
